import { Injector } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { FileService } from '../file/file.service';
import { Progress, ProgressService } from '../progress/progress.service';
import { I18nError } from '../i18n/i18n-string';
import { ErrorService } from '../progress/error.service';
import { Arrays } from '@trailence/utils/arrays';
import { GpxFormat, ImportedTrail } from '@trailence/utils/formats/gpx-format';
import { PreferencesService } from '../preferences/preferences.service';
import { TrackEditionService } from '../track-edition/track-edition.service';
import { TrackService } from '../database/track.service';
import { TrailService } from '../database/trail.service';
import { CompositeOnDone } from '@trailence/utils/callback-utils';
import { PhotoService } from '../database/photo.service';
import { combineLatest, firstValueFrom, of, switchMap } from 'rxjs';
import { filterItemsDefined } from '@trailence/utils/rxjs/filter-defined';
import { FetchSourceService } from '../fetch-source/fetch-source.service';
import { TrailSourceType } from '@trailence/model/dto/trail';
import { StoreService } from '../database/store/store.service';
import { OfflineMapService } from '../map/offline-map.service';
import { WorkerService } from '@trailence/worker/web-app';
import { TrackComputedDataCacheService } from '../database/track-computed-data-cache.service';
import { NetworkService } from '../network/network.service';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { Trail } from '@trailence/model/trail';
import { Track } from '@trailence/model/track';
import { GeoService } from '../geolocation/geo.service';
import { TrailCollection } from '@trailence/model/trail-collection';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('functions/import');

const CP437 = "\0☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼ !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~⌂ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ".split("");

export async function openImportTrailsDialog(injector: Injector, collection: TrailCollection) {
  if (!injector.get(FetchSourceService).canImportFromUrl) {
    openImportTrailsFileDialog(injector, collection);
    return;
  }
  const modules = await Promise.all([
    import('../../components/import-popup/import-popup.component'),
    import('@ionic/angular/modal-controller'),
  ]);
  const modal = await injector.get(modules[1].ModalController).create({
    component: modules[0].ImportPopupComponent,
    componentProps: {
      collection,
    },
    backdropDismiss: true,
  });
  await modal.present();
}

export function openImportTrailsFileDialog(injector: Injector, collection: TrailCollection): void {
  const i18n = injector.get(I18nService);
  let zipEntries = 0;
  let zipErrors: any[] = [];
  const allDone: Promise<any>[] = [];
  injector.get(FileService).openFileDialog({
    types: [
      {
        mime: 'application/gpx+xml',
        extensions: ['gpx']
      },
      {
        mime: 'application/zip',
        extensions: ['zip']
      }
    ],
    multiple: true,
    description: i18n.texts.tools.import_gpx_description,
    onstartreading: (nbFiles: number) => {
      const progress = injector.get(ProgressService).create(i18n.texts.tools.importing, nbFiles);
      progress.subTitle = '0/' + nbFiles;
      return Promise.resolve(progress);
    },
    onfileread: (index: number, nbFiles: number, progress: Progress, filename: string, file: ArrayBuffer) => {
      if (file.byteLength > 2) {
        const first2bytes = new Uint8Array(file.slice(0, 2));
        if (String.fromCharCode(first2bytes[0]) === 'P' && // NOSONAR
            String.fromCharCode(first2bytes[1]) === 'K') { // NOSONAR
          // zip file
          return import('jszip').then(JSZip => JSZip.default.loadAsync(file, {
            decodeFileName: (bytes: string[] | Uint8Array | Buffer) => {
              if (Array.isArray(bytes))
                return '';
              const utf8 = new TextDecoder().decode(bytes);
              if (!utf8.includes('�')) return utf8;
              let result = '';
              for (let byte of bytes) {
                result += CP437[byte];
              }
              return result;
            }
          })).then(zip => {
            const gpxFiles = zip.filter((path, entry) => !entry.dir && entry.name.toLowerCase().endsWith('.gpx'));
            if (gpxFiles.length === 0) {
              progress.subTitle = '' + (index + 1 + zipEntries) + '/' + (nbFiles + zipEntries);
              progress.addWorkDone(1);
              return [];
            }
            const syncPause = injector.get(StoreService).pauseSync();
            return new Promise<({trailUuid: string, tags: string[][]})[]>((resolve, reject) => {
              const previousZipEntries = zipEntries;
              zipEntries += gpxFiles.length;
              progress.addWorkToDo(gpxFiles.length);
              progress.subTitle = '' + (index + 1 + previousZipEntries) + '/' + (nbFiles + zipEntries);
              progress.addWorkDone(1);
              const done: ({trailUuid: string, tags: string[][], source?: string})[] = [];
              const readNextZipEntry = (entryIndex: number) => {
                const gpxFile = gpxFiles[entryIndex];
                return gpxFile.async('arraybuffer')
                .then(arraybuffer => {
                  const r = importGpx(injector, arraybuffer, collection.getContentOwner(), collection.uuid, zip, TrailSourceType.FILE_IMPORT, filename + '/' + gpxFile.name, Date.now());
                  for (const rt of r) allDone.push(rt.allDone.catch(() => null)); // NOSONAR
                  void Promise.all(r.map(rt => rt.allDone)).then(() => { // NOSONAR
                    progress.subTitle = '' + (index + 1 + previousZipEntries + entryIndex + 1) + '/' + (nbFiles + zipEntries);
                    progress.addWorkDone(1);
                  });
                  return Promise.all(r.map(rt => rt.imported));
                })
                .then(result => {
                  done.push(...result);
                  if (entryIndex === gpxFiles.length - 1) {
                    injector.get(StoreService).resumeSync(syncPause);
                    resolve(done);
                  } else {
                    injector.get(StoreService).keepPauseSync(syncPause);
                    void readNextZipEntry(entryIndex + 1);
                  }
                })
                .catch((e) => {
                  logger.error('Error importing from zip', filename, e);
                  zipErrors.push(new I18nError('errors.import.file_not_imported', [filename + '/' + gpxFile.name, e]));
                  progress.subTitle = '' + (index + 1 + previousZipEntries + entryIndex + 1) + '/' + (nbFiles + zipEntries);
                  progress.addWorkDone(1);
                  if (entryIndex === gpxFiles.length - 1) {
                    injector.get(StoreService).resumeSync(syncPause);
                    resolve(done);
                  } else {
                    void readNextZipEntry(entryIndex + 1);
                  }
                });
              };
              void readNextZipEntry(0);
            });
          });
        }
      }
      return Promise.all(importGpx(injector, file, collection.getContentOwner(), collection.uuid, undefined, TrailSourceType.FILE_IMPORT, filename, Date.now()).map(i => i.allDone))
      .then(result => {
        allDone.push(Promise.resolve(result));
        progress.subTitle = '' + (index + 1 + zipEntries) + '/' + (nbFiles + zipEntries);
        progress.addWorkDone(1);
        return [...result];
      }).catch((e) => {
        progress.subTitle = '' + (index + 1 + zipEntries) + '/' + (nbFiles + zipEntries);
        progress.addWorkDone(1);
        throw new I18nError('errors.import.file_not_imported', [filename, e]);
      })
    },
    ondone: (progress: Progress | undefined, imported: ({trailUuid: string, tags: string[][], source?: string})[][], errors: any[]) => {
      void Promise.all(allDone).then(() => {
        progress?.done();
        if (errors.length > 0) {
          logger.error('Error importing files', errors);
          injector.get(ErrorService).addErrors(errors);
        }
        if (zipErrors.length > 0) {
          logger.error('Error importing zip', zipErrors);
          injector.get(ErrorService).addErrors(zipErrors);
        }
        const importedTrails = imported.flat();
        void finishImport(injector, importedTrails, collection);
      });
    }
  });
}

