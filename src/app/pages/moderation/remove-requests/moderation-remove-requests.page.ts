import { ChangeDetectorRef, Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { ModerationService } from '@trailence/services/moderation/moderation.service';
import { from, map, of, switchMap } from 'rxjs';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { Trail } from '@trailence/model/trail';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('moderation-remove-requests.page');

@Component({
  templateUrl: './moderation-remove-requests.page.html',
  styleUrl: './moderation-remove-requests.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    HeaderComponent,
    IonSpinner, IonIcon, IonButton, IonCheckbox,
    RouterLink, FormsModule,
  ]
})
export class ModerationRemoveRequestsPage implements OnInit {

  loading = false;
  requests?: RemoveRequest[];

  constructor(
    public readonly i18n: I18nService,
    private readonly moderationService: ModerationService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly fetchSourceService: FetchSourceService,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.requests = undefined;
    this.moderationService.getRemoveRequests().pipe(
      switchMap(list => {
        if (list.length === 0) return of([]);
        return this.fetchSourceService.waitReady$().pipe(
          switchMap(() => from(this.fetchSourceService.getTrailence()?.getTrails(list.map(e => e.uuid)) ?? Promise.resolve([]))),
          map(trails => {
            return trails.map(t => {
              const request = list.find(r => r.uuid === t.uuid)!;
              return {trail: t, author: request.author, message: request.message} as RemoveRequest;
            });
          }),
        );
      })
    )
    .subscribe({
      next: list => {
        this.loading = false;
        this.requests = list;
        this.changeDetector.detectChanges();
      },
      error: e => {
        this.loading = false;
        logger.error('Error loading remove requests', e);
        this.changeDetector.detectChanges();
      },
    });
  }

  getSelection(): string[] {
    return this.requests?.filter(r => r.selected).map(r => r.trail.uuid) ?? [];
  }

  declineRequests(): void {
    this.loading = true;
    this.moderationService.declineRemoveRequests(this.getSelection()).subscribe({
      complete: () => this.load(),
      error: e => {
        logger.error('Error declining remove requests', e);
        this.loading = false;
      }
    });
  }

  acceptRequests(): void {
    this.moderationService.acceptRemoveRequests(this.getSelection()).subscribe({
      complete: () => this.load(),
      error: e => {
        logger.error('Error accepting remove requests', e);
        this.loading = false;
      }
    });
  }
}

interface RemoveRequest {
  trail: Trail;
  author: string;
  message: string;
  selected?: boolean;
}
