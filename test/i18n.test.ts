// Unit tests for the language choice (shared/i18n.ts) and the server's catalogs (server/messages.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLang, fromAccept } from '../shared/i18n.ts';
import { ERRORS, errorText } from '../server/messages.ts';
import { Refusal, audienceText, pickLang as sharedPickLang } from '../common/groups/index.ts';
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

test('refusals of the shared group code carry a key and speak both languages', () => {
  const r = new Refusal(409, 'member.emailTaken', { name: 'Maude Gagnon' });
  assert.equal(r.key, 'member.emailTaken');
  assert.equal(r.text('fr'), 'Ce courriel est déjà utilisé par Maude Gagnon');
  assert.equal(r.text('en'), 'This email is already used by Maude Gagnon');
});

test('this app and the shared code pick the same language', () => {
  const cases: [string | null, string][] = [['en', 'fr-CA'], ['de', 'en-US,en;q=0.9'], [null, 'de-DE, en;q=0.5, fr;q=0.8'], [null, 'de-DE'], [null, '']];
  for (const [cookie, accept] of cases) {
    const req = new Request('https://potluck.test/', { headers: { ...(cookie ? { cookie: `lang=${cookie}` } : {}), 'accept-language': accept } });
    assert.equal(pickLang(cookie, accept), sharedPickLang(req), `${cookie} / ${accept}`);
  }
});

test('the "for whom" line of a meal, in both languages (shared code)', () => {
  const fams = [{ id: 'f1', name: 'Famille Tremblay' }, { id: 'f2', name: 'Famille Gagnon' }];
  assert.equal(audienceText(null, fams, 'fr'), null);
  assert.equal(audienceText({ all: false, families: ['f1', 'f2'], add: ['x', 'y'], remove: [] }, fams, 'fr'), 'Famille Tremblay et Famille Gagnon + 2 personnes');
  assert.equal(audienceText({ all: true, families: [], add: [], remove: ['z'] }, fams, 'en'), 'The whole group (except 1)');
  assert.equal(audienceText({ all: false, families: [], add: ['x'], remove: [] }, fams, 'en'), '1 person');
});
