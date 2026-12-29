import { Injector, SecurityContext } from '@angular/core';
import { XmlUtils } from '@trailence/utils/xml-utils';
import { FetchSourceTrailComment, populateWayPointInfo, SearchResult, TrailInfo } from './fetch-source.interfaces';
import { GpxFormat } from '@trailence/utils/formats/gpx-format';
import { PreferencesService } from '../preferences/preferences.service';
import { Trail } from '@trailence/model/trail';
import { firstValueFrom, from, map, Observable, of, switchMap, zip } from 'rxjs';
import { HttpService } from '../http/http.service';
import { environment } from '@env/environment';
import { filterItemsDefined } from '@trailence/utils/rxjs/filter-defined';
import { PluginWithDb, TrailInfoBaseDto } from './abstract-plugin-with-db';
import { TrailDto, TrailSourceType } from '@trailence/model/dto/trail';
import { TrailActivity } from '@trailence/model/dto/trail-activity';
import { PendingRequests } from '@trailence/utils/pending-requests';
import { OfflineMapService } from '../map/offline-map.service';
import { WorkerService } from '@trailence/worker/web-app';
import { TrackComputedDataCacheService } from '../database/track-computed-data-cache.service';
import { NetworkService } from '../network/network.service';
import { getLogger } from '@trailence/utils/console';
import { EarthBBox } from '@trailence/utils/latlng';

const logger = getLogger('visorando.plugin');

interface TrailInfoDto extends TrailInfoBaseDto {
  keyNumber: string;
  keyGpx: string;
  url: string;
}

export class VisorandoPlugin extends PluginWithDb<TrailInfoDto> {

  public override readonly name = 'Visorando';
  public override readonly owner = 'visorando';
  public override readonly canFetchFromUrl = true;
  private readonly pendingFetchByUrl = new PendingRequests<TrailInfo>();

  constructor(
    injector: Injector,
  ) {
    super(injector, 'visorando', 'visorando', 'keyNumber, keyGpx, url', 'keyNumber');
  }

  public override get externalUrlAllowedInFrame(): boolean { return true; }

  public override getTrailenceUrlFromUrl(url: string): string | undefined {
    if (!url.startsWith('https://www.visorando.com/randonnee-')) return undefined;
    let slug = url.substring(36);
    if (slug.endsWith('/')) slug = slug.substring(0, slug.length - 1);
    return '/trail/visorando/' + slug;
  }

  public override canFetchTrailInfoByUrl(url: string): boolean {
    return url.startsWith('https://www.visorando.com/') && !url.startsWith('https://www.visorando.com/page-');
  }

  public override fetchTrailInfoByUrl(url: string, tried: string[] = []): Promise<TrailInfo | null> {
    if (!url.endsWith('/')) url += '/';
    const fromDb = firstValueFrom(this.tableInfos.searchFirstIgnoreCase$('url', url));
    return fromDb.then(info => info?.info ?? this.pendingFetchByUrl.request(url, () => globalThis.fetch(url, {mode: 'cors'}).then(response => response.text()).then(text => {
      const parser = new DOMParser();
      const doc = parser.parseFromString(text, "text/html");
      return this.fetchTrailInfoByContent(doc, url);
    }))).catch(e => {
      logger.warn('Error parsing Visorando page', e);
      tried.push(url);
      let keyFromUrl: string | undefined;
      let i = url.indexOf('/randonnee-');
      if (i > 0) keyFromUrl = url.substring(i + 11);
      else {
        i = url.indexOf('/walk-');
        if (i > 0) keyFromUrl = url.substring(i + 6);
      }
      if (keyFromUrl) {
        if (!tried.includes('https://www.visorando.com/randonnee-' + keyFromUrl)) {
          return this.fetchTrailInfoByUrl('https://www.visorando.com/randonnee-' + keyFromUrl, tried);
        }
        if (!tried.includes('https://www.visorando.com/en/walk-' + keyFromUrl)) {
          return this.fetchTrailInfoByUrl('https://www.visorando.com/en/walk-' + keyFromUrl, tried);
        }
      }
      throw e;
    });
  }

  public override canFetchTrailInfoByContent(doc: Document): boolean {
    return !!doc.querySelector('div.vr-walk-datasheet');
  }

