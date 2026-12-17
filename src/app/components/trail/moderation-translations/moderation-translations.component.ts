import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnInit, Output, ChangeDetectionStrategy } from '@angular/core';
import { ModerationService } from '@trailence/services/moderation/moderation.service';
import { Trail } from '@trailence/model/trail';
import { FormsModule } from '@angular/forms';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { Track } from '@trailence/model/track';
import { TrailService } from '@trailence/services/database/trail.service';
import { ErrorService } from '@trailence/services/progress/error.service';
import { AvailableLocales } from '@trailence/services/i18n/available-locales';
import { WayPoint } from '@trailence/model/way-point';
import { getLogger } from '@trailence/utils/console';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';

const logger = getLogger('moderation-translations.component');

@Component({
  selector: 'app-moderation-translations',
  templateUrl: './moderation-translations.component.html',
  styleUrl: './moderation-translations.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonSpinner, IonTextarea, IonInput, IonIcon,
    FormsModule,
    IonButton
]
})
export class ModerationTranslationsComponent implements OnInit, OnChanges {

  @Input() trail!: Trail;
  @Input() track!: Track;
  @Output() translationsReady = new EventEmitter<boolean>();

  sourceLanguages?: {key: string, code: string, name: string}[];
  readonly targetLanguages = Object.values(AvailableLocales);

  displayTarget?: string;
  translating = 0;
  collapsed = true;
  notReadyReason?: string = 'Loading';

  srcLang?: {key: string, code: string, name: string} = undefined;
  nameTranslation?: string = undefined;
  descriptionTranslation?: string = undefined;
  waypointsTranslation: {name?:string, description?:string}[] = [];

  constructor(
    private readonly moderationService: ModerationService,
    private readonly changesDetector: ChangeDetectorRef,
    public readonly i18n: I18nService,
    private readonly alertController: AlertController,
    private readonly trailService: TrailService,
    private readonly errorService: ErrorService,
  ) {
    this.loadLanguagesList();
    // component is defered and may not be initialized correctly
    setTimeout(() => this.changesDetector.detectChanges(), 0);
  }

  ngOnInit(): void {
    this.populate();
    this.checkReady();
  }

  ngOnChanges(): void {
    this.populate();
    this.checkReady();
    this.changesDetector.detectChanges();
  }

  private loadLanguagesList(): void {
    void import('@trailence/services/i18n/known-locales')
    .then(m => m.KNOWN_LOCALES)
    .then(languages => {
      logger.info('known languages loaded', languages?.length);
      this.sourceLanguages = languages;
      this.populate();
      this.checkReady();
      this.changesDetector.detectChanges();
    });
  }

  private checkReady(): void {
    const reason = this.isReady();
    if (this.notReadyReason !== reason) {
      this.notReadyReason = reason;
      logger.info('moderation to do', reason);
      this.translationsReady.emit(!reason);
    }
  }

  private isReady(): string | undefined { // NOSONAR
    if (!this.trail || !this.track) return 'Data is loading';
    if (!this.sourceLanguages) return 'Loading languages';
    const source = this.trail.publicationData?.['lang'];
    if (!source) return 'Missing source language';
    const names = this.trail.publicationData?.['nameTranslations'];
    if (!names && source !== 'en') return 'Missing name translations';
    const descriptions = this.trail.publicationData?.['descriptionTranslations'];
    if (!descriptions && source !== 'en') return 'Missing description translations';
    for (const tl of this.targetLanguages) {
      if (tl.key === source) continue;
      const has = this.hasLang(tl.key, names, descriptions, this.track.wayPoints);
      if (!has && tl.key === 'en') return 'Missing traduction to ' + tl.key;
      if (has && !this.isLangFullyTranslated(tl.key, names, descriptions, this.track.wayPoints)) return 'Traduction in ' + tl.key + ' is partial';
    }
    return undefined;
  }

