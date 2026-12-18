// Unit tests for the session shared by every app of the domain (server/util.ts). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cookieDomain, shareCookie, safeReturn, readCookies, sessionCookie } from '../server/util.ts';

const req = (url: string, cookie = '') => new Request(url, { headers: cookie ? { cookie } : {} });

test('the cookie is shared only on the domain, never on pages.dev or localhost', () => {
  assert.equal(cookieDomain(req('https://potluck.descaps.ca/api/me'), 'descaps.ca'), 'descaps.ca');
  assert.equal(cookieDomain(req('https://descaps.ca/'), '.descaps.ca'), 'descaps.ca');
  assert.equal(cookieDomain(req('https://potluck.pages.dev/api/me'), 'descaps.ca'), null);
  assert.equal(cookieDomain(req('https://evildescaps.ca/'), 'descaps.ca'), null);
  assert.equal(cookieDomain(req('http://localhost:8788/'), 'descaps.ca'), null);
  assert.equal(cookieDomain(req('https://potluck.descaps.ca/'), undefined), null);
});

test('the session cookie becomes the domain one, and the old one for this site only is removed', () => {
  const [shared, old] = shareCookie(sessionCookie('abc', 60), 'descaps.ca');
  assert.match(shared, /^pl_session=abc; .*Max-Age=60; Domain=descaps\.ca$/);
  assert.match(old, /^pl_session=; .*Max-Age=0$/);
  assert.ok(!old.includes('Domain'));
  assert.deepEqual(shareCookie('autre=1; Path=/', 'descaps.ca'), ['autre=1; Path=/']);
});

test('both cookies are read while a browser still has the old one', () => {
  assert.deepEqual(readCookies(req('https://x/', 'pl_session=vieux; theme=a; pl_session=neuf'), 'pl_session'), ['vieux', 'neuf']);
  assert.deepEqual(readCookies(req('https://x/', 'pl_session=; a=b'), 'pl_session'), []);
});

test('going back after logging in: only to the domain in https, this site, or localhost in DEV', () => {
  const here = req('https://potluck.descaps.ca/api/auth/partage');
  assert.equal(safeReturn('https://pigeon.descaps.ca/#g=1', here, 'descaps.ca', false), 'https://pigeon.descaps.ca/#g=1');
  assert.equal(safeReturn('http://pigeon.descaps.ca/', here, 'descaps.ca', false), null);
  assert.equal(safeReturn('https://descaps.ca.evil.com/', here, 'descaps.ca', false), null);
  assert.equal(safeReturn('https://evil.com/', here, 'descaps.ca', false), null);
  assert.equal(safeReturn('javascript:alert(1)', here, 'descaps.ca', false), null);
  assert.equal(safeReturn('https://potluck.descaps.ca/x', here, undefined, false), 'https://potluck.descaps.ca/x');
  assert.equal(safeReturn('http://localhost:8788/', here, 'descaps.ca', false), null);
  assert.equal(safeReturn('http://localhost:8788/', req('http://localhost:8787/'), undefined, true), 'http://localhost:8788/');
});
