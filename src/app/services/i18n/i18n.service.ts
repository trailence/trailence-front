import { Injectable, Injector, SecurityContext } from '@angular/core';
import { PreferencesService } from '../preferences/preferences.service';
import { BehaviorSubject, combineLatest, filter, map, Observable, of, switchMap } from 'rxjs';
import { environment } from '@env/environment';
import { DateFormat, DistanceUnit, HourFormat } from '../preferences/preferences';
import { StringUtils } from '@trailence/utils/string-utils';
import { AssetsService } from '../assets/assets.service';
import { DomSanitizer } from '@angular/platform-browser';
import { LocaleKey } from './available-locales';
import { getLogger } from '@trailence/utils/console';
import { ErrorService } from '../progress/error.service';
import { TypeUtils } from '@trailence/utils/type-utils';

const logger = getLogger('i18n.service');

const TEXTS_VERSION = '69';

interface TextToLoad {
  filePath: string;
  fileVersion: string;
  textPath: string;
}
interface TextLoaded {
  lang: LocaleKey;
  filePath: string;
  textPath: string;
  texts: any;
}

const fonts: any = {
  'ja': 'notosansjp.css',
  'ko': 'notosanskr.css',
  'zh': 'notosanssc.css',
}

@Injectable({
  providedIn: 'root'
})
export class I18nService {

  private readonly _texts$ = new BehaviorSubject<any>(undefined);
  private readonly _textsLoaded$ = new BehaviorSubject<TextLoaded[]>([]);

  private readonly _stateChanged$ = new BehaviorSubject<number>(0);

  private readonly _toLoad: TextToLoad[] = [
    { filePath: '/i18n', fileVersion: TEXTS_VERSION, textPath: '' }
  ];

  public readonly langLoaded$ = this._textsLoaded$.pipe(
    filter(t => t.length > 0),
    map(t => t[0].lang)
  );

  constructor(
    private readonly prefService: PreferencesService,
    private readonly assets: AssetsService,
    private readonly sanitizer: DomSanitizer,
    private readonly injector: Injector,
  ) {
    let state = '';
    prefService.preferences$.subscribe(p => {
      this.loadTexts(p.lang);
      const newState = '' + p.distanceUnit + p.hourFormat + p.dateFormat;
      if (newState !== state) {
        state = newState;
        this._stateChanged$.next(this._stateChanged$.value + 1);
      }
    })
  }

  public get texts(): any { return this._texts$.value; }
  public get texts$(): Observable<any> { return this._texts$; }

  public get stateChanged$(): Observable<number> { return this._stateChanged$; }

  public loadAdditionalTexts(filePath: string, fileVersion: string, textPath: string): void {
    const i = this._toLoad.findIndex(e => e.filePath === filePath);
    if (i < 0) {
      this._toLoad.push({filePath, fileVersion, textPath});
      this.loadTexts(this.prefService.preferences.lang);
    }
  }

