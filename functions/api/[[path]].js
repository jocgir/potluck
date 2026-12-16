// Potluck : API (Cloudflare Pages Functions + D1)
//
// Plusieurs groupes indépendants (une famille, une équipe…). Chaque groupe a ses membres,
// ses catégories et ses repas ; on ne voit que les groupes dont on est membre.
//
// Connexion sans mot de passe : on entre son courriel et on reçoit un code à 6 chiffres.
// Le code donne un jeton de session gardé dans un témoin HttpOnly, valide 180 jours.
// Pour entrer dans un groupe, il faut y avoir été invité.
//
// Courriels : chaque groupe fournit SA clé Resend et son adresse d'envoi (créer un groupe
// les demande). La clé de l'app ne sert qu'aux groupes marqués platform_mail (les nôtres),
// avec scripts/courriels-potluck.sh.
//
// Variables d'environnement :
//   CONFIG_KEY      secret qui chiffre les clés Resend des groupes   — obligatoire
//   PEPPER          sel secret ajouté au hachage des codes (secret)
//   RESEND_API_KEY  clé Resend de l'app, pour nos groupes seulement (secret)
//   MAIL_FROM       expéditeur de nos groupes, ex. « Potluck <potluck@descaps.ca> »
//   DEV=1           en local seulement : les courriels des groupes platform_mail et la
//                   clé « simule » ne partent pas ; le code est renvoyé à l'écran

const DAY = 86400000;
const SESSION_DAYS = 180;
const CODE_MINUTES = 10;
const COOKIE = 'pl_session';
const EMOJIS = ['❤️', '🤤', '😍', '🤔', '🙅'];
// 🤔 et 🙅 ne vont pas avec ❤️ 🤤 😍 : en choisir un retire les autres de l'autre camp.
const DOUBTS = ['🤔', '🙅'];
const TAGS = ['vege', 'sans-gluten', 'sans-noix', 'sans-lactose', 'epice', 'alcool'];
const THEMES = ['neutre', 'noel', 'automne', 'ete', 'printemps', 'halloween', 'fete'];
const LIMITS = { perEmailHour: 6, perIpHour: 15, perDay: 90 }; // perDay : clé de l'app seulement
// Besoins alimentaires : r = régime, a = allergie, i = intolérance (même liste que l'interface).
const DIET_KEYS = new Set(['r:vegetarien', 'r:vegane', 'r:pescetarien', 'r:sans-porc',
  'a:arachides', 'a:noix', 'a:fruits-de-mer', 'a:poisson', 'a:oeufs', 'a:lait', 'a:ble', 'a:soya', 'a:sesame', 'a:moutarde', 'a:sulfites',
  'i:lactose', 'i:gluten']);
// extra : ce qui n'est pas dans la liste, par section (r, a, i), un aliment par élément.
function cleanDiet(d) {
  const keys = [...new Set((Array.isArray(d?.keys) ? d.keys : []).filter(k => DIET_KEYS.has(k)))];
  const extra = {};
  for (const c of ['r', 'a', 'i']) {
    const list = [...new Set((Array.isArray(d?.extra?.[c]) ? d.extra[c] : []).map(x => clip(x, 40)).filter(Boolean))].slice(0, 10);
    if (list.length) extra[c] = list;
  }
  return keys.length || Object.keys(extra).length ? JSON.stringify({ keys, extra }) : null;
}
const parseDiet = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// Résumé anonyme : combien de membres actifs ont chaque besoin, sans dire qui.
const foldKey = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/s$/, '').trim();
function dietSummary(members) {
  const counts = {}, extra = {};
  for (const p of members) {
    if (!p.active) continue;
    const d = parseDiet(p.diet); if (!d) continue;
    for (const k of d.keys || []) counts[k] = (counts[k] || 0) + 1;
    for (const [c, list] of Object.entries(d.extra || {}))
      for (const label of list) { const e = extra[c + ':' + foldKey(label)] ||= { c, label, n: 0 }; e.n++; }
  }
  return { counts, extra: Object.values(extra) };
}

const DEFAULT_CATEGORIES = [
  ['Entrées', '🥗'], ['Plats principaux', '🍲'], ['Accompagnements', '🥔'], ['Salades', '🥬'],
  ['Desserts', '🍰'], ['Boissons', '🥤'], ['Autres', '🧺']
];

const now = () => new Date().toISOString();
const rid = (n = 12) => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const clip = (s, n) => (s == null ? null : String(s).trim().slice(0, n)) || null;
// Lien vers une recette : http(s) seulement ; « www.site.com/x » devient https://www.site.com/x.
function cleanUrl(s) {
  s = clip(s, 600);
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u; try { u = new URL(s); } catch { fail(400, 'Le lien de la recette n\'est pas une adresse web valide'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) fail(400, 'Le lien de la recette doit être une adresse web (https://…)');
  return u.href.slice(0, 600);
}
const normEmail = e => String(e || '').trim().toLowerCase();
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;
const theme = t => THEMES.includes(t) ? t : 'neutre';
const validDate = d => d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;

async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function sixDigits() {
  const max = 4294967296 - (4294967296 % 1000000);
  let x;
  do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= max);
  return String(x % 1000000).padStart(6, '0');
}
function readCookie(req, name) {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
const sessionCookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// ---------- courriel ----------
// Chaque groupe envoie ses courriels avec SA clé Resend (chiffrée dans la base).
// La clé de l'app (RESEND_API_KEY) ne sert qu'aux groupes marqués platform_mail (les nôtres).
// Même app, deux adresses : menu-noel.descaps.ca porte le nom « Menu de Noël ».
const appName = req => new URL(req.url).hostname.startsWith('menu-noel.') ? 'Menu de Noël' : 'Potluck';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function mailShell(title, inner) {
  return `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f6efe6;font-family:Arial,Helvetica,sans-serif;color:#2a1a12">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:18px;overflow:hidden">
<tr><td style="background:#c2410c;color:#fff;padding:22px 26px;font-size:22px;font-weight:bold">🍲 ${esc(title)}</td></tr>
<tr><td style="padding:26px;font-size:16px;line-height:1.5">${inner}</td></tr>
</table></td></tr></table></body></html>`;
}

// Chiffrement des clés Resend des groupes (AES-GCM, clé dérivée du secret CONFIG_KEY).
async function cfgKey(env) {
  if (!env.CONFIG_KEY) fail(500, 'Le secret CONFIG_KEY n\'est pas configuré.');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.CONFIG_KEY));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = u => btoa(String.fromCharCode(...u));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cfgKey(env), new TextEncoder().encode(text)));
  return b64(iv) + '.' + b64(ct);
}
async function decrypt(env, blob) {
  const [iv, ct] = blob.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await cfgKey(env), unb64(ct)));
}

// Valide « Nom <adresse> » ou « adresse » ; retourne l'adresse d'envoi complète.
function mailFrom(raw, fallbackName) {
  const s = String(raw || '').trim();
  const m = s.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]+)\s*>$/) || s.match(/^()([^<>\s]+@[^<>\s]+\.[^<>\s]+)$/);
  if (!m) fail(400, 'L\'adresse d\'envoi doit ressembler à « Nom <repas@mondomaine.ca> »');
  const name = (m[1] || fallbackName || 'Potluck').replace(/["<>]/g, '').slice(0, 60);
  return `${name} <${m[2].toLowerCase()}>`;
}
function checkResendKey(k) {
  k = String(k || '').trim();
  if (!/^re_[A-Za-z0-9_]{10,}$/.test(k)) fail(400, 'La clé Resend commence par « re_ ». Copie-la depuis resend.com → API Keys.');
  return k;
}
// L'expéditeur d'un groupe : sa propre clé, sinon celle de l'app s'il y a droit, sinon rien.
async function senderOf(env, g, app) {
  if (g.mail_key) return { key: await decrypt(env, g.mail_key), from: g.mail_from, own: true, group: g.id };
  if (g.platform_mail && env.RESEND_API_KEY)
    return { key: env.RESEND_API_KEY, from: (env.MAIL_FROM || 'Potluck <potluck@descaps.ca>').replace(/^[^<]*</, `"${g.name.replace(/["\\<>]/g, '')}" <`), group: g.id };
  if (g.platform_mail && env.DEV === '1') return { simulated: true, group: g.id };
  return null;
}
// Le nom affiché de l'expéditeur (« Famille X <repas@…> » → « Famille X »). Le bandeau du courriel
// reprend ce nom : un expéditeur qui ne correspond pas au contenu fait classer en indésirables (Outlook).
const senderName = (sender, fallback) => ((sender && sender.from || '').match(/^\s*"?([^"<]*?)"?\s*</) || [])[1] || fallback;
// replyTo : les réponses vont à une vraie personne (ex. l'organisateur qui invite), car l'adresse d'envoi ne reçoit rien.
async function sendMail(env, sender, to, subject, html, text, replyTo) {
  if (!sender) fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  if (sender.simulated || (env.DEV === '1' && sender.key === 'simule')) {
    console.log(`[courriel simulé] de ${sender.from || 'Potluck'} à ${to}${replyTo ? ` (réponse à ${replyTo})` : ''} : ${subject}\n${text}`); return { simulated: true };
  }
  // Garde-fou : la clé de l'app reste sous le palier gratuit de Resend.
  if (!sender.own) await throttle(env, 'day:app', LIMITS.perDay, DAY, 'Trop de courriels envoyés aujourd\'hui. Réessaie demain.');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${sender.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: sender.from, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) })
  });
  if (!r.ok) {
    const detail = await r.text();
    console.log('Resend', r.status, detail);
    let msg = '';
    try { msg = JSON.parse(detail).message || ''; } catch {}
    fail(422, sender.own
      ? `Resend a refusé le courriel${msg ? ' : ' + msg : ''}. Vérifie la clé et que le domaine de l'adresse d'envoi est vérifié chez Resend.`
      : 'Le courriel n\'a pas pu être envoyé. Réessaie dans un moment.');
  }
  return {};
}
// Compteur à fenêtre fixe ; lève une erreur 429 au-delà de la limite.
async function throttle(env, key, limit, windowMs, msg) {
  const t = Date.now();
  const row = await env.DB.prepare('SELECT n, start FROM throttle WHERE key=?').bind(key).first();
  if (row && row.start > t - windowMs) {
    if (row.n >= limit) fail(429, msg);
    await env.DB.prepare('UPDATE throttle SET n=n+1 WHERE key=?').bind(key).run();
  } else {
    await env.DB.prepare('INSERT INTO throttle (key,n,start) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET n=1, start=excluded.start').bind(key, t).run();
  }
}

