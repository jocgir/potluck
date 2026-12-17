// Groups: my groups, creating a group, and the full state of a group for the UI.
import { parseAud, today, isPast, isInvited, isGuest, inPastList, audienceText } from '../shared/audience.ts';
import { CODE_MINUTES, LIMITS, DEFAULT_CATEGORIES, now, rid, json, fail, clip, normEmail, validEmail, theme, validDate, sha256, sixDigits } from './util.ts';
import { parseDiet, dietSummary } from './diet.ts';
import { esc, mailShell, encrypt, mailFrom, checkResendKey, sendMail, throttle } from './mail.ts';
import { newSession, accountByEmail, newAccount, MINE, ownedIds, eventOwners, canCreate } from './session.ts';
import { familyMap, invitedFilter, visibleEvents } from './guests.ts';
import type { MyGroup, MyMeal, StateResponse, HistoryDish } from '../shared/api.ts';
import type { Env, User, Ctx, ViewerCtx, EventRow, MemberRow, CategoryRow, DishRow, ReactionRow, FamilyRow, AttendanceRow, PendingGroupRow, PendingGroupPayload,
  CodeBody, NewGroupBody, CreateRequestBody } from './types.ts';

/** A row of myGroups' query: a group and my member in it. latest is JSON from json_object(). */
interface MyGroupRow {
  id: string;
  name: string;
  member_id: string;
  member_name: string;
  is_admin: number;
  members: number;
  latest: string | null;
}
type EventSummary = Pick<EventRow, 'id' | 'title' | 'date' | 'theme'>;

