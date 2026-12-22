// Unit tests for the fancy-name generator (shared/fancy.ts) with the words (locales/fancy/) and shapes (fancy.* of
// locales/ui/) of each language. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LANGS, createI18n, formatList, type Lang } from 'descaps-common/i18n';
import { fancyName, fancyNames, type FancyOptions, type FancyWords } from '../shared/fancy.ts';

const json = (path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../locales/${path}`, import.meta.url).href), 'utf8'));
const ui = createI18n<string>(Object.fromEntries(LANGS.map(l => [l, json(`ui/${l}.json`)])) as never);
/** The options of a language, as the page gives them (src/ui/dishes.ts). */
const opts = (lang: Lang, o: Partial<FancyOptions> = {}): FancyOptions => ({
  words: json(`fancy/${lang}.json`) as FancyWords,
  say: (shape, parts) => ui.t(lang, `fancy.${shape}`, parts),
  list: items => formatList(lang, items),
  ...o,
});
const template = (lang: Lang) => (x: string) => ui.t(lang, 'fancy.theme.noel.5', { x });

// A seeded random generator, so failures can be replayed.
const seeded = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
// Words the images may share with a dish name ("cabane à sucre").
const ALLOWED = new Set(['sucre']);
const DISHES: [string, string][] = [
  ['Sucre à la crème', 'Desserts'],
  ['Punch aux fruits sans alcool', 'Boissons'],
  ['Flan de carottes au cumin', 'Entrées'],
  ["Ceviche aux crevettes, aux tomates et à l'avocat servie en verrine", 'Entrées'],
  ['Baozi aux crevettes et shiitake', 'Plats'],
  ['Tourtière', 'Plats'],
  ['Salade de quinoa', 'Accompagnements'],
  ['Quelque chose de nouveau', 'Divers'],
  ['', 'Desserts'],
];

test('fancyName: hints at the dish without naming it, with emojis and no leftovers', () => {
  const rng = seeded(1);
  for (const [dish, cat] of DISHES)
    for (let i = 0; i < 150; i++) {
      const s = fancyName(
        dish,
        opts('fr', { category: { name: cat, emoji: '🍽️' }, theme: 'noel', sparkle: ['🎄', '⭐'], themeTemplates: [template('fr')], rng }),
      );
      for (const w of dish
        .toLowerCase()
        .split(/[^a-zà-ÿ]+/)
        .filter(w => w.length > 4 && !ALLOWED.has(w)))
        assert.ok(!s.toLowerCase().includes(w), `"${w}" repeated in: ${s}`);
      assert.ok(s.startsWith('🍽️ ') && (s.endsWith(' 🎄') || s.endsWith(' ⭐')), s);
      assert.doesNotMatch(s, /undefined|null|\{|\s{2}| ,|\bde de |\bde le /, s);
    }
});

test('fancyName: a drink "sans alcool" never promises ivresse', () => {
  const rng = seeded(5);
  for (let i = 0; i < 300; i++) assert.doesNotMatch(fancyName('Punch sans alcool', opts('fr', { rng })), /ivresse|modération/);
});

test('fancyName: what the dish is shapes the words', () => {
  const rng = seeded(7),
    many = (d: string) => Array.from({ length: 200 }, () => fancyName(d, opts('fr', { rng }))).join(' ');
  assert.match(many('Sucre à la crème'), /caramel|cabane|ambre/);
  assert.match(many('Crevettes grillées'), /large|embruns|marée|pêche/);
  assert.match(many('Punch aux fruits'), /Élixir|Nectar|Potion|Breuvage|Philtre/);
});

test('fancyNames: many different ideas, none shown twice', () => {
  const seen = new Set<string>(),
    all: string[] = [];
  for (let i = 0; i < 10; i++) {
    const three = fancyNames('Sucre à la crème', 3, seen, opts('fr', { theme: 'noel', sparkle: ['🎄', '⭐', '❄️'] }));
    assert.equal(three.length, 3);
    all.push(...three);
  }
  assert.equal(new Set(all).size, 30, '30 clicks worth of distinct ideas');
});

test('fancyName in English: English words, still hinting at the dish without naming it', () => {
  const rng = seeded(11);
  const EN: [string, string][] = [
    ['Butterscotch fudge', 'Desserts'],
    ['Alcohol-free fruit punch', 'Drinks'],
    ['Shrimp ceviche', 'Starters'],
    ['Tourtière', 'Mains'],
    ['Something new', 'Other'],
  ];
  for (const [dish, cat] of EN)
    for (let i = 0; i < 150; i++) {
      const s = fancyName(dish, opts('en', { category: { name: cat, emoji: '🍽️' }, theme: 'noel', sparkle: ['🎄'], rng }));
      for (const w of dish
        .toLowerCase()
        .split(/[^a-zà-ÿ]+/)
        .filter(w => w.length > 4))
        assert.ok(!s.toLowerCase().includes(w), `"${w}" repeated in: ${s}`);
      assert.doesNotMatch(s, /undefined|null|\s{2}| ,| :|\bde |\bdu |\bQuand\b|tipsiness|moderation/i, s);
    }
  const many = (d: string) => Array.from({ length: 200 }, () => fancyName(d, opts('en', { rng }))).join(' ');
  assert.match(many('Grilled shrimp'), /open sea|sea spray|tide|moonlight/);
  assert.match(many('Sucre à la crème'), /caramel|sugar shack|amber/, 'a French dish name still gets English words');
  assert.match(many('Fruit punch'), /Elixir|Nectar|Potion|Brew|Philter/);
});

test('fancyName in every language: complete names, never tipsy without alcohol', () => {
  for (const lang of LANGS) {
    const rng = seeded(13),
      words = json(`fancy/${lang}.json`) as FancyWords,
      tipsy = new RegExp(words.tipsy, 'i');
    for (const theme of Object.keys(words.scenes))
      for (const [dish, cat] of DISHES)
        for (let i = 0; i < 20; i++) {
          const s = fancyName(dish, opts(lang, { category: { name: cat }, theme, themeTemplates: [template(lang)], rng }));
          assert.doesNotMatch(s, /undefined|null|\{|\}|\s{2}/, `${lang}: ${s}`);
        }
    for (let i = 0; i < 200; i++) assert.doesNotMatch(fancyName('Punch sans alcool', opts(lang, { rng })), tipsy, lang);
  }
});
