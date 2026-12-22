// Skin (menu-noel) and meal themes: colours, falling decorations, theme picker.
import { $, cap, h, pick, store } from './dom.ts';
import { has, t, type UiKey } from './i18n.ts';

/** A meal theme: its colours (style.css, body[data-theme]), decorations and fancy-name templates. */
export interface Theme {
  label: string;
  icon: string;
  /** Characters that fall in the background. */
  fx: string[];
  sparkle: string[];
  /** The word under the menu's title. */
  orn: string;
  flyer?: string;
  parade?: string[];
  fancy: ((x: string) => string)[];
}
export interface Skin {
  theme: string | null;
  name: string;
  logo: string;
  tagline: string | null;
}

// ---------- skin by address ----------
// menu-noel.descaps.ca is the same app, with the Christmas theme fixed everywhere.
// Locally: add ?skin=noel to the address to try it (?habillage=noel in earlier versions), ?skin= to go back.
export const SKIN: Skin = (() => {
  const q = new URLSearchParams(location.search),
    asked = q.get('skin') ?? q.get('habillage');
  if (asked !== null) store.set('skin', asked || null);
  const christmas =
    location.hostname.startsWith('menu-noel.') ||
    (store.get<string | null>('skin', null) ?? store.get<string | null>('habillage', null)) === 'noel';
  return christmas
    ? { theme: 'noel', name: t('skin.christmas.name'), logo: '🎄', tagline: t('skin.christmas.tagline') }
    : { theme: null, name: 'Potluck', logo: '🍲', tagline: null };
})();

// ---------- themes ----------
// The keys (neutre, noel…) are stored in events.theme: they stay as they are. Labels and the fancy-name templates
// (shared/fancy.ts) come from the catalogs.
type Look = Omit<Theme, 'label' | 'orn' | 'fancy'>;
const LOOKS: Record<string, Look> = {
  neutre: { icon: '🍽️', fx: [], sparkle: ['✨', '⭐', '👌', '🥂'] },
  noel: {
    icon: '🎄',
    fx: ['❄', '❅', '❆', '❄', '·', '•', '❅', '🎁', '⭐'],
    sparkle: ['✨', '🎄', '⭐', '🎁', '❄️', '🔔', '🎅', '🤶', '🦌', '⛄'],
    flyer: '🦌🦌🦌🛷🎅',
    parade: ['🎄', '🎅', '🎁', '🦌', '⛄', '🤶', '🎁', '🎄'],
  },
  automne: { icon: '🍁', fx: ['🍁', '🍂', '🍁', '·'], sparkle: ['🍁', '🍂', '🥞', '✨'] },
  ete: { icon: '☀️', fx: ['✦', '·', '•', '✧'], sparkle: ['☀️', '🌴', '🍉', '🔥', '😎'] },
  printemps: { icon: '🌸', fx: ['🌸', '✿', '·', '🌼'], sparkle: ['🌸', '🌷', '🐣', '🌼'] },
  halloween: {
    icon: '🎃',
    fx: ['🦇', '·', '✦', '🦇'],
    sparkle: ['🎃', '👻', '🦇', '🕸️'],
    flyer: '🧙‍♀️',
    parade: ['🎃', '👻', '🕷️', '🧙', '🦇', '🍬', '🎃'],
  },
  fete: { icon: '🎉', fx: ['●', '▲', '■', '✦'], sparkle: ['🎉', '🎈', '🥳', '🎊', '✨'] },
};
/** A theme's fancy-name templates: fancy.theme.<theme>.1, .2… of the catalogs, given a singular form. */
const templates = (theme: string): Theme['fancy'] => {
  const out: Theme['fancy'] = [];
  for (let n = 1, key = `fancy.theme.${theme}.${n}`; has(key); key = `fancy.theme.${theme}.${++n}`) {
    const k = key;
    out.push(x => t(k, { x }));
  }
  return out;
};
export const THEMES: Record<string, Theme> = Object.fromEntries(
  Object.entries(LOOKS).map(([k, look]) => [
    k,
    { ...look, label: t(`themes.${k}.label` as UiKey), orn: t(`themes.${k}.orn` as UiKey), fancy: templates(k) },
  ]),
);
export const FX_COLORS: Record<string, string[]> = { fete: ['#fde68a', '#f9a8d4', '#a5f3fc', '#fff'] };
export let fxTheme: string | null = null;
export function applyTheme(theme: string | null | undefined): void {
  const t = SKIN.theme || (THEMES[theme as string] ? (theme as string) : 'neutre');
  document.body.dataset.theme = t;
  $<HTMLMetaElement>('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--top1').trim() || '#c2410c';
  if (fxTheme === t) return;
  fxTheme = t;
  const el = $('#fx');
  el.textContent = '';
  const chars = THEMES[t].fx;
  for (let i = 0; chars.length && i < 20; i++) {
    const f = document.createElement('i');
    f.textContent = chars[i % chars.length];
    f.style.left = Math.random() * 100 + '%';
    f.style.fontSize = 8 + Math.random() * 12 + 'px';
    f.style.animationDuration = 7 + Math.random() * 9 + 's';
    f.style.animationDelay = -Math.random() * 14 + 's';
    if (FX_COLORS[t]) f.style.color = pick(FX_COLORS[t]);
    el.append(f);
  }
  if (THEMES[t].flyer) {
    const f = document.createElement('span');
    f.className = 'flyer';
    f.textContent = THEMES[t].flyer;
    el.append(f);
  }
}
export function themePicker(el: HTMLElement, name: string, sel: string | null | undefined): void {
  const wrap = el.previousElementSibling?.matches('label.f') ? (el.previousElementSibling as HTMLElement) : null;
  // A plain drop-down list: only the chosen theme shows.
  el.classList.remove('themes');
  if (SKIN.theme) {
    el.hidden = true;
    if (wrap) wrap.hidden = true;
    el.innerHTML = `<select name="${name}" hidden><option value="${h(sel || SKIN.theme)}" selected></option></select>`;
    return;
  }
  const cur = THEMES[sel as string] ? sel : Object.keys(THEMES)[0];
  el.innerHTML = `<select name="${name}" class="maxw-260">${Object.entries(THEMES)
    .map(([k, t]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${t.icon} ${h(t.label)}</option>`)
    .join('')}</select>`;
}
