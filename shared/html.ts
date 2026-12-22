// HTML for the pages and the emails: escaping, and translated messages with HTML around some of their values.
import type { Params } from 'descaps-common/i18n';

/** Escapes text for HTML (element content and quoted attributes). */
export const h = (s: unknown): string =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c],
  );

/**
 * A translated message as HTML: its text is escaped, except the values given in `html`, which are already HTML
 * (e.g. `{ email: '<b>…</b>' }`). Catalogs never hold markup: the code puts it around the values.
 */
export function htmlMessage(format: (params: Params) => string, html: Record<string, string>, params: Params = {}): string {
  const names = Object.keys(html);
  const marked = format({ ...params, ...Object.fromEntries(names.map((k, i) => [k, `\u0001${i}\u0002`])) });
  return h(marked).replace(/\u0001(\d+)\u0002/g, (_, i: string) => html[names[Number(i)]]);
}
