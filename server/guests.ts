// Meal guests: guest lists, past-meal attendees and organizers, and which meals one may see.
import { normalizeAudience, fixedList, today, isPast, isInvited, inPastList, dependsOnFamilies } from '../shared/audience.ts';
import { now, json, fail } from './util.ts';
import { ownedIds, needManage } from './session.ts';
import { eventOf } from './dishes.ts';
import { cleanOwners } from './events.ts';
import type { FamilyMap } from '../shared/audience.ts';
import type { Env, Ctx, ViewerCtx, EventRow, MemberRow, AttendanceRow, OwnersBody, PresentsBody } from './types.ts';

// The rules (parseAud, isInvited, isGuest, inPastList, audienceText…) live in shared/audience.ts.
export function cleanAudience(a: unknown): string | null {
  const r = normalizeAudience(a);
  if (r === 'empty') fail(400, 'Choisis au moins une famille ou une personne à inviter');
  return r && JSON.stringify(r);
}
export async function familyMap(env: Env, groupId: string): Promise<FamilyMap> {
  const rows = (await env.DB.prepare('SELECT mf.member_id, mf.family_id FROM member_families mf JOIN families f ON f.id=mf.family_id WHERE f.group_id=?').bind(groupId).all<{ member_id: string; family_id: string }>()).results;
  const map: FamilyMap = {};
  for (const r of rows) (map[r.member_id] ||= []).push(r.family_id);
  return map;
}
// Avant de changer les familles ou les membres, on fige la liste des repas passés qui en dépendent :
// un bébé ou un nouveau conjoint ne doit pas apparaître dans les repas d'avant son arrivée.
export async function freezePast(env: Env, ctx: ViewerCtx): Promise<void> {
  const evs = (await env.DB.prepare('SELECT id, audience FROM events WHERE group_id=? AND date IS NOT NULL AND date < ?').bind(ctx.g.id, today()).all<Pick<EventRow, 'id' | 'audience'>>()).results
    .filter(dependsOnFamilies);
  if (!evs.length) return;
  const members = (await env.DB.prepare('SELECT id, active, in_memory FROM members WHERE group_id=?').bind(ctx.g.id).all<Pick<MemberRow, 'id' | 'active' | 'in_memory'>>()).results;
  const fam = await familyMap(env, ctx.g.id);
  const stmts: D1PreparedStatement[] = [];
  for (const e of evs) {
    const ids = members.filter(p => inPastList(e, p, fam)).map(p => p.id);
    if (ids.length) stmts.push(env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(JSON.stringify(fixedList(ids)), e.id));
  }
  if (stmts.length) await env.DB.batch(stmts);
}
// Les organisateurs d'un repas (✏️ dans Ce repas), enregistrés à part.
export async function setOwners(env: Env, ctx: Ctx, eventId: string, body: OwnersBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const owners = await cleanOwners(env, ctx, body.owners);
  await env.DB.batch([env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(ev.id),
    ...owners.map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(ev.id, o))]);
  return json({ ok: true });
}
// Les présents d'un repas passé (✏️ dans Ce repas) : la liste devient exactement ces personnes.
// Décocher quelqu'un qui a apporté un plat le note absent (son plat reste).
export async function setPresents(env: Env, ctx: Ctx, eventId: string, body: PresentsBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  if (!isPast(ev)) fail(400, 'Ce repas n\'est pas encore passé');
  const known = new Set((await env.DB.prepare('SELECT id FROM members WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(r => r.id));
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))].filter(id => known.has(id));
  if (!ids.length) fail(400, 'Coche au moins une personne');
  const on = new Set(ids), t = now();
  const cooks = (await env.DB.prepare('SELECT DISTINCT member_id FROM dishes WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()).results.map(r => r.member_id);
  const said = (await env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?').bind(ev.id).all<Pick<AttendanceRow, 'member_id' | 'status'>>()).results;
  const stmts = [env.DB.prepare('UPDATE events SET audience=? WHERE id=?').bind(JSON.stringify(fixedList(ids)), ev.id)];
  for (const r of said) if (!on.has(r.member_id) || r.status !== 'oui')
    stmts.push(env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, r.member_id));
  for (const id of cooks) if (!on.has(id))
    stmts.push(env.DB.prepare("INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,'non',?)").bind(ev.id, id, t));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
// Invité à ce repas : moi, mon conjoint ou un de mes enfants.
export async function invitedFilter(env: Env, ctx: ViewerCtx, fam: FamilyMap): Promise<(e: Pick<EventRow, 'id' | 'audience'>) => boolean> {
  const kids = (await env.DB.prepare('SELECT child_id FROM guardians WHERE parent_id=?').bind(ctx.m.id).all<{ child_id: string }>()).results.map(r => r.child_id);
  const partner = (await env.DB.prepare('SELECT partner_id FROM partners WHERE member_id=?').bind(ctx.m.id).first<{ partner_id: string }>())?.partner_id;
  const ids = [ctx.m.id, ...kids, ...(partner ? [partner] : [])], q = ids.map(() => '?').join(',');
  // Qui était à un repas (présent ou un plat apporté) le voit aussi, même s'il n'était pas sur la liste d'invités.
  const was = new Set((await env.DB.prepare(`SELECT event_id FROM attendance WHERE member_id IN (${q}) AND status<>'non' UNION SELECT event_id FROM dishes WHERE member_id IN (${q})`)
    .bind(...ids, ...ids).all<{ event_id: string }>()).results.map(r => r.event_id));
  return e => was.has(e.id) || ids.some(id => isInvited(e, id, fam));
}
// Un organisateur du groupe voit tous les repas. Les autres voient les repas non confidentiels,
// et les repas confidentiels où eux (ou un de leurs enfants) sont invités, ou qu'ils organisent.
export async function visibleEvents<E extends Pick<EventRow, 'id' | 'audience' | 'confidential'>>(env: Env, ctx: ViewerCtx, events: E[], fam: FamilyMap): Promise<E[]> {
  if (ctx.m.is_admin || !events.some(e => e.confidential)) return events;
  const invited = await invitedFilter(env, ctx, fam), owned = await ownedIds(env, ctx.m.id);
  return events.filter(e => !e.confidential || owned.has(e.id) || invited(e));
}
export async function memberOf(env: Env, ctx: ViewerCtx, id: string): Promise<MemberRow> {
  const p = await env.DB.prepare('SELECT * FROM members WHERE id=? AND group_id=?').bind(id, ctx.g.id).first<MemberRow>();
  if (!p) return fail(404, 'Membre introuvable');
  return p;
}
