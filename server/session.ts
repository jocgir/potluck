// Sessions and permissions: who is logged in, their membership, who may manage what.
import { DAY, SESSION_DAYS, COOKIE, now, rid, fail, clip, sha256, readCookies, sessionCookie } from './util.ts';
import * as shared from 'descaps-common';
import { membership as sharedMembership } from 'descaps-common';
import { accountLang, type Lang } from 'descaps-common';
import { isLang, pickLang } from 'descaps-common/i18n';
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
  const refresh = Date.parse(s.seen) < Date.now() - DAY; // extends the session once a day
  if (refresh) await env.DB.prepare('UPDATE sessions SET seen=? WHERE hash=?').bind(now(), hash).run();
  const acc = await env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(s.account_id).first<AccountRow>();
  if (!acc) return null;
  return { id: acc.id, email: acc.email, lang: isLang(acc.lang) ? acc.lang : null, hash, token, refresh };
}
// Opens a session for an account: returns the SQL statement and the cookie to set.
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
// Membership, organizers and links between members: the shared group code (descaps-common).
export async function membership(env: Env, user: User, groupId: string): Promise<Ctx> {
  const { m, g } = await sharedMembership(env.DB, user, groupId);
  if (!m.last_seen || Date.parse(m.last_seen) < Date.now() - 60000)
    await env.DB.prepare('UPDATE members SET last_seen=? WHERE id=?').bind(now(), m.id).run();
  return { m: m as MemberRow, g: g as GroupRow, user };
}
export { needAdmin, MINE } from 'descaps-common';
// Meals: the group has organizers (is_admin); each meal also has its own (event_owners).
export const ownedIds = async (env: Env, memberId: string): Promise<Set<string>> =>
  new Set((await env.DB.prepare('SELECT event_id FROM event_owners WHERE member_id=?').bind(memberId).all<{ event_id: string }>()).results.map(r => r.event_id));
export const eventOwners = async (env: Env, eventId: string): Promise<string[]> =>
  (await env.DB.prepare('SELECT member_id FROM event_owners WHERE event_id=?').bind(eventId).all<{ member_id: string }>()).results.map(r => r.member_id);
export const isGuardian = (env: Env, parentId: string, childId: string): Promise<boolean> => shared.isGuardian(env.DB, parentId, childId);
export const isPartner = (env: Env, a: string, b: string): Promise<boolean> => shared.isPartner(env.DB, a, b);
// Manages another member's entries: a parent responsible for that child, or their partner.
export const actsFor = (env: Env, actorId: string, memberId: string): Promise<boolean> => shared.actsFor(env.DB, actorId, memberId);
export const isChild = async (env: Env, memberId: string): Promise<boolean> => !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? LIMIT 1').bind(memberId).first());
// May create a meal: a member who logs in and is not a child (has no responsible parent).
export async function canCreate(env: Env, m: Pick<MemberRow, 'id' | 'is_admin' | 'email' | 'account_id'>): Promise<boolean> {
  return !!m.is_admin || (!!(m.email || m.account_id) && !(await isChild(env, m.id)));
}
export async function needManage(env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<void> {
  if (ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  fail(403, 'mealOrganizersOnly');
}
export const manages = async (env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<boolean> => !!ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id);
// The language of a person known only by email (a login or creation code): this browser's choice first, then the
// account's, then the browser's languages. The caller's language when the account is unknown.
export async function emailLang(env: Env, req: Request, email: string): Promise<Lang> {
  const a = await env.DB.prepare('SELECT id FROM accounts WHERE email=?').bind(email).first<Pick<AccountRow, 'id'>>();
  return pickLang(req, await accountLang(env.DB, a?.id));
}
// The language of an email to another person: their account's choice when known, else the sender's.
export const recipientLang = async (env: Env, accountId: string | null | undefined, fallback: Lang): Promise<Lang> =>
  (await accountLang(env.DB, accountId)) ?? fallback;
