// Unit tests for the language choice (shared/i18n.ts) and the server's catalogs (server/messages.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLang, fromAccept } from '../shared/i18n.ts';
import { ERRORS, errorText, commonRefusal, forWhoText } from '../server/messages.ts';
import { langOf, langCookie } from '../server/util.ts';

test('pickLang: the cookie, else Accept-Language by preference, else French', () => {
  assert.equal(pickLang('en', 'fr-CA'), 'en');
  assert.equal(pickLang('de', 'en-US,en;q=0.9'), 'en');
  assert.equal(pickLang(null, 'de-DE, en;q=0.5, fr;q=0.8'), 'fr');
  assert.equal(pickLang(null, 'de-DE'), 'fr');
  assert.equal(pickLang(undefined, undefined), 'fr');
  assert.equal(fromAccept(['es', 'en-GB']), 'en');
});

test('langOf reads the request; the cookie holds for the whole domain when there is one', () => {
  assert.equal(langOf(new Request('https://x/', { headers: { cookie: 'a=1; lang=en', 'accept-language': 'fr' } })), 'en');
  assert.equal(langOf(new Request('https://x/', { headers: { 'accept-language': 'en-CA' } })), 'en');
  assert.match(langCookie('en', 'descaps.ca'), /^lang=en; Path=\/; .*Domain=descaps\.ca$/);
  assert.ok(!langCookie('fr', null).includes('Domain'));
});

test('every error has a French and an English message', () => {
  assert.deepEqual(Object.keys(ERRORS.en).sort(), Object.keys(ERRORS.fr).sort());
  for (const lang of ['fr', 'en'] as const) for (const key of Object.keys(ERRORS[lang]) as (keyof typeof ERRORS.fr)[])
    assert.doesNotMatch(errorText(lang, key, { name: 'Julie', n: '3', detail: 'x' }), /undefined/, key);
  assert.equal(errorText('en', 'notInvited', { name: 'Guy' }), 'Guy is not invited to this meal');
});

test('refusals of the shared group code get a key and an English message', () => {
  assert.deepEqual(commonRefusal('Ce courriel est déjà utilisé par Maude Gagnon'), { key: 'emailTaken', params: { name: 'Maude Gagnon' } });
  assert.equal(commonRefusal('Réservé aux organisateurs du groupe')?.key, 'groupOrganizersOnly');
  assert.equal(commonRefusal('Quelque chose de nouveau'), null);
});

test('the "for whom" line of a meal, in both languages', () => {
  const fams = [{ id: 'f1', name: 'Famille Tremblay' }, { id: 'f2', name: 'Famille Gagnon' }];
  assert.equal(forWhoText('fr', null, fams), null);
  assert.equal(forWhoText('fr', { all: false, families: ['f1', 'f2'], add: ['x', 'y'], remove: [] }, fams), 'Famille Tremblay et Famille Gagnon + 2 personnes');
  assert.equal(forWhoText('en', { all: true, families: [], add: [], remove: ['z'] }, fams), 'The whole group (except 1)');
  assert.equal(forWhoText('en', { all: false, families: [], add: ['x'], remove: [] }, fams), '1 person');
});
