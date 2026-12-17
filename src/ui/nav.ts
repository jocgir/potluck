// @ts-nocheck -- typed module by module in #4, step 5.
// Navigation: start, routes, header, rendering and polling.
import { $, h, store, toast } from './dom.ts';
import { api, fail, post } from './api.ts';
import { applyTheme, SKIN } from './themes.ts';
import { go, load, M, S, T } from './state.ts';
import { av } from './avatar.ts';
import { loginError, showLogin } from './login.ts';
import { viewHome } from './home.ts';
import { viewCreate } from './create.ts';
import { viewMenu } from './menu.ts';
import { checkDupes, renderBringSide, renderCatPick, viewBring } from './bring.ts';
import { viewWho } from './who.ts';
import { viewPast } from './history.ts';
import { openNewEvent, viewAdmin } from './organize.ts';

// ---------- navigation ----------
// #/                    mes groupes
// #/nouveau             créer un groupe
// #/<groupe>/<vue>      vues d'un groupe : menu, apporter, qui, passes, organiser
if (SKIN.theme) {
  document.title = SKIN.name;
  $('#loginView h1').textContent = SKIN.name;
  $('#loginView p.muted').textContent = SKIN.tagline;
  $('#loginView svg').outerHTML = `<div style="font-size:64px;line-height:1">${SKIN.logo}</div>`;
}
export const VIEWS = ['menu', 'apporter', 'qui', 'passes', 'organiser'];
export async function start(fresh) {
  const [, kind, token] = location.hash.split('/');
  if ((kind === 'lien' || kind === 'appareil') && token) {
    try {
      const r = await post(kind === 'lien' ? 'auth/link' : 'auth/device', { token });
      history.replaceState(null, '', location.pathname + location.search + (r.group ? `#/${r.group}` : '#/'));
      toast(kind === 'lien' ? 'Bienvenue ! Cet appareil est maintenant connecté 🎉' : 'Cet appareil est maintenant connecté 🎉');
    } catch (e) {
      history.replaceState(null, '', location.pathname + location.search + '#/');
      showLogin(); loginError(e.message); return;
    }
    return start(false);
  }
  if (location.hash.startsWith('#/nouveau')) {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    S.me = r.ok ? await r.json() : null;
    $('#loginView').hidden = true; $('#appView').hidden = false;
    return viewCreate();
  }
  try { S.me = await api('me'); } catch (e) { if (e.status !== 401) toast(e.message, true); return; }
  $('#loginView').hidden = true; $('#appView').hidden = false;
  const [, g] = location.hash.split('/');
  if (fresh && !g && S.me.groups.length === 1 && (S.me.meals || []).length <= 1) { location.hash = `#/${S.me.groups[0].id}`; return; }
  route();
}
window.addEventListener('hashchange', route);
export async function route() {
  if (/^#\/(lien|appareil)\//.test(location.hash)) return start(false);
  if (location.hash.startsWith('#/nouveau')) { $('#loginView').hidden = true; $('#appView').hidden = false; return viewCreate(); }
  if (!S.me) return showLogin();
  const [, g, v, evId] = (location.hash || '#/').split('/');
  if (g && evId) { store.set('ev:' + g, decodeURIComponent(evId)); if (S.gid === g) S.st = null; history.replaceState(null, '', `#/${g}/${v || 'menu'}`); }
  stopPoll();
  if (!g) { S.me = await api('me').catch(() => S.me); return viewHome(); }
  if (g === 'nouveau') return viewCreate();
  S.view = VIEWS.includes(v) ? v : 'menu';
  try {
    if (S.gid !== g) { S.gid = g; S.hist = null; S.edit = null; S.prefill = S.view === 'apporter' ? S.prefill : null; await load(store.get('ev:' + g, null)); }
    else if (!S.st) await load(store.get('ev:' + g, null));
  } catch (e) {
    S.gid = null; S.st = null;
    if (e.status === 401) return;
    applyTheme('neutre'); chromeHome();
    $('#main').innerHTML = `<div class="narrow" style="margin:0 auto"><p class="banner err">${h(e.message)}</p><p><a href="#/">← Mes groupes</a></p></div>`;
    return;
  }
  if (S.view === 'organiser' && !S.st.me.manage) S.view = 'menu';
  render(true);
  startPoll();
}
export function chromeHome() {
  $('#brand').innerHTML = `<span class="logo">${SKIN.logo}</span><span><b>${SKIN.name}</b><small>${h(S.me?.email || '')}</small></span>`;
  $('#brand').href = '#/';
  $('#eventSel').hidden = true; $('#groupsBtn').hidden = true;
  $('#meBtn').textContent = '👤 Moi'; $('#meBtn').hidden = !S.me;
  $('#tabs').className = 'tabs home'; $('#tabs').innerHTML = '';
  document.title = SKIN.name;
}
export function chrome() {
  const st = S.st;
  applyTheme(st.event.theme);
  $('#brand').innerHTML = `<span class="logo">${T().icon}</span><span><b>${h(st.group.name)}</b><small>${SKIN.name}</small></span>`;
  $('#brand').href = go('menu');
  const sel = $('#eventSel'); sel.hidden = false;
  sel.innerHTML = st.events.map(e => `<option value="${h(e.id)}"${e.id === st.event.id ? ' selected' : ''}>${h(e.title)}${e.locked ? ' 🔒' : ''}${!e.invited ? ' (non invité)' : ''}</option>`).join('')
    + (st.me.canCreate ? '<option value="__new">＋ Nouveau repas…</option>' : '');
  $('#groupsBtn').hidden = false;
  $('#meBtn').innerHTML = (M(st.me.id) ? av(M(st.me.id), 24) : '👤 ') + h(M(st.me.id)?.name || st.me.name); $('#meBtn').hidden = false;
  $('#tabs').className = 'tabs';
  $('#tabs').innerHTML = [['menu', '🍽️ Le menu'], ['apporter', '🎁 J\'apporte'], ['qui', '👪 Qui apporte quoi'], ['passes', '📜 Repas passés'], ...(st.me.admin ? [['organiser', '⚙️ Organiser']] : st.me.manage ? [['organiser', '⚙️ Ce repas']] : [])]
    .map(([v, l]) => `<a href="${go(v)}" class="${v === S.view ? 'on' : ''}">${l}</a>`).join('');
  document.title = `${st.event.title} · ${st.group.name}`;
}
// Barre compacte : copie du sélecteur de repas et des onglets, visible une fois le bandeau défilé.
(() => {
  const sel = $('#eventSel'), mSel = $('#miniSel'), tabs = $('#tabs'), mTabs = $('#miniTabs');
  const sync = () => {
    mSel.innerHTML = sel.innerHTML; mSel.value = sel.value; mSel.hidden = sel.hidden;
    mTabs.innerHTML = tabs.innerHTML;
  };
  new MutationObserver(sync).observe(sel, { childList: true, attributes: true, subtree: true });
  new MutationObserver(sync).observe(tabs, { childList: true, attributes: true, subtree: true });
  sel.addEventListener('change', sync);
  mSel.onchange = () => { sel.value = mSel.value; sel.dispatchEvent(new Event('change')); };
  new IntersectionObserver(([e]) => {
    const on = !e.isIntersecting;
    document.body.classList.toggle('stuck', on);
    $('#mini').setAttribute('aria-hidden', String(!on));
    mSel.tabIndex = on ? 0 : -1;
  }, { rootMargin: '-40px 0px 0px 0px' }).observe($('#tabs'));
  sync();
})();
$('#eventSel').onchange = async e => {
  if (e.target.value === '__new') { e.target.value = S.st.event.id; return openNewEvent(); }
  try { await load(e.target.value); store.set('ev:' + S.gid, S.st.event.id); S.edit = null; render(); } catch (err) { fail(err); }
};
export function render(full) {
  if (S.view === 'organiser' && !S.st.me.manage) S.view = 'menu';
  chrome();
  ({ menu: viewMenu, apporter: viewBring, qui: viewWho, passes: viewPast, organiser: viewAdmin })[S.view]();
  if (full) window.scrollTo(0, 0);
}

// Rafraîchit ce que les autres ont ajouté, sans déranger quelqu'un qui écrit.
export let pollT;
export function startPoll() { stopPoll(); pollT = setInterval(poll, 20000); }
export function stopPoll() { clearInterval(pollT); }
export async function poll() {
  if (!S.st || document.hidden || $('dialog[open]') || S.view === 'organiser') return;
  try {
    const before = JSON.stringify([S.st.dishes, S.st.event, S.st.events]);
    await load(S.st.event.id);
    if (JSON.stringify([S.st.dishes, S.st.event, S.st.events]) === before) return;
    if (S.view === 'apporter') { chrome(); renderBringSide(); renderCatPick(); checkDupes(); }
    else if (!document.activeElement?.matches('input,textarea')) render();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