  private hasLang(lang: string, names: any, descriptions: any, wayPoints: WayPoint[]): boolean {
    if (names && names[lang] && names[lang].trim().length > 0) return true; // NOSONAR
    if (descriptions && descriptions[lang] && descriptions[lang].trim().length > 0) return true; // NOSONAR
    for (const wp of wayPoints) {
      if (wp.name.trim().length > 0 && (wp.nameTranslations?.[lang] ?? '').trim().length > 0) return true;
      if (wp.description.trim().length > 0 && (wp.descriptionTranslations?.[lang] ?? '').trim().length > 0) return true;
    }
    return false;
  }

  private isLangFullyTranslated(lang: string, names: any, descriptions: any, wayPoints: WayPoint[]): boolean {
    if (!names || !names[lang] || names[lang].trim().length === 0) return false; // NOSONAR
    if (!descriptions || !descriptions[lang] || descriptions[lang].trim().length === 0) return false; // NOSONAR
    for (const wp of wayPoints) {
      if (wp.name.trim().length > 0 && (wp.nameTranslations?.[lang] ?? '').trim().length === 0) return false;
      if (wp.description.trim().length > 0 && (wp.descriptionTranslations?.[lang] ?? '').trim().length === 0) return false;
    }
    return true;
  }

  private populate(): void {
    if (!this.trail) return;
    if (this.sourceLanguages && this.trail.publicationData?.['lang']) {
      this.srcLang = this.sourceLanguages.find(l => l.key === this.trail.publicationData?.['lang']);
    } else {
      this.srcLang = undefined;
    }
    this.checkDisplayTarget();
    if (!this.srcLang || !this.displayTarget) {
      this.nameTranslation = undefined;
      this.descriptionTranslation = undefined;
      this.waypointsTranslation = [];
      return;
    }
    this.nameTranslation = this.trail.publicationData?.['nameTranslations']?.[this.displayTarget] ?? '';
    this.descriptionTranslation = this.trail.publicationData?.['descriptionTranslations']?.[this.displayTarget] ?? '';
    this.waypointsTranslation = [];
    if (!this.track) return;
    for (const wp of this.track.wayPoints) {
      this.waypointsTranslation.push({
        name: wp.name.trim().length > 0 ? wp.nameTranslations?.[this.displayTarget] ?? '' : undefined,
        description: wp.description.trim().length > 0 ? wp.descriptionTranslations?.[this.displayTarget] ?? '' : undefined,
      });
    }
  }

  toggleCollapse(): void {
    this.collapsed = !this.collapsed;
    this.changesDetector.detectChanges();
  }

  setSrcLang(lang: string): void {
    if (lang === this.srcLang?.key || !this.sourceLanguages) return;
    this.srcLang = this.sourceLanguages.find(l => l.key === lang);
    this.updateTrail(t => {
      t.publicationData ??= {};
      t.publicationData['lang'] = lang;
    });
    this.checkDisplayTarget();
    this.checkReady();
  }

  private checkDisplayTarget(): void {
    if (!this.srcLang) return;
    if (this.displayTarget === this.srcLang.key) this.displayTarget = undefined;
    if (this.srcLang.key !== 'en' && this.displayTarget === undefined) this.displayTarget = 'en';
  }

  setDisplayTarget(target?: string): void {
    if (target?.length === 0) target = undefined;
    if (target === this.displayTarget) return;
    if (target === this.srcLang?.key || !this.targetLanguages.some(tl => tl.key === target)) {
      this.displayTarget = undefined;
    } else {
      this.displayTarget = target;
      this.populate();
    }
    this.checkReady();
    this.changesDetector.detectChanges();
  }

  nameTranslationChanged(): void {
    const lang = this.displayTarget;
    const newName = this.nameTranslation;
    if (!lang) return;
    if (this.trail.publicationData?.['nameTranslations']?.[lang] !== newName) {
      this.updateTrail(t => {
        t.publicationData ??= {};
        t.publicationData['nameTranslations'] ??= {};
        t.publicationData['nameTranslations'][lang] = newName;
        this.checkReady();
      });
    }
  }

