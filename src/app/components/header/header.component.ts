import { Component, Injector, Input, ChangeDetectionStrategy } from '@angular/core';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonMenuButton } from '@ionic/angular/ion-menu-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonPopover } from '@ionic/angular/ion-popover';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { HeaderUserMenuComponent } from '../header-user-menu/header-user-menu.component';
import { AuthService } from '@trailence/services/auth/auth.service';
import { Router } from '@angular/router';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { MenuContentComponent } from '../menus/menu-content/menu-content.component';
import { from, map, of, switchMap } from 'rxjs';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { publicRoutes } from '@trailence/routes/package.routes';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { LongPressDirective } from '@trailence/utils/long-press.directive';
import { NgClass } from '@angular/common';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { LangPickerComponent } from '../lang-picker/lang-picker.component';
import { AvailableLocales } from '@trailence/services/i18n/available-locales';
import { LiveGroupDto } from '@trailence/model/dto/live-group';
import { AppDownload } from '@trailence/services/update/common';

@Component({
    selector: 'app-header',
    templateUrl: './header.component.html',
    styleUrls: ['./header.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
      IonItem, IonList, IonBadge, IonContent, IonPopover, IonButton, IonHeader, IonToolbar, IonButtons, IonIcon, IonLabel, IonMenuButton,
      HeaderUserMenuComponent, MenuContentComponent,
      LongPressDirective,
      NgClass,
      I18nPipe,
      LangPickerComponent,
    ]
})
export class HeaderComponent extends AbstractComponent<string> {

  @Input() title = '';
  @Input() title2?: string;
  @Input() backUrl?: string;
  @Input() actions?: MenuItem[];
  @Input() description?: string;
  @Input() useH1 = false;
  @Input() neverShowTrailenceTitle = false;
  @Input() titleLongPress?: () => void;
  @Input() actionsEnableToolbars = 0;
  @Input() smallTitleNotLogged = false;

  id = IdGenerator.generateId();
  size: 'small' | 'medium' | 'large';
  publicUrl?: string;
  alwaysTightMenu = false;
  liveGroups: LiveGroupDto[] = [];
  liveGroupsPaused = false;
  update?: AppDownload;

  constructor(
    injector: Injector,
    public readonly auth: AuthService,
    private readonly router: Router,
    public readonly i18n: I18nService,
    public readonly prefs: PreferencesService,
    public readonly browser: BrowserService,
  ) {
    super(injector);
    this.size = this.getSize(browser.width);
    this.whenAlive.add(browser.resize$.subscribe(s => this.size = this.getSize(s.width)));
    for (const lang of Object.values(AvailableLocales))
      if (router.url.startsWith('/' + lang.key + '/')) this.publicUrl = this.router.url.substring(4);
  }

  private getSize(width: number): 'small' | 'medium' | 'large' {
    if (width < 500) return 'small';
    if (width < 700) return 'medium';
    return 'large';
  }

  back(): void {
    void this.router.navigateByUrl(this.backUrl!);
  }

  titlePress(): void {
    if (this.titleLongPress) this.titleLongPress();
  }

  goTo(url: string): void {
    void this.router.navigateByUrl(url);
  }

  home(): void {
    if (publicRoutes.some(r => r.path === 'home'))
      this.goTo('/home');
    else
      this.goTo('/');
  }

  protected override initComponent(): void {
    setTimeout(() => {
      this.whenVisible.subscribe(
        this.auth.userChanged$.pipe(
          switchMap(auth => {
            if (auth) return of({groups: [], paused: false});
            return from(import('@trailence/services/live-group/live-group.service').then(module => this.injector.get(module.LiveGroupService))).pipe(
              switchMap(service => service.groups$.pipe(
                switchMap(groups => groups?.length ? service.paused$.pipe(map(paused => ({groups, paused}))) : of({groups: [], paused: false}))
              )),
            );
          })
        ),
        result => {
          this.liveGroups = result.groups || [];
          this.liveGroupsPaused = result.paused;
        }
      );
      this.whenVisible.subscribe(
        from(import('@trailence/services/update/update.service').then(module => this.injector.get(module.UpdateService))).pipe(
          switchMap(service => service.availableDownload$)
        ),
        update => this.update = update
      );
    }, 2000);
  }

  protected override getComponentState(): string {
    return this.title;
  }

  protected override onComponentStateChanged(): void {
    this.byStateAndVisible.subscribe(of(true), () => {
      const head = document.getElementsByTagName('head')[0];
      const title = head.getElementsByTagName('title')[0];
      title.innerText = this.title.length > 0 ? this.title + ' - Trailence' : 'Trailence';
      const desc = document.getElementById('head_meta_description');
      if (desc && this.description) {
        desc.setAttribute('content', this.description);
      }
    }, true);
    this.alwaysTightMenu = this.actions ? this.actions.reduce((p, i) => p + (i.isSeparator() ? 0 : 1), 0) > 10 : false;
  }

  pauseLiveGroups(): void {
    void import('@trailence/services/live-group/live-group.service').then(module => this.injector.get(module.LiveGroupService).pause());
  }
  resumeLiveGroups(): void {
    void import('@trailence/services/live-group/live-group.service').then(module => this.injector.get(module.LiveGroupService).resume());
  }

}
