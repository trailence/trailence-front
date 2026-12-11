import { Injectable, Injector } from '@angular/core';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { ANONYMOUS_USER, AuthService } from '../auth/auth.service';
import { TrailCollection } from '@trailence/model/trail-collection';
import { Router } from '@angular/router';
import { Trail } from '@trailence/model/trail';
import { combineLatest, first, firstValueFrom, map, Observable, of, switchMap } from 'rxjs';
import { TrailCollectionService } from './trail-collection.service';
import { TraceRecorderService } from '../trace-recorder/trace-recorder.service';
import { isPublicationCollection, isPublicationLockedCollection, SHARED_OWNER_PREFIX, TrailCollectionType } from '@trailence/model/dto/trail-collection';
import { Track } from '@trailence/model/track';
import { TrackService } from './track.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { TrailService } from './trail.service';
import { MyPublicTrailsService } from './my-public-trails.service';
import { MySelectionService } from './my-selection.service';
import { TrackMetadataSnapshot } from '@trailence/model/snapshots';
import { I18nService } from '../i18n/i18n.service';
import { ModerationService } from '../moderation/moderation.service';
import { environment } from '@env/environment';
import Trailence from '../trailence.service';
import { TrailLinkService } from './link.service';
import { LiveGroupService } from '../live-group/live-group.service';
import { NULL_UUID } from '@trailence/utils/string-utils';
import { Platform } from '@ionic/angular/platform';

@Injectable({providedIn: 'root'})
export class TrailMenuService {

  constructor(
    private readonly injector: Injector
  ) {}

  public trailToCompare: Trail | undefined;

