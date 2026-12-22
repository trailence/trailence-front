import { Injectable, Injector } from '@angular/core';
import { FetchSourcePlugin, PhotoInfo, SearchResult, TrailInfo } from './fetch-source.interfaces';
import { Trail } from '@trailence/model/trail';
import { BehaviorSubject, catchError, combineLatest, debounceTime, EMPTY, filter, first, from, map, merge, Observable, of, Subscriber, switchMap, take } from 'rxjs';
import { Track } from '@trailence/model/track';
import { Photo } from '@trailence/model/photo';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { filterTimeout } from '@trailence/utils/rxjs/filter-timeout';
import { SimplifiedTrackSnapshot, TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { NetworkService } from '../network/network.service';
import { ApiError } from '../http/api-error';
import { TrailencePlugin } from './trailence.plugin';
import { getLogger } from '@trailence/utils/console';
import { EarthBBox } from '@trailence/utils/latlng';
import { combineLatestSafe } from '@trailence/utils/rxjs/combineLatestSafe';

const logger = getLogger('fetch-source.service');

@Injectable({providedIn: 'root'})
export class FetchSourceService {

  private readonly ready$ = new BehaviorSubject<boolean>(false);
  private readonly plugins$ = new BehaviorSubject<FetchSourcePlugin[]>([]);

  constructor(
    private readonly injector: Injector,
  ) {
    this.load();
  }

  private load(): void {
    void Promise.all([
      import('./trailence.plugin').then(m => new m.TrailencePlugin(this.injector)),
      import('./link.plugin').then(m => new m.LinkPlugin(this.injector)),
      import('./visorando.plugin').then(m => new m.VisorandoPlugin(this.injector)),
      import('./outdoor.plugin').then(m => new m.OutdoorPlugin(this.injector)),
      import('./osm.plugin').then(m => new m.OsmPlugin(this.injector)),
    ])
    .then(list => {
      const newPlugins = [...this.plugins$.value];
      for (const p of list) {
        if (!newPlugins.some(pi => pi.name === p.name)) newPlugins.push(p);
      }
      this.plugins$.next(newPlugins);
      logger.info('Fetch plugins loaded', newPlugins.map(p => p.name));
      combineLatestSafe(newPlugins.map(p => p.ready$)).pipe(
        filter(ready => ready.every(Boolean)),
        first(),
      ).subscribe(() => {
        this.ready$.next(true);
        logger.info('Fetch plugins ready', newPlugins.map(p => p.name));
      })
    });
  }

  public getAllPlugins$(): Observable<FetchSourcePlugin[]> {
    return this.plugins$;
  }

  public getAllowedPlugins$(): Observable<FetchSourcePlugin[]> {
    return this.plugins$.pipe(
      switchMap(plugins =>
        (plugins.length === 0 ? of([]) : combineLatest(plugins.map(p => p.allowed$))).pipe(
          map(allowed => {
            const result: FetchSourcePlugin[] = [];
            for (let i = 0; i < plugins.length; ++i)
              if (allowed[i]) result.push(plugins[i]);
            return result;
          })
        )
      )
    );
  }

  public get canSearch$(): Observable<boolean> {
    return this.plugins$.pipe(
      switchMap(plugins => plugins.length === 0 ? of([]) : combineLatest(plugins.map(p => p.allowed$))),
      map(allowed => allowed.some(a => !!a))
    );
  }

  public get canImportFromUrl$(): Observable<boolean> {
    return this.plugins$.pipe(
      switchMap(plugins => plugins.length === 0 ? of([]) : combineLatest(plugins.map(p => p.allowed$.pipe(map(a => ({p, a})))))),
      map(plugins => plugins.some(p => p.a && p.p.canFetchFromUrl))
    );
  }

  public get canImportFromUrl(): boolean {
    return this.plugins$.value.some(p => p.allowed && p.canFetchFromUrl);
  }

  public waitReady$(): Observable<boolean> {
    return this.ready$.pipe(filterTimeout(r => r, 10000, () => false));
  }

  public get isReady$(): Observable<boolean> { return this.ready$; }

  public canFetchTrailInfo(url: string): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailInfoByUrl(url)) return plugin;
    }
    return undefined;
  }

  public fetchTrailInfo(url: string): Promise<TrailInfo | null> {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailInfoByUrl(url))
        return plugin.fetchTrailInfoByUrl(url);
    }
    return Promise.reject();
  }

  public canFetchTrailByUrl(url: string): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByUrl(url)) return plugin;
    }
    return undefined;
  }

  public fetchTrailByUrl(url: string): Promise<Trail | null> {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByUrl(url)) return plugin.fetchTrailByUrl(url);
    }
    return Promise.resolve(null);
  }

  public canFetchTrailsByUrl(url: string): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailsByUrl(url)) return plugin;
    }
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByUrl(url)) return plugin;
    }
    return undefined;
  }

  public fetchTrailsByUrl(url: string): Promise<Trail[]> {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailsByUrl(url)) {
        return plugin.fetchTrailsByUrl(url)
        .then(async trails => {
          if (trails.length > 0) return trails;
          const trail = await plugin.fetchTrailByUrl(url);
          return trail ? [trail] : [];
        });
      }
    }
    return this.fetchTrailByUrl(url).then(trail => trail ? [trail] : []);
  }

  public canFetchTrailByContent(html: Document): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByContent(html)) return plugin;
    }
    return undefined;
  }

  public canFetchTrailsByContent(html: Document): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailsByContent(html)) return plugin;
    }
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByContent(html)) return plugin;
    }
    return undefined;
  }

  public fetchTrailByContent(html: Document): Promise<Trail | null> {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByContent(html)) return plugin.fetchTrailByContent(html);
    }
    return Promise.resolve(null);
  }

  public fetchTrailsByContent(html: Document): Promise<Trail[]> {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailsByContent(html))
        return plugin.fetchTrailsByContent(html);
    }
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailByContent(html))
        return plugin.fetchTrailByContent(html).then(trail => trail ? [trail] : []);
    }
    return Promise.resolve([]);
  }

  public searchByArea(bounds: EarthBBox, limit: number, plugins?: string[]): Observable<SearchResult> {
    const list = this.plugins$.value.filter(plugin => (!plugins || plugins.includes(plugin.name)) && plugin.canSearchByArea());
    if (list.length === 0) return of({trails: [], end: true, tooManyResults: false});
    let tooMany = false;
    const end: string[] = [];
    return merge(
      ...list.map(plugin =>
        plugin.searchByArea(bounds, Math.floor(limit / list.length)).pipe(
          map(result => {
            tooMany ||= result.tooManyResults;
            if (result.end) end.push(plugin.owner);
            return {trails: result.trails, end: end.length === list.length, tooManyResults: tooMany};
          }),
          catchError(e => {
            logger.error('Error searching trails on ', plugin.name, e);
            return of({trails: [], end: true, tooManyResults: false});
          })
        )
      )
    );
  }

  public plugin$(name: string): Observable<FetchSourcePlugin | undefined> {
    return this.plugins$.pipe(
      firstTimeout(plugins => !!plugins?.find(p => p.owner === name), 5000, () => undefined as FetchSourcePlugin[] | undefined),
      filterDefined(),
      map(plugins => plugins.find(p => p.owner === name)),
    );
  }

  private promiseToObservable<T>(description: string, promise: () => Promise<T>, shouldRetry: (e: T) => boolean, onerror: () => T): Observable<T> {
    return new Observable<T>(subscriber => {
      this.fetchPromise(description, promise, shouldRetry, onerror, subscriber, 1);
    });
  }

  private fetchPromise<T>(description: string, promise: () => Promise<T>, shouldRetry: (e: T) => boolean, onerror: () => T, subscriber: Subscriber<T>, trial: number): void {
    promise()
    .then(element => {
      subscriber.next(element);
      if (trial >= 5 || !shouldRetry(element)) {
        subscriber.complete();
        return;
      }
      this.retryPromise(description, promise, shouldRetry, onerror, subscriber, trial + 1);
    })
    .catch(e => {
      logger.warn('Cannot fetch ' + description + ' (try ' + trial + '/5)');
      subscriber.next(onerror());
      if (trial >= 5 || (e instanceof ApiError && e.httpCode >= 400)) {
        logger.error('Fetch ' + description + ' failed after ' + trial + ' attempts', e);
        subscriber.complete();
        return;
      }
      this.retryPromise(description, promise, shouldRetry, onerror, subscriber, trial + 1);
    });
  }

  private retryPromise<T>(description: string, promise: () => Promise<T>, shouldRetry: (e: T) => boolean, onerror: () => T, subscriber: Subscriber<T>, trial: number): void {
    this.injector.get(NetworkService).internet$.pipe(debounceTime(1000), filter(connected => connected), take(1)).subscribe(
      () => this.fetchPromise(description, promise, shouldRetry, onerror, subscriber, trial)
    );
  }

  public getTrail$(owner: string, uuid: string): Observable<Trail | null> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('trail from ' + owner, () => plugin.getTrail(uuid), t => !t, () => null)
        : of(null)
      )
    );
  }

  public getMetadata$(owner: string, uuid: string): Observable<TrackMetadataSnapshot | null> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('metadata from ' + owner, () => plugin.getMetadata(uuid), t => !t, () => null)
        : of(null)
      )
    );
  }

  public getMetadataList$(list: {owner: string, uuid: string}[]): Observable<TrackMetadataSnapshot[]> {
    const byPlugin = new Map<string, string[]>();
    for (const item of list) {
      let list = byPlugin.get(item.owner);
      if (!list) {
        list = [];
        byPlugin.set(item.owner, list);
      }
      list.push(item.uuid);
    }
    const result: Observable<TrackMetadataSnapshot[]>[] = [];
    for (const entry of byPlugin.entries()) {
      result.push(this.plugin$(entry[0]).pipe(switchMap(plugin => plugin ? from(plugin.getMetadataList(entry[1])) : of([]))));
    }
    if (result.length === 0) return of([]);
    return combineLatest(result).pipe(map(lists => {
      const all: TrackMetadataSnapshot[] = [];
      for (const l of lists) all.push(...l);
      return all;
    }))
  }

  public getSimplifiedTrack$(owner: string, uuid: string): Observable<SimplifiedTrackSnapshot | null> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('simplified track from ' + owner, () => plugin.getSimplifiedTrack(uuid), t => !t, () => null)
        : of(null)
      )
    );
  }

  public getFullTrack$(owner: string, uuid: string): Observable<Track | null> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('full track from ' + owner, () => plugin.getFullTrack(uuid), t => !t, () => null)
        : of(null)
      )
    );
  }

  public getPhotos$(owner: string, uuid: string): Observable<Photo[]> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => {
        if (!plugin) return of([]);
        return this.promiseToObservable('photos from ' + owner, () => plugin.getInfo(uuid), i => !i, () => null).pipe(
          map(info => {
            if (!info?.photos) return [];
            return info.photos.map(
              (p, index) => this.toPhoto(p, owner, uuid, index)
            );
          })
        );
      })
    );
  }

  public toPhoto(photoInfo: PhotoInfo, owner: string, trailUuid: string, index: number): Photo {
    const photo = new Photo({
      owner,
      trailUuid,
      description: photoInfo.description,
      uuid: photoInfo.url,
      dateTaken: photoInfo.time,
      dateTakenTzOffset: photoInfo.tzOffset,
      index,
    });
    photo.latitude = photoInfo.pos?.lat;
    photo.longitude = photoInfo.pos?.lng;
    return photo;
  }

  public getTrailInfo$(owner: string, uuid: string): Observable<TrailInfo | null> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('trail info from ' + owner, () => plugin.getInfo(uuid), i => !i, () => null)
        : of(null)
      )
    );
  }

  public getTrailsInfo$(owner: string, uuids: string[]): Observable<{uuid: string, info: TrailInfo}[]> {
    return this.plugin$(owner).pipe(
      switchMap(plugin => plugin ?
        this.promiseToObservable('trail info from ' + owner, () => plugin.getInfos(uuids), i => !i, () => [])
        : of([])
      )
    );
  }

  public getTrailsInfos$(ids: {owner: string, uuid: string}[]): Observable<{owner: string, uuid: string, info: TrailInfo}[]> {
    if (ids.length === 0) return of([]);
    const owners: string[] = [];
    for (const id of ids) if (!owners.includes(id.owner)) owners.push(id.owner);
    if (owners.length === 1) return this.getTrailsInfo$(owners[0], ids.map(i => i.uuid)).pipe(map(l => l.map(e => ({owner: owners[0], ...e}))));
    return combineLatest(owners.map(owner => {
      const uuids: string[] = [];
      for (const id of ids) if (id.owner === owner) uuids.push(id.uuid);
      return this.getTrailsInfo$(owner, uuids).pipe(map(l => l.map(e => ({owner, ...e}))));
    })).pipe(map(results => {
      const r: {owner: string, uuid: string, info: TrailInfo}[] = [];
      for (const result of results) r.push(...result);
      return r;
    }));
  }

  public getPluginByOwner(owner: string): FetchSourcePlugin | undefined {
    return this.plugins$.value.find(p => p.owner === owner);
  }

  public getPluginByOwner$(owner: string): Observable<FetchSourcePlugin | undefined> {
    return this.plugins$.pipe(map(plugins => plugins.find(p => p.owner === owner)));
  }

  public getPluginByUrl(url: string): FetchSourcePlugin | undefined {
    for (const plugin of this.plugins$.value) {
      if (plugin.canFetchTrailInfoByUrl(url) || plugin.canFetchTrailByUrl(url))
        return plugin;
    }
    return undefined;
  }

  public getPluginBySource(source?: string): FetchSourcePlugin | undefined {
    if (!source) return undefined;
    for (const plugin of this.plugins$.value) {
      if (plugin.name === source || plugin.owner === source || plugin.canFetchTrailInfoByUrl(source) || plugin.canFetchTrailByUrl(source))
        return plugin;
    }
    return undefined;
  }

  public getPluginByName(name: string): FetchSourcePlugin | undefined {
    return this.plugins$.value.find(p => p.name === name);
  }

  public getPluginsByName(names: string[]): FetchSourcePlugin[] {
    return this.plugins$.value.filter(p => names.includes(p.name));
  }

  public getTrailence(): TrailencePlugin | undefined {
    return this.getPluginByName('Trailence') as TrailencePlugin;
  }

  public getTrailence$(): Observable<TrailencePlugin> {
    return this.plugins$.pipe(
      switchMap(plugins => {
        const trailence = plugins.find(p => p.name === 'Trailence');
        if (!trailence) return EMPTY;
        return of(trailence as TrailencePlugin)
      })
    );
  }

  public getExternalUrl$(owner: string, uuid: string): Observable<string | null> {
    return this.plugin$(owner).pipe(switchMap(plugin => plugin ? from(plugin.getInfo(uuid).then(i => i?.externalUrl ?? null)) : of(null)));
  }

}
