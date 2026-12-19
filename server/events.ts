// Meals and group settings: meals, families, attendance, announcements, categories, mail settings.
import { isPast, isInvited, isGuest } from 'descaps-common';
import { now, rid, json, fail, clip, theme, validDate } from './util.ts';
import type { Lang } from 'descaps-common/i18n';
import { mailShell, encrypt, decrypt, mailFrom, checkResendKey, senderOf, sendMail, isSimulatedKey } from './mail.ts';
import { mails } from './messages.ts';
import { needAdmin, isChild, canCreate, needManage, manages, recipientLang } from './session.ts';
import { eventOf, needActFor } from './dishes.ts';
import { cleanAudience, familyMap, freezePast, memberOf } from './guests.ts';
import { adminCount } from './members.ts';
import * as shared from 'descaps-common';
import type { Env, Ctx, ViewerCtx, MemberRow, CountRow, EventBody, FamiliesBody, AttendanceBody, AnnounceBody, CategoriesBody, RenameBody, MailBody } from './types.ts';

// Co-organizers: active members who log in, not children.
export async function cleanOwners(env: Env, ctx: ViewerCtx, list: unknown): Promise<string[]> {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(String))].slice(0, 10);
  for (const id of ids) {
    const p = await memberOf(env, ctx, id);
    if (!p.active || !(p.email || p.account_id) || (await isChild(env, id))) fail(400, 'cannotOrganize', { name: p.name });
  }
  // Without organizers of its own, a meal is managed by the group's organizers: only they may leave it so.
  if (!ids.length && !ctx.m.is_admin) fail(400, 'mealKeepsOrganizer');
  return ids;
}
export async function saveEvent(env: Env, ctx: Ctx, id: string | null, body: EventBody): Promise<Response> {
  if (id) await needManage(env, ctx, await eventOf(env, ctx, id));
  else if (!(await canCreate(env, ctx.m))) fail(403, 'askAdultToCreate');
  const owners = body.owners === undefined ? undefined : await cleanOwners(env, ctx, body.owners);
  const title = clip(body.title, 80);
  if (!title) fail(400, 'mealTitleRequired');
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
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM events WHERE group_id=?').bind(ctx.g.id).first<CountRow>())!.n;
  if (n >= 300) fail(400, 'tooManyMeals');
  const nid = rid(9);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,note,locked,confidential,created,audience) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(nid, ctx.g.id, ...f, now(), aud ?? null),
    ...[...new Set([ctx.m.id, ...(owners || [])])].map(o => env.DB.prepare('INSERT INTO event_owners (event_id,member_id) VALUES (?,?)').bind(nid, o))
  ]);
  return json({ id: nid });
}
export async function deleteEvent(env: Env, ctx: Ctx, id: string): Promise<Response> {
  await needManage(env, ctx, await eventOf(env, ctx, id));
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM events WHERE group_id=?').bind(ctx.g.id).first<CountRow>())!.n;
  if (n <= 1) fail(400, 'groupKeepsMeal');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM reactions WHERE dish_id IN (SELECT id FROM dishes WHERE event_id=?)').bind(id),
    env.DB.prepare('DELETE FROM dishes WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM attendance WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM event_owners WHERE event_id=?').bind(id),
    env.DB.prepare('DELETE FROM events WHERE id=?').bind(id)
  ]);
  return json({ ok: true });
}
export async function saveFamilies(env: Env, ctx: Ctx, body: FamiliesBody): Promise<Response> {
  await shared.saveFamilies(env.DB, ctx, body.families);
  return json({ ok: true });
}
// The answers, as stored in attendance.status (data, not text: the UI shows them in each language).
export const STATUSES: string[] = ['oui', 'non', 'peut-etre'];
export async function setAttendance(env: Env, ctx: Ctx, eventId: string, body: AttendanceBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  const p = await memberOf(env, ctx, String(body.member_id || ctx.m.id));
  await needActFor(env, ctx, p.id, ev);
  const cooked = await env.DB.prepare('SELECT 1 FROM dishes WHERE event_id=? AND member_id=? LIMIT 1').bind(ev.id, p.id).first();
  // Past meal: an organizer may record the attendance of any member.
  if (!cooked && !(isPast(ev) && (await manages(env, ctx, ev))) && !isGuest(ev, p, await familyMap(env, ctx.g.id))) fail(400, 'notInvited', { name: p.name });
  if (body.status === null) await env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, p.id).run();
  else {
    if (!STATUSES.includes(body.status as string)) fail(400, 'unknownAnswer'); // untrusted value
    await env.DB.prepare('INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,?,?) ON CONFLICT(event_id,member_id) DO UPDATE SET status=excluded.status, updated=excluded.updated')
      .bind(ev.id, p.id, body.status, now()).run();
  }
  return json({ ok: true });
}
// "Announce the meal": an email to every guest who has an email and did not answer "no".
// With body.kind = 'reminder' ('rappel' in earlier versions): the menu is taking shape, come give your opinion
// (and answer / offer a dish).
export async function announce(env: Env, req: Request, ctx: Ctx, eventId: string, body: AnnounceBody, lang: Lang): Promise<Response> {
  const reminder = body?.kind === 'reminder' || body?.kind === 'rappel';
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const sender = await senderOf(env, ctx.g);
  if (!sender) return fail(400, 'noMailConfigured');
  const fam = await familyMap(env, ctx.g.id);
  const no = new Set((await env.DB.prepare("SELECT member_id FROM attendance WHERE event_id=? AND status='non'").bind(ev.id).all<{ member_id: string }>()).results.map(r => r.member_id));
  const list = (await env.DB.prepare('SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL ORDER BY name COLLATE NOCASE').bind(ctx.g.id).all<MemberRow & { email: string }>()).results
    .filter(p => isInvited(ev, p.id, fam) && !no.has(p.id)).slice(0, 60);
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}/menu/${ev.id}`;
  const dishes = (await env.DB.prepare('SELECT member_id FROM dishes WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()).results;
  const said = new Set((await env.DB.prepare('SELECT member_id FROM attendance WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()).results.map(r => r.member_id));
  const sent: string[] = [], failed: string[] = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600));
    // Each guest gets it in their own language when their account has one, else in the organizer's.
    const to = await recipientLang(env, p.account_id, lang), L = mails(to), when = L.when({ date: ev.date, place: ev.place });
    const first = p.name.split(' ')[0], mine = dishes.filter(x => x.member_id === p.id).length;
    const common = { first, title: ev.title, when, dishes: dishes.length, url, email: p.email, canReply: !!ctx.m.email };
    const m = reminder ? L.reminder({ ...common, answered: said.has(p.id), mine })
      : L.announce({ ...common, inviter: ctx.m.name.split(' ')[0], note: ev.note });
    try {
      await sendMail(env, sender, p.email, m.subject, mailShell(ctx.g.name, m.html, to), m.text, ctx.m.email || undefined);
      sent.push(p.name);
    } catch { failed.push(p.name); }
  }
  return json({ sent, failed });
}
export async function saveCategories(env: Env, ctx: Ctx, body: CategoriesBody): Promise<Response> {
  needAdmin(ctx.m);
  const list = (Array.isArray(body.categories) ? body.categories : []).slice(0, 40);
  if (!list.length) fail(400, 'categoryRequired');
  const current = (await env.DB.prepare('SELECT id FROM categories WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(c => c.id);
  const keep = new Set<string>(), stmts: D1PreparedStatement[] = [];
  list.forEach((c, i) => {
    const name = clip(c.name, 40);
    if (!name) fail(400, 'categoryNameRequired');
    const id = c.id && current.includes(c.id) ? c.id : rid(6);
    keep.add(id);
    stmts.push(env.DB.prepare(
      'INSERT INTO categories (id,group_id,name,emoji,pos) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, emoji=excluded.emoji, pos=excluded.pos'
    ).bind(id, ctx.g.id, name, clip(c.emoji, 16), i));
  });
  for (const id of current) {
    if (keep.has(id)) continue;
    if ((await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE category_id=?').bind(id).first<CountRow>())!.n)
      fail(400, 'categoryHasDishes');
    stmts.push(env.DB.prepare('DELETE FROM categories WHERE id=?').bind(id));
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
}
export async function renameGroup(env: Env, ctx: Ctx, body: RenameBody): Promise<Response> {
  await shared.renameGroup(env.DB, ctx, body.name);
  return json({ ok: true });
}
// Organize → Emails: save the group's key and address, then send oneself a test email.
export async function saveMail(env: Env, req: Request, ctx: Ctx, body: MailBody, lang: Lang): Promise<Response> {
  needAdmin(ctx.m);
  if (body.remove) {
    await env.DB.prepare('UPDATE groups SET mail_key=NULL, mail_from=NULL WHERE id=?').bind(ctx.g.id).run();
    return json({ ok: true });
  }
  const from = mailFrom(body.mailFrom, ctx.g.name);
  const typed = String(body.resendKey || '').trim();
  let enc = ctx.g.mail_key;
  if (typed) enc = await encrypt(env, isSimulatedKey(env, typed) ? 'simulated' : checkResendKey(typed));
  if (!enc) return fail(400, 'groupMailKeyRequired');
  if (!ctx.m.email) return fail(400, 'addEmailForTest');
  const sender = { key: await decrypt(env, enc), from, own: true };
  const m = mails(lang).testMail({ name: ctx.m.name, group: ctx.g.name, from });
  await sendMail(env, sender, ctx.m.email, m.subject, mailShell(ctx.g.name, m.html, lang), m.text);
  // Only settings that just worked are saved.
  await env.DB.prepare('UPDATE groups SET mail_key=?, mail_from=? WHERE id=?').bind(enc, from, ctx.g.id).run();
  return json({ ok: true });
}
export async function leaveGroup(env: Env, ctx: Ctx): Promise<Response> {
  if (shared.isOwner(ctx.g, ctx.m)) fail(400, 'ownerCannotLeave');
  if (ctx.m.is_admin && (await adminCount(env, ctx)) <= 1) fail(400, 'onlyOrganizerLeaving');
  return removeMemberSelf(env, ctx);
}
export async function removeMemberSelf(env: Env, ctx: Ctx): Promise<Response> {
  const used = (await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE member_id=?').bind(ctx.m.id).first<CountRow>())!.n;
  if (used) await env.DB.prepare('UPDATE members SET active=0, email=NULL, is_admin=0, account_id=NULL, link_hash=NULL WHERE id=?').bind(ctx.m.id).run();
  else await env.DB.prepare('DELETE FROM members WHERE id=?').bind(ctx.m.id).run();
  return json({ ok: true });
}
