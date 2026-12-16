// Unit tests for the guest-list rules (shared/audience.ts). No server needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAud, normalizeAudience, fixedList, isPast, isInvited, isGuest, inPastList, dependsOnFamilies, audienceText, type FamilyMap } from '../shared/audience.ts';

const fam: FamilyMap = { alice: ['famA'], bob: ['famA'], carl: ['famC'] };
const ev = (audience: object | null, date: string | null = '2099-12-24') => ({ audience: audience && JSON.stringify(audience), date });
const member = (id: string, active = 1, in_memory = 0) => ({ id, active, in_memory });
const famA = { all: false, families: ['famA'], add: [], remove: [] };

test('parseAud: null, empty or broken JSON means the whole group', () => {
  assert.equal(parseAud(null), null);
  assert.equal(parseAud(''), null);
  assert.equal(parseAud('{oops'), null);
  assert.deepEqual(parseAud(JSON.stringify(famA)), famA);
});

test('normalizeAudience: cleans ids, whole group is null, nothing chosen is "empty"', () => {
  assert.equal(normalizeAudience(null), null);
  assert.equal(normalizeAudience({ all: true }), null);
  assert.equal(normalizeAudience({ all: false, families: [], add: [] }), 'empty');
  assert.deepEqual(normalizeAudience({ all: false, families: ['f', 'f'], add: [7] }), { all: false, families: ['f'], add: ['7'], remove: [] });
  assert.deepEqual(normalizeAudience({ all: true, remove: ['bob'] }), { all: true, families: [], add: [], remove: ['bob'] });
});

test('isPast: from the day after the date; no date is never past', () => {
  assert.equal(isPast({ audience: null, date: '2026-12-24' }, '2026-12-24'), false);
  assert.equal(isPast({ audience: null, date: '2026-12-24' }, '2026-12-25'), true);
  assert.equal(isPast({ audience: null, date: null }, '2026-12-25'), false);
});

test('isInvited: whole group, by family, by name, minus removed', () => {
  assert.equal(isInvited(ev(null), 'anyone', fam), true);
  assert.equal(isInvited(ev(famA), 'bob', fam), true);
  assert.equal(isInvited(ev(famA), 'carl', fam), false);
  assert.equal(isInvited(ev({ ...famA, add: ['carl'] }), 'carl', fam), true);
  assert.equal(isInvited(ev({ ...famA, remove: ['bob'] }), 'bob', fam), false);
  assert.equal(isInvited(ev({ all: true, families: [], add: [], remove: ['bob'] }), 'bob', fam), false);
});

test('isGuest: a former member only by name, an in-memory member never', () => {
  assert.equal(isGuest(ev(famA), member('bob'), fam), true);
  assert.equal(isGuest(ev(null), member('former', 0), fam), false);
  assert.equal(isGuest(ev(fixedList(['former'])), member('former', 0), fam), true);
  assert.equal(isGuest(ev(fixedList(['memory'])), member('memory', 0, 1), fam), false);
});

test('inPastList: by name even in memory; by family only for active members', () => {
  assert.equal(inPastList(ev(fixedList(['memory'])), member('memory', 0, 1), fam), true);
  assert.equal(inPastList(ev(famA), member('bob'), fam), true);
  assert.equal(inPastList(ev(famA), member('bob', 0), fam), false, 'a former member is not listed through a family');
  assert.equal(inPastList(ev(null), member('memory', 0, 1), fam), false);
});

test('dependsOnFamilies: only fixed lists are safe from family changes', () => {
  assert.equal(dependsOnFamilies(ev(null)), true);
  assert.equal(dependsOnFamilies(ev(famA)), true);
  assert.equal(dependsOnFamilies(ev({ all: true, families: [], add: [], remove: ['x'] })), true);
  assert.equal(dependsOnFamilies(ev(fixedList(['a', 'b']))), false);
});

test('audienceText: short French label for the guest list', () => {
  const families = [{ id: 'famA', name: 'Famille A' }, { id: 'famC', name: 'Famille C' }];
  assert.equal(audienceText(null, families), null);
  assert.equal(audienceText(fixedList(['a']), families), '1 personne');
  assert.equal(audienceText(fixedList(['a', 'b', 'c']), families), '3 personnes');
  assert.equal(audienceText({ all: false, families: ['famA', 'famC'], add: ['x', 'y'], remove: [] }, families), 'Famille A et Famille C + 2 personnes');
  assert.equal(audienceText({ all: true, families: [], add: [], remove: ['bob'] }, families), 'Tout le groupe (sauf 1)');
});