// ---------- session ----------
async function currentUser(env, req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const hash = await sha256(token);
  const s = await env.DB.prepare('SELECT * FROM sessions WHERE hash=?').bind(hash).first();
  if (!s) return null;
  if (Date.parse(s.seen) < Date.now() - SESSION_DAYS * DAY) {
    await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(hash).run();
    return null;
  }
  const refresh = Date.parse(s.seen) < Date.now() - DAY; // prolonge la session une fois par jour
  if (refresh) await env.DB.prepare('UPDATE sessions SET seen=? WHERE hash=?').bind(now(), hash).run();
  const acc = await env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(s.account_id).first();
  if (!acc) return null;
  return { id: acc.id, email: acc.email, hash, token, refresh };
}
// Ouvre une session pour un compte : retourne l'instruction SQL et le témoin à poser.
async function newSession(env, req, accountId) {
  const token = rid(32);
  return {
    stmt: env.DB.prepare('INSERT INTO sessions (hash,account_id,created,seen,agent) VALUES (?,?,?,?,?)')
      .bind(await sha256(token), accountId, now(), now(), clip(req.headers.get('user-agent'), 200)),
    cookie: sessionCookie(token, SESSION_DAYS * 86400)
  };
}
async function accountByEmail(env, email) {
  const a = await env.DB.prepare('SELECT id FROM accounts WHERE email=?').bind(email).first();
  if (a) return a.id;
  const id = rid(9);
  await env.DB.prepare('INSERT INTO accounts (id,email,created) VALUES (?,?,?)').bind(id, email, now()).run();
  return id;
}
async function newAccount(env) {
  const id = rid(9);
  await env.DB.prepare('INSERT INTO accounts (id,created) VALUES (?,?)').bind(id, now()).run();
  return id;
}
// Un membre appartient à un compte par son lien personnel (account_id) ou par son courriel confirmé.
const MINE = '(m.account_id=?1 OR (m.email IS NOT NULL AND m.email=?2))';
async function membership(env, user, groupId) {
  const m = await env.DB.prepare(`SELECT m.* FROM members m WHERE m.group_id=?3 AND m.active=1 AND ${MINE} ORDER BY (m.account_id=?1) DESC LIMIT 1`)
    .bind(user.id, user.email, groupId).first();
  if (!m) fail(403, 'Tu ne fais pas partie de ce groupe. Demande une invitation à son organisateur.');
  const g = await env.DB.prepare('SELECT * FROM groups WHERE id=?').bind(groupId).first();
  if (!g) fail(404, 'Ce groupe n\'existe plus');
  if (!m.last_seen || Date.parse(m.last_seen) < Date.now() - 3600000)
    await env.DB.prepare('UPDATE members SET last_seen=? WHERE id=?').bind(now(), m.id).run();
  return { m, g, user };
}
const needAdmin = m => { if (!m.is_admin) fail(403, 'Réservé aux organisateurs du groupe'); };
// Repas : le groupe en a des organisateurs (is_admin) ; chaque repas a aussi les siens (event_owners).
const ownedIds = async (env, memberId) =>
  new Set((await env.DB.prepare('SELECT event_id FROM event_owners WHERE member_id=?').bind(memberId).all()).results.map(r => r.event_id));
const eventOwners = async (env, eventId) =>
  (await env.DB.prepare('SELECT member_id FROM event_owners WHERE event_id=?').bind(eventId).all()).results.map(r => r.member_id);
const isChild = async (env, memberId) => !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? LIMIT 1').bind(memberId).first());
// Peut créer un repas : un membre qui se connecte et qui n'est pas un enfant (sans parent responsable).
async function canCreate(env, m) {
  return !!m.is_admin || (!!(m.email || m.account_id) && !(await isChild(env, m.id)));
}
async function needManage(env, ctx, ev) {
  if (ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  fail(403, 'Réservé aux organisateurs de ce repas');
}
const manages = async (env, ctx, ev) => !!ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id);

// ---------- connexion ----------
async function requestCode(env, req, body) {
  const email = normEmail(body.email);
  if (!validEmail(email)) fail(400, 'Ce courriel ne semble pas valide');
  const t = Date.now();
  const prev = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first();
  let sent = 0, windowStart = t;
  if (prev && prev.window_start > t - 3600000) { sent = prev.sent; windowStart = prev.window_start; }
  if (prev && prev.last_sent > t - 30000) fail(429, 'Un code vient d\'être envoyé. Attends 30 secondes avant d\'en demander un autre.');
  if (sent >= LIMITS.perEmailHour) fail(429, 'Trop de codes demandés. Réessaie dans une heure.');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'ip:' + ip, LIMITS.perIpHour, 3600000, 'Trop de codes demandés depuis cet appareil. Réessaie dans une heure.');

  // Le code part avec la config d'un des groupes de la personne (sa propre clé d'abord).
  const groups = (await env.DB.prepare(
    'SELECT g.* FROM members m JOIN groups g ON g.id=m.group_id WHERE m.email=? AND m.active=1 ORDER BY (g.mail_key IS NULL), g.created'
  ).bind(email).all()).results;
  if (!groups.length) fail(403, 'Ce courriel ne fait partie d\'aucun groupe. Demande une invitation à un organisateur, ou crée ton propre groupe.');
  let sender = null;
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

async function verifyCode(env, req, body) {
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first();
  if (!row || row.expires < Date.now()) fail(400, 'Ce code est expiré. Demandes-en un nouveau.');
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
async function useMemberLink(env, req, user, body) {
  const hash = await sha256('lien:' + String(body.token || ''));
  const m = await env.DB.prepare('SELECT * FROM members WHERE link_hash=? AND active=1').bind(hash).first();
  if (!m) fail(404, 'Ce lien a déjà servi ou a été remplacé. Demande un nouveau lien à ton organisateur.');
  const accountId = user ? user.id : await newAccount(env);
  const stmts = [env.DB.prepare('UPDATE members SET account_id=?, link_hash=NULL, last_seen=? WHERE id=?').bind(accountId, now(), m.id)];
  let cookie;
  if (!user) { const sess = await newSession(env, req, accountId); stmts.push(sess.stmt); cookie = sess.cookie; }
  await env.DB.batch(stmts);
  return json({ group: m.group_id }, 200, cookie ? { 'set-cookie': cookie } : {});
}
// « Connecter un autre appareil » : lien à usage unique, valide 15 minutes.
async function makeDeviceLink(env, user) {
  const token = rid(18);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM device_links WHERE account_id=? OR expires<?').bind(user.id, Date.now()),
    env.DB.prepare('INSERT INTO device_links (hash,account_id,expires) VALUES (?,?,?)').bind(await sha256('appareil:' + token), user.id, Date.now() + 15 * 60000)
  ]);
  return json({ token, minutes: 15 });
}
async function useDeviceLink(env, req, body) {
  const hash = await sha256('appareil:' + String(body.token || ''));
  const row = await env.DB.prepare('SELECT * FROM device_links WHERE hash=?').bind(hash).first();
  if (!row || row.expires < Date.now()) fail(404, 'Ce lien a expiré ou a déjà servi. Crée-en un nouveau depuis ton autre appareil.');
  const sess = await newSession(env, req, row.account_id);
  await env.DB.batch([env.DB.prepare('DELETE FROM device_links WHERE hash=?').bind(hash), sess.stmt]);
  return json({ ok: true }, 200, { 'set-cookie': sess.cookie });
}

