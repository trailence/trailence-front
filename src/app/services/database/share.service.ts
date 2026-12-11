import { Injectable, Injector } from '@angular/core';
import { SimpleStore } from './store/simple-store';
import { ShareDto, ShareElementType } from '@trailence/model/dto/share';
import { Share } from '@trailence/model/share';
import { combineLatest, EMPTY, map, Observable, of, switchMap, tap, zip } from 'rxjs';
import { HttpService } from '../http/http.service';
import { environment } from '@env/environment';
import { RequestLimiter } from '@trailence/utils/request-limiter';
import { TrailCollectionService } from './trail-collection.service';
import { TagService } from './tag.service';
import { AuthService } from '../auth/auth.service';
import { TrailService } from './trail.service';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { I18nService } from '../i18n/i18n.service';
import { collection$items, collection$items$ } from '@trailence/utils/rxjs/collection$items';
import { QuotaService } from '../auth/quota.service';
import { Arrays } from '@trailence/utils/arrays';
import { Trail } from '@trailence/model/trail';
import { CommonDatabaseService } from './common-database.service';

@Injectable({
  providedIn: 'root'
})
export class ShareService {

  private readonly _store: ShareStore;

  constructor(
    private readonly injector: Injector
  ) {
    this._store = new ShareStore(injector);
  }

  public getAll$(): Observable<Observable<Share | null>[]> {
    return this._store.getAll$();
  }

  public getAllReady$(): Observable<Share[]> {
    return this._store.getAllWhenLoaded$().pipe(collection$items());
  }

  public getShare$(id: string, from: string): Observable<Share | null> {
    return this.getAll$().pipe(
      collection$items(),
      map(shares => shares.find(share => share.uuid === id && share.owner === from) ?? null)
    );
  }

  public create(type: ShareElementType, elements: string[], name: string, recipients: string[], mailLanguage: string, includePhotos: boolean): Observable<Share | null> {
    const from = this.injector.get(AuthService).email;
    if (!from) return of(null);
    const trails: string[] = [];
    const date = Date.now();
    return this._store.create(new Share(
      globalThis.crypto.randomUUID(),
      from,
      1,
      date,
      date,
      recipients,
      type,
      name,
      includePhotos,
      elements,
      trails,
      mailLanguage,
    ));
  }

  public update(share: Share, updater: (share: Share) => void, ondone?: (share: Share) => void): void {
    this._store.updateWithLock(share, updater, ondone);
  }

  public remove(share: Share) {
    this._store.delete(share);
  }

  public getShareMenu(share: Share): MenuItem[] {
    const menu: MenuItem[] = [];
    if (share.owner === this.injector.get(AuthService).email)
      menu.push(new MenuItem().setIcon('edit').setI18nLabel('buttons.edit').setAction(() => this.sharePopup(share)))
    menu.push(new MenuItem().setIcon('trash').setI18nLabel('buttons.delete').setTextColor('danger').setAction(() => this.confirmDelete(share)));
    return menu;
  }

