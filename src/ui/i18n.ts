// The page's language: French or English (shared/i18n.ts says how it is picked), its texts (L) and the switch.
import { LANG_COOKIE, pickLang, type Lang } from '../../shared/i18n.ts';
import { fr, type Strings } from './strings/fr.ts';
import { en } from './strings/en.ts';

const cookie = document.cookie.split(';').map(c => c.trim().split('=')).find(([k]) => k === LANG_COOKIE)?.[1];
export const lang: Lang = pickLang(cookie, navigator.languages);
/** Every text of the UI, in the page's language. */
export const L: Strings = lang === 'en' ? en : fr;
export const locale = L.locale;

/** Switches the language: the server sets the cookie (for the whole domain), then the page reloads in it. */
export async function setLang(l: Lang): Promise<void> {
  try { await fetch('/api/lang', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: l }) }); }
  catch { document.cookie = `${LANG_COOKIE}=${l}; Path=/; SameSite=Lax; Max-Age=${400 * 86400}`; }
  location.reload();
}
export const otherLang = (): Lang => lang === 'en' ? 'fr' : 'en';

/** A text of L by its path ("login.email"), for public/index.html. */
function at(path: string): string {
  const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], L);
  if (typeof v !== 'string') throw new Error(`No text for ${path}`);
  return v;
}
/** Fills public/index.html: data-i18n (text), data-i18n-html, and data-i18n-placeholder / -title / -aria-label. */
export function translatePage(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  document.title = L.page.title;
  document.querySelector('meta[name=description]')?.setAttribute('content', L.page.description);
  // The FR/EN switch shows the other language.
  for (const b of root.querySelectorAll<HTMLElement>('[data-lang-switch]')) {
    b.textContent = L.switchTo.label; b.title = L.switchTo.title; b.lang = otherLang();
    b.onclick = () => setLang(otherLang());
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = at(el.dataset.i18n as string);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-html]')) el.innerHTML = at(el.dataset.i18nHtml as string);
  for (const attr of ['placeholder', 'title', 'aria-label'])
    for (const el of root.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`)) el.setAttribute(attr, at(el.getAttribute(`data-i18n-${attr}`) as string));
}
// The page's own texts are filled before any other module reads or changes them.
translatePage();
