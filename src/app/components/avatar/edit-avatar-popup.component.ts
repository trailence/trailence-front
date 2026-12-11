import { ChangeDetectorRef, Component, Injector, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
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
import { map, of, switchMap } from 'rxjs';
import { AVATAR_MAX_SIZE, AVATAR_MIN_SIZE, AvatarService } from '@trailence/services/avatar/avatar.service';
import { FileService } from '@trailence/services/file/file.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { Subscriptions } from '@trailence/utils/rxjs/subscription-utils';
import { PhotoEditorComponent } from '../photo-editor/photo-editor.component';
import { BinaryContent } from '@trailence/utils/binary-content';
import { ErrorService } from '@trailence/services/progress/error.service';
import { WorkerService } from '@trailence/worker/web-app';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('edit-avatar-popup');

export async function openEditAvatarPopup(injector: Injector) {
  const modal = await injector.get(ModalController).create({
    component: EditAvatarPopup,
  });
  await modal.present();
}

@Component({
  templateUrl: './edit-avatar-popup.component.html',
  styleUrl: './edit-avatar-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonLabel, IonContent, IonFooter, IonButtons, IonButton, IonCheckbox, IonIcon,
    PhotoEditorComponent,
  ]
})
export class EditAvatarPopup implements OnDestroy, OnInit {

  blob?: Blob;
  fromBlob?: Blob;
  isPublic = false;
  blobUpdated = false;
  publicUpdated = false;
  isNewBlob = false;
  saving = false;

  private readonly subscriptions = new Subscriptions();
  private isInit = false;

  constructor(
    public readonly i18n: I18nService,
    private readonly avatarService: AvatarService,
    private readonly fileService: FileService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly modalController: ModalController,
    private readonly errorService: ErrorService,
    private readonly worker: WorkerService,
  ) {
    this.subscriptions.add(
      this.avatarService.getMyAvatarDto$().pipe(
        switchMap(dto => {
          if (dto?.hasPending)
            return this.avatarService.getMyPendingBlob$().pipe(map(blob => ({blob, isPublic: !!dto.pendingPublic})));
          if (dto?.hasAvatar)
            return this.avatarService.getMyCurrentBlob$().pipe(map(blob => ({blob, isPublic: !!dto.avatarPublic})));
          return of({blob: undefined, isPublic: false});
        })
      ).subscribe(result => {
        this.blob = result.blob;
        this.fromBlob = result.blob;
        this.isPublic = result.isPublic;
        this.publicUpdated = false;
        this.blobUpdated = false;
        if (this.isInit) this.refresh();
      })
    );
  }

  ngOnInit(): void {
    this.isInit = true;
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private refresh(): void {
    this.changeDetector.detectChanges();
  }

  setPublic(isPublic: boolean | null | undefined): void {
    if (isPublic === null || isPublic === undefined || this.isPublic === isPublic) return;
    this.isPublic = isPublic;
    this.publicUpdated = true;
    this.refresh();
  }

  onBlobChange(event: {blob: Blob, changed: boolean}): void {
    this.fromBlob = event.blob;
    this.blobUpdated = event.changed;
    this.extractCenter(event.blob)
      .then(small => this.blob = small)
      .catch(e => logger.error(e));
    this.refresh();
  }

  selectFile(): void {
    this.fileService.openFileDialog({
      description: this.i18n.texts.pages.edit_avatar.select_file,
      types: [
        {
          mime: 'image/jpeg',
          extensions: ['jpg', 'jpeg']
        },
        {
          mime: 'image/png',
          extensions: ['png']
        },
        {
          mime: 'image/gif',
          extensions: ['gif']
        }
      ],
      multiple: false,
      onstartreading: () => Promise.resolve(),
      onfileread: (index: number, nbFiles: number, fromStartReading: any, fileName: string, fileContent: ArrayBuffer) => {
        return this.worker.convertToJpeg(new Blob([fileContent]), 800, 800, 1, AVATAR_MIN_SIZE, AVATAR_MIN_SIZE)
          .then(p => {
            if (p.width > AVATAR_MAX_SIZE || p.height > AVATAR_MAX_SIZE)
              return this.extractCenter(p.blob).then(small => ({small, original: p}));
            return {small: p.blob, original: p};
          });
      },
      ondone: (fromStartReading: any, results: {small: Blob, original: {blob: Blob, width: number, height: number}}[], errors: any[]) => {
        if (results.length > 0) {
          this.fromBlob = results[0].original.blob;
          this.blob = results[0].small;
          this.blobUpdated = true;
          this.isNewBlob = true;
          this.refresh();
        }
      },
    });
  }

  private extractCenter(blob: Blob): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const img = document.createElement('IMG') as HTMLImageElement;
      const urlCreator = globalThis.URL || globalThis.webkitURL;
      img.onload = (e) => {
        try {
          const width = img.naturalWidth;
          const height = img.naturalHeight;
          const size = Math.min(width, height);
          const dx = width - size;
          const dy = height - size;

          const canvas = document.createElement('CANVAS') as HTMLCanvasElement;
          canvas.width = AVATAR_MAX_SIZE;
          canvas.height = AVATAR_MAX_SIZE;
          canvas.style.position = 'fixed';
          canvas.style.top = '-1000px';
          canvas.style.left = '-1000px';
          document.documentElement.appendChild(canvas);
          const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
          ctx.drawImage(img, dx / 2, dy / 2, width - dx, height - dy, 0, 0, AVATAR_MAX_SIZE, AVATAR_MAX_SIZE);
          urlCreator.revokeObjectURL(img.src);
          canvas.toBlob(
            b => {
              if (b) {
                if (!!b.arrayBuffer) { // NOSONAR
                  resolve(b);
                } else {
                  try {
                    const base64 = canvas.toDataURL('image/jpeg', 1);
                    BinaryContent.fromDataURL(base64).toBlob().then(b => resolve(b)).
                    catch(e => {
                      logger.warn('Error converting data URL to blob', e);
                      reject('Unable to generate JPEG');
                    });
                  } catch (e) {
                    logger.warn('Error converting blob to JPEG data URL', e);
                    reject('Unable to generate JPEG');
                  }
                }
                canvas.remove();
              } else {
                reject('Unable to generate JPEG');
              }
            },
            "image/jpeg",
            1
          )
        } catch (e) {
          logger.warn('Error converting photo', e);
          reject('Error converting photo');
        }
      };
      img.onerror = err => reject('Error loading photo');
      img.src = urlCreator.createObjectURL(blob);
    });
  }

  close(): void {
    void this.modalController.dismiss();
  }

  save(): void {
    this.saving = true;
    this.refresh();
    this.avatarService.save(this.blob!, this.isPublic).subscribe({
      next: () => {
        void this.modalController.dismiss();
      },
      error: e => {
        this.saving = false;
        this.refresh();
        this.errorService.addNetworkError(e, 'pages.edit_avatar.error_saving', []);
      }
    });
  }

}