// ---------- groupes ----------
async function myGroups(env, user) {
  const r = await env.DB.prepare(
    `SELECT g.id, g.name, m.id AS member_id, m.name AS member_name, m.is_admin,
       (SELECT COUNT(*) FROM members x WHERE x.group_id=g.id AND x.active=1) AS members,
       (SELECT json_object('id', e.id, 'title', e.title, 'date', e.date, 'theme', e.theme) FROM events e
         WHERE e.group_id=g.id ORDER BY COALESCE(e.date, e.created) DESC LIMIT 1) AS latest
     FROM members m JOIN groups g ON g.id=m.group_id WHERE m.active=1 AND ${MINE} GROUP BY g.id ORDER BY g.name COLLATE NOCASE`
  ).bind(user.id, user.email).all();
  const out = [];
  for (const x of r.results) {
    let latest = x.latest ? JSON.parse(x.latest) : null;
    if (!x.is_admin) {
      const evs = (await env.DB.prepare('SELECT id, title, date, theme, audience, confidential FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC').bind(x.id).all()).results;
      const ctx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
      const v = (await visibleEvents(env, ctx, evs, await familyMap(env, x.id)))[0];
      latest = v ? { id: v.id, title: v.title, date: v.date, theme: v.theme } : null;
    }
    out.push({ ...x, admin: !!x.is_admin, latest });
  }
  return out;
}
// Mes repas : à venir (ou sans date, créés récemment), où je suis invité (moi ou un de mes enfants) ou organisateur.
async function myMeals(env, groups) {
  const today = new Date().toISOString().slice(0, 10), recent = new Date(Date.now() - 60 * 864e5).toISOString();
  const out = [];
  for (const x of groups) {
    const evs = (await env.DB.prepare('SELECT id, title, date, theme, audience, confidential, created FROM events WHERE group_id=? AND (date >= ? OR (date IS NULL AND created >= ?)) ORDER BY COALESCE(date, created)')
      .bind(x.id, today, recent).all()).results;
    if (!evs.length) continue;
    const ctx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
    const fam = await familyMap(env, x.id), owned = await ownedIds(env, x.member_id);
    const invited = await invitedFilter(env, ctx, fam);
    const seen = new Set(evs.filter(invited).map(e => e.id));
    const att = Object.fromEntries((await env.DB.prepare(`SELECT event_id, status FROM attendance WHERE member_id=? AND event_id IN (${evs.map(() => '?').join(',')})`)
      .bind(x.member_id, ...evs.map(e => e.id)).all()).results.map(r => [r.event_id, r.status]));
    for (const e of evs) if (seen.has(e.id) || owned.has(e.id))
      out.push({ group: x.id, groupName: x.name, id: e.id, title: e.title, date: e.date, theme: e.theme, owner: owned.has(e.id), status: att[e.id] || null });
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}

// Étape 1 : le créateur donne son groupe, son courriel et SA config Resend ; on lui envoie
// un code avec cette config, ce qui confirme à la fois son courriel et que la clé fonctionne.
async function createRequest(env, req, body) {
  const email = normEmail(body.email);
  if (!validEmail(email)) fail(400, 'Ce courriel ne semble pas valide');
  const name = clip(body.name, 80), memberName = clip(body.memberName, 60), title = clip(body.title, 80);
  if (!name) fail(400, 'Donne un nom à ton groupe');
  if (!memberName) fail(400, 'Indique ton nom');
  if (!title) fail(400, 'Donne un titre à ton premier repas');
  const simulated = env.DEV === '1' && String(body.resendKey || '').trim() === 'simule';
  const key = simulated ? 'simule' : checkResendKey(body.resendKey);
  const from = mailFrom(body.mailFrom, name);
  const t = Date.now();
  const prev = await env.DB.prepare('SELECT last_sent FROM pending_groups WHERE email=?').bind(email).first();
  if (prev && prev.last_sent > t - 30000) fail(429, 'Un code vient d\'être envoyé. Attends 30 secondes avant d\'en demander un autre.');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'ip:' + ip, LIMITS.perIpHour, 3600000, 'Trop de codes demandés depuis cet appareil. Réessaie dans une heure.');

  const code = sixDigits(), spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const res = await sendMail(env, { key, from, own: true }, email, `Ton code pour créer « ${name} » : ${spaced}`,
    mailShell(name, `<p>Bonjour ${esc(memberName)},</p><p>Voici ton code pour créer le groupe « ${esc(name)} » :</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:6px;text-align:center;background:#f6efe6;border-radius:12px;padding:14px">${spaced}</p>
<p style="color:#7a6355;font-size:14px">Ce courriel est parti avec ta propre configuration Resend : elle fonctionne. Le code est valide ${CODE_MINUTES} minutes.</p>`),
    `Ton code pour créer « ${name} » : ${spaced}\nIl est valide ${CODE_MINUTES} minutes.`);
  const payload = JSON.stringify({ name, memberName, title, theme: theme(body.theme), date: validDate(body.date), place: clip(body.place, 120), from, key: await encrypt(env, key) });
  await env.DB.prepare(
    `INSERT INTO pending_groups (email,payload,hash,expires,tries,last_sent) VALUES (?,?,?,?,0,?)
     ON CONFLICT(email) DO UPDATE SET payload=excluded.payload, hash=excluded.hash, expires=excluded.expires, tries=0, last_sent=excluded.last_sent`
  ).bind(email, payload, await sha256(`create:${email}:${code}:${env.PEPPER || ''}`), t + CODE_MINUTES * 60000, t).run();
  return json({ ok: true, devCode: res.simulated ? code : undefined });
}

// Étape 2 : le bon code crée le groupe, son créateur (organisateur), son premier repas,
// les catégories de départ, et connecte l'appareil.
async function createVerify(env, req, body) {
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM pending_groups WHERE email=?').bind(email).first();
  if (!row || row.expires < Date.now()) fail(400, 'Ce code est expiré. Recommence la création.');
  if (row.tries >= 5) fail(429, 'Trop d\'essais. Recommence la création.');
  if (await sha256(`create:${email}:${code}:${env.PEPPER || ''}`) !== row.hash) {
    await env.DB.prepare('UPDATE pending_groups SET tries=tries+1 WHERE email=?').bind(email).run();
    fail(400, 'Code incorrect. Vérifie et réessaie.');
  }
  const p = JSON.parse(row.payload);
  const accountId = await accountByEmail(env, email);
  const sess = await newSession(env, req, accountId);
  const g = rid(9), m = rid(9), e = rid(9), t = now();
  const stmts = [
    env.DB.prepare('DELETE FROM pending_groups WHERE email=?').bind(email),
    env.DB.prepare('INSERT INTO groups (id,name,created,created_by,mail_key,mail_from) VALUES (?,?,?,?,?,?)').bind(g, p.name, t, accountId, p.key, p.from),
    env.DB.prepare('INSERT INTO members (id,group_id,name,email,account_id,is_admin,active,created,last_seen) VALUES (?,?,?,?,?,1,1,?,?)').bind(m, g, p.memberName, email, accountId, t, t),
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,created) VALUES (?,?,?,?,?,?,?)').bind(e, g, p.title, p.theme, p.date, p.place, t),
    sess.stmt
  ];
  DEFAULT_CATEGORIES.forEach(([n, em], i) =>
    stmts.push(env.DB.prepare('INSERT INTO categories (id,group_id,name,emoji,pos) VALUES (?,?,?,?,?)').bind(rid(6), g, n, em, i)));
  await env.DB.batch(stmts);
  return json({ id: g }, 200, { 'set-cookie': sess.cookie });
}

// Groupe sans courriels : créé tout de suite ; on y entre par les liens personnels.
async function createLinkGroup(env, req, user, body) {
  const name = clip(body.name, 80), memberName = clip(body.memberName, 60), title = clip(body.title, 80);
  if (!name) fail(400, 'Donne un nom à ton groupe');
  if (!memberName) fail(400, 'Indique ton nom');
  if (!title) fail(400, 'Donne un titre à ton premier repas');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'creer:' + ip, 10, 3600000, 'Trop de groupes créés depuis cet appareil. Réessaie dans une heure.');
  const accountId = user ? user.id : await newAccount(env);
  const g = rid(9), m = rid(9), e = rid(9), t = now();
  const stmts = [
    env.DB.prepare('INSERT INTO groups (id,name,created,created_by) VALUES (?,?,?,?)').bind(g, name, t, accountId),
    env.DB.prepare('INSERT INTO members (id,group_id,name,account_id,is_admin,active,created,last_seen) VALUES (?,?,?,?,1,1,?,?)').bind(m, g, memberName, accountId, t, t),
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,created) VALUES (?,?,?,?,?,?,?)')
      .bind(e, g, title, theme(body.theme), validDate(body.date), clip(body.place, 120), t)
  ];
  DEFAULT_CATEGORIES.forEach(([n, em], i) =>
    stmts.push(env.DB.prepare('INSERT INTO categories (id,group_id,name,emoji,pos) VALUES (?,?,?,?,?)').bind(rid(6), g, n, em, i)));
  let cookie;
  if (!user) { const sess = await newSession(env, req, accountId); stmts.push(sess.stmt); cookie = sess.cookie; }
  await env.DB.batch(stmts);
  return json({ id: g }, 200, cookie ? { 'set-cookie': cookie } : {});
}

