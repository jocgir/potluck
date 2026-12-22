// Members: inviting them, their personal links, their avatars, and what they edit themselves (profile). Adding,
// editing and removing members is « Manage the group » (server/manage.ts).
import { now, rid, json, fail } from './util.ts';
import type { Lang } from 'descaps-common/i18n';
import { cleanDiet } from './diet.ts';
import { mailShell, senderOf, sendMail } from './mail.ts';
import { mails } from './messages.ts';
import { inviteHash } from 'descaps-common';
import { needAdmin, actsFor, recipientLang } from './session.ts';
import { memberOf } from './guests.ts';
import * as shared from 'descaps-common';
import type { Env, Ctx, MemberRow, MemberBody } from './types.ts';

// Those who never came: active members with an email, never logged in and no link used.
export const notYetSQL =
  'SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL AND last_seen IS NULL AND account_id IS NULL ORDER BY name COLLATE NOCASE';
export async function inviteAll(env: Env, req: Request, ctx: Ctx, lang: Lang): Promise<Response> {
  needAdmin(ctx.m);
  if (!(await senderOf(env, ctx.g))) fail(400, 'noMailConfigured');
  const list = (await env.DB.prepare(notYetSQL).bind(ctx.g.id).all<MemberRow>()).results.slice(0, 40);
  const sent: string[] = [],
    failed: string[] = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600)); // Resend accepts about 2 emails per second
    try {
      await sendInvite(env, req, ctx, p, lang);
      sent.push(p.name);
    } catch (e) {
      failed.push(p.name);
    }
  }
  return json({ sent, failed });
}
export async function sendInvite(
  env: Env,
  req: Request,
  ctx: Ctx,
  p: Pick<MemberRow, 'id' | 'name' | 'email'> & Partial<Pick<MemberRow, 'account_id'>>,
  senderLang: Lang,
): Promise<void> {
  // In the invited person's language when their account has one, else in the organizer's.
  if (!p.email) return fail(400, 'memberNoEmail');
  const sender = await senderOf(env, ctx.g),
    lang = await recipientLang(env, p.account_id, senderLang);
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}`;
  const ev = await env.DB.prepare('SELECT title FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC LIMIT 1')
    .bind(ctx.g.id)
    .first<{ title: string }>();
  const m = mails(lang).invite({
    name: p.name,
    inviter: ctx.m.name,
    meal: ev ? ev.title : null,
    url,
    email: p.email,
    canReply: !!ctx.m.email,
    group: ctx.g.name,
  });
  await sendMail(env, sender, p.email, m.subject, mailShell(ctx.g.name, m.html, lang), m.text, ctx.m.email || undefined);
  await env.DB.prepare('UPDATE members SET invited=? WHERE id=?').bind(now(), p.id).run();
}
export async function makeMemberLink(env: Env, ctx: Ctx, id: string): Promise<Response> {
  needAdmin(ctx.m);
  const p = await memberOf(env, ctx, id);
  if (!p.active) fail(400, 'memberInactive');
  const token = rid(18);
  await env.DB.prepare('UPDATE members SET link_hash=?, link_created=? WHERE id=?')
    .bind(await inviteHash(token), now(), p.id)
    .run();
  return json({ token });
}
// The member rules (fields, organizers, owner, partners, parents): the shared group code.
export const adminCount = (env: Env, ctx: Ctx): Promise<number> => shared.adminCount(env.DB, ctx.g.id);
// Avatar: an emoji (a few characters) or a small photo already shrunk by the browser.
export function cleanAvatar(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
    if (s.length > 80000) fail(400, 'photoTooBig');
    return s;
  }
  if (s.startsWith('data:') || /[<>&"]/.test(s)) fail(400, 'avatarInvalid');
  return [...s].slice(0, 10).join('') || null;
}
export const avatarStmt = (env: Env, id: string, v: unknown): D1PreparedStatement => {
  const a = cleanAvatar(v);
  return env.DB.prepare('UPDATE members SET avatar=?, avatar_v=? WHERE id=?').bind(
    a,
    a?.startsWith('data:') ? Date.now().toString(36) : null,
    id,
  );
};
export async function avatarImage(env: Env, ctx: Ctx, id: string): Promise<Response> {
  const r = await env.DB.prepare('SELECT avatar FROM members WHERE id=? AND group_id=?')
    .bind(id, ctx.g.id)
    .first<Pick<MemberRow, 'avatar'>>();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(r?.avatar || '');
  if (!m) return fail(404, 'noPhoto');
  const bin = atob(m[2]),
    bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable' } });
}
/** PUT /members/:id: a member's own name, dietary needs and avatar (their profile), or the dietary needs and avatar of
 *  someone they act for (a child they are responsible for, their partner). The managers' changes go through
 *  « Manage the group » (server/manage.ts). */
export async function updateMember(env: Env, ctx: Ctx, id: string, body: MemberBody): Promise<Response> {
  await memberOf(env, ctx, id);
  const stmts: D1PreparedStatement[] = [];
  if (id === ctx.m.id) {
    if (body.name !== undefined) stmts.push(...(await shared.updateMemberStmts(env.DB, ctx, id, { name: body.name })));
  } else if (!(await actsFor(env, ctx.m.id, id))) fail(403, 'dietSelfOnly');
  if (body.diet !== undefined) stmts.push(env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(body.diet), id));
  if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
  if (!stmts.length) fail(400, 'nothingToSave');
  await env.DB.batch(stmts);
  return json({ ok: true });
}