  public getTrailsMenu(trails: Trail[], fromTrail: boolean = false, fromCollection: TrailCollection | undefined = undefined, onlyGlobal: boolean = false, isAll: boolean = false, isModeration: boolean = false): MenuItem[] { // NOSONAR
    const menu: MenuItem[] = [];
    const email = this.injector.get(AuthService).email;
    if (trails.length === 1 && trails[0].fromModeration) isModeration = true;
    const hasFake = trails.some(t => t.collectionUuid === NULL_UUID);
    const allOwned = email && !hasFake && trails.every(t => t.owner === email);
    const allEditable = allOwned || (!hasFake && trails.every(t => (email && t.owner === email) || t.owner.startsWith(SHARED_OWNER_PREFIX)));

    let inTools = false;
    let addTools = () => {
      if (inTools) return;
      menu.push(new MenuItem());
      inTools = true;
    };

    // --- prepare ---

    if (!onlyGlobal && !fromTrail && trails.length === 1 && !hasFake) {
      menu.push(new MenuItem().setIcon('enter').setI18nLabel('pages.trail.actions.open')
        .setAction(() => this.openTrail(trails[0])))
    }

    if (!onlyGlobal && trails.length > 0 && !isPublicationCollection(fromCollection?.type) && !isModeration && !hasFake) {
      if (menu.length > 0 || trails.length === 1)
        menu.splice(0,0, new MenuItem().setSectionTitle(true).setI18nLabel('pages.trails.actions.prepare').setTextColor('medium'));

      menu.push(new MenuItem().setIcon('download').setI18nLabel('pages.trail.actions.download_map')
        .setAction(() => import('../functions/map-download').then(m => m.openMapDownloadDialog(this.injector, trails))));
      if (trails.length === 1) {
        menu.push(new MenuItem().setIcon('car').setI18nLabel('pages.trail.actions.go_to_departure')
        .setAction(() => import('../functions/go-to-departure').then(m => m.goToDeparture(this.injector, trails[0]))));
        if (email)
          menu.push(new MenuItem().setIcon('play-circle').setI18nLabel('trace_recorder.start_this_trail')
          .setAction(() => {
            void this.injector.get(TraceRecorderService).start(trails[0]);
            const url = '/trail/' + trails[0].owner + '/' + trails[0].uuid;
            const router = this.injector.get(Router);
            if (!router.url.includes(url)) void router.navigateByUrl(url);
          }));
      }
    }

    // --- modify ---

    const uniqueCollection = email ? this.getUniqueCollection(trails, email) : undefined;

    if (((allEditable && fromCollection && !isPublicationLockedCollection(fromCollection.type)) || isModeration) && !onlyGlobal) {
      if (uniqueCollection) {
        menu.push(new MenuItem().setSectionTitle(true).setI18nLabel('pages.trails.actions.modify').setTextColor('medium'));
        if (trails.length === 1) {
          menu.push(
            new MenuItem().setIcon('edit-text').setI18nLabel('pages.trails.actions.rename')
              .setAction(() => import('../functions/trail-rename').then(m => m.openRenameTrailDialog(this.injector, trails[0]))),
            new MenuItem().setIcon('date').setI18nLabel('pages.trails.actions.edit_date')
              .setAction(() => this.openTrailDatePopup(trails[0], undefined)),
            new MenuItem().setIcon('location').setI18nLabel('pages.trails.actions.edit_location')
              .setAction(() => import('../../components/location-popup/location-popup.component').then(m => m.openLocationDialog(this.injector, trails[0]))),
          );
        }
        menu.push(new MenuItem().setIcon('hiking').setI18nLabel('pages.trails.actions.edit_activity')
          .setAction(() => import('../../components/select/activity/select-activity-popup').then(m => m.openActivityDialog(this.injector, trails))));
        if (!!fromCollection && !isModeration && !isPublicationCollection(fromCollection.type) && uniqueCollection.uuid === fromCollection.uuid && uniqueCollection.owner === fromCollection.owner) {
          menu.push(new MenuItem().setIcon('tags').setI18nLabel('pages.trails.tags.menu_item')
            .setAction(() => import('../../components/tags/tags.component').then(m => m.openTagsDialog(this.injector, trails, fromCollection))));
        }
      }
    }

    // --- share ---

    const beforeShare = menu.length;

    if (!onlyGlobal && !hasFake &&
      trails.length === 1 &&
      ((allOwned && fromCollection && !isPublicationLockedCollection(fromCollection.type)) || isModeration) &&
      !this.injector.get(MyPublicTrailsService).myPublicTrails$.value.some(p => p.privateUuid === trails[0].uuid) &&
      !this.injector.get(TrailService).getAllNow().some(t => t.publishedFromUuid === trails[0].uuid)
    ) {
      menu.push(
        new MenuItem().setIcon('web').setI18nLabel('publications.publish')
          .setDisabled(() => email === ANONYMOUS_USER)
          .setAction(() => this.startPublication(trails[0])),
      );
    }

    if (trails.length > 0 && !hasFake && fromCollection && !isPublicationCollection(fromCollection.type) && email && trails.every(t => t.owner !== ANONYMOUS_USER && t.owner === email) &&
      (onlyGlobal || fromCollection.uuid === uniqueCollection?.uuid && fromCollection.owner === uniqueCollection?.owner && fromCollection.owner === email)) {
      menu.push(new MenuItem().setIcon('share').setI18nLabel('pages.trails.actions.share_' + (onlyGlobal ? 'global' : trails.length === 1 ? 'trail' : 'trails'))
        .setAction(() => import('../../components/share-popup/share-popup.component')
          .then(m => m.openSharePopup(this.injector, fromCollection, onlyGlobal ? [] : trails))
        ));
    }

    if (trails.length === 1 && !onlyGlobal && !hasFake && trails[0].owner === 'trailence' && trails[0].source?.startsWith(environment.baseUrl)) {
      // public trail
      const link = trails[0].source;
      if (this.injector.get(Platform).is('capacitor')) {
        menu.push(new MenuItem().setIcon('share').setI18nLabel('pages.trails.actions.share_link')
          .setAction(() => {
            void Trailence.share({link, title: trails[0].name});
          })
        );
      } else {
        menu.push(new MenuItem().setIcon('link').setI18nLabel('pages.trails.actions.copy_link')
          .setAction(() => {
            void navigator.clipboard.writeText(link);
          })
        );
      }
    }

    if (trails.length === 1 && !onlyGlobal && allEditable && !isPublicationCollection(fromCollection?.type)) {
      // public link
      menu.push(
        new MenuItem()
          .setIcon('link')
          .setI18nLabel('pages.trails.actions.' + (this.injector.get(TrailLinkService).getLinkForTrail(trails[0].owner, trails[0].uuid) ? 'edit_link' : 'create_link'))
          .setAction(() => import('../../components/trail-link-popup/trail-link-popup.component').then(m => m.openTrailLink(this.injector, trails[0].owner, trails[0].uuid))),
      );
    }

    if (trails.length === 1 && !onlyGlobal && !hasFake && this.injector.get(Platform).is('capacitor')) {
      // open in platform app
      menu.push(new MenuItem().setIcon('open-link').setI18nLabel('pages.trails.actions.open_gpx')
        .setAction(() =>
          import('../functions/export')
          .then(m => m.exportStandardGpx(this.injector, trails[0], 'current'))
          .then(gpx => {
            if (!gpx) return;
            return gpx.data.toBase64().then(base64 => Trailence.shareFile({filename: gpx.filename, data: base64}));
          })
        )
      );
    }

    if (menu.length > beforeShare + 1) {
      menu.splice(beforeShare, 0, new MenuItem().setSectionTitle(true).setI18nLabel('pages.trails.actions.share_section').setTextColor('medium'));
    } else {
      menu.splice(beforeShare, 0, new MenuItem());
    }

    // --- others ---

    if (!isPublicationCollection(fromCollection?.type) && email && !onlyGlobal && !isModeration && trails.length > 0) {
      addTools();
      // my selection
      const hasAbsent = () => {
        const sel = this.injector.get(MySelectionService).getMySelectionNow();
        for (const trail of trails) {
          const isInSelection = sel.some(s => s.owner === trail.owner && s.uuid === trail.uuid);
          if (!isInSelection) return true;
        }
        return false;
      };
      const hasPresent = () => {
        const sel = this.injector.get(MySelectionService).getMySelectionNow();
        for (const trail of trails) {
          const isInSelection = sel.some(s => s.owner === trail.owner && s.uuid === trail.uuid);
          if (isInSelection) return true;
        }
        return false;
      };
      menu.push(
        new MenuItem().setIcon('star-filled').setI18nLabel('pages.trails.actions.add_to_my_selection')
        .setTextColor('my-selection')
        .setVisible(() => hasAbsent())
        .setAction(() => this.addToMySelection(trails)),
        new MenuItem().setIcon('star-empty').setI18nLabel('pages.trails.actions.remove_from_my_selection')
        .setTextColor('my-selection')
        .setVisible(() => hasPresent())
        .setAction(() => this.removeFromMySelection(trails))
      );
    }

    if (trails.length === 2 && email && !onlyGlobal && !hasFake) {
      addTools();
      // compare
      menu.push(new MenuItem().setIcon('compare').setI18nLabel('pages.trail.actions.compare')
        .setAction(() => {
          this.trailToCompare = undefined;
          const router = this.injector.get(Router);
          void router.navigateByUrl('/trail/' + encodeURIComponent(trails[0].owner) + '/' + trails[0].uuid + '/' + encodeURIComponent(trails[1].owner) + '/' + trails[1].uuid + '?from=' + encodeURIComponent(router.url));
        })
      );
    }

    if (trails.length === 1 && !onlyGlobal && !hasFake) {
      // compare
      if (this.trailToCompare) {
        addTools();
        menu.push(new MenuItem().setIcon('compare').setI18nLabel('pages.trail.actions.compare_with_this_one').setAction(() => {
          const trail1 = this.trailToCompare!;
          this.trailToCompare = undefined;
          const router = this.injector.get(Router);
          void router.navigateByUrl('/trail/' + encodeURIComponent(trail1.owner) + '/' + trail1.uuid + '/' + encodeURIComponent(trails[0].owner) + '/' + trails[0].uuid + '?from=' + encodeURIComponent(router.url));
        }).setDisabled(this.trailToCompare === trails[0]));
      } else if (email) {
        addTools();
        menu.push(new MenuItem().setIcon('compare').setI18nLabel('pages.trail.actions.compare_with').setAction(() => {
          this.trailToCompare = trails[0];
          const i18n = this.injector.get(I18nService).texts;
          void import('@ionic/angular/alert-controller').then(m =>this.injector.get(m.AlertController).create({
            header: i18n.pages.trail.actions.compare_with,
            message: i18n.pages.trail.actions.compare_with_explanation,
            buttons: [{
              text: i18n.buttons.ok,
              role: 'cancel'
            }]
          }))
          .then(a => a.present());
        }));
      }
    }

    // merge
    if (trails.length > 1 && fromCollection && !isPublicationCollection(fromCollection.type) && !onlyGlobal && !hasFake) {
      addTools();
      menu.push(new MenuItem().setIcon('merge').setI18nLabel('pages.trail.actions.merge_trails')
        .setAction(() => import('../functions/merge-trails').then(m => m.mergeTrails(this.injector, trails, fromCollection.uuid))));
    }

    // import
    if (onlyGlobal && fromCollection && !isPublicationCollection(fromCollection.type)) {
      addTools();
      menu.push(new MenuItem().setIcon('add-circle').setI18nLabel('tools.import')
        .setAction(() => import('../functions/import').then(m => m.openImportTrailsDialog(this.injector, fromCollection))));
    }

    // export
    if (trails.length > 0 && !hasFake) {
      addTools();
      menu.push(new MenuItem().setIcon('export').setI18nLabel('pages.trails.actions.export' + (onlyGlobal ? '_collection' : ''))
        .setAction(() => import('../functions/export').then(m => m.exportTrails(this.injector, trails))));
    }

    if (trails.length === 1 && !onlyGlobal && !hasFake) {
      // pdf + live group
      menu.push(
        new MenuItem().setIcon('text').setI18nLabel('pages.pdf_popup.menu_label')
          .setAction(() => import('../../components/pdf-popup/pdf-popup.component').then(m => m.openPdfPopup(this.injector, trails[0]))),
        new MenuItem().setIcon('live-group').setI18nLabel('pages.live_group.trail_menu.create')
          .setAction(() => import('../../components/live-group/live-group-popup.component').then(m => m.openCreateLiveGroupPopup(this.injector, trails[0].owner, trails[0].uuid))),
        new MenuItem().setIcon('live-group').setI18nLabel('pages.live_group.trail_menu.attach')
          .setChildrenProvider(() => this.injector.get(LiveGroupService).groups$.pipe(
            map(groups => groups ? groups.filter(g => g.members.some(m => m.you && m.owner)) : []),
            map(groups => groups.map(g =>
              new MenuItem().setFixedLabel(g.name)
              .setAction(() => import('../../components/live-group/live-group-popup.component').then(m => m.openEditLiveGroupPopup(this.injector, g, trails[0].owner, trails[0].uuid)))
            )),
          ))
      );
    }

    // copy to
    if (trails.length > 0 && !isPublicationCollection(fromCollection?.type) && email && !onlyGlobal && !hasFake) {
      menu.push(
        new MenuItem(),
        new MenuItem().setIcon('collection-copy').setI18nLabel('pages.trails.actions.copy_to_collection')
        .setChildrenProvider(() => this.getCollectionsMenuItems(this.getAllCollections(trails),
          (col) => import('../functions/copy-trails').then(m => m.copyTrailsTo(this.injector, trails, col, fromTrail)))
        )
      );
    }

    // move to
    if (fromCollection && !isPublicationCollection(fromCollection.type) && !onlyGlobal && trails.length > 0 && allEditable) {
      if (fromCollection.uuid === uniqueCollection?.uuid && fromCollection.owner === uniqueCollection?.owner) {
        menu.push(
          new MenuItem().setIcon('collection-move').setI18nLabel('pages.trails.actions.move_to_collection')
          .setChildrenProvider(() => this.getCollectionsMenuItems([uniqueCollection!],
            (col) => import('../functions/copy-trails').then(m => m.moveTrailsTo(this.injector, trails, fromCollection, col)))
          ));
      }
    }

    // delete
    if (fromCollection && !onlyGlobal && trails.length > 0 && allEditable && !isPublicationLockedCollection(fromCollection.type)) {
      menu.push(
        new MenuItem(),
        new MenuItem().setIcon('trash').setI18nLabel('buttons.delete').setTextColor('danger')
          .setAction(() => import('../functions/delete-trails').then(m => m.confirmDeleteTrails(this.injector, trails, fromTrail))),
      );
    }

    // find duplicates
    if (fromCollection && onlyGlobal && trails.length > 0) {
      menu.push(
        new MenuItem(),
        new MenuItem().setIcon('compare').setI18nLabel('pages.find_duplicates.menu_label')
          .setAction(() => import('../../components/find-duplicates/find-duplicates.component').then(m => m.openFindDuplicates(this.injector, fromCollection.uuid))),
      );
    }

    // admin decline all publications
    if (isModeration && this.injector.get(AuthService).auth?.admin) {
      menu.push(
        new MenuItem(),
        new MenuItem()
          .setFixedLabel('[Admin] Decline All')
          .setTextColor('danger')
          .setAction(() => this.declineAll(trails)),
      );
    }
    return menu;
  }

