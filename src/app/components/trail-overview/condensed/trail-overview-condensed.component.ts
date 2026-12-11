import { ChangeDetectorRef, Component, EventEmitter, Injector, Input, NgZone, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { PopoverController } from '@ionic/angular/popover-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { MenuContentComponent } from '../../menus/menu-content/menu-content.component';
import { TrailMenuService } from '@trailence/services/database/trail-menu.service';
import { Router } from '@angular/router';
import { AuthService } from '@trailence/services/auth/auth.service';
import { Subscriptions } from '@trailence/utils/rxjs/subscription-utils';
import { firstValueFrom, of, switchMap } from 'rxjs';
import { TagService } from '@trailence/services/database/tag.service';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { ChangesDetection } from '@trailence/utils/angular-helpers';
import { getLoopTypeIcon } from '@trailence/model/dto/trail-loop-type';

@Component({
  selector: 'app-trail-overview-condensed',
  templateUrl: './trail-overview-condensed.component.html',
  styleUrl: './trail-overview-condensed.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonButton, IonCheckbox,
  ]
})
export class TrailOverviewCondensedComponent implements OnChanges, OnInit, OnDestroy {

  @Input() trail!: Trail;
  @Input() track!: TrackMetadataSnapshot | null;

  @Input() fromCollection = true;
  @Input() isAllCollections = false;

  @Input() selectable = false;
  @Input() selected = false;
  @Output() selectedChange = new EventEmitter<boolean>();

  @Input() subTitle?: string;
  @Input() checkboxMode = 'md';
  @Input() hideMenu = false;

  @Output() openTrailEvent = new EventEmitter<Trail>();

  duration = '';
  estimatedDuration = '';

  distance = '';
  distanceUnit = '';

  positiveElevation = '';
  negativeElevation = '';

  loopType = '';
  loopTypeIcon = '';

  tags: string[] = [];

  openUrl?: string;

  private readonly subscriptions = new Subscriptions();
  private readonly changesDetection: ChangesDetection;

  constructor(
    private readonly i18n: I18nService,
    private readonly auth: AuthService,
    private readonly browser: BrowserService,
    private readonly router: Router,
    private readonly popoverController: PopoverController,
    private readonly trailMenuService: TrailMenuService,
    private readonly tagService: TagService,
    changesDetector: ChangeDetectorRef,
    ngZone: NgZone,
    private readonly prefService: PreferencesService,
    private readonly injector: Injector,
  ) {
    this.changesDetection = new ChangesDetection(ngZone, changesDetector);
  }

  ngOnInit(): void {
    this.subscriptions.add(
      this.auth.userChanged$.pipe(
        switchMap(a => a?.email === this.trail.owner ? this.tagService.getTrailTagsFullNames$(this.trail.owner, this.trail.uuid) : of([]))
      ).subscribe(tagsNames => {
        this.tags = tagsNames;
        this.changesDetection.detectChanges();
      })
    );
    this.subscriptions.add(
      this.trail.name$.subscribe(() => this.changesDetection.detectChanges())
    );
    this.openUrl = '/trail/' + this.trail.owner + '/' + this.trail.uuid;
    if (this.trail.fromModeration) this.openUrl += '/moderation';
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['track']) this.updateTrack();
  }

  private updateTrack() {
    if (this.track) {
      this.duration = this.i18n.durationToString(this.track.duration, true);
      this.estimatedDuration = '≈ ' + this.i18n.durationToString(this.track.estimatedDuration, true);
      this.distance = this.i18n.distanceInLongUserUnit(this.track.distance).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 1, minimumFractionDigits: 1});
      this.distanceUnit = this.i18n.longUserDistanceUnit();
      this.positiveElevation = this.track.positiveElevation ? '+ ' + Math.round(this.i18n.elevationInUserUnit(this.track.positiveElevation)) : '';
      this.negativeElevation = this.track.negativeElevation ? '- ' + Math.round(this.i18n.elevationInUserUnit(this.track.negativeElevation)) : '';
      this.loopType = this.trail.loopType ? this.i18n.texts.loopType[this.trail.loopType] : '';
      if (this.loopType) this.loopTypeIcon = getLoopTypeIcon(this.trail.loopType);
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
        this.injector.get(TrailCollectionService).getCollection$(this.trail.collectionUuid, this.auth.email ?? '').pipe(filterDefined())
      ) : undefined;
    const menu = this.trailMenuService.getTrailsMenu([this.trail], false, collection, false, this.isAllCollections);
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

    const popover = await this.popoverController.create({
      component: MenuContentComponent,
      componentProps: {
        menu,
        enableToolbarsForSections: 2,
      },
      cssClass: 'always-tight-menu',
      event: event,
      side: 'right',
      dismissOnSelect: true,
      arrow: true,
    });
    popover.style.setProperty('--offset-y', offsetY + 'px');
    popover.style.setProperty('--max-height', maxHeight + 'px');
    await popover.present();
  }

  openTrail(): void {
    this.openTrailEvent.emit(this.trail);
    if (this.trail.fromModeration)
      this.router.navigate(['trail', this.trail.owner, this.trail.uuid, 'moderation'], {queryParams: { from: this.router.url }});
    else
      this.router.navigate(['trail', this.trail.owner, this.trail.uuid], {queryParams: { from: this.router.url }});
  }
}
