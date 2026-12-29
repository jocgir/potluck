// API tests: start the app with wrangler on a throwaway local database (descaps-common's schema.sql + test/fixture.sql),
// then use it the way the browser does. Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8791 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const DIR = mkdtempSync(join(tmpdir(), 'potluck-test-'));
const wrangler = (...args) => execFileSync('npx', ['wrangler', ...args], { stdio: 'pipe' });
let server;

before(async () => {
  for (const file of ['node_modules/descaps-common/schema.sql', 'test/fixture.sql'])
    wrangler('d1', 'execute', 'potluck', '--local', '--persist-to', DIR, '--file', file);
  server = spawn(
    'npx',
    [
      'wrangler',
      'pages',
      'dev',
      'public',
      '--ip',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--persist-to',
      DIR,
      '--binding',
      'DEV=1',
      '--binding',
      'CONFIG_KEY=test',
      '--binding',
      'ACCOUNTS_SECRET=test',
      '--binding',
      'BREACH_CHECK=0',
      '--show-interactive-dev-session=false',
    ],
    { stdio: 'ignore', detached: true },
  );
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(BASE + '/')).ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('Test server did not start');
});
after(() => {
  try {
    process.kill(-server.pid);
  } catch {}
  rmSync(DIR, { recursive: true, force: true });
});

