// Signing in and up, the account (addresses, password), personal links and device links. The rules are descaps-common's
// shared accounts, the same in Pigeon and Popote: anyone signs up with an email address, then signs in with a password
// or with a code sent by email. Potluck only routes, sends the emails in its own look and opens the session.
import { SESSION_DAYS, rid, json, fail, sha256, safeReturn, redirect, sessionCookie, cookieDomain } from './util.ts';
import { appName, mailShell } from './mail.ts';
import { newSession, currentUser, emailLang, accounts } from './session.ts';
import {
  accountMail, sendAccountMail, startSignIn, finishSignIn, passwordSignIn, startReset, finishReset, setPassword,
  accountEmails, startAddEmail, finishAddEmail, removeEmail, makePrimary, needsEmail, invitation, acceptInvitation,
  signOut, endSessions, type CodePurpose, type Lang
} from 'descaps-common';
import type { Env, User, DeviceLinkRow, AccountBody, InviteBody, TokenBody } from './types.ts';

const ip = (req: Request): string | null => req.headers.get('cf-connecting-ip');
/** Emails a code in Potluck's look (or Menu de Noël's), with the descaps-wide key. Locally, the code comes back. */
async function mailCode(env: Env, req: Request, to: string, code: string, purpose: CodePurpose, lang: Lang): Promise<{ devCode?: string }> {
  const app = appName(req, lang);
  const m = accountMail(purpose, { code, app, host: new URL(req.url).host }, lang);
  const res = await sendAccountMail(accounts(env), to, { ...m, html: mailShell(app, m.html, lang) }, app);
  return res.simulated ? { devCode: code } : {};
}

// ---------- signing in, signing up ----------

/** POST /auth/start { email }: an account with a password answers { method: 'password' }; any other address, known
 *  or new, gets a code ({ method: 'code', known }). `auth/request` is its name in earlier versions. */
export async function start(env: Env, req: Request, body: AccountBody, lang: Lang): Promise<Response> {
  const r = await startSignIn(accounts(env), { email: body.email, ip: ip(req) });
  if (r.method === 'password') return json({ method: 'password' });
  return json({ method: 'code', known: r.known, ...(await mailCode(env, req, r.email, r.code, 'signin', r.known ? await emailLang(env, req, r.email) : lang)) });
}
/** POST /auth/code { email, code, password? }: signs in, or creates the account (with a password if one is chosen).
 *  `auth/verify` is its name in earlier versions. */
export async function code(env: Env, req: Request, body: AccountBody): Promise<Response> {
  const r = await finishSignIn(accounts(env), { email: body.email, code: body.code, password: body.password });
  const sess = await newSession(env, req, r.accountId);
  await sess.stmt.run();
  return json({ ok: true, created: r.created }, 200, { 'set-cookie': sess.cookie });
}
/** POST /auth/password { email, password }. */
export async function password(env: Env, req: Request, body: AccountBody): Promise<Response> {
  const r = await passwordSignIn(accounts(env), { email: body.email, password: body.password, ip: ip(req) });
  const sess = await newSession(env, req, r.accountId);
  await sess.stmt.run();
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}
/** POST /auth/reset { email }: a code to choose a new password, if the address has an account with one. The answer
 *  is the same either way. */
export async function reset(env: Env, req: Request, body: AccountBody): Promise<Response> {
  const r = await startReset(accounts(env), { email: body.email, ip: ip(req) });
  return json({ ok: true, ...(r ? await mailCode(env, req, r.email, r.code, 'reset', await emailLang(env, req, r.email)) : {}) });
}
/** POST /auth/reset-finish { email, code, password }: the new password. Nobody is signed in by it. */
export async function resetFinish(env: Env, body: AccountBody): Promise<Response> {
  await finishReset(accounts(env), { email: body.email, code: body.code, password: body.password });
  return json({ ok: true });
}
/** POST /auth/logout: this browser's session ends, in every app of descaps.ca (descaps-common's signOut: the session
 *  rows go, and the cookie is removed for the whole domain and for this host), so another account can sign in. */
export const logout = (env: Env, req: Request): Promise<Response> => signOut(env.DB, req, env.COOKIE_DOMAIN);
/** POST /auth/logout-all: every other session of the account ends. */
export async function logoutOthers(env: Env, user: User): Promise<Response> {
  await endSessions(env.DB, user.id, user.hash).run();
  return json({ ok: true });
}

// ---------- the account: addresses and password ----------

