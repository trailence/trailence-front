import { ChangeDetectorRef, Component, Injector, Input, OnChanges, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { LiveGroupService } from '@trailence/services/live-group/live-group.service';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { RelativeDateComponent } from '../relative-date/relative-date.component';
import { MapComponent, MY_GEOLOCATION_SOURCE_ID } from '../map/map.component';
import { BehaviorSubject, combineLatest, firstValueFrom, map, Observable, of, Subscription, switchMap } from 'rxjs';
import { MenuItem } from '../menus/menu-item';
import { ToolbarComponent } from '../menus/toolbar/toolbar.component';
import { NetworkService } from '@trailence/services/network/network.service';
import { Router } from '@angular/router';
import { AuthService } from '@trailence/services/auth/auth.service';
import { defaultAuthRoute, defaultPublicRoute } from '@trailence/routes/package.routes';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { GeolocationService } from '@trailence/services/geolocation/geolocation.service';
import { debounceTimeExtended } from '@trailence/utils/rxjs/debounce-time-extended';
import { LiveGroupDto, LiveGroupMemberDto } from '@trailence/model/dto/live-group';
import { MapRenderer } from '../map/impl/map-renderer';
import { BUDDY_FILL_COLOR, BUDDY_STROKE_COLOR, GeoLocationCursor, GeoLocationState, MY_POSITION_ACTIVE_FILL_COLOR, MY_POSITION_ACTIVE_STROKE_COLOR } from '../map/elements/geo-location-cursor';
import { Indicator, MapIndicators } from '../map/elements/indicators';
import { AnyMapElement } from '../map/map-element';
import { Arrays } from '@trailence/utils/arrays';
import { bboxPadRatio, earthBBoxFromPoints, EarthPoint, samePosition } from '@trailence/utils/latlng';
import { XmlUtils } from '@trailence/utils/xml-utils';

@Component({
  selector: 'app-live-group',
  templateUrl: './live-group.component.html',
  styleUrl: './live-group.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonButton,
    RelativeDateComponent,
    ToolbarComponent,
    I18nPipe,
  ],
})
export class LiveGroupComponent implements OnInit, OnChanges, OnDestroy {

  @Input() group?: LiveGroupDto;
  @Input() orientation: 'horizontal' | 'vertical' = 'vertical';
  @Input() mapComponent$!: Observable<MapComponent | undefined>;
  @Input() autoFitMap = false;
  @Input() showTitle = true;

  members: LiveGroupMemberDto[] = [];
  highlighted?: LiveGroupMemberDto;
  networkAvailable = false;

  toolbar: MenuItem[] = [
    new MenuItem().setIcon('edit').setI18nLabel('buttons.edit')
      .setDisabled(() => !this.network.server)
      .setVisible(() => this.group?.members.some(m => m.you && m.owner))
      .setAction(() => import('./live-group-popup.component').then(m => m.openEditLiveGroupPopup(this.injector, this.group!, undefined, undefined))),
    new MenuItem().setIcon('edit').setI18nLabel('pages.live_group.rename_me')
      .setDisabled(() => !this.network.server)
      .setVisible(() => this.group && !this.group.members.some(m => m.you && m.owner))
      .setAction(() => this.renameMe()),
    new MenuItem().setIcon('link').setI18nLabel('pages.live_group.link_button')
      .setVisible(() => !!this.group)
      .setAction(() => import('./live-group-link-popup.component').then(m => m.openLiveGroupLinkPopup(this.injector, this.group!))),

    new MenuItem().setIcon('stop-circle').setI18nLabel('pages.live_group.stop').setTextColor('danger')
      .setDisabled(() => !this.network.server)
      .setVisible(() => this.group?.members.some(m => m.you && m.owner))
      .setAction(() => this.leave()),
    new MenuItem().setIcon('logout').setI18nLabel('pages.live_group.leave').setTextColor('danger')
      .setDisabled(() => !this.network.server)
      .setVisible(() => this.group?.members.some(m => m.you && !m.owner))
      .setAction(() => this.leave()),
  ];

  private networkSubscription?: Subscription;
  private mapSubscription?: Subscription;
  private locationSubscription?: Subscription;
  private mapComponent?: MapComponent;
  private mapRenderer?: MapRenderer;