// One session (login cookie) per person, like a browser.
const cookies = {};
async function as(email) {
  if (cookies[email]) return cookies[email];
  const post = (path, body, cookie) =>
    fetch(BASE + '/api/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
  const { devCode } = await (await post('auth/request', { email })).json();
  assert.ok(devCode, `no login code for ${email}`);
  const r = await post('auth/verify', { email, code: devCode });
  assert.equal(r.status, 200);
  return (cookies[email] = r.headers.get('set-cookie').split(';')[0]);
}
async function api(email, method, path, body) {
  const r = await fetch(BASE + '/api/' + path, {
    method,
    headers: { 'content-type': 'application/json', cookie: await as(email) },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const ADMIN = 'alice@example.test';
const state = async (email, ev) => (await api(email, 'GET', `groups/G/state?event=${ev}`)).body;
// Who was there / who is coming: guests, minus those who answered "absent".
const present = s => s.guests.filter(id => s.attendance[id] !== 'non').sort();
// Save the upcoming meal with another guest list (everything else unchanged).
async function inviteNext(audience) {
  const ev = (await state(ADMIN, 'next')).event;
  return api(ADMIN, 'PUT', 'groups/G/events/next', {
    title: ev.title,
    date: ev.date,
    theme: ev.theme,
    place: ev.place,
    note: ev.note,
    audience,
  });
}

test('past meal: its list says who was there, plus anyone who brought a dish', async () => {
  const s = await state(ADMIN, 'past');
  assert.equal(s.past, true);
  assert.deepEqual(present(s), ['admin', 'bob', 'carl', 'kid']);
  assert.equal(s.attendance.bob, 'oui');
});

test('past meal: an in-memory member is not listed until added', async () => {
  const s = await state(ADMIN, 'past');
  assert.ok(!s.guests.includes('memory'));
});

test('adding someone to a family changes upcoming meals only, never past ones', async () => {
  const fams = (await state(ADMIN, 'past')).families;
  const famA = fams.find(f => f.id === 'famA');
  const r = await api(ADMIN, 'POST', 'groups/G/manage/families', {
    families: fams.map(f => (f.id === 'famA' ? { ...famA, members: [...famA.members, 'dina'] } : f)),
  });
  assert.equal(r.status, 200);
  assert.deepEqual(present(await state(ADMIN, 'past')), ['admin', 'bob', 'carl', 'kid'], 'Dina must not appear in the past');
  assert.ok((await state(ADMIN, 'next')).guests.includes('dina'), 'Dina is invited to the upcoming meal');
});

test('a new member never appears in past meals', async () => {
  const r = await api(ADMIN, 'POST', 'groups/G/manage/members', { name: 'New Baby' });
  assert.equal(r.status, 200);
  const id = r.body.added;
  const fams = (await state(ADMIN, 'next')).families;
  await api(ADMIN, 'POST', 'groups/G/manage/families', {
    families: fams.map(f => (f.id === 'famA' ? { ...f, members: [...f.members, id] } : f)),
  });
  assert.ok(!(await state(ADMIN, 'past')).guests.includes(id));
  assert.ok((await state(ADMIN, 'next')).guests.includes(id));
});

test('past meal attendees: can add an in-memory member; unchecking a cook marks them absent', async () => {
  const r = await api(ADMIN, 'PUT', 'groups/G/events/past/presents', { ids: ['admin', 'bob', 'kid', 'memory', 'former'] });
  assert.equal(r.status, 200);
  const s = await state(ADMIN, 'past');
  assert.deepEqual(present(s), ['admin', 'bob', 'former', 'kid', 'memory']);
  assert.equal(s.attendance.carl, 'non', 'Carl brought a dish: he stays, marked absent');
  assert.ok(
    s.dishes.some(d => d.member_id === 'carl'),
    'his dish stays on the menu',
  );
});

test('attendees: past meals only, organizers only, never empty', async () => {
  assert.equal((await api(ADMIN, 'PUT', 'groups/G/events/next/presents', { ids: ['admin'] })).status, 400);
  assert.equal((await api('bob@example.test', 'PUT', 'groups/G/events/past/presents', { ids: ['bob'] })).status, 403);
  assert.equal((await api(ADMIN, 'PUT', 'groups/G/events/past/presents', { ids: [] })).status, 400);
});

test('confidential past meal: visible to those who were there, not to others', async () => {
  assert.notEqual((await state('dina@example.test', 'secret'))?.event?.id, 'secret', 'Dina cannot see it yet');
  await api(ADMIN, 'PUT', 'groups/G/events/secret/presents', { ids: ['admin', 'dina'] });
  assert.equal((await state('dina@example.test', 'secret')).event.id, 'secret', 'Dina was there: she can see it');
  assert.notEqual((await state('carl@example.test', 'secret'))?.event?.id, 'secret', 'Carl was not there');
});

test('meal organizers: saved on their own, by organizers only', async () => {
  assert.equal((await api(ADMIN, 'PUT', 'groups/G/events/next/owners', { owners: ['bob'] })).status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).event.owners, ['bob']);
  assert.equal((await api('carl@example.test', 'PUT', 'groups/G/events/next/owners', { owners: ['carl'] })).status, 403);
  // Bob now organizes this meal, so he can change its organizers.
  assert.equal((await api('bob@example.test', 'PUT', 'groups/G/events/next/owners', { owners: ['bob', 'carl'] })).status, 200);
});

test('upcoming meal guests: "some people" keeps exactly that list', async () => {
  const r = await inviteNext({ kind: 'people', ids: ['carl', 'former'] });
  assert.equal(r.status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).guests.sort(), ['carl', 'former']);
  const empty = await inviteNext({ kind: 'people', ids: [] });
  assert.equal(empty.status, 400, 'an empty list is rejected');
});

test('guest list: organizers get it as one kind, saved as it was; pages from before still save the old shape', async () => {
  assert.equal((await inviteNext({ kind: 'families', families: ['famA'], add: ['carl'], remove: [] })).status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).event.audience, { kind: 'families', families: ['famA'], add: ['carl'], remove: [] });
  assert.equal((await state('dina@example.test', 'next')).event.audience, undefined, 'only organizers get the list');
  assert.equal((await inviteNext({ kind: 'families', families: [], add: ['carl'], remove: [] })).status, 400, 'no family checked');
  assert.equal((await inviteNext({ all: false, families: [], add: ['carl'], remove: [] })).status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).event.audience, { kind: 'people', ids: ['carl'] });
  assert.equal((await inviteNext(null)).status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).event.audience, { kind: 'group', add: [], remove: [] });
  assert.equal((await inviteNext({ kind: 'group', add: [], remove: [] })).status, 200);
  assert.deepEqual((await state(ADMIN, 'next')).event.audience, { kind: 'group', add: [], remove: [] });
});

test('an in-memory member is never invited to an upcoming meal', async () => {
  await inviteNext({ kind: 'people', ids: ['memory', 'carl'] });
  assert.ok(!(await state(ADMIN, 'next')).guests.includes('memory'));
});

