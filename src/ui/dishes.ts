// Dishes: tags, reactions, titles, categories, duplicates and fancy names.
import type { Category, DishFields } from '../../shared/api.ts';
import { h } from './dom.ts';

/** What the dish helpers read: a dish of this meal, or one from the history. */
export type DishLike = Pick<DishFields, 'member_id' | 'category_id' | 'real_name' | 'fancy' | 'tags' | 'url'> &
  Partial<Pick<DishFields, 'id' | 'created_by' | 'updated_by'>>;
import { THEMES } from './themes.ts';
import { fancyNames, type FancyWords } from '../../shared/fancy.ts';
import { cur, M } from './state.ts';
import { lang, listOf, t, type UiKey } from './i18n.ts';

// The tag keys are stored with the dishes: they stay French (the labels come from the catalogs).
const TAG_ICONS: [string, string][] = [
  ['vege', '🌱'],
  ['sans-gluten', '🌾'],
  ['sans-noix', '🥜'],
  ['sans-lactose', '🥛'],
  ['epice', '🌶️'],
  ['alcool', '🍸'],
];
export const TAGS: Record<string, [string, string]> = Object.fromEntries(TAG_ICONS.map(([k, e]) => [k, [e, t(`dish.tags.${k}` as UiKey)]]));
export const REACTS: [string, string][] = ['❤️', '🤤', '😍', '🤔', '🙅'].map(e => [e, t(`dish.reactions.${e}` as UiKey)]);
export const cookName = (d: DishLike): string => M(d.member_id)?.name || t('dish.someone');
export const catOf = (id: string | null | undefined): Category | undefined => cur().categories.find(c => c.id === id);
export const catLabel = (c: Pick<Category, 'name' | 'emoji'> | null | undefined): string =>
  c ? `${c.emoji ? c.emoji + ' ' : ''}${c.name}` : t('dish.noCategory');
export const dishTitle = (d: DishLike): string => d.fancy || d.real_name || t('dish.mystery');
// For past dishes: first what it was, then its fancy name in small print.
export const plainTitle = (d: DishLike): string => d.real_name || d.fancy || t('dish.mystery');
export const fancyLine = (d: DishLike): string =>
  d.real_name && d.fancy && d.fancy.trim().toLowerCase() !== d.real_name.trim().toLowerCase()
    ? `<div class="small muted italic">${h(t('dish.quoted', { text: d.fancy }))}</div>`
    : '';
export const isMine = (d: DishLike): boolean => d.member_id === cur().me.id;
// Link to the original recipe: opens in a new tab.
export const recipeLink = (d: DishLike, label = t('dish.recipe')): string =>
  d.url && /^https?:\/\//.test(d.url)
    ? `<a class="recipe" href="${h(d.url)}" target="_blank" rel="noopener noreferrer" title="${h(d.url)}">${label}</a>`
    : '';
export function groupByCat<D extends DishLike>(dishes: D[]): { c: Category | null; list: D[] }[] {
  const groups: { c: Category | null; list: D[] }[] = cur().categories.map(c => ({ c, list: dishes.filter(d => d.category_id === c.id) }));
  const orphans = dishes.filter(d => !catOf(d.category_id));
  if (orphans.length) groups.push({ c: null, list: orphans });
  return groups;
}
export const tagIcons = (d: DishLike): string =>
  (d.tags || '')
    .split(',')
    .filter(t => TAGS[t])
    .map(t => `<span title="${h(TAGS[t][1])}">${TAGS[t][0]}</span>`)
    .join('');
// "added by Julie": when someone other than the cook (or their parents, or their partner) touched their dish.
// Shown only in "My dishes" (to the cook and those who act for them), never on the menu.
export function byOther(d: DishLike): string {
  const other = (x: string | null | undefined) =>
    x && x !== d.member_id && !(M(d.member_id)?.parents || []).includes(x) && M(d.member_id)?.partner !== x && M(x);
  if (other(d.created_by)) return t('dish.addedBy', { name: M(d.created_by)!.name.split(' ')[0] });
  if (other(d.updated_by)) return t('dish.changedBy', { name: M(d.updated_by)!.name.split(' ')[0] });
  return '';
}
// ---------- duplicates ----------
// French and English filler words: a group may write its dishes in either language.
export const STOP = new Set(
  [
    'a au aux avec ce ces dans de des du en et la le les leur leurs l d un une sa son ses sur pour par ou ma mon mes pas petit petite petits petites mini gros grosse grande grand super bon bonne tres fait maison format style facon version',
    'the and with for from our your his her their homemade home made big small little',
  ]
    .join(' ')
    .split(' '),
);
export const GENERIC = new Set('bouchee canape verrine salade plat trempette sauce assortiment bite dish dip salad platter'.split(' '));
export function words(s: string | null | undefined): string[] {
  return [
    ...new Set(
      String(s || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter(w => w.length > 2 && !STOP.has(w))
        .map(w => w.replace(/(es|s|x)$/, '').replace(/e$/, '')),
    ),
  ].filter(w => w.length > 2);
}
export function similarity(a: string | null | undefined, b: string | null | undefined): number {
  const A = words(a),
    B = new Set(words(b));
  if (!A.length || !B.size) return 0;
  const shared = A.filter(w => B.has(w));
  if (shared.length >= 2) return 2;
  if (shared.length === 1 && !GENERIC.has(shared[0]) && Math.min(A.length, B.size) <= 2) return 1;
  return 0;
}
export function findDupes(real: string | null | undefined, fancy: string | null | undefined, exceptId?: string | null) {
  const text = `${real || ''} ${fancy || ''}`.trim();
  if (text.length < 3) return [];
  return cur().dishes.filter(
    d =>
      d.id !== exceptId &&
      (similarity(real, d.real_name) ||
        similarity(real, d.fancy) ||
        similarity(fancy, d.real_name) ||
        similarity(fancy, d.fancy) ||
        similarity(text, `${d.real_name || ''} ${d.fancy || ''}`) >= 2),
  );
}

// ---------- fancy names ----------
// Three new suggestions per click, never one already shown (shared/fancy.ts).
const shownFancy = new Set<string>();
// The words of the page's language are a chunk of their own, loaded at the first click.
let fancyWords: Promise<FancyWords> | null = null;
export async function inspire(real: string | null | undefined, catId: string | null | undefined): Promise<string[]> {
  fancyWords ||= import(`../../locales/fancy/${lang}.json`).then(m => JSON.parse(m.default) as FancyWords);
  // The theme actually shown (menu-noel forces Christmas whatever the meal's theme).
  const key = document.body.dataset.theme && THEMES[document.body.dataset.theme] ? document.body.dataset.theme : 'neutre',
    theme = THEMES[key];
  return fancyNames(real || '', 3, shownFancy, {
    words: await fancyWords,
    say: (shape, parts) => t(`fancy.${shape}`, parts),
    list: listOf,
    category: catOf(catId),
    theme: key,
    sparkle: theme.sparkle,
    themeTemplates: theme.fancy,
  });
}
