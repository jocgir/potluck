// Skin (menu-noel) and meal themes: colours, falling decorations, theme picker.
import { $, cap, h, pick, store } from './dom.ts';
import { L, lang } from './i18n.ts';
import type { Lang } from '../../shared/i18n.ts';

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
  const q = new URLSearchParams(location.search), asked = q.get('skin') ?? q.get('habillage');
  if (asked !== null) store.set('skin', asked || null);
  const christmas = location.hostname.startsWith('menu-noel.') || (store.get<string | null>('skin', null) ?? store.get<string | null>('habillage', null)) === 'noel';
  return christmas ? { theme: 'noel', name: L.skin.christmas.name, logo: '🎄', tagline: L.skin.christmas.tagline }
                   : { theme: null, name: 'Potluck', logo: '🍲', tagline: null };
})();

// ---------- themes ----------
// The keys (neutre, noel…) are stored in events.theme: they stay as they are. Labels come from the catalogs;
// the fancy-name templates (shared/fancy.ts) are written for each language.
export const de = (x: string): string => /^[aeiouyhàâéèêëîïôöùûü]/i.test(x) ? `d'${x}` : `de ${x}`;
type Look = Omit<Theme, 'label' | 'orn' | 'fancy'>;
const LOOKS: Record<string, Look> = {
  neutre: { icon: '🍽️', fx: [], sparkle: ['✨', '⭐', '👌', '🥂'] },
  noel: { icon: '🎄', fx: ['❄', '❅', '❆', '❄', '·', '•', '❅', '🎁', '⭐'], sparkle: ['✨', '🎄', '⭐', '🎁', '❄️', '🔔', '🎅', '🤶', '🦌', '⛄'],
    flyer: '🦌🦌🦌🛷🎅', parade: ['🎄', '🎅', '🎁', '🦌', '⛄', '🤶', '🎁', '🎄'] },
  automne: { icon: '🍁', fx: ['🍁', '🍂', '🍁', '·'], sparkle: ['🍁', '🍂', '🥞', '✨'] },
  ete: { icon: '☀️', fx: ['✦', '·', '•', '✧'], sparkle: ['☀️', '🌴', '🍉', '🔥', '😎'] },
  printemps: { icon: '🌸', fx: ['🌸', '✿', '·', '🌼'], sparkle: ['🌸', '🌷', '🐣', '🌼'] },
  halloween: { icon: '🎃', fx: ['🦇', '·', '✦', '🦇'], sparkle: ['🎃', '👻', '🦇', '🕸️'], flyer: '🧙‍♀️', parade: ['🎃', '👻', '🕷️', '🧙', '🦇', '🍬', '🎃'] },
  fete: { icon: '🎉', fx: ['●', '▲', '■', '✦'], sparkle: ['🎉', '🎈', '🥳', '🎊', '✨'] }
};
const FANCY: Record<Lang, Record<string, Theme['fancy']>> = {
  fr: {
    neutre: [x => `${cap(x)}, signature de la maison`, x => `${cap(x)} en grande tenue de soirée`],
    noel: [x => `${cap(x)}, avec la bénédiction du père Noël`, x => `${cap(x)} qui a fait trois fois le tour du traîneau`, x => `Le trésor caché du réveillon : ${x}`, x => `Couronne impériale ${de(x)} des neiges`, x => `Valse ${de(x)} sous les aurores boréales`],
    automne: [x => `${cap(x)} à la tire d'érable de la cabane`, x => `${cap(x)}, récolte des premières gelées`, x => `Festin forestier ${de(x)}`],
    ete: [x => `${cap(x)} grillé sous le soleil de juillet`, x => `${cap(x)}, édition terrasse`, x => `Vacances gourmandes ${de(x)}`],
    printemps: [x => `${cap(x)}, caché par le lapin de Pâques`, x => `${cap(x)} des premiers bourgeons`, x => `Floraison ${de(x)}`],
    halloween: [x => `${cap(x)} tout droit sorti du chaudron`, x => `${cap(x)} hanté par trois fantômes`, x => `Potion maléfique ${de(x)}`],
    fete: [x => `${cap(x)} pour souffler les bougies`, x => `${cap(x)}, en confettis et serpentins`, x => `Grand gala ${de(x)}`]
  },
  en: {
    neutre: [x => `${cap(x)}, house signature`, x => `${cap(x)} in full evening dress`],
    noel: [x => `${cap(x)}, with Santa's blessing`, x => `${cap(x)} that went three times around the sleigh`, x => `The hidden treasure of Christmas Eve: ${x}`, x => `Imperial snow crown of ${x}`, x => `Waltz of ${x} under the northern lights`],
    automne: [x => `${cap(x)} with sugar-shack maple taffy`, x => `${cap(x)}, harvest of the first frosts`, x => `Forest feast of ${x}`],
    ete: [x => `${cap(x)} grilled under the July sun`, x => `${cap(x)}, patio edition`, x => `Gourmet holidays of ${x}`],
    printemps: [x => `${cap(x)}, hidden by the Easter bunny`, x => `${cap(x)} of the first buds`, x => `Blossoming of ${x}`],
    halloween: [x => `${cap(x)} straight out of the cauldron`, x => `${cap(x)} haunted by three ghosts`, x => `Wicked potion of ${x}`],
    fete: [x => `${cap(x)} to blow out the candles`, x => `${cap(x)}, in confetti and streamers`, x => `Grand gala of ${x}`]
  }
};
export const THEMES: Record<string, Theme> = Object.fromEntries(Object.entries(LOOKS).map(([k, look]) =>
  [k, { ...look, label: L.themes[k].label, orn: L.themes[k].orn, fancy: FANCY[lang][k] }]));
