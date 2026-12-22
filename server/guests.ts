// Meal guests: guest lists, past-meal attendees and organizers, and which meals one may see.
import {
  normalizeAudience,
  storeAudience,
  fixedList,
  today,
  isPast,
  isInvited,
  inPastList,
  dependsOnFamilies,
  type FamilyMap,
} from 'descaps-common';
import { now, json, fail } from './util.ts';
import { ownedIds, needManage } from './session.ts';
import { eventOf } from './dishes.ts';
import { cleanOwners } from './events.ts';
import * as shared from 'descaps-common';
import type { Env, Ctx, ViewerCtx, EventRow, MemberRow, AttendanceRow, OwnersBody, PresentsBody } from './types.ts';

// The rules (readAudience, isInvited, isGuest, inPastList, audienceText…) live in descaps-common.
export function cleanAudience(a: unknown): string | null {
  const r = normalizeAudience(a);
  if (r === 'empty') fail(400, 'audienceEmpty');
  return storeAudience(r);
}
// Families and freezing past meals: the shared group code.
export const familyMap = (env: Env, groupId: string): Promise<FamilyMap> => shared.familyMap(env.DB, groupId);
export const freezePast = (env: Env, ctx: ViewerCtx): Promise<void> => shared.freezePast(env.DB, ctx.g.id);
// A meal's organizers (✏️ in This meal), saved on their own.
export async function setOwners(env: Env, ctx: Ctx, eventId: string, body: OwnersBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const owners = await cleanOwners(env, ctx, body.owners);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(ev.id),
    ...owners.map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(ev.id, o)),
  ]);
  return json({ ok: true });
}
// Who was at a past meal (✏️ in This meal): the list becomes exactly these people.
// Unchecking someone who brought a dish marks them absent (their dish stays).
export async function setPresents(env: Env, ctx: Ctx, eventId: string, body: PresentsBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  if (!isPast(ev)) fail(400, 'mealNotPast');
  const known = new Set(
    (await env.DB.prepare('SELECT id FROM members WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(r => r.id),
  );
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].filter(id => known.has(id));
  if (!ids.length) fail(400, 'checkSomeone');
  const on = new Set(ids),
    t = now();
  const cooks = (
    await env.DB.prepare('SELECT DISTINCT member_id FROM dishes WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()
  ).results.map(r => r.member_id);
  const said = (
    await env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?')
      .bind(ev.id)
      .all<Pick<AttendanceRow, 'member_id' | 'status'>>()
  ).results;
  const stmts = [env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(storeAudience(fixedList(ids)), ev.id)];
  for (const r of said)
    if (!on.has(r.member_id) || r.status !== 'oui')
      stmts.push(env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, r.member_id));
  for (const id of cooks)
    if (!on.has(id))
      stmts.push(env.DB.prepare("INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,'non',?)").bind(ev.id, id, t));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
// Invited to this meal: me, my partner or one of my children.
export async function invitedFilter(env: Env, ctx: ViewerCtx, fam: FamilyMap): Promise<(e: Pick<EventRow, 'id' | 'audience'>) => boolean> {
  const kids = (
    await env.DB.prepare('SELECT child_id FROM guardians WHERE parent_id=?').bind(ctx.m.id).all<{ child_id: string }>()
  ).results.map(r => r.child_id);
  const partner = (await env.DB.prepare('SELECT partner_id FROM partners WHERE member_id=?').bind(ctx.m.id).first<{ partner_id: string }>())
    ?.partner_id;
  const ids = [ctx.m.id, ...kids, ...(partner ? [partner] : [])],
    q = ids.map(() => '?').join(',');
  // Whoever was at a meal (present, or brought a dish) sees it too, even if they were not on the guest list.
  const was = new Set(
    (
      await env.DB.prepare(
        `SELECT event_id FROM attendance WHERE member_id IN (${q}) AND status<>'non' UNION SELECT event_id FROM dishes WHERE member_id IN (${q})`,
      )
        .bind(...ids, ...ids)
        .all<{ event_id: string }>()
    ).results.map(r => r.event_id),
  );
  return e => was.has(e.id) || ids.some(id => isInvited(e, id, fam));
}
// A group organizer sees every meal. The others see the meals that are not confidential, and the
// confidential ones they (or one of their children) are invited to, or organize.
export async function visibleEvents<E extends Pick<EventRow, 'id' | 'audience' | 'confidential'>>(
  env: Env,
  ctx: ViewerCtx,
  events: E[],
  fam: FamilyMap,
): Promise<E[]> {
  if (ctx.m.is_admin || !events.some(e => e.confidential)) return events;
  const invited = await invitedFilter(env, ctx, fam),
    owned = await ownedIds(env, ctx.m.id);
  return events.filter(e => !e.confidential || owned.has(e.id) || invited(e));
}
export async function memberOf(env: Env, ctx: ViewerCtx, id: string): Promise<MemberRow> {
  const p = await env.DB.prepare('SELECT * FROM members WHERE id=? AND group_id=?').bind(id, ctx.g.id).first<MemberRow>();
  if (!p) return fail(404, 'memberNotFound');
  return p;
}
