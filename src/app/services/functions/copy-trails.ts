import { Injector } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { TrailCollection } from '@trailence/model/trail-collection';
import { I18nService } from '../i18n/i18n.service';
import { Progress, ProgressService } from '../progress/progress.service';
import { TrackService } from '../database/track.service';
import { TagService } from '../database/tag.service';
import { PhotoService } from '../database/photo.service';
import { combineLatest, first, from, map, Observable, of, switchMap, tap, zip } from 'rxjs';
import { Photo } from '@trailence/model/photo';
import { TrailService } from '../database/trail.service';
import { Router } from '@angular/router';
import { Arrays } from '@trailence/utils/arrays';
import { ErrorService } from '../progress/error.service';
import { IdGenerator } from '@trailence/utils/component-utils';
import { TrailCollectionService } from '../database/trail-collection.service';
import { DependenciesService } from '../database/dependencies.service';
import { TrailDto } from '@trailence/model/dto/trail';
import { ModerationService } from '../moderation/moderation.service';
import { StoreService } from '../database/store/store.service';
import { TrailCollectionType } from '@trailence/model/dto/trail-collection';

export function copyTrailsTo( // NOSONAR
  injector: Injector, trails: Trail[], toCollection: TrailCollection,
  fromTrail: boolean, autoImportPhotos?: boolean, skipTags?: boolean,
  trailDtoProvider?: (trail: Trail) => Partial<TrailDto>,
  onDone?: (newTrails: Trail[]) => void,
  useProgress?: Progress,
): void {
  const progress = useProgress || injector.get(ProgressService).create(injector.get(I18nService).texts.pages.trails.actions.copying, 1);
  const trackService = injector.get(TrackService);
  const tagService = injector.get(TagService);
  const photoService = injector.get(PhotoService);
  const trailsCopy$: Observable<{originalTrail: Trail, newTrail: Trail}>[] = [];
  const originalTags$: Observable<{originalTrail: Trail, tags: string[][]}>[] = [];
  const originalPhotos$: Observable<{originalTrail: Trail, photos: Photo[]}>[] = [];
  const newOwner = toCollection.getContentOwner();
  for (const trail of trails) {
    progress.addWorkToDo(1); // create trail
    const originalTrack$ =
      trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.originalTrackUuid) :
      trackService.getFullTrackReady$(trail.originalTrackUuid, trail.owner);
    progress.addWorkToDo(1); // create originalTrack
    let currentTrack$;
    if (trail.originalTrackUuid === trail.currentTrackUuid) {
      currentTrack$ = of(null);
    } else {
      currentTrack$ =
        trail.fromModeration ? injector.get(ModerationService).getFullTrack$(trail.uuid, trail.owner, trail.currentTrackUuid) :
        trackService.getFullTrackReady$(trail.currentTrackUuid, trail.owner);
      progress.addWorkToDo(1); // create currentTrack
    }
    trailsCopy$.push(zip([originalTrack$, currentTrack$]).pipe(
      switchMap(
        tracks => {
          const originalTrack = tracks[0].copy(newOwner);
          const currentTrack = tracks[1] ? tracks[1].copy(newOwner) : undefined;
          const copy = new Trail({
            ...trail.toDto(),
            ...(trailDtoProvider ? trailDtoProvider(trail) : {}),
            uuid: undefined,
            owner: newOwner,
            version: undefined,
            createdAt: undefined,
            updatedAt: undefined,
            collectionUuid: toCollection.uuid,
            originalTrackUuid: originalTrack.uuid,
            currentTrackUuid: currentTrack?.uuid ?? originalTrack.uuid
          });
          const createTrack1$ = new Observable(observer => {
            injector.get(TrackService).create(originalTrack, () => {
              progress.addWorkDone(1);
              observer.next(originalTrack);
              observer.complete();
            });
          })
          const createTrack2$ = currentTrack ? new Observable(observer => {
            injector.get(TrackService).create(currentTrack, () => {
              progress.addWorkDone(1);
              observer.next(currentTrack);
              observer.complete();
            });
          }) : of(null);
          const createTrail$ = new Observable<Trail>(observer => {
            injector.get(TrailService).create(copy, () => {
              progress.addWorkDone(1);
              observer.next(copy);
              observer.complete();
            });
          });
          return combineLatest([createTrack1$, createTrack2$]).pipe(
            switchMap(() => createTrail$.pipe(
              map(newTrail => ({originalTrail: trail, newTrail}))
            ))
          );
        }
      )
    ));
    if (!skipTags) {
      progress.addWorkToDo(1);
      originalTags$.push(tagService.getTrailTagsNames$(trail.owner, trail.uuid, true).pipe(map(tags => {
        progress.addWorkDone(1);
        return {originalTrail: trail, tags};
      })));
    }
    progress.addWorkToDo(1);
    originalPhotos$.push(photoService.getPhotosForTrailReady$(trail).pipe(map(photos => {
      progress.addWorkDone(1);
      return {originalTrail: trail, photos};
    })));
  }

  combineLatest([
    zip(trailsCopy$),
    originalTags$.length > 0 ? zip(originalTags$) : of([]),
    originalPhotos$.length > 0 ? zip(originalPhotos$) : of([]),
  ]).pipe(first()).subscribe(
    ([trails, tags, photos]) => {
      tags = tags.filter(t => t.tags.length > 0);
      photos = photos.filter(t => t.photos.length > 0);
      void handleImportTags(injector, trails, tags, toCollection)
      .then(() => handleImportPhotos(injector, trails, photos, autoImportPhotos))
      .then(() => {
        if (fromTrail) void injector.get(Router).navigateByUrl('/trail/' + trails[0].newTrail.owner + '/' + trails[0].newTrail.uuid);
        if (onDone) onDone(trails.map(t => t.newTrail));
      });
      progress.done();
    }
  );
}

