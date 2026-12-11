import { Injector } from '@angular/core';
import { catchError, defaultIfEmpty, EMPTY, first, firstValueFrom, forkJoin, map, Observable, of, switchMap, zip } from 'rxjs';
import { Trail } from '@trailence/model/trail';
import { PhotoService } from '../database/photo.service';
import { Photo } from '@trailence/model/photo';
import { ProgressService } from '../progress/progress.service';
import { AuthService } from '../auth/auth.service';
import { I18nService } from '../i18n/i18n.service';
import { Track } from '@trailence/model/track';
import { TrackService } from '../database/track.service';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { filterItemsDefined } from '@trailence/utils/rxjs/filter-defined';
import { TagService } from '../database/tag.service';
import { GpxFormat } from '@trailence/utils/formats/gpx-format';
import { FileService } from '../file/file.service';
import { StringUtils } from '@trailence/utils/string-utils';
import { BinaryContent } from '@trailence/utils/binary-content';
import { ModerationService } from '../moderation/moderation.service';

export function exportTrails(injector: Injector, trails: Trail[]) {
  if (trails.length === 0) return;
  zip(trails.map(trail => injector.get(PhotoService).getPhotosForTrailReady$(trail).pipe(map(photos => ({trail, photos})))))
  .pipe(first(), map(tp => tp.filter(e => e.photos.length > 0)))
  .subscribe(trailsPhotos => {
    if (trailsPhotos.length === 0 && trails.every(t => t.originalTrackUuid === t.currentTrackUuid)) {
      doExport(injector, trails, 'original', false, []);
      return;
    }
    void Promise.all([
      import('../../components/export-popup/export-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]).then(modules =>
      injector.get(modules[1].ModalController).create({
        component: modules[0].ExportPopupComponent,
        componentProps: {
          trails: trails,
          trailsPhotos,
        }
      })
    ).then(modal => modal.present().then(() => modal.onWillDismiss())) // NOSONAR
    .then(modalResult => {
      if (!modalResult.data?.what) return;
      doExport(injector, trails, modalResult.data.what, modalResult.data.includePhotos, trailsPhotos);
    })
  });
}

export function exportStandardGpx(injector: Injector, trail: Trail, whichTrack: 'original' | 'current'): Promise<{filename: string, data: BinaryContent} | null> {
  let track$: Observable<Track | null>;
  if (whichTrack === 'original')
    track$ =
      trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.originalTrackUuid) :
      injector.get(TrackService).getFullTrack$(trail.originalTrackUuid, trail.owner);
  else
    track$ =
      trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.currentTrackUuid) :
      injector.get(TrackService).getFullTrack$(trail.currentTrackUuid, trail.owner);
  return firstValueFrom(track$.pipe(
    firstTimeout(track => !!track, 15000, () => null as (Track | null)),
    map(t => {
      if (!t) return null;
      return {
        filename: StringUtils.toFilename(trail.name) + '.gpx',
        data: GpxFormat.exportGpx(trail, [t], [], [], new Map<Photo, string>())
      };
    }),
  ));
}