  public async sharePopup(share: Share) {
    const modules = await Promise.all([
      import('../../components/share-popup/share-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].SharePopupComponent,
      componentProps: {
        share
      }
    });
    void modal.present();
  }

  public async confirmDelete(share: Share) {
    const i18n = this.injector.get(I18nService);
    const texts = i18n.texts.confirm_delete_share;
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: texts.title,
      message: texts.message.replace('{{}}', share.name),
      buttons: [
        {
          text: texts.yes,
          role: 'danger',
          handler: () => {
            void alert.dismiss();
            this.remove(share);
          }
        }, {
          text: texts.no,
          role: 'cancel'
        }
      ]
    });
    await alert.present();
  }

  public storeLoadedAndServerUpdates$(): Observable<boolean> {
    return combineLatest([this._store.isLoaded$, this._store.syncStatus$]).pipe(
      map(([loaded, sync]) => loaded && !sync.needsUpdateFromServer)
    );
  }

  public signalCollectionsDeleted(deleted: {uuid: string, owner: string}[]): void {
    this._store.triggerSyncFromServer();
  }

  public signalTrailsDeleted(deleted: {uuid: string, owner: string}[]): void {
    this._store.triggerSyncFromServer();
  }

  public signalTagsDeleted(deleted: {uuid: string, owner: string}[]): void {
    this._store.triggerSyncFromServer();
  }

  public getTrailsByShare(shares: Share[]): Observable<Map<Share, Observable<Trail | null>[]>> {
    return this.injector.get(AuthService).userChanged$.pipe(
      switchMap(auth => {
        if (!auth) return of(new Map<Share, Observable<Trail | null>[]>());
        const user = auth.email;
        const needTags = shares.some(s => s.owner === user && s.type === ShareElementType.TAG);
        return combineLatest([
          this.injector.get(TrailService).getAllWhenLoaded$().pipe(collection$items$()),
          needTags ? this.injector.get(TagService).getAllTrailsTags$().pipe(collection$items()) : of([]),
        ]).pipe(
          map(([trails, tags]) => {
            const result = new Map<Share, Observable<Trail | null>[]>();
            for (const share of shares) {
              let filter: (trail: {item: Trail, item$: Observable<Trail | null>}) => boolean;
              if (share.owner === user) {
                if (share.type === ShareElementType.TRAIL)
                  filter = trail => trail.item.owner === share.owner && share.elements.includes(trail.item.uuid);
                else if (share.type === ShareElementType.COLLECTION)
                  filter = trail => trail.item.owner === share.owner && share.elements.includes(trail.item.collectionUuid);
                else {
                  const tagsUuids = tags.filter(tag => share.elements.includes(tag.tagUuid)).map(tag => tag.trailUuid); // NOSONAR
                  filter = trail => trail.item.owner === share.owner && tagsUuids.includes(trail.item.uuid); // NOSONAR
                }
              } else {
                filter = trail => trail.item.owner === share.owner && share.trails.includes(trail.item.uuid);
              }
              result.set(share, trails.filter(filter).map(t => t.item$));
            }
            return result;
          })
        );
      })
    );
  }

  public getSharesFromTrailSharedWithMe(trailUuid: string, trailOwner: string): Observable<Share[]> {
    return this.getAll$().pipe(
      collection$items(share => share.owner === trailOwner && share.trails.includes(trailUuid)),
    );
  }

  public getAllSharesWithMeReady$(): Observable<Share[]> {
    return combineLatest([
      this.injector.get(AuthService).userChanged$,
      this.getAllReady$()
    ]).pipe(
      map(([auth, shares]) => {
        if (!auth || auth.isAnonymous) return [];
        return shares.filter(share => share.owner !== auth.email);
      })
    );
  }
}

class ShareStore extends SimpleStore<ShareDto, Share> {

  constructor(
    injector: Injector
  ) {
    super(injector.get(CommonDatabaseService).shareTable, injector);
    this.quotaService = injector.get(QuotaService);
  }

  private readonly quotaService: QuotaService;

  protected override fromDTO(dto: ShareDto): Share { return Share.fromDto(dto); }
  protected override toDTO(entity: Share): ShareDto { return entity.toDto(); }
  protected override getKey(entity: Share): string { return entity.uuid; }

  protected override isQuotaReached(): boolean {
    const q = this.quotaService.quotas;
    return !q || q.sharesUsed >= q.sharesMax;
  }

  protected override updateEntityFromServer(fromServer: Share, inStore: Share): Share | null {
    if (fromServer.version > inStore.version) return fromServer;
    if (this._updatedLocally.includes(this.getKey(fromServer))) {
      if (Arrays.sameContent(inStore.trails, fromServer.trails)) return null;
      inStore.trails = fromServer.trails;
      return inStore;
    }
    return inStore.isEqual(fromServer) ? null : fromServer;
  }

  protected override updated(item: Share): void {
    item.updatedAt = Date.now();
  }

  protected override createOnServer(items: ShareDto[]): Observable<ShareDto[]> {
    const status = this._storeLoaded$.value;
    if (!status) return EMPTY;
    const limiter = new RequestLimiter(2);
    const requests: Observable<any>[] = [];
    for (const item of items) {
      const request = () => {
        if (status.counter !== this._storeLoaded$.value?.counter) return EMPTY;
        return this.injector.get(HttpService).post<ShareDto>(environment.apiBaseUrl + '/share/v2', {
          id: item.uuid,
          name: item.name,
          recipients: item.recipients,
          type: item.type,
          elements: item.elements,
          mailLanguage: item.mailLanguage,
          includePhotos: item.includePhotos,
        }).pipe(
          map(result => {
            result.trails = item.trails;
            this.quotaService.updateQuotas(q => q.sharesUsed++);
            return result;
          }),
        );
      }
      requests.push(limiter.add(request));
    }
    if (requests.length === 0) return of([]);
    return zip(requests);
  }

