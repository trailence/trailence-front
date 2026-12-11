import { Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { DonationStatusDto } from './donation-status';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { NetworkService } from '@trailence/services/network/network.service';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { PublicPage } from '../public.page';
import { NgStyle } from '@angular/common';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('donation.page');

interface Goal {
  type: string;
  amount: number;
  current: number;
}

@Component({
  selector: 'app-donation-page',
  templateUrl: './donation.page.html',
  styleUrl: './donation.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonButton,
    HeaderComponent,
    NgStyle,
  ]
})
export class DonationPage extends PublicPage<undefined> {

  constructor(
    injector: Injector,
    public readonly prefs: PreferencesService,
    public readonly i18n: I18nService,
    private readonly http: HttpService,
    private readonly network: NetworkService,
  ) {
    super(injector);
  }

  goals: Goal[] = [];
  private _refreshTimeout: any;

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  protected override initComponent(): void {
    this.whenVisible.subscribe(this.network.server$, available => {
      if (available) this.refresh();
    });
  }

  refresh(): void {
    if (this._refreshTimeout) clearTimeout(this._refreshTimeout);
    this._refreshTimeout = undefined;
    if (!this.network.server) return;
    this.http.get<DonationStatusDto>(environment.apiBaseUrl + '/donation/v1/status')
    .subscribe({
      next: status => {
        let remaining = status.currentDonations / 1000000;
        status.goals.sort((g1, g2) => g1.index - g2.index);
        this.goals = [];
        for (const g of status.goals) {
          const amount = g.amount / 100;
          const goal = {
            type: g.type,
            amount,
            current: Math.min(remaining, amount)
          } as Goal;
          this.goals.push(goal);
          remaining -= goal.current;
        }
        this.refreshTimeout();
      },
      error: e => {
        logger.error(e);
        this.refreshTimeout();
      }
    });
  }

  private refreshTimeout(): void {
    if (this.visible)
      this._refreshTimeout = setTimeout(() => this.refresh(), 60000);
  }

  amountFormatter = (v: number) => v.toLocaleString(this.prefs.preferences.lang, {minimumFractionDigits: 0, maximumFractionDigits: 2});

}
