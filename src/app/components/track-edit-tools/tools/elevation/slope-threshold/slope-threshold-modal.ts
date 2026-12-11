import { Component, ChangeDetectionStrategy } from "@angular/core";
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonRange } from '@ionic/angular/ion-range';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { ModalController } from '@ionic/angular/modal-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';

@Component({
    templateUrl: './slope-threshold-modal.html',
    styleUrls: [],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonHeader, IonToolbar, IonTitle, IonRange, IonLabel, IonContent, IonFooter, IonButtons, IonButton]
})
export class SlopeThresholdModal {

  elevationThresholdFormatter = (value: number) => this.i18n.elevationInUserUnitToString(value)
  smallDistanceFormatter = (value: number) => {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return value + 'm';
      case 'IMPERIAL': return value + 'ft';
    }
  }

  constructor(
    public readonly i18n: I18nService,
    private readonly prefs: PreferencesService,
    private readonly modalController: ModalController,
  ) {}

  getMinElevationThreshold(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 1;
      case 'IMPERIAL': return 5;
    }
  }

  getMaxElevationThreshold(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 25;
      case 'IMPERIAL': return 80;
    }
  }

  getElevationThresholdStep(): number { // NOSONAR
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 1;
      case 'IMPERIAL': return 5;
    }
  }

  getInitialElevationThreshold(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 10;
      case 'IMPERIAL': return 30;
    }
  }

  getMinElevationThresholdDistance(): number { // NOSONAR
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 25;
      case 'IMPERIAL': return 80;
    }
  }

  getMaxElevationThresholdDistance(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 1000;
      case 'IMPERIAL': return 3280;
    }
  }

  getElevationThresholdDistanceStep(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 25;
      case 'IMPERIAL': return 100;
    }
  }

  getInitialElevationThresholdDistance(): number {
    switch (this.prefs.preferences.distanceUnit) {
      case 'METERS': return 250;
      case 'IMPERIAL': return 780;
    }
  }

  applyElevationThreshold(elevation: any, distance: any): void {
    const threshold = this.i18n.elevationInMetersFromUserUnit(elevation);
    const maxDistance = this.i18n.distanceInMetersFromUserUnit(distance);
    this.close({threshold, maxDistance});
  }

  close(apply?: {threshold: number, maxDistance: number}): void {
    this.modalController.dismiss(apply, apply ? 'ok' : 'cancel');
  }
}
