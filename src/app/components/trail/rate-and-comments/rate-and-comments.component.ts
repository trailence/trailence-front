import { ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges, ChangeDetectionStrategy } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { Feedback, FeedbackService } from '@trailence/services/feedback/feedback.service';
import { FetchSourceTrailComment, TrailInfo } from '@trailence/services/fetch-source/fetch-source.interfaces';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { RateComponent } from './rate/rate.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { ProgressBarComponent } from '../../progress-bar/progress-bar.component';
import { AuthService } from '@trailence/services/auth/auth.service';
import { FeedbackComponent } from './feedback/feedback.component';
import { combineLatest, EMPTY, first, Subscription, switchMap } from 'rxjs';
import { NetworkService } from '@trailence/services/network/network.service';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { ModalController } from '@ionic/angular/modal-controller';
import { IonSpinner } from '@ionic/angular/ion-spinner';

@Component({
  selector: 'app-rate-and-comments',
  templateUrl: './rate-and-comments.component.html',
  styleUrl: './rate-and-comments.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonSpinner, IonButton, IonCheckbox,
    RateComponent,
    I18nPipe,
    ProgressBarComponent,
    FeedbackComponent,
  ]
})
export class RateAndCommentsComponent implements OnChanges, OnDestroy {

  @Input() trail?: Trail;

  info?: TrailInfo;
  feedbacks?: Feedback[];
  externalComments?: FetchSourceTrailComment[];
  myRate: number | null | undefined = undefined;
  lastPage = true;
  loadingComments = false;
  filterRate?: number;
  authenticated = false;
  connected = false;
  hasFollowedThisTrail = false;
  showFollowedThisTrail = true;

  private myRateSubscription?: Subscription;

  constructor(
    public readonly i18n: I18nService,
    private readonly fetchService: FetchSourceService,
    private readonly feedbackService: FeedbackService,
    private readonly modalController: ModalController,
    private readonly authService: AuthService,
    private readonly networkService: NetworkService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['trail']) {
      this.myRate = undefined;
      this.myRateSubscription?.unsubscribe();
      this.myRateSubscription = undefined;
      if (this.trail) {
        this.myRateSubscription =
          combineLatest([this.authService.userChanged$, this.networkService.server$]).pipe(
            switchMap(([auth, connected]) => {
              this.authenticated = !!auth && !auth.isAnonymous;
              this.connected = !!connected;
              if (this.authenticated && this.connected && this.trail?.owner === 'trailence')
                return this.feedbackService.getMyFeedback(this.trail.uuid);
              return EMPTY;
            })
          ).subscribe(mine => {
            this.myRate = mine.rate ?? null;
            this.changeDetector.detectChanges();
          });
        this.refreshInfo();
        this.resetComments();
      }
    }
  }

  ngOnDestroy(): void {
    this.myRateSubscription?.unsubscribe();
  }

  private refreshInfo(): void {
    if (this.trail) {
      this.fetchService.getTrailInfo$(this.trail.owner, this.trail.uuid).subscribe(info => {
        this.info = info ?? undefined;
        this.changeDetector.detectChanges();
      });
    }
  }

  private resetComments(): void {
    this.feedbacks = undefined;
    this.externalComments = undefined;
    this.hasFollowedThisTrail = false;
    if (this.trail?.owner === 'trailence' && this.authService.auth && !this.authService.auth.isAnonymous) {
      this.filterRate = undefined;
      this.loadingComments = true;
      this.feedbackService.getFeedbacks(this.trail.uuid, 0, []).subscribe(list => {
        this.feedbacks = list;
        this.lastPage = list.length < 25;
        this.loadingComments = false;
        this.hasFollowedThisTrail = this.feedbacks?.some(f => !f.comment && f.rate === undefined);
        this.changeDetector.detectChanges();
      });
    }
    if (this.trail && this.trail.owner !== 'trailence' && !this.trail.owner.includes('@')) {
      this.fetchService.getPluginByOwner$(this.trail.owner).pipe(
        switchMap(plugin => plugin && this.trail ? plugin.fetchComments(this.trail.uuid, 0, 25) : EMPTY),
        first()
      ).subscribe(list => {
        this.externalComments = list;
        this.lastPage = list.length < 25;
        this.loadingComments = false;
        this.changeDetector.detectChanges();
      });
    }
  }

  feedbackChanged(before: Feedback, after: Feedback | null): void {
    if (after === null) {
      const index = this.feedbacks?.indexOf(before) ?? -1;
      if (index < 0) return;
      this.feedbacks!.splice(index, 1);
    }
    this.changeDetector.detectChanges();
  }

  setFilterRate(filter?: number): void {
    if (this.filterRate === filter || !this.trail || !this.authService.auth || !!this.authService.auth.isAnonymous) return;
    this.filterRate = filter;
    this.loadingComments = true;
    this.feedbackService.getFeedbacks(this.trail.uuid, 0, [], filter).subscribe(list => {
      this.feedbacks = list;
      this.lastPage = list.length < 25;
      this.loadingComments = false;
      this.changeDetector.detectChanges();
    });
  }

  setFilterHasFollowedThisTrail(value: boolean): void {
    this.showFollowedThisTrail = value;
    this.changeDetector.detectChanges();
  }

  loadMoreComments(): void {
    if (this.feedbacks) {
      const lastDate = this.feedbacks.at(-1)?.date ?? 0;
      const exclude = this.feedbacks.filter(f => f.date === lastDate).map(f => f.uuid);
      this.lastPage = true;
      this.loadingComments = true;
      this.changeDetector.detectChanges();
      this.feedbackService.getFeedbacks(this.trail!.uuid, lastDate, exclude, this.filterRate).subscribe(list => {
        this.feedbacks = [...(this.feedbacks ?? []), ...list];
        this.lastPage = list.length < 25;
        this.loadingComments = false;
        this.changeDetector.detectChanges();
      });
    } else if (this.externalComments) {
      this.lastPage = true;
      this.loadingComments = true;
      this.changeDetector.detectChanges();
      this.fetchService.getPluginByOwner$(this.trail!.owner).pipe(
        switchMap(plugin => plugin && this.trail && this.externalComments ? plugin.fetchComments(this.trail.uuid, this.externalComments.length, 25) : EMPTY),
        first()
      ).subscribe(list => {
        this.externalComments = [...(this.externalComments ?? []), ...list];
        this.lastPage = list.length < 25;
        this.loadingComments = false;
        this.changeDetector.detectChanges();
      });
    }
  }

  async openCommentModal() {
    if (!this.trail) return;
    const module = await import('./comment-modal/comment-modal.component');
    const modal = await this.modalController.create({
      component: module.CommentModal,
      componentProps: {
        trailUuid: this.trail.uuid,
        rate: this.myRate ?? undefined,
      }
    });
    await modal.present();
    const result = await modal.onDidDismiss();
    if (result.role !== 'cancel') {
      this.refreshInfo();
      this.resetComments();
    }
  }

}
