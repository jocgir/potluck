// @ts-nocheck -- typed module by module in #4, step 5.
// Dietary needs: the editor and the anonymous summary card.
import { $, $$, h } from './dom.ts';
import { TAGS } from './dishes.ts';
import { S } from './state.ts';

export const DIET = [
  ['r', 'Régime', [['vegetarien', '🌱', 'Végétarien'], ['vegane', '🌿', 'Végane'], ['pescetarien', '🐟', 'Pescétarien'], ['sans-porc', '🚫', 'Sans porc']]],
  ['a', 'Allergie', [['arachides', '🥜', 'Arachides'], ['noix', '🌰', 'Noix'], ['fruits-de-mer', '🦐', 'Fruits de mer'], ['poisson', '🐠', 'Poisson'], ['oeufs', '🥚', 'Œufs'], ['lait', '🥛', 'Lait'], ['ble', '🌾', 'Blé'], ['soya', '🫘', 'Soya'], ['sesame', '🌼', 'Sésame'], ['moutarde', '🟡', 'Moutarde'], ['sulfites', '🍷', 'Sulfites']]],
  ['i', 'Intolérance', [['lactose', '🥛', 'Lactose'], ['gluten', '🌾', 'Gluten (cœliaque)']]]
];
export const DIET_INFO = Object.fromEntries(DIET.flatMap(([c, cat, list]) => list.map(([k, e, l]) => [`${c}:${k}`, { e, l, cat, c }])));
// Étiquette de plat qui répond à chaque besoin.
export const DIET_TAG = { 'r:vegetarien': 'vege', 'r:vegane': 'vege', 'a:arachides': 'sans-noix', 'a:noix': 'sans-noix', 'a:lait': 'sans-lactose', 'i:lactose': 'sans-lactose', 'a:ble': 'sans-gluten', 'i:gluten': 'sans-gluten' };
export function dietEditor(id, diet) {
  const on = new Set(diet?.keys || []);
  return DIET.map(([c, cat, list]) => `<div class="small" style="font-weight:800;margin:12px 0 4px">${cat === 'Régime' ? 'Régime' : cat === 'Allergie' ? 'Allergies' : 'Intolérances'}</div>
    <div class="catPick">${list.map(([k, e, l]) => `<label><input type="checkbox" name="${id}" value="${c}:${k}"${on.has(`${c}:${k}`) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`).join('')}</div>
    <input type="text" id="${id}X${c}" maxlength="200" style="margin-top:6px" value="${h((diet?.extra?.[c] || []).join(', '))}" placeholder="${DIET_OTHER[c]}">`).join('');
}
export const DIET_OTHER = { r: 'Autre régime ou préférence (ex. : sans sucre, halal)', a: 'Autre allergie (ex. : kiwi, latex)', i: 'Autre intolérance (ex. : poivron, concombre)' };
export const DIET_EXTRA_ICON = { r: '🍽️', a: '⚠️', i: '🚫' };
// « Intolérance au poivron et concombre. » → ['Poivron', 'Concombre']
export const splitFoods = s => s.replace(/^\s*(allergies?|intol[ée]rances?|r[ée]gime)\s*(aux?|à la|à l'|au|à|:)?\s*/i, '')
  .split(/\s*(?:,|;|\/|\bet\b|\n)\s*/i).map(x => x.replace(/[.!]+$/, '').replace(/^(?:(?:aux?|à la|les?|la|du|des)\s+|à l'|l')/i, '').trim()).filter(Boolean)
  .map(x => x[0].toUpperCase() + x.slice(1));
export const readDiet = id => ({ keys: $$(`input[name=${id}]:checked`).map(i => i.value), extra: Object.fromEntries(['r', 'a', 'i'].map(c => [c, splitFoods($(`#${id}X${c}`).value)])) });
export function needsCard(where) {
  const n = S.st.needs || { counts: {}, extra: [] };
  const keys = Object.keys(n.counts).filter(k => DIET_INFO[k]).sort((a, b) => 'ria'.indexOf(DIET_INFO[a].c) - 'ria'.indexOf(DIET_INFO[b].c) || n.counts[b] - n.counts[a]);
  const ask = `<a href="#" data-mydiet>${S.st.me.diet ? 'Modifier mes besoins' : 'Indiquer les miens'}</a>`;
  const extra = (n.extra || []).sort((a, b) => 'ria'.indexOf(a.c) - 'ria'.indexOf(b.c) || a.label.localeCompare(b.label, 'fr'));
  if (!keys.length && !extra.length)
    return where === 'apporter' ? `<section class="card"><h2>Allergies et régimes</h2><p class="small muted" style="margin:6px 0 0">Personne n'a encore indiqué d'allergie, d'intolérance ou de régime. ${ask}</p></section>` : '';
  const people = c => `<b>${c} personne${c > 1 ? 's' : ''}</b>`;
  const tagged = tag => S.st.dishes.filter(d => (d.tags || '').split(',').includes(tag)).length;
  const chip = k => {
    const i = DIET_INFO[k], c = n.counts[k], tag = DIET_TAG[k];
    const cover = tag ? ` <span class="muted">· ${tagged(tag)} plat${tagged(tag) > 1 ? 's' : ''} ${TAGS[tag][0]}</span>` : '';
    return `<span class="pill" style="margin:3px 4px 3px 0">${i.e} ${i.c === 'r' ? '' : i.cat + ' : '}${h(i.l)} · ${people(c)}${cover}</span>`;
  };
  return `<section class="card needsCard">
    <h2>À garder en tête</h2>
    <p class="small muted" style="margin:6px 0 8px">Allergies, intolérances et régimes des membres, sans dire qui a quoi. Pense à indiquer les particularités de ton plat (🌱, 🌾, 🥜, 🥛) quand tu l'ajoutes.</p>
    <div>${['r', 'a', 'i'].map(c => keys.filter(k => DIET_INFO[k].c === c).map(chip).join('')
      + extra.filter(x => x.c === c).map(x => `<span class="pill" style="margin:3px 4px 3px 0">${DIET_EXTRA_ICON[x.c]} ${x.c === 'r' ? '' : DIET.find(d => d[0] === x.c)[1] + ' : '}${h(x.label)} · ${people(x.n)}</span>`).join('')).join('')}</div>
    <p class="small" style="margin:10px 0 0">${ask}</p>
  </section>`;
}
document.addEventListener('click', e => { const a = e.target.closest('[data-mydiet]'); if (a) { e.preventDefault(); $('#meBtn').click(); } });
