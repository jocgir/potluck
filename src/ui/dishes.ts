// Dishes: tags, reactions, titles, categories, duplicates and fancy names.
import type { Category, DishFields } from '../../shared/api.ts';
import { cap, h, pick } from './dom.ts';

/** What the dish helpers read: a dish of this meal, or one from the history. */
export type DishLike = Pick<DishFields, 'member_id' | 'category_id' | 'real_name' | 'fancy' | 'tags' | 'url'> & Partial<Pick<DishFields, 'id' | 'created_by' | 'updated_by'>>;
import { de } from './themes.ts';
import { cur, M, S, T } from './state.ts';

export const TAGS: Record<string, [string, string]> = { vege: ['🌱', 'Végé'], 'sans-gluten': ['🌾', 'Sans gluten'], 'sans-noix': ['🥜', 'Sans noix'], 'sans-lactose': ['🥛', 'Sans lactose'], epice: ['🌶️', 'Épicé'], alcool: ['🍸', 'Contient de l\'alcool'] };
export const REACTS: [string, string][] = [['❤️', 'J\'adore'], ['🤤', 'J\'ai hâte'], ['😍', 'Coup de cœur'], ['🤔', 'Pas certain'], ['🙅', 'Pas pour moi']];
export const cookName = (d: DishLike): string => M(d.member_id)?.name || 'Quelqu\'un';
export const catOf = (id: string | null | undefined): Category | undefined => cur().categories.find(c => c.id === id);
export const catLabel = (c: Pick<Category, 'name' | 'emoji'> | null | undefined): string => c ? `${c.emoji ? c.emoji + ' ' : ''}${c.name}` : 'Sans catégorie';
export const dishTitle = (d: DishLike): string => d.fancy || d.real_name || 'Plat mystère';
// Pour les plats d'avant : d'abord ce que c'était, puis son nom pompeux en petit.
export const plainTitle = (d: DishLike): string => d.real_name || d.fancy || 'Plat mystère';
export const fancyLine = (d: DishLike): string => d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase() ? `<div class="small muted" style="font-style:italic">« ${h(d.fancy)} »</div>` : '';
export const isMine = (d: DishLike): boolean => d.member_id === cur().me.id;
// Lien vers la recette originale : s'ouvre dans un nouvel onglet.
export const recipeLink = (d: DishLike, label = '📖 Recette'): string => d.url && /^https?:\/\//.test(d.url) ? `<a class="recipe" href="${h(d.url)}" target="_blank" rel="noopener noreferrer" title="${h(d.url)}">${label}</a>` : '';
export function groupByCat<D extends DishLike>(dishes: D[]): { c: Category | null; list: D[] }[] {
  const groups: { c: Category | null; list: D[] }[] = cur().categories.map(c => ({ c, list: dishes.filter(d => d.category_id === c.id) }));
  const orphans = dishes.filter(d => !catOf(d.category_id));
  if (orphans.length) groups.push({ c: null, list: orphans });
  return groups;
}
export const tagIcons = (d: DishLike): string => (d.tags || '').split(',').filter(t => TAGS[t]).map(t => `<span title="${h(TAGS[t][1])}">${TAGS[t][0]}</span>`).join('');
// « ajouté par Sophie » : quand quelqu'un d'autre que la personne (ou ses parents, ou son conjoint) a touché à son plat.
// Shown only in « Mes plats » (to the cook and those who act for them), never on the menu.
export function byOther(d: DishLike): string {
  const other = (x: string | null | undefined) => x && x !== d.member_id && !(M(d.member_id)?.parents || []).includes(x) && M(d.member_id)?.partner !== x && M(x);
  if (other(d.created_by)) return `ajouté par ${M(d.created_by)!.name.split(' ')[0]}`;
  if (other(d.updated_by)) return `modifié par ${M(d.updated_by)!.name.split(' ')[0]}`;
  return '';
}
// ---------- doublons ----------
export const STOP = new Set('a au aux avec ce ces dans de des du en et la le les leur leurs l d un une sa son ses sur pour par ou ma mon mes pas petit petite petits petites mini gros grosse grande grand super bon bonne tres fait maison format style facon version'.split(' '));
export const GENERIC = new Set('bouchee canape verrine salade plat trempette sauce assortiment'.split(' '));
export function words(s: string | null | undefined): string[] {
  return [...new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter(w => w.length > 2 && !STOP.has(w))
    .map(w => w.replace(/(es|s|x)$/, '').replace(/e$/, '')))]
    .filter(w => w.length > 2);
}
export function similarity(a: string | null | undefined, b: string | null | undefined): number {
  const A = words(a), B = new Set(words(b));
  if (!A.length || !B.size) return 0;
  const shared = A.filter(w => B.has(w));
  if (shared.length >= 2) return 2;
  if (shared.length === 1 && !GENERIC.has(shared[0]) && Math.min(A.length, B.size) <= 2) return 1;
  return 0;
}
export function findDupes(real: string | null | undefined, fancy: string | null | undefined, exceptId?: string | null) {
  const text = `${real || ''} ${fancy || ''}`.trim();
  if (text.length < 3) return [];
  return cur().dishes.filter(d => d.id !== exceptId && (
    similarity(real, d.real_name) || similarity(real, d.fancy) || similarity(fancy, d.real_name) || similarity(fancy, d.fancy) || similarity(text, `${d.real_name || ''} ${d.fancy || ''}`) >= 2));
}

// ---------- nom pompeux ----------
export const FANCY: ((x: string) => string)[] = [
  x => `${cap(x)} qui se prenait pour des tapas`,
  x => `Écrin ${de(x)} pour épicuriens raffinés`,
  x => `Symphonie ${de(x)} en trois mouvements`,
  x => `${cap(x)} façon grand-maman, version gala`,
  x => `Petites folies ${de(x)} à partager sans modération`,
  x => `${cap(x)}, édition limitée (sauf si vous en redemandez)`,
  x => `${cap(x)} en habit de fête et nœud papillon`,
  x => `Le grand retour tant attendu ${de(x)}`,
  x => `${cap(x)} à la mode du chef (qui a regardé une vidéo)`,
  x => `Ode gourmande : ${x} en majesté`,
  x => `${cap(x)}, recette secrète jalousement gardée`,
];
export function inspire(real: string | null | undefined, catId: string | null | undefined): string {
  const c = catOf(catId), t = T();
  const x = (real || '').trim().replace(/\s+/g, ' ').toLowerCase() || (c ? `délice du rayon ${c.name.toLowerCase()}` : 'délice mystère');
  const tpl = Math.random() < 0.4 && t.fancy.length ? pick(t.fancy) : pick(FANCY);
  return `${c?.emoji || pick(t.sparkle)} ${tpl(x)} ${pick(t.sparkle)}`;
}
