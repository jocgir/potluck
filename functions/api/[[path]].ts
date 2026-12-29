// Potluck: the API (Cloudflare Pages Functions + D1)
//
// Several independent groups (a family, a team…). Each group has its members, its categories and its meals;
// people only see the groups they are members of.
//
// Accounts are descaps-common's, shared by every app of descaps.ca: anyone signs up with an email address, then signs
// in with a password or with a 6-digit code sent by email. The session token is kept in an HttpOnly cookie, valid 180
// days after the last visit. Signing in never joins a group: an account belongs to a group when one of its confirmed
// addresses is the email of an active member (organizers add members; a personal link invites them).
//
// Emails: account emails (codes) go out with the one descaps-wide Resend key, kept encrypted in the database
// (descaps_settings) under ACCOUNTS_SECRET. A group's emails use ITS OWN Resend key and sender address; the app's
// key only serves the groups marked platform_mail (ours), with scripts/platform-mail.sh.
//
// Languages: those of descaps-common (LANGS), picked by pickLang: the `lang` cookie, then the account's
// choice (accounts.lang), then Accept-Language, else English.
// Errors are { error, code }: the message in the request's language (locales/server/<lang>.json), and its key.
//
// Environment variables:
//   CONFIG_KEY      secret that encrypts the groups' Resend keys   — required
//   ACCOUNTS_SECRET the same in every app of descaps.ca (secret): decrypts the account mail key, keys the codes' hashes
//   PEPPER          secret salt added when hashing a group creation's code (secret)
//   RESEND_API_KEY  the app's Resend key, for our groups only (secret)
//   MAIL_FROM       sender of our groups, e.g. "Potluck <potluck@descaps.ca>"
//   COOKIE_DOMAIN   e.g. descaps.ca: the session and language cookies hold for the whole domain (Pigeon sees them)
//   SITES           this app's addresses on COOKIE_DOMAIN, comma-separated
//   DEV=1           local only: emails of platform_mail groups and the "simulated" key are not sent;
//                   the code is shown on screen
//   BREACH_CHECK=0  tests only, with DEV=1: skips the breached-password check (a web service)
//
// The code lives in server/ (one module per area) and shared/ (rules shared with the UI). This file only routes requests.

import {
  SESSION_DAYS,
  COOKIE,
  json,
  Refusal,
  HttpError,
  fail,
  readCookies,
  sessionCookie,
  cookieDomain,
  shareCookie,
} from '../../server/util.ts';
import { errorText } from '../../server/messages.ts';
import { DEFAULT_LANG, isLangChoice, langCookie, langOf, pickLang, type Lang } from 'descaps-common/i18n';
import { setAccountLang } from 'descaps-common';
import { currentUser, membership, needAdmin } from '../../server/session.ts';
import * as login from '../../server/login.ts';
import { myGroups, myMeals, createRequest, createVerify, createGroup, loadState, history } from '../../server/groups.ts';
import { appImageIds, imageUrl, needsEmail } from 'descaps-common';
import { createDish, updateDish, deleteDish, react } from '../../server/dishes.ts';
import { setOwners, setPresents, memberOf } from '../../server/guests.ts';
import { inviteAll, sendInvite, makeMemberLink, avatarImage, updateMember } from '../../server/members.ts';
import { manage } from '../../server/manage.ts';
import { saveEvent, deleteEvent, setAttendance, announce, saveCategories, saveMail, leaveGroup } from '../../server/events.ts';
import type { Env } from '../../server/types.ts';

