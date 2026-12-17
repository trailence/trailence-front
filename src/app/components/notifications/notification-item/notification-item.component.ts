import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Notification, NotificationsService } from '@trailence/services/notifications/notifications.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { TranslatedString } from '@trailence/services/i18n/i18n-string';
import { RouterLink } from '@angular/router';
import { RelativeDateComponent } from '../../relative-date/relative-date.component';
import { skip, Subscription } from 'rxjs';
import { ObjectUtils } from '@trailence/utils/object-utils';
import { IonItem } from '@ionic/angular/ion-item';
import { IonNote } from '@ionic/angular/ion-note';
import { IonLabel } from '@ionic/angular/ion-label';

@Component({
  selector: 'app-notification-item',
  templateUrl: './notification-item.component.html',
  styleUrl: './notification-item.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonNote, IonLabel, IonItem, RouterLink, RelativeDateComponent ]
})
export class NotificationItemComponent implements OnInit, OnDestroy {

  @Input() notification!: Notification;

  text!: (string | {link: string, text: string})[];

  private readTimeout?: any;
  private i18nSubscription?: Subscription;

  constructor(
    private readonly service: NotificationsService,
    public readonly i18n: I18nService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.text = this.i18n.textToHtml(this.getText().translate(this.i18n));
    if (!this.notification.read) this.readTimeout = setTimeout(() => this.markAsRead(), 5000);
    this.i18nSubscription = this.i18n.texts$.pipe(skip(1)).subscribe(() => {
      this.text = this.i18n.textToHtml(this.getText().translate(this.i18n));
      this.changeDetector.detectChanges();
    });
  }

  private getText(): TranslatedString {
    const key = ObjectUtils.extractField(this.i18n.texts.notifications.items, this.notification.text);
    if (key)
      return new TranslatedString('notifications.items.' + this.notification.text + '.text', this.notification.textElements ?? []);
    return new TranslatedString('notifications.items.unknown');
  }

  ngOnDestroy(): void {
    if (this.readTimeout) clearTimeout(this.readTimeout);
    this.i18nSubscription?.unsubscribe();
  }

  markAsRead(): void {
    if (this.notification.read) return;
    this.service.markAsRead(this.notification);
  }

}
