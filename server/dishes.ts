// Dishes: adding, editing, removing and reacting to dishes.
import { isPast, isGuest } from 'descaps-common';
import { EMOJIS, DOUBTS, TAGS, now, rid, json, fail, clip, cleanUrl } from './util.ts';
import { eventOwners, manages, actsFor } from './session.ts';
import { familyMap, visibleEvents, memberOf } from './guests.ts';
import type { Env, Ctx, ViewerCtx, EventRow, DishRow, DishBody, ReactBody } from './types.ts';

export function dishFields(body: DishBody) {
  const d = {
    category_id: clip(body.category_id, 40),
    real_name: clip(body.real_name, 160),
    fancy: clip(body.fancy, 400),
    note: clip(body.note, 400),
    url: cleanUrl(body.url),
    tags: (Array.isArray(body.tags) ? body.tags : []).filter(t => TAGS.includes(t)).join(',') || null,
  };
  if (!d.real_name && !d.fancy) fail(400, 'dishNameRequired');
  return d;
}
export async function eventOf(env: Env, ctx: ViewerCtx, id: string | undefined, forEdit?: boolean): Promise<EventRow> {
  if (!id) return fail(404, 'mealNotFound'); // D1 rejects an undefined binding
  const ev = await env.DB.prepare('SELECT * FROM events WHERE id=? AND group_id=?').bind(id, ctx.g.id).first<EventRow>();
  if (!ev) return fail(404, 'mealNotFound');
  if (!ctx.m.is_admin && ev.confidential && !(await visibleEvents(env, ctx, [ev], await familyMap(env, ctx.g.id))).length)
    fail(404, 'mealNotFound');
  if (forEdit && ev.locked && !(await manages(env, ctx, ev))) fail(403, 'mealLocked');
  return ev;
}
export async function checkCategory(env: Env, ctx: ViewerCtx, id: string | null): Promise<void> {
  if (id && !(await env.DB.prepare('SELECT id FROM categories WHERE id=? AND group_id=?').bind(id, ctx.g.id).first()))
    fail(400, 'unknownCategory');
}
// Acting for a member: oneself, an organizer, their partner, or a parent responsible for that child.
export async function needActFor(env: Env, ctx: ViewerCtx, memberId: string, ev?: { id: string }): Promise<void> {
  if (memberId === ctx.m.id || ctx.m.is_admin) return;
  if (ev && (await eventOwners(env, ev.id)).includes(ctx.m.id)) return;
  if (!(await actsFor(env, ctx.m.id, memberId))) fail(403, 'dishesActForOnly');
}
export async function createDish(env: Env, ctx: Ctx, body: DishBody): Promise<Response> {
  const ev = await eventOf(env, ctx, body.event_id, true);
  const d = dishFields(body);
  await checkCategory(env, ctx, d.category_id);
  let member = ctx.m.id;
  if (body.member_id && body.member_id !== ctx.m.id) {
    member = (await memberOf(env, ctx, body.member_id)).id;
    await needActFor(env, ctx, member, ev);
  }
  if (!(await manages(env, ctx, ev)) && !isGuest(ev, await memberOf(env, ctx, member), await familyMap(env, ctx.g.id)))
    fail(403, 'mealGuestsOnly');
  const id = rid(9);
  await env.DB.prepare(
    'INSERT INTO dishes (id,group_id,event_id,member_id,category_id,real_name,fancy,note,tags,url,created,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  )
    .bind(id, ctx.g.id, ev.id, member, d.category_id, d.real_name, d.fancy, d.note, d.tags, d.url, now(), ctx.m.id)
    .run();
  return json({ id });
}
// A past meal stays editable dish by dish (to say what it really was), even when locked,
// but no dish can be removed from it.
export async function editableDish(env: Env, ctx: Ctx, id: string, keepPast?: boolean): Promise<DishRow & { ev: EventRow }> {
  const d = await env.DB.prepare('SELECT * FROM dishes WHERE id=? AND group_id=?').bind(id, ctx.g.id).first<DishRow & { ev: EventRow }>();
  if (!d) return fail(404, 'dishGone');
  d.ev = await eventOf(env, ctx, d.event_id, !(keepPast && isPast(await eventOf(env, ctx, d.event_id))));
  await needActFor(env, ctx, d.member_id, d.ev);
  return d;
}
export async function updateDish(env: Env, ctx: Ctx, id: string, body: DishBody): Promise<Response> {
  const old = await editableDish(env, ctx, id, true);
  const d = dishFields(body);
  await checkCategory(env, ctx, d.category_id);
  let member = old.member_id;
  if (body.member_id && body.member_id !== old.member_id) {
    member = (await memberOf(env, ctx, body.member_id)).id;
    await needActFor(env, ctx, member, old.ev);
  }
  await env.DB.prepare(
    'UPDATE dishes SET category_id=?, real_name=?, fancy=?, note=?, tags=?, url=?, member_id=?, updated=?, updated_by=? WHERE id=?',
  )
    .bind(d.category_id, d.real_name, d.fancy, d.note, d.tags, d.url, member, now(), ctx.m.id, id)
    .run();
  return json({ ok: true });
}
export async function deleteDish(env: Env, ctx: Ctx, id: string): Promise<Response> {
  await editableDish(env, ctx, id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reactions WHERE dish_id=?').bind(id),
    env.DB.prepare('DELETE FROM dishes WHERE id=?').bind(id),
  ]);
  return json({ ok: true });
}
export async function react(env: Env, ctx: Ctx, id: string, body: ReactBody): Promise<Response> {
  const emoji = body.emoji as string; // untrusted: checked against EMOJIS just below
  if (!EMOJIS.includes(emoji)) fail(400, 'unknownReaction');
  if (!(await env.DB.prepare('SELECT id FROM dishes WHERE id=? AND group_id=?').bind(id, ctx.g.id).first())) fail(404, 'dishGone');
  const r = await env.DB.prepare('DELETE FROM reactions WHERE dish_id=? AND member_id=? AND emoji=?').bind(id, ctx.m.id, emoji).run();
  if (!r.meta.changes) {
    const other = EMOJIS.filter(e => DOUBTS.includes(e) !== DOUBTS.includes(emoji) || (DOUBTS.includes(e) && e !== emoji));
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM reactions WHERE dish_id=? AND member_id=? AND emoji IN (${other.map(() => '?').join(',')})`).bind(
        id,
        ctx.m.id,
        ...other,
      ),
      env.DB.prepare('INSERT INTO reactions (dish_id,member_id,emoji) VALUES (?,?,?)').bind(id, ctx.m.id, emoji),
    ]);
  }
  return json({ ok: true });
}
