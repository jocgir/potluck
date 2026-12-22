// Groups: my groups, creating a group, and the full state of a group for the UI.
import {
  readAudience,
  isPast,
  isInvited,
  isGuest,
  inPastList,
  newGroupStmts,
  audienceText,
  needConfirmedEmail,
  memberImageIds,
  imageUrl,
} from 'descaps-common';
import { ACCOUNT_IMAGES } from './login.ts';
import { CODE_MINUTES, LIMITS, now, rid, json, fail, clip, theme, validDate, sha256, sixDigits } from './util.ts';
import type { Lang } from 'descaps-common/i18n';
import { parseDiet, dietSummary } from './diet.ts';
import { mailShell, encrypt, mailFrom, checkResendKey, sendMail, throttle, isSimulatedKey } from './mail.ts';
import { mails } from './messages.ts';
import { MINE, ownedIds, eventOwners, emailLang } from './session.ts';
import { familyMap, invitedFilter, visibleEvents } from './guests.ts';
import type { MyGroup, MyMeal, StateResponse, HistoryDish } from '../shared/api.ts';
import type {
  Env,
  User,
  Ctx,
  ViewerCtx,
  EventRow,
  MemberRow,
  CategoryRow,
  DishRow,
  ReactionRow,
  FamilyRow,
  AttendanceRow,
  PendingGroupRow,
  PendingGroupPayload,
  CodeBody,
  NewGroupBody,
  CreateRequestBody,
} from './types.ts';

/** A row of myGroups' query: a group and my member in it. latest is JSON from json_object(). */
interface MyGroupRow {
  id: string;
  name: string;
  member_id: string;
  member_name: string;
  is_admin: number;
  members: number;
  latest: string | null;
}
type EventSummary = Pick<EventRow, 'id' | 'title' | 'date' | 'theme'>;

export async function myGroups(env: Env, user: User): Promise<MyGroup[]> {
  const r = await env.DB.prepare(
    `SELECT g.id, g.name, m.id AS member_id, m.name AS member_name, m.is_admin,
       (SELECT COUNT(*) FROM members x WHERE x.group_id=g.id AND x.active=1) AS members,
       (SELECT json_object('id', e.id, 'title', e.title, 'date', e.date, 'theme', e.theme) FROM events e
         WHERE e.group_id=g.id ORDER BY COALESCE(e.date, e.created) DESC LIMIT 1) AS latest
     FROM members m JOIN groups g ON g.id=m.group_id WHERE m.active=1 AND ${MINE} GROUP BY g.id ORDER BY g.name COLLATE NOCASE`,
  )
    .bind(user.id)
    .all<MyGroupRow>();
  const out = [];
  for (const x of r.results) {
    let latest: EventSummary | null = x.latest ? JSON.parse(x.latest) : null;
    if (!x.is_admin) {
      const evs = (
        await env.DB.prepare(
          'SELECT id, title, date, theme, audience, confidential FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC',
        )
          .bind(x.id)
          .all<EventSummary & Pick<EventRow, 'audience' | 'confidential'>>()
      ).results;
      const ctx: ViewerCtx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
      const v = (await visibleEvents(env, ctx, evs, await familyMap(env, x.id)))[0];
      latest = v ? { id: v.id, title: v.title, date: v.date, theme: v.theme } : null;
    }
    out.push({ ...x, admin: !!x.is_admin, latest });
  }
  return out;
}
// My meals: upcoming (or undated and recently created), where I am invited (me or one of my children) or an organizer.
export async function myMeals(env: Env, groups: Pick<MyGroupRow, 'id' | 'name' | 'member_id'>[]): Promise<MyMeal[]> {
  const today = new Date().toISOString().slice(0, 10),
    recent = new Date(Date.now() - 60 * 864e5).toISOString();
  const out = [];
  for (const x of groups) {
    const evs = (
      await env.DB.prepare(
        'SELECT id, title, date, theme, audience, confidential, created FROM events WHERE group_id=? AND (date >= ? OR (date IS NULL AND created >= ?)) ORDER BY COALESCE(date, created)',
      )
        .bind(x.id, today, recent)
        .all<EventSummary & Pick<EventRow, 'audience' | 'confidential' | 'created'>>()
    ).results;
    if (!evs.length) continue;
    const ctx: ViewerCtx = { m: { id: x.member_id, is_admin: 0 }, g: { id: x.id } };
    const fam = await familyMap(env, x.id),
      owned = await ownedIds(env, x.member_id);
    const invited = await invitedFilter(env, ctx, fam);
    const seen = new Set(evs.filter(invited).map(e => e.id));
    const att = Object.fromEntries(
      (
        await env.DB.prepare(`SELECT event_id, status FROM attendance WHERE member_id=? AND event_id IN (${evs.map(() => '?').join(',')})`)
          .bind(x.member_id, ...evs.map(e => e.id))
          .all<Pick<AttendanceRow, 'event_id' | 'status'>>()
      ).results.map(r => [r.event_id, r.status]),
    );
    for (const e of evs)
      if (seen.has(e.id) || owned.has(e.id))
        out.push({
          group: x.id,
          groupName: x.name,
          id: e.id,
          title: e.title,
          date: e.date,
          theme: e.theme,
          owner: owned.has(e.id),
          status: att[e.id] || null,
        });
  }
  return out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}
