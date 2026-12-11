import { Component, Injector, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { of, Subscription, switchMap } from 'rxjs';
import { TrailLinkService } from '@trailence/services/database/link.service';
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
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { ToastController } from '@ionic/angular/toast-controller';
import { Platform } from '@ionic/angular/platform';
import { AlertController } from '@ionic/angular/alert-controller';
import { TrailLink } from '@trailence/model/dto/trail-link';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { environment } from '@env/environment';
import { NetworkService } from '@trailence/services/network/network.service';
import { AsyncPipe } from '@angular/common';
import Trailence from '@trailence/services/trailence.service';
import { AuthService } from '@trailence/services/auth/auth.service';

export function openTrailLink(injector: Injector, trailOwner: string, trailUuid: string) {
  void injector.get(ModalController).create({
    component: TrailLinkPopup,
    componentProps: {
      trailOwner,
      trailUuid,
    },
    cssClass: 'auto-height'
  }).then(m => {
    m.style.setProperty('--width', 'calc(min(95%, 900px))');
    return m.present();
  });
}

@Component({
  templateUrl: './trail-link-popup.component.html',
  styleUrl: './trail-link-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonIcon, IonLabel, IonContent, IonFooter, IonButtons, IonButton, IonInput, IonSpinner,
    AsyncPipe,
  ]
})
export class TrailLinkPopup implements OnInit, OnDestroy {

  @Input() trailOwner!: string;
  @Input() trailUuid!: string;

  trailLink?: TrailLink;
  subscription?: Subscription;

  linkStart: string;
  canShare = false;
  qrCode?: string;
  isAnonymous: boolean;

  constructor(
    public readonly i18n: I18nService,
    public readonly network: NetworkService,
    private readonly linkService: TrailLinkService,
    private readonly toastController: ToastController,
    private readonly modalController: ModalController,
    private readonly alertController: AlertController,
    platform: Platform,
    auth: AuthService,
  ) {
    this.linkStart = environment.baseUrl + '/trail/link/';
    this.canShare = platform.is('capacitor');
    this.isAnonymous = !auth.auth || auth.auth?.isAnonymous === false;
  }

  ngOnInit(): void {
    if (this.isAnonymous) return;
    this.subscription = this.linkService.getLinkForTrailReady$(this.trailOwner, this.trailUuid).pipe(
      switchMap(link => {
        if (link) return of(link);
        return this.linkService.create(this.trailOwner, this.trailUuid);
      })
    ).subscribe(link => {
      this.trailLink = link || undefined;
      this.qrCode = undefined;
      if (this.trailLink) {
        void import('qrcode')
        .then(module => {
          if (!this.trailLink) return;
          const canvas = document.createElement('CANVAS') as HTMLCanvasElement;
          canvas.width = 150;
          canvas.height = 150;
          module.default.toDataURL(canvas, this.linkStart + this.trailLink.link,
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
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  copyLink(): void {
    void navigator.clipboard.writeText(this.linkStart + this.trailLink!.link)
    .then(() => this.toastController.create({
      message: this.i18n.texts.pages.trail_link.copied,
      color: 'success',
      duration: 3000,
    }))
    .then(t => t.present());
  }

  shareLink(): void {
    void Trailence.share({link: this.linkStart + this.trailLink!.link, title: this.i18n.texts.pages.trail_link.share_title});
  }

  async delete() {
    const alert = await this.alertController.create({
      header: this.i18n.texts.pages.trail_link.delete.title,
      message: this.i18n.texts.pages.trail_link.delete.message,
      buttons: [
        {
          text: this.i18n.texts.buttons.yes,
          role: 'danger',
          handler: () => {
            this.subscription?.unsubscribe();
            this.subscription = undefined;
            void this.modalController.dismiss();
            void alert.dismiss(true);
            this.linkService.delete(this.trailLink!);
          }
        },
        {
          text: this.i18n.texts.buttons.no,
          role: 'cancel'
        }
      ]
    });
    void alert.present();
  }

  close(): void {
    void this.modalController.dismiss();
  }

}