  protected override deleteFromServer(items: ShareDto[]): Observable<void> {
    const status = this._storeLoaded$.value;
    if (!status) return EMPTY;
    const limiter = new RequestLimiter(2);
    const requests: Observable<any>[] = [];
    for (const item of items) {
      const request = () => {
        if (status.counter !== this._storeLoaded$.value?.counter) return EMPTY;
        return this.injector.get(HttpService).delete(environment.apiBaseUrl + '/share/v2/' + encodeURIComponent(item.owner) + '/' + item.uuid).pipe(
          tap({
            complete: () => this.quotaService.updateQuotas(q => q.sharesUsed--)
          }),
          map(() => 1)
        );
      }
      requests.push(limiter.add(request));
    }
    if (requests.length === 0) return of([]).pipe(map(() => {}));
    return zip(requests).pipe(map(() => {}));
  }

  protected override updateToServer(items: ShareDto[]): Observable<ShareDto[]> {
    const status = this._storeLoaded$.value;
    if (!status) return EMPTY;
    const limiter = new RequestLimiter(2);
    const requests: Observable<any>[] = [];
    for (const item of items) {
      const request = () => {
        if (status.counter !== this._storeLoaded$.value?.counter) return EMPTY;
        return this.injector.get(HttpService).put<ShareDto>(environment.apiBaseUrl + '/share/v2/' + item.uuid, {
          name: item.name,
          includePhotos: item.includePhotos,
          recipients: item.recipients,
          mailLanguage: item.mailLanguage,
        }).pipe(
          map(result => {
            result.trails = item.trails;
            return result;
          }),
        );
      }
      requests.push(limiter.add(request));
    }
    if (requests.length === 0) return of([]);
    return zip(requests);
  }

  protected override getAllFromServer(): Observable<ShareDto[]> {
    return this.injector.get(HttpService).get<ShareDto[]>(environment.apiBaseUrl + '/share/v2');
  }

  protected override readyToSave(entity: Share): boolean {
    if (entity.owner != this.injector.get(AuthService).email) return false;
    if (entity.type === ShareElementType.COLLECTION) {
      const collectionService = this.injector.get(TrailCollectionService);
      return entity.elements.every(collectionUuid => collectionService.getCollection(collectionUuid, entity.owner)?.isSavedOnServerAndNotDeletedLocally());
    }
    if (entity.type === ShareElementType.TAG) {
      const tagService = this.injector.get(TagService);
      return entity.elements.every(tagUuid => tagService.getTag(entity.owner, tagUuid)?.isSavedOnServerAndNotDeletedLocally());
    }
    if (entity.type === ShareElementType.TRAIL) {
      const trailService = this.injector.get(TrailService);
      return entity.elements.every(trailUuid => trailService.getTrail(trailUuid, entity.owner)?.isSavedOnServerAndNotDeletedLocally());
    }
    return false;
  }

  protected override readyToSave$(entity: Share): Observable<boolean> {
    if (entity.elements.length === 0 || entity.owner != this.injector.get(AuthService).email) return of(false);
    if (entity.type === ShareElementType.COLLECTION) {
      const collectionService = this.injector.get(TrailCollectionService);
      return combineLatest(
        entity.elements.map(collectionUuid => collectionService.getCollection$(collectionUuid, entity.owner).pipe(map(col => !!col?.isSavedOnServerAndNotDeletedLocally())))
      ).pipe(
        map(readiness => !readiness.includes(false))
      );
    }
    if (entity.type === ShareElementType.TAG) {
      const tagService = this.injector.get(TagService);
      return combineLatest(
        entity.elements.map(tagUuid => tagService.getTag$(entity.owner, tagUuid).pipe(map(tag => !!tag?.isSavedOnServerAndNotDeletedLocally())))
      ).pipe(
        map(readiness => !readiness.includes(false))
      );
    }
    if (entity.type === ShareElementType.TRAIL) {
      const trailService = this.injector.get(TrailService);
      return combineLatest(
        entity.elements.map(trailUuid => trailService.getTrail$(trailUuid, entity.owner).pipe(map(trail => !!trail?.isSavedOnServerAndNotDeletedLocally())))
      ).pipe(
        map(readiness => !readiness.includes(false))
      );
    }
    return of(false);
  }

  protected override createdLocallyCanBeRemoved(entity: Share): Observable<boolean> {
    return of(false);
  }

}
