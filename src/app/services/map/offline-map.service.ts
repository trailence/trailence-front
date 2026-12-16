import { Injectable, Injector, NgZone, OnDestroy } from '@angular/core';
import { MapLayersService } from './map-layers.service';
import { Progress, ProgressService } from '../progress/progress.service';
import { I18nService } from '../i18n/i18n.service';
import { Observable, bufferCount, catchError, combineLatest, firstValueFrom, from, map, merge, of, switchMap, tap, zip } from 'rxjs';
import { RequestLimiter } from '@trailence/utils/request-limiter';
import { BinaryContent } from '@trailence/utils/binary-content';
import { PreferencesService } from '../preferences/preferences.service';
import { ErrorService } from '../progress/error.service';
import { I18nError, TranslatedString } from '../i18n/i18n-string';
import { Db } from '../database/storage/db';
import { BlobDto, DbTablesMetaBlob } from '../database/storage/db-tables-meta-blob';
import { DbTable, DbTableWhereLessThan } from '../database/storage/db-table';
import { Pois } from './pois';
import { AssetsService } from '../assets/assets.service';
import { Ways } from './ways';
import { POI_TYPES, POIType } from './poi';
import { CleanupService } from '../database/cleanup/cleanup.service';
import { getLogger } from '@trailence/utils/console';
import { EarthBBox } from '@trailence/utils/latlng';
import { MapLayer } from './layers/map-layer';
import { Point2D } from '@trailence/utils/geometry-utils';

const logger = getLogger('offline-map.service');

interface TileMetadata {
  key: string;
  size: number;
  date: number;
}

@Injectable({
  providedIn: 'root'
})
export class OfflineMapService implements OnDestroy {

  private readonly db: Db;
  private readonly tilesTables = new Map<string, DbTablesMetaBlob<TileMetadata>>();
  private _destroyed = false;

  readonly pois: Pois;
  readonly ways: Ways;

  readonly geoDataVersion = 1;

  constructor(
    private readonly layers: MapLayersService,
    private readonly preferencesService: PreferencesService,
    private readonly ngZone: NgZone,
    private readonly injector: Injector,
  ) {
    const tables: DbTable<any>[] = [];
    for (const layer of this.layers.getAllPossibleLayersNames()) {
      const layerTables = new DbTablesMetaBlob<TileMetadata>(injector, layer, 'meta', 'tiles', 'key, date', 'key');
      this.tilesTables.set(layer, layerTables);
      tables.push(...layerTables.getTables());
    }
    this.pois = new Pois(injector);
    tables.push(this.pois.table);
    this.ways = new Ways(injector);
    tables.push(this.ways.table);
    this.db = new Db(injector, 'trailence_offline_map', false, false, tables);
    this.db.onClosed$.subscribe(() => this.unregisterCleaning())
    this.db.dbReady$.subscribe(ready => {
      if (ready) this.registerCleaning();
    });
    this.db.addHookBeforeCreatingDb(() => import('../database/storage/migrate-db-from-user-to-global').then(module => module.migrateLatestUserDbToGlobalDb('trailence_offline_map', injector)));
    // delayed start as non required at the beginning
    injector.get(NgZone).runOutsideAngular(() => setTimeout(() => { if (!this._destroyed) this.db.start(); }, 2500));
  }

  ngOnDestroy(): void {
    this._destroyed = true;
    this.pois.stop();
    this.ways.stop();
    void this.db.stop();
  }

  public getPoiIcon$(type: POIType) {
    return this.injector.get(AssetsService).getIcon('poi-' + type, true);
  }

  public save(layer: MapLayer, toDownload: Map<number, Point2D[]>): void {
    const table = this.tilesTables.get(layer.name);
    if (!table) return;
    new Saver(table, layer, toDownload, this.injector).start();

  }

  public saveOsm(bounds: EarthBBox[]): void {
    for (const b of bounds) {
      // TODO progress
      this.pois.getPois(b, POI_TYPES).subscribe();
      this.ways.getWays(b, true).subscribe();
    }
  }

