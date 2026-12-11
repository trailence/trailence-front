import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { ContactMessageDto } from '@trailence/admin/model/contact-message';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { ModalController } from '@ionic/angular/modal-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { MessagesService } from '@trailence/admin/services/messages.service';

@Component({
  templateUrl: './message-popup.component.html',
  styleUrl: './message-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonLabel, IonContent, IonFooter, IonButtons, IonButton
  ]
})
export class MessagePopupComponent {

  @Input() message!: ContactMessageDto;

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly messagesService: MessagesService,
  ) {}

  close(): void {
    void this.modalController.dismiss('cancel');
  }

  markAsUnread(): void {
    this.messagesService.markAsRead([this.message], false).subscribe(() => this.close());
  }

  deleteMessage(): void {
    this.messagesService.deleteMessages([this.message]).subscribe(() => this.close());
  }

}