test('organizers see who has logged in: lastSeen is set only after a first login', async () => {
  await state('bob@example.test', 'next'); // opening the group counts as being seen
  const members = (await state(ADMIN, 'next')).members;
  const byId = id => members.find(p => p.id === id);
  assert.ok(byId('bob').lastSeen, 'Bob logged in');
  assert.equal(byId('eve').lastSeen ?? null, null, 'Ève never logged in');
  assert.equal(byId('eve').email, 'eve@example.test', 'organizers see her email, to invite her');
  assert.equal(
    (await state('bob@example.test', 'next')).members.find(p => p.id === 'eve').lastSeen,
    undefined,
    'only organizers see login status',
  );
});

test('partners: only organizers link them; then each acts for the other, until unlinked', async () => {
  const DINA = 'dina@example.test';
  await inviteNext({ kind: 'people', ids: ['dina', 'pia', 'eve'] });
  const dish = body => api(DINA, 'POST', 'groups/G/dishes', { event_id: 'next', real_name: 'Sucre à la crème', ...body });

  // Not linked yet: Dina cannot act for Pia, and cannot link herself.
  assert.equal((await dish({ member_id: 'pia' })).status, 403);
  assert.equal((await api(DINA, 'POST', 'groups/G/manage/members/dina', { partner: 'pia' })).status, 403);
  assert.equal((await state(ADMIN, 'next')).members.find(p => p.id === 'dina').partner, null, 'members cannot declare a partner');

  assert.equal((await api(ADMIN, 'POST', 'groups/G/manage/members/dina', { partner: 'pia' })).status, 200);
  const s = await state(DINA, 'next');
  assert.equal(s.me.partner.id, 'pia');
  assert.equal(s.members.find(p => p.id === 'pia').partner, 'dina', 'the link goes both ways');

  // Dishes: add one for Pia, and move one of Dina's own to Pia.
  assert.equal((await dish({ member_id: 'pia' })).status, 200);
  const own = (await dish({ real_name: 'Bouchées' })).body.id;
  assert.equal((await api(DINA, 'PUT', `groups/G/dishes/${own}`, { real_name: 'Bouchées', member_id: 'pia' })).status, 200);
  assert.equal((await state(DINA, 'next')).dishes.find(d => d.id === own).member_id, 'pia');
  // RSVP and dietary needs, even though Pia has an email of her own.
  assert.equal((await api(DINA, 'PUT', 'groups/G/events/next/presence', { member_id: 'pia', status: 'oui' })).status, 200);
  assert.equal((await state(DINA, 'next')).attendance.pia, 'oui');
  assert.equal((await api(DINA, 'PUT', 'groups/G/members/pia', { diet: { keys: ['a:noix'] } })).status, 200);
  assert.deepEqual((await state(DINA, 'next')).me.partner.diet.keys, ['a:noix']);
  // Still nobody else.
  assert.equal((await dish({ member_id: 'eve' })).status, 403);

  // Linking Pia to someone else undoes her link with Dina.
  assert.equal((await api(ADMIN, 'POST', 'groups/G/manage/members/pia', { partner: 'eve' })).status, 200);
  assert.equal((await state(DINA, 'next')).me.partner, null);
  assert.equal((await dish({ member_id: 'pia' })).status, 403);
  assert.equal((await api(ADMIN, 'POST', 'groups/G/manage/members/pia', { partner: 'pia' })).status, 400, 'not with oneself');
});

