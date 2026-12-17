import { Injectable, Injector } from '@angular/core';
import Trailence from '@trailence/services/trailence.service';
import { AuthService } from '@trailence/services/auth/auth.service';
import { first } from 'rxjs';
import { Router } from '@angular/router';
import { ErrorService } from '@trailence/services/progress/error.service';
import { TrailCollection } from '@trailence/model/trail-collection';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { ProgressService } from '@trailence/services/progress/progress.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { TrailSourceType } from '@trailence/model/dto/trail';
import { Keyboard } from '@capacitor/keyboard';
import { getLogger } from '@trailence/utils/console';
import { Platform } from '@ionic/angular/platform';

const logger = getLogger('platform.service');

@Injectable({providedIn: 'root'})
export class PlatformService {

  constructor(
    private readonly platform: Platform,
    private readonly i18n: I18nService,
    private readonly injector: Injector,
  ) {
    this.listenToImportGpx();
    this.listenToOpenLink();
    this.listenToJoinLiveGroup();
    this.listenToStartAction();
    this.handleBackButton();
    this.handleKeyboard();
    this.disablePwaInstall();
  }

  private handleKeyboard(): void {
    if (!this.platform.is('android')) return;
    void Keyboard.addListener('keyboardDidShow', info => {
      logger.info('Keyboard shown', info);
      const height = info.keyboardHeight;
      if (height) {
        document.documentElement.style.setProperty('--keyboard-bottom-height', height + 'px');
        setTimeout(() => {
          document.activeElement?.scrollIntoView();
        }, 0);
      }
    });
    void Keyboard.addListener('keyboardWillHide', () => {
      logger.info('Keyboard hidden');
      document.documentElement.style.setProperty('--keyboard-bottom-height', '');
    });
  }

  private handleBackButton(): void {
    if (!this.platform.is('android')) return;
    this.platform.backButton.subscribeWithPriority(1, () => {
      void import('@ionic/angular/nav-controller').then(m => this.injector.get(m.NavController).pop())
      .then(popResult => {
        if (popResult) return;
        return import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController).create({
          header: this.i18n.texts.exit.title,
          message: this.i18n.texts.exit.message,
          buttons: [
            {
              text: this.i18n.texts.buttons.yes,
              role: 'success',
              handler: () => {
                void import('@trailence/services/trailence.service').then(t => t.default.exitApp({}));
              }
            }, {
              text: this.i18n.texts.buttons.no,
              role: 'cancel'
            }
          ]
        }))
        .then(a => a.present());
      })
    });
  }

  private disablePwaInstall(): void {
    globalThis.addEventListener('beforeinstallprompt', (e: Event) => {
      e.preventDefault();
    });
  }

  private listenToOpenLink(): void {
    Trailence.listenToOpenLink((message) => {
      if (message.link) {
        void this.injector.get(Router).navigateByUrl('/trail/link/' + message.link);
      }
    });
  }

  private listenToJoinLiveGroup(): void {
    Trailence.listenToJoinLiveGroup((message) => {
      if (message.slug) {
        void this.injector.get(Router).navigateByUrl('/live-group/join/' + message.slug);
      }
    });
  }

  private listenToStartAction(): void {
    Trailence.listenToStartAction((message) => {
      if (message.action) {
        switch (message.action) {
          case 'startRecording':
            void import('@trailence/services/trace-recorder/trace-recorder.service')
            .then(module => {
              const service = this.injector.get(module.TraceRecorderService);
              const trace = service.current;
              if (trace) {
                if (trace.followingTrailUuid) {
                  void this.injector.get(Router).navigateByUrl('/trail/' + trace.followingTrailOwner! + '/' + trace.followingTrailUuid);
                } else {
                  void this.injector.get(Router).navigateByUrl('/trail');
                }
              } else {
                void service.start().then(() => this.injector.get(Router).navigateByUrl('/trail'));
              }
            });
            break;
        }
      }
    });
  }

  private listenToImportGpx(): void {
    const files = new Map<number, {nbChunks: number, chunks: string[], filename?: string}>();
    Trailence.listenToImportedFiles((message) => {
      if (message.chunks !== undefined) {
        files.set(message.fileId, {nbChunks: message.chunks, chunks: new Array(message.chunks), filename: message.filename});
        logger.info('Start receiving new file from device with ' + message.chunks + ' chunks and name: ' + message.filename);
      } else if (message.chunkIndex !== undefined && message.data !== undefined) {
        const file = files.get(message.fileId);
        if (!file) {
          logger.error('Received a chunk of data from device for an unknown file id', message.fileId);
          return;
        }
        file.chunks[message.chunkIndex] = message.data;
        let done = true;
        for (const chunk of file.chunks) {
          if (chunk === undefined || chunk === null) {
            done = false;
            break;
          }
        }
        logger.info('new chunk of data received from device', message.fileId, message.chunkIndex, file.nbChunks);
        if (done) {
          logger.info('End on file from device', message.fileId);
          files.delete(message.fileId);
          this.importGpx(file.chunks, file.filename);
        }
      }
    });
  }

  private importGpx(chunks: string[], filename?: string): void {
    logger.info('Received GPX data to import from device');
    this.injector.get(AuthService).auth$.pipe(
      filterDefined(),
      first(),
    ).subscribe(() => {
      const binaryChunks = chunks.map(c => atob(c));
      let size = 0;
      for (const c of binaryChunks) size += c.length;
      const bytes = new Uint8Array(size);
      let pos = 0;
      for (const c of binaryChunks) {
        for (let i = 0; i < c.length; ++i)
          bytes[pos + i] = c.charCodeAt(i);
        pos += c.length;
      }
      const buffer = bytes.buffer;

      void Promise.all([
        import('@trailence/services/platform/import-gpx-popup.component'),
        import('@ionic/angular/modal-controller'),
      ]).then(modules => this.injector.get(modules[1].ModalController).create({
        component: modules[0].ImportGpxPopupComponent,
        backdropDismiss: false,
        componentProps: {
          filename,
          onDone: (collection: TrailCollection) => {
            const i18n = this.injector.get(I18nService);
            const progress = this.injector.get(ProgressService).create(i18n.texts.tools.importing, 1);
            void import('@trailence/services/functions/import')
            .then(importer => {
              Promise.all(importer.importGpx(this.injector, buffer, collection.getContentOwner(), collection.uuid, undefined, TrailSourceType.FILE_IMPORT, filename, Date.now()).map(i => i.allDone))
              .then(imported => {
                progress.done();
                return importer.finishImport(this.injector, imported, collection).then(
                  () => imported.length === 1 ? this.injector.get(Router).navigateByUrl('/trail/' + collection.getContentOwner() + '/' + imported[0].trailUuid) :
                                                this.injector.get(Router).navigateByUrl('/collection/' + collection.uuid)
                );
              })
              .catch(error => {
                this.injector.get(ErrorService).addError(error);
              });
            });
          }
        }
      }))
      .then(modal => modal.present());
    });
  }

}