  constructor(
    public readonly i18n: I18nService,
    private readonly prefService: PreferencesService,
    private readonly injector: Injector,
    private readonly liveGroupService: LiveGroupService,
    private readonly changeDetector: ChangeDetectorRef,
    public readonly network: NetworkService,
    private readonly geolocation: GeolocationService,
  ) {}

  ngOnInit(): void {
    this.networkSubscription = this.network.server$.subscribe(n => {
      this.networkAvailable = !!n;
      this.toolbar = [...this.toolbar];
      this.changeDetector.detectChanges();
    });
    this.locationSubscription = this.geolocation.lastKnownPosition$
    .pipe(debounceTimeExtended(0, 1000, -1, () => false, 2000))
    .subscribe(() => this.updateYou());
  }

  ngOnChanges(): void {
    this.updateMembers();
    this.mapSubscription?.unsubscribe();
    this.mapSubscription = this.mapComponent$.pipe(
      switchMap(m => m ? m.renderer$.pipe(map(r => ({m, r}))) : of(undefined)),
    ).subscribe(result => {
      this.mapComponent = result?.m;
      this.mapRenderer = result?.r;
      this.updateMap();
    });
    this.toolbar = [...this.toolbar];
  }

  ngOnDestroy(): void {
    this.networkSubscription?.unsubscribe();
    this.mapSubscription?.unsubscribe();
    this.locationSubscription?.unsubscribe();
    this.mapComponent = undefined;
    this.mapRenderer = undefined;
    this.updateMap();
  }

  private updateMembers(): void {
    this.members = this.group ? this.group.members.sort((m1, m2) => m1.name.localeCompare(m2.name, this.prefService.preferences.lang)) : [];
    const h = this.highlighted?.uuid;
    this.highlighted = this.members.find(m => m.uuid === h);
    this.updateYou();
  }

  toggleHighlightMember(member: LiveGroupMemberDto): void {
    if (this.highlighted === member)
      this.highlighted = undefined;
    else {
      this.highlighted = member;
      if (this.mapRenderer && member.lastPosition)
        this.mapRenderer.ensurePointVisible(member.lastPosition, true);
    }
    this.updateMap();
    this.changeDetector.detectChanges();
  }

  updateNow(): void {
    this.liveGroupService.updateNow();
  }

  private readonly markers$ = new BehaviorSubject<GeoLocationCursor[]>([]);
  private readonly highlightedTooltip$ = new BehaviorSubject<MapIndicators | undefined>(undefined);
  private readonly mapElements$ = combineLatest([this.markers$, this.highlightedTooltip$]).pipe(
    map(([markers, tooltip]) => [...markers, ...(tooltip ? [tooltip] : [])]),
  );
  private mapSource?: {map: MapComponent, previousSource: Observable<AnyMapElement[]> | undefined};

  private updateMap(): void {
    let newMarkers: GeoLocationCursor[] = [];
    let tooltip: MapIndicators | undefined = undefined;
    if (this.mapComponent && this.group) {
      for (const member of this.group.members) {
        const pos = member.you && this.geolocation.lastKnownPosition ? {lat: this.geolocation.lastKnownPosition.position.l!, lng: this.geolocation.lastKnownPosition.position.n!} : member.lastPosition;
        if (!pos) continue;
        let marker = this.markers$.value.find(m => m.id === member.uuid);
        if (!marker) {
          const state$ = new BehaviorSubject<GeoLocationState>({
            position: pos,
            strokeColor: member.you ? MY_POSITION_ACTIVE_STROKE_COLOR : BUDDY_STROKE_COLOR,
            fillColor: member.you ? MY_POSITION_ACTIVE_FILL_COLOR : BUDDY_FILL_COLOR,
          });
          marker = new GeoLocationCursor(member.uuid, state$);
          marker.events.click.addListener(() => this.toggleHighlightMember(member));
        } else {
          const state$ = marker.state$ as BehaviorSubject<GeoLocationState>;
          if (!samePosition(state$.value.position, pos)) state$.next({...state$.value, position: pos});
        }
        newMarkers.push(marker);
        if (this.highlighted?.uuid === member.uuid) {
          tooltip = this.highlightedTooltip$.value;
          if (tooltip) {
            const indicator$ = tooltip.indicators$ as BehaviorSubject<Indicator[]>;
            const indicator = indicator$.value[0];
            const div = indicator.html as HTMLDivElement;
            const span = XmlUtils.getChild(div, 'span') as HTMLSpanElement;
            if (indicator.id !== member.uuid || span.innerText !== member.name) { // TODO if avatar changed
              indicator$.next([this.createIndicator(member, pos)]);
            }
          } else {
            const indicator$ = new BehaviorSubject<Indicator[]>([this.createIndicator(member, pos)]);
            tooltip = new MapIndicators(this.group.slug + '$highlighted', indicator$, 'bottom', 0.75);
          }
        }
      }

      if (newMarkers.length > 0 && this.autoFitMap) {
        const bounds = earthBBoxFromPoints(newMarkers.map(m => (m.state$ as BehaviorSubject<GeoLocationState>).value.position));
        if (bounds) this.mapRenderer?.fitBounds(bboxPadRatio(bounds, 0.05), true);
      }
    }
    if (!Arrays.sameContent(newMarkers, this.markers$.value)) this.markers$.next(newMarkers);
    if (tooltip !== this.highlightedTooltip$.value) this.highlightedTooltip$.next(tooltip);

    // replace map geo location source
    if (this.mapComponent && this.group) {
      if (this.mapSource?.map !== this.mapComponent) {
        if (this.mapSource?.previousSource) {
          this.mapSource.map.setSource(MY_GEOLOCATION_SOURCE_ID, this.mapSource.previousSource);
        }
        this.mapSource = {map: this.mapComponent, previousSource: this.mapComponent.setSource(MY_GEOLOCATION_SOURCE_ID, this.mapElements$)};
      }
    } else if (this.mapSource) {
      if (this.mapSource.previousSource)
        this.mapSource.map.setSource(MY_GEOLOCATION_SOURCE_ID, this.mapSource.previousSource);
      this.mapSource = undefined;
    }
  }

