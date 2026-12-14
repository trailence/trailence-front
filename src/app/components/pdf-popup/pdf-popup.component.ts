import { ChangeDetectorRef, Component, EnvironmentInjector, Injector, Input, OnDestroy, OnInit, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { ModalController } from '@ionic/angular/modal-controller';
import { PdfModel, PdfOptions } from './generation/pdf-generator';
import { environment } from '@env/environment';
import { IdGenerator } from '@trailence/utils/component-utils';
import { FileService } from '@trailence/services/file/file.service';
import { BinaryContent } from '@trailence/utils/binary-content';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { FormsModule } from '@angular/forms';
import { NgStyle } from '@angular/common';
import { AuthService } from '@trailence/services/auth/auth.service';
import { TrailLinkService } from '@trailence/services/database/link.service';
import { Track } from '@trailence/model/track';
import { TrackService } from '@trailence/services/database/track.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { combineLatest, first, firstValueFrom, of } from 'rxjs';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { hasWaypointsContent } from './waypoints-utils';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { TypeUtils } from '@trailence/utils/type-utils';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { AvatarService } from '@trailence/services/avatar/avatar.service';
import { PhotoService } from '@trailence/services/database/photo.service';
import { Photo } from '@trailence/model/photo';
import { PhotosSliderComponent } from '../photos-slider/photos-slider.component';
import { computeWayPointsFromTrack, WayPointFromTrack } from '@trailence/utils/track-waypoints/waypoints-from-track';
import { AssetsService } from '@trailence/services/assets/assets.service';
import { assetsDependencies } from '@trailence/assets-dependencies';
import { getLogger } from '@trailence/utils/console';
import { ErrorService } from '@trailence/services/progress/error.service';

const logger = getLogger('pdf-popup');

export function openPdfPopup(injector: Injector, trail: Trail) {
  void injector.get(ModalController).create({
    component: PdfPopup,
    componentProps: {
      trail
    },
    cssClass: 'large-modal',
  }).then(m => m.present());
}

const KEY_LOCAL_STORAGE = 'trailence.pdf-options';

@Component({
  templateUrl: './pdf-popup.component.html',
  styleUrl: './pdf-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonHeader, IonToolbar, IonTitle, IonIcon, IonLabel, IonContent, IonFooter, IonButtons, IonButton, IonCheckbox, IonRadioGroup, IonRadio,
    FormsModule, NgStyle,
    PhotosSliderComponent,
]
})
export class PdfPopup implements OnInit, OnDestroy {

  @Input() trail!: Trail;

  pdfUrl?: string;
  blob?: Blob;
  generationPercent?: number;
  id = IdGenerator.generateId();

  qrCodeActivated = false;
  avatar?: Blob;
  options = this.loadPdfOptions();

  link?: string;

  availableModels = Object.keys(PdfModel);
  viewer: any = undefined;
  pdfTask: any = undefined;

  wayPoints: WayPointFromTrack[] = [];
  track?: Track;
  hasDescription = true;
  hasWayPoints = false;

  photos?: Photo[];
  photoIndex = 0;

  constructor(
    private readonly changeDetector: ChangeDetectorRef,
    private readonly injector: Injector,
    private readonly environmentInjector: EnvironmentInjector,
    public readonly i18n: I18nService,
    private readonly auth: AuthService,
    private readonly mapLayerService: MapLayersService,
    private readonly modalController: ModalController,
    private readonly avatarService: AvatarService,
    private readonly photoService: PhotoService,
  ) {}

  private loadPdfOptions(): PdfOptions {
    const s = localStorage.getItem(KEY_LOCAL_STORAGE);
    if (s) {
      try {
        const json = JSON.parse(s);
        this.qrCodeActivated = !!json.qrCode;
        const layer = (json.mapLayer ? this.mapLayerService.getLayerOrDefault('raster', json.mapLayer) : undefined) ?? this.mapLayerService.getDefaultLayer('raster');
        return {
          model: TypeUtils.valueToEnum(json.model, PdfModel) ?? PdfModel.BIG_MAP,
          includeDescription: !!json.includeDescription,
          includeWaypoints: !!json.includeWaypoints,
          includeElevation: !!json.includeElevation,
          includeAvatar: json.includeAvatar === 'small' ? 'small' : json.includeAvatar === 'large' ? 'large' : undefined,
          includePhoto: !!json.includePhoto,
          mapLayer: layer,
        }
      } catch (e) {
        logger.error('Cannot parse saved pdf options', e);
        // ignore
      }
    }
    return {
      model: PdfModel.BIG_MAP,
      includeDescription: true,
      includeWaypoints: true,
      includeElevation: true,
      includeAvatar: undefined,
      includePhoto: false,
      mapLayer: this.mapLayerService.getDefaultLayer('raster'),
    }
  }

