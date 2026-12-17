// Meals and group settings: meals, families, attendance, announcements, categories, mail settings.
import { isPast, isInvited, isGuest } from '../shared/audience.ts';
import { now, rid, json, fail, clip, theme, validDate } from './util.ts';
import { appName, esc, mailShell, encrypt, decrypt, mailFrom, checkResendKey, senderOf, sendMail } from './mail.ts';
import { needAdmin, isChild, canCreate, needManage, manages } from './session.ts';
import { eventOf, needActFor } from './dishes.ts';
import { cleanAudience, familyMap, freezePast, memberOf } from './guests.ts';
import { adminCount } from './members.ts';
import type { Env, Ctx, ViewerCtx, MemberRow, CountRow, EventBody, FamiliesBody, AttendanceBody, AnnounceBody, CategoriesBody, RenameBody, MailBody } from './types.ts';

// Co-organisateurs : membres actifs qui se connectent, pas des enfants.
export async function cleanOwners(env: Env, ctx: ViewerCtx, list: unknown): Promise<string[]> {
  const ids = [...new Set((Array.isArray(list) ? list : []).map(String))].slice(0, 10);
  for (const id of ids) {
    const p = await memberOf(env, ctx, id);
    if (!p.active || !(p.email || p.account_id) || (await isChild(env, id))) fail(400, `${p.name} ne peut pas organiser un repas`);
  }
  // Sans organisateur à lui, un repas est géré par les organisateurs du groupe : seuls eux peuvent le laisser ainsi.
  if (!ids.length && !ctx.m.is_admin) fail(400, 'Un repas garde au moins un organisateur');
  return ids;
}
export async function saveEvent(env: Env, ctx: Ctx, id: string | null, body: EventBody): Promise<Response> {
  if (id) await needManage(env, ctx, await eventOf(env, ctx, id));
  else if (!(await canCreate(env, ctx.m))) fail(403, 'Demande à un adulte du groupe de créer ce repas');
  const owners = body.owners === undefined ? undefined : await cleanOwners(env, ctx, body.owners);
  const title = clip(body.title, 80);
  if (!title) fail(400, 'Donne un titre au repas');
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
  if (n >= 300) fail(400, 'Ce groupe a atteint 300 repas');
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
  if (n <= 1) fail(400, 'Un groupe garde au moins un repas');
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
  needAdmin(ctx.m);
  await freezePast(env, ctx);
  const list = (Array.isArray(body.families) ? body.families : []).slice(0, 20);
  const current = (await env.DB.prepare('SELECT id FROM families WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(f => f.id);
  const memberIds = new Set((await env.DB.prepare('SELECT id FROM members WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(r => r.id));
  const keep = new Set<string>(), stmts: D1PreparedStatement[] = [];
  list.forEach((f, i) => {
    const name = clip(f.name, 40);
    if (!name) fail(400, 'Chaque famille doit avoir un nom');
    const id = f.id && current.includes(f.id) ? f.id : rid(6);
    keep.add(id);
    stmts.push(env.DB.prepare('INSERT INTO families (id,group_id,name,pos) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, pos=excluded.pos').bind(id, ctx.g.id, name, i));
    stmts.push(env.DB.prepare('DELETE FROM member_families WHERE family_id=?').bind(id));
    for (const mid of new Set(Array.isArray(f.members) ? f.members : []))
      if (memberIds.has(mid)) stmts.push(env.DB.prepare('INSERT INTO member_families (member_id,family_id) VALUES (?,?)').bind(mid, id));
  });
  for (const id of current) if (!keep.has(id)) stmts.push(
    env.DB.prepare('DELETE FROM member_families WHERE family_id=?').bind(id),
    env.DB.prepare('DELETE FROM families WHERE id=?').bind(id));
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
}
export const STATUSES: string[] = ['oui', 'non', 'peut-etre'];
export async function setAttendance(env: Env, ctx: Ctx, eventId: string, body: AttendanceBody): Promise<Response> {
  const ev = await eventOf(env, ctx, eventId);
  const p = await memberOf(env, ctx, String(body.member_id || ctx.m.id));
  await needActFor(env, ctx, p.id, ev);
  const cooked = await env.DB.prepare('SELECT 1 FROM dishes WHERE event_id=? AND member_id=? LIMIT 1').bind(ev.id, p.id).first();
  // Repas passé : un organisateur peut noter la présence de n'importe quel membre.
  if (!cooked && !(isPast(ev) && (await manages(env, ctx, ev))) && !isGuest(ev, p, await familyMap(env, ctx.g.id))) fail(400, `${p.name} n'est pas invité à ce repas`);
  if (body.status === null) await env.DB.prepare('DELETE FROM attendance WHERE event_id=? AND member_id=?').bind(ev.id, p.id).run();
  else {
    if (!STATUSES.includes(body.status as string)) fail(400, 'Réponse inconnue'); // untrusted value
    await env.DB.prepare('INSERT INTO attendance (event_id,member_id,status,updated) VALUES (?,?,?,?) ON CONFLICT(event_id,member_id) DO UPDATE SET status=excluded.status, updated=excluded.updated')
      .bind(ev.id, p.id, body.status, now()).run();
  }
  return json({ ok: true });
}
// « Annoncer le repas » : un courriel à chaque invité qui a un courriel et n'a pas répondu « non ».
// Avec body.kind = 'rappel' : le menu prend forme, venez donner votre avis (et répondre / proposer un plat).
export async function announce(env: Env, req: Request, ctx: Ctx, eventId: string, body: AnnounceBody): Promise<Response> {
  const reminder = body?.kind === 'rappel';
  const ev = await eventOf(env, ctx, eventId);
  await needManage(env, ctx, ev);
  const sender = await senderOf(env, ctx.g, appName(req));
  if (!sender) return fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  const fam = await familyMap(env, ctx.g.id);
  const no = new Set((await env.DB.prepare("SELECT member_id FROM attendance WHERE event_id=? AND status='non'").bind(ev.id).all<{ member_id: string }>()).results.map(r => r.member_id));
  const list = (await env.DB.prepare('SELECT * FROM members WHERE group_id=? AND active=1 AND email IS NOT NULL ORDER BY name COLLATE NOCASE').bind(ctx.g.id).all<MemberRow & { email: string }>()).results
    .filter(p => isInvited(ev, p.id, fam) && !no.has(p.id)).slice(0, 60);
  const url = `${new URL(req.url).origin}/#/${ctx.g.id}/menu/${ev.id}`;
  const dishes = (await env.DB.prepare('SELECT member_id FROM dishes WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()).results;
  const said = new Set((await env.DB.prepare('SELECT member_id FROM attendance WHERE event_id=?').bind(ev.id).all<{ member_id: string }>()).results.map(r => r.member_id));
  const AVIS = 'Jette un œil aux plats déjà proposés et donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun peut ajuster ses quantités, ou sa recette.';
  const when = [ev.date ? new Date(ev.date + 'T12:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }) : '', ev.place ? `chez ${ev.place.replace(/^chez\s+/i, '')}` : ''].filter(Boolean).join(', ');
  const sent: string[] = [], failed: string[] = [];
  for (const [i, p] of list.entries()) {
    if (i) await new Promise(r => setTimeout(r, 600));
    const first = p.name.split(' ')[0], mine = dishes.filter(x => x.member_id === p.id).length;
    const todo = reminder ? [!said.has(p.id) && !mine ? 'Dis-nous si tu seras là' : '', !mine ? 'propose ce que tu apportes' : ''].filter(Boolean) : [];
    const todoTxt = todo.length ? todo.join(' et ').replace(/^p/, 'P') + '.' : '';
    try {
      if (reminder) {
        await sendMail(env, sender, p.email, `Rappel · ${ev.title}${when ? ' · ' + when : ''}`,
          mailShell(ctx.g.name, `<p>Bonjour ${esc(first)},</p>
<p>Le menu de <b>${esc(ev.title)}</b>${when ? ` (${esc(when)})` : ''} prend forme : ${dishes.length} plat${dishes.length > 1 ? 's' : ''} proposé${dishes.length > 1 ? 's' : ''} jusqu'ici.</p>
<p>${esc(AVIS)}</p>
${todoTxt ? `<p><b>${esc(todoTxt)}</b></p>` : ''}
<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Voir le menu</a></p>
<p style="color:#7a6355;font-size:14px">Pour te connecter, entre ton courriel (${esc(p.email)}) : tu recevras un code à 6 chiffres.${ctx.m.email ? ` Une question ? Réponds simplement à ce courriel.` : ''}</p>`),
          `Bonjour ${first},\n\nLe menu de ${ev.title}${when ? ' (' + when + ')' : ''} prend forme : ${dishes.length} plat(s) proposé(s) jusqu'ici.\n${AVIS}\n${todoTxt ? todoTxt + '\n' : ''}${url}`,
          ctx.m.email || undefined);
        sent.push(p.name);
        continue;
      }
      await sendMail(env, sender, p.email, `${ev.title}${when ? ' · ' + when : ''}`,
        mailShell(ctx.g.name, `<p>Bonjour ${esc(p.name.split(' ')[0])},</p>
<p>${esc(ctx.m.name.split(' ')[0])} t'invite à <b>${esc(ev.title)}</b>${when ? ` : ${esc(when)}` : ''}.</p>
${ev.note ? `<p style="white-space:pre-line;background:#f6efe6;border-radius:12px;padding:12px">${esc(ev.note)}</p>` : ''}
<p>Dis-nous si tu seras là et ce que tu apportes.${dishes.length ? ` ${esc(AVIS)}` : ' Quand les plats arriveront, donne ton avis (❤️ 🤤 😍 🤔 🙅) : selon l\'enthousiasme, chacun pourra ajuster ses quantités.'}</p>
<p style="text-align:center;margin:26px 0"><a href="${url}" style="background:#c2410c;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:12px;display:inline-block">Voir le repas</a></p>
<p style="color:#7a6355;font-size:14px">Pour te connecter, entre ton courriel (${esc(p.email)}) : tu recevras un code à 6 chiffres.${ctx.m.email ? ` Une question ? Réponds simplement à ce courriel.` : ''}</p>`),
        `Bonjour ${p.name.split(' ')[0]},\n\n${ctx.m.name.split(' ')[0]} t'invite à ${ev.title}${when ? ' : ' + when : ''}.\n${ev.note ? ev.note + '\n' : ''}Dis-nous si tu seras là et ce que tu apportes : ${url}`,
        ctx.m.email || undefined);
      sent.push(p.name);
    } catch { failed.push(p.name); }
  }
  return json({ sent, failed });
}
export async function saveCategories(env: Env, ctx: Ctx, body: CategoriesBody): Promise<Response> {
  needAdmin(ctx.m);
  const list = (Array.isArray(body.categories) ? body.categories : []).slice(0, 40);
  if (!list.length) fail(400, 'Il faut au moins une catégorie');
  const current = (await env.DB.prepare('SELECT id FROM categories WHERE group_id=?').bind(ctx.g.id).all<{ id: string }>()).results.map(c => c.id);
  const keep = new Set<string>(), stmts: D1PreparedStatement[] = [];
  list.forEach((c, i) => {
    const name = clip(c.name, 40);
    if (!name) fail(400, 'Chaque catégorie doit avoir un nom');
    const id = c.id && current.includes(c.id) ? c.id : rid(6);
    keep.add(id);
    stmts.push(env.DB.prepare(
      'INSERT INTO categories (id,group_id,name,emoji,pos) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, emoji=excluded.emoji, pos=excluded.pos'
    ).bind(id, ctx.g.id, name, clip(c.emoji, 16), i));
  });
  for (const id of current) {
    if (keep.has(id)) continue;
    if ((await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE category_id=?').bind(id).first<CountRow>())!.n)
      fail(400, 'Une catégorie qui contient déjà des plats ne peut pas être supprimée');
    stmts.push(env.DB.prepare('DELETE FROM categories WHERE id=?').bind(id));
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
}
export async function renameGroup(env: Env, ctx: Ctx, body: RenameBody): Promise<Response> {
  needAdmin(ctx.m);
  const name = clip(body.name, 80);
  if (!name) fail(400, 'Il faut un nom');
  await env.DB.prepare('UPDATE groups SET name=? WHERE id=?').bind(name, ctx.g.id).run();
  return json({ ok: true });
}
// Organiser → Courriels : enregistrer sa clé et son adresse, puis s'envoyer un courriel test.
export async function saveMail(env: Env, req: Request, ctx: Ctx, body: MailBody): Promise<Response> {
  needAdmin(ctx.m);
  if (body.remove) {
    await env.DB.prepare('UPDATE groups SET mail_key=NULL, mail_from=NULL WHERE id=?').bind(ctx.g.id).run();
    return json({ ok: true });
  }
  const from = mailFrom(body.mailFrom, ctx.g.name);
  const typed = String(body.resendKey || '').trim();
  let enc = ctx.g.mail_key;
  if (typed) enc = await encrypt(env, env.DEV === '1' && typed === 'simule' ? 'simule' : checkResendKey(typed));
  if (!enc) return fail(400, 'Entre la clé Resend du groupe');
  if (!ctx.m.email) return fail(400, 'Ajoute ton courriel pour recevoir le courriel test');
  const sender = { key: await decrypt(env, enc), from, own: true };
  await sendMail(env, sender, ctx.m.email, `Courriel test : ${ctx.g.name}`,
    mailShell(ctx.g.name, `<p>Bonjour ${esc(ctx.m.name)},</p><p>Ça fonctionne : les codes de connexion et les invitations du groupe « ${esc(ctx.g.name)} » partiront maintenant de <b>${esc(from)}</b>.</p>`),
    `Ça fonctionne : les courriels du groupe « ${ctx.g.name} » partiront de ${from}.`);
  // On n'enregistre qu'une config qui vient de fonctionner.
  await env.DB.prepare('UPDATE groups SET mail_key=?, mail_from=? WHERE id=?').bind(enc, from, ctx.g.id).run();
  return json({ ok: true });
}
export async function leaveGroup(env: Env, ctx: Ctx): Promise<Response> {
  if (ctx.m.is_admin && (await adminCount(env, ctx)) <= 1) fail(400, 'Tu es le seul organisateur : nomme quelqu\'un d\'autre avant de partir.');
  return removeMemberSelf(env, ctx);
}
export async function removeMemberSelf(env: Env, ctx: Ctx): Promise<Response> {
  const used = (await env.DB.prepare('SELECT COUNT(*) n FROM dishes WHERE member_id=?').bind(ctx.m.id).first<CountRow>())!.n;
  if (used) await env.DB.prepare('UPDATE members SET active=0, email=NULL, is_admin=0, account_id=NULL, link_hash=NULL WHERE id=?').bind(ctx.m.id).run();
  else await env.DB.prepare('DELETE FROM members WHERE id=?').bind(ctx.m.id).run();
  return json({ ok: true });
}
