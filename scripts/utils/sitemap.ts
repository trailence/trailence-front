export function getSitemapHrefLang(lang: string): string {
  switch (lang) {
    case 'zh': return 'zh-Hans';
    default: return lang;
  }
}

export function getLangFromSitemapHref(href: string): string {
  switch (href) {
    case 'zh-Hans': return 'zh';
    default: return href;
  }
}