  ngOnInit(): void {
    this.avatarService.getOneOfMyAvatarBlobReady$().pipe(first()).subscribe(a => this.avatar = a);
    if (this.trail.owner === 'trailence' && this.trail.source) {
      this.link = this.trail.source;
    } else {
      const trailLink = this.injector.get(TrailLinkService).getLinkForTrail(this.trail.owner, this.trail.uuid);
      if (trailLink) this.link = environment.baseUrl + '/trail/link/' + trailLink.link;
    }
    if (this.link && this.qrCodeActivated) this.options.qrCode = this.link;
    this.hasDescription = !!this.trail.description?.trim().length;
    if (!this.hasDescription) this.options.includeDescription = false;
    combineLatest([
      this.injector.get(TrackService).getFullTrack$(this.trail.currentTrackUuid, this.trail.owner).pipe(filterDefined(), first()),
      this.trail.owner.includes('@') ? of(undefined) : this.injector.get(FetchSourceService).getTrailInfo$(this.trail.owner, this.trail.uuid),
      this.photoService.getPhotosForTrailReady$(this.trail),
    ])
    .subscribe(([t, info, photos]) => {
      this.track = t;
      const preferences = this.injector.get(PreferencesService).preferences;
      this.wayPoints = computeWayPointsFromTrack(t);
      const userLang = preferences.lang;
      const sourceLang = info?.lang ?? userLang;
      this.hasWayPoints = hasWaypointsContent(this.wayPoints, sourceLang, userLang);
      if (!this.hasWayPoints) this.options.includeWaypoints = false;
      this.photos = photos.length > 0 ? photos : undefined;
      if (this.photos) {
        const cover = this.photos.findIndex(p => p.isCover);
        this.photoIndex = Math.max(0, cover);
      }
    });
    this.optionsChanged();
  }

  optionsValid(): boolean {
    return true;
  }

  optionsChanged(): void {
    if (this.optionsValid()) {
      localStorage.setItem(KEY_LOCAL_STORAGE, JSON.stringify({
        ...this.options,
        mapLayer: this.options.mapLayer.name,
        qrCode: !!this.options.qrCode,
      }))
      this.generate().catch(e => this.injector.get(ErrorService).addError(e));
    }
  }

  qrCodeChanged(checked: boolean): void {
    if (checked) {
      this.options.qrCode = this.link;
    } else {
      this.options.qrCode = undefined;
    }
    this.optionsChanged();
  }

  avatarCheckboxChanged(checked: boolean): void {
    if (!checked) { // NOSONAR
      this.options.includeAvatar = undefined;
      this.optionsChanged();
    } else if (!this.options.includeAvatar) {
      this.options.includeAvatar = 'small';
      this.optionsChanged();
    }
  }

  avatarSizeChanged(): void {
    this.optionsChanged();
  }

  photoIndexChanged(index: number): void {
    if (index === this.photoIndex) return;
    this.photoIndex = index;
    this.optionsChanged();
  }

  @ViewChild('photoSlider') photoSlider?: PhotosSliderComponent;
  previousPhoto(): void {
    this.photoSlider?.previous();
  }
  nextPhoto(): void {
    this.photoSlider?.next();
  }

  async selectLayer() {
    const module = await import('../map/tools/map-layer-selection/map-layer-selection.component');
    const modal = await this.modalController.create({
      component: module.MapLayerSelectionComponent,
      componentProps: {
        popup: true,
        initialSelection: [this.options.mapLayer.name],
        onSelectionChanged: (sel: string[]) => {
          if (sel.length === 1) {
            const newLayer = this.mapLayerService.getLayer(sel[0]);
            if (newLayer && newLayer !== this.options.mapLayer) {
              this.options.mapLayer = newLayer;
              this.optionsChanged();
            }
          }
        }
      }
    });
    await modal.present();
  }

