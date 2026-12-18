import fs from 'node:fs';
import jsdom from 'jsdom';
import { AvailableLocales, LocaleKey } from '@trailence/services/i18n/available-locales';
import { getLangFromSitemapHref, getSitemapHrefLang } from '@utils/sitemap';

const knownLanguages = Object.keys(AvailableLocales);

function readI18nDir(path: string, withFlagsIcons: boolean, checkJsonVersion: (version: number, errors: string[]) => void, knownLanguages: string[], errors: string[]) {
  const languages = new Map();
  const dir = fs.opendirSync(path);
  try {
    let entry;
    while ((entry = dir.readSync()) !== null) {
      if (entry.name.startsWith('languages.') && entry.name.endsWith('.json')) continue;
      const i = entry.name.indexOf('.');
      const j = entry.name.lastIndexOf('.');
      if (i < 0 || j < 0) {
        errors.push('Unexpected file: ' + path + '/' + entry.name);
        continue;
      }
      const lang = entry.name.substring(0, i);
      const extension = entry.name.substring(j + 1);
      const version = Number.parseInt(entry.name.substring(i + 1, j));
      if (!knownLanguages.includes(lang)) {
        errors.push('Unknown language file: ' + path + '/' + entry.name);
        continue;
      }
      if (extension !== 'json' && extension !== 'svg') {
        errors.push('Unexpected file: ' + path + '/' + entry.name);
        continue;
      }
      if (Number.isNaN(version) || ('' + version) !== entry.name.substring(i + 1, j) || version < 1) {
        errors.push('Unexpected file: ' + path + '/' + entry.name);
        continue;
      }
      let l = languages.get(lang);
      if (!l) l = {'language': lang};
      if (!l.files) l.files = new Object();
      if (l.files[extension]) {
        errors.push('Several files with extension ' + extension + ' for language ' + lang);
        continue;
      }
      l.files[extension] = entry.name;
      if (!l.versions) l.versions = new Object();
      l.versions[extension] = version;
      languages.set(lang, l);
    }
  } finally {
    dir.closeSync();
  }

  for (const l of knownLanguages) if (!languages.get(l)) errors.push('Language not found: ' + l + ' in ' + path);
  let jsonVersion: number | undefined;
  for (const l of languages.values()) {
    if (!l.files['json']) errors.push('Missing json file for language ' + l.language);
    else if (!l.versions['json']) errors.push('No version for json file ' + l.language);
    if (withFlagsIcons) {
      if (!l.files['svg']) errors.push('Missing svg file for language ' + l.language);
      else if (!l.versions['svg']) errors.push('No version for svg file ' + l.language);
      else if (l.versions['svg'] != AvailableLocales[l.language as LocaleKey].iconVersion) errors.push('Flag for language ' + l.language + ' is declared with version ' + AvailableLocales[l.language as LocaleKey].iconVersion + ' but found is ' + l.versions['svg']);
    }
    if (l.versions['json']) {
      if (jsonVersion === undefined) jsonVersion = l.versions['json'];
      else if (jsonVersion !== l.versions['json']) errors.push('JSON files have different versions: ' + jsonVersion + ', ' + l.versions['json']);
    }
  }
  if (checkJsonVersion) checkJsonVersion(jsonVersion!, errors);

  return languages;
}

function checkKeys(object1: any, object2: any, lang1: string, lang2: string, path: string, dirname: string, errors: string[]) {
  for (const k of Object.keys(object1)) {
    if (k === lang2) continue;
    const v = object1[k];
    if (object2[k] === undefined) {
      errors.push('Directory ' + dirname + ': Key ' + path + '/' + k + ' present in ' + lang1 + ' is missing in ' + lang2);
      continue;
    }
    const v2 = object2[k];
    if (typeof v !== typeof v2) {
      errors.push('Directory ' + dirname + ': Key ' + path + '/' + k + ' in lang1 is a ' + (typeof v) + ' but is a ' + (typeof v2) + ' in ' + lang2);
      continue;
    }
    if (typeof v === 'string') continue;
    checkKeys(v, v2, lang1, lang2, path + '/' + k, dirname, errors);
  }
}

function checkDir(dir: string, withFlagsIcons: boolean, checkJsonVersion: (version: number, errors: string[]) => void, knownLanguages: string[], errors: string[]) {
  const languages = readI18nDir(dir, withFlagsIcons, checkJsonVersion, knownLanguages, errors);
  for (const l of languages.values()) {
    const json = JSON.parse(fs.readFileSync(dir + '/' + l.language + '.' + l.versions['json'] + '.json', { encoding: 'utf-8'}));
    l['jsonContent'] = json;
  }

  for (const l1 of languages.values()) {
    for (const l2 of languages.values()) {
      if (l1.language === l2.language) continue;
      checkKeys(l1['jsonContent'], l2['jsonContent'], l1.language, l2.language, '', dir, errors);
    }
  }
}

function checkJsonVersionI18n(baseDir: string, version: number, errors: string[]) {
  let file = fs.readFileSync(baseDir + '/src/app/services/i18n/i18n.service.ts', 'utf-8');
  if (file.indexOf("const TEXTS_VERSION = '" + version + "';") < 0) {
    errors.push('TEXTS_VERSION is invalid in i18n service');
  }
  file = fs.readFileSync(baseDir + '/server_pages/src/generate_trail_page.js', 'utf-8');
  if (file.indexOf("const TEXTS_VERSION = '" + version + "';") < 0) {
    errors.push('TEXTS_VERSION is invalid in generate_trail_page.js');
  }
}

