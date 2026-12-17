import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { first, map, of, switchMap, zip } from 'rxjs';
import { Tag } from '@trailence/model/tag';
import { TagService } from '@trailence/services/database/tag.service';
import { firstTimeout } from '@trailence/utils/rxjs/first-timeout';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { ModalController } from '@ionic/angular/modal-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { Arrays } from '@trailence/utils/arrays';
import { Progress, ProgressService } from '@trailence/services/progress/progress.service';
import { TrailCollection } from '@trailence/model/trail-collection';

class ResolvedTag {
  constructor(
    public fullName: string,
    public resolvedUuid: string | null,
    public tree: {name: string, uuid: string | null}[],
  ) {}
}

@Component({
    selector: 'app-import-tags-popup',
    templateUrl: './import-tags-popup.component.html',
    styleUrls: ['./import-tags-popup.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonButton, IonContent, IonLabel, IonIcon, IonTitle, IonToolbar, IonHeader]
})
export class ImportTagsPopupComponent  implements OnInit {

  @Input() collection!: TrailCollection;
  @Input() tags!: string[][];
  @Input() toImport!: {trailUuid: string, tags: string[][]}[];
  @Input() type = 'import';

  resolvedTags?: ResolvedTag[];
  hasExisting = false;
  hasMissing = false;

  constructor(
    public i18n: I18nService,
    private readonly tagService: TagService,
    private readonly modalController: ModalController,
    private readonly progressService: ProgressService,
  ) { }

  ngOnInit() {
    this.tagService.getAllTags$().pipe(
      switchMap(tags => {
        if (tags.length === 0) return of([]);
        return zip(tags.map(tag => tag.pipe(firstTimeout(t => !!t, 5000, () => null as (Tag | null)))));
      }),
      first(),
      map(tags => tags.filter(tag => !!tag && tag.collectionUuid === this.collection.uuid && tag.owner === this.collection.getContentOwner()) as Tag[])
    ).subscribe(
      existingTags => {
        this.resolvedTags = this.tags.map(
          names => {
            const fullName = names.join('/');
            const tree: {name: string, uuid: string | null}[] = [];
            let parentUuid: string | null | undefined = null;
            for (const name of names) {
              const tag: Tag | undefined = parentUuid === undefined ? undefined : existingTags.find(t => t.parentUuid === parentUuid && t.name === name);
              tree.push({name, uuid: tag?.uuid ?? null});
              parentUuid = tag?.uuid ?? undefined;
            }
            const uuid = tree.at(-1)?.uuid;
            if (uuid) this.hasExisting = true; else this.hasMissing = true;
            return new ResolvedTag(fullName, uuid ?? null, tree);
          }
        );
      }
    );
  }

  import(existing: boolean, missing: boolean): void {
    const progress = this.progressService.create(this.i18n.texts.pages.import_tags_popup['title_' + this.type], 1);
    if (existing) this.importExisting(progress);
    if (missing) this.importMissing(progress);
    this.close('ok');
    progress.addWorkDone(1);
  }

  private importMissing(progress: Progress): void {
    let maxLevel = 0;
    for (const resolved of this.resolvedTags!) {
      maxLevel = Math.max(maxLevel, resolved.tree.length - 1);
    }
    for (let level = 0; level <= maxLevel; level++)
      this.importMissingLevel(level, progress);
  }

  private importMissingLevel(level: number, progress: Progress): void {
    for (const resolved of this.resolvedTags!) {
      if (resolved.tree[level].uuid) continue;
      const tag = new Tag({
        collectionUuid: this.collection.uuid,
        owner: this.collection.getContentOwner(),
        name: resolved.tree[level].name,
        parentUuid: level > 0 ? resolved.tree[level - 1].uuid! : undefined,
      });
      progress.addWorkToDo(1);
      this.tagService.create(tag, () => progress.addWorkDone(1));
      resolved.tree[level].uuid = tag.uuid;
      if (resolved.tree.length === level + 1) {
        const resolvedTags = resolved.tree.map(node => node.name);
        this.addTrailTags(tag, resolvedTags, progress);
      }
    }
  }

  private addTrailTags(tag: Tag, resolvedTags: string[], progress: Progress): void {
    const toCreate: {trailUuid: string, tagUuid: string}[] = [];
    for (const trail of this.toImport) {
      for (const tags of trail.tags) {
        if (Arrays.sameContent(tags, resolvedTags)) {
          if (toCreate.length === 0)
            progress.addWorkToDo(1);
          toCreate.push({trailUuid: trail.trailUuid, tagUuid: tag.uuid});
        }
      }
    }
    if (toCreate.length > 0)
      this.tagService.addTrailTags(tag.owner, toCreate, () => progress.addWorkDone(1));
  }

  private importExisting(progress: Progress): void { // NOSONAR
    const toCreate: {trailUuid: string, tagUuid: string}[] = [];
    for (const resolved of this.resolvedTags!) {
      const uuid = resolved.tree.at(-1)?.uuid;
      if (!uuid) continue;
      const resolvedTags = resolved.tree.map(node => node.name);
      for (const trail of this.toImport) {
        for (const tags of trail.tags) {
          if (Arrays.sameContent(tags, resolvedTags)) {
            if (toCreate.length === 0)
              progress.addWorkToDo(1);
            toCreate.push({trailUuid: trail.trailUuid, tagUuid: uuid});
          }
        }
      }
    }
    if (toCreate.length > 0)
      this.tagService.addTrailTags(this.collection.owner, toCreate, () => progress.addWorkDone(1));
  }

  close(role: string): void {
    void this.modalController.dismiss(null, role);
  }

}
