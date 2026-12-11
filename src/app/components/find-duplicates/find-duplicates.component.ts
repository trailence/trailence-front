import { Component, Injector, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonPopover } from '@ionic/angular/ion-popover';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { ModalController } from '@ionic/angular/modal-controller';
import { first, map, Observable, of, switchMap, zip } from 'rxjs';
import { Track } from '@trailence/model/track';
import { Trail } from '@trailence/model/trail';
import { TrailCollection } from '@trailence/model/trail-collection';
import { AuthService } from '@trailence/services/auth/auth.service';
import { TrackService } from '@trailence/services/database/track.service';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { TrailService } from '@trailence/services/database/trail.service';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { estimateSimilarity } from '@trailence/services/track-edition/path-analysis/similarity';
import { collection$items } from '@trailence/utils/rxjs/collection$items';
import { Subscriptions } from '@trailence/utils/rxjs/subscription-utils';
import { TrailComponent } from '../trail/trail.component';
import { TrailCollectionType } from '@trailence/model/dto/trail-collection';
import { NgClass, NgStyle } from '@angular/common';
import { SelectCollectionComponent } from '../select/collection/selection-collection.component';
import { CollectionItem } from '../select/collection/select-collection';
import { MapOptions } from '../map/map.component';

export function openFindDuplicates(injector: Injector, fromCollection: string): void {
  void injector.get(ModalController).create({
    component: FindDuplicatesComponent,
    backdropDismiss: false,
    cssClass: 'large-modal',
    componentProps: {
      collectionUuid: fromCollection,
    }
  }).then(modal => modal.present());
}

@Component({
  templateUrl: './find-duplicates.component.html',
  styleUrl: './find-duplicates.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonFooter, IonToolbar, IonTitle, IonButtons, IonButton, IonLabel, IonIcon, IonContent,
    IonRadioGroup, IonRadio, IonInput, IonSpinner, IonPopover, IonList, IonItem,
    I18nPipe,
    TrailComponent,
    NgClass, NgStyle,
    SelectCollectionComponent,
  ]
})
export class FindDuplicatesComponent implements OnInit, OnDestroy {

  @Input() collectionUuid!: string;

  collection!: TrailCollection;
  what: 'inside' | 'two' | 'all' = 'inside';
  withCollection?: CollectionItem;
  threshold = 85;

  started = false;
  processing = false;
  launchNext?: () => void;
  trail1?: Trail;
  trail1$?: Observable<Trail>;
  trail2?: Trail;
  trail2$?: Observable<Trail>;
  percentDone = 0;
  deleted: Trail[] = [];
  end = false;

  mapOptions: MapOptions = {
    autoFollowMyPosition: false,
    disableToggleShowPosition: true,
    geoLocationDisabled: true,
  };

  private readonly subscriptions = new Subscriptions();

  constructor(
    private readonly injector: Injector,
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly collectionService: TrailCollectionService,
    private readonly auth: AuthService,
    private readonly trailService: TrailService,
    private readonly trackService: TrackService,
  ) {}

