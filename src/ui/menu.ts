// View: the menu.
import type { Category, Dish, Ok, ReactBody } from '../../shared/api.ts';
import { $, $$, fmtDate, h, store } from './dom.ts';
import { api, fail } from './api.ts';
import { presenceCard } from './presence.ts';
import { needsCard } from './diet.ts';
import { cookName, dishTitle, groupByCat, isMine, REACTS, recipeLink, tagIcons } from './dishes.ts';
import { boss, cur, go, invitedHere, load, locked, M, S, T } from './state.ts';
import { av } from './avatar.ts';
import { render } from './nav.ts';
import { sheetsDialog } from './print.ts';
import { t } from './i18n.ts';

// ---------- view: the menu ----------
export function dishHTML(d: Dish, reveal: boolean): string {
  const r = d.reactions || {};
  const reacts = REACTS.map(([e, label]) => {
    const x = r[e] || { n: 0, mine: false };
    return `<button class="react${x.mine ? ' on' : ''}" data-react="${h(d.id)}" data-e="${e}" title="${h(label)}" aria-pressed="${x.mine}">${e}${x.n ? `<b>${x.n}</b>` : ''}</button>`;
  }).join('');
  return `<div class="dish${isMine(d) ? ' mine' : ''}">
    <div class="fn">${h(dishTitle(d))}</div>
    ${reveal && d.real_name && d.fancy ? `<div class="rn">↳ ${h(d.real_name)}</div>` : ''}
    <div class="byrow"><div class="by">${t('dish.by')} ${av(M(d.member_id), 20)}<b>${h(cookName(d))}</b>${d.tags ? `<span class="tags">${tagIcons(d)}</span>` : ''}${recipeLink(d)}</div>
    <div class="reacts">${reacts}</div></div>
    ${d.note ? `<div class="note">${h(d.note)}</div>` : ''}
  </div>`;
}
export function viewMenu(): void {
  const st = cur(),
    ev = st.event,
    reveal = store.get('reveal', false);
  const groups = groupByCat(st.dishes);
  const cooks = new Set(st.dishes.map(d => d.member_id)).size;
  $('#main').innerHTML = `
    ${ev.locked ? `<p class="banner tc">${t(boss() ? 'menu.lockedOrganizer' : 'menu.locked')}</p>` : ''}
    <div class="menuHead">
      <div class="kicker">${t('menu.kicker', { dishes: st.dishes.length, cooks })}</div>
      <h1>${h(ev.title)}</h1>
      ${ev.date || ev.place ? `<div class="when">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}
      ${ev.forWho ? `<div class="mt-8"><span class="pill sec">👪 ${h(ev.forWho)} · ${t('common.guestsN', { n: st.guests.length })}</span></div>` : ''}
      ${ev.note ? `<p class="muted maxw-600 pre-line m-auto mt-10 mb-0">${h(ev.note)}</p>` : ''}
    </div>
    <div class="counts">${groups
      .filter((g): g is { c: Category; list: Dish[] } => !!g.c)
      .map(
        g =>
          `<a href="#" data-jump="${h(g.c.id)}" class="pill ${g.list.length ? 'sec' : 'acc'}">${h(g.c.emoji || '')} ${h(g.c.name)} · ${g.list.length}</a>`,
      )
      .join('')}</div>
    <div class="noprint stack maxw-760 m-auto mt-14 mb-0">${presenceCard()}${needsCard('menu')}</div>
    <div class="tools">
      ${!locked() && invitedHere() ? `<a class="btn sm" href="${go('bring')}">${t('menu.bring')}</a>` : ''}
      <button class="btn ghost sm" id="revealBtn" aria-pressed="${reveal}">${reveal ? t('menu.hideNames') : t('menu.showNames')}</button>
      <button class="btn ghost sm" id="printBtn">${t('menu.print')}</button>
      <button class="btn ghost sm" id="tvBtn">${t('menu.tv')}</button>
    </div>
    ${st.dishes.length ? `<p class="small muted noprint legend tc maxw-680 m-auto mt-10 mb-0">${t('menu.legend', { list: REACTS.map(([e, l]) => `${e} ${l}`).join(' · ') })}</p>` : ''}
    <article class="menu">
      <div class="menuHead pt-0"><h1 class="mOnly">${h(ev.title)}</h1>${ev.date || ev.place ? `<div class="when mOnly">${h(fmtDate(ev.date))}${ev.date && ev.place ? ' · ' : ''}${h(ev.place || '')}</div>` : ''}${
        T().parade
          ? `<div class="parade" aria-hidden="true">${T()
              .parade!.map(e => `<span>${e}</span>`)
              .join('')}</div>`
          : ''
      }<div class="orn">${T().icon} ${h(T().orn)} ${T().icon}</div></div>
      ${groups
        .map(
          g => `<section class="sect" id="cat-${h(g.c ? g.c.id : 'x')}">
        <h2>${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}${h(g.c ? g.c.name : t('dish.noCategory'))}${g.c?.emoji ? `<span class="e">${h(g.c.emoji)}</span>` : ''}</h2>
        ${
          g.list.length
            ? g.list.map(d => dishHTML(d, reveal)).join('')
            : `<div class="empty">${h(t('menu.nothingYet', { category: g.c!.name.toLowerCase() }))}${!locked() ? ` <a class="btn sm ghost ml-6" href="${go('bring')}" data-cat="${h(g.c!.id)}">${t('menu.takeIt')}</a>` : ''}</div>`
        }
      </section>`,
        )
        .join('')}
    </article>`;
  $('#revealBtn').onclick = () => {
    store.set('reveal', !reveal);
    viewMenu();
  };
  $('#tvBtn').onclick = () => sheetsDialog('tv');
  $('#printBtn').onclick = () => sheetsDialog('print');
  $$('[data-react]').forEach(
    b =>
      (b.onclick = async () => {
        try {
          await api<Ok, ReactBody>(`groups/${S.gid}/dishes/${b.dataset.react}/react`, { method: 'POST', body: { emoji: b.dataset.e } });
          await load(st.event.id);
          render();
        } catch (e) {
          fail(e);
        }
      }),
  );
  $$('[data-jump]').forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        document.getElementById('cat-' + a.dataset.jump)?.scrollIntoView({ behavior: 'smooth' });
      }),
  );
  $$('[data-cat]').forEach(
    a =>
      (a.onclick = () => {
        S.edit = null;
        S.prefill = { category_id: a.dataset.cat };
      }),
  );
}