async function loadState(env, ctx, eventId) {
  const { m, g } = ctx;
  const fam = await familyMap(env, g.id);
  const allEvents = (await env.DB.prepare('SELECT * FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC').bind(g.id).all()).results;
  const events = await visibleEvents(env, ctx, allEvents, fam);
  if (!events.length) fail(404, 'Aucun repas de ce groupe ne t\'est destiné pour l\'instant.');
  const ev = events.find(e => e.id === eventId) || events[0];
  const [cats, members, dishes, reacts, guards, fams, att] = await Promise.all([
    env.DB.prepare('SELECT * FROM categories WHERE group_id=? ORDER BY pos, name').bind(g.id).all(),
    env.DB.prepare('SELECT m.*, (SELECT COUNT(*) FROM dishes d WHERE d.member_id=m.id) AS used FROM members m WHERE m.group_id=? ORDER BY m.name COLLATE NOCASE').bind(g.id).all(),
    env.DB.prepare('SELECT * FROM dishes WHERE event_id=? ORDER BY created').bind(ev.id).all(),
    env.DB.prepare('SELECT r.dish_id, r.member_id, r.emoji FROM reactions r JOIN dishes d ON d.id=r.dish_id WHERE d.event_id=?').bind(ev.id).all(),
    env.DB.prepare('SELECT x.child_id, x.parent_id FROM guardians x JOIN members c ON c.id=x.child_id WHERE c.group_id=?').bind(g.id).all(),
    env.DB.prepare('SELECT * FROM families WHERE group_id=? ORDER BY pos, name').bind(g.id).all(),
    env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?').bind(ev.id).all()
  ]);
  const owners = await eventOwners(env, ev.id), owned = await ownedIds(env, m.id);
  const manage = !!m.is_admin || owners.includes(m.id);
  const kidIds = new Set(guards.results.map(x => x.child_id));
  // Qui a apporté un plat était là (sauf réponse contraire). Pour un repas passé, sa liste dit qui était là
  // (avec ceux qui ont apporté un plat ou répondu) ; pour un repas à venir, c'est la liste d'invités.
  const cooks = new Set(dishes.results.map(d => d.member_id));
  const said = Object.fromEntries(att.results.map(r => [r.member_id, r.status]));
  const past = isPast(ev);
  const guests = members.results.filter(p => cooks.has(p.id) || (past ? !!said[p.id] || inPastList(ev, p, fam) : isGuest(ev, p, fam))).map(p => p.id);
  const attendance = Object.fromEntries(guests.filter(id => said[id] || cooks.has(id) || past).map(id => [id, said[id] || 'oui']));
  const implied = guests.filter(id => !said[id] && (cooks.has(id) || past));
  const coming = members.results.filter(p => guests.includes(p.id) && attendance[p.id] !== 'non');
  const parentsOf = {};
  for (const x of guards.results) (parentsOf[x.child_id] ||= []).push(x.parent_id);
  const children = members.results.filter(p => p.active && (parentsOf[p.id] || []).includes(m.id))
    .map(p => ({ id: p.id, name: p.name, diet: parseDiet(p.diet) }));
  const byDish = {};
  for (const r of reacts.results) {
    const e = (byDish[r.dish_id] ||= {})[r.emoji] ||= { n: 0, mine: false };
    e.n++; if (r.member_id === m.id) e.mine = true;
  }
  return {
    group: {
      id: g.id, name: g.name,
      ...(m.is_admin ? { mail: { own: !!g.mail_key, from: g.mail_from, platform: !!g.platform_mail && !!(env.RESEND_API_KEY || env.DEV === '1') } } : {}),
      canMail: !!(g.mail_key || (g.platform_mail && (env.RESEND_API_KEY || env.DEV === '1')))
    },
    me: { id: m.id, name: m.name, email: m.email, admin: !!m.is_admin, manage, canCreate: !!m.is_admin || (!!(m.email || m.account_id) && !kidIds.has(m.id)), diet: parseDiet(m.diet), children },
    needs: dietSummary(coming),
    families: fams.results.map(f => ({ id: f.id, name: f.name, members: Object.keys(fam).filter(id => fam[id].includes(f.id)) })),
    guests, attendance, implied, past,
    account: { email: ctx.user.email },
    event: { ...ev, audience: manage ? parseAud(ev.audience) : undefined, forWho: audienceText(parseAud(ev.audience), fams.results), owners },
    events: events.map(e => ({ ...e, audience: undefined, invited: isInvited(e, m.id, fam), restricted: !!e.audience, mine: owned.has(e.id) })),
    categories: cats.results,
    members: members.results.map(p => ({
      id: p.id, name: p.name + (p.in_memory ? ' 🕊️' : ''), active: !!p.active,
      avatar: p.avatar && !p.avatar.startsWith('data:') ? p.avatar : null, photo: p.avatar?.startsWith('data:') ? p.avatar_v || '1' : null, canLogin: !!p.email, memory: !!p.in_memory, parents: parentsOf[p.id] || [],
      canOwn: !!p.active && !!(p.email || p.account_id) && !kidIds.has(p.id),
      ...(m.is_admin ? { email: p.email, admin: !!p.is_admin, invited: p.invited, lastSeen: p.last_seen, linked: !!p.account_id, linkPending: !!p.link_hash, used: p.used,
        // Les organisateurs gèrent les besoins de ceux qui ne se connectent pas (ex. les enfants).
        ...(!p.email && !p.account_id ? { diet: parseDiet(p.diet) } : {}) } : {})
    })),
    dishes: dishes.results.map(d => ({ ...d, reactions: byDish[d.id] || {} }))
  };
}

async function history(env, ctx) {
  const r = await env.DB.prepare(
    'SELECT id, event_id, member_id, category_id, real_name, fancy, note, tags, url FROM dishes WHERE group_id=? ORDER BY created'
  ).bind(ctx.g.id).all();
  const evs = (await env.DB.prepare('SELECT id, audience, confidential FROM events WHERE group_id=?').bind(ctx.g.id).all()).results;
  const ok = new Set((await visibleEvents(env, ctx, evs, await familyMap(env, ctx.g.id))).map(e => e.id));
  return json({ dishes: r.results.filter(d => ok.has(d.event_id)) });
}

// ---------- plats ----------
function dishFields(body) {
  const d = {
    category_id: clip(body.category_id, 40),
    real_name: clip(body.real_name, 160),
    fancy: clip(body.fancy, 400),
    note: clip(body.note, 400),
    url: cleanUrl(body.url),
    tags: (Array.isArray(body.tags) ? body.tags : []).filter(t => TAGS.includes(t)).join(',') || null
  };
  if (!d.real_name && !d.fancy) fail(400, 'Donne au moins un nom à ton plat');
  return d;
}
async function eventOf(env, ctx, id, forEdit) {
  const ev = await env.DB.prepare('SELECT * FROM events WHERE id=? AND group_id=?').bind(id, ctx.g.id).first();
  if (!ev) fail(404, 'Ce repas n\'existe pas');
  if (!ctx.m.is_admin && ev.confidential && !(await visibleEvents(env, ctx, [ev], await familyMap(env, ctx.g.id))).length) fail(404, 'Ce repas n\'existe pas');
  if (forEdit && ev.locked && !(await manages(env, ctx, ev))) fail(403, 'Ce repas est verrouillé. Demande à un organisateur.');
  return ev;
}
async function checkCategory(env, ctx, id) {
  if (id && !(await env.DB.prepare('SELECT id FROM categories WHERE id=? AND group_id=?').bind(id, ctx.g.id).first())) fail(400, 'Catégorie inconnue');
}
const isGuardian = async (env, parentId, childId) =>
  !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? AND parent_id=?').bind(childId, parentId).first());
