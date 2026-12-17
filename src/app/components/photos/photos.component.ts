import { ChangeDetectorRef, Component, EventEmitter, Injector, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { BehaviorSubject, combineLatest, firstValueFrom, map, Observable, of, switchMap, tap } from 'rxjs';
import { Photo } from '@trailence/model/photo';
import { MAX_TIME_DIFF_TO_POSITION_PHOTO_BY_DATE, PhotoService } from '@trailence/services/database/photo.service';
import { FileService } from '@trailence/services/file/file.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { Progress, ProgressService } from '@trailence/services/progress/progress.service';
import { PhotoComponent } from '../photo/photo.component';
import { Subscriptions } from '@trailence/utils/rxjs/subscription-utils';
import { AuthService } from '@trailence/services/auth/auth.service';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { CompositeOnDone } from '@trailence/utils/callback-utils';
import { ErrorService } from '@trailence/services/progress/error.service';
import { TranslatedString } from '@trailence/services/i18n/i18n-string';
import { TrackService } from '@trailence/services/database/track.service';
import { TrackUtils } from '@trailence/utils/track-utils';
import { Track } from '@trailence/model/track';
import { Trail } from '@trailence/model/trail';
import { TraceRecorderService } from '@trailence/services/trace-recorder/trace-recorder.service';
import { CameraService } from '@trailence/services/camera/camera.service';
import { NgClass, NgStyle } from '@angular/common';
import { BinaryContent } from '@trailence/utils/binary-content';
import { WorkerService } from '@trailence/worker/web-app';
import { ConcurrentPromises } from '@trailence/utils/concurrency';
import { SHARED_OWNER_PREFIX } from '@trailence/model/dto/trail-collection';
import { getLogger } from '@trailence/utils/console';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';

const logger = getLogger('photos.component');

interface PhotoWithInfo {
  photo: Photo;
  selected: boolean;
  editing: string | null;
  blobSize: number | undefined;
  positionOnMap: boolean;
}

@Component({
  selector: 'app-photos',
  templateUrl: './photos.component.html',
  styleUrls: ['./photos.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonCheckbox, IonButtons, IonFooter, IonButton, IonLabel, IonIcon, IonToolbar, IonTextarea, IonSegment, IonSegmentButton,
    PhotoComponent,
    NgClass, NgStyle,
  ]
})
export class PhotosComponent  implements OnInit, OnChanges, OnDestroy {

  @Input() trails$!: Observable<Trail | null>[];
  @Output() positionOnMapRequested = new EventEmitter<Photo>();

  loaded = false;
  photos: PhotoWithInfo[] = [];

  maxWidth!: number;
  maxHeight!: number;
  width!: number;
  height!: number;
  canEdit = false;
  canAdd = false;
  canPositionOnMap = false;
  nbSelected = 0;
  sliderIndex = 0;
  metaColumns!: string;

  tabs: string[] = [];
  trails: Trail[] = [];
  activeTrail$ = new BehaviorSubject<Trail | null>(null);
  tabIndex = 0;

  canTakePhoto = false;
  deviceCanTakePhoto?: boolean;

  private readonly subscriptions: Subscriptions = new Subscriptions();

  @ViewChild('descriptionEditor') descriptionEditor?: IonTextarea;

  constructor(
    public i18n: I18nService,
    private readonly photoService: PhotoService,
    private readonly fileService: FileService,
    private readonly progressService: ProgressService,
    private readonly browser: BrowserService,
    private readonly auth: AuthService,
    private readonly changesDetector: ChangeDetectorRef,
    private readonly errorService: ErrorService,
    private readonly trackService: TrackService,
    private readonly traceRecorder: TraceRecorderService,
    private readonly cameraService: CameraService,
    private readonly injector: Injector,
  ) {
    this.updateSize(browser);
    this.subscriptions.add(browser.resize$.subscribe(() => this.updateSize(browser)));
  }

  private updateSize(browser: BrowserService): void {
    this.width = browser.width;
    this.height = browser.height;
    this.maxWidth = this.width > 500 ? Math.min(Math.floor(this.width * 0.9) - 20, 250) : this.width - 30 - (16 /* padding */ + 5 /* margin-right */);
    this.maxHeight = Math.min(Math.floor(this.height * 0.4) - 50, 300);
    this.metaColumns = this.maxWidth >= 250 ? 'two-columns' : 'one-column';
  }

  ngOnInit() {
    this.subscriptions.add(
      this.auth.userChanged$.pipe(
        switchMap(auth => combineLatest(this.trails$).pipe(
          tap(() => this.loaded = false),
          switchMap(trails => {
            this.trails = trails.filter(t => !!t);
            if (this.activeTrail$.value !== null)
              this.activeTrail$.next(this.trails.find(t => t.owner === this.activeTrail$.value?.owner && t.uuid === this.activeTrail$.value?.uuid) ?? null);
            if (this.activeTrail$.value === null && this.trails.length > 0) this.activeTrail$.next(this.trails[0]);
            this.tabs = this.trails.map(t => {
              if (t === this.traceRecorder.current?.trail) return this.i18n.texts.trace_recorder.notif_message;
              return t.name;
            });
            return this.activeTrail$;
          }),
          switchMap(t => {
            this.tabIndex = t ? this.trails.indexOf(t) : 0;
            if (!t) return of({photos: [], track: null, trail: null, canEdit: false, canAdd: false});
            const photos = t === this.traceRecorder.current?.trail ? this.traceRecorder.current.photos$ : this.photoService.getTrailPhotos$(t);
            const track = this.trackService.getFullTrack$(t.currentTrackUuid, t.owner).pipe(
              map(track => ({
                track,
                canEdit: t.fromModeration || auth?.email === t.owner || t.owner.startsWith(SHARED_OWNER_PREFIX),
                canAdd: auth?.email === t.owner || t.owner.startsWith(SHARED_OWNER_PREFIX)
              })),
            );
            return combineLatest([photos, track]).pipe(map(result => ({photos: result[0], track: result[1].track, trail: t, canEdit: result[1].canEdit, canAdd: result[1].canAdd})));
          }),
        )),
      ).subscribe(result => {
        if (this.activeTrail$.value === this.traceRecorder.current?.trail) {
          if (this.deviceCanTakePhoto === undefined) {
            void this.cameraService.canTakePhoto().then(result => {
              this.deviceCanTakePhoto = result;
              if (this.activeTrail$.value === this.traceRecorder.current?.trail && this.deviceCanTakePhoto) {
                this.canTakePhoto = true;
                this.changesDetector.detectChanges();
              }
            });
          } else {
            this.canTakePhoto = this.deviceCanTakePhoto;
          }
        }
        this.canEdit = result.canEdit;
        this.canAdd = result.canAdd;
        this.canPositionOnMap = this.canEdit && !this.traceRecorder.current;
        result.photos.sort((p1, p2) => p1.index - p2.index);
        this.photos = result.photos.map(p => {
          return {
            photo: p,
            selected: this.photos?.find(prev => prev.photo.owner === p.owner && prev.photo.uuid === p.uuid)?.selected ?? false,
            editing: this.photos?.find(prev => prev.photo.owner === p.owner && prev.photo.uuid === p.uuid)?.editing ?? null,
            blobSize: this.photos?.find(prev => prev.photo.owner === p.owner && prev.photo.uuid === p.uuid)?.blobSize,
            positionOnMap: !!this.getPhotoPosition(p, result.track, result.trail),
          } as PhotoWithInfo;
        });
        this.nbSelected = this.photos.reduce((p, pi) => p + (pi.selected ? 1 : 0), 0);
        this.loaded = true;
        this.changesDetector.detectChanges();
      })
    );
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.updateSize(this.browser);
  }

  private readonly _dateToPosCache = new Map<number, L.LatLngLiteral | null>();
  private getPhotoPosition(photo: Photo, track: Track | null, trail: Trail | null): L.LatLngLiteral | undefined {
    let pos: L.LatLngLiteral | undefined = undefined;
    if (photo.latitude !== undefined && photo.longitude !== undefined) {
      pos = {lat: photo.latitude, lng: photo.longitude};
      if (!track) return pos;
      const ref = TrackUtils.findClosestPointInTrack(pos, track, 100);
      if (ref) return track.segments[ref.segmentIndex].points[ref.pointIndex].pos;
    }
    if (photo.dateTaken !== undefined) {
      let timestamp = photo.dateTaken;
      if (photo.dateTakenTzOffset !== undefined) timestamp += photo.dateTakenTzOffset * 60000;
      let point: L.LatLngLiteral | null | undefined = this._dateToPosCache.get(timestamp);
      if (point === undefined && track) {
        let closest = TrackUtils.findClosestPointForTime(track, timestamp, MAX_TIME_DIFF_TO_POSITION_PHOTO_BY_DATE);
        if (!closest && trail?.dateTzOffset) closest = TrackUtils.findClosestPointForTime(track, timestamp, MAX_TIME_DIFF_TO_POSITION_PHOTO_BY_DATE, trail.dateTzOffset);
        point = closest ? {lat: closest.pos.lat, lng: closest.pos.lng} : null;
        this._dateToPosCache.set(timestamp, point);
      }
      return point ?? pos;
    }
    return pos;
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  setTab(value: any) {
    const index = value as number;
    if (this.tabIndex === index) return;
    this.tabIndex = index;
    this.activeTrail$.next(this.trails[index]);
  }

  setBlobSize(p: PhotoWithInfo, size: number): void {
    p.blobSize = size;
    this.changesDetector.detectChanges();
  }

  setSelected(p: PhotoWithInfo, selected: boolean): void {
    if (p.selected === selected) return;
    p.selected = selected;
    if (selected) this.nbSelected++; else this.nbSelected--;
    this.changesDetector.detectChanges();
  }

  setAllSelected(selected: boolean): void {
    for (const p of this.photos) p.selected = selected;
    if (selected) this.nbSelected = this.photos.length; else this.nbSelected = 0;
    this.changesDetector.detectChanges();
  }

  positionOnMap(photo: Photo): void {
    this.positionOnMapRequested.emit(photo);
  }

  clearPosition(photo: PhotoWithInfo): void {
    if (!photo.positionOnMap) {
      this.photoService.update(photo.photo, p => { p.latitude = undefined; p.longitude = undefined; });
      return;
    }
    void import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController).create({
      header: this.i18n.texts.pages.photos_popup.position.clear_title,
      message: this.i18n.texts.pages.photos_popup.position.clear_message,
      buttons: [
        {
          text: this.i18n.texts.buttons.confirm,
          role: 'danger',
          handler: () => {
            void this.injector.get(m.AlertController).dismiss();
            this.photoService.update(photo.photo, p => {
              if (p.latitude !== undefined && p.longitude !== undefined) {
                p.latitude = undefined;
                p.longitude = undefined;
              } else {
                p.dateTaken = undefined;
                p.dateTakenTzOffset = undefined;
              }
            });
          }
        }, {
          text: this.i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    }))
    .then(a => a.present());
  }

  addPhotos(withCamera: boolean): void {
    const trail = this.activeTrail$.value;
    if (!trail) return;
    if (withCamera && trail === this.traceRecorder.current?.trail) {
      this.traceRecorder.takePhoto();
      return;
    }
    let photoIndex = this.photos.length + 1;
    const worker = this.injector.get(WorkerService);
    const concurrency = new ConcurrentPromises(worker.maxWorkers);
    const processErrors: any[] = [];
    this.fileService.openFileDialog({
      types: [
        {
          mime: 'image/jpeg',
          extensions: ['jpg', 'jpeg']
        },
        {
          mime: 'image/png',
          extensions: ['png']
        }
      ],
      multiple: true,
      description: this.i18n.texts.pages.photos_popup.importing,
      onstartreading: (nbFiles: number) => {
        if (this.photos.length + nbFiles > 25) {
          return Promise.reject(new Error(new TranslatedString('quota_reached.photos_max_by_trail', [this.photos.length, 25, nbFiles]).translate(this.i18n)));
        }
        const quota = this.photoService.getQuota();
        if (quota.current + nbFiles > quota.max)
          return Promise.reject(new Error(new TranslatedString('quota_reached.photos_max', [quota.max, quota.current, nbFiles]).translate(this.i18n)));
        const progress = this.progressService.create(this.i18n.texts.pages.photos_popup.importing, nbFiles);
        progress.subTitle = '0/' + nbFiles;
        return Promise.resolve(progress);
      },
      onfileread: (index: number, nbFiles: number, progress: Progress, filename: string, file: ArrayBuffer) => {
        const op = () => {
          const promise = trail === this.traceRecorder.current?.trail ?
            this.traceRecorder.addPhoto(new BinaryContent(file)) :
            firstValueFrom(this.photoService.addPhoto(trail.owner, trail.uuid, filename, photoIndex++, file));
          return promise
          .catch(e => {
            processErrors.push(e);
          })
          .then(() => {
            progress.subTitle = '' + (index + 1) + '/' + nbFiles;
            progress.addWorkDone(1);
            return true;
          });
        };
        return concurrency.launchOrWait(op, () => true);
      },
      ondone: (progress: Progress | undefined, result: boolean[], errors: any[]) => {
        void concurrency.waitAll().then(() => {
          progress?.done();
          errors.push(...processErrors);
          if (errors.length > 0) {
            logger.error('Errors reading photos', errors);
            this.errorService.addErrors(errors);
          };
        });
      }
    })
  }

  deleteSelected(): void {
    const photos = this.getSelection();
    const trail = this.activeTrail$.value;
    if (trail === this.traceRecorder.current?.trail) {
      for (const photo of photos) this.traceRecorder.deletePhoto(photo.uuid);
      return;
    }
    const progress = this.progressService.create(this.i18n.texts.pages.photos_popup.deleting, photos.length);
    const done = new CompositeOnDone(() => progress.done());
    for (const p of photos) this.photoService.delete(p, done.add(() => progress.addWorkDone(1)));
    done.start();
  }

  moveBack(index: number): void {
    const photo = this.photos.splice(index, 1)[0];
    const previous = this.photos[index - 1];
    this.photos.splice(index - 1, 0, photo);
    const newIndex = --photo.photo.index;
    previous.photo.index = newIndex + 1;
    const trail = this.activeTrail$.value;
    if (trail === this.traceRecorder.current?.trail) {
      this.traceRecorder.current?.photos$.next(this.traceRecorder.current?.photos$.value);
      return;
    }
    this.photoService.update(photo.photo, p => p.index = newIndex);
    this.photoService.update(previous.photo, p => p.index = newIndex + 1);
  }

  moveForward(index: number): void {
    this.moveBack(index + 1);
  }

  toggleCover(photo: Photo): void {
    const trail = this.activeTrail$.value;
    if (!trail) return;
    if (trail === this.traceRecorder.current?.trail) {
      const photos = this.traceRecorder.current?.photos$.value;
      if (!photos) return;
      const newCover = photos.find(p => p.uuid === photo.uuid);
      if (!newCover) return;
      const currentCover = photos.find(p => p.isCover === true);
      if (currentCover) currentCover.isCover = false;
      newCover.isCover = true;
      this.traceRecorder.current.photos$.next(photos);
      return;
    }
    if (photo.isCover) {
      photo.isCover = false;
      this.photoService.update(photo, p => p.isCover = false);
    } else {
      this.photoService.setCover(trail, photo);
      photo.isCover = true;
    }
    this.changesDetector.detectChanges();
  }

  private getSelection(): Photo[] {
    return this.photos.filter(p => p.selected).map(p => p.photo);
  }

  openSlider(index: number): void {
    void this.photoService.openSliderPopup(this.photos.map(p => p.photo), index);
  }

  editDescription(photo: PhotoWithInfo): void {
    if (!this.canEdit) return;
    photo.editing = photo.photo.description;
    this.changesDetector.detectChanges();
    setTimeout(() => {
      if (this.descriptionEditor) void this.descriptionEditor.setFocus();
    }, 0);
  }

  descriptionChanging(photo: PhotoWithInfo, text: string | null | undefined): void {
    photo.editing = text ?? null;
  }

  descriptionChanged(photo: PhotoWithInfo, text: string | null | undefined): void {
    if (!photo.editing || !text) return;
    if (photo.photo.description !== text) {
      photo.photo.description = text;
      this.photoService.update(photo.photo, p => p.description = text);
    }
    this.exitEditDescription(photo);
  }

  exitEditDescription(photo: PhotoWithInfo): void {
    if (photo.editing === null) return;
    photo.editing = null;
    this.changesDetector.detectChanges();
  }

  editPhoto(photo: Photo): void {
    void import('../photo-editor/photo-editor.component').then(m => m.openEditor(this.injector, photo));
  }

}
