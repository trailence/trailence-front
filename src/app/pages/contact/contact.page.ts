import { ChangeDetectorRef, Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { AuthService } from '@trailence/services/auth/auth.service';
import { CaptchaService } from '@trailence/services/captcha/captcha.service';
import { EMAIL_REGEX } from '@trailence/utils/string-utils';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { ApiError } from '@trailence/services/http/api-error';
import { Subscription } from 'rxjs';
import { NetworkService } from '@trailence/services/network/network.service';
import { FormsModule } from '@angular/forms';
import { PublicPage } from '../public.page';
import { trailenceAppVersionName } from '@trailence/trailence-version';
import { DebugService } from '@trailence/services/debug/debug.service';
import { getLogger, logLineToDisplay } from '@trailence/utils/console';

const logger = getLogger('contact.page');

@Component({
  templateUrl: './contact.page.html',
  styleUrl: './contact.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    HeaderComponent,
    IonInput, IonTextarea, IonSelect, IonSelectOption, IonButton, IonIcon, IonCheckbox,
  ]
})
export class ContactPage extends PublicPage<undefined> {

  constructor(
    public readonly i18n: I18nService,
    public readonly auth: AuthService,
    private readonly captchaService: CaptchaService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly http: HttpService,
    private readonly networkService: NetworkService,
    injector: Injector,
  ) {
    super(injector);
  }

  email = '';
  type = '';
  message = '';
  captchaToken?: string;
  captchaNeeded = false;
  sending = false;
  error = false;
  retryWithCaptcha = false;
  sent = false;
  networkAvailable = false;
  networkSubscription?: Subscription;
  captchaInit = false;
  includeData = false;
  data = '';

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  protected override initComponent(): void {
    this.init();
  }

  protected override destroyComponent(): void {
    this.destroy();
  }


  override ionViewWillEnter(): void {
    this.init();
    super.ionViewWillEnter();
  }

  override ionViewWillLeave(): void {
    this.destroy();
    super.ionViewWillLeave();
  }

  private init(): void {
    this.networkSubscription ??= this.networkService.server$.subscribe(available => {
      this.networkAvailable = !!available;
      if (this.captchaNeeded && !this.captchaInit) this.initCaptcha();
    });
    this.email = '';
    this.type = '';
    this.message = '';
    this.captchaToken = undefined;
    this.captchaNeeded = !this.auth.auth || !!this.auth.auth.isAnonymous;
    if (this.captchaNeeded && !this.captchaInit && this.networkAvailable) this.initCaptcha();
    this.sending = false;
    this.sent = false;
    this.error = false;
    this.retryWithCaptcha = false;
    void Promise.all([
      this.injector.get(DebugService).getAllLogs(),
      import('@ionic/angular/platform'),
    ]).then(([logs, platformModule]) => {
      let result = logs.map(l => logLineToDisplay(l)).join('\n');
      if (result.length > 1500000) result = result.substring(result.length - 1500000);
      this.data = ' --- Technical data ---\nVersion: ' + trailenceAppVersionName + '\nPlatform: ' + globalThis.navigator.userAgent + ' / ' + this.injector.get(platformModule.Platform).platforms().join() + '\n --- Logs ---\n' + result;
    });
  }

  private destroy(): void {
    this.networkSubscription?.unsubscribe();
    this.networkSubscription = undefined;
    this.captchaNeeded = false;
    this.captchaService.unload('captcha-contact');
    this.captchaInit = false;
  }

  private initCaptcha(): void {
    this.captchaInit = true;
    setTimeout(() => {
      this.captchaService.displayOn('captcha-contact', token => {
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

  isValid(): boolean {
    if (!this.networkAvailable) return false;
    if ((!this.auth.auth || !!this.auth.auth.isAnonymous) && (
      this.email.trim().length === 0 ||
      !EMAIL_REGEX.test(this.email.trim())
    )) return false;
    if (this.type.length === 0) return false;
    if (this.message.trim().length < 15) return false;
    if (this.captchaNeeded && !this.captchaToken) return false;
    return true;
  }

  send(): void {
    let message = this.message;
    if (this.type === 'bug' && this.includeData) {
      message += this.data;
    }
    const request = {
      email: (this.auth.auth?.isAnonymous ? undefined : this.auth.email) ?? this.email,
      type: this.type,
      message,
      captcha: this.captchaToken
    };
    this.sending = true;
    this.error = false;
    this.sent = false;
    this.retryWithCaptcha = false;
    this.http.post(environment.apiBaseUrl + '/contact/v1', request).subscribe({
      complete: () => {
        this.captchaNeeded = false;
        this.captchaService.unload('captcha-contact');
        this.captchaInit = false;
        this.ionViewWillEnter();
        this.sent = true;
      },
      error: e => {
        logger.error(e);
        if (e instanceof ApiError && e.errorCode === 'captcha-needed') {
          this.captchaNeeded = true;
          if (!this.captchaInit && this.networkAvailable) {
            this.initCaptcha();
          }
          this.sending = false;
          this.retryWithCaptcha = true;
          return;
        }
        this.sending = false;
        this.error = true;
      },
    });
  }

  async showData() {
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: this.i18n.texts.pages.contact.show_data,
      cssClass: 'large',
      inputs: [{
        type: 'textarea',
        attributes: {readonly: 'true'},
        cssClass: 'logs',
        value: this.data,
      }],
      buttons: [{
        text: this.i18n.texts.buttons.close,
        role: 'cancel'
      }]
    });
    await alert.present();
  }

}