test('« Manage the group » (descaps-common): managers change it, a member only sees it; the old routes are gone', async () => {
  const BOB = 'bob@example.test';
  // A member sees the members and sub-groups, without addresses nor Potluck's extras.
  const seen = await api(BOB, 'GET', 'groups/G/manage');
  assert.equal(seen.status, 200);
  assert.equal(seen.body.admin, false);
  assert.ok(seen.body.members.every(m => m.email === undefined && m.extra === undefined));
  assert.equal(typeof seen.body.extra.canMail, 'boolean');
  // …and is refused every change.
  for (const [path, body] of [
    ['name', { name: 'Mine' }],
    ['members', { name: 'Intruder' }],
    ['members/carl', { name: 'Carlos' }],
    ['members/carl/remove', {}],
    ['families', { families: [] }],
  ]) {
    const r = await api(BOB, 'POST', 'groups/G/manage/' + path, body);
    assert.equal(r.status, 403, path);
    assert.equal(r.body.code, 'group.adminOnly', path);
  }
  // A manager: Potluck's extras (dishes brought, the group's emails), a member added with their dietary needs.
  const v = (await api(ADMIN, 'GET', 'groups/G/manage')).body;
  assert.equal(v.admin, true);
  assert.ok(v.extra.mail, "the group's emails, for its organizers");
  assert.equal(typeof v.members.find(m => m.id === 'bob').extra.used, 'number');
  const r = await api(ADMIN, 'POST', 'groups/G/manage/members', { name: 'Little Léa', diet: { keys: ['a:noix'] }, send: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.mailed, false, 'no email address: no invitation');
  assert.deepEqual(r.body.members.find(m => m.id === r.body.added).extra.diet.keys, ['a:noix']);
  // The dietary needs of a member who logs in are theirs to enter.
  assert.equal((await api(ADMIN, 'POST', 'groups/G/manage/members/bob', { diet: { keys: ['a:lait'] } })).body.code, 'dietSelfOnly');
  const removed = await api(ADMIN, 'POST', `groups/G/manage/members/${r.body.added}/remove`, {});
  assert.equal(removed.status, 200);
  assert.ok(!removed.body.members.some(m => m.id === r.body.added), 'no past: deleted');
  // The routes of the old screen are gone; a member still edits their own name and needs.
  assert.equal((await api(ADMIN, 'PUT', 'groups/G', { name: 'X' })).status, 404);
  assert.equal((await api(ADMIN, 'POST', 'groups/G/members', { name: 'X' })).status, 404);
  assert.equal((await api(ADMIN, 'PUT', 'groups/G/families', { families: [] })).status, 404);
  assert.equal((await api(ADMIN, 'DELETE', 'groups/G/members/carl')).status, 404);
  assert.equal((await api(BOB, 'PUT', 'groups/G/members/bob', { diet: { keys: ['a:lait'] } })).status, 200);
  assert.equal((await api(BOB, 'PUT', 'groups/G/members/carl', { diet: { keys: ['a:lait'] } })).status, 403);
});

test('malformed requests get a 4xx, not a server error (#16)', async () => {
  assert.equal((await api(ADMIN, 'GET', 'groups')).status, 404, 'no group id');
  assert.equal((await api(ADMIN, 'POST', 'groups/G/dishes', { real_name: 'Tarte' })).status, 404, 'no event_id');
  const r = await api(ADMIN, 'POST', 'groups/G/events', { title: 'Date as an array', date: ['2026-12-24'] });
  assert.equal(r.status, 200);
  assert.equal((await state(ADMIN, r.body.id)).event.date, null, 'a date that is not a string is dropped');
});

test('another app of the domain sends people here to log in, and gets them back', async () => {
  const back = encodeURIComponent('http://localhost:8788/');
  const go = (q, cookie) => fetch(BASE + '/api/auth/share?' + q, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  let r = await go('return=' + back, await as(ADMIN));
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'http://localhost:8788/');
  assert.equal(r.headers.get('set-cookie').split(';')[0], await as(ADMIN)); // the same session, set again
  r = await go('return=' + back + '&silent=1');
  assert.equal(r.headers.get('location'), 'http://localhost:8788/?pl=0');
  r = await go('return=' + back);
  assert.equal(r.headers.get('location'), '/?return=' + back);
  assert.equal((await go('return=' + encodeURIComponent('https://evil.com/'), await as(ADMIN))).status, 400);
  // A stale cookie before the good one (the old cookie of this site only) does not log anyone out.
  const me = await fetch(BASE + '/api/me', { headers: { cookie: 'pl_session=stale; ' + (await as(ADMIN)) } });
  assert.equal(me.status, 200);
});

test('the French route of earlier versions still works (Pigeon in production calls it)', async () => {
  const back = encodeURIComponent('http://localhost:8788/');
  const go = (q, cookie) => fetch(BASE + '/api/auth/partage?' + q, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  assert.equal((await go('retour=' + back, await as(ADMIN))).headers.get('location'), 'http://localhost:8788/');
  assert.equal((await go('retour=' + back + '&silencieux=1')).headers.get('location'), 'http://localhost:8788/?pl=0');
});

test('errors come in the language of the request, with a stable code', async () => {
  const ask = headers =>
    fetch(BASE + '/api/auth/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ email: 'nope' }),
    }).then(r => r.json());
  assert.deepEqual(await ask({ 'accept-language': 'en-US,en;q=0.9' }), {
    error: 'This email address does not look valid',
    code: 'account.emailInvalid',
  });
  assert.deepEqual(await ask({ 'accept-language': 'en', cookie: 'lang=fr' }), {
    error: 'Cette adresse courriel ne semble pas valide',
    code: 'account.emailInvalid',
  });
  assert.deepEqual(await ask({ 'accept-language': 'en', cookie: 'lang=ja' }), {
    error: 'このメールアドレスは有効ではないようです',
    code: 'account.emailInvalid',
  });
  const me = await fetch(BASE + '/api/me', { headers: { 'accept-language': 'en' } });
  assert.deepEqual(await me.json(), { error: 'Please log in', code: 'loginRequired', login: true });
});

test('choosing the language sets the lang cookie, for any of the twelve languages', async () => {
  const choose = lang =>
    fetch(BASE + '/api/lang', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang }) });
  for (const lang of ['en', 'de', 'zh', 'ko', 'ht']) {
    const r = await choose(lang);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('set-cookie'), new RegExp(`^lang=${lang}; Path=/`));
  }
  for (const lang of ['fr-FR', 'en-GB', 'pt-PT'])
    assert.match((await choose(lang)).headers.get('set-cookie'), new RegExp(`^lang=${lang}; Path=/`), 'a regional choice');
  assert.equal((await choose('sv')).status, 400);
  assert.equal((await choose('fr-BE')).status, 400, 'a region not offered');
});

