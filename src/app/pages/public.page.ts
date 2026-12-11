import { Component, ElementRef, Injector, ChangeDetectionStrategy } from '@angular/core';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';
import { AbstractPage } from '../utils/component-utils';
import { ActivatedRoute, Router } from '@angular/router';
import { PreferencesService } from '../services/preferences/preferences.service';
import { AvailableLocales, LocaleKey } from '../services/i18n/available-locales';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('public.page');

@Component({
  template: `<ion-router-outlet></ion-router-outlet>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonRouterOutlet]
})
export class PublicPageRoute extends AbstractPage<undefined> {

  override ionViewWillEnter(): void {
    if (this.visible) this._propagateVisible(true);
    else super.ionViewWillEnter();
  }

  protected override _propagateVisible(visible: boolean): void {
    if (!visible) {
      super._propagateVisible(false);
      return;
    }
    const outlet = this.injector.get(ElementRef).nativeElement.children.item(0)!;
    const pages = outlet.children;
    for (let i = 0; i < pages.length; ++i) {
      const page = pages.item(i);
      if (page._abstractComponent && !page.classList.contains('hidden')) {
        if (page._abstractComponent.visible)
          page._abstractComponent.setVisible(false);
        page._abstractComponent.setVisible(true);
      }
    }
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '',
})
export class PublicPageWithoutLang {

  constructor(
    private readonly prefs: PreferencesService,
    private readonly injector: Injector,
    private readonly router: Router,
  ) {}

  ionViewWillEnter(): void {
    logger.debug('Public page without language => redirecting to path with language', this.router.url, '=>', '/' + this.prefs.preferences.lang + this.router.url);
    void import('@ionic/angular/nav-controller')
    .then(m => this.injector.get(m.NavController).navigateRoot('/' + this.prefs.preferences.lang + this.router.url));
  }

}

export abstract class PublicPage<S> extends AbstractPage<S> {

  constructor(
    injector: Injector,
  ) {
    super(injector);
    this.visible$.subscribe(visible => {
      if (visible) {
        const lang = this.injector.get(ActivatedRoute).snapshot.parent?.routeConfig?.path;
        if (lang && Object.keys(AvailableLocales).includes(lang)) this.injector.get(PreferencesService).setLanguage(lang as LocaleKey);
      }
    });
  }

}
