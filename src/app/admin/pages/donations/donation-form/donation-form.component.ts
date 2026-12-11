import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { DonationDto } from '@trailence/admin/model/donation';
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
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { FormsModule } from '@angular/forms';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { ErrorService } from '@trailence/services/progress/error.service';

@Component({
  templateUrl: './donation-form.component.html',
  styleUrl: './donation-form.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonIcon, IonLabel, IonContent, IonFooter, IonButtons, IonButton, IonInput,
    FormsModule,
  ]
})
export class DonationFormComponent implements OnInit {

  @Input() donation?: DonationDto;

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly http: HttpService,
    private readonly errorService: ErrorService,
  ) {}

  dto!: DonationDto;

  ngOnInit(): void {
    if (this.donation) this.dto = {
      ...this.donation,
      amount: this.donation.amount / 1000000,
      realAmount: this.donation.realAmount / 1000000,
    }; else this.dto = {
      uuid: globalThis.crypto.randomUUID(),
      platform: '',
      platformId: '',
      timestamp: 0,
      amount: 0,
      realAmount: 0,
      email: '',
      details: null,
    }
  }

  save(): void {
    if (this.dto.platform.trim().length === 0) return;
    if (this.dto.platformId.trim().length === 0) return;
    let request;
    if (this.donation) {
      const body = {
        uuid: this.donation.uuid,
        platform: this.dto.platform.trim(),
        platformId: this.dto.platformId.trim(),
        timestamp: this.donation.timestamp,
        amount: Math.floor(this.dto.amount * 1000000),
        realAmount: Math.floor(this.dto.realAmount * 1000000),
        email: this.dto.email.trim(),
        details: this.donation.details
      } as DonationDto;
      request = this.http.put(environment.apiBaseUrl + '/donation/v1/' + body.uuid, body);
    } else {
      const body = {
        uuid: this.dto.uuid,
        platform: this.dto.platform.trim(),
        platformId: this.dto.platformId.trim(),
        timestamp: Date.now(),
        amount: this.dto.amount.toFixed(6),
        amountCurrency: 'EUR',
        realAmount: this.dto.realAmount.toFixed(6),
        realAmountCurrency: 'EUR',
        email: this.dto.email.trim(),
        details: null
      };
      request = this.http.post(environment.apiBaseUrl + '/donation/v1', body);
    }
    request.subscribe({
      next: () => this.close(),
      error: e => {
        this.errorService.addNetworkError(e, 'admin.donations.error', []);
      }
    });
  }

  delete(): void {
    this.http.delete(environment.apiBaseUrl + '/donation/v1/' + this.donation!.uuid).subscribe({
      next: () => this.close(),
      error: e => {
        this.errorService.addNetworkError(e, 'admin.donations.error', []);
      }
    });
  }

  close(): void {
    void this.modalController.dismiss(null, 'cancel');
  }
}
