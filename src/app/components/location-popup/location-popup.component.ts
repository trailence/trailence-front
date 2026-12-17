import { ChangeDetectorRef, Component, Injector, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription, switchMap, throwError } from 'rxjs';
import { SimplifiedTrackSnapshot } from '@trailence/model/snapshots';
import { Trail } from '@trailence/model/trail';
import { TrackService } from '@trailence/services/database/track.service';
import { TrailService } from '@trailence/services/database/trail.service';
import { GeoService } from '@trailence/services/geolocation/geo.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { NetworkService } from '@trailence/services/network/network.service';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { BoxTitleComponent } from '../box-title/box-title.component';
import { InputNumberComponent } from '../input-number/input-number.component';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { DistanceUnit } from '@trailence/services/preferences/preferences';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { ModalController } from '@ionic/angular/modal-controller';

export async function openLocationDialog(injector: Injector, trail: Trail) {
  const modal = await injector.get(ModalController).create({
    component: LocationPopupComponent,
    backdropDismiss: true,
    cssClass: 'content-no-transparent',
    componentProps: {
      trail,
    }
  });
  await modal.present();
  return await modal.onDidDismiss();
}

@Component({
    selector: 'app-location-popup',
    templateUrl: './location-popup.component.html',
    styleUrls: ['./location-popup.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonSpinner, IonButton, IonButtons, IonFooter, IonContent, IonInput, IonLabel, IonIcon, IonTitle, IonToolbar, IonHeader, FormsModule, BoxTitleComponent, InputNumberComponent]
})
export class LocationPopupComponent implements OnInit, OnDestroy {

  @Input() trail!: Trail;

  location!: string;
  searchingPlaces = false;
  proposedPlaces?: string[];

  online = true;
  networkSubscription?: Subscription;

  radiusMin = 0;
  radiusMax = 0;
  radiusStep = 1;
  radiusUnit = '';
  currentUnit?: DistanceUnit;
  radiusValue = 0;

  constructor(
    public i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly geo: GeoService,
    private readonly trackService: TrackService,
    private readonly trailService: TrailService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly networkService: NetworkService,
    private readonly preferencesService: PreferencesService,
  ) {
    preferencesService.preferences$.subscribe(p => {
      switch (p.distanceUnit) {
        case 'METERS':
          this.radiusMin = 1;
          this.radiusMax = 50;
          this.radiusStep = 1;
          if (this.currentUnit === undefined) {
            this.radiusValue = 5;
          } else if (this.currentUnit === 'IMPERIAL') {
            this.radiusValue = Math.round(this.i18n.milesToMeters(this.radiusValue) / 1000);
          }
          break;
        case 'IMPERIAL':
          this.radiusMin = 1;
          this.radiusMax = 30;
          this.radiusStep = 1;
          if (this.currentUnit === undefined) {
            this.radiusValue = 3;
          } else if (this.currentUnit === 'METERS') {
            this.radiusValue = Math.round(this.i18n.metersToMiles(this.radiusValue * 1000));
          }
      }
      this.currentUnit = p.distanceUnit;
      this.radiusUnit = this.i18n.longDistanceUnit(p.distanceUnit);
      if (this.networkSubscription)
        this.changeDetector.detectChanges();
    });
  }

  ngOnInit(): void {
    this.location = this.trail.location;
    this.networkSubscription = this.networkService.server$.subscribe(ping => {
      const online = !!ping;
      if (online !== this.online) {
        this.online = online;
        this.changeDetector.detectChanges();
      }
    });
  }

  ngOnDestroy(): void {
    this.networkSubscription?.unsubscribe();
  }

  setRadius(value: number | undefined): void {
    if (value) this.radiusValue = value;
  }

  searchPlaces(): void {
    this.searchingPlaces = true;
    const radiusValue = this.preferencesService.preferences.distanceUnit === 'METERS' ? this.radiusValue * 1000 : Math.round(this.i18n.milesToMeters(this.radiusValue));
    this.trackService.getSimplifiedTrack$(this.trail.currentTrackUuid, this.trail.owner).pipe(
      firstTimeout(t => !!t, 10000, () => null as SimplifiedTrackSnapshot | null),
      switchMap(t => t ? this.geo.findNearestPlaces(t.points[0], radiusValue) : throwError(() => new Error('track not found'))),
    ).subscribe({
      next: places => {
        this.proposedPlaces = [];
        for (const place of places) {
          let s = place[0];
          if (!this.proposedPlaces.includes(s))
            this.proposedPlaces.push(s);
          for (let i = 1; i < place.length; ++i) {
            s = s + ', ' + place[i];
            if (!this.proposedPlaces.includes(s))
              this.proposedPlaces.push(s);
          }
        }
        this.searchingPlaces = false;
        this.changeDetector.markForCheck();
      },
      error: e => {
        this.searchingPlaces = false;
        this.changeDetector.markForCheck();
      }
    });
  }

  save(): void {
    const value = this.location.trim();
    if (value !== this.trail.location) {
      this.trailService.doUpdate(this.trail, t => t.location = value);
    }
    this.close('ok');
  }

  close(role: string): void {
    void this.modalController.dismiss(null, role);
  }

}
