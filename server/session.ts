// Sessions and permissions: who is logged in, their membership, who may manage what.
import { DAY, SESSION_DAYS, COOKIE, now, rid, fail, clip, sha256, readCookies, sessionCookie } from './util.ts';
import type { Env, User, Ctx, ViewerCtx, SessionRow, AccountRow, MemberRow, GroupRow } from './types.ts';

export async function currentUser(env: Env, req: Request): Promise<User | null> {
  for (const token of readCookies(req, COOKIE)) {
    const u = await userOf(env, token);
    if (u) return u;
  }
  return null;
}
async function userOf(env: Env, token: string): Promise<User | null> {
  const hash = await sha256(token);
  const s = await env.DB.prepare('SELECT * FROM sessions WHERE hash=?').bind(hash).first<SessionRow>();
  if (!s) return null;
  if (Date.parse(s.seen) < Date.now() - SESSION_DAYS * DAY) {
    await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(hash).run();
    return null;
  }
  const refresh = Date.parse(s.seen) < Date.now() - DAY; // prolonge la session une fois par jour
  if (refresh) await env.DB.prepare('UPDATE sessions SET seen=? WHERE hash=?').bind(now(), hash).run();
  const acc = await env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(s.account_id).first<AccountRow>();
  if (!acc) return null;
  return { id: acc.id, email: acc.email, hash, token, refresh };
}
// Ouvre une session pour un compte : retourne l'instruction SQL et le témoin à poser.
export async function newSession(env: Env, req: Request, accountId: string): Promise<{ stmt: D1PreparedStatement; cookie: string }> {
  const token = rid(32);
  return {
    stmt: env.DB.prepare('INSERT INTO sessions (hash,account_id,created,seen,agent) VALUES (?,?,?,?,?)')
      .bind(await sha256(token), accountId, now(), now(), clip(req.headers.get('user-agent'), 200)),
    cookie: sessionCookie(token, SESSION_DAYS * 86400)
  };
}
export async function accountByEmail(env: Env, email: string): Promise<string> {
  const a = await env.DB.prepare('SELECT id FROM accounts WHERE email=?').bind(email).first<Pick<AccountRow, 'id'>>();
  if (a) return a.id;
  const id = rid(9);
  await env.DB.prepare('INSERT INTO accounts (id,email,created) VALUES (?,?,?)').bind(id, email, now()).run();
  return id;
}
export async function newAccount(env: Env): Promise<string> {
  const id = rid(9);
  await env.DB.prepare('INSERT INTO accounts (id,created) VALUES (?,?)').bind(id, now()).run();
  return id;
}
// Un membre appartient à un compte par son lien personnel (account_id) ou par son courriel confirmé.
export const MINE = '(m.account_id=?1 OR (m.email IS NOT NULL AND m.email=?2))';
export async function membership(env: Env, user: User, groupId: string): Promise<Ctx> {
  const m = await env.DB.prepare(`SELECT m.* FROM members m WHERE m.group_id=?3 AND m.active=1 AND ${MINE} ORDER BY (m.account_id=?1) DESC LIMIT 1`)
    .bind(user.id, user.email, groupId).first<MemberRow>();
  if (!m) return fail(403, 'Tu ne fais pas partie de ce groupe. Demande une invitation à son organisateur.');
  const g = await env.DB.prepare('SELECT * FROM groups WHERE id=?').bind(groupId).first<GroupRow>();
  if (!g) return fail(404, 'Ce groupe n\'existe plus');
  // Dernière connexion, à la minute près (Pigeon la note aussi, sur le même membre).
  if (!m.last_seen || Date.parse(m.last_seen) < Date.now() - 60000)
    await env.DB.prepare('UPDATE members SET last_seen=? WHERE id=?').bind(now(), m.id).run();
  return { m, g, user };
}
export const needAdmin = (m: Pick<MemberRow, 'is_admin'>): void => { if (!m.is_admin) fail(403, 'Réservé aux organisateurs du groupe'); };
// Repas : le groupe en a des organisateurs (is_admin) ; chaque repas a aussi les siens (event_owners).
export const ownedIds = async (env: Env, memberId: string): Promise<Set<string>> =>
  new Set((await env.DB.prepare('SELECT event_id FROM event_owners WHERE member_id=?').bind(memberId).all<{ event_id: string }>()).results.map(r => r.event_id));
export const eventOwners = async (env: Env, eventId: string): Promise<string[]> =>
  (await env.DB.prepare('SELECT member_id FROM event_owners WHERE event_id=?').bind(eventId).all<{ member_id: string }>()).results.map(r => r.member_id);
export const isGuardian = async (env: Env, parentId: string, childId: string): Promise<boolean> =>
  !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? AND parent_id=?').bind(childId, parentId).first());
export const isPartner = async (env: Env, a: string, b: string): Promise<boolean> =>
  !!(await env.DB.prepare('SELECT 1 FROM partners WHERE member_id=? AND partner_id=?').bind(a, b).first());
// Gère les entrées d'un autre membre : parent responsable de cet enfant, ou son conjoint.
export const actsFor = async (env: Env, actorId: string, memberId: string): Promise<boolean> =>
  (await isGuardian(env, actorId, memberId)) || (await isPartner(env, actorId, memberId));
export const isChild = async (env: Env, memberId: string): Promise<boolean> => !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? LIMIT 1').bind(memberId).first());
// Peut créer un repas : un membre qui se connecte et qui n'est pas un enfant (sans parent responsable).
export async function canCreate(env: Env, m: Pick<MemberRow, 'id' | 'is_admin' | 'email' | 'account_id'>): Promise<boolean> {
  return !!m.is_admin || (!!(m.email || m.account_id) && !(await isChild(env, m.id)));
}
export async function needManage(env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<void> {
  if (ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  fail(403, 'Réservé aux organisateurs de ce repas');
}
export const manages = async (env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<boolean> => !!ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id);
