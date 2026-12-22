// View: who brings what.
import type { AttendanceBody, Category, Dish, Ok } from '../../shared/api.ts';
import { $, $$, colorOf, h, initial } from './dom.ts';
import { api, fail } from './api.ts';
import { byName } from './people.ts';
import { STATUS } from './presence.ts';
import { catLabel, catOf, cookName, dishTitle } from './dishes.ts';
import { boss, cur, go, load, locked, M, myIds, S, type Member } from './state.ts';
import { av } from './avatar.ts';
import { render } from './nav.ts';
import { t } from './i18n.ts';

// ---------- view: who brings what ----------
// Every guest of the meal: an answer icon, and one icon per dish category (in the order of the categories).
// Clicking the answer opens the choice (for oneself, one's children, or everyone for the meal's organizers).
export function guestTable(guests: Member[], by: Map<string, Dish[]>): string {
  const st = cur(),
    mine = myIds();
  const order: Record<string, number> = { oui: 0, 'peut-etre': 1, undefined: 2, non: 3 };
  const rows = [...guests].sort((a, b) => order[String(st.attendance[a.id])] - order[String(st.attendance[b.id])] || byName(a, b));
  const count = (k: string) => guests.filter(p => st.attendance[p.id] === k).length;
  const none = guests.filter(p => !st.attendance[p.id]).length;
  const auto = new Set(st.implied || []);
  // One column per category (even empty), in the order of the categories.
  const cols: (Pick<Category, 'emoji' | 'name'> & { id: string | null })[] = [...st.categories];
  if (st.dishes.some(d => !catOf(d.category_id))) cols.push({ id: null, emoji: '🍽️', name: t('dish.noCategory') });
  const dishes = (p: Member) =>
    cols
      .map(c => {
        const list = (by.get(p.id) || []).filter(d => (catOf(d.category_id) ? d.category_id : null) === c.id);
        const tip = list.length
          ? t('common.labeled', {
              label: catLabel(c.id ? c : null),
              value: '\n' + list.map(d => '• ' + (d.real_name || dishTitle(d))).join('\n'),
            })
          : '';
        // ×2, ×3… when someone brings several dishes in this category (nothing for one).
        return `<td class="dslot" ${tip ? `title="${h(tip)}"` : ''}>${list.length ? `<span class="ic">${h(c.emoji || '🍽️')}${list.length > 1 ? `<small class="n">×${list.length}</small>` : ''}</span>` : ''}</td>`;
      })
      .join('');
  // Dishes per category for the whole meal, shown in the header (×0, ×1…).
  const total = (id: string | null) => st.dishes.filter(d => (catOf(d.category_id) ? d.category_id : null) === id).length;
  const answer = (p: Member) => {
    const k = st.attendance[p.id],
      e = k ? STATUS[k][0] : '';
    const tip = k ? STATUS[k][1] + (auto.has(p.id) ? t('who.impliedByDish') : '') : t('status.none');
    return boss() || mine.has(p.id)
      ? `<button type="button" class="presBtn${k ? '' : ' empty'}" data-presmenu="${h(p.id)}" title="${h(t('who.clickToChange', { tip }))}" aria-label="${h(t('common.labeled', { label: p.name, value: tip }))}">${e || '＋'}</button>`
      : `<span title="${h(tip)}">${e}</span>`;
  };
  const others = st.past && boss() ? st.members.filter(p => !guests.some(g => g.id === p.id)).sort(byName) : [];
  return `<section class="card mb-16">
    <div class="spread"><h3>${st.past ? t('who.whoWasThere') : t('who.guestsAndAnswers')}</h3><span class="small">✅ ${count('oui')} · 🤔 ${count('peut-etre')} · ❌ ${count('non')} · ${t('presence.noAnswer', { n: none })}</span></div>
    <div class="scroll-x mt-8"><table class="t guests">
      <tr><th>${t('who.guest')}</th><th class="tc">${t('who.attendance')}</th>${cols
        .map(c => {
          const n = total(c.id);
          return `<th class="dslot${n ? '' : ' none'}" title="${h(t('common.labeled', { label: c.name, value: n ? t('common.dishes', { n }) : t('who.noDishYet') }))}"><span class="ic">${h(c.emoji || '🍽️')}<small class="n">×${n}</small></span></th>`;
        })
        .join('')}</tr>
      ${rows
        .map(
          p => `<tr${st.attendance[p.id] === 'non' ? ' class="absent"' : ''}><td>${av(p)}${h(p.name)}${p.active || p.memory ? '' : ` <span class="pill">${t('who.formerMember')}</span>`}</td>
        <td class="pres">${answer(p)}</td>${dishes(p)}</tr>`,
        )
        .join('')}
    </table></div>
    ${others.length ? `<div class="row gap-6 mt-12"><select id="pastAdd"><option value="">${t('who.addPresent')}</option>${others.map(p => `<option value="${h(p.id)}">${h(p.name)}</option>`).join('')}</select></div>` : ''}
    </section>`;
}
// A small answer menu under the clicked icon.
document.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-presmenu]');
  $$('.presMenu').forEach(m => m.remove());
  if (!b) return;
  const id = b.dataset.presmenu as string,
    now = cur().attendance[id];
  const m = document.createElement('div');
  m.className = 'presMenu';
  m.innerHTML =
    Object.entries(STATUS)
      .map(
        ([k, [ic, l]]) => `<button type="button" data-pres="${h(id)}" data-st="${k}"${now === k ? ' class="on"' : ''}>${ic} ${l}</button>`,
      )
      .join('') +
    (now && !(cur().implied || []).includes(id)
      ? `<button type="button" data-pres="${h(id)}" data-st="">${t('who.clearAnswer')}</button>`
      : '');
  // Fixed (outside the scrolling table): placed under the icon.
  const r = b.getBoundingClientRect();
  m.style.left = `${r.left + r.width / 2}px`;
  m.style.top = `${r.bottom + 2}px`;
  document.body.append(m);
  if (r.bottom + m.offsetHeight + 8 > innerHeight) m.style.top = `${r.top - m.offsetHeight - 2}px`; // no room below: above
});
addEventListener('scroll', () => $$('.presMenu').forEach(m => m.remove()), true);
document.addEventListener('change', async e => {
  const sel = e.target as HTMLSelectElement;
  if (sel.id !== 'pastAdd' || !sel.value) return;
  try {
    await api<Ok, AttendanceBody>(`groups/${S.gid}/events/${cur().event.id}/presence`, {
      method: 'PUT',
      body: { member_id: sel.value, status: 'oui' },
    });
    await load(cur().event.id);
    render();
  } catch (err) {
    fail(err);
  }
});
export function viewWho(): void {
  const st = cur(),
    by = new Map<string, Dish[]>();
  for (const d of st.dishes) {
    if (!by.has(d.member_id)) by.set(d.member_id, []);
    by.get(d.member_id)!.push(d);
  }
  const cards = [...by.entries()]
    .map(([k, list]) => ({ id: k, name: cookName(list[0]), list, me: k === st.me.id }))
    .sort((a, b) => Number(b.me) - Number(a.me) || byName(a, b));
  // The guests of this meal, without those who answered "absent".
  const guests = st.guests.map(id => M(id)).filter((p): p is Member => !!p);
  const absent = guests.filter(p => st.attendance[p.id] === 'non');
  const expected = guests.filter(p => st.attendance[p.id] !== 'non');
  const waiting = expected.filter(p => !by.has(p.id));
  $('#main').innerHTML = `
    <div class="spread mb-14"><h1>${t('who.title')}</h1><span class="pill sec">${st.past ? t('who.present', { n: expected.length }) : t('who.haveDish', { n: expected.length - waiting.length, total: expected.length })}</span></div>
    ${st.event.forWho ? `<p class="muted m-0 mt-n6 mb-14">${h(t('who.forWho', { who: st.event.forWho }))}</p>` : ''}
    ${guestTable(guests, by)}
    ${
      cards.length
        ? `<div class="people">${cards
            .map(
              c => `<section class="card person">
      <h3>${M(c.id) ? av(M(c.id), 34) : `<span class="avatar" style="background:${colorOf(c.name)}">${h(initial(c.name))}</span>`}${h(c.name)}${c.me ? ` <span class="pill gold">${t('common.me')}</span>` : ''}</h3>
      <ul>${c.list.map(d => `<li>${h(catOf(d.category_id)?.emoji || '•')} ${h(d.real_name || dishTitle(d))}</li>`).join('')}</ul>
    </section>`,
            )
            .join('')}</div>`
        : `<div class="empty">${t('who.nobodyYet')} ${locked() ? '' : `<a href="${go('bring')}">${t('who.beFirst')}</a>`}</div>`
    }`;
}
