import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Injector, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonPopover } from '@ionic/angular/ion-popover';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { Platform } from '@ionic/angular/platform';
import { combineLatest, map } from 'rxjs';
import { AuthService } from '@trailence/services/auth/auth.service';
import { TranslatedString } from '@trailence/services/i18n/i18n-string';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { NetworkService } from '@trailence/services/network/network.service';
import { NotificationsService } from '@trailence/services/notifications/notifications.service';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { AvatarComponent } from '../avatar/avatar.component';
import { ContributionsBadgesComponent } from "../contributions-badges/contribution-badges.component";
import { environment } from '@env/environment';
import Trailence from '@trailence/services/trailence.service';
import { StoreService } from '@trailence/services/database/store/store.service';
import { AvailableLocales } from '@trailence/services/i18n/available-locales';

@Component({
    selector: 'app-header-user-menu',
    templateUrl: './header-user-menu.component.html',
    styleUrls: ['./header-user-menu.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
    IonBadge, IonButtons, IonFooter, IonTitle, IonToolbar, IonHeader, IonModal, IonContent, IonLabel, IonIcon, IonItem, IonList, IonButton, IonPopover, IonToggle,
    AvatarComponent,
    ContributionsBadgesComponent,
]
})
export class HeaderUserMenuComponent extends AbstractComponent<undefined> {

  status?: string;
  lastSync?: number;
  hasLocalChanges = false;
  icon = 'duration';

  id: string;
  loggingOut = false;
  isAnonymous = false;

  nbUnreadNotifications = 0;
  notificationsMenuTitle = '';
  webUrl?: string;

  langIconBaseUrl = environment.assetsUrl + '/i18n/';
  languages = Object.values(AvailableLocales);

  @ViewChild('logoutModal') logoutModal?: IonModal;
  @ViewChild('accountPopover') accountPopover?: IonPopover;

  constructor(
    injector: Injector,
    public readonly i18n: I18nService,
    public readonly auth: AuthService,
    public readonly preferences: PreferencesService,
    private readonly stores: StoreService,
    private readonly networkService: NetworkService,
    changeDetector: ChangeDetectorRef,
    public readonly router: Router,
    public readonly notifications: NotificationsService,
    private readonly platform: Platform,
  ) {
    super(injector);
    changeDetector.detach();
    this.id = IdGenerator.generateId();
    if (platform.is('capacitor'))
      this.webUrl = environment.baseUrl;
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  transferEvent(event: any, target: any): void {
    target.el.dispatchEvent(new MouseEvent('click', {
      view: window, // NOSONAR
      bubbles: true,
      cancelable: true,
      button: event.button,
    }));
  }

  protected override initComponent(): void {
    this.whenVisible.subscribe(
      combineLatest([
        combineLatest([this.networkService.server$, this.stores.syncStatus$]).pipe(
          map(([connected, sync]) => {
            if (!connected) return 'offline';
            if (sync) return 'sync';
            return 'online';
          })
        ),
        this.stores.localChanges$,
        this.stores.lastSync$,
        this.auth.permissionsChanged$,
      ]),
      ([s, localChanges, lastSync, auth]) => {
        this.isAnonymous = !!auth?.isAnonymous;
        this.status = s;
        this.hasLocalChanges = localChanges && !this.isAnonymous;
        this.icon = s === 'online' && this.hasLocalChanges ? 'duration' : s;
        this.lastSync = lastSync;
        this.changesDetection.detectChanges();
      }
    );
    this.visible$.subscribe(v => {
      if (!v && this.accountPopover) void this.accountPopover.dismiss();
    });
    this.whenVisible.subscribe(combineLatest([this.notifications.nbUnread$, this.i18n.texts$]), ([nb, texts]) => {
      this.nbUnreadNotifications = nb;
      if (nb === 0) this.notificationsMenuTitle = texts.notifications.menu.no_unread;
      else if (nb === 1) this.notificationsMenuTitle = texts.notifications.menu.unread_single;
      else this.notificationsMenuTitle = new TranslatedString('notifications.menu.unread_plural', [nb]).translate(this.i18n);
      this.changesDetection.detectChanges();
    });
  }

  logout(): void {
    void this.logoutModal!.present();
  }

  doLogout(withDelete: boolean): void {
    this.loggingOut = true;
    this.auth.logout(withDelete).subscribe(() => {
      void this.logoutModal!.dismiss();
      this.loggingOut = false;
    });
  }

  syncNow(): void {
    this.stores.syncNow();
  }

  resetAll(): void {
    this.stores.hardDeleteLocalData();
  }

  goToNotifications(): void {
    void this.router.navigateByUrl('/notifications');
  }

  openWebVersion(): void {
    void Trailence.openLink({link: this.webUrl!});
  }

  languagesClick(): void {
    this.i18n.loadAllFonts();
  }

}
