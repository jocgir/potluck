// Unit tests for the languages: the catalogs (locales/), the server's messages (server/messages.ts) and the shared
// runtime of descaps-common as this app uses it. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkCatalogs } from 'descaps-common/i18n/check';
import { LANGS, createI18n, langCookie, pickLang } from 'descaps-common/i18n';
import { Refusal, audienceText } from 'descaps-common';
import { SERVER_CATALOGS, errorText, mails, t } from '../server/messages.ts';
import { htmlMessage } from '../shared/html.ts';

const json = (path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../locales/${path}`, import.meta.url).href), 'utf8'));
const UI = Object.fromEntries(LANGS.map(l => [l, json(`ui/${l}.json`)]));

test('the server and UI catalogs are complete and consistent in every language', () => {
  assert.deepEqual(checkCatalogs(SERVER_CATALOGS), []);
  assert.deepEqual(checkCatalogs(UI), []);
});

test('no catalog holds markup: the code puts it around the values', () => {
  for (const [name, cats] of [
    ['server', SERVER_CATALOGS],
    ['ui', UI],
  ] as const)
    for (const [lang, cat] of Object.entries(cats))
      for (const [key, text] of Object.entries(cat as Record<string, string>)) assert.doesNotMatch(text, /</, `${name}/${lang}: ${key}`);
});

test('the language of a request: the cookie, then the account, else Accept-Language by preference, else English', () => {
  const req = (cookie: string | null, accept: string) =>
    new Request('https://potluck.test/', { headers: { ...(cookie ? { cookie: `lang=${cookie}` } : {}), 'accept-language': accept } });
  assert.equal(pickLang(req('en', 'fr-CA')), 'en');
  assert.equal(pickLang(req('xx', 'de-DE, en;q=0.5')), 'de');
  assert.equal(pickLang(req(null, 'ko-KR, ja;q=0.5, fr;q=0.8')), 'ko');
  assert.equal(pickLang(req(null, 'sv-SE, ja;q=0.5, fr;q=0.8')), 'fr');
  assert.equal(pickLang(req(null, 'pt-BR')), 'pt');
  assert.equal(pickLang(req(null, '')), 'en');
  assert.equal(pickLang(req(null, 'de'), 'ht'), 'ht', 'the account wins over the browser');
  assert.equal(pickLang(req('ru', 'de'), 'ht'), 'ru', 'the cookie wins over the account');
  assert.equal(pickLang(req(null, 'de'), 'xx'), 'de', 'an unknown account language is ignored');
  assert.match(langCookie('es', 'descaps.ca'), /^lang=es; Path=\/; .*Domain=descaps\.ca$/);
  assert.ok(!langCookie('fr').includes('Domain'));
});

test('errors in every language, with their params and plurals', () => {
  for (const lang of LANGS)
    for (const key of Object.keys(SERVER_CATALOGS.fr).filter(k => k.startsWith('error.')))
      assert.doesNotMatch(
        errorText(lang, key.slice(6) as never, { name: 'Julie', detail: 'x', example: 'Potluck <a@b.c>' }),
        /undefined|\{/,
        `${lang}: ${key}`,
      );
  assert.equal(errorText('en', 'notInvited', { name: 'Guy' }), 'Guy is not invited to this meal');
  assert.equal(errorText('fr', 'notInvited', { name: 'Guy' }), "Guy n'est pas invité à ce repas");
  assert.equal(t('fr', 'mail.validFor', { minutes: 1 }), 'Il est valide 1 minute.');
  assert.equal(t('en', 'mail.validFor', { minutes: 10 }), 'It is valid for 10 minutes.');
});

test('emails: escaped values, dates by Intl, in the language asked', () => {
  const fr = mails('fr').announce({
    first: 'Jules',
    inviter: 'Kim',
    title: 'Réveillon <2026>',
    when: mails('fr').when({ date: '2026-12-24', place: 'chez Luc' }),
    note: null,
    dishes: 2,
    url: 'https://x/',
    email: 'j@x.ca',
    canReply: true,
  });
  assert.match(fr.html, /Kim t&#39;invite à <b>Réveillon &lt;2026&gt;<\/b> : jeudi 24 décembre, chez Luc\./);
  assert.match(fr.subject, /^Réveillon <2026> · jeudi 24 décembre, chez Luc$/);
  const de = mails('de').reminder({
    first: 'Maude',
    title: 'Fondue',
    when: '',
    dishes: 1,
    answered: false,
    mine: 0,
    url: 'https://x/',
    email: 'm@x.ca',
    canReply: false,
  });
  assert.doesNotMatch(de.html + de.text, /undefined|\{/);
  assert.match(mails('ja').createCode({ code: '123 456', group: 'G', memberName: 'M', minutes: 10 }).subject, /123 456/);
});

test('htmlMessage escapes the text and keeps the HTML values', () => {
  const { t: say } = createI18n({ fr: { k: 'À {who} & {n, plural, one {# ami} other {# amis}}' } });
  assert.equal(
    htmlMessage(p => say('fr', 'k', p), { who: '<b>Julie</b>' }, { n: 2 }),
    'À <b>Julie</b> &amp; 2 amis',
  );
});

test('refusals of the shared group code carry a key and speak every language', () => {
  const r = new Refusal(409, 'member.emailTaken', { name: 'Maude Gagnon' });
  assert.equal(r.key, 'member.emailTaken');
  assert.equal(r.text('fr'), 'Ce courriel est déjà utilisé par Maude Gagnon');
  assert.equal(r.text('en'), 'This email is already used by Maude Gagnon');
  for (const lang of LANGS) assert.match(r.text(lang), /Maude Gagnon/);
});

test('the "for whom" line of a meal (shared code)', () => {
  const fams = [
    { id: 'f1', name: 'Famille Tremblay' },
    { id: 'f2', name: 'Famille Gagnon' },
  ];
  assert.equal(audienceText({ kind: 'group', add: [], remove: [] }, fams, 'fr'), null);
  assert.equal(
    audienceText({ kind: 'families', families: ['f1', 'f2'], add: ['x', 'y'], remove: [] }, fams, 'fr'),
    'Famille Tremblay et Famille Gagnon + 2 personnes',
  );
  assert.equal(audienceText({ kind: 'group', add: [], remove: ['z'] }, fams, 'en'), 'The whole group (except 1)');
});
