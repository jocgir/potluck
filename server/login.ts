// Signing in and up, « My account » (descaps-common's page), personal links and device links. The rules are descaps-common's
// shared accounts, the same in Pigeon and Popote: anyone signs up with an email address, then signs in with a password
// or with a code sent by email. Potluck only routes, sends the emails in its own look and opens the session.
import { SESSION_DAYS, rid, json, fail, sha256, safeReturn, redirect, sessionCookie, cookieDomain } from './util.ts';
import { appName, mailShell } from './mail.ts';
import { newSession, currentUser, emailLang, accounts } from './session.ts';
import {
  accountMail,
  sendAccountMail,
  invitation,
  acceptInvitation,
  signOut,
  endSessions,
  accountApi,
  signInApi,
  type CodePurpose,
  type Lang,
} from 'descaps-common';
import type { Env, User, DeviceLinkRow, InviteBody, TokenBody } from './types.ts';

const ip = (req: Request): string | null => req.headers.get('cf-connecting-ip');
/** Emails a code in Potluck's look (or Menu de Noël's), with the descaps-wide key. Locally, the code comes back. */
async function mailCode(env: Env, req: Request, to: string, code: string, purpose: CodePurpose, lang: Lang): Promise<{ devCode?: string }> {
  const app = appName(req, lang);
  const m = accountMail(purpose, { code, app, host: new URL(req.url).host }, lang);
  const res = await sendAccountMail(accounts(env), to, { ...m, html: mailShell(app, m.html, lang) }, app);
  return res.simulated ? { devCode: code } : {};
}

// ---------- signing in, signing up ----------

/** POST /auth/start, /auth/code, /auth/password, /auth/reset and /auth/reset-finish: descaps-common's signInApi, the
 *  server of the shared sign-in form (descaps-common/ui/signin). `step` is the route's name here ('reset-finish' is its
 *  '/reset/finish'); `auth/request` and `auth/verify`, names of earlier versions, are routed as start and code.
 *  - start { email }: { method: 'password' } for an account with a password; else a code, { method: 'code', known }
 *  - code { email, code, password? }: signs in, or creates the account (with a password if one is chosen); { created }
 *  - password { email, password }
 *  - reset { email }: a code to choose a new password, if the address has an account with one (the same answer either way)
 *  - reset-finish { email, code, password }: the new password; nobody is signed in by it, every session ends
 *  - passkey-start {} then passkey { response }: signs in with a passkey, without an address
 *  Codes are emailed in Potluck's look: in the account's language for a known address, else the request's. The session
 *  is Potluck's own (newSession: its cookie, SESSION_DAYS), shared with the domain by the router. */
export function signIn(env: Env, req: Request, step: string, body: Record<string, unknown>, lang: Lang): Promise<Response | null> {
  return signInApi(accounts(env), req, {
    path: '/' + (step === 'reset-finish' ? 'reset/finish' : step),
    body,
    domain: env.COOKIE_DOMAIN,
    ip: ip(req),
    sendCode: async (purpose, to, code, known) => mailCode(env, req, to, code, purpose, known ? await emailLang(env, req, to) : lang),
    startSession: async accountId => {
      const sess = await newSession(env, req, accountId);
      await sess.stmt.run();
      return [sess.cookie];
    },
  });
}
/** POST /auth/logout: this browser's session ends, in every app of descaps.ca (descaps-common's signOut: the session
 *  rows go, and the cookie is removed for the whole domain and for this host), so another account can sign in. */
export const logout = (env: Env, req: Request): Promise<Response> => signOut(env.DB, req, env.COOKIE_DOMAIN);
/** POST /auth/logout-all: every other session of the account ends (this one stays; « My account » also offers signing
 *  out of every device, this one included). */
export async function logoutOthers(env: Env, user: User): Promise<Response> {
  await endSessions(env.DB, user.id, user.hash).run();
  return json({ ok: true });
}

// ---------- « My account »: descaps-common's page ----------

/** Where the account images are served (the mount point of accountApi + '/images'). */
export const ACCOUNT_IMAGES = '/api/account/images';
/** /api/account/…: « My account » (addresses, password, language, images, signing out of every device), descaps-common's
 *  accountApi. `path` is what follows /account ('' for the view); null when it is not one of its routes. A code for
 *  an added address is emailed in Potluck's look, in the request's language. */
export function accountPage(
  env: Env,
  req: Request,
  path: string,
  body: Record<string, unknown> | undefined,
  user: User | null,
  lang: Lang,
): Promise<Response | null> {
  return accountApi(accounts(env), req, {
    app: 'potluck',
    path,
    body,
    domain: env.COOKIE_DOMAIN,
    imageBase: ACCOUNT_IMAGES,
    ip: ip(req),
    account: user,
    sendCode: (purpose, to, code) => mailCode(env, req, to, code, purpose, lang),
    sendNotice: (to, mail) => {
      const app = appName(req, lang);
      return sendAccountMail(accounts(env), to, { ...mail, html: mailShell(app, mail.html, lang) }, app);
    },
  });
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
    env.DB.prepare('INSERT INTO device_links (hash,account_id,expires) VALUES (?,?,?)').bind(
      await sha256(DEVICE_LINK_SALT + token),
      user.id,
      Date.now() + 15 * 60000,
    ),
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
  const q = new URL(req.url).searchParams,
    param = (en: string, fr: string) => q.get(en) ?? q.get(fr);
  const back = safeReturn(param('return', 'retour'), req, env.COOKIE_DOMAIN, !!env.DEV) || fail(400, 'returnRefused');
  const silent = !!param('silent', 'silencieux');
  const user = await currentUser(env, req);
  if (user) return redirect(back, sessionCookie(user.token, SESSION_DAYS * 86400));
  // No session here: it may be on another address of the app (menu-noel…), from before it was shared.
  // Look on each one, then come back to the first to sign in.
  const here = new URL(req.url).hostname,
    tried = [...(param('tried', 'essaye') || '').split(',').filter(Boolean), here];
  const sites = (env.SITES || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const next = sites.find(s => !tried.includes(s));
  if (next && cookieDomain(req, env.COOKIE_DOMAIN)) {
    const u = new URL(`https://${next}/api/auth/share`);
    u.searchParams.set('return', back);
    u.searchParams.set('tried', tried.join(','));
    if (silent) u.searchParams.set('silent', '1');
    return redirect(u.href);
  }
  if (silent) {
    const u = new URL(back);
    u.searchParams.set('pl', '0');
    return redirect(u.href);
  }
  const first = tried[0] !== here && sites.includes(tried[0]) ? `https://${tried[0]}` : '';
  return redirect(first + '/?return=' + encodeURIComponent(back));
}
