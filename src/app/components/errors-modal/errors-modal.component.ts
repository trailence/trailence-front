import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { ModalController } from '@ionic/angular/modal-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';

@Component({
    selector: 'app-errors-modal',
    templateUrl: './errors-modal.component.html',
    styleUrls: [],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonButton, IonItem, IonList, IonIcon, IonTitle, IonContent, IonToolbar, IonHeader]
})
export class ErrorsModalComponent {

  @Input() errors: string[] = [];

  constructor(
    public i18n: I18nService,
    private readonly modalController: ModalController,
  ) { }

  removeError(index: number): void {
    this.errors.splice(index, 1);
    if (this.errors.length === 0) void this.modalController.dismiss(null, 'close', 'errors-modal');
  }

}
