// Members: adding, editing, removing and inviting members.
import { now, rid, json, fail, clip, normEmail, validEmail, sha256 } from './util.ts';
import { cleanDiet } from './diet.ts';
import { appName, esc, mailShell, senderOf, sendMail } from './mail.ts';
import { needAdmin, actsFor, isPartner } from './session.ts';
import { freezePast, memberOf } from './guests.ts';
import type { Env, Ctx, MemberRow, CountRow, MemberBody } from './types.ts';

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
export async function memberFields(env: Env, ctx: Ctx, body: Pick<MemberBody, 'name' | 'email'>, id?: string): Promise<{ name: string; email: string | null }> {
  const name = clip(body.name, 60);
  if (!name) return fail(400, 'Il faut un nom');
  const email = body.email ? normEmail(body.email) : null;
  if (email && !validEmail(email)) fail(400, 'Ce courriel ne semble pas valide');
  if (email) {
    const other = await env.DB.prepare('SELECT name FROM members WHERE group_id=? AND email=? AND id<>?').bind(ctx.g.id, email, id || '').first<{ name: string }>();
    if (other) fail(409, `Ce courriel est déjà utilisé par ${other.name}`);
  }
  return { name, email };
}
export const adminCount = async (env: Env, ctx: Ctx): Promise<number> =>
  (await env.DB.prepare('SELECT COUNT(*) n FROM members WHERE group_id=? AND is_admin=1 AND active=1 AND email IS NOT NULL').bind(ctx.g.id).first<CountRow>())!.n;
export async function addMember(env: Env, req: Request, ctx: Ctx, body: MemberBody): Promise<Response> {
  needAdmin(ctx.m);
  const f = await memberFields(env, ctx, body);
  const n = (await env.DB.prepare('SELECT COUNT(*) n FROM members WHERE group_id=?').bind(ctx.g.id).first<CountRow>())!.n;
  if (n >= 200) fail(400, 'Ce groupe a atteint 200 membres');
  await freezePast(env, ctx);
  const id = rid(9);
  await env.DB.prepare('INSERT INTO members (id,group_id,name,email,is_admin,active,created) VALUES (?,?,?,?,?,1,?)')
    .bind(id, ctx.g.id, f.name, f.email, body.admin && f.email ? 1 : 0, now()).run();
  let mailed = false;
  // Sans envoi de courriels configuré, l'organisateur transmet plutôt le lien personnel.
  if (body.send && f.email && await senderOf(env, ctx.g, appName(req))) { await sendInvite(env, req, ctx, { id, ...f }); mailed = true; }
  return json({ id, mailed });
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
  const admin = !!ctx.m.is_admin;
  if (admin) await freezePast(env, ctx);
  const f = await memberFields(env, ctx, { name: body.name ?? p.name, email: admin && body.email !== undefined ? body.email : p.email }, id);
  let isAdmin = p.is_admin, active = p.active, memory = p.in_memory, diet = p.diet;
  if (body.diet !== undefined) {
    if (id !== ctx.m.id && (p.email || p.account_id) && !(await isPartner(env, ctx.m.id, id))) fail(403, 'Chacun indique lui-même ses besoins alimentaires');
    diet = cleanDiet(body.diet);
  }
  if (admin) {
    // « En mémoire » : seulement pour un ancien membre ; on ne peut plus le réactiver par erreur.
    if (body.memory !== undefined) { memory = body.memory ? 1 : 0; if (memory) { active = 0; isAdmin = 0; } }
    if (memory && body.active) fail(400, 'Retire d\'abord la mention « en mémoire »');
    if (body.admin !== undefined) isAdmin = body.admin && f.email ? 1 : 0;
    if (body.active !== undefined) active = body.active ? 1 : 0;
    if (p.is_admin && p.active && p.email && (!isAdmin || !active || !f.email) && (await adminCount(env, ctx)) <= 1)
      fail(400, 'Il doit rester au moins un organisateur');
  }
  const stmts = [env.DB.prepare('UPDATE members SET name=?, email=?, is_admin=?, active=?, link_hash=CASE WHEN ?5=1 THEN link_hash END, in_memory=?7, account_id=CASE WHEN ?7=1 THEN NULL ELSE account_id END, diet=?8 WHERE id=?6')
    .bind(f.name, memory ? null : f.email, isAdmin, active, active, id, memory, diet)];
  if (admin && Array.isArray(body.parents)) {
    const ids = [...new Set(body.parents.map(String))].filter(x => x !== id).slice(0, 6);
    for (const x of ids) {
      const q = await memberOf(env, ctx, x);
      if (!q.active || !(q.email || q.account_id)) fail(400, `${q.name} ne peut pas être responsable : il faut un membre actif qui se connecte`);
    }
    stmts.push(env.DB.prepare('DELETE FROM guardians WHERE child_id=?').bind(id));
    for (const x of ids) stmts.push(env.DB.prepare('INSERT INTO guardians (child_id,parent_id) VALUES (?,?)').bind(id, x));
  }
  if (admin && body.partner !== undefined) stmts.push(...(await partnerStmts(env, ctx, id, body.partner)));
  if (body.avatar !== undefined) stmts.push(avatarStmt(env, id, body.avatar));
  await env.DB.batch(stmts);
  return json({ ok: true });
}
// Conjoints (organisateurs seulement) : défait les anciens liens des deux personnes, puis lie dans les deux sens.
async function partnerStmts(env: Env, ctx: Ctx, id: string, partner: unknown): Promise<D1PreparedStatement[]> {
  const x = partner ? String(partner) : null;
  if (x === id) fail(400, 'Une personne ne peut pas être son propre conjoint');
  if (x && !(await memberOf(env, ctx, x)).active) fail(400, 'Le conjoint doit être un membre actif');
  const ids = x ? [id, x] : [id];
  const q = ids.map(() => '?').join(',');
  return [
    env.DB.prepare(`DELETE FROM partners WHERE member_id IN (${q}) OR partner_id IN (${q})`).bind(...ids, ...ids),
    ...(x ? [env.DB.prepare('INSERT INTO partners (member_id,partner_id) VALUES (?,?),(?,?)').bind(id, x, x, id)] : [])
  ];
}
export async function removeMember(env: Env, ctx: Ctx, id: string): Promise<Response> {
  needAdmin(ctx.m);
  const p = await memberOf(env, ctx, id);
  if (p.is_admin && p.active && p.email && (await adminCount(env, ctx)) <= 1) fail(400, 'Il doit rester au moins un organisateur');
  await freezePast(env, ctx);
  const used = (await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE member_id=?').bind(id).first<CountRow>())!.n;
  // Un membre qui a déjà apporté des plats reste dans l'historique du groupe, mais n'y a plus accès.
  const unpartner = env.DB.prepare('DELETE FROM partners WHERE member_id=?1 OR partner_id=?1').bind(id);
  if (used) await env.DB.batch([env.DB.prepare('UPDATE members SET active=0, email=NULL, is_admin=0, account_id=NULL, link_hash=NULL WHERE id=?').bind(id), unpartner]);
  else await env.DB.batch([
    env.DB.prepare('DELETE FROM members WHERE id=?').bind(id),
    env.DB.prepare('DELETE FROM guardians WHERE child_id=?1 OR parent_id=?1').bind(id),
    unpartner
  ]);
  return json({ ok: true, kept: !!used });
}