  private getCollectionsMenuItems(exclude: {owner: string, uuid: string}[], action: (col: TrailCollection) => void): Observable<MenuItem[]> {
    const collectionService = this.injector.get(TrailCollectionService);
    return collectionService.getMyCollectionsReady$().pipe(
      map(cols => {
        const list = cols.filter(col => !exclude.some(e => e.uuid === col.uuid && e.owner === col.owner));
        collectionService.sort(list);
        return list.map(
          col => {
            const item = new MenuItem();
            if (col.name === '' && col.type === TrailCollectionType.MY_TRAILS)
              item.setI18nLabel('my_trails');
            else
              item.setFixedLabel(col.name);
            item.setAction(() => action(col));
            return item;
          }
        );
      }),
      map(items => {
        items.splice(0, 0, new MenuItem()
          .setI18nLabel('pages.trails.actions.new_collection')
          .setIcon('add')
          .setAction(() => {
            void this.injector.get(TrailCollectionService).collectionPopup(undefined, false)
            .then(result => {
              if (result.role !== 'apply' || !result.data) return;
              action(result.data as TrailCollection);
            });
          })
        );
        return items;
      })
    );
  }

  private getUniqueCollection(trails: Trail[], email: string): {contentOwner: string, owner: string, uuid: string} | undefined {
    if (trails.length === 0) return undefined;
    const uuid = trails[0].collectionUuid;
    const contentOwner = trails[0].owner;
    for (let i = 1; i < trails.length; ++i) {
      if (trails[i].collectionUuid !== uuid || trails[i].owner !== contentOwner) return undefined;
    }
    const owner = contentOwner.startsWith(SHARED_OWNER_PREFIX) ? email : contentOwner;
    return {contentOwner, owner, uuid};
  }