export const FX_COLORS: Record<string, string[]> = { fete: ['#fde68a', '#f9a8d4', '#a5f3fc', '#fff'] };
export let fxTheme: string | null = null;
export function applyTheme(theme: string | null | undefined): void {
  const t = SKIN.theme || (THEMES[theme as string] ? theme as string : 'neutre');
  document.body.dataset.theme = t;
  $<HTMLMetaElement>('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--top1').trim() || '#c2410c';
  if (fxTheme === t) return;
  fxTheme = t;
  const el = $('#fx'); el.textContent = '';
  const chars = THEMES[t].fx;
  for (let i = 0; chars.length && i < 20; i++) {
    const f = document.createElement('i');
    f.textContent = chars[i % chars.length];
    f.style.left = (Math.random() * 100) + '%';
    f.style.fontSize = (8 + Math.random() * 12) + 'px';
    f.style.animationDuration = (7 + Math.random() * 9) + 's';
    f.style.animationDelay = (-Math.random() * 14) + 's';
    if (FX_COLORS[t]) f.style.color = pick(FX_COLORS[t]);
    el.append(f);
  }
  if (THEMES[t].flyer) { const f = document.createElement('span'); f.className = 'flyer'; f.textContent = THEMES[t].flyer; el.append(f); }
}
export function themePicker(el: HTMLElement, name: string, sel: string | null | undefined): void {
  const wrap = el.previousElementSibling?.matches('label.f') ? el.previousElementSibling as HTMLElement : null;
  // A plain drop-down list: only the chosen theme shows.
  el.classList.remove('themes');
  if (SKIN.theme) { el.hidden = true; if (wrap) wrap.hidden = true; el.innerHTML = `<select name="${name}" hidden><option value="${h(sel || SKIN.theme)}" selected></option></select>`; return; }
  const cur = THEMES[sel as string] ? sel : Object.keys(THEMES)[0];
  el.innerHTML = `<select name="${name}" style="max-width:260px">${Object.entries(THEMES).map(([k, t]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${t.icon} ${h(t.label)}</option>`).join('')}</select>`;
}
