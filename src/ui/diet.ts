// Dietary needs: the editor and the anonymous summary card.
import type { Diet, DietSection } from '../../shared/api.ts';
import { $, $$, h } from './dom.ts';
import { TAGS } from './dishes.ts';
import { cur, S } from './state.ts';
import { t, locale, type UiKey } from './i18n.ts';
import { openProfile } from './profile.ts';

// The keys are stored in the database: they stay French (the labels come from the catalogs).
const ICONS: [DietSection, [string, string][]][] = [
  [
    'r',
    [
      ['vegetarien', '🌱'],
      ['vegane', '🌿'],
      ['pescetarien', '🐟'],
      ['sans-porc', '🚫'],
    ],
  ],
  [
    'a',
    [
      ['arachides', '🥜'],
      ['noix', '🌰'],
      ['fruits-de-mer', '🦐'],
      ['poisson', '🐠'],
      ['oeufs', '🥚'],
      ['lait', '🥛'],
      ['ble', '🌾'],
      ['soya', '🫘'],
      ['sesame', '🌼'],
      ['moutarde', '🟡'],
      ['sulfites', '🍷'],
    ],
  ],
  [
    'i',
    [
      ['lactose', '🥛'],
      ['gluten', '🌾'],
    ],
  ],
];
/** [section, label, [key, emoji, label][]]: the same keys as the server (server/diet.ts). */
export const DIET: [DietSection, string, [string, string, string][]][] = ICONS.map(([c, list]) => [
  c,
  t(`diet.sections.${c}`),
  list.map(([k, e]) => [k, e, t(`diet.keys.${c}:${k}` as UiKey)]),
]);
export const DIET_INFO: Record<string, { e: string; l: string; cat: string; c: DietSection }> = Object.fromEntries(
  DIET.flatMap(([c, cat, list]) => list.map(([k, e, l]) => [`${c}:${k}`, { e, l, cat, c }])),
);
// The dish tag that answers each need.
export const DIET_TAG: Record<string, string> = {
  'r:vegetarien': 'vege',
  'r:vegane': 'vege',
  'a:arachides': 'sans-noix',
  'a:noix': 'sans-noix',
  'a:lait': 'sans-lactose',
  'i:lactose': 'sans-lactose',
  'a:ble': 'sans-gluten',
  'i:gluten': 'sans-gluten',
};
export function dietEditor(id: string, diet: Diet | null | undefined): string {
  const on = new Set(diet?.keys || []);
  return DIET.map(
    ([c, cat, list]) => `<div class="small w800 m-0 mt-12 mb-4">${t(`diet.headings.${c}`)}</div>
    <div class="catPick">${list.map(([k, e, l]) => `<label><input type="checkbox" name="${id}" value="${c}:${k}"${on.has(`${c}:${k}`) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`).join('')}</div>
    <input type="text" id="${id}X${c}" maxlength="200" class="mt-6" value="${h((diet?.extra?.[c] || []).join(', '))}" placeholder="${DIET_OTHER[c]}">`,
  ).join('');
}
export const DIET_OTHER: Record<string, string> = { r: t('diet.other.r'), a: t('diet.other.a'), i: t('diet.other.i') };
export const DIET_EXTRA_ICON: Record<string, string> = { r: '🍽️', a: '⚠️', i: '🚫' };
// "Intolérance au poivron et concombre." → ['Poivron', 'Concombre']; "Allergic to kiwi and latex" → ['Kiwi', 'Latex']
export const splitFoods = (s: string): string[] =>
  s
    .replace(/^\s*(allergies?|allergic|intol[ée]rances?|intolerant|r[ée]gime|diet)\s*(aux?|à la|à l'|au|à|to|:)?\s*/i, '')
    .split(/\s*(?:,|;|\/|\bet\b|\band\b|\n)\s*/i)
    .map(x =>
      x
        .replace(/[.!]+$/, '')
        .replace(/^(?:(?:aux?|à la|les?|la|du|des|the)\s+|à l'|l')/i, '')
        .trim(),
    )
    .filter(Boolean)
    .map(x => x[0].toUpperCase() + x.slice(1));
export const readDiet = (id: string): Diet => ({
  keys: $$<HTMLInputElement>(`input[name=${id}]:checked`).map(i => i.value),
  extra: Object.fromEntries(['r', 'a', 'i'].map(c => [c, splitFoods($<HTMLInputElement>(`#${id}X${c}`).value)])),
});
export function needsCard(where: 'menu' | 'bring'): string {
  const n = cur().needs || { counts: {}, extra: [] };
  const keys = Object.keys(n.counts)
    .filter(k => DIET_INFO[k])
    .sort((a, b) => 'ria'.indexOf(DIET_INFO[a].c) - 'ria'.indexOf(DIET_INFO[b].c) || n.counts[b] - n.counts[a]);
  const ask = `<a href="#" data-mydiet>${cur().me.diet ? t('diet.editMine') : t('diet.addMine')}</a>`;
  const extra = (n.extra || []).sort((a, b) => 'ria'.indexOf(a.c) - 'ria'.indexOf(b.c) || a.label.localeCompare(b.label, locale));
  if (!keys.length && !extra.length)
    return where === 'bring'
      ? `<section class="card"><h2>${t('diet.title')}</h2><p class="small muted m-0 mt-6">${t('diet.nobody')} ${ask}</p></section>`
      : '';
  const people = (c: number) => `<b>${t('common.people', { n: c })}</b>`;
  const tagged = (tag: string) => cur().dishes.filter(d => (d.tags || '').split(',').includes(tag)).length;
  const chip = (k: string) => {
    const i = DIET_INFO[k],
      c = n.counts[k],
      tag = DIET_TAG[k];
    const cover = tag ? ` <span class="muted">· ${t('diet.covered', { n: tagged(tag), tag: TAGS[tag][0] })}</span>` : '';
    return `<span class="pill m-3 mr-4 ml-0">${i.e} ${h(i.c === 'r' ? i.l : t('common.labeled', { label: i.cat, value: i.l }))} · ${people(c)}${cover}</span>`;
  };
  return `<section class="card needsCard">
    <h2>${t('diet.keepInMind')}</h2>
    <p class="small muted m-0 mt-6 mb-8">${t('diet.keepInMindHint')}</p>
    <div>${['r', 'a', 'i']
      .map(
        c =>
          keys
            .filter(k => DIET_INFO[k].c === c)
            .map(chip)
            .join('') +
          extra
            .filter(x => x.c === c)
            .map(
              x =>
                `<span class="pill m-3 mr-4 ml-0">${DIET_EXTRA_ICON[x.c]} ${h(x.c === 'r' ? x.label : t('common.labeled', { label: DIET.find(d => d[0] === x.c)![1], value: x.label }))} · ${people(x.n)}</span>`,
            )
            .join(''),
      )
      .join('')}</div>
    <p class="small m-0 mt-10">${ask}</p>
  </section>`;
}
document.addEventListener('click', e => {
  const a = (e.target as Element).closest('[data-mydiet]');
  if (a) {
    e.preventDefault();
    openProfile();
  }
});
