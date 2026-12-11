import { Component, Injector, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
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
import { ModalController } from '@ionic/angular/modal-controller';
import { Platform } from '@ionic/angular/platform';
import { LiveGroupDto } from '@trailence/model/dto/live-group';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import Trailence from '@trailence/services/trailence.service';
import { environment } from '@env/environment';

export function openLiveGroupLinkPopup(injector: Injector, group: LiveGroupDto): void {
  void injector.get(ModalController).create({
    component: LiveGroupLinkPopup,
    componentProps: {group}
  }).then(m => m.present());
}

@Component({
  templateUrl: './live-group-link-popup.component.html',
  styleUrl: './live-group-link-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonIcon, IonLabel, IonButtons, IonButton, IonContent, IonFooter, IonTitle, IonInput,
  ]
})
export class LiveGroupLinkPopup implements OnInit {

  @Input() group!: LiveGroupDto;

  linkStart = environment.baseUrl + '/live-group/join/';
  canShare: boolean;
  qrCode?: string;

  constructor(
    public readonly i18n: I18nService,
    platform: Platform,
    private readonly injector: Injector,
    private readonly modalController: ModalController,
  ) {
    this.canShare = platform.is('capacitor');
  }

  ngOnInit(): void {
    void import('qrcode')
    .then(module => {
      const canvas = document.createElement('CANVAS') as HTMLCanvasElement;
      canvas.width = 150;
      canvas.height = 150;
      module.default.toDataURL(canvas, this.linkStart + this.group.slug,
        {
          type: 'image/png',
          margin: 1,
          width: 150,
        },
        (_, r) => {
          if (r) this.qrCode = r;
        }
      );
    });
  }

  copyLink(): void {
    void navigator.clipboard.writeText(this.linkStart + this.group.slug)
    .then(() => import('@ionic/angular/toast-controller'))
    .then(m => this.injector.get(m.ToastController).create({
      message: this.i18n.texts.pages.trail_link.copied,
      color: 'success',
      duration: 3000,
    }))
    .then(t => t.present());
  }

  shareLink(): void {
    void Trailence.share({link: this.linkStart + this.group.slug, title: this.i18n.texts.pages.live_group.title});
  }

  close(): void {
    void this.modalController.dismiss();
  }
}
