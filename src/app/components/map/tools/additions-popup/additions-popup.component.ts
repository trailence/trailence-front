import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { MapAdditionsOptions } from '@trailence/services/map/map-additions.service';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonButton } from '@ionic/angular/ion-button';
import { ModalController } from '@ionic/angular/modal-controller';
import { FormsModule } from '@angular/forms';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { MapLayer } from '@trailence/services/map/layers/map-layer';

@Component({
  template: `
  <div class="modal-header">
    <div>{{i18n.texts.mapAdditions.title}}</div>
    <ion-button size="small" fill="clear" color="dark" (click)="close()">
      <ion-icon name="cross"></ion-icon>
    </ion-button>
  </div>
  <div class="modal-content">
    @for (overlay of overlays; track overlay.name) {
      <div>
        <ion-checkbox [checked]="selectedOverlays.includes(overlay.name)" labelPlacement="end" (ionChange)="selectOverlay(overlay.name, $event.detail.checked)">
          <ion-label>{{i18n.texts.mapAdditions.overlays[overlay.name] ?? overlay.displayName}}</ion-label>
        </ion-checkbox>
      </div>
    }
    <div class="section-title">
      {{i18n.texts.mapAdditions.only_zoom_10}}
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.guidepost" labelPlacement="end" (ngModelChange)="emitChange()">
        <ion-icon name="poi-guidepost"></ion-icon>
        <ion-label>{{i18n.texts.mapAdditions.guidepost}}</ion-label>
      </ion-checkbox>
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.waterPoint" labelPlacement="end" (ngModelChange)="emitChange()">
        <ion-icon name="poi-water"></ion-icon>
        <ion-label>{{i18n.texts.mapAdditions.water}}</ion-label>
      </ion-checkbox>
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.toilets" labelPlacement="end" (ngModelChange)="emitChange()">
        <ion-icon name="poi-toilets"></ion-icon>
        <ion-label>{{i18n.texts.mapAdditions.toilets}}</ion-label>
      </ion-checkbox>
    </div>
    <div class="section-title">
      {{i18n.texts.mapAdditions.way_foot}}
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.forbiddenWays" labelPlacement="end" (ngModelChange)="emitChange()">
        <svg width="24px" height="4px" viewBox="0 0 24 4"><path stroke="var(--way-forbidden-color)" stroke-width="6" stroke-dasharray="4 2" fill="none" d="M0 0 H24"/></svg>
        <ion-label>{{i18n.texts.mapAdditions.way_forbidden}}</ion-label>
      </ion-checkbox>
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.permissiveWays" labelPlacement="end" (ngModelChange)="emitChange()">
        <svg width="24px" height="4px" viewBox="0 0 24 4"><path stroke="var(--way-permissive-color)" stroke-width="6" stroke-dasharray="4 2" fill="none" d="M0 0 H24"/></svg>
        <ion-label>{{i18n.texts.mapAdditions.way_permissive}}</ion-label>
      </ion-checkbox>
    </div>
    <div class="section-title">
      {{i18n.texts.mapAdditions.way_bicycle}}
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.forbiddenBicycleWays" labelPlacement="end" (ngModelChange)="emitChange()">
        <svg width="24px" height="4px" viewBox="0 0 24 4"><path stroke="var(--way-forbidden-color)" stroke-width="6" stroke-dasharray="4 2" fill="none" d="M0 0 H24"/></svg>
        <ion-label>{{i18n.texts.mapAdditions.way_forbidden}}</ion-label>
      </ion-checkbox>
    </div>
    <div>
      <ion-checkbox [(ngModel)]="options.permissiveBicycleWays" labelPlacement="end" (ngModelChange)="emitChange()">
        <svg width="24px" height="4px" viewBox="0 0 24 4"><path stroke="var(--way-permissive-color)" stroke-width="6" stroke-dasharray="4 2" fill="none" d="M0 0 H24"/></svg>
        <ion-label>{{i18n.texts.mapAdditions.way_permissive}}</ion-label>
      </ion-checkbox>
    </div>
  </div>
  `,
  styles: `
  div.modal-header {
    color: var(--ion-color-primary-contrast);
    padding: 2px 8px;
    display: flex;
    flex-direction: row;
    align-items: center;

    div {
      flex: 1 1 100%;
    }

    ion-button {
      flex: none;
      margin: 0;
      --padding-start: 5px;
      --padding-end: 5px;
      --padding-top: 0;
      --padding-bottom: 0;
    }
  }
  div.modal-content {
    padding: 8px;

    ion-checkbox {
      ion-icon {
        width: 20px;
        height: 20px;
        margin-right: 4px;
      }
      ion-label {
        margin-left: 4px;
      }
    }

    div.section-title {
      font-size: 13px;
      color: var(--ion-color-medium);
      margin: 8px 0 4px 0;
    }
  }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonCheckbox, IonIcon, IonLabel, IonButton,
    FormsModule,
  ],
})
export class AdditionsPopupComponent {

  @Input() options!: MapAdditionsOptions;
  @Input() selectedOverlays!: string[];
  @Input() onOptionsChange!: (options: MapAdditionsOptions) => void;
  @Input() onOverlaysChange!: (selection: string[]) => void;

  overlays: MapLayer[];

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    readonly layerService: MapLayersService,
  ) {
    this.overlays = layerService.getAllLayers('raster-overlay');
  }

  emitChange(): void {
    this.onOptionsChange(this.options);
  }

  selectOverlay(name: string, selected: boolean | null | undefined): void {
    if (selected) {
      if (this.selectedOverlays.includes(name)) return;
      this.selectedOverlays.push(name);
    } else {
      const index = this.selectedOverlays.indexOf(name);
      if (index < 0) return;
      this.selectedOverlays.splice(index, 1);
    }
    this.onOverlaysChange(this.selectedOverlays);
  }

  close(): void {
    void this.modalController.dismiss();
  }

}
