// Dietary needs: cleaning what members enter and summing them up for a meal.
import { clip } from './util.ts';
import type { Diet, MemberRow } from './types.ts';
import type { DietSummary } from '../shared/api.ts';

// Dietary needs: r = diet, a = allergy, i = intolerance (the same list as the UI). The keys are stored in members.diet.
export const DIET_KEYS = new Set([
  'r:vegetarien',
  'r:vegane',
  'r:pescetarien',
  'r:sans-porc',
  'a:arachides',
  'a:noix',
  'a:fruits-de-mer',
  'a:poisson',
  'a:oeufs',
  'a:lait',
  'a:ble',
  'a:soya',
  'a:sesame',
  'a:moutarde',
  'a:sulfites',
  'i:lactose',
  'i:gluten',
]);
// extra: what is not in the list, by section (r, a, i), one food per item.
export function cleanDiet(raw: unknown): string | null {
  const d = raw as { keys?: unknown; extra?: Record<string, unknown> } | null | undefined; // untrusted JSON
  const keys = [...new Set((Array.isArray(d?.keys) ? d.keys : []).filter((k: string) => DIET_KEYS.has(k)))];
  const extra: Diet['extra'] = {};
  for (const c of ['r', 'a', 'i'] as const) {
    const list = [
      ...new Set((Array.isArray(d?.extra?.[c]) ? (d.extra[c] as unknown[]) : []).map(x => clip(x, 40)).filter((x): x is string => !!x)),
    ].slice(0, 10);
    if (list.length) extra[c] = list;
  }
  return keys.length || Object.keys(extra).length ? JSON.stringify({ keys, extra }) : null;
}
export const parseDiet = (s: string | null): Diet | null => {
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};
// Anonymous summary: how many active members have each need, without saying who.
export const foldKey = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/s$/, '')
    .trim();
export function dietSummary(members: Pick<MemberRow, 'active' | 'diet'>[]): DietSummary {
  const counts: Record<string, number> = {},
    extra: Record<string, { c: string; label: string; n: number }> = {};
  for (const p of members) {
    if (!p.active) continue;
    const d = parseDiet(p.diet);
    if (!d) continue;
    for (const k of d.keys || []) counts[k] = (counts[k] || 0) + 1;
    for (const [c, list] of Object.entries(d.extra || {}))
      for (const label of list) {
        const e = (extra[c + ':' + foldKey(label)] ||= { c, label, n: 0 });
        e.n++;
      }
  }
  return { counts, extra: Object.values(extra) };
}
