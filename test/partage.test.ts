// Logging in for another app of the domain (Pigeon): a session opened on one address of Potluck before the
// session was shared (menu-noel.descaps.ca) is looked for on every address before asking to log in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareSession } from '../server/login.ts';
import type { Env } from '../server/types.ts';

const env = { COOKIE_DOMAIN: 'descaps.ca', SITES: 'potluck.descaps.ca,menu-noel.descaps.ca' } as Env;
const back = 'https://pigeon.descaps.ca/';
const go = async (url: string) => (await shareSession(env, new Request(url))).headers.get('location') as string;

test('no session here: look on the other address, then come back', async () => {
  const a = new URL(await go(`https://potluck.descaps.ca/api/auth/partage?retour=${encodeURIComponent(back)}&silencieux=1`));
  assert.equal(a.origin + a.pathname, 'https://menu-noel.descaps.ca/api/auth/partage');
  assert.equal(a.searchParams.get('essaye'), 'potluck.descaps.ca');
  assert.equal(a.searchParams.get('retour'), back);
  // Not there either: silently back to Pigeon…
  assert.equal(await go(a.href), back + '?pl=0');
  // …or, to log in, the login page of the first address.
  a.searchParams.delete('silencieux');
  assert.equal(await go(a.href), 'https://potluck.descaps.ca/?retour=' + encodeURIComponent(back));
});

test('without other addresses (local, pages.dev): straight to this login page', async () => {
  const r = await shareSession({ DEV: '1' } as Env, new Request(`http://localhost:8790/api/auth/partage?retour=${encodeURIComponent('http://localhost:8788/')}`));
  assert.equal(r.headers.get('location'), '/?retour=' + encodeURIComponent('http://localhost:8788/'));
});