function handleImportTags(
  injector: Injector,
  trails: {originalTrail: Trail, newTrail: Trail}[],
  tags: {originalTrail: Trail, tags: string[][]}[],
  collection: TrailCollection
): Promise<any> {
  if (tags.length === 0) return Promise.resolve();
  const allTags: string[][] = [];
  for (const trail of tags) {
    for (const tag of trail.tags) {
      if (!allTags.some(t => Arrays.sameContent(t, tag))) allTags.push(tag);
    }
  }
  return Promise.all([import('../../components/import-tags-popup/import-tags-popup.component'), import('@ionic/angular/modal-controller')])
  .then(modules => injector.get(modules[1].ModalController).create({
    component: modules[0].ImportTagsPopupComponent,
    backdropDismiss: false,
    componentProps: {
      collection,
      tags: allTags,
      toImport: tags.map(t => ({trailUuid: trails.find(trail => trail.originalTrail === t.originalTrail)!.newTrail.uuid, tags: t.tags})),
      type: 'copy'
    }
  }))
  .then(modal => {
    return modal.present()
    .then(() => modal.onDidDismiss());
  });
}

function handleImportPhotos(
  injector: Injector,
  trails: {originalTrail: Trail, newTrail: Trail}[],
  photos: {originalTrail: Trail, photos: Photo[]}[],
  autoImport?: boolean,
): Promise<any> {
  if (photos.length === 0 || autoImport === false) return Promise.resolve();
  if (autoImport === true) {
    doImportPhotos(injector, trails, photos);
    return Promise.resolve(true);
  }
  const i18n = injector.get(I18nService);
  return import('@ionic/angular/alert-controller').then(m =>injector.get(m.AlertController).create({
    header: i18n.texts.pages.trails.actions.copy_photos_alert.title,
    message: i18n.texts.pages.trails.actions.copy_photos_alert[trails.length > 1 ? 'message_plural' : 'message_singular'],
    buttons: [
      {
        text: i18n.texts.buttons.yes,
        role: 'success',
        handler: () => {
          doImportPhotos(injector, trails, photos);
          return true;
        }
      }, {
        text: i18n.texts.buttons.no,
        role: 'cancel'
      }
    ]
  }))
  .then(alert => alert.present().then(() => alert.onDidDismiss()));
}

