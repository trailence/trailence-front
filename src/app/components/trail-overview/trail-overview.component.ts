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
import { ChangesDetection } from '@trailence/utils/angular-helpers';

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
  constructor(
    private readonly injector: Injector,
    private readonly changesDetection: ChangesDetection,
    private readonly i18n: I18nService,
    private readonly preferencesService: PreferencesService,
    private readonly dateWithoutTime: boolean,
    private readonly searchableTextUpdated: EventEmitter<boolean>,
  ) {}

  private _changed = false;
  private _searchableTextChanged = false;

  i18nChanged(): void {
    if (this._startDate.timestamp) {
      if (this.dateWithoutTime) this._startDateString = this.i18n.timestampToDateString(this._startDate.timestamp);
      else this._startDateString = this.i18n.timestampToDateTimeString(this._startDate.timestamp, false, this._startDate.tzOffset);
      this._changed = true;
    }
    if (this._loopType) {
      this._loopTypeName = this.i18n.texts.loopType[this._loopType];
      this._changed = true;
    }
    if (this._activity) {
      this._activityName = this.i18n.texts.activity[this._activity];
      this._changed = true;
    }
  }

  private _trailName: string = '';
  get trailName() { return this._trailName; }
  set trailName(v: string) { if (v !== this._trailName) { this._trailName = v; this._changed = true; this._searchableTextChanged = true; } }

  private _location: string = '';
  get location() { return this._location; }
  set location(v: string) { if (v !== this._location) { this._location = v; this._changed = true; this._searchableTextChanged = true; } }

  private readonly _startDate: {timestamp: number | undefined; tzOffset: number | undefined} = {timestamp: undefined, tzOffset: undefined};
  get startDate() { return this._startDate; }
  set startDate(v: {timestamp: number | undefined; tzOffset: number | undefined}) {
    if (this.dateWithoutTime) {
      if (v.timestamp === this._startDate.timestamp) return;
      this._startDate.timestamp = v.timestamp;
      this._startDateString = this.i18n.timestampToDateString(v.timestamp);
      this._changed = true;
      return;
    }
    const changed = v.timestamp !== this._startDate.timestamp || (v.timestamp && v.tzOffset !== this._startDate.tzOffset);
    this._startDate.timestamp = v.timestamp;
    this._startDate.tzOffset = v.tzOffset;
    this._startDateString = v.timestamp ? this.i18n.timestampToDateTimeString(v.timestamp, false, v.tzOffset) : '';
    if (changed) this._changed = true;
  }

  private _startDateString: string = '';
  get startDateString() { return this._startDateString; }

  private _loopType?: TrailLoopType;
  get loopType() { return this._loopType; }
  set loopType(v: TrailLoopType | undefined) {
    if (v === this._loopType) return;
    this._loopType = v;
    this._loopTypeIcon = getLoopTypeIcon(v);
    this._loopTypeName = v ? this.i18n.texts.loopType[v] : '';
    this._changed = true;
  }
  private _loopTypeName: string = '';
  get loopTypeName() { return this._loopTypeName; }
  private _loopTypeIcon: string = getLoopTypeIcon(undefined);
  get loopTypeIcon() { return this._loopTypeIcon; }

  private _activity?: TrailActivity;
  get activity() { return this._activity; }
  set activity(v: TrailActivity | undefined) {
    if (v === this._activity) return;
    this._activity = v;
    this._activityIcon = getActivityIcon(v);
    this._activityName = v ? this.i18n.texts.activity[v] : '';
    this._changed = true;
  }
  private _activityName: string = '';
  get activityName() { return this._activityName; }
  private _activityIcon: string = getActivityIcon(undefined);
  get activityIcon() { return this._activityIcon; }

  private _openUrl?: string;
  get openUrl() { return this._openUrl; }
  set openUrl(v: string | undefined) { if (v !== this._openUrl) { this._openUrl = v; this._changed = true; } }

  private _inMySelection: boolean = false;
  get inMySelection() { return this._inMySelection; }
  set inMySelection(v: boolean) { if (v !== this._inMySelection) { this._inMySelection = v; this._changed = true; } }

  private _mySelectionEnabled: boolean = false;
  get mySelectionEnabled() { return this._mySelectionEnabled; }
  set mySelectionEnabled(v: boolean) { if (v !== this._mySelectionEnabled) { this._mySelectionEnabled = v; this._changed = true; } }

  private _photos: Photo[] = [];
  get photos() { return this._photos; }
  set photos(v: Photo[]) {
    v.sort((p1, p2) => {
      if (p1.isCover) return -1;
      if (p2.isCover) return 1;
      return p1.index - p2.index;
    });
    if (Arrays.equals(v, this._photos)) return;
    this._photos = v;
    this._changed = true;
  }

  private _tags: string[] = [];
  get tags() { return this._tags; }
  set tags(v: string[]) {
    v = [...v].sort((t1, t2) => t1.localeCompare(t2, this.preferencesService.preferences.lang));
    if (Arrays.equals(v, this._tags)) return;
    this._tags = v;
    this._changed = true;
    this._searchableTextChanged = true;
  }

  private _fullTrack?: Track;
  private _trackSnapshot?: TrackMetadataSnapshot;
  get fullTrack() { return this._fullTrack; }
  get trackSnapshot() { return this._trackSnapshot; }
  set track(v: Track | TrackMetadataSnapshot | undefined) {
    if (v instanceof Track) {
      if (this._fullTrack === v) return;
      this._fullTrack = v;
      this._trackSnapshot = undefined;
      this._changed = true;
      return;
    }
    if (v === this._trackSnapshot && !this._fullTrack) return;
    this._fullTrack = undefined;
    this._trackSnapshot = v;
    this._changed = true;
  }

  private _publicTrailUuid?: string;
  get publicTrailUuid() { return this._publicTrailUuid; }
  set publicTrailUuid(v: string | undefined) { if (v !== this._publicTrailUuid) { this._publicTrailUuid = v; this._changed = true; } }

  private _trailLink?: TrailLink;
  get trailLink() { return this._trailLink; }
  set trailLink(v: TrailLink | undefined) {
    if (v === this._trailLink) return;
    if (v === undefined) {
      this._trailLink = undefined;
      this._changed = true;
      return;
    }
    if (this._trailLink?.link === v.link && this._trailLink.trailUuid === v.trailUuid && this._trailLink.trailOwner === v.trailOwner && this._trailLink.createdAt === v.createdAt) return;
    this._trailLink = v;
    this._changed = true;
  }

  private _draftTrailUuid?: string;
  get draftTrailUuid() { return this._draftTrailUuid; }
  set draftTrailUuid(v: string | undefined) { if (v !== this._draftTrailUuid) { this._draftTrailUuid = v; this._changed = true; } }

  private _submittedTrailUuid?: string;
  get submittedTrailUuid() { return this._submittedTrailUuid; }
  set submittedTrailUuid(v: string | undefined) { if (v !== this._submittedTrailUuid) { this._submittedTrailUuid = v; this._changed = true; } }

  private _rejectedTrailUuid?: string;
  get rejectedTrailUuid() { return this._rejectedTrailUuid; }
  set rejectedTrailUuid(v: string | undefined) { if (v !== this._rejectedTrailUuid) { this._rejectedTrailUuid = v; this._changed = true; } }

  private _oscmSymbol?: string;
  private _ocsmSymbolHtml?: SafeHtml;
  set oscm(v: string | undefined) {
    if (this._oscmSymbol === v) return;
    this._oscmSymbol = v;
    let html: SafeHtml | undefined;
    if (v) {
      const svg = this.injector.get(OsmcSymbolService).generateSvg(v);
      html = svg ? this.injector.get(DomSanitizer).bypassSecurityTrustHtml(svg) : undefined; // NOSONAR
    }
    if (this._ocsmSymbolHtml !== html) {
      this._ocsmSymbolHtml = html;
      this._changed = true;
    }
  }
  get oscmSymbolHtml() { return this._ocsmSymbolHtml; }

  private readonly _rating: {rate: number | undefined; nbRates: number | undefined} = {rate: undefined, nbRates: undefined};
  set rating(v: {rate: number | undefined; nbRates: number | undefined} | undefined) {
    if (this._rating.rate === v?.rate) return;
    this._rating.rate = v?.rate;
    this._rating.nbRates = v?.nbRates;
    this._changed = true;
  }
  get rate() { return this._rating.rate; }
  get nbRates() { return this._rating.nbRates; }

  private readonly _author: {publicId?: string, name?: string, me?: boolean} = {};
  set author(v: {publicId?: string, name?: string, me?: boolean} | undefined) {
    if (this._author.publicId === v?.publicId && this._author.name === v?.name && this._author.me === v?.me) return;
    this._author.publicId = v?.publicId;
    this._author.name = v?.name;
    this._author.me = v?.me;
    this._changed = true;
  }
  get authorPublicId() { return this._author.publicId; }
  get authorName() { return this._author.name; }
  get authorIsMe() { return this._author.me; }

  commit(): void {
    if (this._changed) this.changesDetection.detectChanges();
    this._changed = false;
    if (this._searchableTextChanged) this.searchableTextUpdated.emit(true);
    this._searchableTextChanged = false;
  }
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
  @Output() searchableTextUpdated = new EventEmitter<boolean>();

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
    if(this.renameOnTrailNamePress && this.trail && (this.trail.owner === this.auth.email || this.trail.owner.startsWith(SHARED_OWNER_PREFIX)))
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
    private readonly auth: AuthService,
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
      if (visible) this.update(this.dataState, this.componentState);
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
    this.data ??= new Data(this.injector, this.changesDetection, this.i18n, this.preferencesService, this.dateWithoutTime, this.searchableTextUpdated);
    this.listenI18n(this.data);
    this.updateTrack(previousState, newState);
    this.updateAuth(this.data);
    this.updateTrail(this.data, previousState?.trail, previousState?.trailInfo, newState?.trail, newState?.trailInfo);
    this.updateMySelection(this.data, previousState?.trail, newState?.trail);
    this.undatePublicationInfo(this.data, previousState?.trail, newState?.trail);
    this.updatePhotos(this.data, previousState?.trail, newState?.trail, newState?.trailPhotos);
    this.updateTags(this.data, previousState?.trail, newState?.trail, newState?.trailTagsNames);
    this.dataState = newState;
    this.data.commit();
  }

  private unsubscribe(): void {
    this._i18nSubscription?.unsubscribe();
    this._i18nSubscription = undefined;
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

  private _i18nSubscription?: Subscription;
  private listenI18n(data: Data): void {
    if (this._i18nSubscription) return;
    let previousState = 0;
    this._i18nSubscription = this.i18n.stateChanged$.subscribe(state => {
      if (state === previousState) return;
      previousState = state;
      data.i18nChanged();
      data.commit();
    });
  }

  private _authSubscription?: Subscription;
  private updateAuth(data: Data): void {
    if (this._authSubscription) return;
    this._authSubscription = this.auth.userChanged$.subscribe(auth => {
      data.mySelectionEnabled = !!auth;
      data.commit();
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
      data.startDate = {timestamp: undefined, tzOffset: undefined};
      data.loopType = undefined;
      data.activity = undefined;
      data.openUrl = undefined;
      data.oscm = undefined;
      data.track = undefined;
      data.commit();
      return;
    }
    if (!this._trailInfo$ || newTrailInfo !== previousTrailInfo || newTrail.uuid !== previousTrail?.uuid || newTrail.owner !== previousTrail?.owner)
      this._trailInfo$ = newTrailInfo !== undefined ? of(newTrailInfo) :
        (newTrail.owner.includes('@') ? of(null) : this.injector.get(FetchSourceService).getTrailInfo$(newTrail.owner, newTrail.uuid));
    this._trailSubscription = combineLatest([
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
    .subscribe(([name, location, date, dateTzOffset, loopType, activity, trailInfo, trackInfo]) => {
      if (trailInfo?.lang && trailInfo.lang !== this.preferencesService.preferences.lang && trailInfo.nameTranslations?.[this.preferencesService.preferences.lang])
        name = trailInfo.nameTranslations[this.preferencesService.preferences.lang];
      data.trailName = name;
      data.location = location;
      data.loopType = loopType;
      data.activity = activity;
      const startDate = date ?? trackInfo?.startDate;
      data.startDate = {timestamp: startDate, tzOffset: dateTzOffset};
      data.track = trackInfo ? trackInfo.fullTrack ?? trackInfo.trackSnapshot : undefined;
      if (!this._trackMetadataInitialized && (data.fullTrack || data.trackSnapshot)) {
        this.changesDetection.detectChanges(() => {
          this.initTrackMetadata();
        });
      }
      data.oscm = trailInfo?.oscmSymbol;
      let openUrl = undefined;
      if (!this.platform.is('capacitor')) {
        if (this.linkWithSlug && trailInfo?.externalUrl)
          openUrl = trailInfo.externalUrl;
        else
          openUrl = '/trail/' + newTrail.owner + '/' + newTrail.uuid;
        if (newTrail.fromModeration) openUrl += '/moderation';
      }
      data.openUrl = openUrl;
      data.rating = trailInfo?.rating !== undefined ? {rate: trailInfo.rating, nbRates: trailInfo.nbRates} : undefined;
      if (data.rate !== undefined && TrailOverviewComponent.firstRateLoading) {
        // inside a @defer block => need change detection once loaded
        void import('../trail/rate-and-comments/rate/rate.component')
        .then(() => {
          TrailOverviewComponent.firstRateLoading = false;
          this.changesDetection.detectChanges();
        });
      }
      data.author = this.showAuthor && trailInfo ? {publicId: trailInfo.authorPublicId, name: trailInfo.author, me: trailInfo.itsMine} : undefined;
      data.commit();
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
      data.commit();
      return;
    }
    this._mySelectionSubscription = this.mySelectionService.getMySelection()
    .subscribe(sel => {
      data.inMySelection = sel.some(t => t.uuid === newTrail.uuid && t.owner === newTrail.owner);
      data.commit();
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
      data.commit();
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
      data.commit();
      return;
    }
    this._publicationInfoSubscription = this.injector.get(TrailPublicationInfoService).getTrailPublicationInfo(newTrail.owner, newTrail.uuid).subscribe(publicationInfo => {
      data.publicTrailUuid = publicationInfo.published?.publicUuid;
      data.trailLink = publicationInfo.link;
      data.draftTrailUuid = publicationInfo.draft?.uuid;
      data.submittedTrailUuid = publicationInfo.submitted?.uuid;
      data.rejectedTrailUuid = publicationInfo.rejected?.uuid;
      data.commit();
    });
  }

  private _photosSubscription?: Subscription;
  private updatePhotos(
    data: Data,
    previousTrail: Trail | undefined,
    newTrail: Trail | undefined,
    newPhotos: Photo[] | PhotoInfo[] | undefined,
  ): void {
    if (!this.photoEnabled && !this.enableTabs) {
      this._photosSubscription?.unsubscribe();
      this._photosSubscription = undefined;
      data.photos = [];
      data.commit();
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
      data.commit();
      return;
    }
    if (!newTrail) {
      this._photosSubscription?.unsubscribe();
      this._photosSubscription = undefined;
      data.photos = [];
      data.commit();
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
      data.photos = photos;
      data.commit();
    });
  }

  private _tagsSubscription?: Subscription;
  private updateTags(
    data: Data,
    previousTrail: Trail | undefined,
    newTrail: Trail | undefined,
    newTags: string[] | undefined,
  ): void {
    if (newTags !== undefined) {
      this._tagsSubscription?.unsubscribe();
      this._tagsSubscription = undefined;
      data.tags = newTags;
      data.commit();
      return;
    }
    if (this._tagsSubscription && previousTrail?.uuid === newTrail?.uuid && previousTrail?.owner === newTrail?.owner) return;
    this._tagsSubscription?.unsubscribe();
    this._tagsSubscription = undefined;
    if (!newTrail) {
      data.tags = [];
      data.commit();
      return;
    }
    this._tagsSubscription = (newTrail.owner.startsWith(SHARED_OWNER_PREFIX) ? of(true) : this.auth.userChanged$.pipe(map(auth => auth?.email === newTrail.owner)))
    .pipe(
      switchMap(ok => ok ? this.tagService.getTrailTagsFullNames$(newTrail.owner, newTrail.uuid) : of([]))
    )
    .subscribe(tags => {
      data.tags = tags;
      data.commit();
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