  private createIndicator(member: LiveGroupMemberDto, pos: EarthPoint): Indicator {
    const div = document.createElement('DIV');
    // TODO avatar
    const span = document.createElement('SPAN');
    span.innerText = member.name;
    div.appendChild(span);
    return {
      id: member.uuid,
      position: pos,
      html: div,
    };
  }

  private updateYou(): void {
    const you = this.members.find(m => m.you);
    const lastPos = this.geolocation.lastKnownPosition;
    if (!you || !lastPos) return;
    you.lastPosition = {lat: this.geolocation.lastKnownPosition.position.l!, lng: this.geolocation.lastKnownPosition.position.n!};
    you.lastPositionAt = this.geolocation.lastKnownPosition.timestamp;
    const youMarker = this.markers$.value.find(m => m.id === you.uuid);
    if (youMarker) {
      const state$ = youMarker.state$ as BehaviorSubject<GeoLocationState>;
      if (!samePosition(state$.value.position, you.lastPosition)) state$.next({...state$.value, position: you.lastPosition});
    }
  }

  private async leave() {
    const group = this.group;
    if (!group) return;
    const type = group.members.some(m => m.owner && m.you) ? 'stop' : 'leave';
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: this.i18n.texts.pages.live_group.confirm[type].title,
      message: '',
      buttons: [
        {
          text: this.i18n.texts.buttons.confirm,
          role: 'danger',
          handler: () => {
            void alertController.dismiss();
            if (this.injector.get(Router).url.startsWith('/live-group/'))
              void this.injector.get(Router).navigateByUrl(this.injector.get(AuthService).auth ? defaultAuthRoute : defaultPublicRoute);
            if (type === 'stop') this.liveGroupService.removeGroup(group.slug).subscribe();
            else this.liveGroupService.leaveGroup(group.slug).subscribe();
          }
        }, {
          text: this.i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    });
    alert.querySelector('div.alert-message')!.innerHTML = this.i18n.texts.pages.live_group.confirm[type].message;
    await alert.present();
  }

  async renameMe() {
    const group = this.group;
    if (!group) return;
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: this.i18n.texts.pages.live_group.rename_me,
      inputs: [
        {
          type: 'text',
          placeholder: this.i18n.texts.pages.live_group.my_name,
          value: group.members.find(m => m.you)?.name || '',
          attributes: {
            maxlength: 25,
            counter: true,
          }
        }
      ],
      buttons: [
        {
          text: this.i18n.texts.buttons.ok,
          role: 'ok',
          handler: data => {
            const name = data[0].trim();
            if (name.length === 0 || name.length > 25) return false;
            return firstValueFrom(this.liveGroupService.joinGroup(group.slug, name)).then(() => true);
          }
        }, {
          text: this.i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    });
    await alert.present();
  }

}