// Creating a group needs a signed-in account with a confirmed address: that address is the first organizer's email.
// "Emails with my Resend key": step 1 sends a code to that address WITH the group's own Resend settings, which proves
// they work; step 2 (the code) creates the group.
export async function createRequest(env: Env, req: Request, user: User, body: CreateRequestBody): Promise<Response> {
  const email = await needConfirmedEmail(env.DB, user.id);
  const name = clip(body.name, 80),
    memberName = clip(body.memberName, 60),
    title = clip(body.title, 80);
  if (!name) fail(400, 'groupNameRequired');
  if (!memberName) fail(400, 'yourNameRequired');
  if (!title) fail(400, 'firstMealTitleRequired');
  const key = isSimulatedKey(env, body.resendKey) ? 'simulated' : checkResendKey(body.resendKey);
  const from = mailFrom(body.mailFrom, name);
  const t = Date.now();
  const prev = await env.DB.prepare('SELECT last_sent FROM pending_groups WHERE email=?')
    .bind(email)
    .first<Pick<PendingGroupRow, 'last_sent'>>();
  if (prev && prev.last_sent > t - 30000) fail(429, 'codeJustSent');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'ip:' + ip, LIMITS.perIpHour, 3600000, 'tooManyCodesDevice');

  const code = sixDigits(),
    lang = await emailLang(env, req, email);
  const m = mails(lang).createCode({
    code: `${code.slice(0, 3)} ${code.slice(3)}`,
    group: name as string,
    memberName: memberName as string,
    minutes: CODE_MINUTES,
  });
  const res = await sendMail(env, { key, from, own: true }, email, m.subject, mailShell(name as string, m.html, lang), m.text);
  const payload = JSON.stringify({
    name,
    memberName,
    title,
    theme: theme(body.theme),
    date: validDate(body.date),
    place: clip(body.place, 120),
    from,
    key: await encrypt(env, key),
  });
  await env.DB.prepare(
    `INSERT INTO pending_groups (email,payload,hash,expires,tries,last_sent) VALUES (?,?,?,?,0,?)
     ON CONFLICT(email) DO UPDATE SET payload=excluded.payload, hash=excluded.hash, expires=excluded.expires, tries=0, last_sent=excluded.last_sent`,
  )
    .bind(email, payload, await sha256(`create:${email}:${code}:${env.PEPPER || ''}`), t + CODE_MINUTES * 60000, t)
    .run();
  return json({ ok: true, email, devCode: res.simulated ? code : undefined });
}
// Step 2: the right code creates the group, its creator (organizer), its first meal and the starting categories.
export async function createVerify(env: Env, user: User, body: CodeBody, lang: Lang): Promise<Response> {
  const email = await needConfirmedEmail(env.DB, user.id);
  const code = String(body.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT * FROM pending_groups WHERE email=?').bind(email).first<PendingGroupRow>();
  if (!row || row.expires < Date.now()) return fail(400, 'createCodeExpired');
  if (row.tries >= 5) fail(429, 'createTooManyTries');
  if ((await sha256(`create:${email}:${code}:${env.PEPPER || ''}`)) !== row.hash) {
    await env.DB.prepare('UPDATE pending_groups SET tries=tries+1 WHERE email=?').bind(email).run();
    fail(400, 'wrongCode');
  }
  const p: PendingGroupPayload = JSON.parse(row.payload);
  // The group, its owner and its categories in the request's language (shared code), then the first meal.
  const n = newGroupStmts(env.DB, {
    accountId: user.id,
    name: p.name,
    memberName: p.memberName,
    email,
    mailKey: p.key,
    mailFrom: p.from,
    lang,
  });
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pending_groups WHERE email=?').bind(email),
    ...n.stmts,
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,created) VALUES (?,?,?,?,?,?,?)').bind(
      rid(9),
      n.groupId,
      p.title,
      p.theme,
      p.date,
      p.place,
      now(),
    ),
  ]);
  return json({ id: n.groupId });
}
// POST /groups: a group without emails of its own, created right away. Members enter it with their personal links
// (an invitation to sign up or sign in) or, once they have an account, by their address.
export async function createGroup(env: Env, req: Request, user: User, body: NewGroupBody, lang: Lang): Promise<Response> {
  const email = await needConfirmedEmail(env.DB, user.id);
  const name = clip(body.name, 80),
    memberName = clip(body.memberName, 60),
    title = clip(body.title, 80);
  if (!name) fail(400, 'groupNameRequired');
  if (!memberName) fail(400, 'yourNameRequired');
  if (!title) fail(400, 'firstMealTitleRequired');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  await throttle(env, 'create-group:' + ip, 10, 3600000, 'tooManyGroupsDevice');
  const n = newGroupStmts(env.DB, { accountId: user.id, name, memberName, email, lang });
  await env.DB.batch([
    ...n.stmts,
    env.DB.prepare('INSERT INTO events (id,group_id,title,theme,date,place,created) VALUES (?,?,?,?,?,?,?)').bind(
      rid(9),
      n.groupId,
      title,
      theme(body.theme),
      validDate(body.date),
      clip(body.place, 120),
      now(),
    ),
  ]);
  return json({ id: n.groupId });
}
export async function loadState(env: Env, ctx: Ctx, eventId: string | null, lang: Lang): Promise<StateResponse> {
  const { m, g } = ctx;
  const fam = await familyMap(env, g.id);
  const allEvents = (
    await env.DB.prepare('SELECT * FROM events WHERE group_id=? ORDER BY COALESCE(date, created) DESC').bind(g.id).all<EventRow>()
  ).results;
  const events = await visibleEvents(env, ctx, allEvents, fam);
  // A brand-new group (created in another app, e.g. Pigeon) has no meal yet: the UI offers to create one.
  if (!allEvents.length) fail(409, 'noMealYet');
  if (!events.length) fail(404, 'noMealForYou');
  const ev = events.find(e => e.id === eventId) || events[0];
  const [cats, members, dishes, reacts, guards, fams, att, pairs, images] = await Promise.all([
    env.DB.prepare('SELECT * FROM categories WHERE group_id=? ORDER BY pos, name').bind(g.id).all<CategoryRow>(),
    env.DB.prepare(
      'SELECT m.*, (SELECT COUNT(*) FROM dishes d WHERE d.member_id=m.id) AS used FROM members m WHERE m.group_id=? ORDER BY m.name COLLATE NOCASE',
    )
      .bind(g.id)
      .all<MemberRow & { used: number }>(),
    env.DB.prepare('SELECT * FROM dishes WHERE event_id=? ORDER BY created').bind(ev.id).all<DishRow>(),
    env.DB.prepare('SELECT r.dish_id, r.member_id, r.emoji FROM reactions r JOIN dishes d ON d.id=r.dish_id WHERE d.event_id=?')
      .bind(ev.id)
      .all<ReactionRow>(),
    env.DB.prepare('SELECT x.child_id, x.parent_id FROM guardians x JOIN members c ON c.id=x.child_id WHERE c.group_id=?')
      .bind(g.id)
      .all<{ child_id: string; parent_id: string }>(),
    env.DB.prepare('SELECT * FROM families WHERE group_id=? ORDER BY pos, name').bind(g.id).all<FamilyRow>(),
    env.DB.prepare('SELECT member_id, status FROM attendance WHERE event_id=?')
      .bind(ev.id)
      .all<Pick<AttendanceRow, 'member_id' | 'status'>>(),
    env.DB.prepare('SELECT x.member_id, x.partner_id FROM partners x JOIN members p ON p.id=x.member_id WHERE p.group_id=?')
      .bind(g.id)
      .all<{ member_id: string; partner_id: string }>(),
    // The image each member's account chose for Potluck (« My account »); without one, members.avatar as before.
    memberImageIds(env.DB, g.id, 'potluck'),
  ]);
  const owners = await eventOwners(env, ev.id),
    owned = await ownedIds(env, m.id);
  const manage = !!m.is_admin || owners.includes(m.id);
  const kidIds = new Set(guards.results.map(x => x.child_id));
  // Whoever brought a dish was there (unless they answered otherwise). For a past meal, its list says who was
  // there (with those who brought a dish or answered); for an upcoming meal, it is the guest list.
  const cooks = new Set(dishes.results.map(d => d.member_id));
  const said = Object.fromEntries(att.results.map(r => [r.member_id, r.status]));
  const past = isPast(ev);
  const guests = members.results
    .filter(p => cooks.has(p.id) || (past ? !!said[p.id] || inPastList(ev, p, fam) : isGuest(ev, p, fam)))
    .map(p => p.id);
  const attendance = Object.fromEntries(guests.filter(id => said[id] || cooks.has(id) || past).map(id => [id, said[id] || 'oui']));
  const implied = guests.filter(id => !said[id] && (cooks.has(id) || past));
  const coming = members.results.filter(p => guests.includes(p.id) && attendance[p.id] !== 'non');
  const parentsOf: Record<string, string[]> = {};
  for (const x of guards.results) (parentsOf[x.child_id] ||= []).push(x.parent_id);
  const children = members.results
    .filter(p => p.active && (parentsOf[p.id] || []).includes(m.id))
    .map(p => ({ id: p.id, name: p.name, diet: parseDiet(p.diet) }));
  const partnerOf = Object.fromEntries(pairs.results.map(x => [x.member_id, x.partner_id]));
  const mate = members.results.find(p => p.id === partnerOf[m.id] && p.active);
  const partner = mate ? { id: mate.id, name: mate.name, diet: parseDiet(mate.diet) } : null;
  const byDish: Record<string, Record<string, { n: number; mine: boolean }>> = {};
  for (const r of reacts.results) {
    const e = ((byDish[r.dish_id] ||= {})[r.emoji] ||= { n: 0, mine: false });
    e.n++;
    if (r.member_id === m.id) e.mine = true;
  }
  return {
    group: {
      id: g.id,
      name: g.name,
      ...(m.is_admin
        ? { mail: { own: !!g.mail_key, from: g.mail_from, platform: !!g.platform_mail && !!(env.RESEND_API_KEY || env.DEV === '1') } }
        : {}),
      canMail: !!(g.mail_key || (g.platform_mail && (env.RESEND_API_KEY || env.DEV === '1'))),
    },
    me: {
      id: m.id,
      name: m.name,
      email: m.email,
      admin: !!m.is_admin,
      manage,
      canCreate: !!m.is_admin || (!!(m.email || m.account_id) && !kidIds.has(m.id)),
      diet: parseDiet(m.diet),
      children,
      partner,
    },
    needs: dietSummary(coming),
    families: fams.results.map(f => ({ id: f.id, name: f.name, members: Object.keys(fam).filter(id => fam[id].includes(f.id)) })),
    guests,
    attendance,
    implied,
    past,
    account: { email: ctx.user.email },
    event: {
      ...ev,
      audience: manage ? readAudience(ev.audience) : undefined,
      forWho: audienceText(readAudience(ev.audience), fams.results, lang),
      owners,
    },
    events: events.map(e => ({
      ...e,
      audience: undefined,
      invited: isInvited(e, m.id, fam),
      restricted: !!e.audience,
      mine: owned.has(e.id),
    })),
    categories: cats.results,
    members: members.results.map(p => ({
      id: p.id,
      name: p.name + (p.in_memory ? ' 🕊️' : ''),
      active: !!p.active,
      avatar: p.avatar && !p.avatar.startsWith('data:') ? p.avatar : null,
      photo: p.avatar?.startsWith('data:') ? p.avatar_v || '1' : null,
      image: images[p.id] ? imageUrl(ACCOUNT_IMAGES, images[p.id]) : null,
      canLogin: !!p.email,
      memory: !!p.in_memory,
      parents: parentsOf[p.id] || [],
      partner: partnerOf[p.id] || null,
      canOwn: !!p.active && !!(p.email || p.account_id) && !kidIds.has(p.id),
      ...(m.is_admin
        ? {
            email: p.email,
            admin: !!p.is_admin,
            invited: p.invited,
            lastSeen: p.last_seen,
            linked: !!p.account_id,
            linkPending: !!p.link_hash,
            used: p.used,
            // Organizers manage the needs of those who do not log in (e.g. children).
            ...(!p.email && !p.account_id ? { diet: parseDiet(p.diet) } : {}),
          }
        : {}),
    })),
    dishes: dishes.results.map(d => ({ ...d, reactions: byDish[d.id] || {} })),
  };
}
export async function history(env: Env, ctx: Ctx): Promise<Response> {
  const r = await env.DB.prepare(
    'SELECT id, event_id, member_id, category_id, real_name, fancy, note, tags, url FROM dishes WHERE group_id=? ORDER BY created',
  )
    .bind(ctx.g.id)
    .all<Pick<DishRow, 'id' | 'event_id' | 'member_id' | 'category_id' | 'real_name' | 'fancy' | 'note' | 'tags' | 'url'>>();
  const evs = (
    await env.DB.prepare('SELECT id, audience, confidential FROM events WHERE group_id=?')
      .bind(ctx.g.id)
      .all<Pick<EventRow, 'id' | 'audience' | 'confidential'>>()
  ).results;
  const ok = new Set((await visibleEvents(env, ctx, evs, await familyMap(env, ctx.g.id))).map(e => e.id));
  const dishes: HistoryDish[] = r.results.filter(d => ok.has(d.event_id));
  return json({ dishes });
}
