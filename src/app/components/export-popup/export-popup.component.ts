import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { ModalController } from '@ionic/angular/modal-controller';
import { Photo } from '@trailence/model/photo';
import { Trail } from '@trailence/model/trail';
import { I18nService } from '@trailence/services/i18n/i18n.service';

@Component({
    selector: 'app-export-popup',
    templateUrl: './export-popup.component.html',
    styleUrls: ['./export-popup.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonCheckbox, IonRadio, IonRadioGroup, IonContent, IonButtons, IonButton, IonFooter, IonLabel, IonTitle, IonToolbar, IonIcon, IonHeader, FormsModule]
})
export class ExportPopupComponent implements OnInit {

  @Input() trails!: Trail[];
  @Input() trailsPhotos: {trail: Trail, photos: Photo[]}[] = [];

  what?: 'original' | 'current' | 'both';
  hasBoth = true;
  includePhotos = false;

  constructor(
    public i18n: I18nService,
    private readonly modalController: ModalController,
  ) { }

  ngOnInit(): void {
    this.hasBoth = this.trails.some(t => t.originalTrackUuid !== t.currentTrackUuid);
    if (!this.hasBoth) this.what = 'original';
  }

  cancel(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

  valid(): boolean {
    return !!this.what;
  }

  ok(): void {
    void this.modalController.dismiss({
      what: this.what,
      includePhotos: this.includePhotos,
    }, 'ok');
  }

}