  public getTilesToDownload(tiles: Point2D[], zoomLevel: number, layerName: string): Promise<Point2D[]> {
    const table = this.tilesTables.get(layerName);
    if (!table) return Promise.resolve([]);
    const maxCacheValidDate = Date.now() - this.injector.get(PreferencesService).preferences.offlineMapMaxKeepDays * 24 * 60 * 60 * 1000;
    const toSearch = tiles.map(tile => '' + zoomLevel + '_' + tile.y + '_' + tile.x);
    return firstValueFrom(table.metadata.getByKeys$(toSearch))
    .then(metas => {
      const byKey = new Map<string, TileMetadata>(metas.map(m => [m.key, m]));
      const result: Point2D[] = [];
      for (const tile of tiles) {
        const key = '' + zoomLevel + '_' + tile.y + '_' + tile.x;
        const meta = byKey.get(key);
        if (!meta || meta.date <= maxCacheValidDate) result.push(tile);
      }
      return result;
    })
  }

  public getTile(layerName: string, x: number, y: number, z: number): Observable<BinaryContent | undefined> {
    return this.ngZone.runOutsideAngular(() => {
      const table = this.tilesTables.get(layerName);
      if (!table) return of(undefined);
      const contentType = this.layers.getLayer(layerName)?.mimeFormat;
      return table.getBlob$('' + z + '_' + y + '_' + x, true, contentType).pipe(map(b => b ? new BinaryContent(b) : undefined));
    });
  }

  public computeContent(): Observable<{items: number, size: number}> {
    const startTime = Date.now();
    return combineLatest(this.layers.getAllLayers('raster').map(layer => this.computeLayerContent(layer.name))).pipe(
      map(list => {
        const result = {items: 0, size: 0};
        for (const layer of list) {
          result.items += layer.items;
          result.size += layer.size;
        }
        logger.info('Offline map counters computed in ' + (Date.now() - startTime) + 'ms.', result);
        return result;
      })
    );
  }

  private computeLayerContent(name: string): Observable<{items: number, size: number}> {
    const result = {items: 0, size: 0};
    const table = this.tilesTables.get(name);
    if (!table) return of(result);
    return table.metadata.count$().pipe(
      switchMap(count => {
        result.items = count;
        if (count === 0) return of(result);
        const next = (i: number): Observable<boolean> => {
          const next$ = table.metadata.getPage$(i, i + 50000 > count ? count - i : 50000).pipe(
            map(items => {
              for (const item of items) result.size += item.size;
              return true;
            })
          )
          return i + 50000 > count ? next$ : next$.pipe(switchMap(() => next(i + 50000)));
        };
        return next(0);
      }),
      map(() => result),
    );
  }

  private unregisterCleaning(): void {
    if (this._destroyed) return;
    const service = this.injector.get(CleanupService);
    for (const layer of this.layers.getAllPossibleLayersNames()) {
      service.remove('offline-map-' + layer);
    }
  }

  private registerCleaning(): void {
    if (this._destroyed) return;
    const service = this.injector.get(CleanupService);
    for (const layer of this.layers.getAllPossibleLayersNames()) {
      service.add({
        id: 'offline-map-' + layer,
        name: 'Offline map ' + layer,
        every: 7 * 24 * 60 * 60 * 1000,
        execute: () => this.cleanExpiredLayer(layer)
      });
    }
  }

  private cleanExpiredLayer(layerName: string): Promise<string> {
    const table = this.tilesTables.get(layerName);
    if (!table) return Promise.resolve('table not found');
    return firstValueFrom(
      table.metadata.keysWhere$(new DbTableWhereLessThan('date', Date.now() - this.preferencesService.preferences.offlineMapMaxKeepDays * 24 * 60 * 60 * 1000))
      .pipe(
        switchMap(keys => table.deleteMany$(keys).pipe(map(() => '' + keys.length)))
      )
    );
  }

  public removeAll(): Observable<any> {
    const deletes$ = Array.from(this.tilesTables.values())
      .map(table => table.deleteAll$());
    if (deletes$.length === 0) return of(null);
    return zip(deletes$);
  }

}

class Saver {

  constructor(
    private readonly table: DbTablesMetaBlob<TileMetadata>,
    private readonly layer: MapLayer,
    private readonly toDownload: Map<number, Point2D[]>,
    private readonly injector: Injector,
  ) {
    this.limiter = new RequestLimiter(layer.maxConcurrentRequests);
    this.i18n = injector.get(I18nService);
    this.mapLayerService = injector.get(MapLayersService);
    this.progress = injector.get(ProgressService).create(new TranslatedString('offline_map.downloading.progress_title', [layer.displayName]).translate(this.i18n), 1, () => {
      this.cancelled = true;
      this.limiter.cancel();
      return Promise.resolve();
    });
    this.zooms = Array.from(toDownload.keys()).sort((a, b) => a - b);
    this.currentZoom = 0;
  }

