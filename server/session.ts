// Sessions and permissions: who is signed in (descaps-common's shared accounts), their membership, who may manage what.
import { SESSION_DAYS, now, fail, sessionCookie } from './util.ts';
import * as shared from 'descaps-common';
import {
  membership as sharedMembership,
  accountLang,
  accountsConfig,
  sessionAccount,
  openSession,
  accountOfEmail,
  type AccountsConfig,
  type Lang,
} from 'descaps-common';
import { pickLang } from 'descaps-common/i18n';
import type { Env, User, Ctx, ViewerCtx, MemberRow, GroupRow } from './types.ts';

/** The descaps-wide account code's settings: the shared database (Potluck's own) and ACCOUNTS_SECRET, which every app
 *  of descaps.ca holds. A local run (DEV=1) may go without the secret, and the tests (DEV=1 and BREACH_CHECK=0) skip
 *  the breached-password check, which asks a web service; it always runs otherwise. */
export const accounts = (env: Env): AccountsConfig =>
  accountsConfig(env.DB, env.ACCOUNTS_SECRET || (env.DEV === '1' ? 'dev-only-secret' : undefined), env.DEV === '1', {
    breachCheck: !(env.DEV === '1' && env.BREACH_CHECK === '0'),
  });
/** The signed-in account (descaps-common's session lookup: an expired session is deleted, a live one extended daily). */
export async function currentUser(env: Env, req: Request): Promise<User | null> {
  const a = await sessionAccount(env.DB, req);
  return a && { id: a.id, email: a.email, lang: a.lang, password: a.password, hash: a.hash, token: a.token, refresh: a.refresh };
}
// Opens a session for an account: returns the SQL statement and the cookie to set.
export async function newSession(env: Env, req: Request, accountId: string): Promise<{ stmt: D1PreparedStatement; cookie: string }> {
  const s = await openSession(env.DB, req, accountId);
  return { stmt: s.stmt, cookie: sessionCookie(s.token, SESSION_DAYS * 86400) };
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
  new Set(
    (await env.DB.prepare('SELECT event_id FROM event_owners WHERE member_id=?').bind(memberId).all<{ event_id: string }>()).results.map(
      r => r.event_id,
    ),
  );
export const eventOwners = async (env: Env, eventId: string): Promise<string[]> =>
  (await env.DB.prepare('SELECT member_id FROM event_owners WHERE event_id=?').bind(eventId).all<{ member_id: string }>()).results.map(
    r => r.member_id,
  );
export const isGuardian = (env: Env, parentId: string, childId: string): Promise<boolean> => shared.isGuardian(env.DB, parentId, childId);
export const isPartner = (env: Env, a: string, b: string): Promise<boolean> => shared.isPartner(env.DB, a, b);
// Manages another member's entries: a parent responsible for that child, or their partner.
export const actsFor = (env: Env, actorId: string, memberId: string): Promise<boolean> => shared.actsFor(env.DB, actorId, memberId);
export const isChild = async (env: Env, memberId: string): Promise<boolean> =>
  !!(await env.DB.prepare('SELECT 1 FROM guardians WHERE child_id=? LIMIT 1').bind(memberId).first());
// May create a meal: a member who logs in and is not a child (has no responsible parent).
export async function canCreate(env: Env, m: Pick<MemberRow, 'id' | 'is_admin' | 'email' | 'account_id'>): Promise<boolean> {
  return !!m.is_admin || (!!(m.email || m.account_id) && !(await isChild(env, m.id)));
}
export async function needManage(env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<void> {
  if (ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  fail(403, 'mealOrganizersOnly');
}
export const manages = async (env: Env, ctx: ViewerCtx, ev: { id: string }): Promise<boolean> =>
  !!ctx.m.is_admin || (await eventOwners(env, ev.id)).includes(ctx.m.id);
// The language of a person known only by email (a login or creation code): this browser's choice first, then the
// account's, then the browser's languages. The caller's language when the account is unknown.
export async function emailLang(env: Env, req: Request, email: string): Promise<Lang> {
  return pickLang(req, await accountLang(env.DB, (await accountOfEmail(env.DB, email))?.id));
}
// The language of an email to another person: their account's choice when known, else the sender's.
export const recipientLang = async (env: Env, accountId: string | null | undefined, fallback: Lang): Promise<Lang> =>
  (await accountLang(env.DB, accountId)) ?? fallback;
