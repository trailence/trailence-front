import fs from 'node:fs';
import childProcess from 'node:child_process';

function getCurrentVersion(baseDir: string, errors: string[]): string | undefined {
  const json = JSON.parse(fs.readFileSync(baseDir + '/package.json', {encoding: 'utf8'}));
  const version = json['version'];
  if (typeof version !== 'string') {
    errors.push('Cannot read current assets version');
    return undefined;
  }
  return version;
}

const excludedDirs = ['src/assets/apk', 'src/assets/icon', 'src/assets/map-layers', 'src/assets/releases', 'src/assets/fonts'];

function checkAssets(baseDir: string, dir: string, previousVersion: string, errors: string[]): {iconsVersion: string | undefined, i18nVersion: string | undefined, i18nAdminVersion: string | undefined} {
  let iconsVersion: string | undefined = undefined;
  let i18nVersion: string | undefined = undefined;
  let i18nAdminVersion: string | undefined = undefined;
  console.log(' + Checking in ' + dir);
  const localDir = fs.opendirSync(baseDir + '/' + dir);
  try {
    let entry;
    while ((entry = localDir.readSync()) !== null) {
      if (entry.isDirectory()) {
        const subDir = dir + '/' + entry.name;
        if (excludedDirs.indexOf(subDir) >= 0) continue;
        const versions = checkAssets(baseDir, subDir, previousVersion, errors);
        if (versions.iconsVersion) {
          if (!iconsVersion) iconsVersion = versions.iconsVersion;
          else if (iconsVersion !== versions.iconsVersion) errors.push('icons version found 2 times: ' + iconsVersion + ' and ' + versions.iconsVersion);
        }
        if (versions.i18nVersion) {
          if (!i18nVersion) i18nVersion = versions.i18nVersion;
          else if (i18nVersion !== versions.i18nVersion) errors.push('i18n version found 2 times: ' + i18nVersion + ' and ' + versions.i18nVersion);
        }
        if (versions.i18nAdminVersion) {
          if (!i18nAdminVersion) i18nAdminVersion = versions.i18nAdminVersion;
          else if (i18nAdminVersion !== versions.i18nAdminVersion) errors.push('admin i18n version found 2 times: ' + i18nAdminVersion + ' and ' + versions.i18nAdminVersion);
        }
      } else {
        const result = childProcess.spawnSync('git', ['diff', '--quiet', previousVersion, '--', dir + '/' + entry.name], {cwd: baseDir});
        if (result.status !== 0) {
          const result2 = childProcess.spawnSync('git', ['cat-file', '-e', previousVersion + ':' + dir + '/' + entry.name], {cwd: baseDir});
          if (result.status === 1 && result2.status !== 0) {
            // new file, ok
          } else {
            errors.push('File ' + dir + '/' + entry.name + ' is different from version ' + previousVersion);
          }
        }
        if (dir === 'src/assets' && entry.name.startsWith('icons.') && entry.name.endsWith('.svg'))
          iconsVersion = entry.name.substring(6, entry.name.length - 4);
        else if (dir.endsWith('/assets/i18n') && entry.name.endsWith('.json')) {
          const i = entry.name.indexOf('.');
          const v = entry.name.substring(i + 1, entry.name.length - 5);
          if (!i18nVersion) i18nVersion = v;
          else if (i18nVersion !== v) errors.push('several i18n version found: ' + v + ' and ' + i18nVersion);
        }
        else if (dir.endsWith('/assets/admin/i18n') && entry.name.endsWith('.json')) {
          const i = entry.name.indexOf('.');
          const v = entry.name.substring(i + 1, entry.name.length - 5);
          if (!i18nAdminVersion) i18nAdminVersion = v;
          else if (i18nAdminVersion !== v) errors.push('several i18n admin version found: ' + v + ' and ' + i18nAdminVersion);
        }
      }
    }
  } finally {
    localDir.closeSync();
  }
  return {iconsVersion, i18nVersion, i18nAdminVersion};
}

function checkVersionConstant(filename: string, constantName: string, expectedVersion: string): boolean {
  let file = fs.readFileSync(filename, 'utf-8');
  return file.indexOf('const ' + constantName + ' = \'' + expectedVersion + "';") >= 0;
}

export function checkAssetsVersion(baseDir: string, errors: string[]) {
  const previousVersion = getCurrentVersion(baseDir, errors);
  if (!previousVersion) return;

  console.log('Checking assets versions from ' + previousVersion);

  const versions = checkAssets(baseDir, 'src/assets', previousVersion, errors);
  console.log('Versions found: ', versions);

  if (!versions.iconsVersion) {
    errors.push('Cannot find icons file');
  } else {
    if (!checkVersionConstant(baseDir + '/src/app/services/assets/assets.service.ts', 'ICONS_VERSION', versions.iconsVersion))
      errors.push('Invalid icons version in assets service');
    if (!checkVersionConstant(baseDir + '/server_pages/src/trail_page_template.html', 'ICONS_VERSION', versions.iconsVersion))
      errors.push('Invalid icons version in trail_page_template.html');
  }
  if (!versions.i18nVersion) {
    errors.push('Cannot find i18n version');
  } else {
    if (!checkVersionConstant(baseDir + '/src/app/services/i18n/i18n.service.ts', 'TEXTS_VERSION', versions.i18nVersion))
      errors.push('Invalid i18n text version in i18n service');
    if (!checkVersionConstant(baseDir + '/server_pages/src/generate_trail_page.js', 'TEXTS_VERSION', versions.i18nVersion))
      errors.push('Invalid i18n text version in generate_trail_page.js');
  }
  if (!versions.i18nAdminVersion) {
    errors.push('Cannot find i18n admin version');
  } else {
    if (!checkVersionConstant(baseDir + '/src/app/admin/services/i18n-admin.service.ts', 'TEXTS_VERSION', versions.i18nAdminVersion))
      errors.push('Invalid i18n text version in i18n admin service');
  }
}