  public coordToString(latOrLng: number): string {
    return latOrLng.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 6});
  }

  public distanceToString(distance: number | undefined | null): string {
    if (distance === undefined || distance === null) return '';
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.metersToMetersOrKilometers(distance);
      case 'IMPERIAL': return this.footToFootOrMiles(this.metersToFoot(distance));
    }
  }

  public distanceInUserUnitToString(distance: number): string {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.metersToMetersOrKilometers(distance);
      case 'IMPERIAL': return this.footToFootOrMiles(distance);
    }
  }

  private metersToMetersOrKilometers(meters: number): string {
    if (meters < 1000) return this.translateArguments(this.texts.units.distance.meter_short, [meters.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 1})]);
    return this.translateArguments(this.texts.units.distance.kilometer_short, [(meters / 1000).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: meters > 100000 ? 0 : meters > 10000 ? 1 : 2})]);
  }

  private footToFootOrMiles(foot: number): string {
    if (foot >= 5280) return this.translateArguments(this.texts.units.distance.mile_short, [(foot / 5280).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 3})]);
    return this.translateArguments(this.texts.units.distance.foot_short, [foot.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 1})]);
  }

  public metersToFoot(meters: number): number {
    return meters * 3.2808398950131;
  }

  public metersToMiles(meters: number): number {
    return this.footToMiles(this.metersToFoot(meters));
  }

  public footToMeters(foot: number): number {
    return foot * 0.3048;
  }

  public footToMiles(foot: number): number {
    return foot / 5280;
  }

  public milesToFoot(miles: number): number {
    return miles * 5280;
  }

  public milesToMeters(miles: number): number {
    return this.footToMeters(this.milesToFoot(miles));
  }

  public distanceInUserUnit(meters: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return meters;
      case 'IMPERIAL': return this.metersToFoot(meters);
    }
  }

  public distanceInLongUserUnit(meters: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return meters / 1000;
      case 'IMPERIAL': return this.metersToMiles(meters);
    }
  }

  public distanceInMetersFromUserUnit(distance: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return distance;
      case 'IMPERIAL': return this.footToMeters(distance);
    }
  }

  public shortDistanceUnit(unit: DistanceUnit): string {
    switch (unit) {
      case 'METERS': return this.texts.units.distance.meters_short;
      case 'IMPERIAL': return this.texts.units.distance.feet_short;
    }
  }

  public shortUserDistanceUnit(): string {
    return this.shortDistanceUnit(this.prefService.preferences.distanceUnit);
  }

  public longDistanceUnit(unit: DistanceUnit): string {
    switch (unit) {
      case 'METERS': return this.texts.units.distance.kilometers_short;
      case 'IMPERIAL': return this.texts.units.distance.miles_short;
    }
  }

  public longUserDistanceUnit(): string {
    return this.longDistanceUnit(this.prefService.preferences.distanceUnit);
  }

  public shortUserSpeedUnit(): string {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.texts.units.speed.kmh;
      case 'IMPERIAL': return this.texts.units.speed.mih;
    }
  }

  public getSpeedInUserUnit(speedInMetersPerHour: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return Math.floor((speedInMetersPerHour / 10)) / 100;
      case 'IMPERIAL': return Math.floor(this.metersToMiles(speedInMetersPerHour) * 100) / 100;
    }
  }

  public getSpeedInMetersFromUserUnit(speedInUserUnit: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return Math.floor(speedInUserUnit * 1000);
      case 'IMPERIAL': return Math.round(this.milesToMeters(speedInUserUnit));
    }
  }

  public getSpeedStringInUserUnit(speed?: number): string {
    if (speed === undefined) return '';
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.translateArguments(this.texts.units.speed.kmh_value, [speed.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 1})]);
      case 'IMPERIAL': return this.translateArguments(this.texts.units.speed.mih_value, [speed.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 2, minimumFractionDigits: 2})]);
    }
  }

  public elevationToString(elevation: number | undefined | null): string {
    if (elevation === undefined || elevation === null) return '';
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.translateArguments(this.texts.units.distance.meter_short, [elevation.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: elevation > 1000 ? 0 : 1})]);
      case 'IMPERIAL': return this.translateArguments(this.texts.units.distance.foot_short, [this.metersToFoot(elevation).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 0})]);
    }
  }

  public elevationInUserUnitToString(elevation: number): string {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.translateArguments(this.texts.units.distance.meter_short, [elevation.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 1})]);
      case 'IMPERIAL': return this.translateArguments(this.texts.units.distance.foot_short, [elevation.toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: 0})]);
    }
  }

  public elevationInUserUnit(meters: number): number {
    return this.distanceInUserUnit(meters);
  }

  public elevationInMetersFromUserUnit(elevation: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return elevation;
      case 'IMPERIAL': return this.footToMeters(elevation);
    }
  }

  public shortUserElevationUnit(): string {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.texts.units.distance.meters_short;
      case 'IMPERIAL': return this.texts.units.distance.feet_short;
    }
  }

  public shortUserElevationGraphDistanceUnit(): string {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return this.texts.units.distance.kilometers_short;
      case 'IMPERIAL': return this.texts.units.distance.miles_short;
    }
  }

  public elevationGraphDistanceValue(value: number): number {
    switch (this.prefService.preferences.distanceUnit) {
      case 'METERS': return value / 1000;
      case 'IMPERIAL': return this.footToMiles(value);
    }
  }

  public durationToString(duration?: number, showZeroHour: boolean = true, showSeconds: boolean = false, showZeroMinutes: boolean = true, colonNotation = false): string {
    if (duration === undefined) return '';
    const minutes = Math.floor(duration / (1000 * 60));
    const days = Math.floor(minutes / (24 * 60));
    const hours = Math.floor((minutes - days * 24 * 60) / 60);
    const min = minutes - (days * 24 * 60) - (hours * 60);
    const seconds = Math.floor((duration - minutes * 60000) / 1000);
    let s = '';
    if (days > 0) {
      s = days.toString() + this.texts.duration.days + ' ';
    }
    if (days > 0 || hours > 0 || showZeroHour) {
      let hourS = hours.toString() + (colonNotation ? ':' : this.texts.duration.hours);
      if (hourS.length < 2) hourS = '0' + hourS;
      s += hourS;
    }
    if (minutes > 0 || (days === 0 && hours === 0) || showZeroMinutes) {
      let minS = min.toString();
      if (minS.length === 1 && (days > 0 || hours > 0 || showZeroHour)) minS = '0' + minS;
      s += minS;
      if (showSeconds) s += (colonNotation ? ':' : this.texts.duration.minutes);
    }
    if (showSeconds) {
      let secS = seconds.toString();
      if (secS.length === 1) secS = '0' + secS;
      s += secS;
    }
    return s;
  }

  public hoursToString(hours: number): string {
    return '' + hours + this.texts.duration.hours;
  }

  public timestampToDateTimeString(timestamp?: number, showSeconds: boolean = false, tzOffset: number | undefined = undefined): string {
    if (!timestamp) return '';
    return this.timestampToDateString(timestamp, tzOffset) + ' ' + this.timestampToTimeString(timestamp, showSeconds, tzOffset);
  }

  public timestampToRelativeDate(timestamp: number | null | undefined, forceRelative: boolean = false): string {
    if (!timestamp) return '';
    const now = Date.now();
    if (now - timestamp < 5000) return this.texts.relativeDates.justNow;
    if (now - timestamp < 60000) return this.translateWithArguments('relativeDates.secondsAgo', [Math.floor((now - timestamp) / 1000)]);
    if (now - timestamp < 120000) return this.texts.relativeDates.minuteAgo;
    if (now - timestamp < 60 * 60 * 1000) return this.translateWithArguments('relativeDates.minutesAgo', [Math.floor((now - timestamp) / (60 * 1000))]);
    if (now - timestamp < 4 * 60 * 60 * 1000 || forceRelative) return this.translateWithArguments('relativeDates.ago', [this.durationToString(now - timestamp, false, false)]);
    return this.timestampToDateTimeString(timestamp);
  }

  public timestampToDateString(timestamp?: number, tzOffset?: number): string {
    if (!timestamp) return '';
    return this.getDateForFormat(timestamp, this.prefService.preferences.dateFormat, tzOffset);
  }

  public timestampToTimeString(timestamp?: number, showSeconds: boolean = false, tzOffset?: number): string {
    if (!timestamp) return '';
    return this.getTimeForFormat(timestamp, this.prefService.preferences.hourFormat, showSeconds, tzOffset);
  }

  public getDateForFormat(timestamp: number, format: DateFormat, tzOffset?: number): string {
    const date = TypeUtils.toOriginalDate(new Date(timestamp), tzOffset);
    return format
      .replace('dd', StringUtils.padLeft('' + date.getDate(), 2, '0'))
      .replace('mm', StringUtils.padLeft('' + (date.getMonth() + 1), 2, '0'))
      .replace('yyyy', StringUtils.padLeft('' + date.getFullYear(), 4, '0'))
      .replace('d', '' + date.getDate())
      .replace('m', '' + (date.getMonth() + 1))
      ;
  }

  public getTimeForFormat(timestamp: number, format: HourFormat, showSeconds: boolean = false, tzOffset?: number): string {
    const localDate = new Date(timestamp);
    const date = TypeUtils.toOriginalDate(localDate, tzOffset);
    const h = date.getHours();
    let s = '';
    if (format === 'H12') {
      if (h > 12) {
        s += StringUtils.padLeft('' + (h - 12), 2, '0');
      } else {
        s += StringUtils.padLeft('' + h, 2, '0');
      }
    } else {
      s += StringUtils.padLeft('' + h, 2, '0');
    }
    s += ':';
    s += StringUtils.padLeft('' + date.getMinutes(), 2, '0');
    if (showSeconds) {
      s += ':';
      s += StringUtils.padLeft('' + date.getSeconds(), 2, '0');
    }
    if (format === 'H12') {
      s += ' ' + (h >= 12 ? 'PM' : 'AM');
    }
    if (tzOffset !== undefined && tzOffset !== null) {
      const tzDiff = tzOffset + localDate.getTimezoneOffset();
      if (tzDiff) {
        const hoursDiff = Math.floor(tzDiff / 60);
        s += ' (' + (hoursDiff >= 0 ? '+' : '') + hoursDiff;
        const minutesDiff = Math.abs(tzDiff) % 60;
        if (minutesDiff !== 0) {
          s += ':' + StringUtils.padLeft('' + minutesDiff, 2, '0');
        }
        s += ')';
      }
    }
    return s;
  }

  public sizeToString(size?: number, kbFractionalDigits?: number, mbFractionalDigits?: number, gbFractionalDigits?: number): string {
    if (size === null || size === undefined) return '';
    if (size < 1024) return size + ' ' + this.texts.bytes.bytes;
    if (size < 1024 * 1024) return (kbFractionalDigits ? (size / 1024).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: kbFractionalDigits}) : Math.floor(size / 1024)) + ' ' + this.texts.bytes.kb;
    if (size < 1024 * 1024 * 1024) return (mbFractionalDigits ? (size / (1024 * 1024)).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: mbFractionalDigits}) : Math.floor(size / (1024 * 1024))) + ' ' + this.texts.bytes.mb;
    return (gbFractionalDigits ? (size / (1024 * 1024 * 1024)).toLocaleString(this.prefService.preferences.lang, {maximumFractionDigits: gbFractionalDigits}) : Math.floor(size / (1024 * 1024 * 1024))) + ' ' + this.texts.bytes.gb;
  }

  public textToHtml(text: string): (string | {link: string, text: string})[] {
    let s: (string | {link: string, text: string})[] = [];
    let i = 0;
    let linkPos;
    while ((linkPos = text.indexOf(':*:', i)) >= 0) {
      const endLink = text.indexOf(':*:', linkPos + 3);
      const endText = text.indexOf(':*:', endLink + 3);
      if (endLink < 0 || endText < 0) break;
      s.push(text.substring(i, linkPos));
      let link = text.substring(linkPos + 3, endLink);
      if (link.startsWith(environment.baseUrl)) link = link.substring(environment.baseUrl.length);
      s.push({link: this.sanitizer.sanitize(SecurityContext.URL, link) ?? '', text: text.substring(endLink + 3, endText) ?? ''});
      i = endText + 3;
    }
    if (i < text.length)
      s.push(text.substring(i));
    return s;
  }

  public loadAllFonts(): void {
    for (const key in fonts) {
      void this.injector.get(AssetsService).loadCss(fonts[key], '/');
    }
  }
  public loadFontFor(lang?: string): void {
    if (!lang) return;
    const f = fonts[lang];
    if (!f) return;
    void this.injector.get(AssetsService).loadCss(f, '/');
  }

  private _loading?: string;

  private loadTexts(lang: string): void {
    if (this._loading === lang) return;
    this._loading = lang;
    if (fonts[lang]) void this.injector.get(AssetsService).loadCss(fonts[lang], '/');
    const toLoad: Observable<TextLoaded>[] = [];
    const toKeep: TextLoaded[] = [];
    for (const l of this._toLoad) {
      const existing = this._textsLoaded$.value.find(e => e.lang === lang && e.filePath === l.filePath);
      if (existing)
        toKeep.push(existing);
      else
        toLoad.push(
          this.assets.loadJson(environment.assetsUrl + l.filePath + '/' + lang + '.' + l.fileVersion + '.json').pipe(
            map(t => ({
              lang,
              filePath: l.filePath,
              textPath: l.textPath,
              texts: t,
            } as TextLoaded))
          )
        );
    }
    if (toLoad.length === 0) {
      this._loading = undefined;
      return;
    }
    for (let e of toKeep) {
      toLoad.push(of(e));
    }
    logger.info('Start loading texts ', lang);
    const start = Date.now();
    combineLatest(toLoad).subscribe(loaded => {
      logger.info('i18n texts loaded for language ', lang, '(' + (Date.now() - start) + 'ms.)');
      let newTexts = {};
      for (let l of loaded) {
        let t: any;
        if (l.textPath.length > 0) {
          t = {};
          t[l.textPath] = l.texts;
        } else {
          t = l.texts;
        }
        newTexts = {...newTexts, ...t};
      }
      this._loading = undefined;
      this._texts$.next(newTexts);
      document.documentElement.lang = lang;
      this._textsLoaded$.next(loaded);
      this._stateChanged$.next(this._stateChanged$.value + 1);
    });
  }

  public translateWithArguments(i18nKey: string, args: any[]): string {
    if (typeof i18nKey !== 'string') return '' + i18nKey;
    const path = i18nKey.split('.');
    let t = this.texts;
    for (const name of path) t = t ? t[name] : undefined;
    if (typeof t !== 'string') {
      logger.error('Invalid i18n key', i18nKey, path, t, this.texts);
      return 'Invalid i18nkey: ' + i18nKey;
    }
    return this.translateArguments(t, args);
  }

  public translateArguments(i18nValue: string, args: any[]): string {
    let t = i18nValue;
    for (let i = 0; i < args.length; ++i) {
      const arg = this.translateValue(args[i]);
      t = t.replaceAll('{{' + (i + 1) + '}}', arg);
    }
    return t;
  }

  public translateWithArguments$(i18nKey: string, args: any[]): Observable<string> {
    if (typeof i18nKey !== 'string') return of('' + i18nKey);
    const path = i18nKey.split('.');
    return this.texts$.pipe(
      switchMap(texts => {
        let t = texts;
        for (const name of path) t = t ? t[name] : undefined;
        if (typeof t !== 'string') {
          logger.error('Invalid i18n key', i18nKey, path, t, this.texts);
          return of('Invalid i18nkey: ' + i18nKey);
        }
        if (args.length === 0) return of(t);
        return combineLatest(args.map(arg => this.translateValue$(arg))).pipe(
          map(args => this.translateArguments(t, args))
        );
      })
    );
  }

  public translateValue(value: any): string {
    if (typeof value === 'object' && typeof value['translate'] === 'function')
      return value.translate(this);
    return '' + value;
  }

  public translateValue$(value: any): Observable<string> {
    if (value && typeof value === 'object') {
      if (typeof value['translate$'] === 'function') return value.translate$(this);
      if (typeof value['translate'] === 'function') return of(value.translate(this));
      if (value instanceof Observable) {
        return value.pipe(switchMap(v => this.translateValue$(v)));
      }
    }
    return of('' + value);
  }

  public customI18n(texts: any) {
    const current = this._texts$.value;
    const check = (c: any, n: any, path: string): string | undefined => {
      for (const key of Object.getOwnPropertyNames(c)) {
        const subPath = path.length > 0 ? path + '.' + key : key;
        if (!n[key]) {
          if (path.includes('.installApk.') || path.includes('translations.from')) continue;
          return 'missing key: ' + subPath;
        }
        if (typeof c[key] === 'string') {
          if (typeof n[key] !== 'string') return 'invalid key: ' + subPath;
          continue;
        }
        const r = check(c[key], n[key], subPath);
        if (r) return r;
      }
      return undefined;
    };
    const error = check(current, texts, '');
    if (error) {
      this.injector.get(ErrorService).addError('Invalid i18n file: ' + error);
      return;
    }
    this._texts$.next(texts);
  }

}