function doExport(injector: Injector, trails: Trail[], what: 'original' | 'current' | 'both', includePhotos: boolean, trailsPhotos: {trail: Trail, photos: Photo[]}[]): void {
  const photosToExport = includePhotos ? trailsPhotos.flatMap(e => e.photos) : [];

  const existingJpgFilenames: string[] = [];
  const photoFilenameMap = new Map<Photo, string>();
  for (const photo of photosToExport) {
    let filename = photo.uuid;
    if (existingJpgFilenames.includes(filename.toLowerCase())) {
      let i = 2;
      while (existingJpgFilenames.includes(filename.toLowerCase() + '_' + i)) i++;
      filename = filename + '_' + i;
    }
    existingJpgFilenames.push(filename.toLowerCase());
    photoFilenameMap.set(photo, filename + '.jpg');
  }

  const progress = injector.get(ProgressService).create(injector.get(I18nService).texts.pages.trails.actions.export, trails.length * 2 + photosToExport.length * 10 + 1);
  const email = injector.get(AuthService).email!;
  const trailToData$ = (trail: Trail) => {
    const tracks: Observable<Track | null>[] = [];
    if (what === 'original' || what === 'both')
      tracks.push(
        trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.originalTrackUuid) :
        injector.get(TrackService).getFullTrack$(trail.originalTrackUuid, trail.owner)
      );
    if (what === 'current' || (what === 'both' && trail.currentTrackUuid !== trail.originalTrackUuid))
      tracks.push(
        trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.currentTrackUuid) :
        injector.get(TrackService).getFullTrack$(trail.currentTrackUuid, trail.owner)
      );
    return forkJoin(tracks.map(track$ => track$.pipe(firstTimeout(track => !!track, 15000, () => null as (Track | null))))).pipe(
      map(tracks => ({trail, tracks: filterItemsDefined(tracks)})),
      switchMap(t => {
        if (t.tracks.length === 0) return of(null);
        const tags$ = t.trail.owner === email ? injector.get(TagService).getTrailTagsNames$(t.trail.owner, t.trail.uuid, true) : of([]);
        return tags$.pipe(
          map(tags => ({
            name: t.trail.name,
            gpx: GpxFormat.exportGpx(
              t.trail,
              t.tracks,
              tags,
              photosToExport.filter(p => p.owner === trail.owner && p.trailUuid === trail.uuid),
              photoFilenameMap,
            )
          }))
        );
      }),
    );
  };
  const fileService = injector.get(FileService);
  if (trails.length === 1 && photosToExport.length === 0) {
    trailToData$(trails[0]).subscribe(data => {
      if (!data) {
        progress.done();
        return;
      }
      progress.addWorkDone(2);
      void fileService.saveBinaryData(StringUtils.toFilename(data.name) + '.gpx', data.gpx).then(() => progress.done());
    });
    return;
  }
  const i18n = injector.get(I18nService);
  progress.subTitle = i18n.texts.export.trail + ' 1/' + trails.length;
  const existingGpxFilenames: string[] = [];
  let photoIndex = 0;
  const photoService = injector.get(PhotoService);
  const processNextPhoto = (resolve: (result: { filename: string; data: BinaryContent; } | null) => void) => {
    progress.workDone = trails.length * 2 + photoIndex * 10;
    if (photoIndex === photosToExport.length) {
      progress.subTitle = '';
      resolve(null);
      return;
    }
    progress.subTitle = i18n.texts.export.photo + ' ' + (photoIndex + 1) + '/' + photosToExport.length;
    const photo = photosToExport[photoIndex++];
    photoService.getFile$(photo)
    .pipe(
      catchError(e => EMPTY),
      defaultIfEmpty(null)
    )
    .subscribe(blob => {
      if (!blob) {
        processNextPhoto(resolve);
        return;
      }
      resolve({filename: photoFilenameMap.get(photo)!, data: new BinaryContent(blob)});
    });
  };
  let trailIndex = 0;
  const processNextTrail = (resolve: (result: { filename: string; data: BinaryContent; } | null) => void) => {
    progress.subTitle = i18n.texts.export.trail + ' ' + (trailIndex + 1) + '/' + trails.length;
    progress.workDone = trailIndex * 2;
    if (trailIndex === trails.length) {
      processNextPhoto(resolve);
      return;
    }
    trailToData$(trails[trailIndex++]).subscribe(data => {
      if (!data) {
        processNextTrail(resolve);
        return;
      }
      let filename = StringUtils.toFilename(data.name);
      if (existingGpxFilenames.includes(filename.toLowerCase())) {
        let i = 2;
        while (existingGpxFilenames.includes(filename.toLowerCase() + '_' + i)) i++;
        filename = filename + '_' + i;
      }
      existingGpxFilenames.push(filename.toLowerCase());
      resolve({filename: filename + '.gpx', data: data.gpx});
    });
  };
  const zipName = trails.length === 1 ? StringUtils.toFilename(trails[0].name) : 'trailence-export';
  void fileService.saveZip(zipName + '.zip', () => {
    return new Promise<{ filename: string; data: BinaryContent; } | null>((resolve) => {
      processNextTrail(resolve);
    });
  }).then(() => progress.done());
}
