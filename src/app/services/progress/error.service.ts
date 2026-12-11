import { Injectable, Injector } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { CompositeI18nString, TranslatedString } from '../i18n/i18n-string';
import { ApiError } from '../http/api-error';
import { AuthService } from '../auth/auth.service';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('error.service');

@Injectable({providedIn: 'root'})
export class ErrorService {

  private _shownErrors: string[] = [];
  private _modal?: Promise<HTMLIonModalElement>;

  constructor(
    private readonly injector: Injector,
    private readonly i18n: I18nService,
    private readonly auth: AuthService,
  ) {}

  public addNetworkError(error: any, i18nText: string, args: any[]) {
    let technicalMessage = '';
    if (error instanceof ApiError) {
      if (error.httpCode === 0) {
        // no network, ignore it
        return;
      }
      if (error.httpCode === 401) {
        this.auth.logout(false).subscribe();
        return;
      }
      if (error.errorMessage) technicalMessage = error.errorMessage;
      technicalMessage = 'Code ' + error.httpCode + (technicalMessage.length > 0 ? ': ' + technicalMessage : '');
    } else {
      technicalMessage = this.i18n.translateValue(error);
    }
    this.addError(new CompositeI18nString([new TranslatedString(i18nText, args), technicalMessage.length > 0 ? ' [' + technicalMessage + ']' : '']));
  }

  public addTechnicalError(error: any, i18nText: string, args: any[]) {
    const technicalMessage = this.i18n.translateValue(error);
    this.addError(new CompositeI18nString([new TranslatedString(i18nText, args), technicalMessage.length > 0 ? ' [' + technicalMessage + ']' : '']));
  }

  public addError(error: any): void {
    this.addErrors([error]);
  }

  public addErrors(errors: any[]): void {
    this.pushErrors(errors);
    if (this._modal || this._shownErrors.length === 0) return;
    logger.info('Showing errors modal with', errors);
    this._modal = Promise.all([
      import('../../components/errors-modal/errors-modal.component'),
      import('@ionic/angular/modal-controller'),
    ]).then(modules => this.injector.get(modules[1].ModalController).create({
      initialBreakpoint: 0.25,
      breakpoints: [0, 0.25, 0.5, 0.75, 1],
      canDismiss: true,
      backdropDismiss: true,
      backdropBreakpoint: 0.3,
      component: modules[0].ErrorsModalComponent,
      componentProps: {
        errors: this._shownErrors
      },
      id: 'errors-modal',
    }))
    .then(modal => {
      void modal.present();
      void modal.onWillDismiss().then(() => { // NOSONAR
        this._modal = undefined;
        this._shownErrors = [];
      });
      return modal;
    });
  }

  private pushErrors(errors: any[]): void {
    for (const error of errors) {
      const text = this.i18n.translateValue(error);
      this._shownErrors.push(text);
    }
  }

}
