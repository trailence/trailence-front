import { ChangeDetectorRef, Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { IonApp } from '@ionic/angular/ion-app';
import { IonRouterOutlet } from '@ionic/angular/ion-router-outlet';
import { IonContent } from '@ionic/angular/ion-content';
import { IonMenu } from '@ionic/angular/ion-menu';
import { MenuComponent } from './components/menus/global-menu/menu.component';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { BehaviorSubject, combineLatest, filter, first, from, map, of, switchMap, tap } from 'rxjs';
import { filterDefined } from './utils/rxjs/filter-defined';
import { NetworkService } from './services/network/network.service';
import { I18nService } from './services/i18n/i18n.service';
import { BrowserService } from './services/browser/browser.service';
import { AssetsService } from './services/assets/assets.service';
import { PlatformService } from './services/platform/platform.service';
import { AuthService } from './services/auth/auth.service';
import { QuotaService } from './services/auth/quota.service';
import { getLogger } from './utils/console';
import { defaultOnTimeout } from './utils/rxjs/default-on-timeout';

const logger = getLogger('STARTUP');

logger.info('App loading: main component loaded ', Date.now() - ((globalThis as any)._trailenceStart || 0));

let progressElement = document.getElementById('startup_progress');
let progress = 1;
function addProgress(add: number): void {
  progress += add;
  progressElement ??= document.getElementById('startup_progress');
  if (!progressElement) return;
  progressElement.style.width = progress + '%';
}
addProgress(2);

@Component({
    selector: 'app-root',
    templateUrl: 'app.component.html',
    styleUrls: ['app.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        IonApp,
        IonMenu,
        IonContent,
        IonRouterOutlet,
        MenuComponent,
        RouterLink,
    ]
})
export class AppComponent {

  loadMenu = false;
  loadMenuContent = false;
  waitingForGps = false;
  traceInProgress?: string;

  i18nLoaded = false;
  waitingForGpsText = '';
  traceInProgressText = '';
  private readonly _ready$ = new BehaviorSubject<boolean>(false);

  constructor(
    private readonly injector: Injector,
  ) {
    logger.info('App loading: main component init ', Date.now() - ((globalThis as any)._trailenceStart || 0));
    // start network service as soon as possible
    injector.get(NetworkService);
    // then I18nService
    const i18n = injector.get(I18nService);
    // init browser
    injector.get(BrowserService);
    // init assets
    injector.get(AssetsService);
    // init platform specificities
    injector.get(PlatformService);
    // init auth and quotas
    const auth = injector.get(AuthService);
    injector.get(QuotaService);
    logger.info('App loading: main services init ', Date.now() - ((globalThis as any)._trailenceStart || 0));
    addProgress(1);

    combineLatest([
      injector.get(Router).events.pipe(
        filter(e => e instanceof NavigationEnd),
        first(),
        switchMap(e => {
          logger.info('App loading: first navigation done ', Date.now() - ((globalThis as any)._trailenceStart || 0));
          addProgress(2);
          if (e.url.startsWith('/link/')) return of(null);
          return auth.auth$.pipe(
            filter(a => a !== undefined),
            first(),
          );
        })
      ),
      i18n.texts$.pipe(
        filter(texts => !!texts),
        tap(texts => {
          addProgress(6);
          this.i18nLoaded = true;
          this.waitingForGpsText = texts.waiting_for_gps;
          this.traceInProgressText = texts.menu.current_trace;
        }),
        first(),
      ),
    ]).subscribe(([a, t]) => {
      logger.info('App loading: auth and i18n loaded ', Date.now() - ((globalThis as any)._trailenceStart || 0));
      const startup = document.getElementById('startup')!;
      startup.style.opacity = '0.75';
      document.getElementById('root')!.style.display = '';
      addProgress(1);
      if (a) {
        this.loadMenu = true;
        combineLatest([
          auth.auth$,
          from(this.loadServices()).pipe(
            defaultOnTimeout(10000, () => {
              logger.warn('Loading services not yet done after 10s');
              return true;
            }),
          ),
          this._ready$.pipe(
            defaultOnTimeout(10000, () => {
              logger.warn('Still waiting services after 10s');
              return true;
            }),
          ),
        ]).pipe(
          filter(([a, l, r]) => !a || (l && r)),
          first(),
        )
        .subscribe(() => this.ready(startup));
      } else {
        this.ready(startup);
        auth.auth$.pipe(
          filterDefined(),
          first(),
        ).subscribe(() => {
          this.loadMenu = true;
          void this.loadServices();
        });
        setTimeout(() => this.loadServices(), 1000);
      }
      void import('./services/geolocation/geolocation.service')
      .then(module => injector.get(module.GeolocationService).waitingForGps$.subscribe(value => {
        this.waitingForGps = value;
        this.injector.get(ChangeDetectorRef).detectChanges();
      }));
    });
    i18n.texts$.subscribe(texts => {
      this.waitingForGpsText = texts?.waiting_for_gps ?? '';
      this.traceInProgressText = texts?.menu.current_trace ?? '';
    });
    combineLatest([
      this.injector.get(Router).events.pipe(
        filter(e => e instanceof NavigationEnd),
        map(e => e.url)
      ),
      this._ready$.pipe(
        filter(loaded => loaded),
        switchMap(() => from(import('./services/trace-recorder/trace-recorder.service').then(s => this.injector.get(s.TraceRecorderService)))),
        switchMap(t => t.current$)
      ),
    ]).subscribe(([url, trace]) => {
      const newValue = trace ?
        (trace.followingTrailUuid ?
          (url.startsWith('/trail/' + trace.followingTrailOwner! + '/' + trace.followingTrailUuid) ? undefined : '/trail/' + trace.followingTrailOwner! + '/' + trace.followingTrailUuid)
          : (url === '/trail' ? undefined : '/trail')
        ) : undefined;
      if (newValue !== this.traceInProgress) {
        this.traceInProgress = newValue;
        this.injector.get(ChangeDetectorRef).detectChanges();
      }
    });
  }

  private _servicesLoading = false;
  private loadServices(): Promise<any> {
    if (this._servicesLoading) return Promise.resolve(true);
    this._servicesLoading = true;
    return import('./services/database/all')
    .then(all => all.all(this.injector, addProgress, 80))
    .then(loaded$ => loaded$.subscribe(() => {
      logger.info('Main stores loaded');
      if (!this._ready$.value) this._ready$.next(true);
    }));
  }

  private ready(startup: HTMLElement): void {
    addProgress(8);
    if (!document.documentElement.classList.contains('ion-ce')) {
      setTimeout(() => this.ready(startup), 10);
      return;
    }
    logger.info('-- Starting app: ready in ' + (Date.now() - (globalThis as any)._trailenceStart) + 'ms. --------------------------------');
    const startupContent = document.getElementById('startup-content');
    startupContent?.remove();
    startup.style.opacity = '0';
    setTimeout(() => startup.remove(), 500);
    this.loadMenuContent = true;
  }
}