function doImportPhotos(
  injector: Injector,
  trails: {originalTrail: Trail, newTrail: Trail}[],
  photos: {originalTrail: Trail, photos: Photo[]}[]
): void {
  const allPhotos = photos.flatMap(p => p.photos);
  const progress = injector.get(ProgressService).create(injector.get(I18nService).texts.pages.trails.actions.copying_photos, allPhotos.length);
  progress.subTitle = '0/' + allPhotos.length;
  const stores = injector.get(StoreService);
  const previousPause = stores.pauseSync();
  let index = 0;
  const photoService = injector.get(PhotoService);
  const copyNext = () => {
    photoService.getFile$(allPhotos[index]).subscribe({
      next: blob => {
        void blob.arrayBuffer().then(buffer => {
          const originalPhoto = allPhotos[index];
          const originalTrail = photos.find(p => p.photos.indexOf(originalPhoto) >= 0)!.originalTrail; // NOSONAR
          const trail = trails.find(t => t.originalTrail === originalTrail)!; // NOSONAR
          photoService.addPhoto(
            trail.newTrail.owner,
            trail.newTrail.uuid,
            originalPhoto.description,
            originalPhoto.index,
            buffer,
            originalPhoto.dateTaken,
            originalPhoto.dateTakenTzOffset,
            originalPhoto.latitude,
            originalPhoto.longitude,
            originalPhoto.isCover
          ).subscribe({
            next: () => {
              progress.subTitle = '' + (index + 1) + '/' + allPhotos.length;
              progress.addWorkDone(1);
              if (++index < allPhotos.length) setTimeout(copyNext, 0);
              else stores.resumeSync(previousPause);
            },
            error: err => {
              injector.get(ErrorService).addNetworkError(err, "pages.trails.actions.copy_photo_error", [allPhotos[index].description]);
              progress.subTitle = '' + (index + 1) + '/' + allPhotos.length;
              progress.addWorkDone(1);
              if (++index < allPhotos.length) setTimeout(copyNext, 0);
              else stores.resumeSync(previousPause);
            }
          });
        });
      },
      error: err => {
        injector.get(ErrorService).addNetworkError(err, "pages.trails.actions.copy_photo_error", [allPhotos[index].description]);
        progress.subTitle = '' + (index + 1) + '/' + allPhotos.length;
        progress.addWorkDone(1);
        if (++index < allPhotos.length) setTimeout(copyNext, 0);
      }
    });
  };
  copyNext();
}

export function moveTrailsTo(injector: Injector, trails: Trail[], fromCollection: TrailCollection, toCollection: TrailCollection, additionalUpdate: ((trail: Trail) => void) | undefined = undefined, isPublishing: boolean = false): void {
  const i18n = injector.get(I18nService);
  if (fromCollection.type === TrailCollectionType.SHARED || toCollection.type === TrailCollectionType.SHARED) {
    // we need a copy then delete
    const progress = injector.get(ProgressService).create(i18n.texts.pages.trails.actions.moving, 1 + trails.length);
    copyTrailsTo(injector, trails, toCollection, false, true, false, undefined, () => {
      injector.get(TrailService).deleteMany(trails, progress, trails.length);
    }, progress);
    return;
  }

  const progress = injector.get(ProgressService).create(isPublishing ? i18n.texts.publications.publish : i18n.texts.pages.trails.actions.moving, trails.length);
  const originalTags$: Observable<{originalTrail: Trail, tags: string[][]}>[] = [];
  const moves$: Observable<any>[] = [];
  let done = 0;
  const tagService = injector.get(TagService);
  progress.subTitle = '0/' + trails.length;
  const eventId = IdGenerator.generateId();
  injector.get(TrailCollectionService).doNotDeleteCollectionUntilEvent(trails[0].collectionUuid, trails[0].owner, eventId);
  for (const trail of trails) {
    progress.addWorkToDo(1);
    originalTags$.push(tagService.getTrailTagsNames$(trail.owner, trail.uuid, true).pipe(map(tags => {
      progress.addWorkDone(1);
      return {originalTrail: trail, tags};
    })));
    moves$.push(from(new Promise(resolve => {
      tagService.deleteTrailTagsForTrail(trail.owner, trail.uuid, () => {
        injector.get(TrailService).doUpdate(
          trail,
          t => {
            t.collectionUuid = toCollection.uuid;
            if (additionalUpdate) additionalUpdate(t);
          },
          t => {
            void (t.version > 0 ? injector.get(TrailCollectionService).doNotDeleteCollectionWhileTrailNotSync(fromCollection.uuid, t) : Promise.resolve())
            .then(() => {
              progress.addWorkDone(1);
              progress.subTitle = (++done) + '/' + trails.length;
              resolve(true);
            });
          }
        );
      });
    })));
  }
  const movesDone$ = zip(moves$).pipe(
    tap(() => injector.get(DependenciesService).fireEvent(eventId))
  );

  (originalTags$.length > 0 ? zip(originalTags$) : of([])).pipe(
    switchMap(tags => movesDone$.pipe(map(() => tags))),
    first(),
  ).subscribe(tags => {
    const trailTags = tags.filter(t => t.tags.length > 0);
    const trails = trailTags.map(t => ({originalTrail: t.originalTrail, newTrail: t.originalTrail}));
    void handleImportTags(injector, trails, trailTags, toCollection);
    progress.done();
  });
}