  descriptionTranslationChanged(): void {
    const lang = this.displayTarget;
    const newDescription = this.descriptionTranslation;
    if (!lang) return;
    if (this.trail.publicationData?.['descriptionTranslations']?.[lang] !== newDescription) {
      this.updateTrail(t => {
        t.publicationData ??= {};
        t.publicationData['descriptionTranslations'] ??= {};
        t.publicationData['descriptionTranslations'][lang] = newDescription;
        this.checkReady();
      });
    }
  }

  wayPointChanged(): void {
    const translations = this.waypointsTranslation.map(wp => ({...wp}));
    const lang = this.displayTarget;
    if (!lang) return;
    this.save(() => {
      for (let i = 0; i < this.track.wayPoints.length; ++i) {
        const wp = this.track.wayPoints[i];
        const tr = translations.at(i);
        if (!tr) continue;
        if (tr.name !== undefined) {
          wp.nameTranslations ??= {};
          wp.nameTranslations[lang] = tr.name;
        }
        if (tr.description !== undefined) {
          wp.descriptionTranslations ??= {};
          wp.descriptionTranslations[lang] = tr.description;
        }
      }
      const newTrack = this.track.copy(this.track.owner);
      this.moderationService.updateTrack(this.trail, newTrack).subscribe({
        next: () => {
          this.saveDone();
        },
        error: e => {
          logger.error('Error updating track from moderation', e);
          this.errorService.addNetworkError(e, 'publications.moderation.error_updating_trail', []);
          this.saveDone();
        }
      });
      this.checkReady();
    });
  }

  private updateTrail(updater: (trail: Trail) => void): void {
    this.save(() => this.trailService.doUpdate(this.trail, updater, () => this.saveDone()));
  }

  private readonly _saveQueue: (() => void)[] = [];
  private _saveTimeout: any;
  private save(operation: () => void): void {
    this._saveQueue.push(operation);
    if (this._saveQueue.length === 1) {
      this.saveDone();
    } else {
      this.changesDetector.detectChanges();
    }
  }
  private saveDone(): void {
    if (this._saveQueue.length > 0 && !this._saveTimeout) {
      this._saveTimeout = setTimeout(() => {
        this._saveTimeout = undefined;
        if (this._saveQueue.length > 0)
          this._saveQueue.splice(0, 1)[0]();
      }, 1);
    }
    if (this._saveQueue.length === 0) this.checkReady();
    this.changesDetector.detectChanges();
  }

  clearAllTranslations(): void {
    if (!this.displayTarget) return;
    this.nameTranslation = '';
    this.descriptionTranslation = '';
    this.nameTranslationChanged();
    this.descriptionTranslationChanged();
    for (const wp of this.waypointsTranslation) {
      if (wp.name !== undefined) wp.name = '';
      if (wp.description !== undefined) wp.description = '';
    }
    this.wayPointChanged();
    this.checkReady();
  }

