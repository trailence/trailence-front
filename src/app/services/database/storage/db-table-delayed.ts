import { Injector, NgZone } from '@angular/core';
import { DbTable } from './db-table';
import { map, Observable, of } from 'rxjs';

export class DbTableDelayed<DTO> {

  constructor(
    injector: Injector,
    public readonly table: DbTable<DTO>,
    private readonly keyName: string,
    private readonly chunkSize: number = 25,
    private readonly initialDelay: number = 500,
    private readonly subsequentDelay: number = 100,
  ) {
    this.ngZone = injector.get(NgZone);
  }

  private readonly ngZone: NgZone;
  private readonly delayedItems = new Map<string, DTO>();
  private delay: any;

  public getByKey$(key: string): Observable<DTO | undefined> {
    const delayed = this.delayedItems.get(key);
    if (delayed) return of(delayed);
    return this.table.getByKey$(key);
  }

  public getByKeys$(keys: string[]): Observable<DTO[]> {
    const remaining: string[] = [];
    const result: DTO[] = [];
    for (const key of keys) {
      const delayed = this.delayedItems.get(key);
      if (delayed) result.push(delayed);
      else remaining.push(key);
    }
    if (remaining.length === 0) return of(result);
    return this.table.getByKeys$(remaining).pipe(
      map(fromDb => {
        result.push(...fromDb);
        return result;
      })
    );
  }

  public getByKeysOrUndefined$(keys: string[]): Observable<(DTO | undefined)[]> {
    const remaining: string[] = [];
    const result: (DTO | undefined)[] = [];
    for (const key of keys) {
      const delayed = this.delayedItems.get(key);
      if (delayed) result.push(delayed);
      else {
        result.push(undefined);
        remaining.push(key);
      }
    }
    if (remaining.length === 0) return of(result);
    return this.table.getByKeysOrUndefined$(remaining).pipe(
      map(fromDb => {
        let j = 0;
        for (let i = 0; i < keys.length; ++i) {
          result[i] ??= fromDb[j++];
        }
        return result;
      })
    );
  }

  public getOneBy$(fieldName: string, fieldValue: any): Observable<DTO | undefined> {
    for (const value of this.delayedItems.values()) {
      if ((value as any)[fieldName] === fieldValue) return of(value);
    }
    return this.table.getOneBy$(fieldName, fieldValue);
  }

  public put(item: DTO): void {
    this.delayedItems.set((item as any)[this.keyName], item);
    this.setDelay();
  }

  public bulkPut(items: DTO[]): void {
    for (const item of items) this.delayedItems.set((item as any)[this.keyName], item);
    this.setDelay();
  }

  private setDelay(): void {
    this.ngZone.runOutsideAngular(() => {
      this.delay ??= setTimeout(() => this.processDelayed(), this.initialDelay);
    });
  }

  private processDelayed(): void {
    const items: DTO[] = [];
    for (const item of this.delayedItems.values()) {
      items.push(item);
      if (items.length >= this.chunkSize) break;
    }
    this.table.setMany$(items).subscribe(() => {
      for (const item of items) this.delayedItems.delete((item as any)[this.keyName]);
      if (this.delayedItems.size === 0) {
        this.delay = undefined;
      } else {
        this.ngZone.runOutsideAngular(() => {
          setTimeout(() => this.processDelayed(), this.subsequentDelay);
        });
      }
    });
  }

  public searchFirstIgnoreCase$(field: string, value: string): Observable<DTO | undefined> {
    const v = value.toLowerCase();
    for (const item of this.delayedItems.values())
      if (v === (item as any)[field]?.toLowerCase()) return of(item);
    return this.table.searchFirstIgnoreCase$(field, value);
  }
}
