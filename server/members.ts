// Members: adding, editing, removing and inviting members.
import { now, rid, json, fail, sha256 } from './util.ts';
import { cleanDiet } from './diet.ts';
import { appName, esc, mailShell, senderOf, sendMail } from './mail.ts';
import { needAdmin, actsFor, isPartner } from './session.ts';
import { memberOf } from './guests.ts';
import * as shared from '../commun/groupes/index.ts';
import type { Env, Ctx, MemberRow, MemberBody } from './types.ts';

// Ceux qui ne sont jamais venus : membres actifs avec courriel, sans connexion ni lien utilisé.
export const notYetSQL = "SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL AND last_seen IS NULL AND account_id IS NULL ORDER BY name COLLATE NOCASE";
export async function inviteAll(env: Env, req: Request, ctx: Ctx): Promise<Response> {
  needAdmin(ctx.m);
  if (!(await senderOf(env, ctx.g, appName(req)))) fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  const list = (await env.DB.prepare(notYetSQL).bind(ctx.g.id).all<MemberRow>()).results.slice(0, 40);
  const sent: string[] = [], failed: string[] = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600)); // Resend accepte environ 2 envois par seconde
    try { await sendInvite(env, req, ctx, p); sent.push(p.name); } catch (e) { failed.push(p.name); }
  }
  return json({ sent, failed });
}
export async function sendInvite(env: Env, req: Request, ctx: Ctx, p: Pick<MemberRow, 'id' | 'name' | 'email'>): Promise<void> {
  if (!p.email) return fail(400, 'Ce membre n\'a pas de courriel');
  const sender = await senderOf(env, ctx.g, appName(req));
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}`;
  const ev = await env.DB.prepare('SELECT title FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC LIMIT 1').bind(ctx.g.id).first<{ title: string }>();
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
export async function makeMemberLink(env: Env, ctx: Ctx, id: string): Promise<Response> {
  needAdmin(ctx.m);
  const p = await memberOf(env, ctx, id);
  if (!p.active) fail(400, 'Ce membre est inactif');
  const token = rid(18);
  await env.DB.prepare('UPDATE members SET link_hash=?, link_created=? WHERE id=?').bind(await sha256('lien:' + token), now(), p.id).run();
  return json({ token });
}
// Les règles des membres (champs, gestionnaires, propriétaire, couples, parents) : le code commun des groupes.
export const adminCount = (env: Env, ctx: Ctx): Promise<number> => shared.adminCount(env.DB, ctx.g.id);
export async function addMember(env: Env, req: Request, ctx: Ctx, body: MemberBody): Promise<Response> {
  const m = await shared.addMember(env.DB, ctx, body);
  let mailed = false;
  // Sans envoi de courriels configuré, l'organisateur transmet plutôt le lien personnel.
  if (body.send && m.email && await senderOf(env, ctx.g, appName(req))) { await sendInvite(env, req, ctx, m); mailed = true; }
  return json({ id: m.id, mailed });
}
// Avatar : un emoji (quelques caractères) ou une petite photo déjà réduite par le navigateur.
export function cleanAvatar(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
    if (s.length > 80000) fail(400, 'Cette photo est trop lourde');
    return s;
  }
  if (s.startsWith('data:') || /[<>&"]/.test(s)) fail(400, 'Avatar non valide');
  return [...s].slice(0, 10).join('') || null;
}
export const avatarStmt = (env: Env, id: string, v: unknown): D1PreparedStatement => { const a = cleanAvatar(v);
  return env.DB.prepare('UPDATE members SET avatar=?, avatar_v=? WHERE id=?').bind(a, a?.startsWith('data:') ? Date.now().toString(36) : null, id); };
export async function avatarImage(env: Env, ctx: Ctx, id: string): Promise<Response> {
  const r = await env.DB.prepare('SELECT avatar FROM members WHERE id=? AND group_id=?').bind(id, ctx.g.id).first<Pick<MemberRow, 'avatar'>>();
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(r?.avatar || '');
  if (!m) return fail(404, 'Pas de photo');
  const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=31536000, immutable' } });
}
export async function updateMember(env: Env, ctx: Ctx, id: string, body: MemberBody): Promise<Response> {
  const p = await memberOf(env, ctx, id);
  if (id !== ctx.m.id && !ctx.m.is_admin) {
    // Un parent responsable (ou un conjoint) peut seulement indiquer les besoins alimentaires et l'avatar de l'autre.
    if (!(await actsFor(env, ctx.m.id, id))) needAdmin(ctx.m);
    if (body.diet === undefined && body.avatar === undefined) fail(400, 'Rien à enregistrer');
    const stmts: D1PreparedStatement[] = [];
    if (body.diet !== undefined) stmts.push(env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(body.diet), id));
    if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
    await env.DB.batch(stmts);
    return json({ ok: true });
  }
  // Nom, courriel, rôle, actif, en mémoire, parents, conjoint : les règles communes. Puis ce qui est propre à Potluck.
  const stmts = await shared.updateMemberStmts(env.DB, ctx, id, body);
  if (body.diet !== undefined) {
    if (id !== ctx.m.id && (p.email || p.account_id) && !(await isPartner(env, ctx.m.id, id))) fail(403, 'Chacun indique lui-même ses besoins alimentaires');
    stmts.push(env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(body.diet), id));
  }
  if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
export async function removeMember(env: Env, ctx: Ctx, id: string): Promise<Response> {
  const r = await shared.removeMember(env.DB, ctx, id);
  return json({ ok: true, kept: r.kept });
}
