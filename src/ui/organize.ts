// View: organize. For the meal's organizers, « This meal » (its editor); for the group's organizers, also « Manage the
// group »: descaps-common's shared screen (mountGroupManager, served by server/manage.ts) in Potluck's look, with
// Potluck's own sections (dish categories, the group's emails, inviting those who have not come yet), each member's
// personal link and invitation, and the dietary needs and avatar of a member who does not log in.
import type {
  AnnounceBody,
  CategoriesBody,
  Diet,
  EventBody,
  IdResponse,
  MailBody,
  Ok,
  OwnersBody,
  PresentsBody,
  SentResponse,
  StateGroup,
  TokenResponse,
} from '../../shared/api.ts';
import type { Audience } from 'descaps-common';
import { mountGroupManager, type ManageMemberView, type ManageView, type SectionContext } from 'descaps-common/ui/group';
import { $, $$, ago, h, lastSeen, store, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { activeMembers, byName, editList, namePills, personBoxes } from './people.ts';
import { audienceEditor, bindAudience } from './audience.ts';
import { dietEditor, readDiet } from './diet.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { cur, go, load, M, S } from './state.ts';
import { avatarEditor, bindAvatar, readAvatar, type AvatarPerson } from './avatar.ts';
import { chrome, render } from './nav.ts';
import { RESEND_HELP, SENDER_EXAMPLE } from './create.ts';
import { linkUrl, showLink } from './profile.ts';
import { choice, t, tHtml } from './i18n.ts';

/** A category being edited: `id` is null until saved. */
interface CatDraft {
  id: string | null;
  name: string;
  emoji: string | null;
}
type MailInfo = Partial<NonNullable<StateGroup['mail']>>;

// ---------- view: organize ----------
export let catDraft: CatDraft[] = [];
let manager: Awaited<ReturnType<typeof mountGroupManager>> | null = null;
export function viewAdmin(): void {
  const st = cur(),
    ev = st.event,
    admin = st.me.admin;
  manager?.destroy();
  manager = null;
  $('#main').innerHTML = `
    <h1>${admin ? t('organize.title') : t('organize.thisMeal')}</h1>
    <div class="${admin ? 'grid2' : 'narrow'} mt-16">
      ${admin ? `<div id="groupManager"></div>` : ''}
      <div class="stack">
        <section class="card">
          <div class="spread"><h2>${admin ? t('organize.thisMeal') : h(ev.title)}</h2>${st.me.canCreate ? `<button type="button" class="btn ghost sm" id="newEvent">${t('organize.newMeal')}</button>` : ''}</div>
          <form id="eventEdit">
            <label class="f" for="eTitle">${t('common.title')}</label><input type="text" id="eTitle" maxlength="80" required value="${h(ev.title)}">
            <div class="row items-start">
              <div class="f1 minw-150"><label class="f" for="eDate">${t('common.date')}</label><input type="date" id="eDate" value="${h(ev.date || '')}"></div>
              <div class="f2 minw-180"><label class="f" for="ePlace">${t('common.place')}</label><input type="text" id="ePlace" maxlength="120" value="${h(ev.place || '')}" placeholder="${h(t('common.placePlaceholder'))}"></div>
            </div>
            <label class="f">${t('common.theme')}</label>
            <div class="themes" id="eThemes"></div>
            <label class="f" for="eNote">${t('organize.noteToGuests')}</label><textarea id="eNote" maxlength="1000" rows="4" placeholder="${h(t('organize.notePlaceholder'))}">${h(ev.note || '')}</textarea>
            ${
              st.past
                ? `<div class="spread mt-14"><label class="f m-0" id="ePresTitle">${t('organize.present')}</label>
              <span class="row gap-6"><button type="button" class="btn ghost sm" id="ePresEdit" title="${h(t('organize.editPresent'))}">✏️</button>
              <span id="ePresActs" class="row gap-6" hidden><button type="button" class="btn sm" id="ePresOk">${t('organize.saveList')}</button><button type="button" class="btn ghost sm" id="ePresCancel" title="${t('common.cancel')}">✕</button></span></span></div>
            <div id="ePresView" class="mt-6"></div>
            <div class="catPick mt-6" id="ePres" hidden>${personBoxes(
              'ePresP',
              activeMembers(),
              new Set(st.guests.filter(x => st.attendance[x] !== 'non')),
              st.members.filter(p => !p.active).sort(byName),
              t('organize.formerAndMemory'),
            )}</div>`
                : `<label class="f">${t('common.guests')}</label>${audienceEditor('eAud', ev.audience)}`
            }
            <label class="chk"><input type="checkbox" id="eConf"${ev.confidential ? ' checked' : ''}> ${t('organize.confidential')}</label>
            <div class="spread mt-14"><label class="f m-0" id="eOwnersTitle">${t('organize.owners')}</label>
              <span class="row gap-6"><button type="button" class="btn ghost sm" id="eOwnersEdit" title="${h(t('organize.editOwners'))}">✏️</button>
              <span id="eOwnersActs" class="row gap-6" hidden><button type="button" class="btn sm" id="eOwnersOk">${t('organize.saveList')}</button><button type="button" class="btn ghost sm" id="eOwnersCancel" title="${t('common.cancel')}">✕</button></span></span></div>
            <div id="eOwnersView" class="mt-6"></div>
            <div class="catPick mt-6" id="eOwners" hidden>${personBoxes('eOwner', st.members.filter(p => p.canOwn).sort(byName), new Set(ev.owners))}</div>
            <p class="small muted m-0 mt-4">${t('organize.ownersHint')}${admin ? '' : t('organize.ownersHintGroup')}</p>
            <label class="chk"><input type="checkbox" id="eLocked"${ev.locked ? ' checked' : ''}> ${t('organize.lock')}</label>
            <div class="row mt-16"><button class="btn">${t('common.save')}</button>${st.group.canMail ? `<button type="button" class="btn ghost" id="announce">${t('organize.announce')}</button>${!st.past ? `<button type="button" class="btn ghost" id="remind" title="${h(t('organize.remindTitle'))}">${t('organize.remind')}</button>` : ''}` : ''}${st.events.length > 1 ? `<button type="button" class="btn danger" id="delEvent">${t('organize.deleteMeal')}</button>` : ''}</div>
          </form>
        </section>
      </div>
    </div>`;
  themePicker($('#eThemes'), 'etheme', ev.theme);
  const theme = () => $<HTMLSelectElement>('#eThemes select').value;
  $('#eThemes select').onchange = () => applyTheme(theme());
  const reload = async (id: string | null = ev.id) => {
    await load(id);
    store.set('ev:' + S.gid, cur().event.id);
    render();
  };
  const readAud = st.past ? () => undefined : bindAudience('eAud', ev.audience);
  // Present people (past meal) and organizers: ✏️ opens the boxes, "✓ Save" saves, ✕ cancels.
  if (st.past)
    editList(
      'ePres',
      ids => api<Ok, PresentsBody>(`groups/${S.gid}/events/${ev.id}/presents`, { method: 'PUT', body: { ids } }),
      t('organize.presentSaved'),
      () => {
        const here = cur().guests.filter(x => cur().attendance[x] !== 'non');
        $('#ePresTitle').textContent = t('organize.presentN', { n: here.length });
        return namePills(here.map(M), t('common.nobodyYet'));
      },
    );
  editList(
    'eOwners',
    owners => api<Ok, OwnersBody>(`groups/${S.gid}/events/${ev.id}/owners`, { method: 'PUT', body: { owners } }),
    t('organize.ownersSaved'),
    () => namePills(cur().event.owners.map(M), t('organize.noOwners')),
  );
  const mailOut = (id: string, kind: '' | 'reminder', icon: string) => {
    if ($('#' + id))
      $('#' + id).onclick = async () => {
        const n = st.guests.filter(id => M(id)?.canLogin && M(id)?.active && st.attendance[id] !== 'non').length;
        if (!n) return toast(t('organize.noGuestWithEmail'), true);
        if (!confirm(t(kind ? 'organize.confirmReminder' : 'organize.confirmAnnounce', { title: ev.title, n }))) return;
        const b = $<HTMLButtonElement>('#' + id),
          label = b.textContent;
        b.disabled = true;
        b.textContent = `${icon} ${t('organize.sending')}`;
        try {
          const r = await api<SentResponse, AnnounceBody>(`groups/${S.gid}/events/${ev.id}/announce`, { method: 'POST', body: { kind } });
          toast(
            r.failed.length
              ? t('organize.sentSome', { n: r.sent.length, failed: r.failed.join(', ') })
              : `${t(kind ? 'organize.reminderSent' : 'organize.announceSent', { n: r.sent.length })} ${icon}`,
            !!r.failed.length,
          );
        } catch (e) {
          fail(e);
        }
        b.disabled = false;
        b.textContent = label;
      };
  };
  mailOut('announce', '', '📣');
  mailOut('remind', 'reminder', '📬');
  $('#eventEdit').onsubmit = async e => {
    e.preventDefault();
    try {
      await api<Ok, EventBody>(`groups/${S.gid}/events/${ev.id}`, {
        method: 'PUT',
        body: {
          title: $<HTMLInputElement>('#eTitle').value,
          date: $<HTMLInputElement>('#eDate').value,
          place: $<HTMLInputElement>('#ePlace').value,
          note: $<HTMLTextAreaElement>('#eNote').value,
          theme: theme(),
          locked: $<HTMLInputElement>('#eLocked').checked,
          confidential: $<HTMLInputElement>('#eConf').checked,
          audience: readAud(),
        },
      });
      await reload();
      toast(t('organize.saved'));
    } catch (err) {
      fail(err);
    }
  };
  if ($('#delEvent'))
    $('#delEvent').onclick = async () => {
      if (!confirm(t('organize.confirmDeleteMeal', { title: ev.title, n: st.dishes.length }))) return;
      try {
        await api(`groups/${S.gid}/events/${ev.id}`, { method: 'DELETE' });
        store.set('ev:' + S.gid, null);
        await reload(null);
        toast(t('organize.mealDeleted'));
      } catch (e) {
        fail(e);
      }
    };
  if ($('#newEvent')) $('#newEvent').onclick = openNewEvent;
  if (admin) void mountManager($('#groupManager'));
}

// ---------- « Manage the group » (descaps-common's screen, in Potluck's look) ----------
type Extra = { canMail?: boolean; mail?: MailInfo };
type MemberExtra = { used?: number; diet?: Diet | null; avatar?: string | null; photo?: string | null };
const gx = (v: ManageView): Extra => (v.extra || {}) as Extra;
const mx = (m: ManageMemberView): MemberExtra => (m.extra || {}) as MemberExtra;
// Reached only through the parents: no email, no account, never invited nor given a link (the same rule as before).
const viaParents = (m: ManageMemberView): boolean =>
  !!(m.parents.length && !m.email && !m.linked && !m.lastSeen && !m.linkPending && !m.invited);
// Those who never came: active, with an email, never logged in (the server's rule, notYetSQL).
const notYet = (v: ManageView): ManageMemberView[] => v.members.filter(m => m.active && m.email && !m.lastSeen && !m.linked);
const loginLine = (m: ManageMemberView): string =>
  !m.active
    ? mx(m).used
      ? t('organize.dishesInHistory', { n: mx(m).used! })
      : t('organize.noDish')
    : m.lastSeen && (m.linked || m.email)
      ? `<span title="${h(t('organize.lastLogin'))}">✅ ${lastSeen(m.lastSeen)}</span>`
      : m.linkPending
        ? t('organize.linkNotOpened')
        : m.invited
          ? t('organize.invited', { ago: ago(m.invited) })
          : viaParents(m)
            ? t('organize.viaParents')
            : t('organize.notInvitedYet');
// A member who does not log in: the organizers enter their dietary needs and their avatar.
const noLogin = (m: ManageMemberView): boolean => !m.email && !m.linked;

async function mountManager(el: HTMLElement): Promise<void> {
  let first = true;
  try {
    manager = await mountGroupManager(el, {
      api: `/api/groups/${S.gid}/manage`,
      lang: choice,
      title: false,
      classes: {
        section: 'card',
        heading: '',
        button: 'btn sm',
        secondary: 'btn ghost sm',
        small: 'btn ghost sm',
        label: 'f',
        hint: 'small muted',
        error: 'gm-err',
        notice: 'banner',
        tag: 'pill',
        row: '',
      },
      request: <T>(method: 'GET' | 'POST', url: string, body?: unknown) =>
        api<T, object>(url.replace(/^\/api\//, ''), { method, body: body as object | undefined }),
      notify: (text, error) => toast(text, error),
      // The rest of the page (names, sub-groups, the header's group name) follows each change.
      onChange: () => {
        if (first) {
          first = false;
          return;
        }
        void load(cur().event.id).then(chrome, () => {});
      },
      memberExtra: (m, v) => {
        const link = m.active && !viaParents(m),
          mail = !!(m.email && m.active && gx(v).canMail);
        return `<div class="row gap-6 items-center mt-4"><span class="small muted f1">${loginLine(m)}</span>
          ${link ? `<button type="button" class="btn ghost sm" data-pl-link="${h(m.id)}" title="${h(t('organize.linkTitle'))}" aria-label="${h(t('organize.linkTitle'))}">🔗</button>` : ''}
          ${mail ? `<button type="button" class="btn ghost sm" data-pl-invite="${h(m.id)}" title="${h(t('organize.inviteTitle'))}" aria-label="${h(t('organize.inviteTitle'))}">✉️</button>` : ''}</div>`;
      },
      bindMembers: (root, ctx) => {
        const of = (id: string | undefined) => ctx.view.members.find(m => m.id === id)!;
        $$<HTMLButtonElement>('[data-pl-link]', root).forEach(b => (b.onclick = () => memberLink(of(b.dataset.plLink), ctx)));
        $$<HTMLButtonElement>('[data-pl-invite]', root).forEach(
          b =>
            (b.onclick = async () => {
              const m = of(b.dataset.plInvite);
              if (!confirm(t('organize.confirmInvite', { name: m.name, email: m.email || '' }))) return;
              b.disabled = true;
              try {
                await api(`groups/${S.gid}/members/${m.id}/invite`, { method: 'POST' });
                toast(t('organize.inviteSent', { name: m.name }));
                await ctx.refresh();
              } catch (e) {
                fail(e);
                b.disabled = false;
              }
            }),
        );
        const box = $('#gmAv', root),
          m = box && of(box.dataset.id);
        if (m) bindAvatar('gmAv', avatarOf(m));
      },
      editorExtra: {
        html: (m, v) =>
          !m
            ? gx(v).canMail
              ? `<label class="chk"><input type="checkbox" name="send" checked> <span>${t('memberDialog.send')}</span></label>`
              : ''
            : !noLogin(m)
              ? ''
              : `<div class="mt-14"><label class="f">${t('memberDialog.photo')}</label>${avatarEditor('gmAv', avatarOf(m)).replace('id="gmAv"', `id="gmAv" data-id="${h(m.id)}"`)}
            <h3 class="mt-14 mb-0">${t('memberDialog.diet')}</h3><p class="small muted m-0 mt-4">${t('memberDialog.dietHint')}</p>${dietEditor('gmDiet', mx(m).diet)}</div>`,
        read: (form, m) =>
          !m
            ? { send: !!form.querySelector<HTMLInputElement>('[name="send"]')?.checked }
            : form.querySelector('#gmAv')
              ? { diet: readDiet('gmDiet'), avatar: readAvatar('gmAv') }
              : {},
      },
      addedText: v => {
        const r = v as ManageView & { mailed?: boolean },
          m = v.members.find(x => x.id === v.added);
        if (r.mailed && m) return t('organize.invitedMailed', { name: m.name });
        // Without an email sent, the organizer passes on the personal link.
        if (m) void memberLink(m, null);
        return null;
      },
      sections: [
        {
          id: 'invite',
          html: v => {
            const n = notYet(v).length;
            return gx(v).canMail && n
              ? `<p class="small muted m-0">${t('organize.membersHint')}${t('organize.membersHintMail')}</p><button type="button" class="btn ghost sm mt-8" id="inviteAll">${t('organize.inviteAll', { n })}</button>`
              : '';
          },
          bind: (box, ctx) => {
            $('#inviteAll', box).onclick = () => inviteAll(ctx);
          },
        },
        {
          id: 'categories',
          html: () => `<h2>${t('organize.categories')}</h2>
            <p class="small muted m-0 mt-6">${t('organize.categoriesHint')}</p>
            <div id="catList"></div>
            <div class="row mt-14"><button type="button" class="btn ghost sm" id="catAdd">${t('organize.add')}</button><button type="button" class="btn sm" id="catSave">${t('organize.saveCategories')}</button></div>`,
          bind: () => {
            catDraft = cur().categories.map(c => ({ ...c }));
            drawCats();
            $('#catAdd').onclick = () => {
              catDraft.push({ id: null, name: '', emoji: '' });
              drawCats();
              $$('#catList input[data-k=name]').pop()!.focus();
            };
            $('#catSave').onclick = async () => {
              try {
                await api<Ok, CategoriesBody>(`groups/${S.gid}/categories`, { method: 'PUT', body: { categories: catDraft } });
                await load(cur().event.id);
                catDraft = cur().categories.map(c => ({ ...c }));
                drawCats();
                toast(t('organize.categoriesSaved'));
              } catch (e) {
                fail(e);
              }
            };
          },
        },
        { id: 'mail', html: v => `<h2>${t('organize.emails')}</h2>${mailCard(gx(v).mail || {})}`, bind: (_box, ctx) => bindMail(ctx) },
      ],
    });
  } catch (e) {
    fail(e);
  }
}
const avatarOf = (m: ManageMemberView): AvatarPerson => ({
  id: m.id,
  name: m.name,
  image: m.image ?? null,
  avatar: mx(m).avatar ?? null,
  photo: mx(m).photo ?? null,
});
async function inviteAll(ctx: SectionContext): Promise<void> {
  const list = notYet(ctx.view);
  const again = list.filter(p => p.invited).length;
  if (
    !confirm(
      t('organize.confirmInviteAll', { n: list.length, names: list.map(p => p.name).join(', ') }) +
        (again ? '\n\n' + t('organize.confirmInviteAllAgain', { again }) : ''),
    )
  )
    return;
  const b = $<HTMLButtonElement>('#inviteAll');
  b.disabled = true;
  b.textContent = `✉️ ${t('organize.sending')} (${list.length})`;
  try {
    const r = await api<SentResponse>(`groups/${S.gid}/members/invite-all`, { method: 'POST' });
    toast(
      r.failed.length
        ? t('organize.invitesSome', { n: r.sent.length, failed: r.failed.join(', ') })
        : t('organize.invitesAll', { n: r.sent.length }),
      !!r.failed.length,
    );
    await ctx.refresh();
  } catch (e) {
    fail(e);
    b.disabled = false;
  }
}
// New meal: from organize, the meal picker or the home page. Suggests the logical next one
// ("Christmas Eve 2026" → "Christmas Eve 2027", same theme); its author becomes its organizer.
export function openNewEvent(): void {
  const ev = cur().event,
    m = ev.title.match(/(.*?)(\d{4})(.*)/);
  $<HTMLInputElement>('#nTitle').value = m ? `${m[1]}${+m[2] + 1}${m[3]}` : '';
  $<HTMLInputElement>('#nDate').value = ev.date && m ? ev.date.replace(/^\d{4}/, String(+ev.date.slice(0, 4) + 1)) : '';
  themePicker($('#nThemes'), 'ntheme', ev.theme);
  const aud = cur().me.manage ? ev.audience : undefined;
  $('#nAud').innerHTML = audienceEditor('nA', aud);
  readNew = bindAudience('nA', aud);
  $<HTMLInputElement>('#nConf').checked = false;
  $<HTMLDialogElement>('#eventDlg').showModal();
  $('#nTitle').focus();
}
$('#eventForm').onsubmit = async e => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== 'ok') return;
  e.preventDefault();
  try {
    const r = await api<IdResponse, EventBody>(`groups/${S.gid}/events`, {
      method: 'POST',
      body: {
        title: $<HTMLInputElement>('#nTitle').value,
        date: $<HTMLInputElement>('#nDate').value,
        theme: $<HTMLSelectElement>('#nThemes select').value,
        audience: readNew(),
        confidential: $<HTMLInputElement>('#nConf').checked,
      },
    });
    $<HTMLDialogElement>('#eventDlg').close();
    await load(r.id);
    store.set('ev:' + S.gid, r.id);
    location.hash = go('organize');
    render();
    toast(t('organize.mealCreated'));
  } catch (err) {
    fail(err);
  }
};
export let readNew: () => Audience | undefined = () => undefined;
export function mailCard(m: MailInfo): string {
  const status = m.own
    ? `<p class="banner bg-sec c-sec mt-10">${tHtml('organize.mailOwn', { from: `<b>${h(m.from)}</b>` })}</p>`
    : m.platform
      ? `<p class="banner bg-sec c-sec mt-10">${h(t('organize.mailPlatform', { app: SKIN.name }))}</p>`
      : `<p class="banner mt-10">${t('organize.mailLinks')}</p>`;
  return `${status}
    <form id="mailForm">
      <label class="f" for="mFrom">${t('create.sender')}</label>
      <input type="text" id="mFrom" maxlength="120" required value="${h(m.from || '')}" placeholder="${h(SENDER_EXAMPLE)}">
      <label class="f" for="mKey">${t('create.resendKey')}</label>
      <input type="text" id="mKey" autocomplete="off" spellcheck="false" placeholder="${m.own ? h(t('organize.keySaved')) : 're_…'}" class="mono">
      ${RESEND_HELP}
      <div class="row mt-14"><button class="btn">${t('organize.saveAndTest')}</button>${m.own ? `<button type="button" class="btn danger" id="mRemove">${t('common.remove')}</button>` : ''}</div>
    </form>`;
}
export function bindMail(ctx: SectionContext): void {
  $('#mailForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null;
    if (b) b.disabled = true;
    try {
      await api<Ok, MailBody>(`groups/${S.gid}/mail`, {
        method: 'PUT',
        body: { mailFrom: $<HTMLInputElement>('#mFrom').value, resendKey: $<HTMLInputElement>('#mKey').value },
      });
      toast(t('organize.testSent'));
      await mailChanged(ctx);
    } catch (err) {
      fail(err);
    } finally {
      if (b?.isConnected) b.disabled = false;
    }
  };
  if ($('#mRemove'))
    $('#mRemove').onclick = async () => {
      if (
        !confirm(
          (ctx.view.extra as Extra | undefined)?.mail?.platform ? t('organize.confirmRemoveKeyPlatform') : t('organize.confirmRemoveKey'),
        )
      )
        return;
      try {
        await api<Ok, MailBody>(`groups/${S.gid}/mail`, { method: 'PUT', body: { remove: true } });
        await mailChanged(ctx);
        toast(t('organize.keyRemoved'));
      } catch (e) {
        fail(e);
      }
    };
}
// Whether the group sends emails changes the meal's buttons (announce) too: the whole view is drawn again.
async function mailChanged(ctx: SectionContext): Promise<void> {
  await load(cur().event.id);
  await ctx.refresh();
  render();
}
export function drawCats(): void {
  $('#catList').innerHTML = catDraft
    .map(
      (c, i) => `<div class="catRow" data-i="${i}">
    <button type="button" class="grip" aria-label="${h(t('organize.move'))}" title="${h(t('organize.dragToMove'))}">⠿</button>
    <input type="text" data-i="${i}" data-k="emoji" value="${h(c.emoji || '')}" maxlength="16" aria-label="${h(t('organize.emoji'))}" class="tc">
    <input type="text" data-i="${i}" data-k="name" value="${h(c.name)}" maxlength="40" aria-label="${h(t('organize.name'))}">
    <div class="row gap-4 fnowrap">
      <button type="button" class="btn ghost sm" data-rm="${i}" aria-label="${h(t('common.delete'))}">✕</button>
    </div></div>`,
    )
    .join('');
  $$<HTMLInputElement>('#catList input').forEach(
    inp =>
      (inp.oninput = () => {
        catDraft[+(inp.dataset.i as string)][inp.dataset.k as 'name' | 'emoji'] = inp.value;
      }),
  );
  sortable($('#catList'), '.catRow', order => {
    catDraft = order.map(i => catDraft[i]);
    drawCats();
  });
  $$('#catList [data-rm]').forEach(
    b =>
      (b.onclick = () => {
        catDraft.splice(+(b.dataset.rm as string), 1);
        drawCats();
      }),
  );
}
// Drag and drop by the ⠿ handle (mouse and touch); with the keyboard, up and down arrows on the handle.
// onDrop gets the new order: the list of the rows' former indexes (data-i).
export function sortable(box: HTMLElement, rowSel: string, onDrop: (order: number[]) => void): void {
  const rows = () => [...box.querySelectorAll<HTMLElement>(rowSel)];
  const done = () => onDrop(rows().map(r => +(r.dataset.i as string)));
  box.querySelectorAll<HTMLElement>('.grip').forEach(g => {
    const row = g.closest<HTMLElement>(rowSel)!;
    g.onkeydown = e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (!sib) return;
      e.key === 'ArrowUp' ? box.insertBefore(row, sib) : box.insertBefore(sib, row);
      const at = rows().indexOf(row);
      done();
      rows()[at]?.querySelector<HTMLElement>('.grip')!.focus();
    };
    g.onpointerdown = e => {
      e.preventDefault(); // listen on the window: moving the row in the page would lose the pointer capture
      const startY = e.clientY,
        start = row.offsetTop;
      const follow = (ev: PointerEvent) => {
        row.style.transform = `translateY(${ev.clientY - startY - (row.offsetTop - start)}px)`;
      };
      row.classList.add('dragging');
      document.body.classList.add('sorting');
      const move = (ev: PointerEvent) => {
        // The row follows the finger; it changes place when it passes the middle of a neighbor.
        follow(ev);
        // New place: before the first neighbor whose middle is below the pointer.
        const others = rows().filter(o => o !== row);
        if (!others.length) return;
        const next = others.find(o => {
          const r = o.getBoundingClientRect();
          return ev.clientY < r.top + r.height / 2;
        });
        if (next ? row.nextElementSibling !== next : row !== others.at(-1)?.nextElementSibling) {
          next ? box.insertBefore(row, next) : others.at(-1)!.after(row);
          follow(ev);
        }
      };
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        row.classList.remove('dragging');
        row.style.transform = '';
        document.body.classList.remove('sorting');
        done();
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    };
  });
}
/** Makes a new personal link for a member and shows it. */
export async function memberLink(p: Pick<ManageMemberView, 'id' | 'name' | 'linkPending'>, ctx: SectionContext | null): Promise<void> {
  if (p.linkPending && !confirm(t('organize.confirmNewLink', { name: p.name }))) return;
  try {
    const r = await api<TokenResponse>(`groups/${S.gid}/members/${p.id}/link`, { method: 'POST' });
    const mine = p.id === cur().me.id;
    showLink(
      mine ? t('organize.myLink') : t('organize.linkOf', { name: p.name }),
      mine ? t('organize.myLinkText') : t('organize.linkText', { name: p.name, group: cur().group.name }),
      linkUrl('link', r.token),
    );
    await (ctx ? ctx.refresh() : manager?.refresh());
  } catch (e) {
    fail(e);
  }
}
