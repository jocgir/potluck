// « Manage the group »: descaps-common's shared screen (manageApi), mounted at /api/groups/:gid/manage. The group's
// name, members, couples, responsible parents and sub-groups follow the shared rules; Potluck adds its own through
// the hooks: a member's dietary needs and avatar, the invitation email after an addition, and what its part of the
// screen reads (the group's emails, each member's dishes brought and dietary needs).
import { manageApi, type Lang } from 'descaps-common';
import { fail } from './util.ts';
import { cleanDiet, parseDiet } from './diet.ts';
import { senderOf } from './mail.ts';
import { sendInvite, avatarStmt } from './members.ts';
import { isPartner } from './session.ts';
import { ACCOUNT_IMAGES } from './login.ts';
import type { Env, Ctx, User, MemberRow, GroupRow } from './types.ts';

/** Handles /api/groups/:gid/manage<path>, or returns null for a path that is not one of its routes. */
export function manage(
  env: Env,
  req: Request,
  user: User,
  groupId: string,
  path: string,
  body: Record<string, unknown> | undefined,
  lang: Lang,
): Promise<Response | null> {
  const own = (c: { m: unknown; g: unknown }): Ctx => ({ m: c.m as MemberRow, g: c.g as GroupRow, user });
  return manageApi(env.DB, req, {
    app: 'potluck',
    groupId,
    path,
    body,
    imageBase: ACCOUNT_IMAGES,
    account: user,
    // Dietary needs: those of a member who logs in are theirs (or their partner's) to set; the managers set those of
    // members who do not log in (e.g. children). The avatar (emoji or photo) of a member without an account image.
    memberStmts: async (c, id, b) => {
      const stmts: D1PreparedStatement[] = [];
      if (b.diet !== undefined) {
        const p = await env.DB.prepare('SELECT email, account_id FROM members WHERE id=? AND group_id=?')
          .bind(id, groupId)
          .first<Pick<MemberRow, 'email' | 'account_id'>>();
        if (id !== c.m.id && (p?.email || p?.account_id) && !(await isPartner(env, c.m.id, id))) fail(403, 'dietSelfOnly');
        stmts.push(env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(b.diet), id));
      }
      if (b.avatar !== undefined) stmts.push(avatarStmt(env, id, b.avatar));
      return stmts;
    },
    // The invitation email, when asked for and the group can send emails; otherwise the page shows the personal link.
    added: async (c, m, b) => {
      if (b.diet !== undefined) await env.DB.prepare('UPDATE members SET diet=? WHERE id=?').bind(cleanDiet(b.diet), m.id).run();
      if (!b.send || !m.email || !(await senderOf(env, own(c).g))) return { mailed: false };
      await sendInvite(env, req, own(c), m, lang);
      return { mailed: true };
    },
    view: async (c, v) => {
      const g = own(c).g,
        admin = !!c.m.is_admin;
      const canMail = !!(g.mail_key || (g.platform_mail && (env.RESEND_API_KEY || env.DEV === '1')));
      v.extra = {
        canMail,
        ...(admin
          ? { mail: { own: !!g.mail_key, from: g.mail_from, platform: !!g.platform_mail && !!(env.RESEND_API_KEY || env.DEV === '1') } }
          : {}),
      };
      if (!admin) return;
      const rows = (
        await env.DB.prepare(
          'SELECT m.id, m.diet, m.avatar, m.avatar_v, (SELECT COUNT(*) FROM dishes d WHERE d.member_id=m.id) AS used FROM members m WHERE m.group_id=?',
        )
          .bind(groupId)
          .all<Pick<MemberRow, 'id' | 'diet' | 'avatar' | 'avatar_v'> & { used: number }>()
      ).results;
      const by = Object.fromEntries(rows.map(r => [r.id, r]));
      for (const m of v.members) {
        const r = by[m.id];
        if (r)
          m.extra = {
            used: r.used,
            diet: parseDiet(r.diet),
            avatar: r.avatar && !r.avatar.startsWith('data:') ? r.avatar : null,
            photo: r.avatar?.startsWith('data:') ? r.avatar_v || '1' : null,
          };
      }
    },
  });
}
