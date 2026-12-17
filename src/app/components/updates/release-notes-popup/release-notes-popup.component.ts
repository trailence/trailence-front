import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ReleaseNotesComponent } from '../release-notes/release-notes.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { UpdateService } from '@trailence/services/update/update.service';
import { trailenceAppVersionName } from '@trailence/trailence-version';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { ModalController } from '@ionic/angular/modal-controller';

@Component({
  templateUrl: './release-notes-popup.component.html',
  styleUrl: './release-notes-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonButtons, IonFooter, IonLabel, IonIcon, IonTitle, IonToolbar, IonButton, IonHeader,
    ReleaseNotesComponent,
  ]
})
export class ReleaseNotesPopup {

  sinceVersion!: number;
  type: 'updated' | 'available' = 'updated';
  currentVersion = trailenceAppVersionName;

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly updateService: UpdateService,
  ) {}

  close(): void {
    void this.modalController.dismiss();
  }

  install(): void {
    this.updateService.downloadAndUpdate();
    this.close();
  }

}
