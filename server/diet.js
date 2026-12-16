// Dietary needs: cleaning what members enter and summing them up for a meal.
import { clip } from './util.js';

// Besoins alimentaires : r = régime, a = allergie, i = intolérance (même liste que l'interface).
export const DIET_KEYS = new Set(['r:vegetarien', 'r:vegane', 'r:pescetarien', 'r:sans-porc',
  'a:arachides', 'a:noix', 'a:fruits-de-mer', 'a:poisson', 'a:oeufs', 'a:lait', 'a:ble', 'a:soya', 'a:sesame', 'a:moutarde', 'a:sulfites',
  'i:lactose', 'i:gluten']);
// extra : ce qui n'est pas dans la liste, par section (r, a, i), un aliment par élément.
export function cleanDiet(d) {
  const keys = [...new Set((Array.isArray(d?.keys) ? d.keys : []).filter(k => DIET_KEYS.has(k)))];
  const extra = {};
  for (const c of ['r', 'a', 'i']) {
    const list = [...new Set((Array.isArray(d?.extra?.[c]) ? d.extra[c] : []).map(x => clip(x, 40)).filter(Boolean))].slice(0, 10);
    if (list.length) extra[c] = list;
  }
  return keys.length || Object.keys(extra).length ? JSON.stringify({ keys, extra }) : null;
}
export const parseDiet = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// Résumé anonyme : combien de membres actifs ont chaque besoin, sans dire qui.
export const foldKey = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/s$/, '').trim();
export function dietSummary(members) {
  const counts = {}, extra = {};
  for (const p of members) {
    if (!p.active) continue;
    const d = parseDiet(p.diet); if (!d) continue;
    for (const k of d.keys || []) counts[k] = (counts[k] || 0) + 1;
    for (const [c, list] of Object.entries(d.extra || {}))
      for (const label of list) { const e = extra[c + ':' + foldKey(label)] ||= { c, label, n: 0 }; e.n++; }
  }
  return { counts, extra: Object.values(extra) };
}