  public override fetchTrailInfoByContent(doc: Document, fromUrl?: string, tryToGoToLanguageSpecific = true): Promise<TrailInfo | null> { // NOSONAR
    const result: TrailInfo = {};

    if (tryToGoToLanguageSpecific && this.injector.get(PreferencesService).preferences.lang === 'fr') {
      const buttons = doc.querySelectorAll('a.btn');
      for (let i = 0; i < buttons.length; ++i) {
        const btn = buttons.item(i)! as HTMLLinkElement;
        if (btn.href?.indexOf('/randonnee-') > 0) {
          const img = btn.querySelector('img') as (HTMLImageElement | null);
          if (img && img.src.indexOf('img/flags/fr') > 0) {
            return this.fetchTrailInfoByUrl(btn.href)
            .catch(_ => null)
            .then(t => {
              if (!t) return this.fetchTrailInfoByContent(doc, fromUrl, false);
              return t;
            });
          }
        }
      }
    }

    // description
    let description = doc.querySelector('main header div[itemprop=description]');
    if (description) {
      const content = description.textContent;
      if (content) result.description = this.sanitize(content) ?? undefined;
    }
    if (!result.description) {
      description = doc.querySelector('main header div.text--lg p');
      const content = description?.textContent;
      if (content) result.description = this.sanitize(content) ?? undefined;
    }

    // location + activity
    const images = doc.querySelectorAll('img');
    for (let imageIndex = 0; imageIndex < images.length; imageIndex++) {
      const img = images.item(imageIndex)!; // NOSONAR
      const src = img.src;
      if (src) {
        if (src.endsWith('municipality.svg')) {
          const link = img.parentElement?.querySelector('a');
          if (link) result.location = this.sanitize(link.textContent) ?? undefined;
        }
        const i = src.indexOf('/mode-');
        if (i > 0) {
          const j = src.indexOf('.', i);
          if (j > 0) {
            const mode = src.substring(i + 6, j);
            switch (mode) {
              case 'pied': result.activity = TrailActivity.HIKING; break;
              case 'vtt': result.activity = TrailActivity.MOUNTAIN_BIKING; break;
              case 'ski': result.activity = TrailActivity.SKIING; break;
              case 'cheval': result.activity = TrailActivity.HORSEBACK_RIDING; break;
              case 'raquettes': result.activity = TrailActivity.SNOWSHOEING; break;
              // TODO case 'canoe': result.activity = TrailActivity.ON_WATER; break;
              case 'veloroute': case 'route': result.activity = TrailActivity.ROAD_BIKING; break;
            }
          }
        }
      }
    }

    // waypoints
    const sections = doc.querySelectorAll('main section');
    for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
      const section = sections.item(sectionIndex)!; // NOSONAR
      const article = XmlUtils.getChild(section, 'article');
      if (article) {
        const paragraphs = XmlUtils.getChildren(article, 'p');
        for (const paragraph of paragraphs) {
          const strongs = paragraph.querySelectorAll('strong'); // NOSONAR
          for (let strongIndex = 0; strongIndex < strongs.length; strongIndex++) {
            const strong = strongs.item(strongIndex)!; // NOSONAR
            const n = strong.textContent!; // NOSONAR
            let text = '';
            let node = strong.nextSibling;
            while (node && (strongIndex === strongs.length - 1 || node != strongs.item(strongIndex + 1))) {
              text += node.textContent;
              node = node.nextSibling;
            }
            text = text.trim();
            if (text.startsWith(')')) text = text.substring(1).trim();
            if (text.endsWith('(')) text = text.substring(0, text.length - 1).trim();

            result.wayPoints ??= [];
            if (n === 'D/A') {
              if (!result.wayPoints.some(w => w.isDeparture && w.isArrival))
                result.wayPoints.push({isDeparture: true, isArrival: true, description: text});
            } else {
              let num = Number.parseInt(n);
              if (!Number.isNaN(num)) {
                if (!result.wayPoints.some(w => w.number === num))
                  result.wayPoints.push({number: num, description: text});
              }
            }
          }
        }
      }
    }