  ngOnInit(): void {
    this.collection = this.collectionService.getCollection(this.collectionUuid, this.auth.email!)!;
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  collectionName(col: TrailCollection): string {
    return col.name.length === 0 && col.type === TrailCollectionType.MY_TRAILS ? this.i18n.texts.my_trails : col.name;
  }

  reset(): void {
    this.processing = false;
    this.started = false;
    this.percentDone = 0;
    this.trail1 = undefined;
    this.trail2 = undefined;
    this.trail1$ = undefined;
    this.trail2$ = undefined;
    this.launchNext = undefined;
    this.deleted = [];
  }

  close(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

  setThreshold(value: string | null | undefined): void {
    if (!value) return;
    const n = Number.parseInt(value);
    if (!Number.isNaN(n) && n >= 1 && n <= 100) this.threshold = n;
  }

  filterWithCollection = (item: CollectionItem) => !item.collection || item.collection.uuid !== this.collection.uuid;

  setWithCollection(selection: CollectionItem[]): void {
    this.withCollection = selection.length > 0 ? selection[0] : undefined;
    if (this.withCollection) this.what = 'two';
  }

  canStart(): boolean {
    return this.threshold >= 1 && this.threshold <= 100 && (this.what !== 'two' || !!this.withCollection);
  }

  start(): void {
    this.started = true;
    this.processing = true;
    this.percentDone = 0;
    this.deleted = [];
    this.end = false;
    let toCompare$: Observable<{source: {trail: Trail, track: Track}, target: {trail: Trail, track: Track}}[]>;
    const trailToTrackMapper = (trails: Trail[]) =>
      trails.length === 0 ? of([]) :
      zip(trails.map(trail => this.trackService.getFullTrackReady$(trail.currentTrackUuid, trail.owner).pipe(map(track => ({trail,track})))));
    if (this.what === 'inside') {
      toCompare$ = this.trailService.getAll$().pipe(
        collection$items(),
        map(list => list.filter(t => t.collectionUuid === this.collectionUuid)),
        first(),
        switchMap(trailToTrackMapper),
        map(source => {
          const toCompare: {source: {trail: Trail, track: Track}, target: {trail: Trail, track: Track}}[] = [];
          for (let i = 0; i < source.length; ++i) {
            for (let j = i + 1; j < source.length; ++j) {
              toCompare.push({source: source[i], target: source[j]});
            }
          }
          return toCompare;
        })
      );
    } else if (this.what === 'two') {
      toCompare$ = this.trailService.getAll$().pipe(
        collection$items(),
        first(),
        map(list => ({
          source: list.filter(t => t.collectionUuid === this.collectionUuid),
          target: this.withCollection!.share ?
            list.filter(t => t.owner === this.withCollection!.share!.owner && this.withCollection!.share!.trails.includes(t.uuid)) :
            list.filter(t => t.collectionUuid === this.withCollection!.collection!.uuid)
        })),
        switchMap(sourcesAndTarget => zip(
          trailToTrackMapper(sourcesAndTarget.source),
          trailToTrackMapper(sourcesAndTarget.target)
        )),
        map(([source, target]) => {
          const toCompare: {source: {trail: Trail, track: Track}, target: {trail: Trail, track: Track}}[] = [];
          for (const src of source)
            for (const tgt of target)
              toCompare.push({source: src, target: tgt});
          return toCompare;
        })
      );
    } else {
      toCompare$ = this.trailService.getAll$().pipe(
        collection$items(),
        first(),
        switchMap(trailToTrackMapper),
        map(source => {
          const toCompare: {source: {trail: Trail, track: Track}, target: {trail: Trail, track: Track}}[] = [];
          for (let i = 0; i < source.length; ++i) {
            for (let j = i + 1; j < source.length; ++j) {
              toCompare.push({source: source[i], target: source[j]});
            }
          }
          return toCompare;
        })
      );
    }
    toCompare$.pipe(first()).subscribe(toCompare => this.next(toCompare, 0, Date.now(), 0));
  }

  private next(toCompare: {source: {trail: Trail, track: Track}, target: {trail: Trail, track: Track}}[], index: number, startTime: number, deep: number): void {
    if (index >= toCompare.length) {
      this.end = true;
      this.reset();
      return;
    }
    this.percentDone = Math.floor(index  * 100 / toCompare.length);
    const source = toCompare[index].source;
    const target = toCompare[index].target;
    if (this.deleted.some(t => (t.uuid === source.trail.uuid && t.owner === source.trail.owner) || (t.uuid === target.trail.uuid && t.owner === target.trail.owner))) {
      this.next(toCompare, index + 1, startTime, deep + 1);
      return;
    }
    const similarity = estimateSimilarity(source.track, target.track);
    if (similarity * 100 < this.threshold) {
      if (Date.now() - startTime < 1000 && deep < 100) this.next(toCompare, index + 1, startTime, deep + 1);
      else setTimeout(() => this.next(toCompare, index + 1, Date.now(), 0), 0);
      return;
    }
    this.trail1$ = of(source.trail);
    this.trail2$ = of(target.trail);
    this.trail1 = source.trail;
    this.trail2 = target.trail;
    this.processing = false;
    this.launchNext = () => {
      this.processing = true;
      this.launchNext = undefined;
      setTimeout(() => this.next(toCompare, index + 1, Date.now(), 0), 0);
    };
  }

  async deleteTrail(trail: Trail) {
    const module = await import('../../services/functions/delete-trails');
    const deleted = await module.confirmDeleteTrails(this.injector, [trail], false);
    if (deleted) {
      this.deleted.push(trail);
      this.launchNext!();
    }
  }

}