// ---------- router ----------
const SHARED = 'pl_dom';
export async function onRequest(ctx: EventContext<Env, 'path', unknown>): Promise<Response> {
  const res = await handle(ctx);
  const domain = cookieDomain(ctx.request, ctx.env.COOKIE_DOMAIN);
  const set = res.headers.getSetCookie();
  // A session opened before it was shared only holds for this address (e.g. menu-noel): it is set again once,
  // for the whole domain, so the other apps (Pigeon) see it. The pl_dom cookie records that it is done.
  if (domain && !set.length && !readCookies(ctx.request, SHARED).length && readCookies(ctx.request, COOKIE).length) {
    const user = await currentUser(ctx.env, ctx.request).catch(() => null);
    if (user) set.push(sessionCookie(user.token, SESSION_DAYS * 86400));
  }
  if (!domain || !set.length) return res;
  // The session holds for the whole domain; the old cookie, for this site only, is removed.
  const out = new Response(res.body, res);
  out.headers.delete('set-cookie');
  for (const c of set.flatMap(c => shareCookie(c, domain))) out.headers.append('set-cookie', c);
  if (set.some(c => c.startsWith(COOKIE + '=') && !c.includes('Max-Age=0')))
    out.headers.append('set-cookie', `${SHARED}=1; Path=/; Domain=${domain}; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
  return out;
}
// The French route segments of earlier versions still work: links already sent and Pigeon use them.
const ALIASES: Record<string, string> = {
  partage: 'share',
  'inviter-tous': 'invite-all',
  annoncer: 'announce',
  request: 'start',
  verify: 'code',
};
async function handle({ request: req, env, params }: EventContext<Env, 'path', unknown>): Promise<Response> {
  const parts = ([] as string[]).concat(params.path || []).map(p => ALIASES[p] || p);
  const method = req.method;
  let lang: Lang = DEFAULT_LANG;
  try {
    // Who calls, then their language: the cookie, then their account's choice, then the browser (one code path).
    const user = await currentUser(env, req);
    lang = pickLang(req, user?.lang);
    // Untrusted JSON: each handler declares the fields it reads (server/types.ts) and checks them.
    // biome-ignore lint/suspicious/noExplicitAny: each handler declares and checks its own fields
    let body: any = {};
    if (method !== 'GET' && method !== 'HEAD') {
      // Protects against other sites' forms: only JSON is accepted.
      if (!(req.headers.get('content-type') || '').includes('application/json')) fail(415, 'jsonExpected');
      body = await req.json().catch(() => ({}));
    }
    const [a, b, c, d, e] = parts;

    if (a === 'auth') {
      // Signing in and up: descaps-common's signInApi (the shared form's server).
      if (['start', 'code', 'password', 'reset', 'reset-finish', 'passkey-start', 'passkey'].includes(b) && !c) {
        const res = await login.signIn(env, req, b, body, lang);
        if (res) return res;
      }
      if (b === 'invite' && method === 'GET') return await login.showInvite(env, req);
      if (b === 'device' && method === 'POST') return await login.useDeviceLink(env, req, body);
      if (b === 'share' && method === 'GET') return await login.shareSession(env, req);
      if (b === 'logout' && method === 'POST') return await login.logout(env, req);
    }

    // « My account » (descaps-common's accountApi): it answers without a session for its images and « Sign out of all
    // my devices », and refuses the rest itself (401) when nobody is signed in.
    if (a === 'account') {
      const res = await login.accountPage(
        env,
        req,
        parts
          .slice(1)
          .map(p => '/' + p)
          .join(''),
        method === 'GET' || method === 'HEAD' ? undefined : body,
        user,
        lang,
      );
      if (res) {
        if (user?.refresh) res.headers.append('set-cookie', sessionCookie(user.token, SESSION_DAYS * 86400));
        return res;
      }
    }

    // The language: for the whole domain, like the session. Works logged in or not; when logged in, it is also kept
    // on the account (setAccountLang), so it follows the person to another device and to Pigeon.
    if (a === 'lang' && !b && method === 'POST') {
      // A regional choice (fr-FR) is kept in the cookie; the account keeps its language (fr).
      if (!isLangChoice(body.lang)) fail(400, 'unknownLang');
      if (user) await setAccountLang(env.DB, user.id, langOf(body.lang));
      return json({ ok: true, lang: body.lang }, 200, {
        'set-cookie': langCookie(body.lang, cookieDomain(req, env.COOKIE_DOMAIN) ?? undefined),
      });
    }

    if (!user) return json({ error: errorText(lang, 'loginRequired'), code: 'loginRequired', login: true }, 401);

    const route = async () => {
      if (a === 'auth' && b === 'logout-all' && method === 'POST') return login.logoutOthers(env, user);
      if (a === 'auth' && b === 'device-link' && method === 'POST') return login.makeDeviceLink(env, user);
      if (a === 'auth' && b === 'link' && method === 'POST') return login.useMemberLink(env, user, body);
      if (a === 'me' && method === 'GET') {
        const groups = await myGroups(env, user);
        const image = (await appImageIds(env.DB, [user.id], 'potluck'))[user.id];
        return json({
          email: user.email,
          image: image ? imageUrl(login.ACCOUNT_IMAGES, image) : null,
          lang: user.lang,
          password: user.password,
          needsEmail: await needsEmail(env.DB, user.id),
          groups,
          meals: await myMeals(env, groups),
        });
      }
      // Creating a group: signed in, with a confirmed address. `auth/create-group` (a group and an account without any
      // email) is gone.
      if (a === 'groups' && !b && method === 'POST') return createGroup(env, req, user, body, lang);
      if (a === 'groups' && b === 'create-request' && method === 'POST') return createRequest(env, req, user, body);
      if (a === 'groups' && b === 'create-verify' && method === 'POST') return createVerify(env, user, body, lang);
      if (a !== 'groups' || !b) fail(404, 'unknownRoute');

      // « Manage the group » (descaps-common's manageApi): the group's name, members, couples, parents, sub-groups.
      if (c === 'manage') {
        const res = await manage(
          env,
          req,
          user,
          b,
          parts
            .slice(3)
            .map(p => '/' + p)
            .join(''),
          method === 'GET' || method === 'HEAD' ? undefined : body,
          lang,
        );
        if (res) return res;
        fail(404, 'unknownRoute');
      }
      const ctx = await membership(env, user, b);
      if (c === 'state' && method === 'GET') return json(await loadState(env, ctx, new URL(req.url).searchParams.get('event'), lang));
      if (c === 'history' && method === 'GET') return history(env, ctx);
      if (c === 'leave' && method === 'POST') return leaveGroup(env, ctx);
      if (c === 'dishes') {
        if (!d && method === 'POST') return createDish(env, ctx, body);
        if (d && e === 'react' && method === 'POST') return react(env, ctx, d, body);
        if (d && !e && method === 'PUT') return updateDish(env, ctx, d, body);
        if (d && !e && method === 'DELETE') return deleteDish(env, ctx, d);
      }
      if (c === 'avatars' && d && method === 'GET') return avatarImage(env, ctx, d);
      if (c === 'members') {
        if (d && e === 'link' && method === 'POST') return makeMemberLink(env, ctx, d);
        if (d === 'invite-all' && method === 'POST') return inviteAll(env, req, ctx, lang);
        if (d && e === 'invite' && method === 'POST') {
          needAdmin(ctx.m);
          await sendInvite(env, req, ctx, await memberOf(env, ctx, d), lang);
          return json({ ok: true });
        }
        if (d && !e && method === 'PUT') return updateMember(env, ctx, d, body);
      }
      if (c === 'events') {
        if (!d && method === 'POST') return saveEvent(env, ctx, null, body);
        if (d && !e && method === 'PUT') return saveEvent(env, ctx, d, body);
        if (d && e === 'presence' && method === 'PUT') return setAttendance(env, ctx, d, body);
        if (d && e === 'presents' && method === 'PUT') return setPresents(env, ctx, d, body);
        if (d && e === 'owners' && method === 'PUT') return setOwners(env, ctx, d, body);
        if (d && e === 'announce' && method === 'POST') return announce(env, req, ctx, d, body, lang);
        if (d && !e && method === 'DELETE') return deleteEvent(env, ctx, d);
      }
      if (c === 'categories' && method === 'PUT') return saveCategories(env, ctx, body);
      if (c === 'mail' && method === 'PUT') return saveMail(env, req, ctx, body, lang);
      fail(404, 'unknownRoute');
    };
    const res = await route();
    if (user.refresh) res.headers.append('set-cookie', sessionCookie(user.token, SESSION_DAYS * 86400));
    return res;
  } catch (err) {
    if (err instanceof HttpError) return json({ error: errorText(lang, err.key, err.params), code: err.key }, err.status);
    // A 401 refusal (« My account » without a session) also asks the browser for the login screen.
    if (err instanceof Refusal)
      return json({ error: err.text(lang), code: err.key, ...(err.status === 401 ? { login: true } : {}) }, err.status);
    console.log((err as Error | null)?.stack || err);
    return json({ error: errorText(lang, 'serverError'), code: 'serverError' }, 500);
  }
}