// Agir au nom d'un membre : soi-même, un organisateur, ou un parent responsable de cet enfant.
async function needActFor(env, ctx, memberId, ev) {
  if (memberId === ctx.m.id || ctx.m.is_admin) return;
  if (ev && (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  if (!(await isGuardian(env, ctx.m.id, memberId))) fail(403, 'Tu peux seulement gérer tes plats et ceux des enfants dont tu es responsable');
}
// ---------- invités d'un repas ----------
// audience : NULL = tout le groupe ; sinon { all, families: [], add: [], remove: [] }.
const parseAud = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
function cleanAudience(a) {
  if (!a || typeof a !== 'object') return null;
  const ids = x => [...new Set((Array.isArray(x) ? x : []).map(String))].slice(0, 300);
  const r = { all: !!a.all, families: ids(a.families), add: ids(a.add), remove: ids(a.remove) };
  if (r.all && !r.remove.length) return null;
  if (!r.all && !r.families.length && !r.add.length) fail(400, 'Choisis au moins une famille ou une personne à inviter');
  return JSON.stringify(r);
}
async function familyMap(env, groupId) {
  const rows = (await env.DB.prepare('SELECT mf.member_id, mf.family_id FROM member_families mf JOIN families f ON f.id=mf.family_id WHERE f.group_id=?').bind(groupId).all()).results;
  const map = {};
  for (const r of rows) (map[r.member_id] ||= []).push(r.family_id);
  return map;
}
// « Famille Tremblay », « Famille Gagnon + 2 personnes » ; null = tout le groupe.
function audienceText(a, families) {
  if (!a) return null;
  if (!a.all && !a.families.length) return `${a.add.length} personne${a.add.length > 1 ? 's' : ''}`;
  const names = a.all ? ['Tout le groupe'] : a.families.map(id => families.find(f => f.id === id)?.name).filter(Boolean);
  const plus = a.add.length, minus = a.remove.length;
  return (names.join(' et ') || 'Quelques personnes') + (plus ? ` + ${plus} personne${plus > 1 ? 's' : ''}` : '') + (minus ? ` (sauf ${minus})` : '');
}
const isPast = ev => !!ev.date && ev.date < new Date().toISOString().slice(0, 10);
// Un ancien membre (pas « en mémoire ») peut être ajouté nommément à un repas.
function isGuest(ev, p, fam) {
  if (p.active) return isInvited(ev, p.id, fam);
  const a = parseAud(ev.audience);
  return !p.in_memory && !!a && a.add.includes(p.id);
}
// Sur la liste d'un repas passé : nommément (même un ancien membre ou un membre en mémoire), ou par sa famille.
function inPastList(ev, p, fam) {
  const a = parseAud(ev.audience);
  if (a && a.add.includes(p.id)) return true;
  return !!p.active && !p.in_memory && isInvited(ev, p.id, fam);
}
// Avant de changer les familles ou les membres, on fige la liste des repas passés qui en dépendent :
// un bébé ou un nouveau conjoint ne doit pas apparaître dans les repas d'avant son arrivée.
async function freezePast(env, ctx) {
  const today = new Date().toISOString().slice(0, 10);
  const evs = (await env.DB.prepare('SELECT id, audience FROM events WHERE group_id=? AND date IS NOT NULL AND date < ?').bind(ctx.g.id, today).all()).results
    .filter(e => { const a = parseAud(e.audience); return !a || a.all || a.families.length; });
  if (!evs.length) return;
  const members = (await env.DB.prepare('SELECT id, active, in_memory FROM members WHERE group_id=?').bind(ctx.g.id).all()).results;
  const fam = await familyMap(env, ctx.g.id);
  const stmts = [];
  for (const e of evs) {
    const ids = members.filter(p => inPastList(e, p, fam)).map(p => p.id);
    if (ids.length) stmts.push(env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(JSON.stringify({ all: false, families: [], add: ids, remove: [] }), e.id));
  }
  if (stmts.length) await env.DB.batch(stmts);
}
// Les organisateurs d'un repas (✏️ dans Ce repas), enregistrés à part.
async function setOwners(env, ctx, eventId, body) {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const owners = await cleanOwners(env, ctx, body.owners);
  await env.DB.batch([env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(ev.id),
    ...owners.map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(ev.id, o))]);
  return json({ ok: true });
}
// Les présents d'un repas passé (✏️ dans Ce repas) : la liste devient exactement ces personnes.
// Décocher quelqu'un qui a apporté un plat le note absent (son plat reste).
async function setPresents(env, ctx, eventId, body) {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  if (!isPast(ev)) fail(400, 'Ce repas n\'est pas encore passé');
  const known = new Set((await env.DB.prepare('SELECT id FROM members WHERE group_id=?').bind(ctx.g.id).all()).results.map(r => r.id));
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].filter(id => known.has(id));
  if (!ids.length) fail(400, 'Coche au moins une personne');
  const on = new Set(ids), t = now();
  const cooks = (await env.DB.prepare('SELECT DISTINCT member_id FROM dishes WHERE event_id=?').bind(ev.id).all()).results.map(r => r.member_id);
  const said = (await env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?').bind(ev.id).all()).results;
  const stmts = [env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(JSON.stringify({ all: false, families: [], add: ids, remove: [] }), ev.id)];
  for (const r of said) if (!on.has(r.member_id) || r.status !== 'oui')
    stmts.push(env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, r.member_id));
  for (const id of cooks) if (!on.has(id))
    stmts.push(env.DB.prepare("INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,'non',?)").bind(ev.id, id, t));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
function isInvited(ev, memberId, fam) {
  const a = parseAud(ev.audience);
  if (!a) return true;
  if (a.remove.includes(memberId)) return false;
  return a.all || a.add.includes(memberId) || (fam[memberId] || []).some(f => a.families.includes(f));
}
// Invité à ce repas : moi ou un de mes enfants.
async function invitedFilter(env, ctx, fam) {
  const kids = (await env.DB.prepare('SELECT child_id FROM guardians WHERE parent_id=?').bind(ctx.m.id).all()).results.map(r => r.child_id);
  const ids = [ctx.m.id, ...kids], q = ids.map(() => '?').join(',');
  // Qui était à un repas (présent ou un plat apporté) le voit aussi, même s'il n'était pas sur la liste d'invités.
  const was = new Set((await env.DB.prepare(`SELECT event_id FROM attendance WHERE member_id IN (${q}) AND status<>'non' UNION SELECT event_id FROM dishes WHERE member_id IN (${q})`)
    .bind(...ids, ...ids).all()).results.map(r => r.event_id));
  return e => was.has(e.id) || ids.some(id => isInvited(e, id, fam));
}
// Un organisateur du groupe voit tous les repas. Les autres voient les repas non confidentiels,
// et les repas confidentiels où eux (ou un de leurs enfants) sont invités, ou qu'ils organisent.
async function visibleEvents(env, ctx, events, fam) {
  if (ctx.m.is_admin || !events.some(e => e.confidential)) return events;
  const invited = await invitedFilter(env, ctx, fam), owned = await ownedIds(env, ctx.m.id);
  return events.filter(e => !e.confidential || owned.has(e.id) || invited(e));
}
async function memberOf(env, ctx, id) {
  const p = await env.DB.prepare('SELECT * FROM members WHERE id=? AND group_id=?').bind(id, ctx.g.id).first();
  if (!p) fail(404, 'Membre introuvable');
  return p;
}
async function createDish(env, ctx, body) {
  const ev = await eventOf(env, ctx, body.event_id, true);
  const d = dishFields(body);
  await checkCategory(env, ctx, d.category_id);
  let member = ctx.m.id;
  if (body.member_id && body.member_id !== ctx.m.id) { member = (await memberOf(env, ctx, body.member_id)).id; await needActFor(env, ctx, member, ev); }
  if (!(await manages(env, ctx, ev)) && !isGuest(ev, await memberOf(env, ctx, member), await familyMap(env, ctx.g.id)))
    fail(403, 'Ce repas est réservé à ses invités');
  const id = rid(9);
  await env.DB.prepare(
    'INSERT INTO dishes (id,group_id,event_id,member_id,category_id,real_name,fancy,note,tags,url,created,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, ctx.g.id, ev.id, member, d.category_id, d.real_name, d.fancy, d.note, d.tags, d.url, now(), ctx.m.id).run();
  return json({ id });
}
// Un repas passé reste modifiable plat par plat (pour préciser ce que c'était), même verrouillé,
// mais on n'y retire pas de plat.
async function editableDish(env, ctx, id, keepPast) {
  const d = await env.DB.prepare('SELECT * FROM dishes WHERE id=? AND group_id=?').bind(id, ctx.g.id).first();
  if (!d) fail(404, 'Ce plat n\'existe plus');
  d.ev = await eventOf(env, ctx, d.event_id, !(keepPast && isPast(await eventOf(env, ctx, d.event_id))));
  await needActFor(env, ctx, d.member_id, d.ev);
  return d;
}
async function updateDish(env, ctx, id, body) {
  const old = await editableDish(env, ctx, id, true);
  const d = dishFields(body);
  await checkCategory(env, ctx, d.category_id);
  let member = old.member_id;
  if (body.member_id && body.member_id !== old.member_id) { member = (await memberOf(env, ctx, body.member_id)).id; await needActFor(env, ctx, member, old.ev); }
  await env.DB.prepare('UPDATE dishes SET category_id=?, real_name=?, fancy=?, note=?, tags=?, url=?, member_id=?, updated=?, updated_by=? WHERE id=?')
    .bind(d.category_id, d.real_name, d.fancy, d.note, d.tags, d.url, member, now(), ctx.m.id, id).run();
  return json({ ok: true });
}
async function deleteDish(env, ctx, id) {
  await editableDish(env, ctx, id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reactions WHERE dish_id=?').bind(id),
    env.DB.prepare('DELETE FROM dishes WHERE id=?').bind(id)
  ]);
  return json({ ok: true });
}
async function react(env, ctx, id, body) {
  if (!EMOJIS.includes(body.emoji)) fail(400, 'Réaction inconnue');
  if (!(await env.DB.prepare('SELECT id FROM dishes WHERE id=? AND group_id=?').bind(id, ctx.g.id).first())) fail(404, 'Ce plat n\'existe plus');
  const r = await env.DB.prepare('DELETE FROM reactions WHERE dish_id=? AND member_id=? AND emoji=?').bind(id, ctx.m.id, body.emoji).run();
  if (!r.meta.changes) {
    const other = EMOJIS.filter(e => DOUBTS.includes(e) !== DOUBTS.includes(body.emoji) || (DOUBTS.includes(e) && e !== body.emoji));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reactions WHERE dish_id=? AND member_id=? AND emoji IN (${other.map(() => '?').join(',')})`).bind(id, ctx.m.id, ...other),
      env.DB.prepare('INSERT INTO reactions (dish_id,member_id,emoji) VALUES (?,?,?)').bind(id, ctx.m.id, body.emoji)
    ]);
  }
  return json({ ok: true });
}

// ---------- membres ----------
// Ceux qui ne sont jamais venus : membres actifs avec courriel, sans connexion ni lien utilisé.
const notYetSQL = "SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL AND last_seen IS NULL AND account_id IS NULL ORDER BY name COLLATE NOCASE";
async function inviteAll(env, req, ctx) {
  needAdmin(ctx.m);
  if (!(await senderOf(env, ctx.g, appName(req)))) fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  const list = (await env.DB.prepare(notYetSQL).bind(ctx.g.id).all()).results.slice(0, 40);
  const sent = [], failed = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600)); // Resend accepte environ 2 envois par seconde
    try { await sendInvite(env, req, ctx, p); sent.push(p.name); } catch (e) { failed.push(p.name); }
  }
  return json({ sent, failed });
}
async function sendInvite(env, req, ctx, p) {
  if (!p.email) fail(400, 'Ce membre n\'a pas de courriel');
  const sender = await senderOf(env, ctx.g, appName(req));
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}`;
  const ev = await env.DB.prepare('SELECT title FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC LIMIT 1').bind(ctx.g.id).first();
  const what = ev ? `« ${ev.title} »` : 'le prochain repas';
  await sendMail(env, sender, p.email, `${ctx.m.name} t'invite : ${ev ? ev.title : ctx.g.name}`,
    mailShell(ctx.g.name, `<p>Bonjour ${esc(p.name)},</p>
<p>${esc(ctx.m.name)} t'invite à dire ce que tu apportes pour ${esc(what)}, et à voir ce que les autres préparent.</p>
<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Voir le menu</a></p>
<p style="color:#7a6355;font-size:14px">Pour te connecter, entre ton courriel (${esc(p.email)}) : tu recevras un code à 6 chiffres. Pas de mot de passe.</p>${ctx.m.email ? `<p style="color:#7a6355;font-size:14px">Une question ? Réponds simplement à ce courriel : ${esc(ctx.m.name)} le recevra.</p>` : ''}`),
    `Bonjour ${p.name},\n\n${ctx.m.name} t'invite à dire ce que tu apportes pour ${what} : ${url}\nConnecte-toi avec ton courriel (${p.email}) : tu recevras un code à 6 chiffres.${ctx.m.email ? `\nUne question ? Réponds à ce courriel : ${ctx.m.name} le recevra.` : ''}`,
    ctx.m.email || undefined);
  await env.DB.prepare('UPDATE members SET invited=? WHERE id=?').bind(now(), p.id).run();
}
async function makeMemberLink(env, ctx, id) {
  needAdmin(ctx.m);
  const p = await memberOf(env, ctx, id);
  if (!p.active) fail(400, 'Ce membre est inactif');
  const token = rid(18);
  await env.DB.prepare('UPDATE members SET link_hash=?, link_created=? WHERE id=?').bind(await sha256('lien:' + token), now(), p.id).run();
  return json({ token });
}

async function memberFields(env, ctx, body, id) {
  const name = clip(body.name, 60);
  if (!name) fail(400, 'Il faut un nom');
  const email = body.email ? normEmail(body.email) : null;
  if (email && !validEmail(email)) fail(400, 'Ce courriel ne semble pas valide');
  if (email) {
    const other = await env.DB.prepare('SELECT name FROM members WHERE group_id=? AND email=? AND id<>?').bind(ctx.g.id, email, id || '').first();
    if (other) fail(409, `Ce courriel est déjà utilisé par ${other.name}`);
  }
  return { name, email };
}
const adminCount = async (env, ctx) =>
  (await env.DB.prepare('SELECT COUNT(*) n FROM members WHERE group_id=? AND is_admin=1 AND active=1 AND email IS NOT NULL').bind(ctx.g.id).first()).n;

async function addMember(env, req, ctx, body) {
  needAdmin(ctx.m);
  const f = await memberFields(env, ctx, body);
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM members WHERE group_id=?').bind(ctx.g.id).first()).n;
  if (n >= 200) fail(400, 'Ce groupe a atteint 200 membres');
  await freezePast(env, ctx);
  const id = rid(9);
  await env.DB.prepare('INSERT INTO members (id,group_id,name,email,is_admin,active,created) VALUES (?,?,?,?,?,1,?)')
    .bind(id, ctx.g.id, f.name, f.email, body.admin && f.email ? 1 : 0, now()).run();
  let mailed = false;
  // Sans envoi de courriels configuré, l'organisateur transmet plutôt le lien personnel.
  if (body.send && f.email && await senderOf(env, ctx.g, appName(req))) { await sendInvite(env, req, ctx, { id, ...f }); mailed = true; }
  return json({ id, mailed });
}
// Avatar : un emoji (quelques caractères) ou une petite photo déjà réduite par le navigateur.
function cleanAvatar(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
    if (s.length > 80000) fail(400, 'Cette photo est trop lourde');
    return s;
  }
  if (s.startsWith('data:') || /[<>&"]/.test(s)) fail(400, 'Avatar non valide');
  return [...s].slice(0, 10).join('') || null;
}
const avatarStmt = (env, id, v) => { const a = cleanAvatar(v);
  return env.DB.prepare('UPDATE members SET avatar=?, avatar_v=? WHERE id=?').bind(a, a?.startsWith('data:') ? Date.now().toString(36) : null, id); };
async function avatarImage(env, ctx, id) {
  const r = await env.DB.prepare('SELECT avatar FROM members WHERE id=? AND group_id=?').bind(id, ctx.g.id).first();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(r?.avatar || '');
  if (!m) fail(404, 'Pas de photo');
  const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable' } });
}
async function updateMember(env, ctx, id, body) {
  const p = await memberOf(env, ctx, id);
  if (id !== ctx.m.id && !ctx.m.is_admin) {
    // Un parent responsable peut seulement indiquer les besoins alimentaires et l'avatar de son enfant.
    if (!(await isGuardian(env, ctx.m.id, id))) needAdmin(ctx.m);
    if (body.diet === undefined && body.avatar === undefined) fail(400, 'Rien à enregistrer');
    const stmts = [];
    if (body.diet !== undefined) stmts.push(env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(body.diet), id));
    if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  const admin = !!ctx.m.is_admin;
  if (admin) await freezePast(env, ctx);
  const f = await memberFields(env, ctx, { name: body.name ?? p.name, email: admin && body.email !== undefined ? body.email : p.email }, id);
  let isAdmin = p.is_admin, active = p.active, memory = p.in_memory, diet = p.diet;
  if (body.diet !== undefined) {
    if (id !== ctx.m.id && (p.email || p.account_id)) fail(403, 'Chacun indique lui-même ses besoins alimentaires');
    diet = cleanDiet(body.diet);
  }
  if (admin) {
    // « En mémoire » : seulement pour un ancien membre ; on ne peut plus le réactiver par erreur.
    if (body.memory !== undefined) { memory = body.memory ? 1 : 0; if (memory) { active = 0; isAdmin = 0; } }
    if (memory && body.active) fail(400, 'Retire d\'abord la mention « en mémoire »');
    if (body.admin !== undefined) isAdmin = body.admin && f.email ? 1 : 0;
    if (body.active !== undefined) active = body.active ? 1 : 0;
    if (p.is_admin && p.active && p.email && (!isAdmin || !active || !f.email) && (await adminCount(env, ctx)) <= 1)
      fail(400, 'Il doit rester au moins un organisateur');
  }
  const stmts = [env.DB.prepare('UPDATE members SET name=?, email=?, is_admin=?, active=?, link_hash=CASE WHEN ?5=1 THEN link_hash END, in_memory=?7, account_id=CASE WHEN ?7=1 THEN NULL ELSE account_id END, diet=?8 WHERE id=?6')
    .bind(f.name, memory ? null : f.email, isAdmin, active, active, id, memory, diet)];
  if (admin && Array.isArray(body.parents)) {
    const ids = [...new Set(body.parents.map(String))].filter(x => x !== id).slice(0, 6);
    for (const x of ids) {
      const q = await memberOf(env, ctx, x);
      if (!q.active || !(q.email || q.account_id)) fail(400, `${q.name} ne peut pas être responsable : il faut un membre actif qui se connecte`);
    }
    stmts.push(env.DB.prepare('DELETE FROM guardians WHERE child_id=?').bind(id));
    for (const x of ids) stmts.push(env.DB.prepare('INSERT INTO guardians (child_id,parent_id) VALUES (?,?)').bind(id, x));
  }
  if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
async function removeMember(env, ctx, id) {
  needAdmin(ctx.m);
  const p = await memberOf(env, ctx, id);
  if (p.is_admin && p.active && p.email && (await adminCount(env, ctx)) <= 1) fail(400, 'Il doit rester au moins un organisateur');
  await freezePast(env, ctx);
  const used = (await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE member_id=?').bind(id).first()).n;
  // Un membre qui a déjà apporté des plats reste dans l'historique du groupe, mais n'y a plus accès.
  if (used) await env.DB.prepare('UPDATE members SET active=0, email=NULL, is_admin=0, account_id=NULL, link_hash=NULL WHERE id=?').bind(id).run();
  else await env.DB.batch([
    env.DB.prepare('DELETE FROM members WHERE id=?').bind(id),
    env.DB.prepare('DELETE FROM guardians WHERE child_id=?1 OR parent_id=?1').bind(id)
  ]);
  return json({ ok: true, kept: !!used });
}

// ---------- repas et réglages ----------
// Co-organisateurs : membres actifs qui se connectent, pas des enfants.
async function cleanOwners(env, ctx, list) {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(String))].slice(0, 10);
  for (const id of ids) {
    const p = await memberOf(env, ctx, id);
    if (!p.active || !(p.email || p.account_id) || (await isChild(env, id))) fail(400, `${p.name} ne peut pas organiser un repas`);
  }
  // Sans organisateur à lui, un repas est géré par les organisateurs du groupe : seuls eux peuvent le laisser ainsi.
  if (!ids.length && !ctx.m.is_admin) fail(400, 'Un repas garde au moins un organisateur');
  return ids;
}
async function saveEvent(env, ctx, id, body) {
  if (id) await needManage(env, ctx, await eventOf(env, ctx, id));
  else if (!(await canCreate(env, ctx.m))) fail(403, 'Demande à un adulte du groupe de créer ce repas');
  const owners = body.owners === undefined ? undefined : await cleanOwners(env, ctx, body.owners);
  const title = clip(body.title, 80);
  if (!title) fail(400, 'Donne un titre au repas');
  const f = [title, theme(body.theme), validDate(body.date), clip(body.place, 120), clip(body.note, 1000), body.locked ? 1 : 0, body.confidential ? 1 : 0];
  const aud = body.audience === undefined ? undefined : cleanAudience(body.audience);
  if (id) {
    await eventOf(env, ctx, id);
    await env.DB.prepare('UPDATE events SET title=?, theme=?, date=?, place=?, note=?, locked=?, confidential=? WHERE id=?').bind(...f, id).run();
    if (aud !== undefined) await env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(aud, id).run();
    if (owners) await env.DB.batch([env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(id),
      ...owners.map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(id, o))]);
    return json({ id });
  }
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM events WHERE group_id=?').bind(ctx.g.id).first()).n;
  if (n >= 300) fail(400, 'Ce groupe a atteint 300 repas');
  const nid = rid(9);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,note,locked,confidential,created,audience) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(nid, ctx.g.id, ...f, now(), aud ?? null),
    ...[...new Set([ctx.m.id, ...(owners || [])])].map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(nid, o))
  ]);
  return json({ id: nid });
}
async function deleteEvent(env, ctx, id) {
  await needManage(env, ctx, await eventOf(env, ctx, id));
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM events WHERE group_id=?').bind(ctx.g.id).first()).n;
  if (n <= 1) fail(400, 'Un groupe garde au moins un repas');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reactions WHERE dish_id IN (SELECT id FROM dishes WHERE event_id=?)').bind(id),
    env.DB.prepare('DELETE FROM dishes WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM attendance WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM events WHERE id=?').bind(id)
  ]);
  return json({ ok: true });
}
async function saveFamilies(env, ctx, body) {
  needAdmin(ctx.m);
  await freezePast(env, ctx);
  const list = (Array.isArray(body.families) ? body.families : []).slice(0, 20);
  const current = (await env.DB.prepare('SELECT id FROM families WHERE group_id=?').bind(ctx.g.id).all()).results.map(f => f.id);
  const memberIds = new Set((await env.DB.prepare('SELECT id FROM members WHERE group_id=?').bind(ctx.g.id).all()).results.map(r => r.id));
  const keep = new Set(), stmts = [];
  list.forEach((f, i) => {
    const name = clip(f.name, 40);
    if (!name) fail(400, 'Chaque famille doit avoir un nom');
    const id = f.id && current.includes(f.id) ? f.id : rid(6);
    keep.add(id);
    stmts.push(env.DB.prepare('INSERT INTO families (id,group_id,name,pos) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, pos=excluded.pos').bind(id, ctx.g.id, name, i));
    stmts.push(env.DB.prepare('DELETE FROM member_families WHERE family_id=?').bind(id));
    for (const mid of new Set(Array.isArray(f.members) ? f.members : []))
      if (memberIds.has(mid)) stmts.push(env.DB.prepare('INSERT INTO member_families (member_id,family_id) VALUES (?,?)').bind(mid, id));
  });
  for (const id of current) if (!keep.has(id)) stmts.push(
    env.DB.prepare('DELETE FROM member_families WHERE family_id=?').bind(id),
    env.DB.prepare('DELETE FROM families WHERE id=?').bind(id));
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
}
const STATUSES = ['oui', 'non', 'peut-etre'];
async function setAttendance(env, ctx, eventId, body) {
  const ev = await eventOf(env, ctx, eventId);
  const p = await memberOf(env, ctx, String(body.member_id || ctx.m.id));
  await needActFor(env, ctx, p.id, ev);
  const cooked = await env.DB.prepare('SELECT 1 FROM dishes WHERE event_id=? AND member_id=? LIMIT 1').bind(ev.id, p.id).first();
  // Repas passé : un organisateur peut noter la présence de n'importe quel membre.
  if (!cooked && !(isPast(ev) && (await manages(env, ctx, ev))) && !isGuest(ev, p, await familyMap(env, ctx.g.id))) fail(400, `${p.name} n'est pas invité à ce repas`);
  if (body.status === null) await env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, p.id).run();
  else {
    if (!STATUSES.includes(body.status)) fail(400, 'Réponse inconnue');
    await env.DB.prepare('INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,?,?) ON CONFLICT(event_id,member_id) DO UPDATE SET status=excluded.status, updated=excluded.updated')
      .bind(ev.id, p.id, body.status, now()).run();
  }
  return json({ ok: true });
}
// « Annoncer le repas » : un courriel à chaque invité qui a un courriel et n'a pas répondu « non ».
// Avec body.kind = 'rappel' : le menu prend forme, venez donner votre avis (et répondre / proposer un plat).
async function announce(env, req, ctx, eventId, body) {
  const reminder = body?.kind === 'rappel';
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const sender = await senderOf(env, ctx.g, appName(req));
  if (!sender) fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  const fam = await familyMap(env, ctx.g.id);
  const no = new Set((await env.DB.prepare("SELECT member_id FROM attendance WHERE event_id=? AND status='non'").bind(ev.id).all()).results.map(r => r.member_id));
  const list = (await env.DB.prepare('SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL ORDER BY name COLLATE NOCASE').bind(ctx.g.id).all()).results
    .filter(p => isInvited(ev, p.id, fam) && !no.has(p.id)).slice(0, 60);
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}/menu/${ev.id}`;
  const dishes = (await env.DB.prepare('SELECT member_id FROM dishes WHERE event_id=?').bind(ev.id).all()).results;
  const said = new Set((await env.DB.prepare('SELECT member_id FROM attendance WHERE event_id=?').bind(ev.id).all()).results.map(r => r.member_id));
  const AVIS = 'Jette un œil aux plats déjà proposés et donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun peut ajuster ses quantités, ou sa recette.';
  const when = [ev.date ? new Date(ev.date + 'T12:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '', ev.place ? `chez ${ev.place.replace(/^chez\s+/i, '')}` : ''].filter(Boolean).join(', ');
  const sent = [], failed = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600));
    const first = p.name.split(' ')[0], mine = dishes.filter(x => x.member_id === p.id).length;
    const todo = reminder ? [!said.has(p.id) && !mine ? 'Dis-nous si tu seras là' : '', !mine ? 'propose ce que tu apportes' : ''].filter(Boolean) : [];
    const todoTxt = todo.length ? todo.join(' et ').replace(/^p/, 'P') + '.' : '';
    try {
      if (reminder) {
        await sendMail(env, sender, p.email, `Rappel · ${ev.title}${when ? ' · ' + when : ''}`,
          mailShell(ctx.g.name, `<p>Bonjour ${esc(first)},</p>
