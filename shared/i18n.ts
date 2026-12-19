// Languages: which one a request or a page uses. The server (server/messages.ts) and the UI (src/ui/strings/)
// each keep their own French and English catalogs; this file only picks the language.
//
// The choice lives in the `lang` cookie (fr or en). The server sets it for the whole COOKIE_DOMAIN, so the
// other apps of the domain (Pigeon) use the same language. Without it, the browser's Accept-Language decides,
// and French is the default.

export type Lang = 'fr' | 'en';
export const LANGS: readonly Lang[] = ['fr', 'en'];
export const DEFAULT_LANG: Lang = 'fr';
export const LANG_COOKIE = 'lang';

export const isLang = (s: unknown): s is Lang => s === 'fr' || s === 'en';

/** The first supported language of an Accept-Language header (or navigator.languages), by preference. */
export function fromAccept(accept: string | readonly string[] | null | undefined): Lang | null {
  const items = typeof accept === 'string'
    ? accept.split(',').map((part, i) => {
        const [tag, ...params] = part.trim().split(';');
        const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
        return { tag: tag.trim().toLowerCase(), q: q ? Number(q.slice(2)) || 0 : 1, i };
      }).sort((a, b) => b.q - a.q || a.i - b.i).map(x => x.tag)
    : [...(accept || [])].map(t => t.toLowerCase());
  for (const tag of items) {
    const base = tag.split('-')[0];
    if (isLang(base)) return base;
  }
  return null;
}

/** The language to use: the `lang` cookie, else Accept-Language, else French. */
export function pickLang(cookie: string | null | undefined, accept: string | readonly string[] | null | undefined): Lang {
  return isLang(cookie) ? cookie : fromAccept(accept) || DEFAULT_LANG;
}

/** The locale for dates and sorting. */
export const LOCALE: Record<Lang, string> = { fr: 'fr-CA', en: 'en-CA' };