  private getAllCollections(trails: Trail[]): {owner: string, uuid: string}[] {
    const result: {owner: string, uuid: string}[] = [];
    for (const trail of trails) {
      if (!result.some(r => r.owner === trail.owner && r.uuid === trail.collectionUuid))
        result.push({owner: trail.owner, uuid: trail.collectionUuid});
    }
    return result;
  }

  public async openTrailDatePopup(trail: Trail, track: Track | TrackMetadataSnapshot | undefined) {
    const getTrackDate$ = track ? of(track.startDate) : this.injector.get(TrackService).getMetadata$(trail.currentTrackUuid, trail.owner).pipe(filterDefined(), map(t => t?.startDate), first());
    const modal = await Promise.all([
      firstValueFrom(getTrackDate$),
      import('../../components/datetime-popup/datetime-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]).then(([defaultDate, module, mc]) => this.injector.get(mc.ModalController).create({
      component: module.DateTimePopup,
      componentProps: {
        timestamp: trail.date ?? defaultDate,
        defaultTimestamp: defaultDate,
        maxTimestamp: Date.now(),
        withTimezone: true,
        timezoneOffset: trail.dateTzOffset,
      },
      backdropDismiss: true,
      cssClass: 'small-modal',
    }));
    await modal.present();
    const result = await modal.onDidDismiss();
    if (result.role !== 'ok') return false;
    return new Promise<boolean>(resolve => this.injector.get(TrailService).doUpdate(trail, t => {
      t.date = result.data.timestamp;
      t.dateTzOffset = result.data.timezoneOffset;
    }, () => resolve(true)));
  }

