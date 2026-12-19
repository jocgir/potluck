// Attendance: the "who will be there?" card and its buttons.
import type { Status } from '../../shared/api.ts';
import { h } from './dom.ts';
import { api, fail } from './api.ts';
import { audienceLabel } from './audience.ts';
import { actFor, boss, cur, load, M, S } from './state.ts';
import { render } from './nav.ts';
import { L, locale } from './i18n.ts';

// ---------- attendance ----------
export const STATUS: Record<Status, [string, string]> = { oui: ['✅', L.status.oui], 'peut-etre': ['🤔', L.status['peut-etre']], non: ['❌', L.status.non] };
export function presenceCard(): string {
  const st = cur(), guests = new Set(st.guests);
  const mine = [st.me.id, ...actFor().map(c => c.id)].filter(id => guests.has(id));
  const by: Record<Status | 'none', string[]> = { oui: [], 'peut-etre': [], non: [], none: [] };
  for (const id of st.guests) (by[st.attendance[id]] || by.none).push(M(id)?.name || '?');
  const btns = (id: string) => Object.entries(STATUS).map(([k, [e, l]]) => `<button class="btn sm ${st.attendance[id] === k ? '' : 'ghost'}" data-pres="${h(id)}" data-st="${k}" aria-pressed="${st.attendance[id] === k}">${e} ${l}</button>`).join('');
  const list = (k: Status | 'none', label: string) => by[k].length ? `<p class="small" style="margin:4px 0 0"><b>${label} (${by[k].length})${L.common.colon}</b> ${by[k].sort((a, b) => a.localeCompare(b, locale)).map(h).join(', ')}</p>` : '';
  return `<section class="card presenceCard">
    <h2>${st.past ? L.presence.whoWasThere : L.presence.whoWillBeThere}</h2>
    ${mine.length ? mine.map(id => `<div class="row" style="align-items:center;margin-top:10px;gap:6px"><b style="min-width:110px">${id === st.me.id ? L.presence.me : h(M(id)!.name.split(' ')[0])}</b>${btns(id)}</div>`).join('')
      : `<p class="small muted" style="margin:6px 0 0">${L.presence.notInvited}</p>`}
    <p class="small" style="margin:12px 0 0">✅ ${by.oui.length} · 🤔 ${by['peut-etre'].length} · ❌ ${by.non.length} · ${L.presence.noAnswer(by.none.length)}${st.events.find(e => e.id === st.event.id)?.restricted ? ` · <span class="muted">${h(L.presence.guests(boss() ? audienceLabel(st.event.audience) : L.common.people(st.guests.length)))}</span>` : ''}</p>
    <details style="margin-top:6px"><summary class="small" style="cursor:pointer;font-weight:800">${L.presence.showNames}</summary>
      ${list('oui', L.status.presentN)}${list('peut-etre', L.status.maybeN)}${list('non', L.status.absentN)}${list('none', L.status.none)}</details>
  </section>`;
}
document.addEventListener('click', async e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-pres]'); if (!b) return;
  const st = cur(), id = b.dataset.pres as string, status = !b.dataset.st || st.attendance[id] === b.dataset.st ? null : b.dataset.st;
  try { await api(`groups/${S.gid}/events/${st.event.id}/presence`, { method: 'PUT', body: { member_id: id, status } }); await load(st.event.id); render(); } catch (err) { fail(err); }
});
