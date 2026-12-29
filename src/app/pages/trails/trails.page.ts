import { Component, Injector, Input, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { AbstractPage } from '@trailence/utils/component-utils';
import { AuthService } from '@trailence/services/auth/auth.service';
import { BehaviorSubject, EMPTY, map, of, switchMap, combineLatest, Observable, debounceTime, from, concat, distinctUntilChanged, tap } from 'rxjs';
import { Router } from '@angular/router';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { Trail } from '@trailence/model/trail';
import { TrailsAndMapComponent } from '@trailence/components/trails-and-map/trails-and-map.component';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { collection$items$ } from '@trailence/utils/rxjs/collection$items';
import { List } from 'immutable';
import { NetworkService } from '@trailence/services/network/network.service';
import { AuthResponse } from '@trailence/services/auth/auth-response';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { AsyncPipe } from '@angular/common';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { Arrays } from '@trailence/utils/arrays';
import { ObjectUtils } from '@trailence/utils/object-utils';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { TranslatedString } from '@trailence/services/i18n/i18n-string';
import { NULL_UUID } from '@trailence/utils/string-utils';
import { Filters } from '@trailence/services/preferences/preferences';
import { getLogger } from '@trailence/utils/console';
import { MapBubble } from '@trailence/components/map/elements/map-bubble';
import { UserProfile } from '@trailence/services/contribution/user-profile';

const logger = getLogger('trails.page');

type State = {type?: string, id?: string, from?: string};

@Component({
  selector: 'app-trails-page',
  templateUrl: './trails.page.html',
  styleUrls: ['./trails.page.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    HeaderComponent,
    TrailsAndMapComponent,
    AsyncPipe,
  ]
})
export class TrailsPage extends AbstractPage<State> {

  @Input() trailsType?: string;
  @Input() trailsId?: string;
  @Input() trailsFrom?: string;

  title = '';
  title2?: string;
  trails$ = new BehaviorSubject<List<Observable<Trail | null>> | undefined>(undefined);
  bubbles$ = new BehaviorSubject<MapBubble[]>([]);
  actions: MenuItem[] = [];
  message?: string;
  loading = true;

  viewId?: string;
  titleLongPressEvent?: () => void;

  userProfile?: UserProfile;

  connected$: Observable<boolean>;

  listToolbar?: MenuItem[];
  readonly mapTopToolbar$ = new BehaviorSubject<MenuItem[]>([]);

  private readonly _trailsAndMap$ = new BehaviorSubject<TrailsAndMapComponent | undefined>(undefined);
  @ViewChild('trailsAndMap', { read: TrailsAndMapComponent }) set trailsAndMap(v: TrailsAndMapComponent | undefined) { this._trailsAndMap$.next(v); }
  get trailsAndMap() { return this._trailsAndMap$.value; }

  private readonly filters$: Observable<Filters | undefined>;

  constructor(
    injector: Injector,
    public readonly i18n: I18nService,
    readonly networkService: NetworkService,
    public readonly mapLayerService: MapLayersService,
  ) {
    super(injector);
    this.connected$ = combineLatest([networkService.internet$, networkService.server$]).pipe(map(([i,s]) => i && !!s));
    this.filters$ = this._trailsAndMap$.pipe(
      switchMap(tm => tm ? tm.trailsList$ : of(undefined)),
      switchMap(tl => tl ? tl.filters$ : of(undefined)),
    );
  }

  protected override getComponentState(): State {
    return {
      type: this.trailsType,
      id: this.trailsId,
      from: this.trailsFrom
    }
  }

  protected override onComponentStateChanged(_: State, newState: State): void {
    if (newState.type === 'collection' && newState.id === 'my_trails') {
      this.byStateAndVisible.subscribe(
        from(import('@trailence/services/database/trail-collection.service')).pipe(
          switchMap(module => this.injector.get(module.TrailCollectionService).getMyTrails$())
        ),
        myTrails => this.ngZone.run(() =>
          void import('@ionic/angular/nav-controller')
          .then(m => this.injector.get(m.NavController).navigateRoot('/trails/collection/' + myTrails.uuid))
        )
      );
      return;
    }
    this.reset();
    if (!newState.type) return;
    switch (newState.type) {
      case 'collection': if (newState.id) void this.initCollection(newState.id); break;
      case 'share': if (newState.id && newState.from) void this.initShare(newState.id, newState.from); break;
      case 'search': void this.initSearch(); break;
      case 'all-collections': void this.initAllCollections(); break;
      case 'moderation': this.initModeration(); break;
      case 'my-publications': void this.initMyPublications(); break;
      case 'my-selection': void this.initMySelection(); break;
      case 'user-public': if (newState.id) this.initUserPublic(newState.id); break;
      default: void this.ngZone.run(() => this.injector.get(Router).navigateByUrl('/'));
    }
  }

  protected override destroyComponent(): void {
    this.reset();
  }

  private initView(id: string): void {
    this.viewId = id;
  }

  private async initCollection(collectionUuid: string) {
    let collectionActions: MenuItem[] = [];
    let trailsActions: MenuItem[] = [];
    // title is collection name, or default
    const modules = await Promise.all([
      import('@trailence/services/database/trail-collection.service'),
      import('@trailence/services/database/trail.service'),
      import('@trailence/model/trail-collection'),
      import('@trailence/model/dto/trail-collection'),
      import('@trailence/services/database/trail-menu.service'),
    ]);
    const trailCollectionService = this.injector.get(modules[0].TrailCollectionService);
    const trailService = this.injector.get(modules[1].TrailService);
    const collectionModel = modules[2];
    type TrailCollection = InstanceType<typeof collectionModel.TrailCollection>;
    const collectionDto = modules[3];
    const trailMenuService = this.injector.get(modules[4].TrailMenuService);
    this.byState.add(
      combineLatest([
        this.injector.get(AuthService).userChanged$.pipe(
          filterDefined(),
          switchMap(auth => trailCollectionService.getCollection$(collectionUuid, auth.email)),
          switchMap(collection => {
            if (!collection) return this.onItemEmpty<{title: string, collection: TrailCollection}>(
              () => trailCollectionService.storeLoadedAndServerUpdates$(),
              auth => trailCollectionService.getCollection$(collectionUuid, auth.email)
            );
            this.initView('collection-' + collection.uuid + '-' + collection.owner);
            // menu
            collectionActions = trailCollectionService.getCollectionMenu(collection);
            this.actions = [...collectionActions, ...trailsActions];
            this.titleLongPressEvent = () => {
              void trailCollectionService.collectionPopup(collection, false);
            };
            return trailCollectionService.getTrailCollectionName$(collection)
              .pipe(map(name => ({title: name, collection})));
          })
        ),
        this.i18n.texts$,
      ])
      .subscribe(([result, texts]) => {
        this.title = result.title;
        if (collectionDto.isPublicationCollection(result.collection.type))
          this.title2 = texts.menu.my_publications;
        else if (result.collection.type === collectionDto.TrailCollectionType.SHARED)
          this.title2 = result.collection.sharedWith !== undefined ?
            texts.pages.trails.shared_collection :
            (result.collection.sharedBy ?
              new TranslatedString('pages.trails.shared_collection_by', [result.collection.sharedBy]).translate(this.i18n) :
              texts.pages.trails.collection);
        else
          this.title2 = texts.pages.trails.collection;
        this.changesDetection.detectChanges();
      })
    );
    // trails from collection
    let first = true;
    this.byStateAndVisible.subscribe(
      this.injector.get(AuthService).userChanged$.pipe(
        switchMap(auth => {
          if (!auth) return EMPTY;
          return combineLatest([
            trailCollectionService.getCollection$(collectionUuid, auth.email).pipe(filterDefined()),
            trailService.getAllWhenLoaded$().pipe(collection$items$()),
          ]);
        }),
      ),
      ([collection, allTrails]) => {
        const trails = allTrails.filter(t => t.item.collectionUuid === collection.uuid && t.item.owner === collection.getContentOwner());
        const newList = List(trails.map(t => t.item$));
        if (first || !newList.equals(this.trails$.value)) {
          first = false;
          this.loading = false;
          const index = this.actions.findIndex(a => a.isSeparator());
          if (index > 0) this.actions.splice(index, this.actions.length - index);
          const actions = trailMenuService.getTrailsMenu(trails.map(t => t.item), false, collection, true);
          if (actions.length > 0)
            actions.splice(0, 0, new MenuItem());
          trailsActions = actions;
          this.actions = [...collectionActions, ...trailsActions];
          this.ngZone.run(() => this.trails$.next(newList));
        }
      }
    );
  }

  private async initAllCollections() {
    this.initView('all-collections');
    this.actions = [];
    // title
    this.byState.add(this.i18n.texts$.pipe(map(texts => texts.all_collections)).subscribe(title => {
      this.title = title;
      this.changesDetection.detectChanges();
    }));
    const modules = await Promise.all([
      import('@trailence/services/database/trail-collection.service'),
      import('@trailence/services/database/trail.service'),
      import('@trailence/model/dto/trail-collection'),
    ]);
    const trailCollectionService = this.injector.get(modules[0].TrailCollectionService);
    const trailService = this.injector.get(modules[1].TrailService);
    const collectionDto = modules[2];
    // trails
    let first = true;
    this.byStateAndVisible.subscribe(
      combineLatest([
        trailService.getAllWhenLoaded$().pipe(collection$items$()),
        trailCollectionService.getAllCollectionsReady$(),
      ]),
      ([allTrails, collections]) => {
        const owner = this.injector.get(AuthService).email!;
        const ownedCollectionsWithoutPub = collections.filter(c => !collectionDto.isPublicationCollection(c.type) && c.type !== collectionDto.TrailCollectionType.SHARED);
        const sharedCollectionsOwners = collections.filter(c => c.type === collectionDto.TrailCollectionType.SHARED).map(c => c.getContentOwner());
        const newList = List(
          allTrails
          .filter(t => (t.item.owner === owner && ownedCollectionsWithoutPub.some(col => col.uuid === t.item.collectionUuid)) || sharedCollectionsOwners.includes(t.item.owner))
          .map(t => t.item$)
        );
        if (first || !newList.equals(this.trails$.value)) {
          first = false;
          this.loading = false;
          this.ngZone.run(() => this.trails$.next(newList));
        }
      }
    );
  }

  private async initMySelection() {
    this.initView('my-selection');
    this.actions = [];
    // title
    this.byState.add(this.i18n.texts$.pipe(map(texts => texts.my_selection)).subscribe(title => {
      this.title = title;
      this.changesDetection.detectChanges();
    }));
    const modules = await Promise.all([
      import('@trailence/services/database/my-selection.service'),
      import('@trailence/services/database/trail.service'),
    ]);
    const mySelectionService = this.injector.get(modules[0].MySelectionService);
    const trailService = this.injector.get(modules[1].TrailService);
    // trails
    let first = true;
    this.byStateAndVisible.subscribe(
      mySelectionService.getMySelection()
      .pipe(
        map(selection => {
          this.message = undefined;
          let nbMissing = 0;
          const trails$: Observable<Trail | null>[] = [];
          for (const selectedTrail of selection) {
            let trail$ = trailService.getTrail$(selectedTrail.uuid, selectedTrail.owner);
            if (!selectedTrail.owner.includes('@')) {
              let isMissing = false;
              trail$ = trail$.pipe(
                map(trail => {
                  if (!trail && !this.networkService.internet) {
                    if (!isMissing) {
                      isMissing = true;
                      nbMissing++;
                    }
                    this.message = 'pages.trails.missing_trails_because_offline';
                  } else if (isMissing) {
                    isMissing = false;
                    if (--nbMissing === 0) this.message = undefined;
                  }
                  return trail;
                })
              );
            }
            trail$ = trail$.pipe(
              map(trail => {
                if (trail) return trail;
                return new Trail({
                  owner: selectedTrail.owner,
                  uuid: selectedTrail.uuid,
                  originalTrackUuid: NULL_UUID,
                  currentTrackUuid: NULL_UUID,
                  collectionUuid: NULL_UUID,
                  name: '?',
                });
              })
            );
            trails$.push(trail$);
          }
          return trails$;
        }),
      ),
      trails => {
        const newList = List(trails);
        if (first || !newList.equals(this.trails$.value)) {
          first = false;
          this.loading = false;
          this.ngZone.run(() => this.trails$.next(newList));
        }
      }
    );
  }

  private initUserPublic(userId: string): void {
    this.initView('user-public-' + userId);
    this.actions = [];
    this.title = '';
    let current: Trail[] | undefined = undefined;
    this.byStateAndVisible.subscribe(
      this.injector.get(HttpService).get<{ids: string[], alias?: string, avatar?: string, nbPublications?: number, nbComments?: number, nbRates?: number}>(environment.apiBaseUrl + '/public/trails/v1/user/' + userId)
      .pipe(
        switchMap(user =>
          (user.ids.length === 0 ? of([]) :
            from(import('@trailence/services/fetch-source/fetch-source.service')).pipe(
              switchMap(module => this.injector.get(module.FetchSourceService).getTrailence$()),
              switchMap(trailence => from(trailence.getTrails(user.ids)))
            )
          ).pipe(
            map(trails => ({
              trails,
              userProfile: {
                alias: user.alias || undefined,
                avatar: user.avatar || undefined,
                nbPublications: user.nbPublications || 0,
                nbComments: user.nbComments || 0,
                nbRates: user.nbRates || 0,
              } as UserProfile
            }))
          )
        ),
      ),
      result => {
        if (current === undefined || !Arrays.sameContent(current, result.trails)) {
          current = result.trails;
          this.loading = false;
          this.ngZone.run(() => this.trails$.next(List(result.trails.map(t => of(t)))));
          this.changesDetection.detectChanges();
        }
        const title = result.userProfile.alias || this.i18n.texts.pages.preferences.anonymous;
        if (this.title !== title) {
          this.title = title;
          this.changesDetection.detectChanges();
        }
        if (!ObjectUtils.sameContent(this.userProfile, result.userProfile, 1)) {
          this.userProfile = result.userProfile;
          this.changesDetection.detectChanges();
        }
      }
    );
  }

  private async initShare(shareId: string, sharedBy: string) {
    const modules = await Promise.all([
      import('@trailence/services/database/share.service'),
      import('@trailence/model/share'),
    ]);
    const shareService = this.injector.get(modules[0].ShareService);
    const shareModel = modules[1];
    type Share = InstanceType<typeof shareModel.Share>;
    this.byStateAndVisible.subscribe(
      combineLatest([
        shareService.getShare$(shareId, sharedBy).pipe(
          switchMap(share => {
            if (!share) return this.onItemEmpty<{share: Share, trails: Observable<Trail | null>[]}>(
              () => shareService.storeLoadedAndServerUpdates$(),
              () => shareService.getShare$(shareId, sharedBy),
            );
            return shareService.getTrailsByShare([share]).pipe(
              map(result => ({share, trails: result.get(share) ?? []}))
            );
          })
        ),
        this.i18n.texts$,
      ]), ([result, texts]) => {
        this.title = result.share.name;
        if (sharedBy === this.injector.get(AuthService).email) {
          this.title2 = texts.pages.trails.your_share;
        } else {
          this.title2 = texts.pages.trails.share_from + ' ' + sharedBy;
        }
        const newList = List(result.trails);
        if (!newList.equals(this.trails$.value))
          this.trails$.next(newList);
        this.loading = false;
        this.initView('share-' + result.share.uuid + '-' + result.share.owner);
        this.actions = shareService.getShareMenu(result.share);
        this.changesDetection.detectChanges();
      }
    );
  }

  private async initSearch() {
    // title
    this.byStateAndVisible.subscribe(
      this.i18n.texts$,
      i18n => {
        this.title = i18n.menu.search_trail;
        this.changesDetection.detectChanges();
      }
    );
    this.initView('search-trails');

    const modules = await Promise.all([
      import('@trailence/services/search-trails/search-trails.service'),
      import('@trailence/services/fetch-source/fetch-source.service'),
    ]);
    // search service
    const service = this.injector.get(modules[0].SearchTrailsService);
    const fetchSource = this.injector.get(modules[1].FetchSourceService);
    // searching
    this.loading = false;
    this.byStateAndVisible.subscribe(service.searching$, searching => {
      if (this.loading !== searching) {
        this.loading = searching;
        this.changesDetection.detectChanges();
      }
    });
    this.byStateAndVisible.subscribe(service.searchMeassage$, message => {
      if (this.message !== message) {
        this.message = message;
        this.changesDetection.detectChanges();
      }
    });
    // map state change
    this.byStateAndVisible.subscribe(
      this._trailsAndMap$.pipe(
        switchMap(trailsAndMap => {
          if (!trailsAndMap) return of(undefined);
          return trailsAndMap.map$.pipe(
            switchMap(mapComponent => {
              if (!mapComponent) return of(undefined);
              return mapComponent.renderer$.pipe(
                switchMap(renderer => {
                  if (!renderer) return of(undefined);
                  return combineLatest([
                    renderer.mapState.center$,
                    renderer.mapState.zoom$.pipe(map(zoom => Math.floor(zoom)), distinctUntilChanged()),
                    fetchSource.getAllowedPlugins$(),
                  ]).pipe(
                    debounceTime(200),
                    map(([center, zoom, _]) => ({bounds: renderer.getBounds(), zoom}))
                  )
                })
              );
            })
          );
        }),
      ),
      state => service.mapStateChanged(state)
    );
    // map toolbar
    this.byStateAndVisible.subscribe(service.mapTopToolbar$, toolbar => {
      this.mapTopToolbar$.next(toolbar);
      this.changesDetection.detectChanges();
    });
    // refresh toolbar when network change or size change or filters change
    this.byStateAndVisible.subscribe(combineLatest([
      this.connected$,
      concat(of(undefined), this.injector.get(BrowserService).resize$),
      this._trailsAndMap$,
      this.filters$
    ]), () => {
      this.mapTopToolbar$.next([...this.mapTopToolbar$.value]);
    });
    // results
    this.byStateAndVisible.subscribe(service.trails$, trails => {
      this.trails$.next(trails);
      this.changesDetection.detectChanges();
    });
    this.byStateAndVisible.subscribe(service.bubbles$, bubbles => {
      this.bubbles$.next(bubbles);
      this.changesDetection.detectChanges();
    });
    this.byState.add(this.visible$.subscribe(visible => {
      if (!visible) service.setFilters(undefined);
      else service.setFilters(this.filters$);
    }));
  }


  private initModeration(): void {
    this.viewId = 'moderation';
    this.actions = [];
    // title
    this.byState.add(this.i18n.texts$.pipe(map(texts => texts.publications.moderation.menu_title)).subscribe(title => {
      this.title = title;
      this.changesDetection.detectChanges();
    }));
    // trails
    const refresh$ = new BehaviorSubject<boolean>(true);
    this.listToolbar = [
      new MenuItem().setIcon('refresh').setI18nLabel('publications.moderation.refresh')
      .setAction(() => refresh$.next(true))
    ];
    let first = true;
    this.byStateAndVisible.subscribe(
      refresh$.pipe(switchMap(() => {
        first = true;
        this.loading = true;
        this.ngZone.run(() => this.trails$.next(List()));
        return from(import('@trailence/services/moderation/moderation.service')).pipe(
          switchMap(module => this.injector.get(module.ModerationService).getTrailsToReview()),
        );
      })),
      trails => {
        const newList = List(trails);
        if (first || !newList.equals(this.trails$.value)) {
          first = false;
          this.loading = false;
          this.ngZone.run(() => this.trails$.next(newList));
        }
      }
    );
  }

  private async initMyPublications() {
    this.viewId = 'my-publications';
    this.actions = [];
    // title
    this.byState.add(this.i18n.texts$.pipe(map(texts => texts.publications.my_public_trails_name)).subscribe(title => {
      this.title = title;
      this.changesDetection.detectChanges();
    }));
    const modules = await Promise.all([
      import('@trailence/services/database/my-public-trails.service'),
      import('@trailence/services/fetch-source/fetch-source.service'),
    ]);
    // trails
    let first = true;
    this.byStateAndVisible.subscribe(
      this.injector.get(modules[0].MyPublicTrailsService).myPublicTrails$.pipe(
        switchMap(ids => this.injector.get(modules[1].FetchSourceService).getTrailence$().pipe(
          switchMap(plugin => plugin ? from(plugin.getTrails(ids.map(pair => pair.publicUuid))) : of([] as Trail[])),
          map(trails => trails.map(trail => of(trail))),
        ))
      ),
      trails => {
        const newList = List(trails);
        if (first || !newList.equals(this.trails$.value)) {
          first = false;
          this.loading = false;
          this.ngZone.run(() => this.trails$.next(newList));
        }
      }
    );
  }


  private onItemEmpty<T>(storeReady$: () => Observable<boolean>, getItem$: (auth: AuthResponse) => Observable<any>): Observable<T> {
    return this.injector.get(AuthService).auth$.pipe(
      switchMap(auth => !auth ? EMPTY : combineLatest([ // NOSONAR
        storeReady$(),
        this.visible$,
        this.injector.get(NetworkService).server$,
        getItem$(auth).pipe(
          firstTimeout(item => !!item, 2000, () => null),
        ),
      ]).pipe(
        switchMap(([loaded, visible, connected, item]) => {
          if (item === null && (!connected || (loaded && visible))) {
            logger.warn('Item not found, redirecting to home');
            void this.ngZone.run(() => import('@ionic/angular/nav-controller').then(m =>this.injector.get(m.NavController).navigateRoot('/')));
          }
          return EMPTY;
        })
      ))
    );
  }

  private reset(): void {
    this.viewId = undefined;
    this.title = '';
    this.title2 = undefined;
    this.trails$.next(undefined);
    this.bubbles$.next([]);
    this.actions = [];
    this.message = undefined;
    this.loading = true;
    this.listToolbar = undefined;
    this.mapTopToolbar$.next([]);
    this.titleLongPressEvent = undefined;
    this.userProfile = undefined;
  }

}
