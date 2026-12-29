import { Injector } from '@angular/core';
import { FetchSourcePlugin, TrailInfo } from './fetch-source.interfaces';
import { TrailDto } from '@trailence/model/dto/trail';
import { TrackDto } from '@trailence/model/dto/track';
import { TrackDatabase } from '../database/track-database';
import { Trail } from '@trailence/model/trail';
import { PreferencesService } from '../preferences/preferences.service';
import { Track } from '@trailence/model/track';
import { TrackEditionService } from '../track-edition/track-edition.service';
import { filterItemsDefined } from '@trailence/utils/rxjs/filter-defined';
import { SimplifiedPoint, SimplifiedTrackSnapshot, TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { debounceTime, firstValueFrom } from 'rxjs';
import { OfflineMapService } from '../map/offline-map.service';
import { WorkerService } from '@trailence/worker/web-app';
import { CleanupService } from '../database/cleanup/cleanup.service';
import { TrackComputedDataCacheService } from '../database/track-computed-data-cache.service';
import { NetworkService } from '../network/network.service';
import { Db } from '../database/storage/db';
import { DbTableDelayed } from '../database/storage/db-table-delayed';
import { DbTable, DbTableWhereLessThan } from '../database/storage/db-table';

export interface TrailInfoBaseDto {
  info: TrailInfo;
  fetchDate: number;
}

export interface SimplifiedTrackDto {
  uuid: string;
  points: SimplifiedPoint[];
}

const EXPIRATION_TIMEOUT = 7 * 24 * 60 * 60 * 1000;

export abstract class PluginWithDb<TRAIL_INFO_DTO extends TrailInfoBaseDto> extends FetchSourcePlugin {

  constructor(
    injector: Injector,
    searchTrailsFeatureName: string | undefined,
    dbName: string,
    trailInfosKeys: string,
    trailInfoId: string,
    dbByUser: boolean = false,
    private readonly refreshAfter?: number,
  ) {
    super(injector, searchTrailsFeatureName);
    this.tableInfos = new DbTableDelayed<TRAIL_INFO_DTO>(
      injector,
      new DbTable<TRAIL_INFO_DTO>(injector, 'infos', trailInfosKeys + ', fetchDate', trailInfoId).disableBackup(),
      trailInfoId,
      100, 20000, 10000
    );
    this.tableTrails = new DbTableDelayed<TrailDto>(
      injector,
      new DbTable<TrailDto>(injector, 'trails', 'uuid', 'uuid').disableBackup(),
      'uuid',
      100, 20000, 10000
    );
    this.tableFullTracks = new DbTableDelayed<TrackDto>(
      injector,
      new DbTable<TrackDto>(injector, 'full_tracks', 'uuid', 'uuid').disableBackup(),
      'uuid',
      5, 1000, 250
    );
    this.tableSimplifiedTracks = new DbTableDelayed<SimplifiedTrackDto>(
      injector,
      new DbTable<SimplifiedTrackDto>(injector, 'simplified_tracks', 'uuid', 'uuid').disableBackup(),
      'uuid',
      10, 2000, 500
    );
    this.tableMetadata = new DbTableDelayed<TrackMetadataSnapshot>(
      injector,
      new DbTable<TrackMetadataSnapshot>(injector, 'metadata', 'uuid', 'uuid').disableBackup(),
      'uuid',
      100, 15000, 5000
    );
    this.db = new Db(injector, dbName, dbByUser, true, [
      this.tableInfos.table,
      this.tableTrails.table,
      this.tableFullTracks.table,
      this.tableSimplifiedTracks.table,
      this.tableMetadata.table,
    ]);
    this.db.dbReady$.subscribe(ready => {
      if (ready) {
        this.injector.get(CleanupService).add({
          id: 'fetch-plugin.' + this.owner,
          name: 'Plugin ' + this.name,
          every: 3 * 24 * 60 * 60 * 1000,
          execute: () => this.clean(),
        });
      } else this.injector.get(CleanupService).remove('fetch-plugin.' + this.owner);
    });
    this.db.start(this._allowed$.pipe(
      debounceTime(1000), // delayed to let more critical stuff to be initialized
    ));
  }

  private readonly db: Db;
  protected readonly tableInfos: DbTableDelayed<TRAIL_INFO_DTO>;
  protected readonly tableTrails: DbTableDelayed<TrailDto>;
  protected readonly tableFullTracks: DbTableDelayed<TrackDto>;
  protected readonly tableSimplifiedTracks: DbTableDelayed<SimplifiedTrackDto>;
  protected readonly tableMetadata: DbTableDelayed<TrackMetadataSnapshot>;

  public override getTrail(uuid: string): Promise<Trail | null> {
    return firstValueFrom(this.tableTrails.getByKey$(uuid)).then(t => t ? new Trail(t) : this.fetchTrailById(uuid));
  }

  public override getTrails(uuids: string[]): Promise<Trail[]> {
    return firstValueFrom(this.tableTrails.getByKeysOrUndefined$(uuids))
    .then(dtos => {
      const result: Trail[] = [];
      const toFetch: string[] = [];
      for (let i = 0; i < dtos.length; ++i)  {
        const dto = dtos[i];
        if (dto) result.push(new Trail(dto));
        else toFetch.push(uuids[i]);
      }
      if (toFetch.length === 0) return result;
      return this.fetchTrailsByIds(toFetch)
      .then(fetched => {
        result.push(...fetched);
        return result;
      })
    })
  }

  public override forceRefresh(uuid: string): Promise<Trail | null> {
    return this.fetchTrailById(uuid);
  }

  protected fetchTrailById(uuid: string): Promise<Trail | null> {
    return Promise.resolve(null);
  }

  protected fetchTrailsByIds(uuids: string[]): Promise<Trail[]> {
    return Promise.resolve([]);
  }

  public override getMetadata(uuid: string): Promise<TrackMetadataSnapshot | null> {
    return firstValueFrom(this.tableMetadata.getByKey$(uuid)).then(t => t ?? this.fetchMetadataById(uuid));
  }

  public override getMetadataList(uuids: string[]): Promise<TrackMetadataSnapshot[]> {
    return firstValueFrom(this.tableMetadata.getByKeysOrUndefined$(uuids))
    .then(known => {
      const result: TrackMetadataSnapshot[] = [];
      const unknown: string[] = [];
      for (let i = 0; i < uuids.length; ++i) {
        if (known[i]) result.push(known[i]!);
        else unknown.push(uuids[i]);
      }
      if (unknown.length === 0) return result;
      return Promise.all(unknown.map(uuid => this.fetchMetadataById(uuid)))
      .then(fetchResult => {
        result.push(...fetchResult.filter(r => !!r));
        return result;
      });
    });
  }

  protected fetchMetadataById(uuid: string): Promise<TrackMetadataSnapshot | null> {
    return Promise.resolve(null);
  }

  public override getSimplifiedTrack(uuid: string): Promise<SimplifiedTrackSnapshot | null> {
    return firstValueFrom(this.tableSimplifiedTracks.getByKey$(uuid)).then(t => t ? {owner: this.owner, uuid, points: t.points} : null);
  }

  protected fetchSimplifiedTrackById(uuid: string): Promise<SimplifiedTrackSnapshot | null> {
    return Promise.resolve(null);
  }

  public override getFullTrack(uuid: string): Promise<Track | null> {
    return firstValueFrom(this.tableFullTracks.getByKey$(uuid))
    .then(t => t ? new Track(t, false, this.injector.get(PreferencesService), this.injector.get(OfflineMapService), this.injector.get(WorkerService), this.injector.get(TrackComputedDataCacheService), this.injector.get(NetworkService)) : this.fetchFullTrackById(uuid));
  }

  protected fetchFullTrackById(uuid: string): Promise<Track | null> {
    return Promise.resolve(null);
  }

  public override getInfo(uuid: string): Promise<TrailInfo | null> {
    return firstValueFrom(this.tableInfos.getByKey$(uuid))
    .then(t => {
      if (!t) return this.fetchInfoById(uuid);
      if (this.refreshAfter !== undefined && Date.now() - t.fetchDate > this.refreshAfter) {
        return this.fetchInfoById(uuid).catch(_ => null).then(trail => { // NOSONAR
          return trail ?? t.info;
        })
      }
      return t.info;
    });
  }

  public override getInfos(uuids: string[]): Promise<{uuid: string, info: TrailInfo}[]> {
    return firstValueFrom(this.tableInfos.getByKeysOrUndefined$(uuids))
    .then(known => {
      const result: {uuid: string, info: TrailInfo}[] = [];
      const unknown: string[] = [];
      const toRefresh: string[] = [];
      for (let i = 0; i < uuids.length; ++i) {
        const k = known[i];
        if (k) {
          if (this.refreshAfter !== undefined && Date.now() - k.fetchDate > this.refreshAfter)
            toRefresh.push(uuids[i]);
          else
            result.push({uuid: uuids[i], info: k.info});
        } else {
          unknown.push(uuids[i]);
        }
      }
      if (unknown.length === 0 && toRefresh.length === 0) return result;
      return this.fetchInfosByIds([...unknown, ...toRefresh])
      .then(fromFetch => {
        for (const uuid of toRefresh) {
          const fr = fromFetch.find(f => f.uuid === uuid);
          if (fr) result.push(fr); else result.push({uuid, info: known[uuids.indexOf(uuid)]!.info});
        }
        for (const uuid of unknown) {
          const fr = fromFetch.find(f => f.uuid === uuid);
          if (fr) result.push(fr);
        }
        return result;
      });
    });
  }

  protected fetchInfoById(uuid: string): Promise<TrailInfo | null> {
    return Promise.resolve(null);
  }

  protected fetchInfosByIds(uuids: string[]): Promise<{uuid: string, info: TrailInfo}[]> {
    return Promise.all(uuids.map(uuid => this.fetchInfoById(uuid).catch(e => null)))
    .then(byId => {
      const result: {uuid: string, info: TrailInfo}[] = [];
      for (let i = 0; i < uuids.length; ++i) if (byId[i]) result.push({uuid: uuids[i], info: byId[i]!});
      return result;
    });
  }

  protected prepareTrailToStore(trail: Trail, originalTrack: Track, uuid: string, overrideMetadata: Partial<TrackMetadataSnapshot> = {}, skipImprovment: boolean = false): TrailToStore {
    let currentTrack: Track | undefined = undefined;
    if (!skipImprovment) {
      currentTrack = this.injector.get(TrackEditionService).applyDefaultImprovments(originalTrack);
      if (currentTrack.isEquals(originalTrack)) {
        currentTrack = undefined;
      }
    }
    trail.originalTrackUuid = uuid + '-original';
    trail.currentTrackUuid = currentTrack ? uuid + '-improved' : trail.originalTrackUuid;
    this.injector.get(TrackEditionService).computeFinalMetadata(trail, currentTrack ?? originalTrack);
    const trailDto = trail.toDto();
    trailDto.uuid = uuid;
    const originalTrackDto = originalTrack.toDto();
    originalTrackDto.uuid = uuid + '-original';
    const currentTrackDto = currentTrack?.toDto();
    if (currentTrackDto) currentTrackDto.uuid = uuid + '-improved';
    const originalMetadata = {...TrackDatabase.toMetadata(originalTrack), ...overrideMetadata};
    originalMetadata.uuid = originalTrackDto.uuid;
    const currentMetadata = currentTrack ? {...TrackDatabase.toMetadata(currentTrack), ...overrideMetadata} : undefined;
    if (currentMetadata) currentMetadata.uuid = currentTrackDto!.uuid;
    const originalSimplifiedTrackDto = this.injector.get(WorkerService).simplifyTrack(originalTrack).then(simplified => ({uuid: originalTrackDto.uuid, points: simplified.points}));
    const currentSimplifiedTrackDto = currentTrack ? this.injector.get(WorkerService).simplifyTrack(currentTrack).then(simplified => ({uuid: currentTrackDto!.uuid, points: simplified.points})) : undefined;
    return {
      trail,
      trailDto,
      originalTrackDto,
      currentTrackDto,
      originalMetadata,
      currentMetadata,
      originalSimplifiedTrackDto,
      currentSimplifiedTrackDto,
    };
  }

  protected storeTrails(trails: TrailToStore[]): void {
    this.tableTrails.bulkPut(trails.map(t => t.trailDto));
    this.tableFullTracks.bulkPut([
      ...trails.map(t => t.originalTrackDto),
      ...filterItemsDefined(trails.map(t => t.currentTrackDto)),
    ]);
    void Promise.all([
      ...trails.map(t => t.originalSimplifiedTrackDto),
      ...trails.filter(t => !!t.currentSimplifiedTrackDto).map(t => t.currentSimplifiedTrackDto!),
    ]).then(tracks => this.tableSimplifiedTracks.bulkPut(tracks));
    this.tableMetadata.bulkPut([
      ...trails.map(t => t.originalMetadata),
      ...filterItemsDefined(trails.map(t => t.currentMetadata)),
    ]);
  }

  private clean(): Promise<string> {
    return firstValueFrom(this.tableInfos.table.getKeysWhere$(new DbTableWhereLessThan('fetchDate', Date.now() - EXPIRATION_TIMEOUT)))
    .then(toRemove => {
      if (toRemove.length === 0) return '0';
      const tracks: string[] = [];
      for (const id of toRemove)
        tracks.push(id + '-original', id + '-improved');
      return Promise.all([
        firstValueFrom(this.tableInfos.table.deleteMany$(toRemove)),
        firstValueFrom(this.tableTrails.table.deleteMany$(toRemove)),
        firstValueFrom(this.tableFullTracks.table.deleteMany$(tracks)),
        firstValueFrom(this.tableSimplifiedTracks.table.deleteMany$(tracks)),
        firstValueFrom(this.tableMetadata.table.deleteMany$(tracks)),
      ])
      .then(() => '' + toRemove.length);
    });
  }

}

export interface TrailToStore {
  trail: Trail,
  trailDto: TrailDto;
  originalTrackDto: TrackDto;
  currentTrackDto?: TrackDto;
  originalMetadata: TrackMetadataSnapshot;
  currentMetadata?: TrackMetadataSnapshot;
  originalSimplifiedTrackDto: Promise<SimplifiedTrackDto>;
  currentSimplifiedTrackDto?: Promise<SimplifiedTrackDto>;
}
