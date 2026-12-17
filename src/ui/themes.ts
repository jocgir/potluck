// Skin (menu-noel) and meal themes: colours, falling decorations, theme picker.
import { $, cap, h, pick, store } from './dom.ts';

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

// ---------- habillage selon l'adresse ----------
// menu-noel.descaps.ca est la même app, avec le thème Noël figé partout.
// En local : ajouter ?habillage=noel à l'adresse pour l'essayer.
export const SKIN: Skin = (() => {
  const q = new URLSearchParams(location.search).get('habillage');
  if (q !== null) store.set('habillage', q || null);
  const noel = location.hostname.startsWith('menu-noel.') || store.get<string | null>('habillage', null) === 'noel';
  return noel ? { theme: 'noel', name: 'Menu de Noël', logo: '🎄', tagline: 'Le menu des Fêtes où chacun apporte sa part.' }
              : { theme: null, name: 'Potluck', logo: '🍲', tagline: null };
})();

// ---------- thèmes ----------
export const de = (x: string): string => /^[aeiouyhàâéèêëîïôöùûü]/i.test(x) ? `d'${x}` : `de ${x}`;
export const THEMES: Record<string, Theme> = {
  neutre: { label: 'Élégant', icon: '🍽️', fx: [], sparkle: ['✨', '⭐', '👌', '🥂'], orn: 'Menu',
    fancy: [x => `${cap(x)}, signature de la maison`, x => `${cap(x)} en grande tenue de soirée`] },
  noel: { label: 'Noël', icon: '🎄', fx: ['❄', '❅', '❆', '❄', '·', '•', '❅', '🎁', '⭐'], sparkle: ['✨', '🎄', '⭐', '🎁', '❄️', '🔔', '🎅', '🤶', '🦌', '⛄'], orn: 'Menu',
    flyer: '🦌🦌🦌🛷🎅', parade: ['🎄', '🎅', '🎁', '🦌', '⛄', '🤶', '🎁', '🎄'],
    fancy: [x => `${cap(x)}, avec la bénédiction du père Noël`, x => `${cap(x)} qui a fait trois fois le tour du traîneau`, x => `Le trésor caché du réveillon : ${x}`, x => `Couronne impériale ${de(x)} des neiges`, x => `Valse ${de(x)} sous les aurores boréales`] },
  automne: { label: 'Automne et érable', icon: '🍁', fx: ['🍁', '🍂', '🍁', '·'], sparkle: ['🍁', '🍂', '🥞', '✨'], orn: 'Menu',
    fancy: [x => `${cap(x)} à la tire d'érable de la cabane`, x => `${cap(x)}, récolte des premières gelées`, x => `Festin forestier ${de(x)}`] },
  ete: { label: 'Été et BBQ', icon: '☀️', fx: ['✦', '·', '•', '✧'], sparkle: ['☀️', '🌴', '🍉', '🔥', '😎'], orn: 'Au menu',
    fancy: [x => `${cap(x)} grillé sous le soleil de juillet`, x => `${cap(x)}, édition terrasse`, x => `Vacances gourmandes ${de(x)}`] },
  printemps: { label: 'Printemps et Pâques', icon: '🌸', fx: ['🌸', '✿', '·', '🌼'], sparkle: ['🌸', '🌷', '🐣', '🌼'], orn: 'Menu',
    fancy: [x => `${cap(x)}, caché par le lapin de Pâques`, x => `${cap(x)} des premiers bourgeons`, x => `Floraison ${de(x)}`] },
  halloween: { label: 'Halloween', icon: '🎃', fx: ['🦇', '·', '✦', '🦇'], sparkle: ['🎃', '👻', '🦇', '🕸️'], orn: 'Menu ensorcelé',
    flyer: '🧙‍♀️', parade: ['🎃', '👻', '🕷️', '🧙', '🦇', '🍬', '🎃'],
    fancy: [x => `${cap(x)} tout droit sorti du chaudron`, x => `${cap(x)} hanté par trois fantômes`, x => `Potion maléfique ${de(x)}`] },
  fete: { label: 'Fête', icon: '🎉', fx: ['●', '▲', '■', '✦'], sparkle: ['🎉', '🎈', '🥳', '🎊', '✨'], orn: 'Menu',
    fancy: [x => `${cap(x)} pour souffler les bougies`, x => `${cap(x)}, en confettis et serpentins`, x => `Grand gala ${de(x)}`] }
};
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
  // Une simple liste déroulante : on ne voit que le thème choisi.
  el.classList.remove('themes');
  if (SKIN.theme) { el.hidden = true; if (wrap) wrap.hidden = true; el.innerHTML = `<select name="${name}" hidden><option value="${h(sel || SKIN.theme)}" selected></option></select>`; return; }
  const cur = THEMES[sel as string] ? sel : Object.keys(THEMES)[0];
  el.innerHTML = `<select name="${name}" style="max-width:260px">${Object.entries(THEMES).map(([k, t]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${t.icon} ${h(t.label)}</option>`).join('')}</select>`;
}
