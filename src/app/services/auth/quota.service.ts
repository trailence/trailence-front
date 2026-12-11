import { Injectable, Injector } from '@angular/core';
import { AuthService } from './auth.service';
import { BehaviorSubject, Observable } from 'rxjs';
import { UserQuotas } from './user-quotas';
import { I18nService } from '../i18n/i18n.service';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('quota.service');

@Injectable({providedIn: 'root'})
export class QuotaService {

  private readonly _quotas$ = new BehaviorSubject<UserQuotas | undefined>(undefined);

  constructor(
    private readonly auth: AuthService,
    private readonly injector: Injector,
  ) {
    auth.auth$.subscribe(a => this._quotas$.next(a?.quotas));
    this._quotas$.subscribe(q => logger.info('New quotas', this.quotaToString(q)));
  }

  private quotaToString(q: UserQuotas | undefined): string {
    if (!q) return '';
    return 'collections: ' + q.collectionsUsed + '/' + q.collectionsMax +
      ',trails: ' + q.trailsUsed + '/' + q.trailsMax +
      ',tracks: ' + q.tracksUsed + '/' + q.tracksMax + ' (' + q.tracksSizeUsed + '/' + q.tracksSizeMax + ')' +
      ',tags: ' + q.tagsUsed + '/' + q.tagsMax +
      ',trailtags: ' + q.trailTagsUsed + '/' + q.trailTagsMax +
      ',photos: ' + q.photosUsed + '/' + q.photosMax + ' (' + q.photosSizeUsed + '/' + q.photosSizeMax + ')' +
      ',shares: ' + q.sharesUsed + '/' + q.sharesMax;
  }

  public get quotas(): UserQuotas | undefined { return this._quotas$.value; }
  public get quotas$(): Observable<UserQuotas | undefined> { return this._quotas$; }

  public updateQuotas(updater: (quotas: UserQuotas) => void): void {
    const quotas = this.quotas;
    if (!quotas) return;
    updater(quotas);
    this.auth.quotasUpdated(quotas);
    this._quotas$.next(quotas);
  }

  public checkQuota(isReached: (quota: UserQuotas) => boolean, error: string): boolean {
    const q = this.quotas;
    if (!q) return true;
    if (!isReached(q)) return true;
    void import('@ionic/angular/toast-controller')
    .then(m => this.injector.get(m.ToastController).create({
      message: this.injector.get(I18nService).texts.quota_reached[error],
      duration: 5000,
      position: 'bottom',
      color: 'danger'
    }))
    .then(t => t.present());
    return false;
  }

}
