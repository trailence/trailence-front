import { AvailableLocales } from '@trailence/services/i18n/available-locales';
import { getSitemapHrefLang } from '@utils/sitemap';
import fs from 'node:fs';

const header = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xhtml="http://www.w3.org/1999/xhtml"
  xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
  http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">

`;
const footer = `  <url>
    <loc>https://\${TRAILENCE_HOSTNAME}/search-route</loc>
    <lastmod>\${BUILD_TIME}</lastmod>
  </url>

</urlset>
`;

function getUrl(page: string, lang: string | null, isDefault: boolean): string {
  const path = lang === null ? '/' : ('/' + lang + '/' + page);
  let url = `  <url>
    <loc>https://\${TRAILENCE_HOSTNAME}${path}</loc>
    <lastmod>\${BUILD_TIME}</lastmod>
`;
  for (const alternate of Object.keys(AvailableLocales)) {
    url += `    <xhtml:link rel="alternate" hreflang="${getSitemapHrefLang(alternate)}" href="https://\${TRAILENCE_HOSTNAME}/${alternate}/${page}" />
`;
  }
  if (isDefault)
    url += `    <xhtml:link rel="alternate" hreflang="x-default" href="https://\${TRAILENCE_HOSTNAME}/" />
`;
  url += `  </url>
`;
  return url;
}

function getPage(page: string, isDefault = false): string {
  let s = '';
  if (isDefault)
    s += getUrl(page, null, true);
  for (const lang of Object.keys(AvailableLocales)) {
    s += getUrl(page, lang, isDefault);
  }
  return s;
}

let sitemap = header;
sitemap += getPage('home', true)
const publicPages: string[] = [
  'contact',
  'register',
  'login',
  'donation',
];
for (const page of publicPages) {
  sitemap += getPage(page);
}
sitemap += footer;
fs.writeFileSync('../../site/sitemap-base.xml', sitemap, {encoding: 'utf8'});
