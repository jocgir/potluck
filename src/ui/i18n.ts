// The page's language and its texts, through the shared runtime of descaps-common (descaps-common/i18n): the language
// is the `lang` cookie (shared by every app of the domain), else the account's choice (adoptAccountLang),
// else the browser's languages, else English (DEFAULT_LANG).
// The texts are locales/ui/<lang>.json, in ICU MessageFormat. The bundle carries none of them: the current language's
// catalog (and the fallbacks: English, then French, the source) are separate chunks, loaded here before any other module runs.
import type { LangBody } from '../../shared/api.ts';
import {
  createI18n,
  formatList,
  langCookie,
  langOf,
  locale as localeOf,
  pageChoice,
  SOURCE_LANG,
  type Lang,
  type LangChoice,
  type Params,
} from 'descaps-common/i18n';
import { bindLangPickers, langPicker } from 'descaps-common/ui';
import { htmlMessage } from '../../shared/html.ts';
import type fr from '../../locales/ui/fr.json';

export type UiKey = keyof typeof fr;
type Catalog = Record<UiKey, string>;

/** The page's choice: a language, or a language in a region (fr-FR: French texts, dates and numbers as in France). */
export const choice: LangChoice = pageChoice(document.cookie, navigator.languages);
/** The page's language, whose catalogs it shows. */
export const lang: Lang = langOf(choice);
/** The BCP 47 locale: for Intl, sorting and `<html lang>`. */
export const locale = localeOf(choice);

// The build bundles JSON as text (scripts/build-ui.mjs).
const load = async (l: Lang): Promise<Catalog> => JSON.parse((await import(`../../locales/ui/${l}.json`)).default);
// The source catalog (French) always; English and the page's own when they differ, for the runtime's fallback.
const wanted = [...new Set<Lang>([SOURCE_LANG, 'en', lang])];
const loaded = await Promise.all(wanted.map(load));
const i18n = createI18n<UiKey>(Object.fromEntries(wanted.map((l, i) => [l, loaded[i]])) as { fr: Catalog });

/** A text of the page, in its language (English, then French, when the language lacks it). */
export const t = (key: UiKey, params?: Params): string => i18n.t(choice, key, params);
/** A text as HTML: escaped, except the values given in `html`, which are already HTML (e.g. `<b>…</b>`). */
export const tHtml = (key: UiKey, html: Record<string, string>, params?: Params): string => htmlMessage(p => t(key, p), html, params);
/** "A, B and C" in the page's language. */
export const listOf = (items: readonly string[]): string => formatList(choice, items);
/** Whether a key exists (for keys built from data: a theme, a status, a tag). */
export const has = (key: string): key is UiKey => i18n.has(key);

/** Switches the language: the server sets the cookie (for the whole domain) and, when logged in, keeps the language
 * (fr for fr-FR) on the account; then the page reloads in it. */
export async function setLang(l: LangChoice): Promise<void> {
  try {
    const r = await fetch('/api/lang', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lang: l } satisfies LangBody),
    });
    if (!r.ok) throw new Error(String(r.status));
  } catch {
    document.cookie = langCookie(l);
  }
  // What must survive the reload (an open account dialog, src/ui/account.ts) is kept now.
  window.dispatchEvent(new Event('pl:langreload'));
  location.reload();
}

/** Fills public/index.html: data-i18n (text), data-i18n-placeholder / -title / -aria-label, and the language menus. */
export function translatePage(root: ParentNode = document): void {
  document.documentElement.lang = locale;
  document.title = t('page.title');
  document.querySelector('meta[name=description]')?.setAttribute('content', t('page.description'));
  // The language menus (descaps-common/ui): each language with its flag, and its regions. data-lang-menu holds the
  // button's classes (the app's look).
  for (const [i, box] of [...root.querySelectorAll<HTMLElement>('[data-lang-menu]')].entries()) {
    box.innerHTML = langPicker(choice, { label: t('lang.label'), name: `lang${i}`, className: box.dataset.langMenu ?? '' });
  }
  const text = (el: Element, attr: string) => t(el.getAttribute(attr) as UiKey);
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = text(el, 'data-i18n');
  for (const attr of ['placeholder', 'title', 'aria-label'])
    for (const el of root.querySelectorAll(`[data-i18n-${attr}]`)) el.setAttribute(attr, text(el, `data-i18n-${attr}`));
}
// The page's own texts are filled before any other module reads or changes them.
translatePage();
bindLangPickers(l => setLang(l));
/**
 * Once logged in (GET /api/me): when this browser has no language cookie, the account's choice wins over the browser's
 * languages. If it changes the page's language, it is set as this browser's choice too, and the page reloads in it.
 */
export function adoptAccountLang(accountLang: string | null | undefined): void {
  const wanted = pageChoice(document.cookie, navigator.languages, accountLang);
  if (wanted !== choice) void setLang(wanted);
}