export function importGpx( // NOSONAR
  injector: Injector,
  file: ArrayBuffer,
  owner: string,
  collectionUuid: string,
  zip: any,
  sourceType: TrailSourceType | undefined, source: string | undefined, sourceDate: number | undefined
): {
  imported: Promise<{trailUuid: string, tags: string[][], source?: string}>,
  allDone: Promise<{trailUuid: string, tags: string[][], source?: string}>
}[] {
  try {
    const imported = GpxFormat.importGpx(file, owner, collectionUuid, injector.get(PreferencesService), injector.get(OfflineMapService), injector.get(WorkerService), injector.get(TrackComputedDataCacheService), injector.get(NetworkService), sourceType, source, sourceDate);
    return imported.map(i => importGpxTrail(i, injector, zip));
  } catch (e) {
    return [{ imported: Promise.reject(e), allDone: Promise.reject(e) }];
  }
}


function importGpxTrail(
  imported: ImportedTrail,
  injector: Injector,
  zip: any,
): {
  imported: Promise<{trailUuid: string, tags: string[][], source?: string}>,
  allDone: Promise<{trailUuid: string, tags: string[][], source?: string}>
} {
  try {
    if (imported.tracks.length === 1) {
      const improved = injector.get(TrackEditionService).applyDefaultImprovments(imported.tracks[0]);
      if (!improved.isEquals(imported.tracks[0])) {
        imported.trail.currentTrackUuid = improved.uuid;
        imported.tracks.push(improved);
      }
    }
    let result$: Promise<any> = Promise.resolve(true);
    injector.get(TrackEditionService).computeFinalMetadata(imported.trail, imported.tracks.at(-1)!);
    const dbDone = new Promise<any>(resolve => {
      const done = new CompositeOnDone(() => resolve(true));
      injector.get(TrackService).create(imported.tracks[0], done.add());
      if (imported.tracks.length > 1)
        injector.get(TrackService).create(imported.tracks.at(-1)!, done.add());
      injector.get(TrailService).create(imported.trail, done.add());
      done.start();
    });
    const result = {trailUuid: imported.trail.uuid, tags: imported.tags, source: imported.source};
    // photos
    if (imported.photos.length > 0 && zip) {
      const photoService = injector.get(PhotoService);
      for (const photoDto of imported.photos) {
        const filename = imported.photosFilenames.get(photoDto);
        if (filename) {
          const zipEntry = zip.file(filename);
          if (zipEntry) {
            result$ = result$
            .then(() => zipEntry.async('arraybuffer'))
            .then(photoFile => firstValueFrom(
              photoService.addPhoto(
                imported.trail.owner,
                imported.trail.uuid,
                photoDto.description ?? '',
                photoDto.index ?? 1,
                photoFile,
                photoDto.dateTaken,
                photoDto.dateTakenTzOffset,
                photoDto.latitude,
                photoDto.longitude,
                photoDto.cover,
              )
            ));
          }
        }
      }
    }
    return { imported: result$.then(() => result), allDone: result$.then(() => dbDone).then(() => result) };
  } catch (e) {
    return { imported: Promise.reject(e), allDone: Promise.reject(e) };
  }
}

