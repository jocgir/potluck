// View: J'apporte.
import type { Dish, HistoryDish } from '../../shared/api.ts';
import { $, $$, h, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { presenceCard } from './presence.ts';
import { needsCard } from './diet.ts';
import { byOther, catLabel, catOf, cookName, dishTitle, fancyLine, findDupes, inspire, isMine, plainTitle, REACTS, recipeLink, TAGS, words } from './dishes.ts';
import { actFor, boss, canEdit, cur, evOf, go, invitedHere, isOurs, load, loadHistory, locked, myIds, S, type Prefill } from './state.ts';

// ---------- vue : j'apporte ----------
export function viewBring(): void {
  const st = cur();
  $('#main').innerHTML = `<div class="grid2"><section class="card" id="formCard"></section><aside class="stack" id="bringSide"></aside></div>`;
  if (locked()) lockedCard();
  else if (!invitedHere()) $('#formCard').innerHTML = `<h2>${h(st.event.title)}</h2><p class="banner" style="margin-top:12px">Tu n'es pas parmi les invités de ce repas : tu peux voir le menu, mais pas y apporter de plat.</p>`;
  else renderForm();
  renderBringSide();
}
export function lockedCard(): void {
  $('#formCard').innerHTML = `<h2>${h(cur().event.title)}</h2><p class="banner" style="margin-top:12px">🔒 Ce menu est verrouillé : on ne peut plus y ajouter de plats.${cur().past ? ' Tu peux quand même préciser tes plats avec ✏️ (par exemple ce que cachait leur nom pompeux).' : ''}</p>`;
}
export function renderForm(): void {
  if (locked() && !S.edit) return lockedCard();
  const st = cur(), d = S.edit ? st.dishes.find(x => x.id === S.edit) : null;
  const v: Prefill = d || S.prefill || {};
  const tags = new Set((v.tags || '').split(',').filter(Boolean));
  const people = st.members.filter(p => st.guests.includes(p.id) || p.id === v.member_id || p.id === st.me.id);
  $('#formCard').innerHTML = `
    <h2>${d ? 'Modifier le plat' : 'Qu\'apportes-tu ?'}</h2>
    <p class="small muted" style="margin:4px 0 0">${h(st.event.title)}</p>
    <form id="dishForm" autocomplete="off">
      ${boss() || actFor().length ? `<label class="f" for="fMember">Pour qui ?</label>
        <select id="fMember">${(boss() ? people : people.filter(p => myIds().has(p.id) || p.id === v.member_id)).slice().sort((a, b) => Number(b.id === st.me.id) - Number(a.id === st.me.id)).map(p => `<option value="${h(p.id)}"${(v.member_id || st.me.id) === p.id ? ' selected' : ''}>${h(p.name)}${p.id === st.me.id ? ' (moi)' : ''}</option>`).join('')}</select>` : ''}
      <label class="f">Catégorie</label>
      <div class="catPick" id="catPick"></div>
      <label class="f" for="fReal">C'est quoi, au juste ?</label>
      <input type="text" id="fReal" maxlength="160" placeholder="Ex. : trempette étagée, punch, tarte au sucre…" value="${h(v.real_name || '')}">
      <label class="f" for="fFancy">Le nom pompeux 🎩</label>
      <textarea id="fFancy" maxlength="400" rows="2" placeholder="Pour impressionner la galerie, émojis bienvenus">${h(v.fancy || '')}</textarea>
      <button type="button" class="btn ghost sm" style="margin-top:8px" id="inspireBtn">🎲 Inspire-moi</button>
      <div class="fancyPicks" id="fancyPicks" hidden></div>
      <div id="dupes" hidden></div>
      <label class="f" for="fNote">Une note ? <span class="muted" style="font-weight:600">(facultatif)</span></label>
      <input type="text" id="fNote" maxlength="400" placeholder="Ex. : pour 20 personnes, apporte le réchaud…" value="${h(v.note || '')}">
      <label class="f" for="fUrl">Lien vers la recette <span class="muted" style="font-weight:600">(facultatif)</span></label>
      <input type="text" id="fUrl" autocapitalize="off" spellcheck="false" maxlength="600" inputmode="url" placeholder="https://www.ricardocuisine.com/recettes/…" value="${h(v.url || '')}">
      <label class="f">Particularités</label>
      <div class="catPick" id="tagPick">${Object.entries(TAGS).map(([k, [e, l]]) => `<label><input type="checkbox" value="${k}"${tags.has(k) ? ' checked' : ''}><span>${e} ${h(l)}</span></label>`).join('')}</div>
      <div class="row" style="margin-top:20px">
        <button class="btn big">${d ? 'Enregistrer' : 'Ajouter au menu'}</button>
        ${d || S.prefill ? `<button type="button" class="btn ghost big" id="cancelEdit">Annuler</button>` : ''}
      </div>
    </form>`;
  renderCatPick(v.category_id);
  $('#fReal').oninput = $('#fFancy').oninput = checkDupes;
  // Inspire-moi : trois idées à choisir (un nouveau clic en donne trois autres).
  $('#inspireBtn').onclick = () => {
    const box = $('#fancyPicks');
    box.innerHTML = inspire($<HTMLInputElement>('#fReal').value, selectedCat()).map(s => `<button type="button" class="btn ghost sm">${h(s)}</button>`).join('');
    box.hidden = false; $('#inspireBtn').textContent = '🎲 Autres idées';
  };
  $('#fancyPicks').onclick = e => {
    const b = (e.target as Element).closest('button'); if (!b) return;
    $<HTMLTextAreaElement>('#fFancy').value = b.textContent || ''; checkDupes();
    for (const x of $('#fancyPicks').children) x.classList.toggle('ghost', x !== b);
  };
  if ($('#cancelEdit')) $('#cancelEdit').onclick = () => { S.edit = null; S.prefill = null; renderForm(); };
  $('#dishForm').onsubmit = async e => {
    e.preventDefault();
    const body = {
      event_id: st.event.id, category_id: selectedCat(), real_name: $<HTMLInputElement>('#fReal').value, fancy: $<HTMLTextAreaElement>('#fFancy').value, note: $<HTMLInputElement>('#fNote').value, url: $<HTMLInputElement>('#fUrl').value,
      tags: $$<HTMLInputElement>('#tagPick input:checked').map(i => i.value), member_id: $<HTMLSelectElement>('#fMember')?.value
    };
    if (!body.real_name.trim() && !body.fancy.trim()) { toast('Donne au moins un nom à ton plat', true); $('#fReal').focus(); return; }
    if (!body.category_id) { toast('Choisis une catégorie', true); return; }
    const dup = findDupes(body.real_name, body.fancy, S.edit);
    if (dup.length && !S.edit && !confirm(`Ça ressemble à ce qu'apporte déjà ${[...new Set(dup.map(cookName))].join(', ')} :\n\n${dup.map(x => '• ' + dishTitle(x)).join('\n')}\n\nL'ajouter quand même ?`)) return;
    const btn = e.submitter as HTMLButtonElement | null; if (btn) btn.disabled = true;
    try {
      if (S.edit) await api(`groups/${S.gid}/dishes/${S.edit}`, { method: 'PUT', body });
      else await api(`groups/${S.gid}/dishes`, { method: 'POST', body });
      toast(S.edit ? 'Plat modifié' : 'Ajouté au menu 🎉');
      S.edit = null; S.prefill = null;
      await load(st.event.id); renderForm(); renderBringSide();
    } catch (err) { fail(err); } finally { if (btn) btn.disabled = false; }
  };
  checkDupes();
}
export const selectedCat = (): string | null => $<HTMLInputElement>('#catPick input:checked')?.value || null;
/** Draws the category choice; `sel` is the one to check (by default, the one checked now). */
export function renderCatPick(sel?: string | null): void {
  const el = $('#catPick'); if (!el) return;
  sel = sel !== undefined ? sel : selectedCat();
  el.innerHTML = cur().categories.map(c => {
    const n = cur().dishes.filter(d => d.category_id === c.id).length;
    return `<label><input type="radio" name="cat" value="${h(c.id)}"${sel === c.id ? ' checked' : ''}><span>${h(c.emoji || '')} ${h(c.name)} <small class="${n ? '' : 'zero'}">${n}</small></span></label>`;
  }).join('');
  $$('#catPick input').forEach(i => i.onchange = checkDupes);
}
export function checkDupes(): void {
  const box = $('#dupes'); if (!box) return;
  const real = $<HTMLInputElement>('#fReal').value, fancy = $<HTMLTextAreaElement>('#fFancy').value, cat = selectedCat();
  const dup = findDupes(real, fancy, S.edit);
  const same = cat ? cur().dishes.filter(d => d.category_id === cat && d.id !== S.edit && !dup.includes(d)) : [];
  const c = catOf(cat);
  let html = '';
  if (dup.length) html += `<div class="dupes"><b>⚠️ Attention, ça ressemble à :</b><ul>${dup.map(d => `<li>${h(dishTitle(d))}${d.real_name && d.fancy ? ` <span class="muted">(${h(d.real_name)})</span>` : ''} — <b style="display:inline">${h(cookName(d))}</b></li>`).join('')}</ul></div>`;
  if (c) html += same.length
    ? `<div class="dupes" style="background:var(--tint)"><b>Déjà en ${h(c.name.toLowerCase())} (${same.length}) :</b><ul>${same.map(d => `<li>${h(d.real_name || dishTitle(d))} — ${h(cookName(d))}</li>`).join('')}</ul></div>`
    : `<div class="dupes" style="background:var(--sec-bg)"><b style="display:inline">🎯 Rien encore en ${h(c.name.toLowerCase())}.</b> Bon choix !</div>`;
  box.innerHTML = html; box.hidden = !html;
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
// Avis reçus sur un de mes plats, et ce qu'ils suggèrent pour la quantité.
export function feedback(d: Dish): string {
  const r = d.reactions || {}, n = (e: string) => r[e]?.n || 0;
  const shown = REACTS.filter(([e]) => n(e)).map(([e, l]) => `<span title="${l}">${e} ${n(e)}</span>`);
  if (!shown.length) return cur().past ? '' : '<div class="small muted" style="margin-top:3px">Pas encore d\'avis.</div>';
  const pos = n('❤️') + n('🤤') + n('😍'), doubt = n('🤔') + n('🙅');
  const tip = cur().past ? ''
    : pos >= 3 && pos >= 2 * doubt ? '🔥 Ça fait saliver : prévois-en un peu plus.'
    : doubt >= 2 && doubt > pos ? 'Quelques doutes : tu pourrais en faire un peu moins, ou ajuster la recette.' : '';
  return `<div class="small" style="margin-top:3px;display:flex;gap:10px;flex-wrap:wrap">${shown.join('')}</div>${tip ? `<div class="small" style="margin-top:2px;font-weight:700">${tip}</div>` : ''}`;
}
export function renderBringSide(): void {
  const st = cur(), el = $('#bringSide'); if (!el) return;
  const mine = st.dishes.filter(isOurs);
  const classics = myClassics();
  const others = st.dishes.filter(d => !isOurs(d));
  const forWho = (d: HistoryDish) => isMine(d) ? '' : ` · pour <b>${h(cookName(d))}</b>`;
  const kids = actFor().map(c => c.name.split(' ')[0]);
  el.innerHTML = `
    ${st.guests.includes(st.me.id) && !st.attendance[st.me.id] ? presenceCard() : ''}
    ${needsCard('apporter')}
    <section class="card">
      <h2>Mes plats</h2>
      ${kids.length ? `<p class="small muted" style="margin:4px 0 0">Avec ceux de ${h(kids.join(', ').replace(/, ([^,]*)$/, ' et $1'))} : choisis « Pour qui ? » en ajoutant un plat.</p>` : ''}
      ${mine.length ? `<ul class="list" style="margin-top:8px">${mine.map(d => `<li>
        <div class="grow"><div class="t">${h(dishTitle(d))}</div><div class="small muted">${h(catLabel(catOf(d.category_id)))}${d.real_name && d.fancy ? ' · ' + h(d.real_name) : ''}${forWho(d)}${byOther(d) ? ` · <i>${h(byOther(d))}</i>` : ''}${recipeLink(d)}</div>${feedback(d)}</div>
        ${canEdit(d) ? `<button class="btn ghost sm" data-edit="${h(d.id)}" title="Modifier">✏️</button>${!locked() ? `<button class="btn ghost sm" data-del="${h(d.id)}" title="Retirer">🗑️</button>` : ''}` : ''}
      </li>`).join('')}</ul>` : `<p class="muted">Rien pour l'instant. À toi de jouer !</p>`}
      ${boss() && others.length ? `<details style="margin-top:14px"><summary class="small" style="font-weight:800;cursor:pointer">Organisateur : modifier les plats des autres (${others.length})</summary>
        <ul class="list" style="margin-top:6px">${others.map(d => `<li><div class="grow"><div class="t" style="font-size:15px">${h(dishTitle(d))}</div><div class="small muted">${h(cookName(d))}</div></div>
        <button class="btn ghost sm" data-edit="${h(d.id)}">✏️</button><button class="btn ghost sm" data-del="${h(d.id)}">🗑️</button></li>`).join('')}</ul></details>` : ''}
    </section>
    <section class="card">
      <h2>Mes classiques</h2>
      <p class="small muted" style="margin:6px 0 4px">Ce que tu as apporté aux autres repas du groupe. Un clic pour le refaire.</p>
      ${S.hist === null ? '<p class="muted">Chargement…</p>' : classics.length ? `<ul class="list">${classics.slice(0, 12).map(d => `<li>
        <div class="grow"><div class="t">${h(plainTitle(d))}</div>${fancyLine(d)}<div class="small muted">${h(evOf(d.event_id)?.title || '')} · ${h(catLabel(catOf(d.category_id)))}${forWho(d)}${recipeLink(d)}</div></div>
        ${!locked() ? `<button class="btn ghost sm" data-redo="${h(d.id)}">↻ Refaire</button>` : ''}</li>`).join('')}</ul>` : `<p class="muted">Pas encore d'historique.</p>`}
    </section>`;
  $$('[data-edit]', el).forEach(b => b.onclick = () => { S.edit = b.dataset.edit as string; S.prefill = null; renderForm(); $('#formCard').scrollIntoView({ behavior: 'smooth' }); });
  $$('[data-del]', el).forEach(b => b.onclick = async () => {
    const d = st.dishes.find(x => x.id === b.dataset.del)!;
    if (!confirm(`Retirer « ${dishTitle(d)} » du menu ?`)) return;
    try { await api(`groups/${S.gid}/dishes/${d.id}`, { method: 'DELETE' }); if (S.edit === d.id) S.edit = null; await load(st.event.id); if (!locked()) renderForm(); renderBringSide(); toast('Plat retiré'); } catch (e) { fail(e); }
  });
  $$('[data-redo]', el).forEach(b => b.onclick = () => redo(classics.find(x => x.id === b.dataset.redo)));
  if (S.hist === null) loadHistory().then(() => { if (S.view === 'apporter') renderBringSide(); });
}
/** Starts the dish form from an earlier dish: mine to bring again, or someone else's as an idea (without the note). */
export function redo(d: HistoryDish | undefined, asMine?: boolean): void {
  if (!d) return;
  S.edit = null;
  S.prefill = { category_id: catOf(d.category_id) ? d.category_id : null, real_name: d.real_name, fancy: d.fancy, note: asMine === false ? null : d.note, tags: d.tags, url: d.url, member_id: asMine !== false && myIds().has(d.member_id) ? d.member_id : undefined };
  if (S.view !== 'apporter') { location.hash = go('apporter'); return; }
  renderForm(); $('#formCard').scrollIntoView({ behavior: 'smooth' });
}
