// Unit tests for the fancy-name generator (shared/fancy.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fancyName, fancyNames } from '../shared/fancy.ts';

// A seeded random generator, so failures can be replayed.
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
// Words the images may share with a dish name ("cabane à sucre").
const ALLOWED = new Set(['sucre']);
const DISHES: [string, string][] = [
  ['Sucre à la crème', 'Desserts'], ['Punch aux fruits sans alcool', 'Boissons'], ['Flan de carottes au cumin', 'Entrées'],
  ["Ceviche aux crevettes, aux tomates et à l'avocat servie en verrine", 'Entrées'], ['Baozi aux crevettes et shiitake', 'Plats'],
  ['Tourtière', 'Plats'], ['Salade de quinoa', 'Accompagnements'], ['Quelque chose de nouveau', 'Divers'], ['', 'Desserts']
];

test('fancyName: hints at the dish without naming it, with emojis and no leftovers', () => {
  const rng = seeded(1);
  for (const [dish, cat] of DISHES) for (let i = 0; i < 150; i++) {
    const s = fancyName(dish, { category: { name: cat, emoji: '🍽️' }, theme: 'noel', sparkle: ['🎄', '⭐'], themeTemplates: [x => `Valse de ${x} sous les aurores`], rng });
    for (const w of dish.toLowerCase().split(/[^a-zà-ÿ]+/).filter(w => w.length > 4 && !ALLOWED.has(w))) assert.ok(!s.toLowerCase().includes(w), `"${w}" repeated in: ${s}`);
    assert.ok(s.startsWith('🍽️ ') && (s.endsWith(' 🎄') || s.endsWith(' ⭐')), s);
    assert.doesNotMatch(s, /undefined|null|\s{2}| ,|\bde de |\bde le /, s);
  }
});

test('fancyName: a drink "sans alcool" never promises ivresse', () => {
  const rng = seeded(5);
  for (let i = 0; i < 300; i++) assert.doesNotMatch(fancyName('Punch sans alcool', { rng }), /ivresse|modération/);
});

test('fancyName: what the dish is shapes the words', () => {
  const rng = seeded(7), many = (d: string) => Array.from({ length: 200 }, () => fancyName(d, { rng })).join(' ');
  assert.match(many('Sucre à la crème'), /caramel|cabane|ambre/);
  assert.match(many('Crevettes grillées'), /large|embruns|marée|pêche/);
  assert.match(many('Punch aux fruits'), /Élixir|Nectar|Potion|Breuvage|Philtre/);
});

test('fancyNames: many different ideas, none shown twice', () => {
  const seen = new Set<string>(), all: string[] = [];
  for (let i = 0; i < 10; i++) {
    const three = fancyNames('Sucre à la crème', 3, seen, { theme: 'noel', sparkle: ['🎄', '⭐', '❄️'] });
    assert.equal(three.length, 3);
    all.push(...three);
  }
  assert.equal(new Set(all).size, 30, '30 clicks worth of distinct ideas');
});
