import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { AvailableLocales, LocaleKey } from '@trailence/services/i18n/available-locales';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { environment } from '@env/environment';
import { IonPopover } from '@ionic/angular/ion-popover';
import { IonList } from '@ionic/angular/ion-list';
import { IonItem } from '@ionic/angular/ion-item';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonButton } from '@ionic/angular/ion-button';
import { IdGenerator } from '@trailence/utils/component-utils';
import { Router } from '@angular/router';
import { I18nService } from '@trailence/services/i18n/i18n.service';

@Component({
  selector: 'app-lang-picker',
  templateUrl: './lang-picker.component.html',
  styleUrl: './lang-picker.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [IonIcon, IonButton, IonPopover, IonList, IonItem, IonLabel]
})
export class LangPickerComponent {

  @Input() showText = true;
  @Input() link?: string;

  id = IdGenerator.generateId();
  iconBaseUrl = environment.assetsUrl + '/i18n/';
  languagesMap = AvailableLocales;
  languagesList = Object.values(AvailableLocales);

  constructor(
    public preferences: PreferencesService,
    private readonly router: Router,
    i18n: I18nService,
  ) {
    i18n.loadAllFonts();
  }

  followLink(lang: LocaleKey, menu: IonPopover): void {
    menu.dismiss();
    this.router.navigateByUrl('/' + lang + '/' + this.link);
  }

  setLanguage(lang: LocaleKey, menu: IonPopover): void {
    if (this.link) {
      this.followLink(lang, menu);
      return;
    }
    menu.dismiss();
    this.preferences.setLanguage(lang);
  }
}