    // photos
    const photos = doc.querySelectorAll('a.thumbnail img');
    if (photos.length > 0) {
      for (let i = 0; i < photos.length; ++i) {
        const photo = photos.item(i)! as HTMLImageElement; // NOSONAR
        let photoUrl = photo.src;
        if (!photoUrl) continue;
        if (photoUrl.includes('/thumbnail/t-')) {
          photoUrl = photoUrl.replace('/thumbnail/t-', '/inter/m-')
        } else if (photoUrl.includes('/inter/m-')) {
          // good
        } else {
          continue;
        }
        result.photos ??= [];
        logger.info('Photo found from main page', photoUrl, photo.alt);
        result.photos.push({
          url: photoUrl,
          description: photo.alt
        })
      }
    }
    if (!result.photos) {
      const photos = doc.querySelectorAll('a.root-sheet--photo img');
      if (photos.length > 0) {
        for (let i = 0; i < photos.length; ++i) {
          const photo = photos.item(i)! as HTMLImageElement; // NOSONAR
          let photoUrl = photo.src;
          if (!photoUrl) continue;
          if (photoUrl.includes('/thumbnail/t-')) {
            photoUrl = photoUrl.replace('/thumbnail/t-', '/inter/m-')
          } else if (photoUrl.includes('/inter/m-')) {
            // good
          } else {
            continue;
          }
          result.photos ??= [];
          logger.info('Photo found from main page newlook', photoUrl, photo.alt);
          result.photos.push({
            url: photoUrl,
            description: photo.alt
          })
        }
      }
    }

    // rating
    const ratingElement = doc.querySelector('div[itemprop=aggregateRating] span[itemprop=ratingValue]');
    if (ratingElement?.textContent) {
      const v = Number.parseFloat(ratingElement.textContent);
      if (!Number.isNaN(v) && v >= 0 && v <= 5) result.rating = v;
    }
    if (result.rating === undefined) {
      const ratingElement2 = doc.querySelector('div.liste-topics div.clearfix div.h1>span');
      if (ratingElement2?.textContent) {
        const v = Number.parseFloat(ratingElement2.textContent);
        if (!Number.isNaN(v) && v >= 0 && v <= 5) result.rating = v;
      }
    }
    if (result.rating === undefined) {
      const ratingElement3 = doc.querySelectorAll('div.jumbo-3');
      for (let i = 0; i < ratingElement3.length; ++i) {
        const div = ratingElement3.item(i);
        const spans = div.querySelectorAll('span');
        if (spans.length !== 2) continue;
        const span = spans.item(0);
        const rate = span?.textContent;
        if (rate) {
          const v = Number.parseFloat(rate);
          if (!Number.isNaN(v) && v >= 0 && v <= 5) {
            result.rating = v;
            break;
          }
        }
      }
    }

    // ids
    const buttons = doc.querySelectorAll('a.btn');
    let keyGpx = '';
    let keyNumber = '';
    for (let i = 0; i < buttons.length; ++i) {
      const button = buttons.item(i)! as HTMLAnchorElement; // NOSONAR
      const data = button.getAttribute('data');
      if (data && data.indexOf('task=gpxRando') > 0) {
        const j = data.lastIndexOf('=');
        keyGpx = data.substring(j + 1);
      } else if (data && data.indexOf('task=pdfRando') > 0) {
        const j = data.lastIndexOf('=');
        keyNumber = data.substring(j + 1);
      } else if (button.href.indexOf('task=gpxRando') > 0) {
        const j = button.href.lastIndexOf('=');
        keyGpx = button.href.substring(j + 1);
      } else if (button.href.indexOf('task=pdfRando') > 0) {
        const j = button.href.lastIndexOf('=');
        keyNumber = button.href.substring(j + 1);
      }
    }
    if (!keyNumber.length || !keyGpx.length) {
      const html = doc.documentElement.innerHTML;
      if (!keyGpx.length) {
        const i = html.indexOf('task=gpxRandoPre&idRandonnee=');
        if (i > 0) {
          const end1 = html.indexOf('&', i + 29);
          const end2 = html.indexOf('"', i + 29);
          const end = end1 > 0 ? (end2 > 0 ? Math.min(end1, end2) : end1) : end2;
          if (end > 0)
            keyGpx = html.substring(i + 29, end);
        }
      }
      if (!keyNumber.length) {
        const i = html.indexOf('task=pdfRandoPre&idRandonnee=');
        if (i > 0) {
          const end1 = html.indexOf('&', i + 29);
          const end2 = html.indexOf('"', i + 29);
          const end = end1 > 0 ? (end2 > 0 ? Math.min(end1, end2) : end1) : end2;
          if (end > 0)
            keyNumber = html.substring(i + 29, end);
        }
      }
      if (!keyNumber.length) {
        let pos = 0;
        while ((pos = html.indexOf('idRandonnee=', pos)) >= 0) {
          const end1 = html.indexOf('&', pos + 12);
          const end2 = html.indexOf('"', pos + 12);
          const end = end1 > 0 ? (end2 > 0 ? Math.min(end1, end2) : end1) : end2;
          if (end > 0) {
            const value = html.substring(pos + 12, end);
            if (/^\d+$/.test(value)) {
              keyNumber = value;
              break;
            }
          }
          pos = pos + 12;
        }
      }
    }
    result.key = keyNumber + '-' + keyGpx;
    let url = fromUrl;
    if (!url) {
      const links = doc.querySelectorAll('link');
      for (let i = 0; i < links.length; ++i) {
        const link = links.item(i);
        if (link.rel === 'canonical') {
          url = link.href;
          break;
        }
      }
    }
    if (!url && keyNumber) url = 'https://www.visorando.com/randonnee-' + keyNumber;
    result.externalUrl = url;

