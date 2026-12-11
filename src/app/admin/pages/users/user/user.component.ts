import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { UserKey, UserKeysComponent } from '@trailence/components/user-keys/user-keys.components';
import { UserDto } from '../../../model/user';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { ModalController } from '@ionic/angular/modal-controller';
import { AlertController } from '@ionic/angular/alert-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { UserQuotasComponent } from '@trailence/components/user-quotas/user-quotas.component';
import { UserSubscriptionsComponent } from "./user-subscriptions/user-subscriptions.component";
import { UserQuotas } from '@trailence/services/auth/user-quotas';
import { ErrorService } from '@trailence/services/progress/error.service';

@Component({
  templateUrl: './user.component.html',
  styleUrl: './user.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    UserKeysComponent, UserQuotasComponent, UserSubscriptionsComponent,
    IonHeader, IonToolbar, IonTitle, IonIcon, IonLabel, IonContent, IonButton, IonFooter, IonButtons, IonCheckbox,
]
})
export class UserComponent {

  @Input() user!: UserDto;

  userKeysProvider = () => this.http.get<UserKey[]>(environment.apiBaseUrl + '/admin/users/v1/' + this.user.email + '/keys');

  constructor(
    public readonly i18n: I18nService,
    private readonly http: HttpService,
    private readonly errorService: ErrorService,
    private readonly modalController: ModalController,
    private readonly alertController: AlertController,
  ) {}

  close(): void {
    void this.modalController.dismiss();
  }

  removeRole(role: string): void {
    const newRoles = this.user.roles.filter(r => r !== role);
    this.http.put<string[]>(environment.apiBaseUrl + '/admin/users/v1/' + this.user.email + '/roles', newRoles)
    .subscribe({
      next: list => this.user.roles = list,
      error: e => this.errorService.addNetworkError(e, 'admin.users.error', [])
    });
  }

  addRole(): void {
    void this.alertController.create({
      header: this.i18n.texts.admin.users.add_role,
      inputs: [
        {
          type: 'text',
          placeholder: this.i18n.texts.admin.users.role_name,
        }
      ],
      buttons: [
        {
          text: this.i18n.texts.buttons.ok,
          role: 'ok'
        }, {
          text: this.i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    })
    .then(m => {
      void m.present();
      void m.onDidDismiss().then(event => {
        if (event.role === 'ok') {
          const role = event.data.values[0].trim();
          if (role.length > 0)
            this.http.put<string[]>(environment.apiBaseUrl + '/admin/users/v1/' + this.user.email + '/roles', [...this.user.roles, role])
            .subscribe({
              next: list => this.user.roles = list,
              error: e => this.errorService.addNetworkError(e, 'admin.users.error', [])
            });
        }
      });
    });
  }

  refreshQuotas(): void {
    this.http.get<UserQuotas>(environment.apiBaseUrl + '/admin/users/v1/' + this.user.email + '/quoats').subscribe({
      next: newQuotas => this.user.quotas = newQuotas,
      error: e => this.errorService.addNetworkError(e, 'admin.users.error', [])
    });
  }

}
