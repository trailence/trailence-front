import fs from 'node:fs';
import { fastlaneLanguages } from './utils/fastlane';
import { versionNameToVersionCode } from './utils/parse-version';
import { extractVersionNote } from './utils/version-notes';
import { AvailableLocales } from '@trailence/services/i18n/available-locales';

const versionCode = versionNameToVersionCode(process.argv[2]);
const errors: string[] = [];
const release = extractVersionNote('.', versionCode, errors);
if (errors.length > 0) {
  console.error(errors);
  process.exit(1);
}

for (const lang of Object.keys(AvailableLocales)) {
  const fastLaneLang = (fastlaneLanguages as any)[lang];
  if (!fastLaneLang) throw new Error('Fastlane language not defined for ' + lang);
  const items = release[lang].items;
  if (!items) throw new Error('Missing items for lang ' + lang);
  const lines = items.join('\n');
  fs.writeFileSync('./fastlane/metadata/android/' + fastLaneLang + '/changelogs/' + versionCode + '.txt', lines, {encoding: 'utf-8'});
}
