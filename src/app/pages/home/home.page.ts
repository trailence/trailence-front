import { AfterContentChecked, Component, ElementRef, Injector, ChangeDetectionStrategy } from '@angular/core';
import { HeaderComponent } from '@trailence/components/header/header.component';
import { Platform } from '@ionic/angular/platform';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { environment } from '@env/environment';
import { AuthService } from '@trailence/services/auth/auth.service';
import { PublicPage } from '../public.page';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { Router } from '@angular/router';
import { filter, first, firstValueFrom } from 'rxjs';
import { HttpService } from '@trailence/services/http/http.service';
import { TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { Trail } from '@trailence/model/trail';
import { TrailInfo } from '@trailence/services/fetch-source/fetch-source.interfaces';
import { TrailOverviewComponent } from '@trailence/components/trail-overview/trail-overview.component';
import { NetworkService } from '@trailence/services/network/network.service';

/*
Stores badges sources:
 - Google Play: https://partnermarketinghub.withgoogle.com/brands/google-play/google-play/lockups-icons-badges/?page=1&file_extension=svg&language_code=zh-hk&language_code=ja-jp&asset_type=badge
 - AppGallery: huawei-badges.rar: rgb/svg/black
 - F-Droid: https://f-droid.org/en/docs/Badges/
*/

@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    HeaderComponent,
    TrailOverviewComponent,
  ]
})
export class HomePage extends PublicPage<undefined> implements AfterContentChecked {

  ssUrl = environment.assetsUrl + '/home-ss/ss.3';
  year = new Date().getFullYear();

  isAndroidApp: boolean;

  constructor(
    injector: Injector,
    public readonly i18n: I18nService,
    public readonly auth: AuthService,
    public readonly preferences: PreferencesService,
    public readonly router: Router,
    private readonly element: ElementRef<HTMLElement>,
    platform: Platform,
  ) {
    super(injector);
    this.isAndroidApp = platform.is('capacitor');
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  private readonly io = new IntersectionObserver(es => {
    es.forEach(e => {
      if(e.isIntersecting){
        e.target.classList.add('in');
        this.io.unobserve(e.target);
      }
    });
  }, {threshold:.14});

  ngAfterContentChecked(): void {
    this.ngZone.runOutsideAngular(() => setTimeout(() => {
      this.element.nativeElement.querySelectorAll('.reveal').forEach(el => this.io.observe(el));
    }, 0));
  }

  protected override initComponent(): void {
    this.injector.get(NetworkService).server$.pipe(
      filter(connected => !!connected && !this.examples),
    ).subscribe(() => this.showExamples());
  }

  exampleConfig = {
    mergeDurationAndEstimated: true,
    shortTimeString: true,
    showBreaksDuration: false,
    showHighestAndLowestAltitude: true,
    allowSmallOnOneLine: true,
    mayHave2Values: false,
    alwaysShowElevation: true,
    showSpeed: false,
  };

  examples?: TrailWithInfo[];
  private async showExamples() {
    const fetchSource = await import('../../services/fetch-source/fetch-source.service').then(m => this.injector.get(m.FetchSourceService));
    const trailence = await firstValueFrom(fetchSource.getTrailence$().pipe(first(p => !!p)));
    const http = this.injector.get(HttpService);
    const uuids = await firstValueFrom(http.get<string[]>(environment.apiBaseUrl + '/public/trails/v1/examples?nb=3'));
    const trails = await trailence.getTrails(uuids);
    const tracks = await trailence.getMetadataList(trails.map(t => t.currentTrackUuid));
    const result: TrailWithInfo[] = [];
    for (const trail of trails) {
      const track = tracks.find(t => t.uuid === trail.currentTrackUuid);
      if (!track) continue;
      const info = await trailence.getInfo(trail.uuid); // NOSONAR
      if (!info) continue;
      result.push({trail, track, info});
    }
    result.sort((t1, t2) => {
      const p1 = t1.info.photos?.length ?? 0;
      const p2 = t2.info.photos?.length ?? 0;
      if (p1 > p2) return -1;
      if (p2 > p1) return 1;
      return -1;
    });
    this.examples = result;
  }

  langUpToDown(): string {
    switch (this.preferences.preferences.lang) {
      case 'pt': return 'br.';
      case 'es': return '';
      default: return this.preferences.preferences.lang + '.';
    }
  }

}

interface TrailWithInfo {
  trail: Trail;
  track: TrackMetadataSnapshot;
  info: TrailInfo;
}
