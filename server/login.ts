// Logging in: email codes, personal member links and device links.
import { CODE_MINUTES, LIMITS, SESSION_DAYS, now, rid, json, fail, normEmail, validEmail, sha256, sixDigits, safeReturn, redirect, sessionCookie, cookieDomain } from './util.ts';
import { appName, esc, mailShell, senderOf, senderName, sendMail, throttle, type Sender } from './mail.ts';
import { newSession, accountByEmail, newAccount, currentUser } from './session.ts';
import type { Env, User, GroupRow, LoginCodeRow, MemberRow, DeviceLinkRow, EmailBody, CodeBody, TokenBody } from './types.ts';

export async function requestCode(env: Env, req: Request, body: EmailBody): Promise<Response> {
  const email = normEmail(body.email);
  if (!validEmail(email)) fail(400, 'Ce courriel ne semble pas valide');
  const t = Date.now();
  const prev = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first<LoginCodeRow>();
  let sent = 0, windowStart = t;
  if (prev && prev.window_start > t - 3600000) { sent = prev.sent; windowStart = prev.window_start; }
  if (prev && prev.last_sent > t - 30000) fail(429, 'Un code vient d\'être envoyé. Attends 30 secondes avant d\'en demander un autre.');
  if (sent >= LIMITS.perEmailHour) fail(429, 'Trop de codes demandés. Réessaie dans une heure.');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'ip:' + ip, LIMITS.perIpHour, 3600000, 'Trop de codes demandés depuis cet appareil. Réessaie dans une heure.');

  // Le code part avec la config d'un des groupes de la personne (sa propre clé d'abord).
  const groups = (await env.DB.prepare(
    'SELECT g.* FROM members m JOIN groups g ON g.id=m.group_id WHERE m.email=? AND m.active=1 ORDER BY (g.mail_key IS NULL), g.created'
  ).bind(email).all<GroupRow>()).results;
  if (!groups.length) fail(403, 'Ce courriel ne fait partie d\'aucun groupe. Demande une invitation à un organisateur, ou crée ton propre groupe.');
  let sender: Sender | null = null;
  for (const g of groups) if ((sender = await senderOf(env, g, appName(req)))) break;
  if (!sender) fail(403, 'Tes groupes n\'ont pas encore d\'envoi de courriels configuré. Demande à un organisateur de l\'ajouter dans Organiser → Courriels.');

  const code = sixDigits();
  await env.DB.prepare(
    `INSERT INTO login_codes (email,hash,expires,tries,sent,window_start,last_sent) VALUES (?,?,?,0,?,?,?)
     ON CONFLICT(email) DO UPDATE SET hash=excluded.hash, expires=excluded.expires, tries=0,
       sent=excluded.sent, window_start=excluded.window_start, last_sent=excluded.last_sent`
  ).bind(email, await sha256(`${email}:${code}:${env.PEPPER || ''}`), t + CODE_MINUTES * 60000, sent + 1, windowStart, t).run();

  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const app = appName(req);
  const who = senderName(sender, app);
  const res = await sendMail(env, sender, email, `Ton code de connexion : ${spaced}`,
    mailShell(who, `<p>Bonjour,</p><p>Voici ton code pour te connecter au site ${esc(app)} (${esc(new URL(req.url).host)}) :</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:6px;text-align:center;background:#f6efe6;border-radius:12px;padding:14px">${spaced}</p>
<p style="color:#7a6355;font-size:14px">Il est valide ${CODE_MINUTES} minutes. Si tu n'as rien demandé, ignore ce courriel.</p>`),
    `Ton code de connexion à ${app} : ${spaced}\nIl est valide ${CODE_MINUTES} minutes. Si tu n'as rien demandé, ignore ce courriel.`);
  return json({ ok: true, devCode: res.simulated ? code : undefined });
}
export async function verifyCode(env: Env, req: Request, body: CodeBody): Promise<Response> {
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first<LoginCodeRow>();
  if (!row || row.expires < Date.now()) return fail(400, 'Ce code est expiré. Demandes-en un nouveau.');
  if (row.tries >= 5) fail(429, 'Trop d\'essais. Demande un nouveau code.');
  if (await sha256(`${email}:${code}:${env.PEPPER || ''}`) !== row.hash) {
    await env.DB.prepare('UPDATE login_codes SET tries=tries+1 WHERE email=?').bind(email).run();
    fail(400, row.tries >= 4 ? 'Code incorrect. Demande un nouveau code.' : 'Code incorrect. Vérifie et réessaie.');
  }
  const sess = await newSession(env, req, await accountByEmail(env, email));
  await env.DB.batch([env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email), sess.stmt]);
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}
// Lien personnel d'un membre (transmis par l'organisateur) : connecte l'appareil, une seule fois.
// Si l'appareil est déjà connecté, le membre est rattaché à ce compte.
export async function useMemberLink(env: Env, req: Request, user: User | null, body: TokenBody): Promise<Response> {
  const hash = await sha256('lien:' + String(body.token || ''));
  const m = await env.DB.prepare('SELECT * FROM members WHERE link_hash=? AND active=1').bind(hash).first<MemberRow>();
  if (!m) return fail(404, 'Ce lien a déjà servi ou a été remplacé. Demande un nouveau lien à ton organisateur.');
  const accountId = user ? user.id : await newAccount(env);
  const stmts = [env.DB.prepare('UPDATE members SET account_id=?, link_hash=NULL, last_seen=? WHERE id=?').bind(accountId, now(), m.id)];
  let cookie: string | undefined;
  if (!user) { const sess = await newSession(env, req, accountId); stmts.push(sess.stmt); cookie = sess.cookie; }
  await env.DB.batch(stmts);
  return json({ group: m.group_id }, 200, cookie ? { 'set-cookie': cookie } : {});
}
// « Connecter un autre appareil » : lien à usage unique, valide 15 minutes.
export async function makeDeviceLink(env: Env, user: User): Promise<Response> {
  const token = rid(18);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM device_links WHERE account_id=? OR expires<?').bind(user.id, Date.now()),
    env.DB.prepare('INSERT INTO device_links (hash,account_id,expires) VALUES (?,?,?)').bind(await sha256('appareil:' + token), user.id, Date.now() + 15 * 60000)
  ]);
  return json({ token, minutes: 15 });
}
export async function useDeviceLink(env: Env, req: Request, body: TokenBody): Promise<Response> {
  const hash = await sha256('appareil:' + String(body.token || ''));
  const row = await env.DB.prepare('SELECT * FROM device_links WHERE hash=?').bind(hash).first<DeviceLinkRow>();
  if (!row || row.expires < Date.now()) return fail(404, 'Ce lien a expiré ou a déjà servi. Crée-en un nouveau depuis ton autre appareil.');
  const sess = await newSession(env, req, row.account_id);
  await env.DB.batch([env.DB.prepare('DELETE FROM device_links WHERE hash=?').bind(hash), sess.stmt]);
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}

