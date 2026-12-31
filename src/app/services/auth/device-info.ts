import { trailenceAppVersionCode, trailenceAppVersionName } from '@trailence/trailence-version';
import { AvailableLocales } from '../i18n/available-locales';

const DEVICE_ID_KEY = "device_id";

export class DeviceInfo {

  public userAgent: string;
  public mobile: boolean;
  public platform: string;
  public brands: BrandVersion[];
  public ionPlatforms: string[];
  public versionName: string;
  public versionCode: number;
  public deviceId: string;
  public lang: string;

  constructor(ionic: any, public readonly info: any) {
    this.userAgent = globalThis.navigator.userAgent;
    const uaData = (globalThis.navigator as any).userAgentData;
    if (uaData) {
      this.mobile = uaData.mobile ?? false;
      this.platform = uaData.platform ?? '';
      this.brands = (uaData.brands ?? []).map((b: any) => ({brand: b.brand, version: b.version}));
    } else {
      this.mobile = false;
      this.platform = '';
      this.brands = [];
    }
    this.ionPlatforms = ionic.platforms();
    this.versionName = trailenceAppVersionName;
    this.versionCode = trailenceAppVersionCode;
    this.deviceId = deviceId();
    this.lang = defaultLanguage();
  }

}

export function deviceId(): string {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (deviceId && !/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(deviceId)) deviceId = null;
  if (!deviceId) {
    deviceId = globalThis.crypto.randomUUID();
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

let _defaultLanguage: string | undefined = undefined;
function defaultLanguage(): string {
  if (_defaultLanguage) return _defaultLanguage;
  _defaultLanguage = globalThis.navigator.language;
  if (!_defaultLanguage) _defaultLanguage = '';
  if (_defaultLanguage.length > 2) _defaultLanguage = _defaultLanguage.substring(0, 2);
  _defaultLanguage = _defaultLanguage.toLowerCase();
  if (!Object.keys(AvailableLocales).includes(_defaultLanguage)) {
    let found = false;
    for (let s in globalThis.navigator.languages) {
      if (s.length > 2) s = s.substring(0, 2);
      s = s.toLowerCase();
      if (Object.keys(AvailableLocales).includes(s)) {
        _defaultLanguage = s;
        found = true;
        break;
      }
    }
    if (!found) _defaultLanguage = 'en';
  }
  return _defaultLanguage;
}

export interface BrandVersion {

  brand: string;
  version: string;

}
