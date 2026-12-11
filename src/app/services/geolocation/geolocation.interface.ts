import { firstValueFrom, Observable } from 'rxjs';
import { PointDto } from '@trailence/model/dto/point';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { Injector } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';

export const GEOLOCATION_MAX_AGE = 15000;
export const GEOLOCATION_TIMEOUT = 5000;

export enum GeolocationState {
  DISABLED,
  DENIED,
  ENABLED,
}

export abstract class AbstractGeolocationService {

  constructor(
    protected readonly injector: Injector,
  ) {}

  abstract isNative: boolean;

  abstract waitingForGps$: Observable<boolean>;
  abstract waitingForGps: boolean;

  abstract lastKnownPosition$: Observable<{position: PointDto, timestamp: number} | undefined>;
  abstract lastKnownPosition: {position: PointDto, timestamp: number} | undefined;

  abstract watched$: Observable<PointDto | undefined>;

  abstract getState(): Promise<GeolocationState>;

  abstract getCurrentPosition(): Promise<PointDto>;

  abstract watchPosition(notifMessage: string, listener: (position: PointDto) => void, onerror?: (error: any) => void): void;

  abstract stopWatching(listener: (position: PointDto) => void): void;

  abstract canRequestPermission(): boolean;

  abstract requestPermissions(): Promise<boolean>;

  public async needsPermission(showPopupImmediatelyIfDenied = false): Promise<boolean> {
    const i18n = this.injector.get(I18nService);
    if (!i18n.texts) {
      return firstValueFrom(i18n.texts$.pipe(filterDefined())).then(() => this.needsPermission());
    }
    const state = await this.getState()
    if (state === GeolocationState.DISABLED) {
      return new Promise((resolve, reject) => {
        void import('@ionic/angular/alert-controller')
        .then(module => this.injector.get(module.AlertController))
        .then(alertController => alertController.create({
          header: i18n.texts.trace_recorder.disabled_popup.title,
          message: i18n.texts.trace_recorder.disabled_popup.message,
          backdropDismiss: false,
          buttons: [{
            text: i18n.texts.buttons.retry,
            role: 'ok',
            handler: () => {
              void alertController.dismiss();
              this.needsPermission().then(resolve).catch(reject);
            }
          }, {
            text: i18n.texts.buttons.cancel,
            role: 'cancel',
            handler: () => {
              void alertController.dismiss();
              reject(new Error('Geolocation disabled'));
            }
          }]
        }))
        .then(alert => alert.present());
      });
    } else if (state === GeolocationState.DENIED) {
      return new Promise((resolve, reject) => {
        const showPopup = () => {
          void import('@ionic/angular/alert-controller')
          .then(module => this.injector.get(module.AlertController))
          .then(alertController => alertController.create({
            header: i18n.texts.trace_recorder.denied_popup.title,
            message: i18n.texts.trace_recorder.denied_popup.message,
            backdropDismiss: false,
            buttons: [{
              text: i18n.texts.buttons.retry,
              role: 'ok',
              handler: () => {
                void alertController.dismiss();
                this.needsPermission().then(resolve).catch(reject);
              }
            }, {
              text: i18n.texts.buttons.cancel,
              role: 'cancel',
              handler: () => {
                void alertController.dismiss();
                reject(new Error('Geolocation access denied by user'));
              }
            }]
          }))
          .then(alert => alert.present());
        };
        if (!showPopupImmediatelyIfDenied && this.canRequestPermission()) {
          void this.requestPermissions()
          .then(ok => {
            if (ok) this.needsPermission(true).then(resolve).catch(reject); // NOSONAR
            else showPopup();
          })
        } else {
          showPopup();
        }
      });
    } else {
      return true;
    }
  }

}