function checkJsonVersionI18nAdmin(baseDir: string, version: number, errors: string[]) {
  let file = fs.readFileSync(baseDir + '/src/app/admin/services/i18n-admin.service.ts', 'utf-8');
  if (file.indexOf("const TEXTS_VERSION = '" + version + "';") < 0) {
    errors.push('TEXTS_VERSION is invalid in i18n admin service');
  }
}

function checkNginxLocales(file: string, includePublicPages: boolean, errors: string[]) {
  let content = fs.readFileSync(file, 'utf-8');
  let i = content.indexOf(')/trail/');
  if (i < 0) {
    errors.push('Cannot find path for ^<locale>/trail/ in ' + file);
    return;
  }
  let j = content.lastIndexOf('(', i);
  let langs = content.substring(j + 1, i).split('|');
  for (const lang of langs) {
    if (!knownLanguages.includes(lang)) {
      errors.push('Unknown language ' + lang + ' in ' + file);
    }
  }
  for (const lang of knownLanguages) {
    if (!langs.includes(lang)) {
      errors.push('Missing language ' + lang + ' in ' + file);
    }
  }

  if (includePublicPages) {
    i = content.indexOf(')/([a-z\\-]+)$');
    if (i < 0) {
      errors.push('Cannot find path for ^<locale>/([a-z\\-]+)$ in ' + file);
      return;
    }
    j = content.lastIndexOf('(', i);
    langs = content.substring(j + 1, i).split('|');
    for (const lang of langs) {
      if (!knownLanguages.includes(lang)) errors.push('Unknown language ' + lang + ' in ' + file);
    }
    for (const lang of knownLanguages) {
      if (!langs.includes(lang)) errors.push('Missing language ' + lang + ' in ' + file);
    }
  }
}

function checkSitemap(baseDir: string, errors: string[]) {
  const sitemap = new jsdom.JSDOM(fs.readFileSync(baseDir + '/site/sitemap-base.xml', 'utf-8'), {contentType: 'application/xml'}).window.document.querySelector('urlset')!;
  const expected: string[] = [];
  const found: string[] = [];
  for (let i = 0; i < sitemap.children.length; ++i) {
    const url = sitemap.children.item(i)!
    const loc = url.getElementsByTagName('loc')[0];
    const locValue = loc.childNodes.item(0).nodeValue!;
    found.push(locValue);
    const links = url.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'link');
    if (links.length === 0) continue;
    const langs = [];
    for (let j = 0; j < links.length; ++j) {
      const link = links.item(j)!;
      const lang = link.getAttribute('hreflang');
      if (lang && lang !== 'x-default') {
        langs.push(lang);
        expected.push(link.getAttribute("href")!);
      }
    }
    for (const lang of langs) {
      const trailenceLang = getLangFromSitemapHref(lang);
      if (!knownLanguages.includes(trailenceLang)) errors.push('Unknown language ' + lang + ' in sitemap-base.xml for url ' + locValue);
    }
    for (const lang of knownLanguages) {
      const sitemapLang = getSitemapHrefLang(lang);
      if (!langs.includes(sitemapLang)) errors.push('Missing language ' + sitemapLang + ' in sitemap-base.xml for url ' + locValue);
    }
  }
  for (const e of expected)
    if (!found.includes(e)) errors.push('Expected URL ' + e + ' not found in staemap-base.xml');
}

function loadAndroidStrings(filename: string): string[] {
  const content = fs.readFileSync(filename, {encoding: 'utf-8'});
  const doc = new jsdom.JSDOM(content, {contentType: 'application/xml'}).window.document;
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'resources') throw new Error('Invalid root element ' + root.nodeName + ' in ' + filename);
  const names: string[] = [];
  for (let i = 0; i < root.children.length; ++i) {
    const child = root.children.item(i)!;
    if (child.nodeName.toLowerCase() !== 'string') throw new Error('Unexpected element ' + child.nodeName + ' in ' + filename);
    if (child.getAttribute('translatable') === 'false') continue;
    const name = child.getAttribute('name');
    if (!name) throw new Error('Missing name on string in ' + filename);
    names.push(name);
  }
  return names;
}

function checkAndroid(baseDir: string, errors: string[]): void {
  try {
    const base = loadAndroidStrings(baseDir + '/android/app/src/main/res/values/strings.xml');
    for (const lang of knownLanguages) {
      if (lang === 'en') continue;
      try {
        const translated = loadAndroidStrings(baseDir + '/android/app/src/main/res/values-' + lang + '/strings.xml');
        for (const expected of base) {
          if (!translated.includes(expected)) errors.push('Missing string "' + expected + '" in android values-' + lang);
        }
        for (const found of translated) {
          if (!base.includes(found)) errors.push('Unexpected string "' + found + '" in android values-' + lang);
        }
      } catch (e: any) {
        errors.push(e.message ?? e);
      }
    }
  } catch (e: any) {
    errors.push(e.message ?? e);
  }
}

export function checkI18n(baseDir: string, errors: string[]) {
  console.log('Checking i18n...')
  console.log(' + nginx');
  checkNginxLocales(baseDir + '/docker/default.conf.template', true, errors);
  checkNginxLocales(baseDir + '/docker/local/context/default.conf.template', true, errors);
  checkNginxLocales(baseDir + '/server_pages/test/default.conf.template', false, errors);
  console.log(' + sitemap');
  checkSitemap(baseDir, errors);
  console.log(' + i18n files');
  checkDir(baseDir + '/src/assets/i18n', true, (version, errors) => checkJsonVersionI18n(baseDir, version, errors), knownLanguages, errors);
  console.log(' + i18n admin files');
  checkDir(baseDir + '/src/assets/admin/i18n', false, (version, errors) => checkJsonVersionI18nAdmin(baseDir, version, errors), ['en', 'fr'], errors);
  console.log(' + android');
  checkAndroid(baseDir, errors);
}