  private readonly zooms: number[];

  public start(): void {
    setTimeout(() => {
      void this.process(0)
      .then(() => {
        // TODO retry errors
        this.progress.done();
        let nbErrors = 0;
        for (const [_, tiles] of this.errorsByZoom) {
          nbErrors += tiles.length;
        }
        if (nbErrors > 0) this.injector.get(ErrorService).addError(new I18nError('errors.download_offline_map', [nbErrors]));
      })
    }, 0);
  }

  private readonly limiter: RequestLimiter;
  private readonly progress: Progress;
  private readonly i18n: I18nService;
  private readonly mapLayerService: MapLayersService;

  private cancelled = false;
  private currentZoom: number;
  private readonly errorsByZoom = new Map<number, Point2D[]>();

  private process(zoomIndex: number): Promise<any> {
    this.currentZoom = zoomIndex;
    const zoomLevel = this.zooms[zoomIndex];
    return this.downloadTiles(zoomLevel, this.toDownload.get(zoomLevel)!)
    .then(() => {
      if (this.currentZoom === this.zooms.length - 1 || this.cancelled) return;
      return this.process(this.currentZoom + 1);
    })
  }

  private getDbKey(x: number, y: number, z: number): string {
    return '' + z + '_' + y + '_' + x;
  }

  private downloadTiles(zoomLevel: number, tiles: Point2D[]): Promise<any> {
    this.progress.workDone = 0;
    this.progress.workAmount = tiles.length + 1;
    this.progress.subTitle = 'Zoom ' + zoomLevel + ': 0/' + tiles.length;
    let done = 0;
    const processNext1000 = (startIndex: number) => new Promise(resolve => {
      const requests: Observable<{blob: Blob | undefined, key: string, tile: Point2D, error: any}>[] = [];
      for (let i = startIndex; i < startIndex + 1000 && i < tiles.length; ++i) {
        const c = tiles[i];
        const key = this.getDbKey(c.x, c.y, zoomLevel);
        requests.push(this.limiter.add(() =>
          this.layer.download(c.x, c.y, zoomLevel)
          .pipe(
            switchMap(result => {
              if (result instanceof BinaryContent)
                return from(result.toBlob()).pipe(map(blob => ({blob, key, tile: c, error: undefined})));
              return of({blob: undefined, key, tile: c, error: new Error(result.message)});
            }),
            catchError(e => of({blob: undefined, key, tile: c, error: e})),
          )
        ));
      }
      merge(...requests).pipe(
        bufferCount(50),
        switchMap(bunch => {
          const metadata: TileMetadata[] = [];
          const tiles: BlobDto[] = [];
          for (const response of bunch) {
            if (response.error === undefined) {
              metadata.push({
                key: response.key,
                size: response.blob!.size,
                date: Date.now(),
              });
              tiles.push({
                key: response.key,
                blob: response.blob!,
              });
            } else {
              logger.error('Error loading map tile', response.error);
              const errors = this.errorsByZoom.get(zoomLevel);
              if (errors) errors.push(response.tile);
              else this.errorsByZoom.set(zoomLevel, [response.tile]);
            }
          }
          return metadata.length === 0 ? of(bunch.length) : this.table.setMany$(metadata, tiles).pipe(
            map(() => bunch.length),
            catchError(e => {
              logger.error('Error storing map tiles', e);
              const errors = this.errorsByZoom.get(zoomLevel);
              if (errors) errors.push(...bunch.map(r => r.tile));
              else this.errorsByZoom.set(zoomLevel, bunch.map(r => r.tile));
              return of(bunch.length);
            })
          );
        }),
        tap(bunch => {
          done += bunch;
          logger.info('Downloaded', this.layer.name, zoomLevel, done, tiles.length);
          this.progress.subTitle = 'Zoom ' + zoomLevel + ': ' + done + '/' + tiles.length;
          this.progress.addWorkDone(bunch);
        })
      ).subscribe({
        complete: () => {
          if (this.cancelled) {
            resolve(false);
            return;
          }
          if (startIndex + 1000 >= tiles.length) {
            resolve(true);
          } else {
            void processNext1000(startIndex + 1000).then(resolve);
          }
        }
      });
    });
    return processNext1000(0);
  }

}
