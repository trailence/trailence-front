import { Injector } from '@angular/core';
import { catchError, combineLatest, debounceTime, first, map, of } from 'rxjs';
import { Trail } from '@trailence/model/trail';
import { filterItemsDefined } from '@trailence/utils/rxjs/filter-defined';
import { TrackService } from '../database/track.service';
import { EarthBBox } from '@trailence/utils/latlng';

export function openMapDownloadDialog(injector: Injector, trails: Trail[], bounds?: EarthBBox, layer?: string) {
  const tracks$ = trails.length === 0 ? of([]) : combineLatest(trails.map(trail =>
    injector.get(TrackService).getFullTrackReady$(trail.currentTrackUuid, trail.owner).pipe(catchError(() => of(null)))
  )).pipe(
    debounceTime(100),
    first(),
    map(tracks => filterItemsDefined(tracks))
  );
  tracks$.subscribe(async (tracks) => {
    const modules = await Promise.all([
      import('../../components/map/tools/download-map-popup/download-map-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await injector.get(modules[1].ModalController).create({
      component: modules[0].DownloadMapPopupComponent,
      backdropDismiss: false,
      componentProps: {
        tracks,
        bounds,
        layer,
      }
    });
    await modal.present();
  });
}
