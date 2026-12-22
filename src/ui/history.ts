// View: past meals.
import { $, $$, h, store } from './dom.ts';
import { fail } from './api.ts';
import { catLabel, cookName, fancyLine, groupByCat, isMine, plainTitle, recipeLink, words } from './dishes.ts';
import { cur, go, load, loadHistory, locked, myIds, S } from './state.ts';
import { redo } from './bring.ts';
import { t } from './i18n.ts';

// ---------- view: past meals ----------
export let histQuery = '',
  histEvent = 'all';
export async function viewPast(): Promise<void> {
  $('#main').innerHTML = `<h1>${t('past.title')}</h1><p class="muted">${t('common.loading')}</p>`;
  if (S.hist === null) await loadHistory();
  else void loadHistory();
  if (S.view !== 'past') return;
  const st = cur();
  const events = st.events.filter(e => e.id !== st.event.id);
  const past = S.hist!.filter(d => d.event_id !== st.event.id);
  if (!events.length || (histEvent !== 'all' && !events.some(e => e.id === histEvent))) histEvent = 'all';
  $('#main').innerHTML = `
    <h1>${t('past.title')}</h1>
    ${
      events.length
        ? `
    <input type="search" id="hq" placeholder="${h(t('past.search'))}" value="${h(histQuery)}" class="m-0 mt-14 mb-8">
    <div class="catPick mb-10" id="hy">
      ${[['all', t('past.all')], ...events.map(e => [e.id, e.title])].map(([id, l]) => `<label><input type="radio" name="hy" value="${h(id)}"${histEvent === id ? ' checked' : ''}><span>${h(l)}</span></label>`).join('')}
    </div>
    <div class="card hist" id="hres"></div>`
        : `<div class="empty mt-14">${t('past.firstMeal')}</div>`
    }`;
  if (!events.length) return;
  const draw = () => {
    const q = words(histQuery);
    const list = past.filter(
      d =>
        (histEvent === 'all' || d.event_id === histEvent) &&
        (!q.length ||
          (() => {
            const w = words(`${d.real_name || ''} ${d.fancy || ''} ${cookName(d)}`);
            return q.every(x => w.some(y => y.startsWith(x)));
          })()),
    );
    const evs = events.filter(e => list.some(d => d.event_id === e.id));
    $('#hres').innerHTML = !list.length
      ? `<p class="muted m-0">${t('past.nothingFound')}</p>`
      : evs
          .map(ev => {
            const ofEv = list.filter(d => d.event_id === ev.id);
            return (
              `<h3>${h(ev.title)}</h3>` +
              groupByCat(ofEv)
                .filter(g => g.list.length)
                .map(
                  g => `<div class="cat">${h(catLabel(g.c))}</div>
        <ul class="list">${g.list
          .map(
            d => `<li><div class="grow"><div class="t fs-16">${h(plainTitle(d))}</div>${fancyLine(d)}
        <div class="small muted">${h(cookName(d))}${recipeLink(d)}</div></div>
        ${myIds().has(d.member_id) || st.me.admin ? `<button class="btn ghost sm" data-pedit="${h(d.id)}" title="${h(t('past.editDish'))}">✏️</button>` : ''}
        ${!locked() ? `<button class="btn ghost sm" data-redo="${h(d.id)}" title="${h(t('past.offerFor', { meal: st.event.title }))}">${isMine(d) ? t('past.redo') : t('past.inspireMe')}</button>` : ''}</li>`,
          )
          .join('')}</ul>`,
                )
                .join('')
            );
          })
          .join('');
    $$('[data-redo]').forEach(
      b =>
        (b.onclick = () => {
          const d = S.hist!.find(x => x.id === b.dataset.redo)!;
          redo(d, isMine(d));
        }),
    );
    // Editing a dish of a past meal: open that meal, with the form already filled in.
    $$('[data-pedit]').forEach(
      b =>
        (b.onclick = async () => {
          const d = S.hist!.find(x => x.id === b.dataset.pedit)!;
          try {
            await load(d.event_id);
            store.set('ev:' + S.gid, d.event_id);
            S.prefill = null;
            S.edit = d.id;
            S.hist = null;
            location.hash = go('bring');
          } catch (e) {
            fail(e);
          }
        }),
    );
  };
  $('#hq').oninput = e => {
    histQuery = (e.target as HTMLInputElement).value;
    draw();
  };
  $$<HTMLInputElement>('#hy input').forEach(
    i =>
      (i.onchange = () => {
        histEvent = i.value;
        draw();
      }),
  );
  draw();
}
