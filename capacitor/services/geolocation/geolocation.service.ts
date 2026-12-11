import { Injectable, Injector } from '@angular/core';
import { PointDto } from '@trailence/model/dto/point';
import { GEOLOCATION_MAX_AGE, GEOLOCATION_TIMEOUT, GeolocationState, AbstractGeolocationService } from '@trailence/services/geolocation/geolocation.interface';
import { registerPlugin } from '@capacitor/core';
import { BehaviorSubject } from 'rxjs';
import { getLogger } from '@trailence/utils/console';
import { I18nService } from '@trailence/services/i18n/i18n.service';

const logger = getLogger('geolocation.service');

interface WatcherOptions {
    backgroundMessage?: string;
    backgroundTitle?: string;
    requestPermissions?: boolean;
    stale?: boolean;
    distanceFilter?: number;
}

interface Location {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude: number | null;
    altitudeAccuracy: number | null;
    simulated: boolean;
    bearing: number | null;
    speed: number | null;
    time: number | null;
}

interface CallbackError extends Error {
    code?: string;
}

interface PermissionStatus {
    location: PermissionState;
    coarseLocation: PermissionState;
}
type GeolocationPermissionType = 'location' | 'coarseLocation';
interface GeolocationPluginPermissions {
    permissions: GeolocationPermissionType[];
}

interface BackgroundGeolocationPlugin {
    addWatcher(
        options: WatcherOptions,
        callback: (
            position?: Location,
            error?: CallbackError
        ) => void
    ): Promise<string>;
    removeWatcher(options: {
        id: string
    }): Promise<void>;
    openSettings(): Promise<void>;
    checkPermissions(): Promise<PermissionStatus>;
    requestPermissions(permissions?: GeolocationPluginPermissions): Promise<PermissionStatus>;
    getCurrentPosition(options: PositionOptions): Promise<Location>;
}


const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

@Injectable({
  providedIn: 'root'
})
export class GeolocationService extends AbstractGeolocationService {

  private readonly _waitingForGps$ = new BehaviorSubject<boolean>(false);
  private readonly _lastKnownPosition$ = new BehaviorSubject<{position: PointDto, timestamp: number} | undefined>(undefined);
  private readonly _watched$ = new BehaviorSubject<PointDto | undefined>(undefined);

  private watchBackgroundId?: string;
  private readonly watchListeners: ({listener: (position: PointDto) => void, onerror?: (error: any) => void})[] = [];

  private readonly options: PositionOptions = {
    enableHighAccuracy: true,
    maximumAge: GEOLOCATION_MAX_AGE,
    timeout: GEOLOCATION_TIMEOUT
  }

  constructor(
    injector: Injector,
  ) {
    super(injector);
  }

  public readonly isNative = true;
  public get waitingForGps$() { return this._waitingForGps$; }
  public get waitingForGps() { return this._waitingForGps$.value; }
  public get lastKnownPosition$() { return this._lastKnownPosition$; }
  public get lastKnownPosition() { return this._lastKnownPosition$.value; }
  public get watched$() { return this._watched$; }

  public getState(): Promise<GeolocationState> {
    return BackgroundGeolocation.checkPermissions()
    .then(result => this.handlePermissions(result))
    .catch(error => {
      logger.error('checkPermissions error', error);
      return Promise.resolve(GeolocationState.DISABLED);
    })
  }

  override canRequestPermission(): boolean {
    return true;
  }

  override requestPermissions(): Promise<boolean> {
    return BackgroundGeolocation.requestPermissions().then(r => r.location === 'granted');
  }

  private handlePermissions(status: PermissionStatus): Promise<GeolocationState> {
    logger.info('checkPermissions status', status);
    if (status.location === 'prompt') {
      return new Promise((resolve, reject) => {
        const i18n = this.injector.get(I18nService);
        void import('@ionic/angular/alert-controller')
        .then(module => this.injector.get(module.AlertController))
        .then(alertController => alertController.create({
          header: i18n.texts.trace_recorder.disclosure_popup.title,
          message: i18n.texts.trace_recorder.disclosure_popup.message,
          buttons: [
            {
              text: i18n.texts.trace_recorder.disclosure_popup.button_turnon,
              role: 'success',
              handler: () => {
                alertController.dismiss(true, 'success');
              }
            }, {
              text: i18n.texts.buttons.cancel,
              role: 'cancel'
            }
          ]
        }))
        .then(a => {
          void a.onDidDismiss().then(result => {
            if (result.role === 'success') {
              BackgroundGeolocation.requestPermissions().then(r => this.handlePermissions(r).then(resolve).catch(reject)).catch(reject);
            } else {
              reject();
            }
          });
          void a.present();
        });
      });
    } else if (status.location === 'granted') {
      return Promise.resolve(GeolocationState.ENABLED);
    } else {
      return Promise.resolve(GeolocationState.DENIED);
    }
  }

  public getCurrentPosition(): Promise<PointDto> {
    return BackgroundGeolocation.getCurrentPosition(this.options).then(p => this.backgroundLocationToPointDto(p))
  }

  public watchPosition(
    notifMessage: string,
    listener: (position: PointDto) => void,
    onerror?: (error: any) => void
  ): void {
    this._waitingForGps$.next(true);
    this.getCurrentPosition()
    .then(pos => {
      this._waitingForGps$.next(false);
      listener(pos);
    })
    .catch(e => {
      logger.info('Geolocation error', e);
      if (onerror) onerror(e);
    });
    this.watchListeners.push({listener, onerror});
    if (!this.watchBackgroundId) {
      BackgroundGeolocation.addWatcher({
        backgroundMessage: '',
        backgroundTitle: notifMessage,
        distanceFilter: 1,
      }, (position, err) => {
        logger.info('background watcher', position, err);
        if (position) {
          this.emitPosition(position);
        } else if (err) {
          this.emitError(err);
        }
      })
      .then(id => this.watchBackgroundId = id);
    }
  }

  public stopWatching(listener: (position: PointDto) => void): void {
    const index = this.watchListeners.findIndex(l => l.listener === listener);
    if (index >= 0) {
      this.watchListeners.splice(index, 1);
      if (this.watchListeners.length === 0) {
        BackgroundGeolocation.removeWatcher({id: this.watchBackgroundId!}).then();
        this.watchBackgroundId = undefined;
        this._waitingForGps$.next(false);
        this._watched$.next(undefined);
      }
    }
  }

  private backgroundLocationToPointDto(position: Location): PointDto {
    const dto = {
      l: position.latitude,
      n: position.longitude,
      e: position.altitude === null ? undefined : position.altitude,
      t: position.time === null ? undefined : position.time,
      pa: position.accuracy,
      ea: position.altitudeAccuracy === null ? undefined : position.altitudeAccuracy,
      h: position.bearing === null ? undefined : position.bearing,
      s: position.speed === null ? undefined : position.speed,
    };
    this._lastKnownPosition$.next({position: dto, timestamp: Date.now()});
    return dto;
  }

  private emitPosition(position: Location): void {
    this._waitingForGps$.next(false);
    const dto = this.backgroundLocationToPointDto(position);
    this._watched$.next(dto);
    for (const l of this.watchListeners)
      l.listener(dto);
  }

  private emitError(err: any): void {
    logger.info('Geolocation error', err);
    this._waitingForGps$.next(true);
    for (const l of this.watchListeners)
      if (l.onerror) l.onerror(err);
  }

}
