// Potluck : API (Cloudflare Pages Functions + D1)
//
// Plusieurs groupes indépendants (une famille, une équipe…). Chaque groupe a ses membres,
// ses catégories et ses repas ; on ne voit que les groupes dont on est membre.
//
// Connexion sans mot de passe : on entre son courriel et on reçoit un code à 6 chiffres.
// Le code donne un jeton de session gardé dans un témoin HttpOnly, valide 180 jours.
// Pour entrer dans un groupe, il faut y avoir été invité.
//
// Courriels : chaque groupe fournit SA clé Resend et son adresse d'envoi (créer un groupe
// les demande). La clé de l'app ne sert qu'aux groupes marqués platform_mail (les nôtres),
// avec scripts/courriels-potluck.sh.
//
// Variables d'environnement :
//   CONFIG_KEY      secret qui chiffre les clés Resend des groupes   — obligatoire
//   PEPPER          sel secret ajouté au hachage des codes (secret)
//   RESEND_API_KEY  clé Resend de l'app, pour nos groupes seulement (secret)
//   MAIL_FROM       expéditeur de nos groupes, ex. « Potluck <potluck@descaps.ca> »
//   COOKIE_DOMAIN   ex. descaps.ca : la session vaut pour tout le domaine (Pigeon la reconnaît)
//   DEV=1           en local seulement : les courriels des groupes platform_mail et la
//                   clé « simule » ne partent pas ; le code est renvoyé à l'écran
//
// The code lives in server/ (one module per area) and shared/ (rules shared with the UI). This file only routes requests.

import { SESSION_DAYS, COOKIE, json, Refus, fail, sha256, readCookies, sessionCookie, cookieDomain, shareCookie } from '../../server/util.ts';
import { currentUser, membership, needAdmin } from '../../server/session.ts';
import { requestCode, verifyCode, useMemberLink, makeDeviceLink, useDeviceLink, shareSession } from '../../server/login.ts';
import { myGroups, myMeals, createRequest, createVerify, createLinkGroup, loadState, history } from '../../server/groups.ts';
import { createDish, updateDish, deleteDish, react } from '../../server/dishes.ts';
import { setOwners, setPresents, memberOf } from '../../server/guests.ts';
import { inviteAll, sendInvite, makeMemberLink, addMember, avatarImage, updateMember, removeMember } from '../../server/members.ts';
import { saveEvent, deleteEvent, saveFamilies, setAttendance, announce, saveCategories, renameGroup, saveMail, leaveGroup } from '../../server/events.ts';
import type { Env } from '../../server/types.ts';

