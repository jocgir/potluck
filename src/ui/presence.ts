// @ts-nocheck -- typed module by module in #4, step 5.
// Attendance: the "Qui sera là ?" card and its buttons.
import { h } from './dom.ts';
import { api, fail } from './api.ts';
import { audienceLabel } from './audience.ts';
import { actFor, boss, load, M, S } from './state.ts';
import { render } from './nav.ts';

// ---------- présences ----------
export const STATUS = { oui: ['✅', 'Présent'], 'peut-etre': ['🤔', 'Peut-être'], non: ['❌', 'Absent'] };
export function presenceCard() {
  const st = S.st, guests = new Set(st.guests);
  const mine = [st.me.id, ...actFor().map(c => c.id)].filter(id => guests.has(id));
  const by = { oui: [], 'peut-etre': [], non: [], none: [] };
  for (const id of st.guests) (by[st.attendance[id]] || by.none).push(M(id)?.name || '?');
  const btns = id => Object.entries(STATUS).map(([k, [e, l]]) => `<button class="btn sm ${st.attendance[id] === k ? '' : 'ghost'}" data-pres="${h(id)}" data-st="${k}" aria-pressed="${st.attendance[id] === k}">${e} ${l}</button>`).join('');
  const list = (k, label) => by[k].length ? `<p class="small" style="margin:4px 0 0"><b>${label} (${by[k].length}) :</b> ${by[k].sort((a, b) => a.localeCompare(b, 'fr')).map(h).join(', ')}</p>` : '';
  return `<section class="card presenceCard">
    <h2>${st.past ? 'Qui était là ?' : 'Qui sera là ?'}</h2>
    ${mine.length ? mine.map(id => `<div class="row" style="align-items:center;margin-top:10px;gap:6px"><b style="min-width:110px">${id === st.me.id ? 'Moi' : h(M(id).name.split(' ')[0])}</b>${btns(id)}</div>`).join('')
      : `<p class="small muted" style="margin:6px 0 0">Tu n'es pas parmi les invités de ce repas.</p>`}
    <p class="small" style="margin:12px 0 0">✅ ${by.oui.length} · 🤔 ${by['peut-etre'].length} · ❌ ${by.non.length} · ${by.none.length} sans réponse${st.events.find(e => e.id === st.event.id)?.restricted ? ` · <span class="muted">invités : ${h(boss() ? audienceLabel(st.event.audience) : st.guests.length + ' personnes')}</span>` : ''}</p>
    <details style="margin-top:6px"><summary class="small" style="cursor:pointer;font-weight:800">Voir les noms</summary>
      ${list('oui', '✅ Présents')}${list('peut-etre', '🤔 Peut-être')}${list('non', '❌ Absents')}${list('none', 'Sans réponse')}</details>
  </section>`;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-pres]'); if (!b) return;
  const st = S.st, id = b.dataset.pres, status = !b.dataset.st || st.attendance[id] === b.dataset.st ? null : b.dataset.st;
  try { await api(`groups/${S.gid}/events/${st.event.id}/presence`, { method: 'PUT', body: { member_id: id, status } }); await load(st.event.id); render(); } catch (err) { fail(err); }
});
