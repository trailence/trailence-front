import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Injector, Input, Output, SimpleChanges } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { TrackMetadataComponent, TrackMetadataConfig } from '../track-metadata/track-metadata.component';
import { Track } from '@trailence/model/track';
import { TrackService } from '@trailence/services/database/track.service';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonBadge } from '@ionic/angular/ion-badge';
import { Platform } from '@ionic/angular/platform';
import { DomController } from '@ionic/angular/dom-controller';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { BehaviorSubject, combineLatest, firstValueFrom, map, Observable, of, Subscription, switchMap } from 'rxjs';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { TagService } from '@trailence/services/database/tag.service';
import { AuthService } from '@trailence/services/auth/auth.service';
import { debounceTimeExtended } from '@trailence/utils/rxjs/debounce-time-extended';
import { TrailMenuService } from '@trailence/services/database/trail-menu.service';
import { Arrays } from '@trailence/utils/arrays';
import { AssetsService } from '@trailence/services/assets/assets.service';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { PhotoService } from '@trailence/services/database/photo.service';
import { Photo } from '@trailence/model/photo';
import { PhotosSliderComponent } from "../photos-slider/photos-slider.component";
import { Router } from '@angular/router';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { PhotoInfo, TrailInfo } from '@trailence/services/fetch-source/fetch-source.interfaces';
import { OsmcSymbolService } from '@trailence/services/geolocation/osmc-symbol.service';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { RateComponent } from '../trail/rate-and-comments/rate/rate.component';
import { MySelectionService } from '@trailence/services/database/my-selection.service';
import { LongPressDirective } from '@trailence/utils/long-press.directive';
import { TrailSmallMapComponent } from '../trail-small-map/trail-small-map.component';
import { TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { NgClass, NgStyle } from '@angular/common';
import { TrailLink } from '@trailence/model/dto/trail-link';
import { TrailSmallElevationProfileComponent } from '../trail-small-elevation-profile/trail-small-elevation-profile.component';
import { TrailGraphComponent } from '../trail-graph/trail-graph.component';
import { TrailPublicationInfoService } from '@trailence/services/database/trail-publication-info.service';
import { SHARED_OWNER_PREFIX } from '@trailence/model/dto/trail-collection';
import { getLoopTypeIcon, TrailLoopType } from '@trailence/model/dto/trail-loop-type';
import { getActivityIcon, TrailActivity } from '@trailence/model/dto/trail-activity';
import { AuthResponse } from '@trailence/services/auth/auth-response';

interface State {
  trail: Trail | undefined;
  trackSnapshot: TrackMetadataSnapshot | undefined | null;
  mode: 'live' | 'snapshot';
  trailInfo: TrailInfo | undefined | null;
  trailTagsNames: string[] | undefined;
  trailPhotos: Photo[] | PhotoInfo[] | undefined;
  photoEnabled: boolean;
  smallMapEnabled: boolean;
  elevationProfile: boolean;
}

class Data {
  trailName: string = '';
  location: string = '';
  startDateValue?: number;
  startDateString: string = '';
  loopTypeValue?: TrailLoopType;
  loopTypeName: string = '';
  loopTypeIcon: string = getLoopTypeIcon(undefined);
  activityValue?: TrailActivity;
  activityName: string = '';
  activityIcon: string = getActivityIcon(undefined);
  openUrl?: string;
  inMySelection: boolean = false;
  auth?: AuthResponse;
  photos: Photo[] = [];
  tags: string[] = [];
  fullTrack?: Track;
  trackSnapshot?: TrackMetadataSnapshot;

  publicTrailUuid?: string;
  trailLink?: TrailLink;
  draftTrailUuid?: string;
  submittedTrailUuid?: string;
  rejectedTrailUuid?: string;

  oscmSymbolValue?: string;
  oscmSymbol?: SafeHtml;

  rating?: {rate: number; nbRates: number | undefined};
  author?: {publicId?: string, name?: string, me?: boolean};
}

@Component({
    selector: 'app-trail-overview',
    templateUrl: './trail-overview.component.html',
    styleUrls: ['./trail-overview.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
      IonSpinner, IonButton, IonCheckbox, IonIcon, IonBadge,
      PhotosSliderComponent, TrailSmallMapComponent, TrailSmallElevationProfileComponent,
      RateComponent,
      LongPressDirective,
      NgClass, NgStyle,
      TrailGraphComponent,
    ]
})
export class TrailOverviewComponent extends AbstractComponent<State> {

  @Input() trail?: Trail;
  @Input() refreshMode: 'live' | 'snapshot' = 'snapshot';
  @Input() fromCollection = true;
  @Input() isAllCollections = false;
  @Input() isModeration = false;
  @Input() trackSnapshot: TrackMetadataSnapshot | null | undefined;
  @Input() trailInfo: TrailInfo | null | undefined;
  @Input() trailTagsNames?: string[];
  @Input() trailPhotos?: Photo[] | PhotoInfo[];

  @Input() selectable = false;
  @Input() selected = false;
  @Output() selectedChange = new EventEmitter<boolean>();

  @Input() config?: TrackMetadataConfig;
  @Input() photoEnabled = true;
  @Input() hasFixedHeight = false;
  @Input() photoCanBeOnLeft = true;
  @Input() alwaysShowLocation = false;
  @Input() smallMapEnabled = false;
  @Input() elevationProfile = false;
  @Input() maxWidth = 240;

  @Input() delayLoading = false;
  @Output() updated = new EventEmitter<boolean>();

  @Input() showPublished = false;
  @Input() hideMenu = false;

  @Input() enableShowOnMap = false;
  @Output() showOnMap = new EventEmitter<Trail>();

  @Input() linkWithSlug = false;
  @Input() dateWithoutTime = false;

  @Input() enableTabs = false;
  selectedTab = 'info';

  @Input() showAuthor = true;

  @Input() renameOnTrailNamePress = false;
  trailNamePressed(): void {
    if(this.renameOnTrailNamePress && this.trail && this.trail.owner === this.auth.email)
      void import('../../services/functions/trail-rename').then(m => {
        if (this.trail) void m.openRenameTrailDialog(this.injector, this.trail);
      });
  }

  @Output() openTrailEvent = new EventEmitter<Trail>();

  readonly id = IdGenerator.generateId();
  dataState?: State;
  data?: Data;

  private static firstRateLoading = true;

  constructor(
    injector: Injector,
    private readonly trackService: TrackService,
    public readonly i18n: I18nService,
    changeDetector: ChangeDetectorRef,
    public trailMenuService: TrailMenuService,
    private readonly tagService: TagService,
    public readonly auth: AuthService,
    private readonly browser: BrowserService,
    private readonly assets: AssetsService,
    private readonly domController: DomController,
    private readonly photoService: PhotoService,
    private readonly router: Router,
    private readonly preferencesService: PreferencesService,
    private readonly mySelectionService: MySelectionService,
    private readonly platform: Platform,
  ) {
    super(injector);
    changeDetector.detach();
  }

  protected override initComponent(): void {
    this.observeVisibility = this.delayLoading;
    this.visible$.subscribe(visible => {
      if (visible) this.update(this.dataState, this.getCurrentComponentState());
      else this.unsubscribe();
    });
    if (this.delayLoading) this.changesDetection.detectChanges();
  }

  protected override destroyComponent(): void {
    this.unsubscribe();
  }

  protected override getComponentState(): State {
    return {
      trail: this.trail,
      trackSnapshot: this.trackSnapshot,
      mode: this.refreshMode,
      trailInfo: this.trailInfo,
      trailTagsNames: this.trailTagsNames,
      trailPhotos: this.trailPhotos,
      photoEnabled: this.photoEnabled,
      smallMapEnabled: this.smallMapEnabled,
      elevationProfile: this.elevationProfile,
    };
  }

  protected override onChangesBeforeCheckComponentState(changes: SimpleChanges): void {
    if (!this.visible) return;
    if (changes['selected'] || changes['enableShowOnMap'] || changes['hideMenu'] || changes['photoCanBeOnLeft'] || changes['maxWidth']) this.changesDetection.detectChanges();
  }

  protected override onComponentStateChanged(previousState: State | undefined, newState: State | undefined): void {
    if (!this.visible) return;
    this.update(this.dataState, newState);
  }

  private update(previousState: State | undefined, newState: State | undefined): void {
    this.data ??= new Data();
    this.updateTrack(previousState, newState);
    this.updateAuth(this.data);
    this.updateTrail(this.data, previousState?.trail, previousState?.trailInfo, newState?.trail, newState?.trailInfo);
    this.updateMySelection(this.data, previousState?.trail, newState?.trail);
    this.undatePublicationInfo(this.data, previousState?.trail, newState?.trail);
    this.updatePhotos(this.data, previousState?.trail, previousState?.trailPhotos, newState?.trail, newState?.trailPhotos);
    this.updateTags(this.data, previousState?.trail, previousState?.trailTagsNames, newState?.trail, newState?.trailTagsNames);
    this.dataState = newState;
  }

  private unsubscribe(): void {
    this._trackSubscription?.unsubscribe();
    this._trackSubscription = undefined;
    this._authSubscription?.unsubscribe();
    this._authSubscription = undefined;
    this._trailSubscription?.unsubscribe();
    this._trailSubscription = undefined;
    this._mySelectionSubscription?.unsubscribe();
    this._mySelectionSubscription = undefined;
    this._publicationInfoSubscription?.unsubscribe();
    this._publicationInfoSubscription = undefined;
    this._photosSubscription?.unsubscribe();
    this._photosSubscription = undefined;
    this._tagsSubscription?.unsubscribe();
    this._tagsSubscription = undefined;
  }

  private readonly _track$ = new BehaviorSubject<{startDate?: number, fullTrack?: Track, trackSnapshot?: TrackMetadataSnapshot} | undefined>(undefined);
  private _trackSubscription?: Subscription;
  private updateTrack(previousState: State | undefined, newState: State | undefined): void {
    if (this.trackSnapshot && this.refreshMode !== 'live' && !this.smallMapEnabled && !this.elevationProfile && !this.enableTabs) {
      this._trackSubscription?.unsubscribe();
      this._trackSubscription = undefined;
      const current = this._track$.value;
      if (!current || current.fullTrack || current.startDate !== this.trackSnapshot.startDate || this.trackSnapshot !== current.trackSnapshot) {
        this._track$.next({trackSnapshot: this.trackSnapshot, startDate: this.trackSnapshot.startDate});
        this.removeTrackMetadata();
        this._trackMetadataInitialized = false;
      }
      return;
    }
    if (!newState?.trail) {
      this._trackSubscription?.unsubscribe();
      this._trackSubscription = undefined;
      if (this._track$.value) this._track$.next(undefined);
      this.removeTrackMetadata();
      this._trackMetadataInitialized = false;
      return;
    }
    if (previousState?.trail?.uuid !== newState.trail.uuid ||
        previousState?.trail?.owner !== newState.trail.owner ||
        previousState?.elevationProfile !== newState.elevationProfile ||
        previousState?.smallMapEnabled !== newState.smallMapEnabled ||
        previousState?.mode !== newState.mode
    ) {
      this._trackSubscription?.unsubscribe();
      if (this._track$.value) this._track$.next(undefined);
      this.removeTrackMetadata();
      this._trackMetadataInitialized = false;
      const newTrail = newState.trail;
      this._trackSubscription = newTrail.currentTrackUuid$
      .pipe(
        switchMap(uuid => this.refreshMode === 'live' || this.smallMapEnabled || this.elevationProfile || this.enableTabs ? this.trackService.getFullTrack$(uuid, newTrail.owner) : this.trackService.getMetadata$(uuid, newTrail.owner)),
        switchMap(track => {
          if (!track) return of(undefined);
          if (track instanceof Track) {
            return combineLatest([of(track), track.metadata.startDate$, of(undefined)]);
          }
          return of([undefined, track.startDate, track] as [Track | undefined, number | undefined, TrackMetadataSnapshot | undefined]);
        })
      )
      .subscribe(result => {
        const current = this._track$.value;
        if (!result) {
          if (current) this._track$.next(undefined);
        } else if (current?.fullTrack !== result[0] || current?.startDate !== result[1] || current?.trackSnapshot !== result[2]) {
          this._track$.next({fullTrack: result[0], startDate: result[1], trackSnapshot: result[2]});
        }
      });
    }
  }


  private _authSubscription?: Subscription;
  private updateAuth(data: Data): void {
    if (this._authSubscription) return;
    this._authSubscription = this.auth.userChanged$.subscribe(auth => {
      data.auth = auth;
      this.changesDetection.detectChanges();
    });
  }

  private _trailSubscription?: Subscription;
  private _trailInfo$?: Observable<TrailInfo | null>;
  private updateTrail(
    data: Data,
    previousTrail: Trail | undefined,
    previousTrailInfo: TrailInfo | null | undefined,
    newTrail: Trail | undefined,
    newTrailInfo: TrailInfo | null | undefined,
  ): void {
    if (this._trailSubscription && previousTrail === newTrail && previousTrailInfo === newTrailInfo) return;
    this._trailSubscription?.unsubscribe();
    this._trailSubscription = undefined;
    if (!newTrail) {
      data.trailName = '';
      data.location = '';
      data.startDateValue = undefined;
      data.startDateString = '';
      data.loopTypeValue = undefined;
      data.loopTypeName = '';
      data.loopTypeIcon = getLoopTypeIcon(undefined);
      data.activityValue = undefined;
      data.activityName = '';
      data.activityIcon = getActivityIcon(undefined);
      data.openUrl = undefined;
      data.oscmSymbolValue = undefined;
      data.oscmSymbol = undefined;
      data.fullTrack = undefined;
      data.trackSnapshot = undefined;
      return;
    }
    if (!this._trailInfo$ || newTrailInfo !== previousTrailInfo || newTrail.uuid !== previousTrail?.uuid || newTrail.owner !== previousTrail?.owner)
      this._trailInfo$ = newTrailInfo !== undefined ? of(newTrailInfo) :
        (newTrail.owner.includes('@') ? of(null) : this.injector.get(FetchSourceService).getTrailInfo$(newTrail.owner, newTrail.uuid));
    let previousI18nState = 0;
    this._trailSubscription = combineLatest([
      this.i18n.stateChanged$,
      newTrail.name$,
      newTrail.location$,
      newTrail.date$,
      newTrail.dateTzOffset$,
      newTrail.loopType$,
      newTrail.activity$,
      this._trailInfo$,
      this._track$,
    ]).pipe(
      debounceTimeExtended(0, 10),
    )
    .subscribe(([i18nState, name, location, date, dateTzOffset, loopType, activity, trailInfo, trackInfo]) => {
      const force = i18nState !== previousI18nState;
      let changed = force;
      if (trailInfo?.lang && trailInfo.lang !== this.preferencesService.preferences.lang && trailInfo.nameTranslations?.[this.preferencesService.preferences.lang])
        name = trailInfo.nameTranslations[this.preferencesService.preferences.lang];
      if (name !== data.trailName) {
        data.trailName = name;
        changed = true;
      }
      if (location !== data.location) {
        data.location = location;
        changed = true;
      }
      if (loopType !== data.loopTypeValue || force) {
        data.loopTypeValue = loopType;
        data.loopTypeName = loopType ? this.i18n.texts.loopType[loopType] : '';
        data.loopTypeIcon = getLoopTypeIcon(loopType);
        changed = true;
      }
      if (activity !== data.activityValue || force) {
        data.activityValue = activity;
        data.activityName = activity ? this.i18n.texts.activity[activity] : '';
        data.activityIcon = getActivityIcon(activity);
        changed = true;
      }
      let startDate = date ?? trackInfo?.startDate;
      if (startDate !== data.startDateValue || force) {
        data.startDateValue = startDate;
        data.startDateString = startDate ? this.dateWithoutTime ? this.i18n.timestampToDateString(startDate) : this.i18n.timestampToDateTimeString(startDate, false, dateTzOffset) : '';
        changed = true;
      }
      if (trackInfo?.fullTrack !== data.fullTrack) {
        data.fullTrack = trackInfo?.fullTrack;
        changed = true;
      }
      if (trackInfo?.trackSnapshot !== data.trackSnapshot) {
        data.trackSnapshot = trackInfo?.trackSnapshot;
        changed = true;
      }

      if (!this._trackMetadataInitialized && (data.fullTrack || data.trackSnapshot)) {
        this.changesDetection.detectChanges(() => {
          this.initTrackMetadata();
        });
      }

      if (data.oscmSymbolValue !== trailInfo?.oscmSymbol) {
        data.oscmSymbolValue = trailInfo?.oscmSymbol;
        data.oscmSymbol = data.oscmSymbolValue ? this.generateRouteSymbol(data.oscmSymbolValue) : undefined;
        changed = true;
      }
      let openUrl = undefined;
      if (!this.platform.is('capacitor')) {
        if (this.linkWithSlug && trailInfo?.externalUrl)
          openUrl = trailInfo.externalUrl;
        else
          openUrl = '/trail/' + newTrail.owner + '/' + newTrail.uuid;
        if (newTrail.fromModeration) openUrl += '/moderation';
      }
      if (openUrl !== data.openUrl) {
        data.openUrl = openUrl;
        changed = true;
      }
      const rating = trailInfo?.rating !== undefined ? {rate: trailInfo.rating, nbRates: trailInfo.nbRates} : undefined;
      if (rating?.rate !== data.rating?.rate && rating?.nbRates !== data.rating?.nbRates) {
        data.rating = rating;
        changed = true;
        if (rating && TrailOverviewComponent.firstRateLoading) {
          // inside a @defer block => need change detection once loaded
          void import('../trail/rate-and-comments/rate/rate.component')
          .then(() => {
            TrailOverviewComponent.firstRateLoading = false;
            this.changesDetection.detectChanges();
          });
        }
      }
      const author = this.showAuthor && trailInfo ? {publicId: trailInfo.authorPublicId, name: trailInfo.author, me: trailInfo.itsMine} : undefined;
      if (author?.publicId !== data.author?.publicId || author?.name !== data.author?.name || author?.me !== data.author?.me) {
        data.author = author;
        changed = true;
      }
      if (changed) this.changesDetection.detectChanges(() => this.updated.emit(true));
    });
  }

  private _mySelectionSubscription?: Subscription;
  private updateMySelection(
    data: Data,
    previousTrail: Trail | undefined,
    newTrail: Trail | undefined,
  ): void {
    if (this._mySelectionSubscription && newTrail?.uuid === previousTrail?.uuid && newTrail?.owner === previousTrail?.owner) return;
    this._mySelectionSubscription?.unsubscribe();
    this._mySelectionSubscription = undefined;
    if (!newTrail) {
      data.inMySelection = false;
      return;
    }
    this._mySelectionSubscription = this.mySelectionService.getMySelection()
    .subscribe(sel => {
      const found = sel.some(t => t.uuid === newTrail.uuid && t.owner === newTrail.owner);
      if (found === data.inMySelection) return;
      data.inMySelection = found;
      this.changesDetection.detectChanges();
    });
  }

  private _publicationInfoSubscription?: Subscription;
  private undatePublicationInfo(
    data: Data,
    previousTrail: Trail | undefined,
    newTrail: Trail | undefined,
  ): void {
    if (!this.showPublished) {
      this._publicationInfoSubscription?.unsubscribe();
      this._publicationInfoSubscription = undefined;
      data.publicTrailUuid = undefined;
      data.trailLink = undefined;
      data.draftTrailUuid = undefined;
      data.submittedTrailUuid = undefined;
      data.rejectedTrailUuid = undefined;
      return;
    }
    if (this._publicationInfoSubscription && newTrail?.uuid === previousTrail?.uuid && newTrail?.owner === previousTrail?.owner) return;
    this._publicationInfoSubscription?.unsubscribe();
    this._publicationInfoSubscription = undefined;
    if (!newTrail) {
      data.publicTrailUuid = undefined;
      data.trailLink = undefined;
      data.draftTrailUuid = undefined;
      data.submittedTrailUuid = undefined;
      data.rejectedTrailUuid = undefined;
      return;
    }
    this._publicationInfoSubscription = this.injector.get(TrailPublicationInfoService).getTrailPublicationInfo(newTrail.owner, newTrail.uuid).subscribe(publicationInfo => {
      let changed = false;
      if (publicationInfo.published?.publicUuid !== data.publicTrailUuid) {
        data.publicTrailUuid = publicationInfo.published?.publicUuid;
        changed = true;
      }
      if (publicationInfo.link !== data.trailLink) {
        data.trailLink = publicationInfo.link;
        changed = true;
      }
      if (publicationInfo.draft?.uuid !== data.draftTrailUuid) {
        data.draftTrailUuid = publicationInfo.draft?.uuid;
        changed = true;
      }
      if (publicationInfo.submitted?.uuid !== data.submittedTrailUuid) {
        data.submittedTrailUuid = publicationInfo.submitted?.uuid;
        changed = true;
      }
      if (publicationInfo.rejected?.uuid !== data.rejectedTrailUuid) {
        data.rejectedTrailUuid = publicationInfo.rejected?.uuid;
        changed = true;
      }
      if (changed) this.changesDetection.detectChanges();
    });
  }

  private _photosSubscription?: Subscription;
  private updatePhotos(
    data: Data,
    previousTrail: Trail | undefined,
    previousPhotos: Photo[] | PhotoInfo[] | undefined,
    newTrail: Trail | undefined,
    newPhotos: Photo[] | PhotoInfo[] | undefined,
  ): void {
    if (!this.photoEnabled && !this.enableTabs) {
      this._photosSubscription?.unsubscribe();
      this._photosSubscription = undefined;
      data.photos = [];
      return;
    }
    if (newPhotos !== undefined && newTrail !== undefined) {
      this._photosSubscription?.unsubscribe();
      this._photosSubscription = undefined;
      if (newPhotos.length === 0)
        data.photos = [];
      else if (newPhotos[0] instanceof Photo)
        data.photos = newPhotos as Photo[];
      else {
        const service = this.injector.get(FetchSourceService);
        data.photos = (newPhotos as PhotoInfo[]).map((p, index) => service.toPhoto(p, newTrail.owner, newTrail.uuid, index));
      }
      data.photos.sort((p1, p2) => {
        if (p1.isCover) return -1;
        if (p2.isCover) return 1;
        return p1.index - p2.index;
      });
      return;
    }
    if (!newTrail) {
      this._photosSubscription?.unsubscribe();
      this._photosSubscription = undefined;
      data.photos = [];
      return;
    }
    if (this._photosSubscription && previousTrail?.uuid === newTrail.uuid && previousTrail?.owner === newTrail.owner) return;
    this._photosSubscription?.unsubscribe();
    this._photosSubscription = undefined;
    this._photosSubscription = this.photoService.getTrailPhotos$(newTrail)
    .pipe(
      debounceTimeExtended(0, 10),
    )
    .subscribe(photos => {
      if (Arrays.sameContent(data.photos, photos)) return;
      data.photos = photos.sort((p1, p2) => {
        if (p1.isCover) return -1;
        if (p2.isCover) return 1;
        return p1.index - p2.index;
      });
      this.changesDetection.detectChanges();
    });
  }

  private _tagsSubscription?: Subscription;
  private updateTags(
    data: Data,
    previousTrail: Trail | undefined,
    previousTags: string[] | undefined,
    newTrail: Trail | undefined,
    newTags: string[] | undefined,
  ): void {
    if (newTags !== undefined) {
      this._tagsSubscription?.unsubscribe();
      this._tagsSubscription = undefined;
      data.tags = newTags;
      return;
    }
    if (this._tagsSubscription && previousTrail?.uuid === newTrail?.uuid && previousTrail?.owner === newTrail?.owner) return;
    this._tagsSubscription?.unsubscribe();
    this._tagsSubscription = undefined;
    if (!newTrail) {
      data.tags = [];
      return;
    }
    this._tagsSubscription = (newTrail.owner.startsWith(SHARED_OWNER_PREFIX) ? of(true) : this.auth.userChanged$.pipe(map(auth => auth?.email === newTrail.owner)))
    .pipe(
      switchMap(ok => ok ? this.tagService.getTrailTagsFullNames$(newTrail.owner, newTrail.uuid) : of([]))
    )
    .subscribe(tags => {
      const names = [...tags].sort((t1, t2) => t1.localeCompare(t2, this.preferencesService.preferences.lang));
      if (Arrays.equals(names, data.tags)) return;
      data.tags = names;
      this.changesDetection.detectChanges(() => this.updated.emit(true));
    });
  }


  private _trackMetadataInitialized = false;
  private initTrackMetadata(): void {
    this._trackMetadataInitialized = true;
    const element = document.getElementById('track-metadata-' + this.id);
    if (!element) return;
    while (element.previousElementSibling) element.previousElementSibling.remove();
    TrackMetadataComponent.init(element.parentElement!, element, this._track$.pipe(map(t => t?.fullTrack ?? t?.trackSnapshot)), of(undefined), this.config!, this.assets, this.i18n, this.whenVisible, this.domController, this.preferencesService.preferences);
  }
  private removeTrackMetadata(): void {
    const element = document.getElementById('track-metadata-' + this.id);
    if (element) {
      while (element.previousElementSibling) element.previousElementSibling.remove();
    }
  }

  setSelected(selected: boolean) {
    if (selected === this.selected) return;
    this.selected = selected;
    this.selectedChange.emit(selected);
  }

  async openMenu(event: MouseEvent) {
    event.stopPropagation();
    const y = event.pageY;
    const h = this.browser.height;
    const remaining = h - y - 15;
    const collection = this.fromCollection || this.isAllCollections ?
      await firstValueFrom(
        this.injector.get(TrailCollectionService).getCollection$(this.trail!.collectionUuid, this.auth.email ?? '').pipe(filterDefined())
      ) : undefined;
    const menu = this.trailMenuService.getTrailsMenu([this.trail!], false, collection, false, this.isAllCollections, this.isModeration);
    let estimatedHeight = 16;
    for (const item of menu) {
      if (item.isSeparator()) estimatedHeight += 2;
      else estimatedHeight += 31;
    }
    if (menu.length && menu[0].isSectionTitle()) {
      // if items become toolbars, we should take it into account
      const i1 = menu.findIndex((item, index) => index > 0 && (item.isSeparator() || item.isSectionTitle()));
      if (i1 <= 6 && i1 > 0) {
        estimatedHeight = estimatedHeight - i1 * 31 + 80;
        const i2 = menu.findIndex((item, index) => index > i1 && (item.isSeparator() || item.isSectionTitle()));
        if (i2 > 0 && (i2 - i1) <= 6) {
          estimatedHeight = estimatedHeight - (i2 - i1) * 31 + 80;
        }
      }
    }
    const offsetY = estimatedHeight <= remaining ? 0 : Math.max(-y + 25, remaining - estimatedHeight);
    const maxHeight = remaining - offsetY;

    const modules = await Promise.all([
      import('../menus/menu-content/menu-content.component'),
      import('@ionic/angular/popover-controller'),
    ]);
    const popover = await this.injector.get(modules[1].PopoverController).create({
      component: modules[0].MenuContentComponent,
      componentProps: {
        menu,
        enableToolbarsForSections: 3,
      },
      cssClass: 'always-tight-menu',
      event: event,
      side: 'right',
      dismissOnSelect: true,
    });
    popover.style.setProperty('--offset-y', offsetY + 'px');
    popover.style.setProperty('--max-height', maxHeight + 'px');
    await popover.present();
  }

  openPhotos(slider: PhotosSliderComponent): void {
    if (!this.data) return;
    void this.photoService.openSliderPopup(this.data.photos, slider.index);
  }

  openTrail(uuid?: string): void {
    if (!this.trail) return;
    if (uuid) {
      void this.router.navigate(['trail', this.trail.owner, uuid], {queryParams: { from: this.router.url }});
      return;
    }
    this.openTrailEvent.emit(this.trail);
    if (this.trail.fromModeration)
      void this.router.navigate(['trail', this.trail.owner, this.trail.uuid, 'moderation'], {queryParams: { from: this.router.url }});
    else
      void this.router.navigate(['trail', this.trail.owner, this.trail.uuid], {queryParams: { from: this.router.url }});
  }

  openPublicTrail(): void {
    if (!this.data?.publicTrailUuid) return;
    void this.router.navigate(['trail', 'trailence', this.data.publicTrailUuid], {queryParams: { from: this.router.url }});
  }

  openTrailLink(): void {
    void import('../trail-link-popup/trail-link-popup.component')
    .then(m => {
      if (this.data?.trailLink) m.openTrailLink(this.injector, this.data.trailLink.trailOwner, this.data.trailLink.trailUuid);
    });
  }

  private generateRouteSymbol(symbol: string): SafeHtml | undefined {
    const svg = this.injector.get(OsmcSymbolService).generateSvg(symbol);
    return svg ? this.injector.get(DomSanitizer).bypassSecurityTrustHtml(svg) : undefined; // NOSONAR
  }

  toggleMySelection(): void {
    if (!this.data || !this.trail) return;
    const newValue = !this.data.inMySelection;
    this.data.inMySelection = newValue;
    if (newValue)
      this.mySelectionService.addSelection(this.trail.owner, this.trail.uuid);
    else
      this.mySelectionService.deleteSelection(this.trail.owner, this.trail.uuid);
    this.changesDetection.detectChanges();
  }

  setTab(tab: string) {
    if (!this.enableTabs || this.selectedTab === tab) return;
    this.selectedTab = tab;
    this.changesDetection.detectChanges(() => {
      if (tab === 'elevation') {
        // loading of component is in a @defer
        void import('@trailence/components/trail-graph/trail-graph.component')
        .then(() => this.changesDetection.detectChanges());
      }
    });
  }

}
