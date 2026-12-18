// Navigation: start, routes, header, rendering and polling.
import { $, h, store, toast } from './dom.ts';
import type { LinkLoginResponse, MeResponse } from '../../shared/api.ts';
import { api, fail, post, type ApiError } from './api.ts';
import { applyTheme, SKIN } from './themes.ts';
import { cur, go, load, M, S, T, type View } from './state.ts';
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
export const VIEWS: View[] = ['menu', 'apporter', 'qui', 'passes', 'organiser'];
/** Starts (or restarts after login): signs in a device link, then loads my groups and routes. */
export async function start(fresh: boolean): Promise<void> {
  const [, kind, token] = location.hash.split('/');
  if ((kind === 'lien' || kind === 'appareil') && token) {
    try {
      const r = await post<LinkLoginResponse>(kind === 'lien' ? 'auth/link' : 'auth/device', { token });
      history.replaceState(null, '', location.pathname + location.search + (r.group ? `#/${r.group}` : '#/'));
      toast(kind === 'lien' ? 'Bienvenue ! Cet appareil est maintenant connecté 🎉' : 'Cet appareil est maintenant connecté 🎉');
    } catch (e) {
      history.replaceState(null, '', location.pathname + location.search + '#/');
      showLogin(); loginError((e as Error).message); return;
    }
    return start(false);
  }
  if (location.hash.startsWith('#/nouveau')) {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    S.me = r.ok ? await r.json() : null;
    $('#loginView').hidden = true; $('#appView').hidden = false;
    return viewCreate();
  }
  let me: MeResponse;
  try { S.me = me = await api<MeResponse>('me'); } catch (e) { const x = e as ApiError; if (x.status !== 401) toast(x.message, true); return; }
  $('#loginView').hidden = true; $('#appView').hidden = false;
  const [, g] = location.hash.split('/');
  if (fresh && !g && me.groups.length === 1 && (me.meals || []).length <= 1) { location.hash = `#/${me.groups[0].id}`; return; }
  route();
}
window.addEventListener('hashchange', route);
// Each navigation gets a number; when an older one's network answer arrives late, it is ignored
// (otherwise going quickly from home to a meal could show home again, or the wrong meal).
let routeSeq = 0;
export async function route(): Promise<void> {
  const seq = ++routeSeq, stale = (): boolean => seq !== routeSeq;
  if (/^#\/(lien|appareil)\//.test(location.hash)) return start(false);
  if (location.hash.startsWith('#/nouveau')) { $('#loginView').hidden = true; $('#appView').hidden = false; return viewCreate(); }
  if (!S.me) return showLogin();
  const [, g, v, evId] = (location.hash || '#/').split('/');
  if (g && evId) { store.set('ev:' + g, decodeURIComponent(evId)); if (S.gid === g) S.st = null; history.replaceState(null, '', `#/${g}/${v || 'menu'}`); }
  stopPoll();
  if (!g) { const me = await api<MeResponse>('me').catch(() => S.me); if (stale()) return; S.me = me; return viewHome(); }
  if (g === 'nouveau') return viewCreate();
  S.view = VIEWS.includes(v as View) ? v as View : 'menu';
  try {
    if (S.gid !== g) { S.gid = g; S.st = null; S.hist = null; S.edit = null; S.prefill = S.view === 'apporter' ? S.prefill : null; await load(store.get('ev:' + g, null), stale); }
    else if (!S.st) await load(store.get('ev:' + g, null), stale);
  } catch (err) {
    if (stale()) return;
    const e = err as ApiError;
    S.gid = null; S.st = null;
    if (e.status === 401) return;
    applyTheme('neutre'); chromeHome();
    // Un groupe sans repas (créé ailleurs, ex. dans Pigeon) : on crée le premier repas ici.
    if (e.status === 409) return firstMeal(g, e.message);
    $('#main').innerHTML = `<div class="narrow" style="margin:0 auto"><p class="banner err">${h(e.message)}</p><p><a href="#/">← Mes groupes</a></p></div>`;
    return;
  }
  if (stale() || !S.st) return;
  if (S.view === 'organiser' && !cur().me.manage) S.view = 'menu';
  render(true);
  startPoll();
}
function firstMeal(g: string, msg: string): void {
  $('#main').innerHTML = `<div class="narrow" style="margin:0 auto"><h1>${h(msg)}</h1>
    <p class="muted">Ce groupe a été créé ailleurs (par exemple dans Pigeon). Crée son premier repas : tu pourras ensuite y inviter qui tu veux.</p>
    <form class="card" id="firstMeal" style="margin-top:16px">
      <label class="f" for="fmTitle" style="margin-top:0">Titre du premier repas</label>
      <input type="text" id="fmTitle" required maxlength="80" placeholder="Ex. : Réveillon ${new Date().getFullYear()}">
      <label class="f" for="fmDate">Date</label><input type="date" id="fmDate">
      <p class="banner err" id="fmErr" hidden></p>
      <button class="btn" style="margin-top:14px">Créer le repas</button></form>
    <p><a href="#/">← Mes groupes</a></p></div>`;
  $('#firstMeal').onsubmit = async ev => {
    ev.preventDefault();
    try { await api(`groups/${g}/events`, { method: 'POST', body: { title: $<HTMLInputElement>('#fmTitle').value, date: $<HTMLInputElement>('#fmDate').value || null } }); S.gid = null; route(); }
    catch (x) { const el = $('#fmErr'); el.textContent = (x as Error).message; el.hidden = false; }
  };
}
export function chromeHome(): void {
  $('#brand').innerHTML = `<span class="logo">${SKIN.logo}</span><span><b>${SKIN.name}</b><small>${h(S.me?.email || '')}</small></span>`;
  $<HTMLAnchorElement>('#brand').href = '#/';
  $('#eventSel').hidden = true; $('#groupsBtn').hidden = true;
  $('#meBtn').textContent = '👤 Moi'; $('#meBtn').hidden = !S.me;
  $('#tabs').className = 'tabs home'; $('#tabs').innerHTML = '';
  document.title = SKIN.name;
}
export function chrome(): void {
  const st = cur();
  applyTheme(st.event.theme);
  $('#brand').innerHTML = `<span class="logo">${T().icon}</span><span><b>${h(st.group.name)}</b><small>${SKIN.name}</small></span>`;
  $<HTMLAnchorElement>('#brand').href = go('menu');
  const sel = $<HTMLSelectElement>('#eventSel'); sel.hidden = false;
  sel.innerHTML = st.events.map(e => `<option value="${h(e.id)}"${e.id === st.event.id ? ' selected' : ''}>${h(e.title)}${e.locked ? ' 🔒' : ''}${!e.invited ? ' (non invité)' : ''}</option>`).join('')
    + (st.me.canCreate ? '<option value="__new">＋ Nouveau repas…</option>' : '');
  $('#groupsBtn').hidden = false;
  $('#meBtn').innerHTML = (M(st.me.id) ? av(M(st.me.id), 24) : '👤 ') + h(M(st.me.id)?.name || st.me.name); $('#meBtn').hidden = false;
  $('#tabs').className = 'tabs';
  $('#tabs').innerHTML = ([['menu', '🍽️ Le menu'], ['apporter', '🎁 J\'apporte'], ['qui', '👪 Qui apporte quoi'], ['passes', '📜 Repas passés'], ...(st.me.admin ? [['organiser', '⚙️ Organiser']] : st.me.manage ? [['organiser', '⚙️ Ce repas']] : [])] as [View, string][])
    .map(([v, l]) => `<a href="${go(v)}" class="${v === S.view ? 'on' : ''}">${l}</a>`).join('');
  document.title = `${st.event.title} · ${st.group.name}`;
}
// Barre compacte : copie du sélecteur de repas et des onglets, visible une fois le bandeau défilé.
(() => {
  const sel = $<HTMLSelectElement>('#eventSel'), mSel = $<HTMLSelectElement>('#miniSel'), tabs = $('#tabs'), mTabs = $('#miniTabs');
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
  const sel = e.target as HTMLSelectElement;
  if (sel.value === '__new') { sel.value = cur().event.id; return openNewEvent(); }
  try { await load(sel.value); store.set('ev:' + S.gid, cur().event.id); S.edit = null; render(); } catch (err) { fail(err); }
};
/** Draws the current view of the group; `full` also scrolls back to the top. */
export function render(full = false): void {
  if (S.view === 'organiser' && !cur().me.manage) S.view = 'menu';
  chrome();
  ({ menu: viewMenu, apporter: viewBring, qui: viewWho, passes: viewPast, organiser: viewAdmin })[S.view]();
  if (full) window.scrollTo(0, 0);
}

// Rafraîchit ce que les autres ont ajouté, sans déranger quelqu'un qui écrit.
export let pollT: ReturnType<typeof setInterval> | undefined;
export function startPoll(): void { stopPoll(); pollT = setInterval(poll, 20000); }
export function stopPoll(): void { clearInterval(pollT); }
export async function poll(): Promise<void> {
  if (!S.st || document.hidden || $('dialog[open]') || S.view === 'organiser') return;
  try {
    const before = JSON.stringify([cur().dishes, cur().event, cur().events]);
    await load(cur().event.id);
    if (JSON.stringify([cur().dishes, cur().event, cur().events]) === before) return;
    if (S.view === 'apporter') { chrome(); renderBringSide(); renderCatPick(); checkDupes(); }
    else if (!document.activeElement?.matches('input,textarea')) render();
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