export async function myGroups(env: Env, user: User): Promise<MyGroup[]> {
  const r = await env.DB.prepare(
    `SELECT g.id, g.name, m.id AS member_id, m.name AS member_name, m.is_admin,
       (SELECT COUNT(*) FROM members x WHERE x.group_id=g.id AND x.active=1) AS members,
       (SELECT json_object('id', e.id, 'title', e.title, 'date', e.date, 'theme', e.theme) FROM events e
         WHERE e.group_id=g.id ORDER BY COALESCE(e.date, e.created) DESC LIMIT 1) AS latest
     FROM members m JOIN groups g ON g.id=m.group_id WHERE m.active=1 AND ${MINE} GROUP BY g.id ORDER BY g.name COLLATE NOCASE`
  ).bind(user.id, user.email).all<MyGroupRow>();
  const out = [];
  for (const x of r.results) {
    let latest: EventSummary | null = x.latest ? JSON.parse(x.latest) : null;
    if (!x.is_admin) {
      const evs = (await env.DB.prepare('SELECT id, title, date, theme, audience, confidential FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC').bind(x.id).all<EventSummary & Pick<EventRow, 'audience' | 'confidential'>>()).results;
      const ctx: ViewerCtx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
      const v = (await visibleEvents(env, ctx, evs, await familyMap(env, x.id)))[0];
      latest = v ? { id: v.id, title: v.title, date: v.date, theme: v.theme } : null;
    }
    out.push({ ...x, admin: !!x.is_admin, latest });
  }
  return out;
}
// Mes repas : à venir (ou sans date, créés récemment), où je suis invité (moi ou un de mes enfants) ou organisateur.
export async function myMeals(env: Env, groups: Pick<MyGroupRow, 'id' | 'name' | 'member_id'>[]): Promise<MyMeal[]> {
  const today = new Date().toISOString().slice(0, 10), recent = new Date(Date.now() - 60 * 864e5).toISOString();
  const out = [];
  for (const x of groups) {
    const evs = (await env.DB.prepare('SELECT id, title, date, theme, audience, confidential, created FROM events WHERE group_id=? AND (date >= ? OR (date IS NULL AND created >= ?)) ORDER BY COALESCE(date, created)')
      .bind(x.id, today, recent).all<EventSummary & Pick<EventRow, 'audience' | 'confidential' | 'created'>>()).results;
    if (!evs.length) continue;
    const ctx: ViewerCtx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
    const fam = await familyMap(env, x.id), owned = await ownedIds(env, x.member_id);
    const invited = await invitedFilter(env, ctx, fam);
    const seen = new Set(evs.filter(invited).map(e => e.id));
    const att = Object.fromEntries((await env.DB.prepare(`SELECT event_id, status FROM attendance WHERE member_id=? AND event_id IN (${evs.map(() => '?').join(',')})`)
      .bind(x.member_id, ...evs.map(e => e.id)).all<Pick<AttendanceRow, 'event_id' | 'status'>>()).results.map(r => [r.event_id, r.status]));
    for (const e of evs) if (seen.has(e.id) || owned.has(e.id))
      out.push({ group: x.id, groupName: x.name, id: e.id, title: e.title, date: e.date, theme: e.theme, owner: owned.has(e.id), status: att[e.id] || null });
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}
// Étape 1 : le créateur donne son groupe, son courriel et SA config Resend ; on lui envoie
// un code avec cette config, ce qui confirme à la fois son courriel et que la clé fonctionne.
export async function createRequest(env: Env, req: Request, body: CreateRequestBody): Promise<Response> {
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
  const prev = await env.DB.prepare('SELECT last_sent FROM pending_groups WHERE email=?').bind(email).first<Pick<PendingGroupRow, 'last_sent'>>();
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
export async function createVerify(env: Env, req: Request, body: CodeBody): Promise<Response> {
  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM pending_groups WHERE email=?').bind(email).first<PendingGroupRow>();
  if (!row || row.expires < Date.now()) return fail(400, 'Ce code est expiré. Recommence la création.');
  if (row.tries >= 5) fail(429, 'Trop d\'essais. Recommence la création.');
  if (await sha256(`create:${email}:${code}:${env.PEPPER || ''}`) !== row.hash) {
    await env.DB.prepare('UPDATE pending_groups SET tries=tries+1 WHERE email=?').bind(email).run();
    fail(400, 'Code incorrect. Vérifie et réessaie.');
  }
  const p: PendingGroupPayload = JSON.parse(row.payload);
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
export async function createLinkGroup(env: Env, req: Request, user: User | null, body: NewGroupBody): Promise<Response> {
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
  let cookie: string | undefined;
  if (!user) { const sess = await newSession(env, req, accountId); stmts.push(sess.stmt); cookie = sess.cookie; }
  await env.DB.batch(stmts);
  return json({ id: g }, 200, cookie ? { 'set-cookie': cookie } : {});
}
export async function loadState(env: Env, ctx: Ctx, eventId: string | null): Promise<StateResponse> {
  const { m, g } = ctx;
  const fam = await familyMap(env, g.id);
  const allEvents = (await env.DB.prepare('SELECT * FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC').bind(g.id).all<EventRow>()).results;
  const events = await visibleEvents(env, ctx, allEvents, fam);
  if (!events.length) fail(404, 'Aucun repas de ce groupe ne t\'est destiné pour l\'instant.');
  const ev = events.find(e => e.id === eventId) || events[0];
  const [cats, members, dishes, reacts, guards, fams, att, pairs] = await Promise.all([
    env.DB.prepare('SELECT * FROM categories WHERE group_id=? ORDER BY pos, name').bind(g.id).all<CategoryRow>(),
    env.DB.prepare('SELECT m.*, (SELECT COUNT(*) FROM dishes d WHERE d.member_id=m.id) AS used FROM members m WHERE m.group_id=? ORDER BY m.name COLLATE NOCASE').bind(g.id).all<MemberRow & { used: number }>(),
    env.DB.prepare('SELECT * FROM dishes WHERE event_id=? ORDER BY created').bind(ev.id).all<DishRow>(),
    env.DB.prepare('SELECT r.dish_id, r.member_id, r.emoji FROM reactions r JOIN dishes d ON d.id=r.dish_id WHERE d.event_id=?').bind(ev.id).all<ReactionRow>(),
    env.DB.prepare('SELECT x.child_id, x.parent_id FROM guardians x JOIN members c ON c.id=x.child_id WHERE c.group_id=?').bind(g.id).all<{ child_id: string; parent_id: string }>(),
    env.DB.prepare('SELECT * FROM families WHERE group_id=? ORDER BY pos, name').bind(g.id).all<FamilyRow>(),
    env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?').bind(ev.id).all<Pick<AttendanceRow, 'member_id' | 'status'>>(),
    env.DB.prepare('SELECT x.member_id, x.partner_id FROM partners x JOIN members p ON p.id=x.member_id WHERE p.group_id=?').bind(g.id).all<{ member_id: string; partner_id: string }>()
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
  const parentsOf: Record<string, string[]> = {};
  for (const x of guards.results) (parentsOf[x.child_id] ||= []).push(x.parent_id);
  const children = members.results.filter(p => p.active && (parentsOf[p.id] || []).includes(m.id))
    .map(p => ({ id: p.id, name: p.name, diet: parseDiet(p.diet) }));
  const partnerOf = Object.fromEntries(pairs.results.map(x => [x.member_id, x.partner_id]));
  const mate = members.results.find(p => p.id === partnerOf[m.id] && p.active);
  const partner = mate ? { id: mate.id, name: mate.name, diet: parseDiet(mate.diet) } : null;
  const byDish: Record<string, Record<string, { n: number; mine: boolean }>> = {};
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
    me: { id: m.id, name: m.name, email: m.email, admin: !!m.is_admin, manage, canCreate: !!m.is_admin || (!!(m.email || m.account_id) && !kidIds.has(m.id)), diet: parseDiet(m.diet), children, partner },
    needs: dietSummary(coming),
    families: fams.results.map(f => ({ id: f.id, name: f.name, members: Object.keys(fam).filter(id => fam[id].includes(f.id)) })),
    guests, attendance, implied, past,
    account: { email: ctx.user.email },
    event: { ...ev, audience: manage ? parseAud(ev.audience) : undefined, forWho: audienceText(parseAud(ev.audience), fams.results), owners },
    events: events.map(e => ({ ...e, audience: undefined, invited: isInvited(e, m.id, fam), restricted: !!e.audience, mine: owned.has(e.id) })),
    categories: cats.results,
    members: members.results.map(p => ({
      id: p.id, name: p.name + (p.in_memory ? ' 🕊️' : ''), active: !!p.active,
      avatar: p.avatar && !p.avatar.startsWith('data:') ? p.avatar : null, photo: p.avatar?.startsWith('data:') ? p.avatar_v || '1' : null, canLogin: !!p.email, memory: !!p.in_memory, parents: parentsOf[p.id] || [], partner: partnerOf[p.id] || null,
      canOwn: !!p.active && !!(p.email || p.account_id) && !kidIds.has(p.id),
      ...(m.is_admin ? { email: p.email, admin: !!p.is_admin, invited: p.invited, lastSeen: p.last_seen, linked: !!p.account_id, linkPending: !!p.link_hash, used: p.used,
        // Les organisateurs gèrent les besoins de ceux qui ne se connectent pas (ex. les enfants).
        ...(!p.email && !p.account_id ? { diet: parseDiet(p.diet) } : {}) } : {})
    })),
    dishes: dishes.results.map(d => ({ ...d, reactions: byDish[d.id] || {} }))
  };
}
export async function history(env: Env, ctx: Ctx): Promise<Response> {
  const r = await env.DB.prepare(
    'SELECT id, event_id, member_id, category_id, real_name, fancy, note, tags, url FROM dishes WHERE group_id=? ORDER BY created'
  ).bind(ctx.g.id).all<Pick<DishRow, 'id' | 'event_id' | 'member_id' | 'category_id' | 'real_name' | 'fancy' | 'note' | 'tags' | 'url'>>();
  const evs = (await env.DB.prepare('SELECT id, audience, confidential FROM events WHERE group_id=?').bind(ctx.g.id).all<Pick<EventRow, 'id' | 'audience' | 'confidential'>>()).results;
  const ok = new Set((await visibleEvents(env, ctx, evs, await familyMap(env, ctx.g.id))).map(e => e.id));
  const dishes: HistoryDish[] = r.results.filter(d => ok.has(d.event_id));
  return json({ dishes });
}
