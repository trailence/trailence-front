import { NgTemplateOutlet } from '@angular/common';
import { Component, Injector, Input, ChangeDetectionStrategy } from '@angular/core';
import { Trail } from '@trailence/model/trail';
import { TrailCollectionService } from '@trailence/services/database/trail-collection.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { first } from 'rxjs';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { ModalController } from '@ionic/angular/modal-controller';

@Component({
  templateUrl: './start-publication-modal.component.html',
  styleUrl: './start-publication-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonButtons, IonFooter, IonContent, IonLabel, IonIcon, IonToolbar, IonButton, IonHeader,
    NgTemplateOutlet,
  ]
})
export class StartPublicationModal {

  @Input() trail!: Trail;

  constructor(
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
    private readonly injector: Injector,
  ) {}

  creating = false;

  create(): void {
    this.creating = true;
    this.injector.get(TrailCollectionService)
    .getOrCreatePublicationDraft().pipe(first(c => !!c))
    .subscribe(col => {
      void import('../../../services/functions/copy-trails')
      .then(m => m.copyTrailsTo(this.injector, [this.trail], col, true, true, true,
        () => ({publishedFromUuid: this.trail.uuid}),
        () => this.modalController.dismiss()
      ))
    });
  }

  cancel(): void {
    void this.modalController.dismiss();
  }

}
