// Unit tests for the fancy-name generator (shared/fancy.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shorten, fancyName, fancyNames } from '../shared/fancy.ts';

// A seeded random generator, so failures can be replayed.
const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('shorten: keeps what the dish is, drops who it is for and the side notes', () => {
  assert.equal(shorten('Sylvie: sucre à la crème, bouchées chocolat coconut'), 'sucre à la crème');
  assert.equal(shorten("Ceviche aux crevettes, aux tomates et à l'avocat servie en verrine"), 'ceviche aux crevettes');
  assert.equal(shorten("Baozi aux crevettes et shiitake, accompagnés d'huile de chili (optionelle)"), 'baozi aux crevettes et shiitake');
  assert.equal(shorten('  Punch   aux fruits  '), 'punch aux fruits');
});

test('fancyName: mentions the dish, starts and ends with an emoji, no leftovers', () => {
  const rng = seeded(1);
  for (let i = 0; i < 300; i++) {
    const s = fancyName('Sucre à la crème', { category: { name: 'Desserts', emoji: '🍰' }, theme: 'noel', sparkle: ['🎄', '⭐'], rng });
    assert.match(s, /sucre à la crème/i);
    assert.ok(s.startsWith('🍰 ') && (s.endsWith(' 🎄') || s.endsWith(' ⭐')), s);
    assert.doesNotMatch(s, /undefined|null|\s{2}| ,|\bde de |\bde le /, s);
  }
});

test('fancyName: without a dish name, falls back on the category', () => {
  assert.match(fancyName('', { category: { name: 'Entrées' }, rng: seeded(2) }), /délice du rayon entrées/);
  assert.match(fancyName('', { rng: seeded(3) }), /délice mystère/);
});

test('fancyName: elides "de" before a vowel', () => {
  const rng = seeded(4);
  for (let i = 0; i < 200; i++) assert.doesNotMatch(fancyName('Ananas grillé', { rng }), /\bde ananas/);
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