  getAIPrompt(): string {
    if (!this.displayTarget) return '';
    let prompt = '';
    // who are you
    prompt += 'You are an expert translator of hiking and outdoor guides\n';
    // what is your task
    prompt += 'Source: ' + this.srcLang?.code + '\n';
    prompt += 'Target: ' + this.displayTarget + '\n';
    prompt += 'Translate the hiking sheet below according to these rules\n\n';
    // rules
    prompt += '## Translation\n\n'
    prompt += ' * Translate faithfully, keeping the **same tone** and style\n';
    prompt += ' * Prefer terms commonly used in hiking and outdoor guidebooks\n';
    prompt += ' * Write naturally and fluently, not literally, but faithfully\n';
    prompt += ' * Keep proper nouns, trail and place names unchanged unless a standard translation exists\n';
    prompt += '\n';
    prompt += '## Formatting\n\n';
    prompt += ' * Input is in **HTML**\n';
    prompt += ' * Do **not** change, remove or add HTML tags (`<p>`, `<b>`, `<i>`, `<br>`, etc.)\n';
    prompt += ' * Output must stay **valid HTML** with the same structure\n';
    prompt += ' * Return **only** the translated HTML — no explanations, markdown, code blocks, or extra text\n';
    prompt += ' * The `name` attribute in `<hikeSection>` tags **MUST NOT** be translated\n';
    prompt += '\n';
    prompt += '# Hiking sheet\n\n';
    // the content
    if (!this.trail.publicationData?.['nameTranslations']?.[this.displayTarget]?.trim()?.length)
      prompt += '<hikeSection name="trail name">' + this.trail.name + '</hikeSection>\n';
    if (!this.trail.publicationData?.['descriptionTranslations']?.[this.displayTarget]?.trim()?.length)
      prompt += '<hikeSection name="trail description">' + this.trail.description + '</hikeSection>\n';
    for (let i = 0; i < this.track.wayPoints.length; ++i) {
      const wp = this.track.wayPoints[i];
      const tr = this.waypointsTranslation.at(i);
      if (wp.name.trim().length > 0 || wp.description.trim().length > 0) {
        if (wp.name.trim().length > 0 && !tr?.name?.trim()?.length) {
          prompt += '<hikeSection name="waypoint name ' + i + '">' + wp.name + '</hikeSection>\n';
        }
        if (wp.description.trim().length > 0 && !tr?.description?.trim()?.length) {
          prompt += '<hikeSection name="waypoint description ' + i + '">' + wp.description + '</hikeSection>\n';
        }
      }
    }
    return prompt;
  }

  showAIPrompt(): void {
    void this.alertController.create({
      header: 'AI Prompt',
      cssClass: 'large',
      inputs: [{
        type: 'textarea',
        value: this.getAIPrompt(),
      }]
    }).then(a => a.present());
  }


  translateWithAI(): void {
    this.translating++;
    this.changesDetector.detectChanges();
    this.moderationService.translateWithAI(this.getAIPrompt())
    .subscribe({
      next: response => {
        this.fillWithAIResponse(response, this.displayTarget!);
        this.translating--;
        this.changesDetector.detectChanges();
      },
      error: e => {
        this.errorService.addNetworkError(e, 'publications.moderation.error_translating', []);
        this.translating--;
        this.changesDetector.detectChanges();
      }
    });
  }

  private fillWithAIResponse(response: string, target: string): void {
    const result = this.parseAIResponse(response);
    if (!this.nameTranslation?.length && result['trail name']) {
      this.nameTranslation = result['trail name'];
      this.nameTranslationChanged();
    }
    if (!this.descriptionTranslation?.length && result['trail description']) {
      this.descriptionTranslation = result['trail description'];
      this.descriptionTranslationChanged();
    }
    let waypointsChange = false;
    for (let i = 0; i < this.track.wayPoints.length; ++i) {
      const wp = this.waypointsTranslation.at(i);
      if (!wp) continue;
      if (wp.name?.length === 0 && result['waypoint name ' + i]) {
        wp.name = result['waypoint name ' + i];
        waypointsChange = true;
      }
      if (wp.description?.length === 0 && result['waypoint description ' + i]) {
        wp.description = result['waypoint description ' + i];
        waypointsChange = true;
      }
    }
    if (waypointsChange) this.wayPointChanged();
    this.checkReady();
  }

  private parseAIResponse(response: string): {[key: string]: string} {
    let pos = 0;
    const result: {[key: string]: string} = {};
    do {
      let start = response.indexOf('<hikeSection name="', pos);
      if (start < 0) break;
      let i = response.indexOf('">', start + 19);
      if (i < 0) break;
      const name = response.substring(start + 19, i);
      pos = i + 2;
      start = response.indexOf('</hikeSection>', pos);
      if (start < 0) break;
      const value = response.substring(pos, start);
      pos = start + 14;
      result[name] = value;
    } while (pos < response.length);
    return result;
  }

}
