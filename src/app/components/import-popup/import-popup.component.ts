import { Component, Injector, Input, ChangeDetectionStrategy } from '@angular/core';
import { FetchSourceService } from '@trailence/services/fetch-source/fetch-source.service';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonTitle } from '@ionic/angular/ion-title';
import { Platform } from '@ionic/angular/platform';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { ModalController } from '@ionic/angular/modal-controller';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { I18nPipe } from '@trailence/services/i18n/i18n-string';
import { firstValueFrom } from 'rxjs';
import { Trail } from '@trailence/model/trail';
import { TrailCollection } from '@trailence/model/trail-collection';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('import-popup');

@Component({
  templateUrl: './import-popup.component.html',
  styleUrl: './import-popup.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonHeader, IonToolbar, IonTitle, IonLabel, IonContent, IonFooter, IonButtons, IonButton, IonInput, I18nPipe]
})
export class ImportPopupComponent {

  @Input() collection!: TrailCollection;

  url = '';
  urlMessage?: string;
  urlDetectedSource?: string;

  clipboardEnabled = false;
  clipboard?: Document;
  clipboardMessage?: string;

  inProgress = false;

  constructor(
    private readonly injector: Injector,
    public readonly i18n: I18nService,
    private readonly fetchSourceService: FetchSourceService,
    private readonly modalController: ModalController,
    readonly platform: Platform,
  ) {
    this.clipboardEnabled = !platform.is('capacitor');
  }

  fromFile(): void {
    void import('../../services/functions/import').then(m => m.openImportTrailsFileDialog(this.injector, this.collection));
    void this.modalController.dismiss();
  }

  updateUrl(value: string): void {
    this.clipboard = undefined;
    this.url = value.trim();
    if (this.url.length === 0) {
      this.urlMessage = undefined;
      this.urlDetectedSource = undefined;
    } else {
      this.fetchSourceService.waitReady$().subscribe(() => {
        this.urlDetectedSource = this.fetchSourceService.canFetchTrailByUrl(value)?.name
          ?? this.fetchSourceService.canFetchTrailsByUrl(value)?.name;
        if (this.urlDetectedSource) {
          this.urlMessage = undefined;
          if (this.urlDetectedSource === 'link') this.urlDetectedSource = this.i18n.texts.pages.import_popup.link_source
        } else {
          this.urlMessage = this.i18n.texts.pages.import_popup.unknown_source;
        }
      });
    }
  }

  async importClipboard() { // NOSONAR
    this.url = '';
    this.clipboardMessage = undefined;
    this.clipboard = undefined;
    const items = await navigator.clipboard.read();
    let found = false;
    let url: string | undefined = undefined;
    for (const item of items) {
      logger.info('Item found in clipboard', item.types);
      if (item.types.includes('text/html')) {
        try {
          const html = await item.getType('text/html').then(html => html.text());
          const parser = new DOMParser();
          const doc = parser.parseFromString(html, 'text/html');
          await firstValueFrom(this.fetchSourceService.waitReady$());
          const source = this.fetchSourceService.canFetchTrailsByContent(doc);
          if (source) {
            this.clipboard = doc;
            found = true;
            await this.doImport();
            break;
          }
        } catch(e) {
          logger.error('Error reading html from clipboard', e);
          this.clipboardMessage = this.i18n.texts.pages.import_popup.nothing_found_in_clipboard;
        };
      } else if (item.types.includes('text/plain') && !url) {
        try {
          const text = await item.getType('text/plain').then(text => text.text()); // NOSONAR
          if (text.startsWith('http')) url = text.trim();
        } catch (e) { // NOSONAR
          // ignore
        }
      }
    }
    if (found) return;
    if (url) {
      this.updateUrl(url);
      return;
    }
    this.clipboardMessage = this.i18n.texts.pages.import_popup.nothing_found_in_clipboard;
  }

  async doImport() {
    this.inProgress = true;
    let trails: Trail[];
    try {
      trails = this.clipboard ? await this.fetchSourceService.fetchTrailsByContent(this.clipboard) : await this.fetchSourceService.fetchTrailsByUrl(this.url);
    } catch (_) { // NOSONAR
      trails = [];
    }
    if (trails.length === 0) {
      if (this.clipboard) this.clipboardMessage = this.i18n.texts.pages.import_popup.fetch_error;
      else this.urlMessage = this.i18n.texts.pages.import_popup.fetch_error;
      this.inProgress = false;
      return;
    }
    const copy = await import('../../services/functions/copy-trails');
    copy.copyTrailsTo(this.injector, trails, this.collection, false, true);
    this.close();
  }

  close(): void {
    void this.modalController.dismiss(null, 'cancel');
  }

}
