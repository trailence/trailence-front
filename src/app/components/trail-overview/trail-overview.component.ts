import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Injector, Input, Output, SimpleChanges } from '@angular/core';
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
import { BehaviorSubject, combineLatest, concat, firstValueFrom, map, Observable, of, switchMap } from 'rxjs';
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
import { TrailInfo } from '@trailence/services/fetch-source/fetch-source.interfaces';
import { OsmcSymbolService } from '@trailence/services/geolocation/osmc-symbol.service';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { RateComponent } from '../trail/rate-and-comments/rate/rate.component';
import { MySelectionService } from '@trailence/services/database/my-selection.service';
import { LongPressDirective } from '@trailence/utils/long-press.directive';
import { TrailTag } from '@trailence/model/trail-tag';
import { TrailSmallMapComponent } from '../trail-small-map/trail-small-map.component';
import { TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { NgClass, NgStyle } from '@angular/common';
import { TrailLink } from '@trailence/model/dto/trail-link';
import { TrailSmallElevationProfileComponent } from '../trail-small-elevation-profile/trail-small-elevation-profile.component';
import { TrailGraphComponent } from '../trail-graph/trail-graph.component';
import { ObserverHelper } from '@trailence/utils/observer-helper';
import { TrailPublicationInfoService } from '@trailence/services/database/trail-publication-info.service';
import { SHARED_OWNER_PREFIX } from '@trailence/model/dto/trail-collection';
import { getLoopTypeIcon } from '@trailence/model/dto/trail-loop-type';
import { getActivityIcon } from '@trailence/model/dto/trail-activity';

class Meta {
  name?: string;
  dateValue?: number;
  dateString?: string;
  location?: string;
  loopTypeValue?: string;
  loopTypeString?: string;
  loopTypeIconValue?: string;
  loopTypeIconString?: string;
  activityValue?: string;
  activityString?: string;
  activityIconValue?: string;
  activityIconString?: string;
  isInMySelection?: boolean;
}

interface State {
  trail: Trail | undefined;
  trackSnapshot: TrackMetadataSnapshot | undefined | null;
  mode: 'live' | 'snapshot';
  trailInfo: TrailInfo | undefined | null;
  trailTags: TrailTag[] | undefined;
  photoEnabled: boolean;
  smallMapEnabled: boolean;
  elevationProfile: boolean;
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
  @Input() trailTags?: TrailTag[];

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

  @Input() navigationIndex?: number;
  @Input() navigationCount?: number;
  @Output() navigationIndexChange = new EventEmitter<number>();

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

  id = IdGenerator.generateId();
  meta: Meta = new Meta();
  track$ = new BehaviorSubject<Track | TrackMetadataSnapshot | undefined>(undefined);
  fullTrack?: Track;
  tagsNames: string[] = [];
  photos: Photo[] = [];
  openUrl?: string;
  load$ = new BehaviorSubject<boolean>(false);
  private readonly observer = new ObserverHelper();

  external$ = new BehaviorSubject<TrailInfo | undefined>(undefined);
  external?: TrailInfo;

  publicTrailUuid?: string;
  draftTrailUuid?: string;
  submittedTrailUuid?: string;
  rejectedTrailUuid?: string;
  trailLink?: TrailLink;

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

  protected override getComponentState(): State {
    return {
      trail: this.trail,
      trackSnapshot: this.trackSnapshot,
      mode: this.refreshMode,
      trailInfo: this.trailInfo,
      trailTags: this.trailTags,
      photoEnabled: this.photoEnabled,
      smallMapEnabled: this.smallMapEnabled,
      elevationProfile: this.elevationProfile,
    };
  }

  protected override onChangesBeforeCheckComponentState(changes: SimpleChanges): void {
    if (changes['selected'] || changes['enableShowOnMap'] || changes['hideMenu'] || changes['photoCanBeOnLeft'] || changes['maxWidth']) this.changesDetection.detectChanges();
  }

  protected override onComponentStateChanged(previousState: State | undefined, newState: State | undefined): void { // NOSONAR
    this.reset(previousState, newState);
    if (!this.trail) {
      this.removeTrackMetadata();
      return;
    }
    if (!this.platform.is('capacitor')) {
      if (this.linkWithSlug && this.trailInfo?.externalUrl)
        this.openUrl = this.trailInfo.externalUrl;
      else
        this.openUrl = '/trail/' + this.trail.owner + '/' + this.trail.uuid;
      if (this.trail.fromModeration) this.openUrl += '/moderation';
    }
    let previousI18nState = 0;
    const owner = this.trail.owner;
    this.byStateAndVisible.subscribe(
      this.load$.pipe(
        filterDefined(),
        switchMap(() =>
          combineLatest([
            this.i18n.stateChanged$,
            this.trail!.name$,
            this.trail!.location$,
            this.trail!.date$,
            this.trail!.dateTzOffset$,
            this.trail!.loopType$,
            this.trail!.activity$,
            this.trackData$(this.trail!, owner),
            this.auth.userChanged$.pipe(
              switchMap(auth => auth ?
                concat(of(false), this.mySelectionService.getMySelection().pipe(
                  map(sel => sel.some(s => s.owner === this.trail!.owner && s.uuid === this.trail!.uuid)),
                ))
                : of(false)
              )
            ),
            this.external$,
          ])
        ),
        debounceTimeExtended(0, 10)
      ),
      ([i18nState, trailName, trailLocation, trailDate, trailTzOffset, loopType, activity, [track, trackStartDate], isInMySelection, info]) => { // NOSONAR
        const force = i18nState !== previousI18nState;
        let changed = force;
        previousI18nState = i18nState;
        if (track != this.track$.value) {
          if (this.smallMapEnabled || this.elevationProfile || this.enableTabs) this.fullTrack = track as Track;
          this.track$.next(track);
          changed = true;
        }
        if (info !== this.external) {
          this.external = info;
          changed = true;
          if (this.external && TrailOverviewComponent.firstRateLoading) {
            // inside a @defer block
            void import('../trail/rate-and-comments/rate/rate.component')
            .then(() => {
              TrailOverviewComponent.firstRateLoading = false;
              this.changesDetection.detectChanges();
            });
          }
        }
        let name = trailName;
        if (info?.lang && info.lang !== this.preferencesService.preferences.lang && info.nameTranslations?.[this.preferencesService.preferences.lang])
          name = info.nameTranslations[this.preferencesService.preferences.lang];
        if (this.updateMeta(this.meta, 'name', name, undefined, force)) changed = true;
        if (this.updateMeta(this.meta, 'location', trailLocation, undefined, force)) changed = true;
        if (this.updateMeta(this.meta, 'date', trailDate ?? trackStartDate, timestamp => this.dateWithoutTime ? this.i18n.timestampToDateString(timestamp) : this.i18n.timestampToDateTimeString(timestamp, false, trailTzOffset), force)) changed = true;
        if (this.updateMeta(this.meta, 'loopType', loopType, type => type ? this.i18n.texts.loopType[type] : '', force)) changed = true;
        if (this.updateMeta(this.meta, 'loopTypeIcon', loopType, type => getLoopTypeIcon(type), force)) changed = true;
        if (this.updateMeta(this.meta, 'activity', activity, activity => activity ? this.i18n.texts.activity[activity] : '', force)) changed = true;
        if (this.updateMeta(this.meta, 'activityIcon', activity, activity => getActivityIcon(activity), force)) changed = true;
        if (this.meta.isInMySelection !== isInMySelection) {
          this.meta.isInMySelection = isInMySelection;
          changed = true;
        }
        if (changed) this.changesDetection.detectChanges(() => this.updated.emit(true));
        if (!this._trackMetadataInitialized && track) {
          this.changesDetection.detectChanges(() => {
            this.initTrackMetadata();
          });
        }
      },
      true
    );
    if (owner === this.auth.email || owner.startsWith(SHARED_OWNER_PREFIX))
      this.listenToTags();
    if (this.photoEnabled || this.enableTabs)
      this.listenToPhotos();
    if (!this.trail.owner.includes('@'))
      this.listenToExternal();
    if (this.showPublished)
      this.listenToPublicTrail();

    if (this.delayLoading && !this.load$.value) {
      this.observer.observe(this.injector.get(ElementRef).nativeElement, () => this.load$.next(true));
    } else {
      this.observer.disconnect();
    }
    if (!this.load$.value) this.changesDetection.detectChanges();
  }

  private listenToTags(): void {
    this.byStateAndVisible.subscribe(
      this.load$.pipe(
        filterDefined(),
        switchMap(() => {
          if (this.trailTags !== undefined)
            return this.tagService.getTagsFullnames$(this.trail!.owner, this.trailTags.map(t => t.tagUuid));
          return this.tagService.getTrailTagsFullNames$(this.trail!.owner, this.trail!.uuid);
        }),
        debounceTimeExtended(0, 100)
      ),
      tagsNames => {
        if (!Arrays.sameContent(tagsNames, this.tagsNames)) {
          this.tagsNames = tagsNames.sort((t1, t2) => t1.localeCompare(t2, this.preferencesService.preferences.lang));
          this.changesDetection.detectChanges();
        }
      },
      true
    );
  }

  private listenToPhotos(): void {
    this.byStateAndVisible.subscribe(
      this.load$.pipe(
        filterDefined(),
        switchMap(() => this.photoService.getTrailPhotos$(this.trail!))
      ),
      photos => {
        photos.sort((p1, p2) => {
          if (p1.isCover) return -1;
          if (p2.isCover) return 1;
          return p1.index - p2.index;
        });
        this.photos = photos;
        this.changesDetection.detectChanges();
      }
    );
  }

  private listenToExternal(): void {
    if (this.trailInfo === undefined)
      this.byStateAndVisible.subscribe(
        this.load$.pipe(
          filterDefined(),
          switchMap(() => this.injector.get(FetchSourceService).getTrailInfo$(this.trail!.owner, this.trail!.uuid))
        ),
        info => {
          const v = info ?? undefined;
          if (this.external$.value === v) return;
          this.external$.next(v);
        }
      );
    else
      this.external$.next(this.trailInfo ?? undefined);
  }

  private listenToPublicTrail(): void {
    this.byStateAndVisible.subscribe(
      this.load$.pipe(
        filterDefined(),
        map(() => this.trail),
        filterDefined(),
        switchMap(trail => this.injector.get(TrailPublicationInfoService).getTrailPublicationInfo(trail)),
      ),
      publicationInfo => {
        let changed = false;
        if (publicationInfo.published?.publicUuid !== this.publicTrailUuid) {
          this.publicTrailUuid = publicationInfo.published?.publicUuid;
          changed = true;
        }
        if (publicationInfo.link !== this.trailLink) {
          this.trailLink = publicationInfo.link;
          changed = true;
        }
        if (publicationInfo.draft?.uuid !== this.draftTrailUuid) {
          this.draftTrailUuid = publicationInfo.draft?.uuid;
          changed = true;
        }
        if (publicationInfo.submitted?.uuid !== this.submittedTrailUuid) {
          this.submittedTrailUuid = publicationInfo.submitted?.uuid;
          changed = true;
        }
        if (publicationInfo.rejected?.uuid !== this.rejectedTrailUuid) {
          this.rejectedTrailUuid = publicationInfo.rejected?.uuid;
          changed = true;
        }
        if (changed) this.changesDetection.detectChanges();
      }
    );
  }

  private trackData$(trail: Trail, owner: string): Observable<[TrackMetadataSnapshot | Track | undefined, number | undefined]> {
    if (this.trackSnapshot && this.refreshMode !== 'live' && !this.smallMapEnabled && !this.elevationProfile && !this.enableTabs)
      return of([this.trackSnapshot, this.trackSnapshot.startDate]);
    return concat(of([undefined, undefined] as [undefined, undefined]), trail.currentTrackUuid$.pipe(
      switchMap(uuid => this.refreshMode === 'live' || this.smallMapEnabled || this.elevationProfile || this.enableTabs ? this.trackService.getFullTrack$(uuid, owner) : this.trackService.getMetadata$(uuid, owner)),
      switchMap(track => {
        if (!track) return of([undefined, undefined] as [undefined, undefined]);
        if (track instanceof Track) return combineLatest([of(track), track.metadata.startDate$]);
        return of([track, track.startDate] as [TrackMetadataSnapshot, number | undefined]);
      })
    ));
  }

  private updateMeta(meta: any, key: string, value: any, toString: ((value: any) => string) | undefined, forceChange: boolean): boolean {
    if (!toString) {
      if (!forceChange && meta[key] === value) return false;
      meta[key] = value;
      return true;
    }
    if (!forceChange && meta[key  + 'Value'] === value) return false;
    meta[key + 'Value'] = value;
    meta[key + 'String'] = toString(value);
    return true;
  }

  private reset(previousState: State | undefined | null, newState: State | undefined | null): void {
    if (previousState?.trail !== newState?.trail || previousState?.trackSnapshot !== newState?.trackSnapshot) {
      this.meta = new Meta();
      this.track$.next(undefined);
      this._trackMetadataInitialized = false;
    }
    if (previousState?.trailTags !== newState?.trailTags) {
      this.tagsNames = [];
    }
    if (previousState?.trail !== newState?.trail) {
      this.photos = [];
      this.publicTrailUuid = undefined;
      this.trailLink = undefined;
    }
    if (previousState?.trail !== newState?.trail || previousState?.trailInfo !== newState?.trailInfo) {
      this.external$.next(undefined);
    }
    if (!this.delayLoading && !this.load$.value)
      this.load$.next(true);
  }

  protected override destroyComponent(): void {
    this.observer.disconnect();
  }

  private _trackMetadataInitialized = false;
  private initTrackMetadata(): void {
    this._trackMetadataInitialized = true;
    const element = document.getElementById('track-metadata-' + this.id);
    if (!element) return;
    while (element.previousElementSibling) element.previousElementSibling.remove();
    TrackMetadataComponent.init(element.parentElement!, element, this.track$, of(undefined), this.config!, this.assets, this.i18n, this.whenVisible, this.domController, this.preferencesService.preferences);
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
    void this.photoService.openSliderPopup(this.photos, slider.index);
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
    if (!this.publicTrailUuid) return;
    void this.router.navigate(['trail', 'trailence', this.publicTrailUuid], {queryParams: { from: this.router.url }});
  }

  openTrailLink(): void {
    void import('../trail-link-popup/trail-link-popup.component')
    .then(m => {
      if (this.trailLink) m.openTrailLink(this.injector, this.trailLink.trailOwner, this.trailLink.trailUuid);
    });
  }

  private _symbol?: string;
  private _generatedSymbol?: SafeHtml;
  generateRouteSymbol(symbol: string): SafeHtml | undefined {
    if (this._symbol === symbol) return this._generatedSymbol!;
    const svg = this.injector.get(OsmcSymbolService).generateSvg(symbol);
    this._symbol = symbol;
    this._generatedSymbol = svg ? this.injector.get(DomSanitizer).bypassSecurityTrustHtml(svg) : undefined; // NOSONAR
    return this._generatedSymbol;
  }

  navigationPrevious(): void {
    if (this.navigationIndex === undefined || !this.navigationCount) return;
    if (--this.navigationIndex < 0) this.navigationIndex = this.navigationCount - 1;
    this.navigationIndexChange.emit(this.navigationIndex);
  }

  navigationNext(): void {
    if (this.navigationIndex === undefined || !this.navigationCount) return;
    if (++this.navigationIndex >= this.navigationCount) this.navigationIndex = 0;
    this.navigationIndexChange.emit(this.navigationIndex);
  }

  toggleMySelection(): void {
    if (!this.trail) return;
    const newValue = !this.meta.isInMySelection;
    this.meta.isInMySelection = newValue;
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
