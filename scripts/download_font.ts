import * as fs from 'node:fs';

if (process.argv.length < 3) {
  console.log('Usage: download_font <font-name>');
  process.exit(1);
}

const fontName = process.argv[2];
let scss = fs.readFileSync('../src/style/fonts/' + fontName + '.scss', {encoding: 'utf-8'});
console.log('Downloading font:', fontName);

async function download() {
  let pos = 0;
  let file_index = 0;
  while ((pos = scss.indexOf('url(', pos)) > 0) {
    const end = scss.indexOf(')', pos);
    const url = scss.substring(pos + 4, end);
    const filename = fontName + '_' + (++file_index) + '.woff2';
    if (!url.startsWith('https://') || !url.endsWith('.woff2')) throw new Error('Unexpected URL: ' + url);
    console.log('Downloading', url, 'to', filename);
    const response = await fetch(url);
    if (!response.ok) throw new Error('Cannot download: ' + response.status);
    const buffer = await response.bytes();
    fs.writeFileSync('../src/assets/fonts/' + filename, buffer);
    scss = scss.substring(0, pos + 4) + '/assets/fonts/' + filename + scss.substring(end);
    pos = pos + 14 + filename.length + 1;
  }
  console.log('Writing SCSS');
  fs.writeFileSync('../src/style/fonts/' + fontName + '.scss', scss, {encoding: 'utf-8'});
}

download()
.then(() => process.exit(0))
.catch(e => {
  console.error(e);
  process.exit(1);
});