    // photos.html
    return (!url || (result.photos && result.photos.length > 0 && result.photos.length < 3) ? Promise.resolve(true) :
      globalThis.fetch(url + (url.endsWith('/') ? '' : '/') + 'photos.html')
      .then(photosResponse => photosResponse.text())
      .then(text => {
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, "text/html");
        const photos = doc.querySelectorAll('a.thumbnail img');
        if (photos.length > 0) {
          for (let i = 0; i < photos.length; ++i) {
            const photo = photos.item(i)! as HTMLImageElement; // NOSONAR
            const photoUrl = photo.src.replace('/thumbnail/t-', '/inter/m-');
            result.photos ??= [];
            if (!result.photos.some(p => p.url === photoUrl || p.url.startsWith(photoUrl) || photoUrl.startsWith(p.url))) {
              logger.info('Photo found from photos.html', photoUrl, photo.alt);
              result.photos.push({
                url: photoUrl,
                description: photo.alt
              });
            }
          }
        }
      })
      .catch(e => {
        logger.warn('Error fetching photos from visorando ' + url, e);
        return true;
      })
    )
    .then(() => {
      logger.info('Trail fetch from Visorando', url, result, 'key', keyNumber);

      if (keyNumber.length === 0) throw new Error('Cannot find Visorando data on page ' + url);

      this.tableInfos.put({info: result, keyNumber, keyGpx, url: url ?? '', fetchDate: Date.now()});
      return result;
    });
  }

  private sanitize(content: string | null | undefined): string | null {
    if (!content) return null;
    return this.sanitizer.sanitize(SecurityContext.NONE, content.replaceAll('\r', '').replaceAll('\n', ' ').trim());
  }

  public override canSearchByArea(): boolean {
    return true;
  }

  public override searchByArea(bounds: EarthBBox, limit: number): Observable<SearchResult> {
    const bbox = '' + bounds.minlng + '%2C' + bounds.maxlng + '%2C' + bounds.minlat + '%2C' + bounds.maxlat;
    return this.injector.get(HttpService).get<{id: number, url: string}[]>(environment.apiBaseUrl + '/search-trails/v1/visorando?bbox=' + bbox).pipe(
      switchMap(allItems => new Observable<SearchResult>(subscriber => {
        const nextItems = (emitted: number, startIndex: number) => {
          const nbToFetch = Math.min(allItems.length - startIndex, limit - emitted);
          if (nbToFetch <= 0) {
            subscriber.next({trails: [], end: true, tooManyResults: allItems.length > limit});
            subscriber.complete();
            return;
          }
          const urlsToFetch = allItems.slice(startIndex, startIndex + Math.min(nbToFetch, 30)).map(item => item.url);
          zip(...urlsToFetch
            .map(url => from(this.fetchTrailByUrl(url)
              .catch(e => {
                logger.error('Error fetching trail', e);
                return undefined;
              })
            ))
          ).subscribe(trails => {
            const ok = filterItemsDefined(trails);
            if (ok.length === 0) {
              nextItems(emitted, startIndex + urlsToFetch.length);
              return;
            }
            const end = emitted + ok.length >= limit || startIndex + urlsToFetch.length === allItems.length;
            const tooManyResults = end && emitted + ok.length >= limit && startIndex + urlsToFetch.length < allItems.length;
            subscriber.next({trails: ok, end, tooManyResults});
            if (end) subscriber.complete();
            else nextItems(emitted + ok.length, startIndex + urlsToFetch.length);
          });
        };
        nextItems(0, 0);
      }))
    );
  }

  public override canFetchTrailByUrl(url: string): boolean {
    return url.startsWith('https://www.visorando.com/') && !url.startsWith('https://www.visorando.com/page-');
  }

  public override fetchTrailByUrl(url: string) {
    return this.fetchTrailInfoByUrl(url)
    .then(info => info ? this.fetchTrailFromInfo(info) : null);
  }

  public override canFetchTrailByContent(html: Document): boolean {
    return this.canFetchTrailInfoByContent(html);
  }

  public override fetchTrailByContent(html: Document): Promise<Trail | null> {
    return this.fetchTrailInfoByContent(html)
    .then(info => info ? this.fetchTrailFromInfo(info) : null);
  }

  private fetchTrailFromInfo(info: TrailInfo): Promise<Trail | null> {
    if (!info?.key) return Promise.resolve(null);
    const i = info.key.indexOf('-');
    if (i <= 0) return Promise.resolve(null);
    const keyNumber = info.key.substring(0, i);
    const keyGpx = info.key.substring(i + 1);
    return firstValueFrom(this.tableTrails.getByKey$(keyNumber))
    .then(trail => trail ?? this.fetchTrailByGpx(keyNumber, keyGpx, info))
    .then(dto => dto ? new Trail(dto) : null);
  }

  private fetchTrailByGpx(idTrail: string, idGpx: string, info: TrailInfo) {
    if (idGpx.length === 0) {
      logger.warn('No GPX id for', idTrail, info.externalUrl);
      return Promise.reject();
    }
    return firstValueFrom(this.tableTrails.getByKey$(idTrail)).then(t => t ?? this.fetchGpx(idTrail, idGpx, info));
  }

  private fetchGpx(idTrail: string, idGpx: string, info: TrailInfo): Promise<TrailDto | null> {
    return globalThis.fetch('https://www.visorando.com/visorando-' + idGpx + '.gpx')
    .then(response => response.arrayBuffer())
    .then(gpx => GpxFormat.importGpx(gpx, 'visorando', 'visorando', this.injector.get(PreferencesService), this.injector.get(OfflineMapService), this.injector.get(WorkerService), this.injector.get(TrackComputedDataCacheService), this.injector.get(NetworkService), TrailSourceType.EXTERNAL, info.externalUrl, Date.now()))
    .then(raws => {
      if (raws.length !== 1) return null;
      const gpx = raws[0];
      if (info.description && info.description.length > 0 && (gpx.trail.description ?? '').length === 0)
        gpx.trail.description = info.description;
      if (info.wayPoints && info.wayPoints.length > 0) {
        populateWayPointInfo(gpx.tracks[0], info.wayPoints);
      }
      if (info.location && info.location.length > 0 && gpx.trail.location.length === 0) {
        gpx.trail.location = info.location;
      }
      if (info.activity && !gpx.trail.activity) {
        gpx.trail.activity = info.activity;
      }
      const prepare = this.prepareTrailToStore(gpx.trail, gpx.tracks[0], idTrail);
      this.storeTrails([prepare]);
      return prepare.trailDto;
    })
  }

  public override canFetchTrailsByUrl(url: string): boolean {
    return url.startsWith('https://www.visorando.com/page-');
  }

  public override fetchTrailsByUrl(url: string): Promise<Trail[]> {
    return globalThis.fetch(url, {mode: 'cors'}).then(response => response.text()).then(text => {
      const parser = new DOMParser();
      const doc = parser.parseFromString(text, "text/html");
      return this.fetchTrailsByContent(doc);
    }).catch(e => {
      logger.warn('Error parsing Visorando page', e);
      return [];
    });
  }

  public override canFetchTrailsByContent(doc: Document): boolean { // NOSONAR
    if (doc.querySelector('div.vr-walk-datasheet')) return false; // single trail case
    const links = doc.querySelectorAll('a');
    for (let i = 0; i < links.length; ++i) {
      const link = links.item(i);
      if (link.href.startsWith('https://www.visorando.com/randonnee-')) {
        const innerLinks = link.parentElement!.querySelectorAll('a');
        for (let j = 0; j < innerLinks.length; ++j) {
          const link2 = innerLinks.item(j);
          const data = link2.getAttribute('data');
          if (data && data.indexOf('task=gpxRandoPre') > 0) {
            return true;
          }
          if (link2.href.indexOf('task=gpxRandoPre') > 0) {
            return true;
          }
        }
      }
    }
    return false;
  }

  public override fetchTrailsByContent(doc: Document): Promise<Trail[]> { // NOSONAR
    const links = doc.querySelectorAll('a');
    const validLinks = [];
    for (let i = 0; i < links.length; ++i) {
      const link = links.item(i);
      if (link.href.startsWith('https://www.visorando.com/randonnee-')) {
        const innerLinks = link.parentElement!.querySelectorAll('a.btn');
        for (let j = 0; j < innerLinks.length; ++j) {
          const link2 = innerLinks.item(j) as HTMLAnchorElement;
          const data = link2.getAttribute('data');
          if (data && data.indexOf('task=gpxRandoPre') > 0) {
            validLinks.push(link.href);
            break;
          }
          if (link2.href.indexOf('task=gpxRandoPre') > 0) {
            validLinks.push(link.href);
            break;
          }
        }
      }
    }
    logger.info('Found links on Visorando page', validLinks);
    const promises = [];
    for (const link of validLinks) promises.push(this.fetchTrailByUrl(link));
    return Promise.all(promises).then(list => filterItemsDefined(list));
  }

  protected override fetchTrailById(uuid: string): Promise<Trail | null> {
    return this.fetchTrailByUrl('https://www.visorando.com/randonnee-' + uuid);
  }

  /*
  private fetchTrailTrack(id: number): Promise<PointDescriptor[]> {
    const url = 'https://www.visorando.com/index.php?component=exportData&task=getRandoGeoJson&chartData=1&wholePointsData=1&idRandonnee=' + id;
    return window.fetch(url, {headers: [['Accept', 'application/json'], ['X-Requested-With', 'XMLHttpRequest']]})
    .then(response => response.json())
    .then(response => {
      const features = response.geojson?.features;
      const points: PointDescriptor[] = [];
      if (Array.isArray(features)) {
        for (const feature of features) {
          const coords = feature.geometry?.coordinates;
          if (!Array.isArray(coords)) continue;
          points.push({pos: {lat: coords[1], lng: coords[0]}});
        }
      }
      const chartdata = response.chartdata?.data;
      if (Array.isArray(chartdata)) {
        if (chartdata.length === points.length) {
          for (let i = 0; i < points.length; ++i) {
            const data = chartdata[i];
            if (Array.isArray(data)) {
              points[i].ele = data[1];
            }
          }
        }
      }
      return points;
    });
  }*/

  public override canFetchComments(): boolean {
    return true;
  }

  public override fetchComments(uuid: string, start: number, limit: number): Observable<FetchSourceTrailComment[]> {
    const keyNumber = Number.parseInt(uuid);
    if (Number.isNaN(keyNumber)) return of([]);
    return this.injector.get(HttpService).get<{error?: number, html?: string}>('https://www.visorando.com/index.php?component=ajax&task=getRandoTopics&idRandonnee=' + keyNumber + '&start=' + start + '&limit=' + limit).pipe(
      map(response => { // NOSONAR
        if (!response?.html) return [];
        const sanitized = this.sanitizer.sanitize(SecurityContext.HTML, response.html);
        if (!sanitized) return [];
        const div = document.createElement('DIV');
        div.innerHTML = sanitized;
        const topics = div.querySelectorAll('div.topic');
        const comments: FetchSourceTrailComment[] = [];
        for (let i = 0; i < topics.length; ++i) {
          const topic = topics.item(i);
          // date
          const dateStr = topic.querySelector('time')?.getAttribute('datetime');
          const dateParsed = dateStr ? Date.parse(dateStr) : undefined;
          const date = dateParsed && !Number.isNaN(dateParsed) ? dateParsed : undefined;
          // text
          const paragraphs = topic.querySelectorAll('div.topic-text p');
          let text = '';
          let rate: number | undefined;
          for (let pi = 0; pi < paragraphs.length; ++pi) {
            const p = paragraphs.item(pi);
            const inside = p.innerHTML.trim();
            if (inside.startsWith('<strong>')) {
              const span = inside.indexOf('<span>');
              if (span > 0) {
                const spanEnd = inside.indexOf('</span>', span);
                if (spanEnd > 0) {
                  const r = Number.parseFloat(inside.substring(span + 6, spanEnd).trim());
                  if (!Number.isNaN(r) && r >= 0 && r <= 5) {
                    rate = r;
                  }
                }
              }
              continue;
            }
            if (text.length > 0) text += '\n';
            text += p.textContent;
          }
          // avatar & author
          const img = topic.querySelector('img.profile-pic');
          const avatar = img?.getAttribute('src') || undefined;
          const author = img?.getAttribute('title') || undefined;
          comments.push({
            date,
            rate,
            text,
            avatar,
            author,
          });
        }
        return comments;
      })
    );
  }
}