/** GET /account: confirmed addresses, those waiting for their code, the password, and whether to ask for an address. */
export async function account(env: Env, user: User): Promise<Response> {
  return json({ ...(await accountEmails(env.DB, user.id)), needsEmail: await needsEmail(env.DB, user.id) });
}
/** POST /account/password { current?, password }: sets or changes it; the other sessions end. */
export async function changePassword(env: Env, user: User, body: AccountBody): Promise<Response> {
  await setPassword(accounts(env), user.id, { current: body.current, password: body.password }, user.hash);
  return json({ ok: true });
}
/** POST /account/emails { email }: a code to confirm an added address. */
export async function addEmail(env: Env, req: Request, user: User, body: AccountBody, lang: Lang): Promise<Response> {
  const r = await startAddEmail(accounts(env), user.id, { email: body.email, ip: ip(req) });
  return json({ ok: true, ...(await mailCode(env, req, r.email, r.code, 'add', lang)) });
}
/** POST /account/emails/confirm { email, code }. */
export async function confirmEmail(env: Env, user: User, body: AccountBody): Promise<Response> {
  await finishAddEmail(accounts(env), user.id, { email: body.email, code: body.code });
  return account(env, user);
}
/** POST /account/emails/remove { email } and /account/emails/primary { email }. */
export async function removeAddress(env: Env, user: User, body: AccountBody): Promise<Response> {
  await removeEmail(env.DB, user.id, body.email);
  return account(env, user);
}
export async function primaryAddress(env: Env, user: User, body: AccountBody): Promise<Response> {
  await makePrimary(env.DB, user.id, body.email);
  return account(env, user);
}

// ---------- personal links: an invitation for the first access ----------

/** GET /auth/invite?token=…: what a member's personal link invites to (shown before signing in), or 404. */
export async function showInvite(env: Env, req: Request): Promise<Response> {
  const inv = await invitation(env.DB, new URL(req.url).searchParams.get('token'));
  if (!inv) return fail(404, 'memberLinkUsed');
  return json({ groupName: inv.groupName, name: inv.name });
}
/** POST /auth/link { token, email? }: the signed-in person accepts the link. One of their confirmed addresses becomes
 *  the member's email, so they belong to the group by that address; the link is used up. It no longer signs anyone in. */
export async function useMemberLink(env: Env, user: User, body: InviteBody): Promise<Response> {
  return json(await acceptInvitation(env.DB, user.id, body.token, body.email));
}

// ---------- another device ----------

// The salt of device_links.hash: links already sent keep working.
export const DEVICE_LINK_SALT = 'appareil:';
// "Sign in another device": a one-time link, valid 15 minutes.
export async function makeDeviceLink(env: Env, user: User): Promise<Response> {
  const token = rid(18);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM device_links WHERE account_id=? OR expires<?').bind(user.id, Date.now()),
    env.DB.prepare('INSERT INTO device_links (hash,account_id,expires) VALUES (?,?,?)').bind(await sha256(DEVICE_LINK_SALT + token), user.id, Date.now() + 15 * 60000)
  ]);
  return json({ token, minutes: 15 });
}
export async function useDeviceLink(env: Env, req: Request, body: TokenBody): Promise<Response> {
  const hash = await sha256(DEVICE_LINK_SALT + String(body.token || ''));
  const row = await env.DB.prepare('SELECT * FROM device_links WHERE hash=?').bind(hash).first<DeviceLinkRow>();
  if (!row || row.expires < Date.now()) return fail(404, 'deviceLinkExpired');
  const sess = await newSession(env, req, row.account_id);
  await env.DB.batch([env.DB.prepare('DELETE FROM device_links WHERE hash=?').bind(hash), sess.stmt]);
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}

/** GET /api/auth/share?return=…[&silent=1]: another app of the domain may send people here to sign in.
 *  Signed in: the session cookie is set again, for the whole domain, then back to `return`.
 *  Not signed in: back with ?pl=0 when silent, otherwise the sign-in page, which comes back here afterwards.
 *  The French route and parameters of earlier versions (/api/auth/partage?retour=…&silencieux=1&essaye=…) still work. */
export async function shareSession(env: Env, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams, param = (en: string, fr: string) => q.get(en) ?? q.get(fr);
  const back = safeReturn(param('return', 'retour'), req, env.COOKIE_DOMAIN, !!env.DEV) || fail(400, 'returnRefused');
  const silent = !!param('silent', 'silencieux');
  const user = await currentUser(env, req);
  if (user) return redirect(back, sessionCookie(user.token, SESSION_DAYS * 86400));
  // No session here: it may be on another address of the app (menu-noel…), from before it was shared.
  // Look on each one, then come back to the first to sign in.
  const here = new URL(req.url).hostname, tried = [...(param('tried', 'essaye') || '').split(',').filter(Boolean), here];
  const sites = (env.SITES || '').split(',').map(s => s.trim()).filter(Boolean);
  const next = sites.find(s => !tried.includes(s));
  if (next && cookieDomain(req, env.COOKIE_DOMAIN)) {
    const u = new URL(`https://${next}/api/auth/share`);
    u.searchParams.set('return', back); u.searchParams.set('tried', tried.join(','));
    if (silent) u.searchParams.set('silent', '1');
    return redirect(u.href);
  }
  if (silent) { const u = new URL(back); u.searchParams.set('pl', '0'); return redirect(u.href); }
  const first = tried[0] !== here && sites.includes(tried[0]) ? `https://${tried[0]}` : '';
  return redirect(first + '/?return=' + encodeURIComponent(back));
}
