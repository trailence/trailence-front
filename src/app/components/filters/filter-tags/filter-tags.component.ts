import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { FilterTags } from '../filter';
import { TagService } from '@trailence/services/database/tag.service';
import { Tag } from '@trailence/model/tag';
import { Subscription } from 'rxjs';
import { collection$items } from '@trailence/utils/rxjs/collection$items';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { IdGenerator } from '@trailence/utils/component-utils';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';

@Component({
    selector: 'app-filter-tags',
    templateUrl: './filter-tags.component.html',
    styleUrls: [],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonFooter, IonButtons, IonCheckbox, IonRadio, IonRadioGroup, IonContent, IonLabel, IonTitle, IonToolbar, IonHeader, IonIcon, IonModal, IonButton]
})
export class FilterTagsComponent implements OnInit, OnDestroy {

  @Input() collectionUuid!: string;
  @Input() filter!: FilterTags;
  @Output() filterChange = new EventEmitter<FilterTags>();

  id = IdGenerator.generateId();
  tags: Tag[] = [];
  tagsByUuid = new Map<string, Tag>();

  private subscription?: Subscription;

  constructor(
    public i18n: I18nService,
    private readonly tagService: TagService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {
  }

  ngOnInit(): void {
    this.subscription = this.tagService.getAllTags$().pipe(collection$items())
    .subscribe(
      allTags => {
        this.tags = allTags.filter(t => t.collectionUuid === this.collectionUuid);
        this.tagsByUuid.clear();
        for (const tag of this.tags) this.tagsByUuid.set(tag.uuid, tag);
        this.changeDetector.detectChanges();
      }
    );
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  updateType(value: any): void {
    this.filter.type = value;
    if (value === 'onlyWithAnyTag' || value === 'onlyWithoutAnyTag')
      this.filter.tagsUuids = [];
    this.filterChange.emit(this.filter);
    this.changeDetector.detectChanges();
  }

  updateTagSelection(tag: Tag, selected: boolean): void {
    const index = this.filter.tagsUuids.indexOf(tag.uuid);
    if (selected) {
      if (index < 0) {
        this.filter.tagsUuids.push(tag.uuid);
        this.filterChange.emit(this.filter);
        this.changeDetector.detectChanges();
      }
    } else if (index >= 0) {
      this.filter.tagsUuids.splice(index, 1);
      this.filterChange.emit(this.filter);
      this.changeDetector.detectChanges();
    }
  }

}