  private generationCounter = 0;
  async generate() {
    const counter = ++this.generationCounter;

    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
    this.pdfUrl = undefined;
    this.blob = undefined;
    this.generationPercent = 0;
    if (this.pdfTask) this.pdfTask.destroy();
    this.pdfTask = undefined;
    this.changeDetector.detectChanges();
    const generatorModule = await import('./generation/pdf-generator');
    const progress = (pc: number) => {
      if (counter !== this.generationCounter) return;
      this.generationPercent = pc;
      this.changeDetector.detectChanges();
    };
    const options = {...this.options};
    if (!this.avatar) options.includeAvatar = undefined;
    let photo: ArrayBuffer | undefined;
    if (options.includePhoto) {
      if (!this.photos) {
        options.includePhoto = false;
      } else {
        const blob = await firstValueFrom(this.photoService.getFile$(this.photos[this.photoIndex]));
        photo = await blob.arrayBuffer();
      }
    }
    const blob = await generatorModule.PdfGenerator.generate(this.injector, this.environmentInjector, this.trail, this.track, this.wayPoints, this.avatar, photo, options, pc => {
      progress(pc * 0.8);
    });
    if (counter !== this.generationCounter) return;
    this.blob = blob;
    this.pdfUrl = URL.createObjectURL(this.blob);

    const assets = this.injector.get(AssetsService);
    await Promise.all([
      assets.loadJs(assetsDependencies['pdfjs'], 'module'),
      assets.loadCss(assetsDependencies['pdf-viewer-css']),
    ]);
    progress(85);
    (globalThis as any).pdfjsLib.GlobalWorkerOptions.workerSrc = environment.assetsUrl + '/' + assetsDependencies['pdfjs-worker'];
    await assets.loadJs(assetsDependencies['pdf-viewer'], 'module');
    progress(90);
    if (counter !== this.generationCounter) return;
    if (!(Promise as any)['try']) {
      (Promise as any)['try'] = (fn: any, ...args: any) => new Promise((res, rej) => {
        try { res(fn(...args)); } catch (e) { rej(e); }
      });
    }
    this.pdfTask = (globalThis as any).pdfjsLib.getDocument({url: this.pdfUrl});
    progress(95);
    const pdf = await this.pdfTask.promise;
    if (counter !== this.generationCounter) return;
    await this.displayPreview(pdf, counter);
    this.generationPercent = undefined;
    this.changeDetector.detectChanges();
  }

  private async displayPreview(pdf: any, counter: number) {
    if (counter !== this.generationCounter) return;
    if (this.viewer !== undefined) {
      this.viewer.setDocument(pdf);
      if (this.viewer.pagesCount === 0)
        await this.viewer.firstPagePromise;
      this.viewer.currentScaleValue = this.zooms[this.zoomIndex] / 100;
      return;
    }
    const container = document.getElementById('pdf-container-' + this.id);
    if (!container) {
      setTimeout(() => this.displayPreview(pdf, counter), 0);
      return;
    }
    const viewer = new (globalThis as any).pdfjsViewer.PDFViewer({
      container,
      eventBus: new (globalThis as any).pdfjsViewer.EventBus(),
    });
    viewer.setDocument(pdf);
    if (viewer.pagesCount === 0)
      await viewer.firstPagePromise;
    viewer.currentScaleValue = this.zooms[this.zoomIndex] / 100;
    this.viewer = viewer;
  }

  ngOnDestroy(): void {
    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
    if (this.pdfTask) this.pdfTask.destroy();
  }

  download(): void {
    void this.injector.get(FileService).saveBinaryData('trailence.pdf', new BinaryContent(this.blob!));
  }

  close(): void {
    void this.modalController.dismiss();
  }

  zooms = [25, 50, 75, 100, 150, 200, 300, 400, 500];
  zoomIndex = 3;
  zoomIn(): void {
    this.zoomIndex++;
    if (this.viewer) this.viewer.currentScaleValue = this.zooms[this.zoomIndex] / 100;
  }

  zoomOut(): void {
    this.zoomIndex--;
    if (this.viewer) this.viewer.currentScaleValue = this.zooms[this.zoomIndex] / 100;
  }

}
