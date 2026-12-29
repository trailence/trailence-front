import { Injector } from '@angular/core';
import { PluginWithDb, SimplifiedTrackDto, TrailInfoBaseDto } from './abstract-plugin-with-db';
import { catchError, combineLatest, defaultIfEmpty, firstValueFrom, map, Observable, of, switchMap } from 'rxjs';
import { SearchBubblesResult, SearchResult, TrailInfo } from './fetch-source.interfaces';
import { HttpService } from '../http/http.service';
import { environment } from '@env/environment';
import { Trail } from '@trailence/model/trail';
import { TrailDto, TrailSourceType } from '@trailence/model/dto/trail';
import { PointDtoMapper } from '@trailence/model/point-dto-mapper';
import { Track } from '@trailence/model/track';
import { PreferencesService } from '../preferences/preferences.service';
import { SegmentDto } from '@trailence/model/dto/segment';
import { WayPointDto } from '@trailence/model/dto/way-point';
import { TrackDto } from '@trailence/model/dto/track';
import { TypeUtils } from '@trailence/utils/type-utils';
import { PendingRequests, PendingRequestsMultiple } from '@trailence/utils/pending-requests';
import { SimplifiedPoint, SimplifiedTrackSnapshot, TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { OfflineMapService } from '../map/offline-map.service';
import { WorkerService } from '@trailence/worker/web-app';
import { TrackComputedDataCacheService } from '../database/track-computed-data-cache.service';
import { NetworkService } from '../network/network.service';
import { Filters } from '../preferences/preferences';
import { getLogger } from '@trailence/utils/console';
import { EarthBBox, projectEarthPointForZoom, unprojectToEarthPointForZoom } from '@trailence/utils/latlng';

const logger = getLogger('trailence.plugin');

interface TrailInfoDto extends TrailInfoBaseDto {
  uuid: string;
  slug: string;
}

export class TrailencePlugin extends PluginWithDb<TrailInfoDto> {

  public override readonly name = 'Trailence';
  public override readonly owner = 'trailence';
  public override readonly canFetchFromUrl = true;

  private readonly _pending = new PendingRequestsMultiple<Trail>((results: Trail[], key: string) => results.find(t => t.uuid === key) ?? null);
  private readonly _pendingFullTrack = new PendingRequests<Track>();

  constructor(
    injector: Injector,
  ) {
    super(injector, undefined, 'trailence_public', 'uuid, slug', 'uuid', true, 600000);
  }

  public override canFetchTrailByUrl(url: string): boolean {
    return url.startsWith(environment.baseUrl + '/trail/trailence/');
  }

  public override fetchTrailByUrl(url: string): Promise<Trail | null> {
    const slugOrUuid = url.substring(environment.baseUrl.length + 17);
    return this.getTrail(slugOrUuid);
  }

  public override canFetchTrailInfoByUrl(url: string): boolean {
    return url.startsWith(environment.baseUrl + '/trail/trailence/');
  }

  public override fetchTrailInfoByUrl(url: string): Promise<TrailInfo | null> {
    const slugOrUuid = url.substring(environment.baseUrl.length + 17);
    return this.getInfo(slugOrUuid);
  }

  public override canSearchByArea(): boolean { return true };

  public override searchByArea(bounds: EarthBBox, limit: number): Observable<SearchResult> {
    return this.injector.get(HttpService).post<{uuids: string[], hasMoreResults: boolean}>(environment.apiBaseUrl + '/public/trails/v1/searchByBounds', {
      north: bounds.maxlat,
      south: bounds.minlat,
      west: bounds.minlng,
      east: bounds.maxlng,
      maxResults: limit,
    }).pipe(
      switchMap(searchResponse =>
        this.tableTrails.getByKeysOrUndefined$(searchResponse.uuids).pipe(
          switchMap(inDb => new Observable<SearchResult>(subscriber => {
            const toFetch: string[] = [];
            const ready: Trail[] = [];
            for (let i = 0; i < searchResponse.uuids.length; ++i) {
              const t = inDb[i];
              if (t) ready.push(new Trail(t)); else toFetch.push(searchResponse.uuids[i]);
            }
            if (toFetch.length === 0) {
              subscriber.next({trails: ready, end: true, tooManyResults: searchResponse.hasMoreResults});
              subscriber.complete();
              return;
            }
            if (ready.length > 0) {
              subscriber.next({trails: ready, end: false, tooManyResults: searchResponse.hasMoreResults});
            }
            const nextItems = (startIndex: number) => {
              const bunch = toFetch.length - startIndex <= 25 ? toFetch.slice(startIndex) : toFetch.slice(startIndex, startIndex + 25);
              void this.fetchTrailsByIds(bunch)
              .catch(e => {
                logger.error(e);
                return [];
              })
              .then(trails => {
                subscriber.next({trails, end: startIndex + bunch.length >= toFetch.length, tooManyResults: searchResponse.hasMoreResults});
                if (startIndex + bunch.length >= toFetch.length) {
                  subscriber.complete();
                } else {
                  nextItems(startIndex + bunch.length);
                }
              });
            };
            nextItems(0);
          }))
        )
      )
    );
  }

  protected override fetchTrailsByIds(uuids: string[]): Promise<Trail[]> {
    return this._pending.requestMultiple(uuids, (keys) =>
      firstValueFrom(this._fetchByIdsByBunch(keys))
    );
  }

  private _normalizeUuidOrSlug(uuid: string): string {
    if (TypeUtils.isUuid(uuid)) return uuid;
    return this._normalizeSlug(uuid);
  }

  private _normalizeSlug(slug: string): string {
    return encodeURIComponent(slug);
  }

  private _fetchByIdsByBunch(uuids: string[]): Observable<Trail[]> {
    if (uuids.length === 0) return of([]);
    if (uuids.length > 100) return this._fetchByIdsByBunchSplit(uuids);
    return this.injector.get(HttpService).post<PublicTrail[]>(environment.apiBaseUrl + '/public/trails/v1/trailsByIds', uuids.map(uuid => this._normalizeUuidOrSlug(uuid)))
    .pipe(
      map(result => {
        if (result.length === 0) return [];
        const trailDtos: TrailDto[] = [];
        const metadataDtos: TrackMetadataSnapshot[] = [];
        const simplifiedTrackDtos: SimplifiedTrackDto[] = [];
        const infoDtos: TrailInfoDto[] = [];
        for (const pt of result) {
          const dtos = this.publicTrailToDtos(pt);
          trailDtos.push(dtos.trailDto);
          metadataDtos.push(dtos.metadataDto);
          simplifiedTrackDtos.push(dtos.simplifiedTrackDto);
          infoDtos.push(dtos.infoDto);
        }
        this.tableTrails.bulkPut(trailDtos);
        this.tableMetadata.bulkPut(metadataDtos);
        this.tableSimplifiedTracks.bulkPut(simplifiedTrackDtos);
        this.tableInfos.bulkPut(infoDtos);
        return trailDtos.map(t => new Trail(t));
      }),
      catchError(e => {
        logger.error('Error fetching public trails', uuids, e);
        // try by smaller bunches
        if (uuids.length < 2) return of([]);
        return this._fetchByIdsByBunchSplit(uuids);
      }),
    );
  }

  private _fetchByIdsByBunchSplit(uuids: string[]): Observable<Trail[]> {
    const middle = uuids.length / 2;
    const bunch1 = uuids.slice(0, middle);
    const bunch2 = uuids.slice(middle);
    return combineLatest([
      this._fetchByIdsByBunch(bunch1),
      this._fetchByIdsByBunch(bunch2),
    ]).pipe(map(([t1,t2]) => [...t1, ...t2]));
  }

  private publicTrailToDtos(pt: PublicTrail): {trailDto: TrailDto, metadataDto: TrackMetadataSnapshot, simplifiedTrackDto: SimplifiedTrackDto, infoDto: TrailInfoDto} {
    const simplifiedPoints: SimplifiedPoint[] = [];
    for (let i = 0; i < pt.simplifiedPath.length; i += 2) {
      simplifiedPoints.push({lat: pt.simplifiedPath[i], lng: pt.simplifiedPath[i + 1]});
    }
    const url = environment.baseUrl + '/trail/trailence/' + pt.slug;
    const nbRates = pt.nbRate0 + pt.nbRate1 + pt.nbRate2 + pt.nbRate3 + pt.nbRate4 + pt.nbRate5;
    const rating = nbRates > 0 ? (pt.nbRate1 + (pt.nbRate2 * 2) + (pt.nbRate3 * 3) + (pt.nbRate4 * 4) + (pt.nbRate5 * 5)) / nbRates : undefined;
    return {
      trailDto: {
        owner: 'trailence',
        uuid: pt.uuid,
        version: 1,
        createdAt: pt.createdAt,
        updatedAt: pt.updatedAt,

        name: pt.name,
        description: pt.description,
        location: pt.location,
        date: pt.date,
        dateTzOffset: pt.dateTzOffset,
        loopType: pt.loopType,
        activity: pt.activity,

        originalTrackUuid: pt.uuid,
        currentTrackUuid: pt.uuid,
        collectionUuid: 'trailence',

        sourceType: TrailSourceType.EXTERNAL,
        source: url,
        sourceDate: Date.now(),

        publicationData: {
          'lang': pt.lang,
          'nameTranslations': pt.nameTranslations,
          'descriptionTranslations': pt.descriptionTranslations,
        },
      },
      metadataDto: {
        owner: 'trailence',
        uuid: pt.uuid,
        createdAt: pt.createdAt,
        updatedAt: pt.updatedAt,

        distance: pt.distance,
        positiveElevation: pt.positiveElevation,
        negativeElevation: pt.negativeElevation,
        highestAltitude: pt.highestAltitude,
        lowestAltitude: pt.lowestAltitude,
        duration: pt.duration,
        startDate: pt.date,
        bounds: [[pt.boundsNorth, pt.boundsEast], [pt.boundsSouth, pt.boundsWest]],
        breaksDuration: pt.breaksDuration,
        estimatedDuration: pt.estimatedDuration,
        localUpdate: 0,
      },
      simplifiedTrackDto: {
        uuid: pt.uuid,
        points: simplifiedPoints,
      },
      infoDto: {
        fetchDate: Date.now(),
        uuid: pt.uuid,
        slug: pt.slug,
        info: {
          externalUrl: pt.sourceUrl ?? undefined,
          photos: pt.photos.sort((p1, p2) => p1.index - p2.index).map(p => ({
            description: p.description,
            time: p.date,
            tzOffset: p.dateTzOffset,
            pos: p.latitude && p.longitude ? {lat: PointDtoMapper.readCoordValue(p.latitude), lng: PointDtoMapper.readCoordValue(p.longitude)} : undefined,
            url: environment.apiBaseUrl + '/public/trails/v1/photo/' + pt.uuid + '/' + p.uuid,
          })),
          author: pt.authorAlias,
          authorAvatar: pt.authorAvatar,
          authorNbPublications: pt.authorNbPublications,
          authorNbComments: pt.authorNbComments,
          authorNbRates: pt.authorNbRates,
          authorPublicId: pt.authorPublicId,
          myUuid: pt.myUuid ?? undefined,
          itsMine: pt.itsMine ?? undefined,
          nbRate0: pt.nbRate0,
          nbRate1: pt.nbRate1,
          nbRate2: pt.nbRate2,
          nbRate3: pt.nbRate3,
          nbRate4: pt.nbRate4,
          nbRate5: pt.nbRate5,
          nbRates,
          rating: rating,
          lang: pt.lang ?? undefined,
          nameTranslations: pt.nameTranslations ?? undefined,
          descriptionTranslations: pt.descriptionTranslations ?? undefined,
        }
      }
    };
  }

  protected override fetchTrailById(uuid: string): Promise<Trail | null> {
    if (!TypeUtils.isUuid(uuid)) {
      // we may have the slug locally
      uuid = this._normalizeSlug(uuid);
      return firstValueFrom(this.tableInfos.getOneBy$('slug', uuid)).then(info => {
        if (info) return this.getTrail(info.uuid);
        return this._pending.requestSingle(uuid, () => firstValueFrom(
          this.injector.get(HttpService).get<PublicTrail>(environment.apiBaseUrl + '/public/trails/v1/trailBySlug/' + uuid).pipe(
            map(pt => {
              const dtos = this.publicTrailToDtos(pt);
              this.tableTrails.put(dtos.trailDto);
              this.tableMetadata.put(dtos.metadataDto);
              this.tableSimplifiedTracks.put(dtos.simplifiedTrackDto);
              this.tableInfos.put(dtos.infoDto);
              return new Trail(dtos.trailDto);
            }),
            catchError(e => {
              logger.error('Error getting public trail from slug', uuid, e);
              return of(null);
            }),
            defaultIfEmpty(null),
          )
        ));
      });
    }
    return this._pending.requestSingle(uuid, () => firstValueFrom(
      this.injector.get(HttpService).get<PublicTrail>(environment.apiBaseUrl + '/public/trails/v1/trailById/' + uuid).pipe(
        map(pt => {
          const dtos = this.publicTrailToDtos(pt);
          this.tableTrails.put(dtos.trailDto);
          this.tableMetadata.put(dtos.metadataDto);
          this.tableSimplifiedTracks.put(dtos.simplifiedTrackDto);
          this.tableInfos.put(dtos.infoDto);
          return new Trail(dtos.trailDto);
        }),
        catchError(e => {
          logger.error('Error getting public trail from uuid', uuid, e);
          return of(null);
        }),
        defaultIfEmpty(null),
      )
    ));
  }

  protected override fetchMetadataById(uuid: string): Promise<TrackMetadataSnapshot | null> {
    return this.fetchTrailById(uuid).then(t => {
      if (!t) return null;
      return this.getMetadata(t.uuid);
    });
  }

  protected override fetchSimplifiedTrackById(uuid: string): Promise<SimplifiedTrackSnapshot | null> {
    return this.fetchTrailById(uuid).then(t => {
      if (!t) return null;
      return this.getSimplifiedTrack(t.uuid);
    });
  }

  protected override fetchInfoById(uuid: string): Promise<TrailInfo | null> {
    return this.fetchTrailById(uuid).then(t => {
      if (!t) return null;
      return this.getInfo(t.uuid);
    });
  }

  protected override fetchInfosByIds(uuids: string[]): Promise<{ uuid: string; info: TrailInfo; }[]> {
    return this.fetchTrailsByIds(uuids)
    .then(trails => this.getInfos(trails.map(t => t.uuid)));
  }

  protected override fetchFullTrackById(uuid: string): Promise<Track | null> {
    return this._pendingFullTrack.request(uuid, () =>
      firstValueFrom(this.injector.get(HttpService).get<PublicTrack>(environment.apiBaseUrl + '/public/trails/v1/track/' + uuid))
      .then(pt => {
        const dto: TrackDto = {
          ...pt,
          owner: 'trailence',
          uuid: uuid,
          version: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        this.tableFullTracks.put(dto);
        return new Track(dto, false, this.injector.get(PreferencesService), this.injector.get(OfflineMapService), this.injector.get(WorkerService), this.injector.get(TrackComputedDataCacheService), this.injector.get(NetworkService));
      })
    );
  }

  public override canSearchBubbles(): boolean {
    return true;
  }

  public override searchBubbles(bounds: EarthBBox, zoom: number, filters: Filters, lang: string): Observable<SearchBubblesResult> {
    const topLeft = projectEarthPointForZoom({lat: bounds.maxlat, lng: bounds.minlng}, zoom);
    const bottomRight = projectEarthPointForZoom({lat: bounds.minlat, lng: bounds.maxlng}, zoom);
    const startY = Math.floor(topLeft.y / 128);
    const endY = Math.floor(bottomRight.y / 128);
    const startX = Math.floor(topLeft.x / 128);
    const endX = Math.floor(bottomRight.x / 128);
    const nbTilesByY = (4 << zoom);
    const nbTilesByX = (2 << zoom);
    const xs = new Set<number>();
    for (let x = startX; x <= endX; ++x) {
      let v = x;
      while (v < 0) v += nbTilesByY;
      while (v >= nbTilesByY) v -= nbTilesByY;
      xs.add(v);
    }
    const ys = new Set<number>();
    for (let y = startY; y <= endY; ++y) {
      let v = y;
      while (v < 0) v += nbTilesByX;
      while (v >= nbTilesByX) v -= nbTilesByX;
      ys.add(v);
    }
    const tiles: number[] = [];
    for (const y of ys) {
      for (const x of xs) {
        tiles.push(y * nbTilesByY + x);
      }
    }
    const textSearch = filters.search.trim();
    const searchFilters = {
      duration: filters.duration,
      estimatedDuration: filters.estimatedDuration,
      distance: filters.distance,
      positiveElevation: filters.positiveElevation,
      negativeElevation: filters.negativeElevation,
      altitude: filters.altitude,
      loopTypes: filters.loopTypes.selected,
      activities: filters.activities.selected,
      rate: filters.rate,
      textSearch: textSearch.length > 0 ? textSearch : null,
      textSearchLang: lang,
    };
    return this.injector.get(HttpService).post<{trailsByTile: {tile: number, nbTrails: number}[], uuids: string[] | null | undefined}>
      (environment.apiBaseUrl + '/public/trails/v1/countByTile', {zoom, tiles, filters: searchFilters, returnUuidsWhenLessThan: 100})
    .pipe(
      map(result => ({
        trailsByTile: result.trailsByTile.map(r => ({
          pos: unprojectToEarthPointForZoom({x: (r.tile % nbTilesByY) * 128 + 64, y: Math.floor(r.tile / nbTilesByY) * 128 + 64}, zoom),
          count: r.nbTrails,
        })),
        uuids: result.uuids,
      }))
    );
  }

}

export interface PublicTrail {
  uuid: string;
  slug: string;
  createdAt: number;
  updatedAt: number;
  authorAlias?: string;
  authorAvatar?: string;
  authorPublicId?: string;
  authorNbPublications?: number;
  authorNbComments?: number;
  authorNbRates?: number;
  myUuid?: string;
  itsMine?: boolean;

  name: string;
  description: string;
  location: string;
  date: number;
  dateTzOffset?: number;

  distance: number;
  positiveElevation?: number;
  negativeElevation?: number;
  highestAltitude?: number;
  lowestAltitude?: number;
  duration?: number;
  breaksDuration: number;
  estimatedDuration: number;

  loopType: string;
  activity: string;

  boundsNorth: number;
  boundsSouth: number;
  boundsWest: number;
  boundsEast: number;

  nbRate0: number;
  nbRate1: number;
  nbRate2: number;
  nbRate3: number;
  nbRate4: number;
  nbRate5: number;

  simplifiedPath: number[];
  photos: PublicPhoto[];

  lang: string;
  nameTranslations?: {[key: string]: string};
  descriptionTranslations?: {[key: string]: string};

  sourceUrl?: string;
}

export interface PublicPhoto {
  uuid: string;
  description: string;
  date?: number;
  dateTzOffset?: number;
  latitude?: number;
  longitude?: number;
  index: number;
}

export interface PublicTrack {
  s: SegmentDto[];
  wp: WayPointDto[];
}
