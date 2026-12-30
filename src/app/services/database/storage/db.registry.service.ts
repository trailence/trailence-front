import { EventEmitter, Injectable, Injector } from '@angular/core';
import { reduceTimeout } from '@trailence/utils/rxjs/reduce-timeout';

export interface RegisteredDb {
  isByUser: boolean;
  close$: () => Promise<any>;
}

@Injectable({providedIn: 'root'})
export class DbRegistryService {

  private readonly databases = new Map<string, RegisteredDb>();
  private readonly dbUsed$ = new EventEmitter<{name: string, localFilesPath: string | undefined}>();

  constructor(injector: Injector) {
    this.dbUsed$.pipe(
      reduceTimeout(60000, () => new Map<string, string | undefined>(), (all, used) => all.set(used.name, used.localFilesPath)),
    ).subscribe(used => {
      if (used.size > 0)
        void import('../global-db.service').then(module => injector.get(module.GlobalDb).saveUsedDatabases(used));
    });
  }

  public register(name: string, db: RegisteredDb): void {
    this.databases.set(name, db);
  }

  public closeAllUserSpecific$(): Promise<any> {
    const promises: Promise<any>[] = [];
    for (const db of this.databases.values()) {
      if (db.isByUser) promises.push(db.close$());
    }
    return Promise.all(promises);
  }

  public dbUsed(name: string, localFilesPath: string | undefined): void {
    this.dbUsed$.emit({name, localFilesPath});
  }
}