<p>Le menu de <b>${esc(ev.title)}</b>${when ? ` (${esc(when)})` : ''} prend forme : ${dishes.length} plat${dishes.length > 1 ? 's' : ''} proposé${dishes.length > 1 ? 's' : ''} jusqu'ici.</p>
<p>${esc(AVIS)}</p>
${todoTxt ? `<p><b>${esc(todoTxt)}</b></p>` : ''}
<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Voir le menu</a></p>
<p style="color:#7a6355;font-size:14px">Pour te connecter, entre ton courriel (${esc(p.email)}) : tu recevras un code à 6 chiffres.${ctx.m.email ? ` Une question ? Réponds simplement à ce courriel.` : ''}</p>`),
          `Bonjour ${first},\n\nLe menu de ${ev.title}${when ? ' (' + when + ')' : ''} prend forme : ${dishes.length} plat(s) proposé(s) jusqu'ici.\n${AVIS}\n${todoTxt ? todoTxt + '\n' : ''}${url}`,
          ctx.m.email || undefined);
        sent.push(p.name);
        continue;
      }
      await sendMail(env, sender, p.email, `${ev.title}${when ? ' · ' + when : ''}`,
        mailShell(ctx.g.name, `<p>Bonjour ${esc(p.name.split(' ')[0])},</p>
<p>${esc(ctx.m.name.split(' ')[0])} t'invite à <b>${esc(ev.title)}</b>${when ? ` : ${esc(when)}` : ''}.</p>
${ev.note ? `<p style="white-space:pre-line;background:#f6efe6;border-radius:12px;padding:12px">${esc(ev.note)}</p>` : ''}
<p>Dis-nous si tu seras là et ce que tu apportes.${dishes.length ? ` ${esc(AVIS)}` : ' Quand les plats arriveront, donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun pourra ajuster ses quantités.'}</p>
<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Voir le repas</a></p>
<p style="color:#7a6355;font-size:14px">Pour te connecter, entre ton courriel (${esc(p.email)}) : tu recevras un code à 6 chiffres.${ctx.m.email ? ` Une question ? Réponds simplement à ce courriel.` : ''}</p>`),
        `Bonjour ${p.name.split(' ')[0]},\n\n${ctx.m.name.split(' ')[0]} t'invite à ${ev.title}${when ? ' : ' + when : ''}.\n${ev.note ? ev.note + '\n' : ''}Dis-nous si tu seras là et ce que tu apportes : ${url}`,
        ctx.m.email || undefined);
      sent.push(p.name);
    } catch { failed.push(p.name); }
  }
  return json({ sent, failed });
}
async function saveCategories(env, ctx, body) {
  needAdmin(ctx.m);
  const list = (Array.isArray(body.categories) ? body.categories : []).slice(0, 40);
  if (!list.length) fail(400, 'Il faut au moins une catégorie');
  const current = (await env.DB.prepare('SELECT id FROM categories WHERE group_id=?').bind(ctx.g.id).all()).results.map(c => c.id);
  const keep = new Set(), stmts = [];
  list.forEach((c, i) => {
    const name = clip(c.name, 40);
    if (!name) fail(400, 'Chaque catégorie doit avoir un nom');
    const id = c.id && current.includes(c.id) ? c.id : rid(6);
    keep.add(id);
    stmts.push(env.DB.prepare(
      'INSERT INTO categories (id,group_id,name,emoji,pos) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, emoji=excluded.emoji, pos=excluded.pos'
    ).bind(id, ctx.g.id, name, clip(c.emoji, 16), i));
  });
  for (const id of current) {
    if (keep.has(id)) continue;
    if ((await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE category_id=?').bind(id).first()).n)
      fail(400, 'Une catégorie qui contient déjà des plats ne peut pas être supprimée');
    stmts.push(env.DB.prepare('DELETE FROM categories WHERE id=?').bind(id));
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
}
async function renameGroup(env, ctx, body) {
  needAdmin(ctx.m);
  const name = clip(body.name, 80);
  if (!name) fail(400, 'Il faut un nom');
  await env.DB.prepare('UPDATE groups SET name=? WHERE id=?').bind(name, ctx.g.id).run();
  return json({ ok: true });
}
// Organiser → Courriels : enregistrer sa clé et son adresse, puis s'envoyer un courriel test.
async function saveMail(env, req, ctx, body) {
  needAdmin(ctx.m);
  if (body.remove) {
    await env.DB.prepare('UPDATE groups SET mail_key=NULL, mail_from=NULL WHERE id=?').bind(ctx.g.id).run();
    return json({ ok: true });
  }
  const from = mailFrom(body.mailFrom, ctx.g.name);
  const typed = String(body.resendKey || '').trim();
  let enc = ctx.g.mail_key;
  if (typed) enc = await encrypt(env, env.DEV === '1' && typed === 'simule' ? 'simule' : checkResendKey(typed));
  if (!enc) fail(400, 'Entre la clé Resend du groupe');
  if (!ctx.m.email) fail(400, 'Ajoute ton courriel pour recevoir le courriel test');
  const sender = { key: await decrypt(env, enc), from, own: true };
  await sendMail(env, sender, ctx.m.email, `Courriel test : ${ctx.g.name}`,
    mailShell(ctx.g.name, `<p>Bonjour ${esc(ctx.m.name)},</p><p>Ça fonctionne : les codes de connexion et les invitations du groupe « ${esc(ctx.g.name)} » partiront maintenant de <b>${esc(from)}</b>.</p>`),
    `Ça fonctionne : les courriels du groupe « ${ctx.g.name} » partiront de ${from}.`);
  // On n'enregistre qu'une config qui vient de fonctionner.
  await env.DB.prepare('UPDATE groups SET mail_key=?, mail_from=? WHERE id=?').bind(enc, from, ctx.g.id).run();
  return json({ ok: true });
}

async function leaveGroup(env, ctx) {
  if (ctx.m.is_admin && (await adminCount(env, ctx)) <= 1) fail(400, 'Tu es le seul organisateur : nomme quelqu\'un d\'autre avant de partir.');
  return removeMemberSelf(env, ctx);
}
async function removeMemberSelf(env, ctx) {
  const used = (await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE member_id=?').bind(ctx.m.id).first()).n;
  if (used) await env.DB.prepare('UPDATE members SET active=0, email=NULL, is_admin=0, account_id=NULL, link_hash=NULL WHERE id=?').bind(ctx.m.id).run();
  else await env.DB.prepare('DELETE FROM members WHERE id=?').bind(ctx.m.id).run();
  return json({ ok: true });
}

// ---------- routeur ----------
export async function onRequest({ request: req, env, params }) {
  const parts = [].concat(params.path || []);
  const method = req.method;
  try {
    let body = {};
    if (method !== 'GET' && method !== 'HEAD') {
      // Protège contre les formulaires d'autres sites : seul du JSON est accepté.
      if (!(req.headers.get('content-type') || '').includes('application/json')) fail(415, 'JSON attendu');
      body = await req.json().catch(() => ({}));
    }
    const [a, b, c, d, e] = parts;

    if (a === 'auth') {
      if (b === 'request' && method === 'POST') return await requestCode(env, req, body);
      if (b === 'verify' && method === 'POST') return await verifyCode(env, req, body);
      if (b === 'create-request' && method === 'POST') return await createRequest(env, req, body);
      if (b === 'create-verify' && method === 'POST') return await createVerify(env, req, body);
      if (b === 'link' && method === 'POST') return await useMemberLink(env, req, await currentUser(env, req), body);
      if (b === 'device' && method === 'POST') return await useDeviceLink(env, req, body);
      if (b === 'create-group' && method === 'POST') return await createLinkGroup(env, req, await currentUser(env, req), body);
      if (b === 'logout' && method === 'POST') {
        const t = readCookie(req, COOKIE);
        if (t) await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await sha256(t)).run();
        return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
      }
    }

    const user = await currentUser(env, req);
    if (!user) return json({ error: 'Connexion requise', login: true }, 401);

    const route = async () => {
      if (a === 'auth' && b === 'logout-all' && method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE account_id=? AND hash<>?').bind(user.id, user.hash).run();
        return json({ ok: true });
      }
      if (a === 'auth' && b === 'device-link' && method === 'POST') return makeDeviceLink(env, user);
      if (a === 'me' && method === 'GET') { const groups = await myGroups(env, user); return json({ email: user.email, groups, meals: await myMeals(env, groups) }); }
      if (a !== 'groups') fail(404, 'Route inconnue');

      const ctx = await membership(env, user, b);
      if (!c && method === 'PUT') return renameGroup(env, ctx, body);
      if (c === 'state' && method === 'GET') return json(await loadState(env, ctx, new URL(req.url).searchParams.get('event')));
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
        if (!d && method === 'POST') return addMember(env, req, ctx, body);
        if (d && e === 'link' && method === 'POST') return makeMemberLink(env, ctx, d);
        if (d === 'inviter-tous' && method === 'POST') return inviteAll(env, req, ctx);
        if (d && e === 'invite' && method === 'POST') {
          needAdmin(ctx.m);
          await sendInvite(env, req, ctx, await memberOf(env, ctx, d));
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
        if (d && e === 'annoncer' && method === 'POST') return announce(env, req, ctx, d, body);
        if (d && !e && method === 'DELETE') return deleteEvent(env, ctx, d);
      }
      if (c === 'categories' && method === 'PUT') return saveCategories(env, ctx, body);
      if (c === 'families' && method === 'PUT') return saveFamilies(env, ctx, body);
      if (c === 'mail' && method === 'PUT') return saveMail(env, req, ctx, body);
      fail(404, 'Route inconnue');
    };
    const res = await route();
    if (user.refresh) res.headers.append('set-cookie', sessionCookie(user.token, SESSION_DAYS * 86400));
    return res;
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.log(err && err.stack || err);
    return json({ error: 'Erreur du serveur' }, 500);
  }
}
