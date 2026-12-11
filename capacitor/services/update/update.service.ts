import { Injectable, Injector } from '@angular/core';
import { APK_PATH, AppDownload } from '@trailence/services/update/common';
import { BehaviorSubject, catchError, first, map, Observable, of, switchMap } from 'rxjs';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { trailenceAppVersionCode } from '@trailence/trailence-version';
import { NetworkService } from '@trailence/services/network/network.service';
import Trailence from '../trailence.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { ProgressService } from '@trailence/services/progress/progress.service';
import { ErrorService } from '@trailence/services/progress/error.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { debounceTimeExtended } from '@trailence/utils/rxjs/debounce-time-extended';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('update.service');

@Injectable({providedIn: 'root'})
export class UpdateService {

  public availableDownload$ = new BehaviorSubject<AppDownload | undefined>(undefined);

  constructor(
    private readonly http: HttpService,
    private readonly network: NetworkService,
    private readonly injector: Injector,
  ) {
    this.init();
  }

  private init(): void {
    void import('@ionic/angular/platform')
    .then(m => this.injector.get(m.Platform))
    .then(platform => {
      if (platform.is('android')) this.checkApkUpdate();
    });
  }

  private failures = 0;

  private checkApkUpdate(): void {
    this.network.server$.pipe(
      debounceTimeExtended(0, 120000, 10, () => this.failures < 3),
      switchMap(connected => !connected ? of(null) : this.checkApk()),
      filterDefined(),
      first(),
    ).subscribe(available => {
      if (available) {
        this.availableDownload$.next({
          icon: 'android',
          i18nText: 'update_android',
          badge: '⟳',
          launch: () => { void this.displayUpdate(); },
        });
      }
    });
  }

  private checkApk(): Observable<boolean | null> {
    logger.info('Check APK version, previous failures: ' + this.failures);
    return this.http.get(environment.baseUrl + '/assets/apk/metadata.json').pipe(
      map((metadata: any) => {
        logger.info('Check APK version response', metadata);
        if (Array.isArray(metadata?.elements) && metadata.elements[0].versionCode && metadata.elements[0].versionCode > trailenceAppVersionCode) {
          this.failures = 0;
          return true;
        }
        return false;
      }),
      catchError(() => {
        this.failures++;
        logger.info('Check APK version failed: ' + this.failures);
        return of(null);
      })
    );
  }

  private async displayUpdate() {
    const modules = await Promise.all([
      import('@trailence/components/updates/release-notes-popup/release-notes-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].ReleaseNotesPopup,
      componentProps: { sinceVersion: trailenceAppVersionCode, type: 'available' },
      cssClass: 'small-modal',
    });
    await modal.present();
  }

  public async downloadAndUpdate() {
    const canInstall = await Trailence.canInstallUpdate({});
    if (canInstall.allowed) {
      this.launchDownloadAndUpdate();
      return;
    }
    const allowed = await Trailence.requestInstallPermission({});
    if (allowed.allowed) {
      this.launchDownloadAndUpdate();
      return;
    }
    const i18n = this.injector.get(I18nService);
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: i18n.texts.update.update_android,
      message: i18n.texts.update.not_allowed,
      buttons: [
        {
          text: i18n.texts.update.download_manually,
          role: 'confirm',
          handler: () => {
            void Trailence.downloadUsingBrowser({url: environment.baseUrl + APK_PATH});
            void alertController.dismiss();
          }
        }, {
          text: i18n.texts.buttons.cancel,
          role: 'cancel',
          handler: () => {
            void alertController.dismiss();
          }
        }
      ]
    });
    await alert.present();
  }

  private launchDownloadAndUpdate() {
    const i18n = this.injector.get(I18nService);
    const progress = this.injector.get(ProgressService).create(i18n.texts.update.updating, 101);
    progress.subTitle = i18n.texts.update.downloading;
    Trailence.downloadAndInstall({url: environment.baseUrl + APK_PATH}, status => {
      if (status.done) {
        progress.done();
      } else if (status.error) {
        progress.done();
        this.injector.get(ErrorService).addError(status.error);
      } else {
        if (status.i18n)
          progress.subTitle = i18n.texts.update[status.i18n];
        if (status.progress)
          progress.workDone = status.progress;
      }
    });
  }

}