/** GET /api/auth/partage?retour=…[&silencieux=1] : another app of the domain (Pigeon) sends people here to log in.
 *  Logged in: the session cookie is set again, for the whole domain, then back to `retour`.
 *  Not logged in: back with ?pl=0 when silencieux, otherwise the login page, which comes back here afterwards. */
export async function shareSession(env: Env, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const back = safeReturn(q.get('retour'), req, env.COOKIE_DOMAIN, !!env.DEV) || fail(400, 'Adresse de retour refusée');
  const user = await currentUser(env, req);
  if (user) return redirect(back, sessionCookie(user.token, SESSION_DAYS * 86400));
  // Pas de session ici : elle est peut-être sur une autre adresse de l'app (menu-noel…), d'avant le partage.
  // On la cherche sur chacune, puis on revient à la première pour se connecter.
  const here = new URL(req.url).hostname, tried = [...(q.get('essaye') || '').split(',').filter(Boolean), here];
  const sites = (env.SITES || '').split(',').map(s => s.trim()).filter(Boolean);
  const next = sites.find(s => !tried.includes(s));
  if (next && cookieDomain(req, env.COOKIE_DOMAIN)) {
    const u = new URL(`https://${next}/api/auth/partage`);
    u.searchParams.set('retour', back); u.searchParams.set('essaye', tried.join(','));
    if (q.get('silencieux')) u.searchParams.set('silencieux', '1');
    return redirect(u.href);
  }
  if (q.get('silencieux')) { const u = new URL(back); u.searchParams.set('pl', '0'); return redirect(u.href); }
  const first = tried[0] !== here && sites.includes(tried[0]) ? `https://${tried[0]}` : '';
  return redirect(first + '/?retour=' + encodeURIComponent(back));
}