test('a meal is announced on the English route and on the French one', async () => {
  const send = (seg, kind) => api(ADMIN, 'POST', `groups/G/events/next/${seg}`, { kind });
  for (const [seg, kind] of [
    ['announce', ''],
    ['announce', 'reminder'],
    ['annoncer', 'rappel'],
  ]) {
    const r = await send(seg, kind);
    assert.equal(r.status, 200, seg);
    assert.ok(Array.isArray(r.body.sent), seg);
  }
  assert.equal((await api(ADMIN, 'POST', 'groups/G/members/invite-all')).status, 200);
  assert.equal((await api(ADMIN, 'POST', 'groups/G/members/inviter-tous')).status, 200);
});

test('a group created in another app has no meal yet: its organizers create the first one here', async () => {
  const r = await api(ADMIN, 'GET', 'groups/Z/state');
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'noMealYet');
  assert.equal((await api(ADMIN, 'POST', 'groups/Z/events', { title: 'First meal', date: '2030-01-01' })).status, 200);
  assert.equal((await api(ADMIN, 'GET', 'groups/Z/state')).body.event.title, 'First meal');
});
test("a logged-in person's language is kept on their account and follows them to another browser", async () => {
  const cookie = await as('dina@example.test');
  const call = (path, { lang, ...init } = {}) =>
    fetch(BASE + '/api/' + path, {
      ...init,
      headers: { 'content-type': 'application/json', 'accept-language': 'de', cookie: lang ? `${cookie}; lang=${lang}` : cookie },
    }).then(r => r.json());
  const refusal = lang => call('groups/NOPE/state', { lang }).then(r => r.error);
  // No choice yet: the account has none, and the browser's language (German) is used.
  assert.equal((await call('me')).lang, null);
  assert.match(await refusal(), /Gruppe/);
  // Choosing Haitian Creole while logged in keeps it on the account too.
  assert.deepEqual(await call('lang', { method: 'POST', body: JSON.stringify({ lang: 'ht' }) }), { ok: true, lang: 'ht' });
  assert.equal((await call('me')).lang, 'ht');
  // Another browser, without a lang cookie: the account's choice wins over Accept-Language…
  assert.match(await refusal(), /Ou pa fè pati gwoup sa a/);
  // …but a browser's own cookie still wins over the account.
  assert.match(await refusal('en'), /You are not/i);
  // Not logged in: only the cookie is set; the account keeps its choice.
  const anon = await fetch(BASE + '/api/lang', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lang: 'ko' }),
  });
  assert.equal(anon.status, 200);
  assert.equal((await call('me')).lang, 'ht');
  // A regional choice (French of France): the cookie keeps the region, the account the language, and the API answers in French.
  const r = await fetch(BASE + '/api/lang', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ lang: 'fr-FR' }),
  });
  assert.deepEqual(await r.json(), { ok: true, lang: 'fr-FR' });
  assert.match(r.headers.get('set-cookie'), /^lang=fr-FR; Path=\//);
  assert.equal((await call('me')).lang, 'fr');
  assert.match(await refusal('fr-FR'), /groupe/);
});

