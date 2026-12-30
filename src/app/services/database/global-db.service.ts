import { Injectable, Injector, NgZone } from '@angular/core';
import { getLogger } from '@trailence/utils/console';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import Dexie from 'dexie';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { LocalFilesService } from '../local-files/local-files.service';

const logger = getLogger('global-db');

const DB_NAME = 'trailence_global';
const USED_DB_TABLE_NAME = 'databases';

const DELETE_DB_AFTER_FIRST_SEEN = 3 * 30 * 24 * 60 * 60 * 1000; // 3 months
const DELETE_DB_AFTER_LAST_USED = 3 * 30 * 24 * 60 * 60 * 1000; // 3 months
const DELETE_DB_SEEN_NOT_USED = 10;

@Injectable({providedIn: 'root'})
export class GlobalDb {

  constructor(private readonly injector: Injector) {
    injector.get(NgZone).runOutsideAngular(() => {
      setTimeout(() => {
        this._open();
      }, 3000);
    });
  }

  private readonly _db$ = new BehaviorSubject<Dexie | undefined>(undefined);

  private _open() {
    const db = new Dexie(DB_NAME);
    const schema: any = {};
    schema[USED_DB_TABLE_NAME] = 'name';
    db.version(1).stores(schema);
    this._db$.next(db);
  }

  public async saveUsedDatabases(used: Map<string, string | undefined>) {
    const table = await firstValueFrom(this._db$.pipe(filterDefined())).then(db => db.table<DatabaseSeenDto>(USED_DB_TABLE_NAME));
    const found = await Dexie.getDatabaseNames();
    logger.info('Databases used', used, 'not used', found.filter(n => !used.has(n)));
    const currentItems = await table.toArray();
    const newItems: DatabaseSeenDto[] = [];
    const toRemove: {name: string, localFilesPath: string | undefined}[] = [];
    const now = Date.now();
    for (const name of found) {
      if (name === DB_NAME) continue;
      const current = currentItems.find(dto => dto.name === name);
      const item: DatabaseSeenDto = {
        name,
        firstSeen: current?.firstSeen ?? now,
        lastUsed: used.has(name) ? now : (current?.lastUsed ?? 0),
        seenNotUsed: used.has(name) ? 0 : ((current?.seenNotUsed ?? 0) + 1),
      };
      newItems.push(item);
      if (now - item.firstSeen > DELETE_DB_AFTER_FIRST_SEEN && now - item.lastUsed > DELETE_DB_AFTER_LAST_USED && item.seenNotUsed > DELETE_DB_SEEN_NOT_USED)
        toRemove.push({name, localFilesPath: used.get(name)});
    }
    await table.clear();
    await table.bulkPut(newItems);
    if (toRemove.length === 0) return;
    logger.info('Databases to remove', toRemove);
    const localFiles = this.injector.get(LocalFilesService);
    for (const db of toRemove) {
      try {
        await Dexie.delete(db.name);
        if (localFiles.supported() && db.localFilesPath) await localFiles.deleteDirectoryAndContent(db.localFilesPath);
        logger.info('Database removed', db.name);
      } catch (e) {
        logger.info('Error while removing database', e);
      }
    }
  }

}

interface DatabaseSeenDto {
  name: string;
  firstSeen: number;
  lastUsed: number;
  seenNotUsed: number;
}