export function finishImport(injector: Injector, imported: {trailUuid: string, tags: string[][], source?: string}[], collection: TrailCollection): Promise<any> {
  if (imported.length === 0) return Promise.resolve(true);
  return importTags(injector, imported, collection)
  .then(() => importFromSources(injector, imported))
  .then(() => proposeElevationDownload(injector, imported, collection));
}

function importTags(injector: Injector, imported: ({trailUuid: string, tags: string[][]} | undefined)[], collection: TrailCollection): Promise<any> {
  const allTags: string[][] = [];
  for (const trail of imported) {
    if (trail && trail.tags.length > 0) {
      for (const tag of trail.tags) {
        if (!allTags.some(t => Arrays.sameContent(t, tag))) allTags.push(tag);
      }
    }
  }
  if (allTags.length === 0) return Promise.resolve(true);
  return Promise.all([import('../../components/import-tags-popup/import-tags-popup.component'), import('@ionic/angular/modal-controller')])
  .then(modules => injector.get(modules[1].ModalController).create({
    component: modules[0].ImportTagsPopupComponent,
    backdropDismiss: false,
    componentProps: {
      collection,
      tags: allTags,
      toImport: filterItemsDefined(imported),
    }
  }))
  .then(modal => {
    void modal.present();
    return modal.onDidDismiss();
  });
}

function importFromSources(injector: Injector, imported: {trailUuid: string, tags: string[][], source?: string}[]): Promise<any> {
  let toImport = imported.filter(t => !!t.source);
  if (toImport.length === 0) return Promise.resolve(true);
  const fetchService = injector.get(FetchSourceService);
  return new Promise(resolve => {
    fetchService.waitReady$().subscribe(r => {
      if (!r) {
        resolve(true);
        return;
      }
      toImport = toImport.filter(t => fetchService.canFetchTrailInfo(t.source!));
      if (toImport.length === 0) {
        resolve(true);
        return;
      }
      void Promise.all([import('../../components/fetch-source-popup/fetch-source-popup.component'), import('@ionic/angular/modal-controller')])
      .then(modules => injector.get(modules[1].ModalController).create({
        component: modules[0].FetchSourcePopupComponent,
        backdropDismiss: false,
        componentProps: {
          trails: toImport.map(t => ({trailUuid: t.trailUuid, source: t.source!})),
        }
      }))
      .then(modal => {
        void modal.present();
        return modal.onDidDismiss();
      })
      .then(resolve);
    });
  });
}

async function proposeElevationDownload(injector: Injector, imported: {trailUuid: string, tags: string[][], source?: string}[], collection: TrailCollection) {
  if (imported.length === 0) return true;
  const owner = collection.getContentOwner();
  const tracks = await firstValueFrom(combineLatest(imported.map(t =>
    injector.get(TrailService).getTrail$(t.trailUuid, owner).pipe(
      firstTimeout(t => !!t, 5000, () => null as Trail | null),
      switchMap(t => t ? injector.get(TrackService).getFullTrack$(t.currentTrackUuid, owner) : of(undefined)),
      firstTimeout(t => t !== null, 5000, () => undefined as Track | null | undefined),
    )
  )));
  const missingElevation = tracks.filter(track => !!track && !track.getAllPoints().some(p => p.ele !== undefined)) as Track[];
  if (missingElevation.length === 0) return true;
  const i18n = injector.get(I18nService);
  const alertController = await import('@ionic/angular/alert-controller').then(m => injector.get(m.AlertController));
  const alert = await alertController.create({
    header: i18n.texts.alertNoElevation.title,
    message: i18n.texts.alertNoElevation.message,
    buttons: [{
      text: i18n.texts.buttons.yes,
      role: 'ok'
    }, {
      text: i18n.texts.buttons.no,
      role: 'cancel'
    }]
  });
  void alert.present();
  return alert.onDidDismiss().then(result => {
    if (result.role !== 'ok') return true;
    const next = (index: number): Promise<any> => {
      return firstValueFrom(injector.get(GeoService).fillTrackElevation(missingElevation[index], true))
      .then(() => injector.get(TrackService).update(missingElevation[index]))
      .then(() => index < missingElevation.length - 1 ? next(index + 1) : true);
    };
    return next(0);
  });
}