// ---------- routeur ----------
const SHARED = 'pl_dom';
export async function onRequest(ctx: EventContext<Env, 'path', unknown>): Promise<Response> {
  const res = await handle(ctx);
  const domain = cookieDomain(ctx.request, ctx.env.COOKIE_DOMAIN);
  const set = res.headers.getSetCookie();
  // Une session ouverte avant le partage ne vaut que pour cette adresse (ex. menu-noel) : on la repose une fois
  // pour tout le domaine, pour que les autres apps (Pigeon) la voient. Le témoin pl_dom note que c'est fait.
  if (domain && !set.length && !readCookies(ctx.request, SHARED).length && readCookies(ctx.request, COOKIE).length) {
    const user = await currentUser(ctx.env, ctx.request).catch(() => null);
    if (user) set.push(sessionCookie(user.token, SESSION_DAYS * 86400));
  }
  if (!domain || !set.length) return res;
  // La session vaut pour tout le domaine ; l'ancien témoin, propre à ce site, est effacé.
  const out = new Response(res.body, res);
  out.headers.delete('set-cookie');
  for (const c of set.flatMap(c => shareCookie(c, domain))) out.headers.append('set-cookie', c);
  if (set.some(c => c.startsWith(COOKIE + '=') && !c.includes('Max-Age=0')))
    out.headers.append('set-cookie', `${SHARED}=1; Path=/; Domain=${domain}; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
  return out;
}
async function handle({ request: req, env, params }: EventContext<Env, 'path', unknown>): Promise<Response> {
  const parts = ([] as string[]).concat(params.path || []);
  const method = req.method;
  try {
    // Untrusted JSON: each handler declares the fields it reads (server/types.ts) and checks them.
    let body: any = {};
    if (method !== 'GET' && method !== 'HEAD') {
      // Protège contre les formulaires d'autres sites : seul du JSON est accepté.
      if (!(req.headers.get('content-type') || '').includes('application/json')) fail(415, 'JSON attendu');
      body = await req.json().catch(() => ({}));
    }
    const [a, b, c, d, e] = parts;

    if (a === 'auth') {
      if (b === 'request' && method === 'POST') return await requestCode(env, req, body);
      if (b === 'verify' && method === 'POST') return await verifyCode(env, req, body);
      if (b === 'create-request' && method === 'POST') return await createRequest(env, req, body);
      if (b === 'create-verify' && method === 'POST') return await createVerify(env, req, body);
      if (b === 'link' && method === 'POST') return await useMemberLink(env, req, await currentUser(env, req), body);
      if (b === 'device' && method === 'POST') return await useDeviceLink(env, req, body);
      if (b === 'create-group' && method === 'POST') return await createLinkGroup(env, req, await currentUser(env, req), body);
      if (b === 'partage' && method === 'GET') return await shareSession(env, req);
      if (b === 'logout' && method === 'POST') {
        for (const t of readCookies(req, COOKIE)) await env.DB.prepare('DELETE FROM sessions WHERE hash=?').bind(await sha256(t)).run();
        return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
      }
    }

    const user = await currentUser(env, req);
    if (!user) return json({ error: 'Connexion requise', login: true }, 401);

    const route = async () => {
      if (a === 'auth' && b === 'logout-all' && method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE account_id=? AND hash<>?').bind(user.id, user.hash).run();
        return json({ ok: true });
      }
      if (a === 'auth' && b === 'device-link' && method === 'POST') return makeDeviceLink(env, user);
      if (a === 'me' && method === 'GET') { const groups = await myGroups(env, user); return json({ email: user.email, groups, meals: await myMeals(env, groups) }); }
      if (a !== 'groups' || !b) fail(404, 'Route inconnue');

      const ctx = await membership(env, user, b);
      if (!c && method === 'PUT') return renameGroup(env, ctx, body);
      if (c === 'state' && method === 'GET') return json(await loadState(env, ctx, new URL(req.url).searchParams.get('event')));
      if (c === 'history' && method === 'GET') return history(env, ctx);
      if (c === 'leave' && method === 'POST') return leaveGroup(env, ctx);
      if (c === 'dishes') {
        if (!d && method === 'POST') return createDish(env, ctx, body);
        if (d && e === 'react' && method === 'POST') return react(env, ctx, d, body);
        if (d && !e && method === 'PUT') return updateDish(env, ctx, d, body);
        if (d && !e && method === 'DELETE') return deleteDish(env, ctx, d);
      }
      if (c === 'avatars' && d && method === 'GET') return avatarImage(env, ctx, d);
      if (c === 'members') {
        if (!d && method === 'POST') return addMember(env, req, ctx, body);
        if (d && e === 'link' && method === 'POST') return makeMemberLink(env, ctx, d);
        if (d === 'inviter-tous' && method === 'POST') return inviteAll(env, req, ctx);
        if (d && e === 'invite' && method === 'POST') {
          needAdmin(ctx.m);
          await sendInvite(env, req, ctx, await memberOf(env, ctx, d));
          return json({ ok: true });
        }
        if (d && !e && method === 'PUT') return updateMember(env, ctx, d, body);
        if (d && !e && method === 'DELETE') return removeMember(env, ctx, d);
      }
      if (c === 'events') {
        if (!d && method === 'POST') return saveEvent(env, ctx, null, body);
        if (d && !e && method === 'PUT') return saveEvent(env, ctx, d, body);
        if (d && e === 'presence' && method === 'PUT') return setAttendance(env, ctx, d, body);
        if (d && e === 'presents' && method === 'PUT') return setPresents(env, ctx, d, body);
        if (d && e === 'owners' && method === 'PUT') return setOwners(env, ctx, d, body);
        if (d && e === 'annoncer' && method === 'POST') return announce(env, req, ctx, d, body);
        if (d && !e && method === 'DELETE') return deleteEvent(env, ctx, d);
      }
      if (c === 'categories' && method === 'PUT') return saveCategories(env, ctx, body);
      if (c === 'families' && method === 'PUT') return saveFamilies(env, ctx, body);
      if (c === 'mail' && method === 'PUT') return saveMail(env, req, ctx, body);
      fail(404, 'Route inconnue');
    };
    const res = await route();
    if (user.refresh) res.headers.append('set-cookie', sessionCookie(user.token, SESSION_DAYS * 86400));
    return res;
  } catch (err) {
    if (err instanceof Refus) return json({ error: err.message }, err.status);
    console.log((err as Error | null)?.stack || err);
    return json({ error: 'Erreur du serveur' }, 500);
  }
}
