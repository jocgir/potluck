// View: organize (members, mail, group, meal, families, categories).
import type { AddMemberResponse, Diet, IdResponse, MeResponse, RemoveMemberResponse, SentResponse, StateGroup, TokenResponse } from '../../shared/api.ts';
import type { Audience } from '../../shared/audience.ts';
import { $, $$, ago, h, lastSeen, store, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { activeMembers, byName, editList, namePills, personBoxes } from './people.ts';
import { audienceEditor, bindAudience } from './audience.ts';
import { dietEditor, readDiet } from './diet.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { cur, go, load, loginStatus, M, S, viaParents, type Member } from './state.ts';
import { av, avatarEditor, bindAvatar, readAvatar } from './avatar.ts';
import { render } from './nav.ts';
import { RESEND_HELP } from './create.ts';
import { linkUrl, showLink } from './profile.ts';
import { L } from './i18n.ts';

/** A category or family being edited: `id` is null until saved. */
interface CatDraft {
  id: string | null;
  name: string;
  emoji: string | null;
}
interface FamDraft {
  id: string | null;
  name: string;
  members: string[];
}
type MailInfo = Partial<NonNullable<StateGroup['mail']>>;

export let memberFilter = 'all';
// ---------- view: organize ----------
export let catDraft: CatDraft[] = [];
export function viewAdmin(): void {
  const st = cur(), ev = st.event, admin = st.me.admin;
  const members = st.members.filter(p => p.active).sort(byName);
  const former = st.members.filter(p => !p.active).sort(byName);
  catDraft = st.categories.map(c => ({ ...c }));
  $('#main').innerHTML = `
    <h1>${admin ? L.organize.title : L.organize.thisMeal}</h1>
    <div class="${admin ? 'grid2' : 'narrow'}" style="margin-top:16px">
      ${admin ? `<div class="stack">
        <section class="card">
          <div class="spread"><h2>${L.organize.members}</h2><button class="btn sm" id="addMember">${L.organize.invite}</button></div>
          ${(() => { const n = notYet().length; return st.group.canMail && n ? `<button class="btn ghost sm" id="inviteAll" style="margin-top:8px">${L.organize.inviteAll(n)}</button>` : ''; })()}
          <p class="small muted" style="margin:6px 0 10px">${L.organize.membersHint}${st.group.canMail ? L.organize.membersHintMail : ''}</p>
          ${(() => {
            const n = (k: string) => members.filter(p => loginStatus(p) === k).length;
            const opts = ([['all', L.organize.filters.all, members.length], ['in', L.organize.filters.in, n('in')], ['out', L.organize.filters.out, n('out')], ['parents', L.organize.filters.parents, n('parents')]] as [string, string, number][])
              .filter(([k, , c]) => k === 'all' || k === 'in' || c);
            if (!opts.some(o => o[0] === memberFilter)) memberFilter = 'all';
            return `<div class="catPick" id="memberFilter" style="margin-bottom:10px">${opts.map(([k, l, c]) => `<label><input type="radio" name="memberFilter" value="${k}"${memberFilter === k ? ' checked' : ''}><span>${l} (${c})</span></label>`).join('')}</div>`;
          })()}
          <div style="overflow-x:auto"><table class="t">
            <thead><tr><th>${L.organize.name}</th><th>${L.organize.login}</th><th></th></tr></thead>
            <tbody>${members.map(p => `<tr data-login="${loginStatus(p)}"${memberFilter === 'all' || loginStatus(p) === memberFilter ? '' : ' hidden'}>
              <td>${av(p, 26)}<b>${h(p.full)}</b> ${p.admin ? `<span class="pill gold">${L.common.organizer}</span>` : ''}
                <div class="small muted">${p.email ? h(p.email) : p.parents.length ? h(L.organize.managedBy(p.parents.map(x => M(x)?.name.split(' ')[0]).filter(Boolean).join(', '))) : L.organize.noEmail}</div>${p.partner && M(p.partner) ? `<div class="small muted">💞 ${h(M(p.partner)!.name.split(' ')[0])}</div>` : ''}</td>
              <td class="small">${!p.active ? '—' : p.lastSeen && (p.linked || p.email) ? `<span title="${h(L.organize.lastLogin)}">✅ ${lastSeen(p.lastSeen)}</span>` : p.linkPending ? L.organize.linkNotOpened : p.invited ? L.organize.invited(ago(p.invited)) : viaParents(p) ? `<span class="muted">${L.organize.viaParents}</span>` : `<span class="muted">${L.organize.notInvitedYet}</span>`}</td>
              <td style="white-space:nowrap;text-align:right">
                ${p.active && !viaParents(p) ? `<button class="btn ghost sm" data-link="${h(p.id)}" title="${h(L.organize.linkTitle)}">🔗</button>` : ''}
                ${p.email && p.active && st.group.canMail ? `<button class="btn ghost sm" data-invite="${h(p.id)}" title="${h(L.organize.inviteTitle)}">✉️</button>` : ''}
                <button class="btn ghost sm" data-member="${h(p.id)}" title="${L.common.edit}">✏️</button>
                ${p.id !== st.me.id ? `<button class="btn ghost sm" data-remove="${h(p.id)}" title="${L.common.remove}">🗑️</button>` : ''}
              </td></tr>`).join('')}</tbody>
          </table></div>
          ${former.length ? `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">${L.organize.formerMembers(former.length)}</summary>
            <p class="small muted" style="margin:6px 0 8px">${L.organize.formerHint}</p>
            <table class="t"><tbody>${former.map(p => `<tr style="opacity:.75">
              <td><b>${h(p.full)}</b><div class="small muted">${p.used ? L.organize.dishesInHistory(p.used) : L.organize.noDish}</div></td>
              <td style="white-space:nowrap;text-align:right">
                ${p.memory ? `<span class="small muted">${L.organize.inMemory}</span> <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="0" title="${h(L.organize.removeMemory)}">↩︎</button>`
                  : `<button class="btn ghost sm" data-reactivate="${h(p.id)}">${L.organize.reactivate}</button>
                     <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="1" title="${h(L.organize.memoryTitle)}">🕊️</button>
                     ${p.used ? '' : `<button class="btn ghost sm" data-remove="${h(p.id)}" title="${L.common.delete}">🗑️</button>`}`}
              </td></tr>`).join('')}</tbody></table></details>` : ''}
        </section>
        <section class="card">
          <h2>${L.organize.emails}</h2>
          ${mailCard(st.group.mail || {})}
        </section>
        <section class="card">
          <h2>${L.organize.group}</h2>
          <form id="groupForm" class="row" style="margin-top:10px;align-items:flex-end">
            <div style="flex:1;min-width:200px"><label class="f" for="gName" style="margin-top:0">${L.organize.groupName}</label><input type="text" id="gName" maxlength="80" value="${h(st.group.name)}" required></div>
            <button class="btn">${L.organize.rename}</button>
          </form>
        </section>
      </div>` : ''}
      <div class="stack">
        <section class="card">
          <div class="spread"><h2>${admin ? L.organize.thisMeal : h(ev.title)}</h2>${st.me.canCreate ? `<button type="button" class="btn ghost sm" id="newEvent">${L.organize.newMeal}</button>` : ''}</div>
          <form id="eventEdit">
            <label class="f" for="eTitle">${L.common.title}</label><input type="text" id="eTitle" maxlength="80" required value="${h(ev.title)}">
            <div class="row" style="align-items:flex-start">
              <div style="flex:1;min-width:150px"><label class="f" for="eDate">${L.common.date}</label><input type="date" id="eDate" value="${h(ev.date || '')}"></div>
              <div style="flex:2;min-width:180px"><label class="f" for="ePlace">${L.common.place}</label><input type="text" id="ePlace" maxlength="120" value="${h(ev.place || '')}" placeholder="${h(L.common.placePlaceholder)}"></div>
            </div>
            <label class="f">${L.common.theme}</label>
            <div class="themes" id="eThemes"></div>
            <label class="f" for="eNote">${L.organize.noteToGuests}</label><textarea id="eNote" maxlength="1000" rows="4" placeholder="${h(L.organize.notePlaceholder)}">${h(ev.note || '')}</textarea>
            ${st.past ? `<div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="ePresTitle">${L.organize.present}</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="ePresEdit" title="${h(L.organize.editPresent)}">✏️</button>
              <span id="ePresActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="ePresOk">${L.organize.saveList}</button><button type="button" class="btn ghost sm" id="ePresCancel" title="${L.common.cancel}">✕</button></span></span></div>
            <div id="ePresView" style="margin-top:6px"></div>
            <div class="catPick" id="ePres" style="margin-top:6px" hidden>${personBoxes('ePresP', activeMembers(), new Set(st.guests.filter(x => st.attendance[x] !== 'non')),
              st.members.filter(p => !p.active).sort(byName), L.organize.formerAndMemory)}</div>`
            : `<label class="f">${L.common.guests}</label>${audienceEditor('eAud', ev.audience)}`}
            <label class="chk"><input type="checkbox" id="eConf"${ev.confidential ? ' checked' : ''}> ${L.organize.confidential}</label>
            <div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="eOwnersTitle">${L.organize.owners}</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="eOwnersEdit" title="${h(L.organize.editOwners)}">✏️</button>
              <span id="eOwnersActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="eOwnersOk">${L.organize.saveList}</button><button type="button" class="btn ghost sm" id="eOwnersCancel" title="${L.common.cancel}">✕</button></span></span></div>
            <div id="eOwnersView" style="margin-top:6px"></div>
            <div class="catPick" id="eOwners" style="margin-top:6px" hidden>${personBoxes('eOwner', st.members.filter(p => p.canOwn).sort(byName), new Set(ev.owners))}</div>
            <p class="small muted" style="margin:4px 0 0">${L.organize.ownersHint}${admin ? '' : L.organize.ownersHintGroup}</p>
            <label class="chk"><input type="checkbox" id="eLocked"${ev.locked ? ' checked' : ''}> ${L.organize.lock}</label>
            <div class="row" style="margin-top:16px"><button class="btn">${L.common.save}</button>${st.group.canMail ? `<button type="button" class="btn ghost" id="announce">${L.organize.announce}</button>${!st.past ? `<button type="button" class="btn ghost" id="remind" title="${h(L.organize.remindTitle)}">${L.organize.remind}</button>` : ''}` : ''}${st.events.length > 1 ? `<button type="button" class="btn danger" id="delEvent">${L.organize.deleteMeal}</button>` : ''}</div>
          </form>
        </section>
        ${admin ? `<section class="card">
          <h2>${L.organize.families}</h2>
          <p class="small muted" style="margin:6px 0 0">${L.organize.familiesHint}</p>
          <div id="famList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="famAdd">${L.organize.addFamily}</button></div>
        </section>
        <section class="card">
          <h2>${L.organize.categories}</h2>
          <p class="small muted" style="margin:6px 0 0">${L.organize.categoriesHint}</p>
          <div id="catList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="catAdd">${L.organize.add}</button><button type="button" class="btn sm" id="catSave">${L.organize.saveCategories}</button></div>
        </section>` : ''}
      </div>
    </div>`;
  themePicker($('#eThemes'), 'etheme', ev.theme);
  const theme = () => $<HTMLSelectElement>('#eThemes select').value;
  $('#eThemes select').onchange = () => applyTheme(theme());
  const reload = async (id: string | null = ev.id) => { await load(id); store.set('ev:' + S.gid, cur().event.id); render(); };
  const readAud = st.past ? () => undefined : bindAudience('eAud', ev.audience);
  // Present people (past meal) and organizers: as with families, ✏️ opens the boxes, "✓ Save" saves, ✕ cancels.
  if (st.past) editList('ePres', ids => api(`groups/${S.gid}/events/${ev.id}/presents`, { method: 'PUT', body: { ids } }), L.organize.presentSaved, () => {
    const here = cur().guests.filter(x => cur().attendance[x] !== 'non');
    $('#ePresTitle').textContent = L.organize.presentN(here.length);
    return namePills(here.map(M), L.common.nobodyYet);
  });
  editList('eOwners', owners => api(`groups/${S.gid}/events/${ev.id}/owners`, { method: 'PUT', body: { owners } }), L.organize.ownersSaved,
    () => namePills(cur().event.owners.map(M), L.organize.noOwners));
  if (admin) {
  drawCats();
  bindMail();
  famOpen = null; drawFams();
  $('#famAdd').onclick = () => { famOpen = null; drawFams(); famDraft.push({ id: null, name: '', members: [] }); famOpen = famDraft.length - 1; drawFams(); $('#famList input[data-k=name]').focus(); };
  famSave = async (msg: string) => {
    try { await api(`groups/${S.gid}/families`, { method: 'PUT', body: { families: famDraft } }); famOpen = null; await reload(); toast(msg); } catch (e) { fail(e); }
  };
  }
  const mailOut = (id: string, kind: '' | 'reminder', icon: string) => { if ($('#' + id)) $('#' + id).onclick = async () => {
    const n = st.guests.filter(id => M(id)?.canLogin && M(id)?.active && st.attendance[id] !== 'non').length;
    if (!n) return toast(L.organize.noGuestWithEmail, true);
    if (!confirm(L.organize.confirmSend(!!kind, ev.title, n))) return;
    const b = $<HTMLButtonElement>('#' + id), label = b.textContent; b.disabled = true; b.textContent = `${icon} ${L.organize.sending}`;
    try {
      const r = await api<SentResponse>(`groups/${S.gid}/events/${ev.id}/announce`, { method: 'POST', body: { kind } });
      toast(r.failed.length ? L.organize.sentSome(r.sent.length, r.failed.join(', ')) : `${L.organize.sentAll(!!kind, r.sent.length)} ${icon}`, !!r.failed.length);
    } catch (e) { fail(e); }
    b.disabled = false; b.textContent = label;
  }; };
  mailOut('announce', '', '📣');
  mailOut('remind', 'reminder', '📬');
  if (admin) {
  $('#addMember').onclick = () => openMember(null);
  // Filtering hides rows in place, so unsaved edits elsewhere on the page are kept.
  $$<HTMLInputElement>('input[name=memberFilter]').forEach(i => i.onchange = () => {
    memberFilter = i.value;
    $$('tr[data-login]').forEach(tr => tr.hidden = memberFilter !== 'all' && tr.dataset.login !== memberFilter);
  });
  $$('[data-member]').forEach(b => b.onclick = () => openMember(M(b.dataset.member)));
  $$('[data-link]').forEach(b => b.onclick = () => memberLink(M(b.dataset.link)!));
  if ($('#inviteAll')) $('#inviteAll').onclick = async () => {
    const list = notYet();
    const again = list.filter(p => p.invited).length;
    if (!confirm(L.organize.confirmInviteAll(list.length, list.map(p => p.name).join(', '), again))) return;
    const b = $<HTMLButtonElement>('#inviteAll'); b.disabled = true; b.textContent = `✉️ ${L.organize.sending} (${list.length})`;
    try {
      const r = await api<SentResponse>(`groups/${S.gid}/members/invite-all`, { method: 'POST' });
      toast(r.failed.length ? L.organize.invitesSome(r.sent.length, r.failed.join(', ')) : L.organize.invitesAll(r.sent.length), !!r.failed.length);
      await reload();
    } catch (e) { fail(e); b.disabled = false; }
  };
  $$<HTMLButtonElement>('[data-invite]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.invite)!;
    if (!confirm(L.organize.confirmInvite(p.name, p.email || ''))) return;
    b.disabled = true;
    try { await api(`groups/${S.gid}/members/${p.id}/invite`, { method: 'POST' }); toast(L.organize.inviteSent(p.name)); await reload(); } catch (e) { fail(e); b.disabled = false; }
  });
  $$('[data-remove]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.remove)!;
    if (!confirm(p.used ? L.organize.confirmRemove(p.name) : L.organize.confirmDelete(p.name))) return;
    try { const r = await api<RemoveMemberResponse>(`groups/${S.gid}/members/${p.id}`, { method: 'DELETE' }); toast(r.kept ? L.organize.removedKept(p.name) : L.organize.deleted(p.name)); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-memory]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.memory)!, on = b.dataset.on === '1';
    const name = p.full.replace(/ 🕊️$/, '');
    if (!confirm(on ? L.organize.confirmMemory(name) : L.organize.confirmUnmemory(name))) return;
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { name, memory: on } }); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-reactivate]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.reactivate)!;
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { active: true } }); toast(L.organize.back(p.name)); await reload(); } catch (e) { fail(e); }
  });
  $('#groupForm').onsubmit = async e => {
    e.preventDefault();
    try { await api(`groups/${S.gid}`, { method: 'PUT', body: { name: $<HTMLInputElement>('#gName').value } }); S.me = await api<MeResponse>('me'); await reload(); toast(L.organize.renamed); } catch (err) { fail(err); }
  };
  }
  $('#eventEdit').onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`groups/${S.gid}/events/${ev.id}`, { method: 'PUT', body: { title: $<HTMLInputElement>('#eTitle').value, date: $<HTMLInputElement>('#eDate').value, place: $<HTMLInputElement>('#ePlace').value, note: $<HTMLTextAreaElement>('#eNote').value, theme: theme(), locked: $<HTMLInputElement>('#eLocked').checked, confidential: $<HTMLInputElement>('#eConf').checked, audience: readAud() } });
      await reload(); toast(L.organize.saved);
    } catch (err) { fail(err); }
  };
  if ($('#delEvent')) $('#delEvent').onclick = async () => {
    if (!confirm(L.organize.confirmDeleteMeal(ev.title, st.dishes.length))) return;
    try { await api(`groups/${S.gid}/events/${ev.id}`, { method: 'DELETE' }); store.set('ev:' + S.gid, null); await reload(null); toast(L.organize.mealDeleted); } catch (e) { fail(e); }
  };
  if ($('#newEvent')) $('#newEvent').onclick = openNewEvent;
  if (admin) {
  $('#catAdd').onclick = () => { catDraft.push({ id: null, name: '', emoji: '' }); drawCats(); $$('#catList input[data-k=name]').pop()!.focus(); };
  $('#catSave').onclick = async () => {
    try { await api(`groups/${S.gid}/categories`, { method: 'PUT', body: { categories: catDraft } }); await reload(); toast(L.organize.categoriesSaved); } catch (e) { fail(e); }
  };
  }
}
// New meal: from organize, the meal picker or the home page. Suggests the logical next one
// ("Christmas Eve 2026" → "Christmas Eve 2027", same theme); its author becomes its organizer.
export function openNewEvent(): void {
  const ev = cur().event, m = ev.title.match(/(.*?)(\d{4})(.*)/);
  $<HTMLInputElement>('#nTitle').value = m ? `${m[1]}${+m[2] + 1}${m[3]}` : '';
  $<HTMLInputElement>('#nDate').value = ev.date && m ? ev.date.replace(/^\d{4}/, String(+ev.date.slice(0, 4) + 1)) : '';
  themePicker($('#nThemes'), 'ntheme', ev.theme);
  const aud = cur().me.manage ? ev.audience : null;
  $('#nAud').innerHTML = audienceEditor('nA', aud);
  readNew = bindAudience('nA', aud);
  $<HTMLInputElement>('#nConf').checked = false;
  $<HTMLDialogElement>('#eventDlg').showModal(); $('#nTitle').focus();
}
$('#eventForm').onsubmit = async e => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== 'ok') return;
  e.preventDefault();
  try {
    const r = await api<IdResponse>(`groups/${S.gid}/events`, { method: 'POST', body: { title: $<HTMLInputElement>('#nTitle').value, date: $<HTMLInputElement>('#nDate').value, theme: $<HTMLSelectElement>('#nThemes select').value, audience: readNew(), confidential: $<HTMLInputElement>('#nConf').checked } });
    $<HTMLDialogElement>('#eventDlg').close(); await load(r.id); store.set('ev:' + S.gid, r.id);
    location.hash = go('organize'); render(); toast(L.organize.mealCreated);
  } catch (err) { fail(err); }
};
export let famDraft: FamDraft[] = [], famOpen: number | null = null, famSave = async (_msg: string): Promise<void> => {}, readNew: () => Audience | null = () => null;
// Families: only their members show; ✏️ opens one family (one at a time), ✓ saves it, ✕ cancels.
export function drawFams(): void {
  if (famOpen === null) famDraft = cur().families.map(f => ({ ...f, members: [...f.members] }));
  const people = activeMembers();
  const count = (f: FamDraft) => f.members.filter(id => M(id)?.active).length;
  $('#famList').innerHTML = famDraft.length ? famDraft.map((f, i) => famOpen === i
    ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="row" style="gap:6px"><input type="text" data-k="name" maxlength="40" value="${h(f.name)}" placeholder="${h(L.organize.familyPlaceholder)}" style="flex:1">
        <button type="button" class="btn sm" id="famOk">${L.organize.saveList}</button>
        <button type="button" class="btn ghost sm" id="famCancel" title="${L.common.cancel}">✕</button></div>
      <div class="catPick" style="margin-top:6px">${personBoxes('famP', people, new Set(f.members))}</div>
      <div class="spread" style="margin-top:6px"><span class="small muted" id="famCount">${L.organize.familyCount(count(f))}</span>
        ${f.id ? `<button type="button" class="link small" id="famDel" style="color:var(--acc)">${L.organize.deleteFamily}</button>` : ''}</div></div>`
    : `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="spread"><b>${h(f.name || L.organize.noName)} <span class="small muted">(${count(f)})</span></b>
        <button type="button" class="btn ghost sm" data-famedit="${i}" title="${h(L.organize.editFamily)}">✏️</button></div>
      <div style="margin-top:6px">${namePills(f.members.map(M).filter(p => p?.active), L.common.nobodyYet)}</div></div>`).join('')
    : `<p class="muted" style="margin-top:10px">${L.organize.noFamilies}</p>`;
  const f = famOpen === null ? undefined : famDraft[famOpen];
  $$('#famList [data-famedit]').forEach(b => b.onclick = () => { famOpen = null; drawFams(); famOpen = +(b.dataset.famedit as string); drawFams(); });
  if (!f) return;
  // "Save" only when something changed (and there is a name).
  const key = (x: Pick<FamDraft, 'name' | 'members'>) => JSON.stringify([x.name.trim(), [...x.members].sort()]);
  const orig = cur().families.find(x => x.id && x.id === f.id);
  const dirty = () => { $<HTMLButtonElement>('#famOk').disabled = !f.name.trim() || (orig ? key(orig) === key(f) : false); };
  dirty();
  $('#famList input[data-k=name]').oninput = e => { f.name = (e.target as HTMLInputElement).value; dirty(); };
  $$<HTMLInputElement>('#famList input[name=famP]').forEach(i => i.onchange = () => {
    f.members = i.checked ? [...new Set([...f.members, i.value])] : f.members.filter(x => x !== i.value);
    $('#famCount').textContent = L.organize.familyCount(count(f)); dirty();
  });
  $('#famOk').onclick = () => famSave(L.organize.familySaved(f.name || L.organize.family));
  $('#famCancel').onclick = () => { famOpen = null; drawFams(); };
  if ($('#famDel')) $('#famDel').onclick = () => {
    if (!confirm(L.organize.confirmDeleteFamily(f.name))) return;
    famDraft.splice(famOpen as number, 1); famSave(L.organize.familyDeleted);
  };
}
export function mailCard(m: MailInfo): string {
  const status = m.own ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">${L.organize.mailOwnHtml(h(m.from))}</p>`
    : m.platform ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">${L.organize.mailPlatformHtml(h(SKIN.name))}</p>`
    : `<p class="banner" style="margin-top:10px">${L.organize.mailLinks}</p>`;
  return `${status}
    <form id="mailForm">
      <label class="f" for="mFrom">${L.create.sender}</label>
      <input type="text" id="mFrom" maxlength="120" required value="${h(m.from || '')}" placeholder="${h(L.create.senderPlaceholder)}">
      <label class="f" for="mKey">${L.create.resendKey}</label>
      <input type="text" id="mKey" autocomplete="off" spellcheck="false" placeholder="${m.own ? h(L.organize.keySaved) : 're_…'}" style="font-family:ui-monospace,monospace">
      ${RESEND_HELP}
      <div class="row" style="margin-top:14px"><button class="btn">${L.organize.saveAndTest}</button>${m.own ? `<button type="button" class="btn danger" id="mRemove">${L.common.remove}</button>` : ''}</div>
    </form>`;
}
export function bindMail(): void {
  $('#mailForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
    try {
      await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { mailFrom: $<HTMLInputElement>('#mFrom').value, resendKey: $<HTMLInputElement>('#mKey').value } });
      toast(L.organize.testSent); await load(cur().event.id); render();
    } catch (err) { fail(err); } finally { if (b) b.disabled = false; }
  };
  if ($('#mRemove')) $('#mRemove').onclick = async () => {
    if (!confirm(cur().group.mail?.platform ? L.organize.confirmRemoveKeyPlatform : L.organize.confirmRemoveKey)) return;
    try { await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { remove: true } }); await load(cur().event.id); render(); toast(L.organize.keyRemoved); } catch (e) { fail(e); }
  };
}
export function drawCats(): void {
  $('#catList').innerHTML = catDraft.map((c, i) => `<div class="catRow" data-i="${i}">
    <button type="button" class="grip" aria-label="${h(L.organize.move)}" title="${h(L.organize.dragToMove)}">⠿</button>
    <input type="text" data-i="${i}" data-k="emoji" value="${h(c.emoji || '')}" maxlength="16" aria-label="${h(L.organize.emoji)}" style="text-align:center">
    <input type="text" data-i="${i}" data-k="name" value="${h(c.name)}" maxlength="40" aria-label="${h(L.organize.name)}">
    <div class="row" style="gap:4px;flex-wrap:nowrap">
      <button type="button" class="btn ghost sm" data-rm="${i}" aria-label="${h(L.common.delete)}">✕</button>
    </div></div>`).join('');
  $$<HTMLInputElement>('#catList input').forEach(inp => inp.oninput = () => { catDraft[+(inp.dataset.i as string)][inp.dataset.k as 'name' | 'emoji'] = inp.value; });
  sortable($('#catList'), '.catRow', order => { catDraft = order.map(i => catDraft[i]); drawCats(); });
  $$('#catList [data-rm]').forEach(b => b.onclick = () => { catDraft.splice(+(b.dataset.rm as string), 1); drawCats(); });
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
      const at = rows().indexOf(row); done(); rows()[at]?.querySelector<HTMLElement>('.grip')!.focus();
    };
    g.onpointerdown = e => {
      e.preventDefault(); // listen on the window: moving the row in the page would lose the pointer capture
      const startY = e.clientY, start = row.offsetTop;
      const follow = (ev: PointerEvent) => { row.style.transform = `translateY(${ev.clientY - startY - (row.offsetTop - start)}px)`; };
      row.classList.add('dragging'); document.body.classList.add('sorting');
      const move = (ev: PointerEvent) => {
        // The row follows the finger; it changes place when it passes the middle of a neighbor.
        follow(ev);
        // New place: before the first neighbor whose middle is below the pointer.
        const others = rows().filter(o => o !== row); if (!others.length) return;
        const next = others.find(o => { const r = o.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
        if (next ? row.nextElementSibling !== next : row !== others.at(-1)?.nextElementSibling) {
          next ? box.insertBefore(row, next) : others.at(-1)!.after(row);
          follow(ev);
        }
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        row.classList.remove('dragging'); row.style.transform = ''; document.body.classList.remove('sorting');
        done();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
  });
}
/** Makes a new personal link for a member and shows it. */
export async function memberLink(p: Member): Promise<void> {
  if (p.linkPending && !confirm(L.organize.confirmNewLink(p.name))) return;
  try {
    const r = await api<TokenResponse>(`groups/${S.gid}/members/${p.id}/link`, { method: 'POST' });
    const mine = p.id === cur().me.id;
    showLink(mine ? L.organize.myLink : L.organize.linkOf(p.name),
      mine ? L.organize.myLinkText : L.organize.linkText(p.name, cur().group.name),
      linkUrl('link', r.token));
    await load(cur().event.id);
    if (S.view === 'organize') render();
  } catch (e) { fail(e); }
}
// The same rule as the server: active, with an email, never logged in.
export const notYet = () => cur().members.filter(p => p.active && p.email && !p.lastSeen && !p.linked);
export let memberEditing: Member | null | undefined = null;
/** The member dialog: edit `p`, or invite someone new without it. */
export function openMember(p?: Member | null): void {
  memberEditing = p;
  $('#memberTitle').textContent = p ? L.organize.editMember(p.full) : L.memberDialog.invite;
  $<HTMLInputElement>('#pName').value = (p?.full || '').replace(/ 🕊️$/, ''); $<HTMLInputElement>('#pEmail').value = p?.email || '';
  $<HTMLInputElement>('#pAdmin').checked = !!p?.admin; $<HTMLInputElement>('#pActive').checked = p ? p.active : true;
  $('#pActiveRow').hidden = !p; $('#pSendRow').hidden = !!p || !cur().group.canMail; $<HTMLInputElement>('#pSend').checked = cur().group.canMail;
  const dietHere = !!p && !p.email && !p.linked;
  $('#pAvBox').hidden = !p; $('#pAv').innerHTML = p ? avatarEditor('pAvIn', p) : ''; if (p) bindAvatar('pAvIn', p);
  $('#pDietBox').hidden = !dietHere; $('#pDiet').innerHTML = dietHere && p ? dietEditor('pDietIn', p.diet) : '';
  $('#pPartnerBox').hidden = !p;
  $('#pPartner').innerHTML = p ? `<option value="">${L.organize.none}</option>` + cur().members.filter(q => q.id !== p.id && (q.active || q.id === p.partner)).sort(byName)
    .map(q => `<option value="${h(q.id)}"${q.id === p.partner ? ' selected' : ''}>${h(q.name)}${q.partner && q.partner !== p.id ? h(L.organize.partnerOf(M(q.partner)?.name.split(' ')[0] || '?')) : ''}</option>`).join('') : '';
  $('#pParents').innerHTML = dietHere && p ? personBoxes('pParent', cur().members.filter(q => q.active && q.id !== p.id && (q.email || q.linked)).sort(byName), new Set(p.parents)) : '';
  $('#pEmailHint').textContent = cur().group.canMail
    ? L.organize.emailHintMail
    : L.organize.emailHintLinks;
  $<HTMLDialogElement>('#memberDlg').showModal(); $('#pName').focus();
}
$('#memberForm').onsubmit = async e => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== 'ok') return;
  e.preventDefault();
  const p = memberEditing;
  const body: { name: string; email: string; admin: boolean; active: boolean; send: boolean; avatar?: string; partner?: string | null; diet?: Diet; parents?: string[] } = { name: $<HTMLInputElement>('#pName').value, email: $<HTMLInputElement>('#pEmail').value.trim(), admin: $<HTMLInputElement>('#pAdmin').checked, active: $<HTMLInputElement>('#pActive').checked, send: $<HTMLInputElement>('#pSend').checked, avatar: p ? readAvatar('pAvIn') : undefined };
  if (p) body.partner = $<HTMLSelectElement>('#pPartner').value || null;
  if (!$('#pDietBox').hidden) { body.diet = readDiet('pDietIn'); body.parents = $$<HTMLInputElement>('input[name=pParent]:checked').map(i => i.value); }
  try {
    if (p) { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body }); toast(L.organize.saved); }
    else {
      const r = await api<AddMemberResponse>(`groups/${S.gid}/members`, { method: 'POST', body });
      $<HTMLDialogElement>('#memberDlg').close(); await load(cur().event.id); render();
      if (r.mailed) toast(L.organize.invitedMailed(body.name));
      else await memberLink(M(r.id)!);
      return;
    }
    $<HTMLDialogElement>('#memberDlg').close(); await load(cur().event.id);
    if (!cur().me.manage) location.hash = go('menu'); else render();
  } catch (err) { fail(err); }
};
