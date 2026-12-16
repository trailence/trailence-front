import { Injector } from '@angular/core';
import { LocalFilesService } from '../../local-files/local-files.service';
import { DbStatus, DbTable, DbTableMigration } from './db-table';
import Dexie, { Table } from 'dexie';
import { ProgressService } from '../../progress/progress.service';
import { I18nService } from '../../i18n/i18n.service';
import { BinaryContent } from '@trailence/utils/binary-content';
import { map, Observable, switchMap, throwIfEmpty } from 'rxjs';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('db-table-with-blob');

export class DbTableWithBlob<DTO> extends DbTable<DTO> {

  protected localFiles: LocalFilesService;

  constructor(
    injector: Injector,
    name: string,
    schema: string,
    dtoKeyField: string,
    protected readonly dtoBlobField: string,
    protected readonly getContentType: (dto: Partial<DTO>) => string | undefined = () => undefined,
  ) {
    super(injector, name, schema, dtoKeyField);
    this.localFiles = injector.get(LocalFilesService);
    if (this.localFiles.supported()) {
      this.addMigration({
        name: 'to local files',
        version: 10600,
        migration: (injector, dexie, table, localDir) => this.migrateToLocalFiles(injector, dexie, table, localDir),
      } as DbTableMigration);
      this.toDtos = (fromTable, status) => Promise.all(fromTable.map(dto => this.augmentWithBlob(dto, status)));
      this.fromDtos = (dtos, status) => Promise.all(dtos.map(dto => this.storeAndRemoveBlob(dto, status)));
      this.deleted = (keys, status) => this.deleteFiles(keys, status);
    }
  }

  private async migrateToLocalFiles(injector: Injector, dexie: Dexie, table: Table, localDir: string) {
    const keys = await table.toCollection().primaryKeys();
    if (keys.length === 0) return;
    logger.info(keys.length + ' entries to migrate to local files from ' + dexie.name + '/' + this.name);
    const progress = injector.get(ProgressService).getOrCreate('update-migration', injector.get(I18nService).texts.update.updating, keys.length);
    let workDone = 0;
    const next = async (from: number) => {
      const end = Math.min(keys.length, from + 25);
      const keysToProcess = keys.slice(from, end);
      const dtosWithBlob = await table.bulkGet(keysToProcess)
      const dtosWithoutBlob = await Promise.all(
        dtosWithBlob.map(dto => {
          const blob = dto[this.dtoBlobField];
          if (!blob) {
            progress.addWorkDone(1);
            workDone++;
            return Promise.resolve(dto);
          }
          return this.localFiles.saveBinaryFile(localDir, dto[this.dtoKeyField], new BinaryContent(blob))
          .then(() => {
            progress.addWorkDone(1);
            workDone++;
            delete dto[this.dtoBlobField];
            return dto;
          });
        })
      );
      await table.bulkPut(dtosWithoutBlob);
      if (end === keys.length) return;
      await next(from + 25);
    };
    await next(0);
    if (workDone < keys.length) progress.addWorkDone(keys.length - workDone);
  }

  private async augmentWithBlob(fromTable: Partial<DTO>, status: DbStatus<DTO>) {
    (fromTable as any)[this.dtoBlobField] = await this.localFiles.readBlob(status.localDir, (fromTable as any)[this.dtoKeyField] as string, false, this.getContentType(fromTable));
    return fromTable as DTO;
  }

  private async storeAndRemoveBlob(dto: DTO, status: DbStatus<DTO>) {
    const key = (dto as any)[this.dtoKeyField] as string;
    const blob = (dto as any)[this.dtoBlobField] as Blob;
    if (!key) throw new Error('Missing key on DTO');
    if (!blob) throw new Error('Missing blob for key: ' + key);
    await this.localFiles.saveBinaryFile(status.localDir, key, new BinaryContent(blob));
    dto = {...dto};
    delete (dto as any)[this.dtoBlobField];
    return dto;
  }

