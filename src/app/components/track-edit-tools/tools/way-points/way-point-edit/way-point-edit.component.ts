import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { WayPoint } from '@trailence/model/way-point';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonInput } from '@ionic/angular/ion-input';
import { ModalController } from '@ionic/angular/modal-controller';

@Component({
  templateUrl: './way-point-edit.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonTextarea, IonInput, IonIcon, IonButton, IonButtons, IonFooter, IonLabel, IonTitle, IonToolbar, IonHeader, IonContent, ]
})
export class WayPointEditModal implements OnInit {

  @Input() wayPoint!: WayPoint;
  @Input() isNew = false;

  name = '';
  description = '';

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
  ) {}

  ngOnInit(): void {
    this.name = this.wayPoint.name;
    this.description = this.wayPoint.description;
  }

  close(cancel: boolean): void {
    if (!cancel) {
      if (this.name === this.wayPoint.name && this.description === this.wayPoint.description) {
        if (!this.isNew)
          cancel = true;
      } else {
        this.wayPoint.name = this.name;
        this.wayPoint.description = this.description;
      }
    }
    void this.modalController.dismiss(null, cancel ? 'cancel' : 'ok');
  }

  nameChanged(value: string): void {
    this.name = value.trim();
  }

  descriptionChanged(value: string): void {
    this.description = value.trim();
  }

}