  public async startPublication(trail: Trail) {
    const modules = await Promise.all([
      import('../../components/trail/start-publication-modal/start-publication-modal.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].StartPublicationModal,
      componentProps: {
        trail
      },
      cssClass: 'medium-modal'
    });
    await modal.present();
  }

  public addToMySelection(trails: Trail[]): void {
    this.injector.get(MySelectionService).getMySelection().pipe(
      first(),
      switchMap(current => {
        const newSelection = trails.filter(t => !current.some(c => c.owner === t.owner && c.uuid === t.uuid)).map(t => ({owner: t.owner, uuid: t.uuid}));
        if (newSelection.length === 0) return of([]);
        return combineLatest(newSelection.map(s => this.injector.get(MySelectionService).addSelection(s.owner, s.uuid).pipe(first())));
      })
    ).subscribe();
  }

  public removeFromMySelection(trails: Trail[]): void {
    this.injector.get(MySelectionService).getMySelection().pipe(
      first(),
    ).subscribe(current => {
      for (const s of current) {
        if (trails.some(t => t.owner === s.owner && t.uuid === s.uuid))
          this.injector.get(MySelectionService).deleteSelection(s.owner, s.uuid);
      }
    });
  }

  public openTrail(trail: Trail): void {
    const router = this.injector.get(Router);
    void router.navigate(['trail', trail.owner, trail.uuid], {queryParams: { from: router.url }});
  }

  private async declineAll(trails: Trail[]) {
    const alertController = await import('@ionic/angular/alert-controller').then(m => this.injector.get(m.AlertController));
    const alert = await alertController.create({
      header: 'Decline All',
      message: 'Confirm?',
      buttons: [
        {
          text: 'Yes',
          cssClass: 'danger',
          role: 'ok',
          handler: () => alertController.dismiss(null, 'ok')
        }, {
          text: 'Cancel',
          role: 'cancel',
        }
      ]
    });
    void alert.onDidDismiss()
    .then(result => {
      if (result.role === 'ok') {
        const service = this.injector.get(ModerationService);
        for (const trail of trails)
          service.reject(trail, 'Administrator declined.', undefined);
      }
    });
    await alert.present();
  }

}
