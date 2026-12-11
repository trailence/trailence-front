import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { ModalController } from '@ionic/angular/modal-controller';
import { TrailService } from '@trailence/services/database/trail.service';
import { collection$items } from '@trailence/utils/rxjs/collection$items';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { ProgressService } from '@trailence/services/progress/progress.service';
import { NetworkService } from '@trailence/services/network/network.service';
import { AuthService } from '@trailence/services/auth/auth.service';
import { TrackService } from '@trailence/services/database/track.service';
import { combineLatest, firstValueFrom } from 'rxjs';
import { PhotoService } from '@trailence/services/database/photo.service';
import { populateWayPointInfo } from '@trailence/services/fetch-source/fetch-source.interfaces';
import { AsyncPipe } from '@angular/common';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('fetch-source-popup');

@Component({
  selector: 'app-fetch-source-popup',
  templateUrl: './fetch-source-popup.component.html',
  styleUrls: [],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonHeader, IonToolbar, IonContent, IonTitle, IonLabel, IonFooter, IonButtons, IonButton, AsyncPipe]
})
export class FetchSourcePopupComponent implements OnInit {

  @Input() trails!: {trailUuid: string, source: string}[];

  trailsSources: {name: string, source: string}[] = [];

  constructor(
    public readonly i18n: I18nService,
    public readonly network: NetworkService,
    private readonly trailService: TrailService,
    private readonly fetchSourceService: FetchSourceService,
    private readonly progressService: ProgressService,
    private readonly modalController: ModalController,
    private readonly authService: AuthService,
    private readonly trackService: TrackService,
    private readonly photoService: PhotoService,
  ) { }

  ngOnInit(): void {
    this.trailService.getAll$().pipe(collection$items()).subscribe(
      trails => {
        this.trailsSources = [];
        for (const t of this.trails) {
          const trail = trails.find(tr => tr.uuid === t.trailUuid);
          if (trail) this.trailsSources.push({name: trail.name, source: this.fetchSourceService.getPluginByUrl(t.source)!.name });
        }
      }
    );
  }

  doImport(): void {
    const progress = this.progressService.create(this.i18n.texts.pages.import_from_sources.title, this.trails.length);
    const email = this.authService.email;
    if (!email) return;
    for (const t of this.trails) {
      const trail = this.trailService.getTrail(t.trailUuid, email);
      if (!trail) {
        progress.addWorkDone(1);
        continue;
      }
      void this.fetchSourceService.fetchTrailInfo(t.source).then(async info => {
        if (!info) return true;
        const updateDescription = info.description && info.description.trim().length > 0 && trail.description.trim().length === 0;
        const updateLocation = info.location && info.location.trim().length > 0 && trail.location.trim().length === 0;
        if (updateDescription || updateLocation) {
          await new Promise(resolve => this.trailService.doUpdate(trail, t => {
            if (updateDescription)
              t.description = info.description!.trim();
            if (updateLocation)
              t.location = info.location!.trim();
          }, () => resolve(true)));
        }
        if (info.wayPoints && info.wayPoints.length > 0) {
          const [track1, track2] = await firstValueFrom(combineLatest([this.trackService.getFullTrackReady$(trail.originalTrackUuid, email), this.trackService.getFullTrackReady$(trail.currentTrackUuid, email)]));
          let track1Updated = populateWayPointInfo(track1, info.wayPoints!);
          let track2Updated = track2.uuid === track1.uuid ? false : populateWayPointInfo(track2, info.wayPoints!);
          if (track1Updated) this.trackService.update(track1);
          if (track2Updated) this.trackService.update(track2);
        }
        if (info.photos && info.photos.length > 0) {
          let index = 100;
          for (const p of info.photos) {
            try {
              const response = await globalThis.fetch(p.url); // NOSONAR
              if (!response.ok) continue;
              const buffer = await response.arrayBuffer(); // NOSONAR
              await firstValueFrom(this.photoService.addPhoto(email, t.trailUuid, p.description ?? '', index++, buffer)); // NOSONAR
            } catch (e) {
              logger.error('Error fetching photo', e);
            }
          }
        }
        return true;
      }).catch(e => { logger.error(e); return true; }).then(() => progress.addWorkDone(1));
    }
  }

  close(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

}
