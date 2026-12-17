import { ChangeDetectorRef, Component, Input } from '@angular/core';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { ModalController } from '@ionic/angular/modal-controller';
import { TrailCollection } from '@trailence/model/trail-collection';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { TranslatedString } from '@trailence/services/i18n/i18n-string';
import { TrailCollectionType } from '@trailence/model/dto/trail-collection';

@Component({
  selector: 'app-import-gpx-popup',
  template: `
<ion-header>
  <ion-toolbar color="primary">
    <ion-title>
      <ion-label>{{i18n.texts.pages.import_gpx_popup.title}}</ion-label>
    </ion-title>
  </ion-toolbar>
</ion-header>
<ion-content class="ion-padding">

  <div style="margin-bottom: 15px;">
    {{getMessage()}}
  </div>

  <ion-radio-group (ionChange)="setCollectionByKey($event.detail.value)" [value]="collection ? collection.uuid + '#' + collection.owner : undefined">
    @for (collection of collections; track collection.uuid) {
      <div><ion-radio labelPlacement="end" value="{{collection.uuid + '#' + collection.owner}}">{{ collectionName(collection) }}</ion-radio></div>
    }
  </ion-radio-group>

  <div style="display: flex; flex-direction: row; align-items: center; justify-content: center;">
    <ion-button fill="clear" color="secondary" (click)="newCollection()">{{i18n.texts.pages.trails.actions.new_collection}}</ion-button>
  </div>

</ion-content>
<ion-footer>
  <ion-toolbar color="footer">
    <ion-buttons slot="end">
      <ion-button color="success" [disabled]="!collection" (click)="ok()">{{i18n.texts.buttons.confirm}}</ion-button>
      <ion-button (click)="cancel()">{{i18n.texts.buttons.cancel}}</ion-button>
    </ion-buttons>
  </ion-toolbar>
</ion-footer>
`,
  styleUrls: [],
  imports: [IonRadioGroup, IonRadio, IonButton, IonButtons, IonFooter, IonLabel, IonTitle, IonToolbar, IonContent, IonHeader]
})
export class ImportGpxPopupComponent {

  @Input() filename?: string;
  @Input() onDone!: (collection: TrailCollection) => void;

  collection?: TrailCollection;

  collections: TrailCollection[] = [];

  constructor(
    public i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly collectionService: TrailCollectionService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {
    this.collectionService.getMyCollectionsReady$().subscribe(collections => {
      this.collections = collections;
      this.changeDetector.detectChanges();
    });
  }

  getMessage(): string {
    return new TranslatedString('pages.import_gpx_popup.message', [this.filename ? ' "' + this.filename + '" ' : ' ']).translate(this.i18n);
  }

  collectionName(collection: TrailCollection): string {
    if (collection.type != TrailCollectionType.MY_TRAILS || collection.name.length > 0) return collection.name;
    return this.i18n.texts.my_trails;
  }

  setCollectionByKey(key: string): void {
    const i = key.indexOf('#');
    const uuid = key.substring(0, i);
    const owner = key.substring(i + 1);
    this.collection = this.collections.find(c => c.uuid === uuid && c.owner === owner);
  }

  newCollection(): void {
    this.collectionService.collectionPopup(undefined, false)
    .then(result => {
      if (result.role !== 'apply' || !result.data) return;
      const col = result.data as TrailCollection;
      this.collection = col;
      this.changeDetector.detectChanges();
    });
  }

  ok(): void {
    this.onDone(this.collection!);
    void this.modalController.dismiss(null, 'ok');
  }

  cancel(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

}
