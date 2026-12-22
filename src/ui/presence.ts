// Attendance: the "who will be there?" card and its buttons.
import type { AttendanceBody, Ok, Status } from '../../shared/api.ts';
import { h } from './dom.ts';
import { api, fail } from './api.ts';
import { audienceLabel } from './audience.ts';
import { actFor, boss, cur, load, M, S } from './state.ts';
import { render } from './nav.ts';
import { t, tHtml, locale } from './i18n.ts';

// ---------- attendance ----------
export const STATUS: Record<Status, [string, string]> = {
  oui: ['✅', t('status.oui')],
  'peut-etre': ['🤔', t('status.peut-etre')],
  non: ['❌', t('status.non')],
};
export function presenceCard(): string {
  const st = cur(),
    guests = new Set(st.guests);
  const mine = [st.me.id, ...actFor().map(c => c.id)].filter(id => guests.has(id));
  const by: Record<Status | 'none', string[]> = { oui: [], 'peut-etre': [], non: [], none: [] };
  for (const id of st.guests) (by[st.attendance[id]] || by.none).push(M(id)?.name || '?');
  const btns = (id: string) =>
    Object.entries(STATUS)
      .map(
        ([k, [e, l]]) =>
          `<button class="btn sm ${st.attendance[id] === k ? '' : 'ghost'}" data-pres="${h(id)}" data-st="${k}" aria-pressed="${st.attendance[id] === k}">${e} ${l}</button>`,
      )
      .join('');
  const list = (k: Status | 'none', label: string) =>
    by[k].length
      ? `<p class="small m-0 mt-4">${tHtml('common.labeled', { label: `<b>${h(label)} (${by[k].length})</b>` }, { value: by[k].sort((a, b) => a.localeCompare(b, locale)).join(', ') })}</p>`
      : '';
  return `<section class="card presenceCard">
    <h2>${st.past ? t('presence.whoWasThere') : t('presence.whoWillBeThere')}</h2>
    ${
      mine.length
        ? mine
            .map(
              id =>
                `<div class="row items-center gap-6 mt-10"><b class="minw-110">${id === st.me.id ? t('presence.me') : h(M(id)!.name.split(' ')[0])}</b>${btns(id)}</div>`,
            )
            .join('')
        : `<p class="small muted m-0 mt-6">${t('presence.notInvited')}</p>`
    }
    <p class="small m-0 mt-12">✅ ${by.oui.length} · 🤔 ${by['peut-etre'].length} · ❌ ${by.non.length} · ${t('presence.noAnswer', { n: by.none.length })}${st.events.find(e => e.id === st.event.id)?.restricted ? ` · <span class="muted">${h(t('presence.guests', { who: boss() ? audienceLabel(st.event.audience) : t('common.people', { n: st.guests.length }) }))}</span>` : ''}</p>
    <details class="mt-6"><summary class="small pointer w800">${t('presence.showNames')}</summary>
      ${list('oui', t('status.presentN'))}${list('peut-etre', t('status.maybeN'))}${list('non', t('status.absentN'))}${list('none', t('status.none'))}</details>
  </section>`;
}
document.addEventListener('click', async e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-pres]');
  if (!b) return;
  const st = cur(),
    id = b.dataset.pres as string,
    status = !b.dataset.st || st.attendance[id] === b.dataset.st ? null : (b.dataset.st as Status);
  try {
    await api<Ok, AttendanceBody>(`groups/${S.gid}/events/${st.event.id}/presence`, { method: 'PUT', body: { member_id: id, status } });
    await load(st.event.id);
    render();
  } catch (err) {
    fail(err);
  }
});
