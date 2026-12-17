import { ChangeDetectorRef, Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { NetworkService } from '@trailence/services/network/network.service';
import { FormsModule } from '@angular/forms';
import { CaptchaService } from '@trailence/services/captcha/captcha.service';
import { CodeInputModule } from 'angular-code-input';
import { EMAIL_REGEX } from '@trailence/utils/string-utils';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { AuthService } from '@trailence/services/auth/auth.service';
import { PublicPage } from '../public.page';
import { NgClass } from '@angular/common';
import { PasswordUtils } from '@trailence/utils/password-utils';
import { InputPasswordComponent } from '@trailence/components/input-password/input-password.component';
import { getLogger } from '@trailence/utils/console';
import { IonCardContent } from '@ionic/angular/ion-card-content';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCard } from '@ionic/angular/ion-card';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';

const logger = getLogger('register.page');

@Component({
  templateUrl: './register.page.html',
  styleUrl: './register.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    HeaderComponent,
    CodeInputModule,
    IonSpinner, IonButton, IonInput, IonItem, IonList, IonCardContent, IonLabel, IonToolbar, IonCard,
    NgClass,
    InputPasswordComponent,
  ]
})
export class RegisterPage extends PublicPage<undefined> {

  connected = false;
  inprogress = false;

  step = 1;
  email = '';
  password1 = '';
  password2 = '';
  captchaToken?: string;
  code = '';
  error?: string;

  constructor(
    public readonly i18n: I18nService,
    network: NetworkService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly captchaService: CaptchaService,
    private readonly http: HttpService,
    private readonly preferences: PreferencesService,
    private readonly auth: AuthService,
    injector: Injector,
  ) {
    super(injector);
    network.server$.subscribe(connected => {
      this.connected = !!connected;
      changeDetector.markForCheck();
    });
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  protected override initComponent(): void {
    this.initCaptcha();
  }

  onSubmit(): void {
    if (this.inprogress) return;
    switch (this.step) {
      case 1: {
        if (!this.isStep1Valid()) return;
        this.inprogress = true;
        this.error = undefined;
        const captcha = this.captchaToken;
        this.captchaService.unload('captcha-register');
        this.http.post(environment.apiBaseUrl + '/user/v1/sendRegisterCode', {
          email: this.email,
          lang: this.preferences.preferences.lang,
          captcha,
        }).subscribe({
          complete: () => {
            this.step = 2;
            this.inprogress = false;
          },
          error: e => {
            logger.error(e);
            this.error = this.i18n.texts.pages.register.errors.network;
            this.inprogress = false;
            this.initCaptcha();
          },
        });
        break;
      }
      case 2:
        this.inprogress = true;
        this.error = undefined;
        this.http.post(environment.apiBaseUrl + '/user/v1/registerNewUser', {
          email: this.email,
          lang: this.preferences.preferences.lang,
          code: this.code,
          password: this.password1,
        }).subscribe({
          complete: () => {
            this.step = 3;
            this.auth.login(this.email, this.password1).subscribe({
              next: () => {
                void import('@ionic/angular/nav-controller')
                .then(m => this.injector.get(m.NavController).navigateRoot('/trails/collection/my_trails'));
              },
              error: e => {
                logger.error(e);
                this.error = this.i18n.texts.pages.register.errors.network;
                this.inprogress = false;
                this.step = 1;
              }
            });
          },
          error: e => {
            logger.error(e);
            this.error = this.i18n.texts.pages.register.errors.network;
            this.inprogress = false;
            this.step = 1;
            this.code = '';
          },
        });
        break;
    }
  }

  back(): void {
    if (this.inprogress) return;
    this.step--;
    this.code = '';
    if (this.step === 1) {
      this.captchaService.unload('captcha-register');
      this.initCaptcha();
    }
  }

  isStep1Valid(): boolean {
    return this.email.length > 0 && EMAIL_REGEX.test(this.email) && PasswordUtils.isValidPassword(this.password1) && this.password1 == this.password2 && !!this.captchaToken;
  }

  validateStep1(): void {
    this.error = undefined;
    if (this.email.length > 0 && !EMAIL_REGEX.test(this.email)) {
      this.error = this.i18n.texts.pages.register.errors.invalidEmail;
      return;
    }
    if (this.password1.length > 0 && this.password2.length > 0) {
      if (!PasswordUtils.isValidPassword(this.password1)) {
        this.error = this.i18n.texts.errors.password_strength;
        return;
      }
      if (this.password1 !== this.password2) {
        this.error = this.i18n.texts.pages.register.errors.passwordsDontMatch;
        return;
      }
    }
  }

  private initCaptcha(): void {
    setTimeout(() => {
      this.captchaService.displayOn('captcha-register', token => {
        this.captchaToken = token;
        this.changeDetector.detectChanges();
      },
      () => {
        this.captchaToken = undefined;
        this.changeDetector.detectChanges();
      },
      error => {
        logger.error('Captcha error', error);
      });
    }, 0);
  }
}
