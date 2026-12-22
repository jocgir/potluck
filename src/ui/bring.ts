// View: what I bring.
import type { Dish, DishBody, HistoryDish, Ok } from '../../shared/api.ts';
import { $, $$, h, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { presenceCard } from './presence.ts';
import { needsCard } from './diet.ts';
import {
  byOther,
  catLabel,
  catOf,
  cookName,
  dishTitle,
  fancyLine,
  findDupes,
  inspire,
  isMine,
  plainTitle,
  REACTS,
  recipeLink,
  TAGS,
  words,
} from './dishes.ts';
import { actFor, boss, canEdit, cur, evOf, go, invitedHere, isOurs, load, loadHistory, locked, myIds, S, type Prefill } from './state.ts';
import { listOf, t, tHtml } from './i18n.ts';

// ---------- view: what I bring ----------
export function viewBring(): void {
  const st = cur();
  $('#main').innerHTML =
    `<div class="grid2"><section class="card" id="formCard"></section><aside class="stack" id="bringSide"></aside></div>`;
  if (locked()) lockedCard();
  else if (!invitedHere()) $('#formCard').innerHTML = `<h2>${h(st.event.title)}</h2><p class="banner mt-12">${t('bring.notInvited')}</p>`;
  else renderForm();
  renderBringSide();
}
export function lockedCard(): void {
  $('#formCard').innerHTML =
    `<h2>${h(cur().event.title)}</h2><p class="banner mt-12">${t('bring.locked')}${cur().past ? t('bring.lockedPast') : ''}</p>`;
}
export function renderForm(): void {
  if (locked() && !S.edit) {
    lockedCard();
    return;
  }
  const st = cur(),
    d = S.edit ? st.dishes.find(x => x.id === S.edit) : null;
  const v: Prefill = d || S.prefill || {};
  const tags = new Set((v.tags || '').split(',').filter(Boolean));
  const people = st.members.filter(p => st.guests.includes(p.id) || p.id === v.member_id || p.id === st.me.id);
  $('#formCard').innerHTML = `
    <h2>${d ? t('bring.editTitle') : t('bring.newTitle')}</h2>
    <p class="small muted m-0 mt-4">${h(st.event.title)}</p>
    <form id="dishForm" autocomplete="off">
      ${
        boss() || actFor().length
          ? `<label class="f" for="fMember">${t('bring.forWho')}</label>
        <select id="fMember">${(boss() ? people : people.filter(p => myIds().has(p.id) || p.id === v.member_id))
          .slice()
          .sort((a, b) => Number(b.id === st.me.id) - Number(a.id === st.me.id))
          .map(
            p =>
              `<option value="${h(p.id)}"${(v.member_id || st.me.id) === p.id ? ' selected' : ''}>${h(p.name)}${p.id === st.me.id ? t('bring.meSuffix') : ''}</option>`,
          )
          .join('')}</select>`
          : ''
      }
      <label class="f">${t('bring.category')}</label>
      <div class="catPick" id="catPick"></div>
      <label class="f" for="fReal">${t('bring.real')}</label>
      <input type="text" id="fReal" maxlength="160" placeholder="${h(t('bring.realPlaceholder'))}" value="${h(v.real_name || '')}">
      <label class="f" for="fFancy">${t('bring.fancy')}</label>
      <textarea id="fFancy" maxlength="400" rows="2" placeholder="${h(t('bring.fancyPlaceholder'))}">${h(v.fancy || '')}</textarea>
      <button type="button" class="btn ghost sm mt-8" id="inspireBtn">${t('bring.inspire')}</button>
      <div class="fancyPicks" id="fancyPicks" hidden></div>
      <div id="dupes" hidden></div>
      <label class="f" for="fNote">${h(t('bring.note'))} <span class="muted w600">${h(t('common.optional'))}</span></label>
      <input type="text" id="fNote" maxlength="400" placeholder="${h(t('bring.notePlaceholder'))}" value="${h(v.note || '')}">
      <label class="f" for="fUrl">${h(t('bring.url'))} <span class="muted w600">${h(t('common.optional'))}</span></label>
      <input type="text" id="fUrl" autocapitalize="off" spellcheck="false" maxlength="600" inputmode="url" placeholder="${h(t('bring.urlPlaceholder'))}" value="${h(v.url || '')}">
      <label class="f">${t('bring.tags')}</label>
      <div class="catPick" id="tagPick">${Object.entries(TAGS)
        .map(
          ([k, [e, l]]) => `<label><input type="checkbox" value="${k}"${tags.has(k) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`,
        )
        .join('')}</div>
      <div class="row mt-20">
        <button class="btn big">${d ? t('common.save') : t('bring.add')}</button>
        ${d || S.prefill ? `<button type="button" class="btn ghost big" id="cancelEdit">${t('common.cancel')}</button>` : ''}
      </div>
    </form>`;
  renderCatPick(v.category_id);
  $('#fReal').oninput = $('#fFancy').oninput = checkDupes;
  // Inspire me: three ideas to pick from (another click gives three more).
  $('#inspireBtn').onclick = async () => {
    const box = $('#fancyPicks');
    box.innerHTML = (await inspire($<HTMLInputElement>('#fReal').value, selectedCat()))
      .map(s => `<button type="button" class="btn ghost sm">${h(s)}</button>`)
      .join('');
    box.hidden = false;
    $('#inspireBtn').textContent = t('bring.moreIdeas');
  };
  $('#fancyPicks').onclick = e => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    $<HTMLTextAreaElement>('#fFancy').value = b.textContent || '';
    checkDupes();
    for (const x of $('#fancyPicks').children) x.classList.toggle('ghost', x !== b);
  };
  if ($('#cancelEdit'))
    $('#cancelEdit').onclick = () => {
      S.edit = null;
      S.prefill = null;
      renderForm();
    };
  $('#dishForm').onsubmit = async e => {
    e.preventDefault();
    const body = {
      event_id: st.event.id,
      category_id: selectedCat(),
      real_name: $<HTMLInputElement>('#fReal').value,
      fancy: $<HTMLTextAreaElement>('#fFancy').value,
      note: $<HTMLInputElement>('#fNote').value,
      url: $<HTMLInputElement>('#fUrl').value,
      tags: $$<HTMLInputElement>('#tagPick input:checked').map(i => i.value),
      member_id: $<HTMLSelectElement>('#fMember')?.value,
    };
    if (!body.real_name.trim() && !body.fancy.trim()) {
      toast(t('bring.nameRequired'), true);
      $('#fReal').focus();
      return;
    }
    if (!body.category_id) {
      toast(t('bring.chooseCategory'), true);
      return;
    }
    const dup = findDupes(body.real_name, body.fancy, S.edit);
    if (
      dup.length &&
      !S.edit &&
      !confirm(
        t('bring.confirmDupe', { cooks: [...new Set(dup.map(cookName))].join(', '), list: dup.map(x => '• ' + dishTitle(x)).join('\n') }),
      )
    )
      return;
    const btn = e.submitter as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    try {
      if (S.edit) await api<Ok, DishBody>(`groups/${S.gid}/dishes/${S.edit}`, { method: 'PUT', body });
      else await api<Ok, DishBody>(`groups/${S.gid}/dishes`, { method: 'POST', body });
      toast(S.edit ? t('bring.edited') : t('bring.added'));
      S.edit = null;
      S.prefill = null;
      await load(st.event.id);
      renderForm();
      renderBringSide();
    } catch (err) {
      fail(err);
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  checkDupes();
}
export const selectedCat = (): string | null => $<HTMLInputElement>('#catPick input:checked')?.value || null;
/** Draws the category choice; `sel` is the one to check (by default, the one checked now). */
export function renderCatPick(sel?: string | null): void {
  const el = $('#catPick');
  if (!el) return;
  sel = sel !== undefined ? sel : selectedCat();
  el.innerHTML = cur()
    .categories.map(c => {
      const n = cur().dishes.filter(d => d.category_id === c.id).length;
      return `<label><input type="radio" name="cat" value="${h(c.id)}"${sel === c.id ? ' checked' : ''}><span>${h(c.emoji || '')} ${h(c.name)} <small class="${n ? '' : 'zero'}">${n}</small></span></label>`;
    })
    .join('');
  $$('#catPick input').forEach(i => (i.onchange = checkDupes));
}
export function checkDupes(): void {
  const box = $('#dupes');
  if (!box) return;
  const real = $<HTMLInputElement>('#fReal').value,
    fancy = $<HTMLTextAreaElement>('#fFancy').value,
    cat = selectedCat();
  const dup = findDupes(real, fancy, S.edit);
  const same = cat ? cur().dishes.filter(d => d.category_id === cat && d.id !== S.edit && !dup.includes(d)) : [];
  const c = catOf(cat);
  let html = '';
  if (dup.length)
    html += `<div class="dupes"><b>${t('bring.looksLike')}</b><ul>${dup.map(d => `<li>${h(dishTitle(d))}${d.real_name && d.fancy ? ` <span class="muted">(${h(d.real_name)})</span>` : ''} — <b class="inline">${h(cookName(d))}</b></li>`).join('')}</ul></div>`;
  if (c)
    html += same.length
      ? `<div class="dupes bg-tint"><b>${h(t('bring.alreadyIn', { category: c.name.toLowerCase(), n: same.length }))}</b><ul>${same.map(d => `<li>${h(d.real_name || dishTitle(d))} — ${h(cookName(d))}</li>`).join('')}</ul></div>`
      : `<div class="dupes bg-sec"><b class="inline">${h(t('bring.nothingIn', { category: c.name.toLowerCase() }))}</b>${t('bring.goodChoice')}</div>`;
  box.innerHTML = html;
  box.hidden = !html;
}
/** The dishes I (or those I act for) brought to the other meals, once each. */
export function myClassics(): HistoryDish[] {
  const seen = new Map<string, HistoryDish>();
  for (const d of [...(S.hist || [])].reverse()) {
    if (!myIds().has(d.member_id) || d.event_id === cur().event.id) continue;
    const k = d.member_id + ':' + (words(d.fancy || d.real_name).join(' ') || d.id);
    const first = seen.get(k);
    if (!first) seen.set(k, { ...d });
    else if (!first.real_name && d.real_name) first.real_name = d.real_name;
  }
  return [...seen.values()];
}
// The feedback on one of my dishes, and what it suggests for the quantity.
export function feedback(d: Dish): string {
  const r = d.reactions || {},
    n = (e: string) => r[e]?.n || 0;
  const shown = REACTS.filter(([e]) => n(e)).map(([e, l]) => `<span title="${h(l)}">${e} ${n(e)}</span>`);
  if (!shown.length) return cur().past ? '' : `<div class="small muted mt-3">${t('bring.noFeedback')}</div>`;
  const pos = n('❤️') + n('🤤') + n('😍'),
    doubt = n('🤔') + n('🙅');
  const tip = cur().past ? '' : pos >= 3 && pos >= 2 * doubt ? t('bring.tipMore') : doubt >= 2 && doubt > pos ? t('bring.tipLess') : '';
  return `<div class="small flex gap-10 fwrap mt-3">${shown.join('')}</div>${tip ? `<div class="small w700 mt-2">${tip}</div>` : ''}`;
}
export function renderBringSide(): void {
  const st = cur(),
    el = $('#bringSide');
  if (!el) return;
  const mine = st.dishes.filter(isOurs);
  const classics = myClassics();
  const others = st.dishes.filter(d => !isOurs(d));
  const forWho = (d: HistoryDish) => (isMine(d) ? '' : ' · ' + tHtml('bring.for', { name: `<b>${h(cookName(d))}</b>` }));
  const kids = actFor().map(c => c.name.split(' ')[0]);
  el.innerHTML = `
    ${st.guests.includes(st.me.id) && !st.attendance[st.me.id] ? presenceCard() : ''}
    ${needsCard('bring')}
    <section class="card">
      <h2>${t('bring.myDishes')}</h2>
      ${kids.length ? `<p class="small muted m-0 mt-4">${h(t('bring.withThose', { names: listOf(kids) }))}</p>` : ''}
      ${
        mine.length
          ? `<ul class="list mt-8">${mine
              .map(
                d => `<li>
        <div class="grow"><div class="t">${h(dishTitle(d))}</div><div class="small muted">${h(catLabel(catOf(d.category_id)))}${d.real_name && d.fancy ? ' · ' + h(d.real_name) : ''}${forWho(d)}${byOther(d) ? ` · <i>${h(byOther(d))}</i>` : ''}${recipeLink(d)}</div>${feedback(d)}</div>
        ${canEdit(d) ? `<button class="btn ghost sm" data-edit="${h(d.id)}" title="${t('common.edit')}">✏️</button>${!locked() ? `<button class="btn ghost sm" data-del="${h(d.id)}" title="${t('common.remove')}">🗑️</button>` : ''}` : ''}
      </li>`,
              )
              .join('')}</ul>`
          : `<p class="muted">${t('bring.nothingYet')}</p>`
      }
      ${
        boss() && others.length
          ? `<details class="mt-14"><summary class="small w800 pointer">${t('bring.othersDishes', { n: others.length })}</summary>
        <ul class="list mt-6">${others
          .map(
            d => `<li><div class="grow"><div class="t fs-15">${h(dishTitle(d))}</div><div class="small muted">${h(cookName(d))}</div></div>
        <button class="btn ghost sm" data-edit="${h(d.id)}">✏️</button><button class="btn ghost sm" data-del="${h(d.id)}">🗑️</button></li>`,
          )
          .join('')}</ul></details>`
          : ''
      }
    </section>
    <section class="card">
      <h2>${t('bring.classics')}</h2>
      <p class="small muted m-0 mt-6 mb-4">${t('bring.classicsHint')}</p>
      ${
        S.hist === null
          ? `<p class="muted">${t('common.loading')}</p>`
          : classics.length
            ? `<ul class="list">${classics
                .slice(0, 12)
                .map(
                  d => `<li>
        <div class="grow"><div class="t">${h(plainTitle(d))}</div>${fancyLine(d)}<div class="small muted">${h(evOf(d.event_id)?.title || '')} · ${h(catLabel(catOf(d.category_id)))}${forWho(d)}${recipeLink(d)}</div></div>
        ${!locked() ? `<button class="btn ghost sm" data-redo="${h(d.id)}">${t('bring.redo')}</button>` : ''}</li>`,
                )
                .join('')}</ul>`
            : `<p class="muted">${t('bring.noHistory')}</p>`
      }
    </section>`;
  $$('[data-edit]', el).forEach(
    b =>
      (b.onclick = () => {
        S.edit = b.dataset.edit as string;
        S.prefill = null;
        renderForm();
        $('#formCard').scrollIntoView({ behavior: 'smooth' });
      }),
  );
  $$('[data-del]', el).forEach(
    b =>
      (b.onclick = async () => {
        const d = st.dishes.find(x => x.id === b.dataset.del)!;
        if (!confirm(t('bring.confirmRemove', { dish: dishTitle(d) }))) return;
        try {
          await api(`groups/${S.gid}/dishes/${d.id}`, { method: 'DELETE' });
          if (S.edit === d.id) S.edit = null;
          await load(st.event.id);
          if (!locked()) renderForm();
          renderBringSide();
          toast(t('bring.removed'));
        } catch (e) {
          fail(e);
        }
      }),
  );
  $$('[data-redo]', el).forEach(b => (b.onclick = () => redo(classics.find(x => x.id === b.dataset.redo))));
  if (S.hist === null)
    void loadHistory().then(() => {
      if (S.view === 'bring') renderBringSide();
    });
}
/** Starts the dish form from an earlier dish: mine to bring again, or someone else's as an idea (without the note). */
export function redo(d: HistoryDish | undefined, asMine?: boolean): void {
  if (!d) return;
  S.edit = null;
  S.prefill = {
    category_id: catOf(d.category_id) ? d.category_id : null,
    real_name: d.real_name,
    fancy: d.fancy,
    note: asMine === false ? null : d.note,
    tags: d.tags,
    url: d.url,
    member_id: asMine !== false && myIds().has(d.member_id) ? d.member_id : undefined,
  };
  if (S.view !== 'bring') {
    location.hash = go('bring');
    return;
  }
  renderForm();
  $('#formCard').scrollIntoView({ behavior: 'smooth' });
}
