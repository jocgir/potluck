// Logging in: email codes, personal member links and device links.
import { CODE_MINUTES, LIMITS, SESSION_DAYS, now, rid, json, fail, normEmail, validEmail, sha256, sixDigits, safeReturn, redirect, sessionCookie, cookieDomain } from './util.ts';
import { pickLang } from 'descaps-common/i18n';
import { appName, mailShell, senderOf, senderName, sendMail, throttle, type Sender } from './mail.ts';
import { mails } from './messages.ts';
import { newSession, accountByEmail, newAccount, currentUser } from './session.ts';
import type { Env, User, GroupRow, LoginCodeRow, MemberRow, DeviceLinkRow, EmailBody, CodeBody, TokenBody } from './types.ts';

export async function requestCode(env: Env, req: Request, body: EmailBody): Promise<Response> {
  const email = normEmail(body.email);
  if (!validEmail(email)) fail(400, 'invalidEmail');
  const t = Date.now();
  const prev = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first<LoginCodeRow>();
  let sent = 0, windowStart = t;
  if (prev && prev.window_start > t - 3600000) { sent = prev.sent; windowStart = prev.window_start; }
  if (prev && prev.last_sent > t - 30000) fail(429, 'codeJustSent');
  if (sent >= LIMITS.perEmailHour) fail(429, 'tooManyCodes');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'ip:' + ip, LIMITS.perIpHour, 3600000, 'tooManyCodesDevice');

  // The code goes out with the settings of one of the person's groups (its own key first).
  const groups = (await env.DB.prepare(
    'SELECT g.* FROM members m JOIN groups g ON g.id=m.group_id WHERE m.email=? AND m.active=1 ORDER BY (g.mail_key IS NULL), g.created'
  ).bind(email).all<GroupRow>()).results;
  if (!groups.length) fail(403, 'emailInNoGroup');
  let sender: Sender | null = null;
  for (const g of groups) if ((sender = await senderOf(env, g))) break;
  if (!sender) fail(403, 'noMailForYourGroups');

  const code = sixDigits();
  await env.DB.prepare(
    `INSERT INTO login_codes (email,hash,expires,tries,sent,window_start,last_sent) VALUES (?,?,?,0,?,?,?)
     ON CONFLICT(email) DO UPDATE SET hash=excluded.hash, expires=excluded.expires, tries=0,
       sent=excluded.sent, window_start=excluded.window_start, last_sent=excluded.last_sent`
  ).bind(email, await sha256(`${email}:${code}:${env.PEPPER || ''}`), t + CODE_MINUTES * 60000, sent + 1, windowStart, t).run();

  const lang = pickLang(req), app = appName(req, lang);
  const m = mails(lang).loginCode({ code: `${code.slice(0, 3)} ${code.slice(3)}`, app, host: new URL(req.url).host, minutes: CODE_MINUTES });
  const res = await sendMail(env, sender, email, m.subject, mailShell(senderName(sender, app), m.html, lang), m.text);
  return json({ ok: true, devCode: res.simulated ? code : undefined });
}
export async function verifyCode(env: Env, req: Request, body: CodeBody): Promise<Response> {
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first<LoginCodeRow>();
  if (!row || row.expires < Date.now()) return fail(400, 'codeExpired');
  if (row.tries >= 5) fail(429, 'tooManyTries');
  if (await sha256(`${email}:${code}:${env.PEPPER || ''}`) !== row.hash) {
    await env.DB.prepare('UPDATE login_codes SET tries=tries+1 WHERE email=?').bind(email).run();
    fail(400, row.tries >= 4 ? 'wrongCodeLast' : 'wrongCode');
  }
  const sess = await newSession(env, req, await accountByEmail(env, email));
  await env.DB.batch([env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email), sess.stmt]);
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}
// The salts of the link hashes stored in the database (members.link_hash, device_links.hash). They stay as they
// are: links already sent must keep working.
export const MEMBER_LINK_SALT = 'lien:', DEVICE_LINK_SALT = 'appareil:';
// A member's personal link (passed on by the organizer): logs the device in, once.
// If the device is already logged in, the member is attached to that account.
export async function useMemberLink(env: Env, req: Request, user: User | null, body: TokenBody): Promise<Response> {
  const hash = await sha256(MEMBER_LINK_SALT + String(body.token || ''));
  const m = await env.DB.prepare('SELECT * FROM members WHERE link_hash=? AND active=1').bind(hash).first<MemberRow>();
  if (!m) return fail(404, 'memberLinkUsed');
  const accountId = user ? user.id : await newAccount(env);
  const stmts = [env.DB.prepare('UPDATE members SET account_id=?, link_hash=NULL, last_seen=? WHERE id=?').bind(accountId, now(), m.id)];
  let cookie: string | undefined;
  if (!user) { const sess = await newSession(env, req, accountId); stmts.push(sess.stmt); cookie = sess.cookie; }
  await env.DB.batch(stmts);
  return json({ group: m.group_id }, 200, cookie ? { 'set-cookie': cookie } : {});
}
// "Log in another device": a one-time link, valid 15 minutes.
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

/** GET /api/auth/share?return=…[&silent=1]: another app of the domain (Pigeon) sends people here to log in.
 *  Logged in: the session cookie is set again, for the whole domain, then back to `return`.
 *  Not logged in: back with ?pl=0 when silent, otherwise the login page, which comes back here afterwards.
 *  The French route and parameters of earlier versions (/api/auth/partage?retour=…&silencieux=1&essaye=…) still work. */
export async function shareSession(env: Env, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams, param = (en: string, fr: string) => q.get(en) ?? q.get(fr);
  const back = safeReturn(param('return', 'retour'), req, env.COOKIE_DOMAIN, !!env.DEV) || fail(400, 'returnRefused');
  const silent = !!param('silent', 'silencieux');
  const user = await currentUser(env, req);
  if (user) return redirect(back, sessionCookie(user.token, SESSION_DAYS * 86400));
  // No session here: it may be on another address of the app (menu-noel…), from before it was shared.
  // Look on each one, then come back to the first to log in.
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
