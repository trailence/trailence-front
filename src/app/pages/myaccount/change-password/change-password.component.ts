import { Component, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CodeInputModule } from 'angular-code-input';
import { InputPasswordComponent } from '@trailence/components/input-password/input-password.component';
import { AuthService } from '@trailence/services/auth/auth.service';
import { ApiError } from '@trailence/services/http/api-error';
import { HttpService } from '@trailence/services/http/http.service';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { ErrorService } from '@trailence/services/progress/error.service';
import { PasswordUtils } from '@trailence/utils/password-utils';
import { environment } from '@env/environment';
import { getLogger } from '@trailence/utils/console';
import { IonButton } from '@ionic/angular/ion-button';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonInput } from '@ionic/angular/ion-input';
import { ModalController } from '@ionic/angular/modal-controller';

const logger = getLogger('change-password.component');

@Component({
  selector: 'app-change-password',
  templateUrl: './change-password.component.html',
  styleUrls: ['./change-password.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonInput, IonButton, IonFooter, IonButtons, IonContent, IonLabel, IonTitle, IonToolbar, IonHeader,
    FormsModule,
    CodeInputModule,
    I18nPipe,
    InputPasswordComponent,
  ]
})
export class ChangePasswordComponent {

  hasPreviousPassword = true;
  page = 1;
  previousPassword = '';
  newPassword1 = '';
  newPassword2  ='';
  code = '';
  changeResult: any = undefined;

  passwordsDontMatch = false;
  pending = false;
  sendMailError?: string;

  constructor(
    public i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly http: HttpService,
    public auth: AuthService,
    private readonly prefService: PreferencesService,
    private readonly errorService: ErrorService,
  ) {
    this.hasPreviousPassword = auth.auth?.complete === false ? false : true; // NOSONAR
  }

  onSubmit(): void {
    if (this.canGoNext() && !this.pending) this.next();
  }

  password1Valid(): boolean {
    return PasswordUtils.isValidPassword(this.newPassword1);
  }

  canGoNext(): boolean {
    if (this.page === 1) {
      this.passwordsDontMatch = this.newPassword1.length >= 8 && this.newPassword2.length >= 8 && this.newPassword1 !== this.newPassword2;
      return (!this.hasPreviousPassword || this.previousPassword.length > 0) && PasswordUtils.isValidPassword(this.newPassword1) && this.newPassword1 === this.newPassword2;
    }
    if (this.page === 2) return this.code.length === 6;
    return false;
  }

  next(): void {
    if (this.page === 1) {
      this.pending = true;
      this.code = '';
      this.sendMailError = undefined;
      this.http.get(environment.apiBaseUrl + '/user/v1/sendChangePasswordCode?lang=' + this.prefService.preferences.lang)
      .subscribe({
        complete: () => {
          this.pending = false;
          this.page++;
        },
        error: e => {
          logger.error(e);
          if (e instanceof ApiError && e.httpCode === 403 && e.errorCode === 'change-password-already-sent')
            this.sendMailError = 'pages.myaccount.change_password.errors.mail_already_sent';
          else {
            this.errorService.addNetworkError(e, 'pages.myaccount.change_password.errors.mail_error', []);
          }
          this.pending = false;
        }
      });
      return;
    }
    if (this.page === 2) {
      this.changeResult = undefined;
      const request = {
        newPassword: this.newPassword1,
        code: this.code,
      } as any;
      if (this.hasPreviousPassword) request.previousPassword = this.previousPassword;
      this.http.post(environment.apiBaseUrl + '/user/v1/changePassword', request).subscribe({
        complete: () => {
          void this.modalController.dismiss(null, 'cancel');
          this.auth.completed();
        },
        error: e => this.changeResult = e
      })
    }
    this.page++;
  }

  previous(): void {
    this.previousPassword = '';
    this.newPassword1 = '';
    this.newPassword2 = '';
    this.passwordsDontMatch = false;
    this.code = '';
    this.changeResult = undefined;
    this.page = 1;
    this.sendMailError = undefined;
  }

  cancel(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

}
