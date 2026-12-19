// Potluck: the API (Cloudflare Pages Functions + D1)
//
// Several independent groups (a family, a team…). Each group has its members, its categories and its meals;
// people only see the groups they are members of.
//
// Passwordless login: enter your email and get a 6-digit code. The code gives a session token kept in an
// HttpOnly cookie, valid 180 days. To enter a group, you must have been invited to it.
//
// Emails: each group brings ITS OWN Resend key and sender address (creating a group asks for them). The app's
// key only serves the groups marked platform_mail (ours), with scripts/platform-mail.sh.
//
// Languages: those of descaps-common (LANGS), picked by pickLang: the `lang` cookie, then the account's
// choice (accounts.lang), then Accept-Language, else English.
// Errors are { error, code }: the message in the request's language (locales/server/<lang>.json), and its key.
//
// Environment variables:
//   CONFIG_KEY      secret that encrypts the groups' Resend keys   — required
//   PEPPER          secret salt added when hashing codes (secret)
//   RESEND_API_KEY  the app's Resend key, for our groups only (secret)
//   MAIL_FROM       sender of our groups, e.g. "Potluck <potluck@descaps.ca>"
//   COOKIE_DOMAIN   e.g. descaps.ca: the session and language cookies hold for the whole domain (Pigeon sees them)
//   SITES           this app's addresses on COOKIE_DOMAIN, comma-separated
//   DEV=1           local only: emails of platform_mail groups and the "simulated" key are not sent;
//                   the code is shown on screen
//
// The code lives in server/ (one module per area) and shared/ (rules shared with the UI). This file only routes requests.

import { SESSION_DAYS, COOKIE, json, Refusal, HttpError, fail, sha256, readCookies, sessionCookie, cookieDomain, shareCookie } from '../../server/util.ts';
import { errorText } from '../../server/messages.ts';
import { DEFAULT_LANG, isLang, langCookie, pickLang, type Lang } from 'descaps-common/i18n';
import { setAccountLang } from 'descaps-common';
import { currentUser, membership, needAdmin } from '../../server/session.ts';
import { requestCode, verifyCode, useMemberLink, makeDeviceLink, useDeviceLink, shareSession } from '../../server/login.ts';
import { myGroups, myMeals, createRequest, createVerify, createLinkGroup, loadState, history } from '../../server/groups.ts';
import { createDish, updateDish, deleteDish, react } from '../../server/dishes.ts';
import { setOwners, setPresents, memberOf } from '../../server/guests.ts';
import { inviteAll, sendInvite, makeMemberLink, addMember, avatarImage, updateMember, removeMember } from '../../server/members.ts';
import { saveEvent, deleteEvent, saveFamilies, setAttendance, announce, saveCategories, renameGroup, saveMail, leaveGroup } from '../../server/events.ts';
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
const ALIASES: Record<string, string> = { partage: 'share', 'inviter-tous': 'invite-all', annoncer: 'announce' };
async function handle({ request: req, env, params }: EventContext<Env, 'path', unknown>): Promise<Response> {
  const parts = ([] as string[]).concat(params.path || []).map(p => ALIASES[p] || p);
  const method = req.method;
  let lang: Lang = DEFAULT_LANG;
  try {
    // Who calls, then their language: the cookie, then their account's choice, then the browser (one code path).
    const user = await currentUser(env, req);
    lang = pickLang(req, user?.lang);
    // Untrusted JSON: each handler declares the fields it reads (server/types.ts) and checks them.
    let body: any = {};
    if (method !== 'GET' && method !== 'HEAD') {
      // Protects against other sites' forms: only JSON is accepted.
      if (!(req.headers.get('content-type') || '').includes('application/json')) fail(415, 'jsonExpected');
      body = await req.json().catch(() => ({}));
    }
    const [a, b, c, d, e] = parts;

    if (a === 'auth') {
      if (b === 'request' && method === 'POST') return await requestCode(env, req, body);
      if (b === 'verify' && method === 'POST') return await verifyCode(env, req, body);
      if (b === 'create-request' && method === 'POST') return await createRequest(env, req, body);
      if (b === 'create-verify' && method === 'POST') return await createVerify(env, req, body, lang);
      if (b === 'link' && method === 'POST') return await useMemberLink(env, req, user, body);
      if (b === 'device' && method === 'POST') return await useDeviceLink(env, req, body);
      if (b === 'create-group' && method === 'POST') return await createLinkGroup(env, req, user, body, lang);
      if (b === 'share' && method === 'GET') return await shareSession(env, req);
      if (b === 'logout' && method === 'POST') {
        for (const t of readCookies(req, COOKIE)) await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await sha256(t)).run();
        return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
      }
    }

    // The language: for the whole domain, like the session. Works logged in or not; when logged in, it is also kept
    // on the account (setAccountLang), so it follows the person to another device and to Pigeon.
    if (a === 'lang' && !b && method === 'POST') {
      if (!isLang(body.lang)) fail(400, 'unknownLang');
      if (user) await setAccountLang(env.DB, user.id, body.lang);
      return json({ ok: true, lang: body.lang }, 200, { 'set-cookie': langCookie(body.lang, cookieDomain(req, env.COOKIE_DOMAIN) ?? undefined) });
    }

    if (!user) return json({ error: errorText(lang, 'loginRequired'), code: 'loginRequired', login: true }, 401);

    const route = async () => {
      if (a === 'auth' && b === 'logout-all' && method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE account_id=? AND hash<>?').bind(user.id, user.hash).run();
        return json({ ok: true });
      }
      if (a === 'auth' && b === 'device-link' && method === 'POST') return makeDeviceLink(env, user);
      if (a === 'me' && method === 'GET') { const groups = await myGroups(env, user); return json({ email: user.email, lang: user.lang, groups, meals: await myMeals(env, groups) }); }
      if (a !== 'groups' || !b) fail(404, 'unknownRoute');

      const ctx = await membership(env, user, b);
      if (!c && method === 'PUT') return renameGroup(env, ctx, body);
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
        if (!d && method === 'POST') return addMember(env, req, ctx, body, lang);
        if (d && e === 'link' && method === 'POST') return makeMemberLink(env, ctx, d);
        if (d === 'invite-all' && method === 'POST') return inviteAll(env, req, ctx, lang);
        if (d && e === 'invite' && method === 'POST') {
          needAdmin(ctx.m);
          await sendInvite(env, req, ctx, await memberOf(env, ctx, d), lang);
          return json({ ok: true });
        }
        if (d && !e && method === 'PUT') return updateMember(env, ctx, d, body);
        if (d && !e && method === 'DELETE') return removeMember(env, ctx, d);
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
      if (c === 'families' && method === 'PUT') return saveFamilies(env, ctx, body);
      if (c === 'mail' && method === 'PUT') return saveMail(env, req, ctx, body, lang);
      fail(404, 'unknownRoute');
    };
    const res = await route();
    if (user.refresh) res.headers.append('set-cookie', sessionCookie(user.token, SESSION_DAYS * 86400));
    return res;
  } catch (err) {
    if (err instanceof HttpError) return json({ error: errorText(lang, err.key, err.params), code: err.key }, err.status);
    if (err instanceof Refusal) return json({ error: err.text(lang), code: err.key }, err.status);
    console.log((err as Error | null)?.stack || err);
    return json({ error: errorText(lang, 'serverError'), code: 'serverError' }, 500);
  }
}