  private async deleteFiles(keys: string[], status: DbStatus<DTO>) {
    if (keys.length === 1) await this.localFiles.deleteFile(status.localDir, keys[0]);
    else await this.localFiles.deleteFiles(status.localDir, keys);
  }

  public getBlobByKey$(key: string, doNotLogFailure: boolean, contentType?: string): Observable<Blob> {
    if (this.localFiles.supported())
      return this.onceReady$().pipe(switchMap(status => this.localFiles.readBlob(status.localDir, key, doNotLogFailure, contentType)));
    return this.getByKey$(key).pipe(
      map(dto => (dto as any)?.[this.dtoBlobField]),
      filterDefined(),
      throwIfEmpty(() => new Error('File ' + key + ' not found'))
    );
  }

  public blobExists$(key: string): Observable<boolean> {
    if (this.localFiles.supported())
      return this.onceReady$().pipe(switchMap(status =>this.localFiles.fileExists(status.localDir, key)));
    return this.exists$(key);
  }

  public listContentWithSize(chunk: number, keyPredicate?: (key: string) => boolean, dtoPredicate?: (dto: Partial<DTO>) => boolean): Observable<{dto: Partial<DTO>, size: number}[]> {
    return this.onceReady$().pipe(switchMap(status => new Observable<{dto: Partial<DTO>, size: number}[]>(subscriber => {
      if (!this.isStillValid(status)) {
        subscriber.complete();
        return;
      }
      let keys$ = status.table.toCollection().primaryKeys();
      if (keyPredicate) keys$ = keys$.then(k => k.filter(keyPredicate));
      keys$.then(keys => {
        if (keys.length === 0 || !this.isStillValid(status)) {
          subscriber.complete();
          return;
        }
        const next = (i:number) => {
          if (!this.isStillValid(status)) {
            subscriber.complete();
            return;
          }
          const end = Math.min(i + chunk, keys.length);
          const bunch = keys.slice(i, end);
          let nexts$: Promise<{dto: Partial<DTO>, size: number}[]>;
          if (this.localFiles.supported()) {
            const mapWithSizes = (dtos: (Partial<DTO> | undefined)[], sizes: {filename: string, size: number}[]) =>
              dtos.map(dto => {
                if (!dto) return undefined;
                const size = sizes.find(s => s.filename === (dto as any)[this.dtoKeyField])?.size ?? 0;
                return {dto, size};
              }).filter(dto => !!dto);
            if (dtoPredicate) {
              nexts$ = status.table.bulkGet(bunch).then(dtos => {
                const filtered: Partial<DTO>[] = this.isStillValid(status) ? dtos.filter(dto => !!dto && dtoPredicate(dto)) as Partial<DTO>[] : [];
                if (filtered.length === 0) return [];
                return this.localFiles.filesSize(status.localDir, filtered.map(dto => (dto as any)[this.dtoKeyField])).then(sizes => mapWithSizes(filtered, sizes));
              });
            } else {
              nexts$ = Promise.all([
                status.table.bulkGet(bunch),
                this.localFiles.filesSize(status.localDir, bunch)
              ]).then(([dtos, sizes]) => mapWithSizes(dtos, sizes));
            }
          } else {
            nexts$ = status.table.bulkGet(bunch).then(fromTable => {
              const dtos = fromTable.filter(dto => !!dto && (dtoPredicate ? dtoPredicate(dto) : true)) as DTO[];
              return dtos.map(dto => ({dto, size: ((dto as any)[this.dtoBlobField] as Blob | undefined)?.size ?? 0}));
            });
          }
          nexts$.then(n => {
            if (!this.isStillValid(status)) {
              subscriber.complete();
              return;
            }
            subscriber.next(n);
            if (end < keys.length) next(end);
            else subscriber.complete();
          }).catch(e => subscriber.error(e));
        }
        next(0);
      }).catch(e => subscriber.error(e));
    })));
  }

}