// ---------- shared accounts (descaps-common) ----------
// Each call of these tests comes from its own IP address, so that the codes they ask for stay under the per-IP limit
// (15 an hour), which the earlier tests use up.
let ipN = 0;
const send = async (path, body, cookie, method = 'POST') => {
  const r = await fetch(BASE + '/api/' + path, {
    method,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.0.0.${++ipN % 250}`, ...(cookie ? { cookie } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  return { status: r.status, body: await r.json().catch(() => null), cookie: r.headers.get('set-cookie')?.split(';')[0] ?? null };
};
const get = (path, cookie) => send(path, null, cookie, 'GET');
/** Signs up a new address by code (optionally choosing a password) and returns its session cookie. */
async function signUp(email, password) {
  const s = await send('auth/start', { email });
  assert.deepEqual([s.status, s.body.method, s.body.known], [200, 'code', false]);
  const r = await send('auth/code', { email, code: s.body.devCode, password });
  assert.equal(r.status, 200);
  assert.equal(r.body.created, true);
  return r.cookie;
}

test('anyone signs up with an email; signing up joins no group', async () => {
  const cookie = await signUp('stranger@example.test');
  const me = await get('me', cookie);
  assert.equal(me.status, 200);
  assert.deepEqual([me.body.email, me.body.groups, me.body.password, me.body.needsEmail], ['stranger@example.test', [], false, false]);
  assert.equal((await get('groups/G/state', cookie)).status, 403);
  const again = await send('auth/start', { email: 'stranger@example.test' });
  assert.deepEqual([again.body.method, again.body.known], ['code', true], 'a known address without a password gets a code');
});

test('a password: chosen at sign-up, then the only way in; a reset only sets a new one', async () => {
  const first = await signUp('pw@example.test', 'a fine password');
  const s = await send('auth/start', { email: 'pw@example.test' });
  assert.deepEqual(s.body, { method: 'password' }, 'no code is sent once a password is set');
  assert.equal((await send('auth/password', { email: 'pw@example.test', password: 'wrong password' })).body.code, 'account.wrongPassword');
  const ok = await send('auth/password', { email: 'pw@example.test', password: 'a fine password' });
  assert.equal(ok.status, 200);
  assert.equal((await get('me', ok.cookie)).body.password, true);
  const r = await send('auth/reset', { email: 'pw@example.test' });
  assert.ok(r.body.devCode);
  assert.deepEqual(
    (await send('auth/reset', { email: 'nobody@example.test' })).body,
    { ok: true },
    'the same answer for an unknown address',
  );
  assert.equal(
    (await send('auth/code', { email: 'pw@example.test', code: r.body.devCode })).body.code,
    'account.usePassword',
    'a reset code never signs in',
  );
  const done = await send('auth/reset-finish', { email: 'pw@example.test', code: r.body.devCode, password: 'quiet harbor lantern' });
  assert.equal(done.status, 200);
  assert.equal(done.cookie, null, 'no session is opened');
  assert.equal((await get('me', first)).status, 401, 'the sessions ended');
  assert.equal((await send('auth/password', { email: 'pw@example.test', password: 'quiet harbor lantern' })).status, 200);
});

test('an added address counts once confirmed: then its groups appear', async () => {
  const cookie = await signUp('eve.other@example.test');
  const add = await send('account/emails', { email: 'eve@example.test' }, cookie);
  assert.ok(add.body.devCode);
  const before = await get('account', cookie);
  assert.deepEqual(before.body.pending, ['eve@example.test']);
  assert.deepEqual((await get('me', cookie)).body.groups, [], 'not before its code');
  const ok = await send('account/emails/confirm', { email: 'eve@example.test', code: add.body.devCode }, cookie);
  assert.deepEqual(ok.body.emails, [
    { email: 'eve.other@example.test', primary: true },
    { email: 'eve@example.test', primary: false },
  ]);
  assert.deepEqual(
    (await get('me', cookie)).body.groups.map(g => g.id),
    ['G'],
  );
  const other = await signUp('someone@example.test');
  assert.equal((await send('account/emails', { email: 'eve@example.test' }, other)).body.code, 'account.emailTaken');
});

test('an old link-only account keeps its group, and is asked for an address', async () => {
  const cookie = 'pl_session=legacy-token';
  const me = await get('me', cookie);
  assert.deepEqual([me.body.needsEmail, me.body.groups.map(g => g.id)], [true, ['L']]);
  const add = await send('account/emails', { email: 'leo@example.test' }, cookie);
  await send('account/emails/confirm', { email: 'leo@example.test', code: add.body.devCode }, cookie);
  const after = await get('me', cookie);
  assert.deepEqual([after.body.needsEmail, after.body.email, after.body.groups.map(g => g.id)], [false, 'leo@example.test', ['L']]);
});

test('a personal link invites: sign up, then the member gets your address; the link works once', async () => {
  const lou = await (async () => {
    const s = await send('auth/start', { email: 'lou@example.test' });
    return (await send('auth/code', { email: 'lou@example.test', code: s.body.devCode })).cookie;
  })();
  const link = await send('groups/L/members/newbie/link', {}, lou);
  assert.ok(link.body.token);
  const inv = await get('auth/invite?token=' + link.body.token);
  assert.deepEqual(inv.body, { groupName: 'Liens', name: 'Nora Neuve' });
  assert.equal((await send('auth/link', { token: link.body.token })).status, 401, 'a link no longer signs anyone in');
  const nora = await signUp('nora@example.test');
  assert.deepEqual((await send('auth/link', { token: link.body.token }, nora)).body, { group: 'L' });
  assert.deepEqual(
    (await get('me', nora)).body.groups.map(g => g.id),
    ['L'],
  );
  const st = (await get('groups/L/state', lou)).body;
  assert.equal(st.members.find(m => m.id === 'newbie').email, 'nora@example.test');
  assert.equal((await send('auth/link', { token: link.body.token }, nora)).body.code, 'account.inviteUsed');
  assert.equal((await get('auth/invite?token=' + link.body.token)).status, 404);
});

test('creating a group needs a signed-in account with a confirmed address; the no-email path is gone', async () => {
  const group = { name: 'Nouveaux', memberName: 'Néo', title: 'Premier souper', theme: 'neutre' };
  assert.equal((await send('auth/create-group', group)).status, 401);
  assert.equal((await send('groups', group)).status, 401);
  assert.equal((await send('groups', group, 'pl_session=legacy-token')).status, 200, 'the legacy account confirmed an address above');
  const cookie = await signUp('creator@example.test');
  const r = await send('groups', group, cookie);
  assert.equal(r.status, 200);
  const me = (await get('me', cookie)).body;
  assert.ok(me.groups.some(g => g.id === r.body.id && g.admin));
  const req = await send('groups/create-request', { ...group, resendKey: 'simulated', mailFrom: 'Néo <neo@example.test>' }, cookie);
  assert.equal(req.body.email, 'creator@example.test', JSON.stringify(req.body));
  const v = await send('groups/create-verify', { code: req.body.devCode }, cookie);
  assert.equal(v.status, 200);
  assert.equal((await get('me', cookie)).body.groups.length, 2);
});

test('signing out ends this session only; signing out elsewhere keeps this one', async () => {
  const a = await signUp('twice@example.test', 'two sessions here');
  const b = (await send('auth/password', { email: 'twice@example.test', password: 'two sessions here' })).cookie;
  await send('auth/logout-all', {}, a);
  assert.equal((await get('me', a)).status, 200);
  assert.equal((await get('me', b)).status, 401);
  await send('auth/logout', {}, a);
  assert.equal((await get('me', a)).status, 401);
});

test('signing out: the cookie is removed, the session is gone, and another account can sign in', async () => {
  const a = await signUp('first@example.test', 'first account here');
  const r = await fetch(BASE + '/api/auth/logout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: a },
    body: '{}',
  });
  assert.equal(r.status, 200);
  const set = r.headers.getSetCookie();
  assert.ok(set.length >= 1 && set.every(c => /^pl_session=;/.test(c) && /Max-Age=0/.test(c) && /HttpOnly/.test(c)), set.join(' | '));
  assert.equal((await get('me', a)).status, 401, 'the old cookie is worth nothing');
  assert.equal((await send('auth/logout', {})).status, 200, 'signing out with no session is fine');
  const b = (await send('auth/password', { email: 'first@example.test', password: 'first account here' })).cookie;
  assert.equal((await get('me', b)).body.email, 'first@example.test');
  await send('auth/logout', {}, b);
  const other = await signUp('second@example.test');
  assert.equal((await get('me', other)).body.email, 'second@example.test');
});

// ---------- « My account » (descaps-common's accountApi, mounted on /api/account) ----------
// A tiny « WebP »: the server checks the type from the bytes (RIFF…WEBP) and the size.
const WEBP =
  'data:image/webp;base64,' +
  Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12)]).toString('base64');

test("/api/account is descaps-common's page: 401 without a session, its view with one", async () => {
  const none = await get('account');
  assert.equal(none.status, 401);
  assert.equal(none.body.code, 'account.signInRequired');
  assert.equal(none.body.login, true, 'the browser shows the login screen');
  const cookie = await signUp('page@example.test');
  const v = await get('account', cookie);
  assert.equal(v.status, 200);
  assert.deepEqual(
    [v.body.app, v.body.emails, v.body.password, v.body.images, v.body.passwordMin],
    ['potluck', [{ email: 'page@example.test', primary: true }], false, [], 12],
  );
  assert.equal((await send('account/password', { password: 'short' }, cookie)).body.code, 'account.passwordTooShort');
  assert.equal((await send('account/nothing-here', {}, cookie)).status, 404, 'not one of its routes');
});

test('account images: added on « My account », served without a session, shown for the member instead of the avatar', async () => {
  // Carl keeps his emoji (no account image); Bob adds an image to his account.
  assert.equal((await api(ADMIN, 'POST', 'groups/G/manage/members/carl', { avatar: '🦊' })).status, 200);
  const bob = await as('bob@example.test');
  const r = await send('account/images', { data: WEBP }, bob);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.images.length, 1);
  const url = r.body.images[0].url;
  assert.match(url, /^\/api\/account\/images\/[^/]+$/);
  assert.equal(r.body.used, r.body.images[0].id, 'the first image is the default, used here');
  const img = await fetch(BASE + url);
  assert.equal(img.status, 200, 'no session needed');
  assert.equal(img.headers.get('content-type'), 'image/webp');
  assert.equal((await fetch(BASE + '/api/account/images/nope')).status, 404);
  assert.equal((await api('bob@example.test', 'GET', 'me')).body.image, url, 'the header shows it');
  const members = (await state(ADMIN, 'next')).members;
  const m = id => members.find(p => p.id === id);
  assert.deepEqual([m('bob').image, m('bob').avatar, m('bob').photo], [url, null, null]);
  assert.deepEqual([m('carl').image, m('carl').avatar, m('carl').photo], [null, '🦊', null]);
  // Choosing no image for Potluck… is not possible without one: removing it brings the avatar back.
  await send('account/images/remove', { id: r.body.images[0].id }, bob);
  assert.equal((await state(ADMIN, 'next')).members.find(p => p.id === 'bob').image, null);
});

test('passkeys: the app’s router lets their routes through, signing in without a session and adding only with one', async () => {
  // Passkeys work on localhost, not on an IP address.
  const post = (path, body = {}) =>
    fetch(BASE.replace('127.0.0.1', 'localhost') + '/api/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const start = await post('auth/passkey-start');
  assert.equal(start.status, 200);
  const asked = await start.json();
  assert.deepEqual([asked.rpId, asked.allowCredentials, asked.userVerification], ['localhost', [], 'required']);
  assert.equal((await post('auth/passkey', { response: {} })).status, 400);
  assert.equal((await post('account/passkeys/options')).status, 401);
});
