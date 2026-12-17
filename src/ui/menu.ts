// @ts-nocheck -- typed module by module in #4, step 5.
// View: the menu.
import { $, $$, fmtDate, h, store } from './dom.ts';
import { api, fail } from './api.ts';
import { presenceCard } from './presence.ts';
import { needsCard } from './diet.ts';
import { byOther, cookName, dishTitle, groupByCat, isMine, REACTS, recipeLink, tagIcons } from './dishes.ts';
import { boss, go, invitedHere, load, locked, M, S, T } from './state.ts';
import { av } from './avatar.ts';
import { render } from './nav.ts';
import { sheetsDialog } from './print.ts';

// ---------- vue : le menu ----------
export function dishHTML(d, reveal) {
  const r = d.reactions || {};
  const reacts = REACTS.map(([e, label]) => {
    const x = r[e] || { n: 0, mine: false };
    return `<button class="react${x.mine ? ' on' : ''}" data-react="${h(d.id)}" data-e="${e}" title="${label}" aria-pressed="${x.mine}">${e}${x.n ? `<b>${x.n}</b>` : ''}</button>`;
  }).join('');
  return `<div class="dish${isMine(d) ? ' mine' : ''}">
    <div class="fn">${h(dishTitle(d))}</div>
    ${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}
    <div class="byrow"><div class="by">par ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${byOther(d) ? ` <span class="muted noprint" style="font-style:italic">(${h(byOther(d))})</span>` : ''}${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}${recipeLink(d)}</div>
    <div class="reacts">${reacts}</div></div>
    ${d.note ? `<div class="note">${h(d.note)}</div>` : ''}
  </div>`;
}
export function viewMenu() {
  const st = S.st, ev = st.event, reveal = store.get('reveal', false);
  const groups = groupByCat(st.dishes);
  const cooks = new Set(st.dishes.map(d => d.member_id)).size;
  $('#main').innerHTML = `
    ${ev.locked ? `<p class="banner" style="text-align:center">🔒 Ce menu est verrouillé${boss() ? ' (tu peux encore le modifier comme organisateur)' : ''}.</p>` : ''}
    <div class="menuHead">
      <div class="kicker">${st.dishes.length} plat${st.dishes.length > 1 ? 's' : ''} · ${cooks} cuisinier${cooks > 1 ? 's' : ''}</div>
      <h1>${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      ${ev.forWho ? `<div style="margin-top:8px"><span class="pill sec">👪 ${h(ev.forWho)} · ${st.guests.length} invité${st.guests.length > 1 ? 's' : ''}</span></div>` : ''}
      ${ev.note ? `<p class="muted" style="max-width:600px;margin:10px auto 0;white-space:pre-line">${h(ev.note)}</p>` : ''}
    </div>
    <div class="counts">${groups.filter(g => g.c).map(g => `<a href="#" data-jump="${h(g.c.id)}" class="pill ${g.list.length ? 'sec' : 'acc'}">${h(g.c.emoji || '')} ${h(g.c.name)} · ${g.list.length}</a>`).join('')}</div>
    <div class="noprint stack" style="max-width:760px;margin:14px auto 0">${presenceCard()}${needsCard('menu')}</div>
    <div class="tools">
      ${!locked() && invitedHere() ? `<a class="btn sm" href="${go('apporter')}">🎁 J'apporte quelque chose</a>` : ''}
      <button class="btn ghost sm" id="revealBtn" aria-pressed="${reveal}">${reveal ? '🙈 Cacher les vrais noms' : '🔍 Révéler les vrais noms'}</button>
      <button class="btn ghost sm" id="printBtn">🖨️ Imprimer</button>
      <button class="btn ghost sm" id="tvBtn">📺 Mode télé</button>
    </div>
    ${st.dishes.length ? `<p class="small muted noprint legend" style="text-align:center;margin:10px auto 0;max-width:680px">Donne ton avis sur les plats : ${REACTS.map(([e, l]) => `${e} ${l}`).join(' · ')}. Selon l'enthousiasme, chaque cuisinier peut ajuster ses quantités.</p>` : ''}
    <article class="menu">
      <div class="menuHead" style="padding-top:0"><h1 class="mOnly">${h(ev.title)}</h1>${ev.date || ev.place ? `<div class="when mOnly">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}${T().parade ? `<div class="parade" aria-hidden="true">${T().parade.map(e => `<span>${e}</span>`).join('')}</div>` : ''}<div class="orn">${T().icon} ${h(T().orn)} ${T().icon}</div></div>
      ${groups.map(g => `<section class="sect" id="cat-${h(g.c ? g.c.id : 'x')}">
        <h2>${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}${h(g.c ? g.c.name : 'Sans catégorie')}${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}</h2>
        ${g.list.length ? g.list.map(d => dishHTML(d, reveal)).join('') :
          `<div class="empty">Rien encore en ${h(g.c.name.toLowerCase())}.${!locked() ? ` <a class="btn sm ghost" style="margin-left:6px" href="${go('apporter')}" data-cat="${h(g.c.id)}">Je m'en occupe</a>` : ''}</div>`}
      </section>`).join('')}
    </article>`;
  $('#revealBtn').onclick = () => { store.set('reveal', !reveal); viewMenu(); };
  $('#tvBtn').onclick = () => sheetsDialog('tv');
  $('#printBtn').onclick = () => sheetsDialog('print');
  $$('[data-react]').forEach(b => b.onclick = async () => {
    try { await api(`groups/${S.gid}/dishes/${b.dataset.react}/react`, { method: 'POST', body: { emoji: b.dataset.e } }); await load(st.event.id); render(); } catch (e) { fail(e); }
  });
  $$('[data-jump]').forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById('cat-' + a.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }); });
  $$('[data-cat]').forEach(a => a.onclick = () => { S.edit = null; S.prefill = { category_id: a.dataset.cat }; });
}
