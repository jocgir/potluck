// Navigation: start, routes, header, rendering and polling.
import { $, h, store, toast } from './dom.ts';
import type { EventBody, IdResponse, InviteBody, LinkLoginResponse, MeResponse, TokenBody } from '../../shared/api.ts';
import { api, fail, post, type ApiError } from './api.ts';
import { applyTheme, SKIN } from './themes.ts';
import { adoptAccountLang, choice, t } from './i18n.ts';
import { appSwitcher } from 'descaps-common/ui/apps';
import { headerEnd } from 'descaps-common/ui/header-end';
import { cur, go, load, M, S, T, type View } from './state.ts';
import { loginError, showLogin, pendingInvite, setPendingInvite, afterLogin, takeAfterLogin } from './login.ts';
import { viewHome } from './home.ts';
import { viewCreate } from './create.ts';
import { viewMenu } from './menu.ts';
import { checkDupes, renderBringSide, renderCatPick, viewBring } from './bring.ts';
import { viewWho } from './who.ts';
import { viewPast } from './history.ts';
import { openNewEvent, viewAdmin } from './organize.ts';

// ---------- navigation ----------
// #/                      my groups
// #/new                   create a group
// #/link/<token>          a member's personal link (an invitation: sign in or up, then join); #/device/<token>: a link
//                         that signs another device in
// #/<group>/<view>        a group's views: menu, bring, who, past, organize
// The French routes of earlier versions (#/nouveau, #/lien/…, #/appareil/…, apporter, qui, passes, organiser)
// still work: links already sent use them.
if (SKIN.theme) {
  document.title = SKIN.name;
  $('#loginView h1').textContent = SKIN.name;
  $('#loginView p.muted').textContent = SKIN.tagline;
}
// The logo opens the other apps of descaps.ca (descaps-common/ui/apps; Potluck's home first), for everyone: on the
// sign-in page (the pot drawn in index.html, or the season's emoji) and in the header (switcher(), below).
// bindAppSwitchers() (main.ts) makes them work.
const switcherOf = (logo: string, className: string): string => appSwitcher('potluck', { lang: choice, logo, home: '#/', className });
$('#loginLogo').innerHTML = switcherOf(SKIN.theme ? `<span class="fs-64 lh1">${SKIN.logo}</span>` : $('#loginLogo').innerHTML, 'loginLogo');
/** The header's logo and title (the app's, or the group's): drawn again only when they change, so that polling does
 *  not close an open menu. */
function brand(icon: string, name: string, sub: string): void {
  const box = $('#brand'),
    logo = `<span class="logo">${icon}</span><span><b>${h(name)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</span>`;
  if (box.dataset.logo === logo) return;
  box.dataset.logo = logo;
  box.innerHTML = switcherOf(logo, 'brand');
}
/** The header's end (descaps-common/ui/header-end, the same in every app): signed out, the language menu; signed in, the
 *  account's button, « My account » holding the language: the account's
 *  image, else the photo of the member in this group; My account, My profile, Sign out (profile.ts handles them).
 *  Drawn again only when it changes, so that polling does not close an open menu. */
export function drawAccount(): void {
  const box = $('#acct'),
    me = S.st ? M(S.st.me.id) : null;
  const image =
    S.me?.image ||
    me?.image ||
    (me?.photo ? `/api/groups/${S.gid}/avatars/${encodeURIComponent(me.id)}?v=${encodeURIComponent(me.photo)}` : null);
  const key = S.me ? JSON.stringify([image, S.me.email, choice]) : '';
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = headerEnd({
    lang: choice,
    account: S.me && {
      image,
      email: S.me.email,
      account: { action: 'account' },
      items: [{ label: t('profile.title'), action: 'profile' }],
    },
    picker: { label: t('lang.label'), name: 'header', className: 'hsel langSel' },
  });
}
export const VIEWS: View[] = ['menu', 'bring', 'who', 'past', 'organize'];
const OLD: Record<string, string> = {
  nouveau: 'new',
  lien: 'link',
  appareil: 'device',
  apporter: 'bring',
  qui: 'who',
  passes: 'past',
  organiser: 'organize',
};
/** The parts of the address after #/, with the French names of earlier versions made English. */
const hashParts = (): string[] => (location.hash || '#/').split('/').map((p, i) => (i ? OLD[p] || p : p));
/** Starts (or restarts after signing in): a device link signs this device in; a personal link waits until the person
 *  is signed in, then joins them to the member it was made for. Then loads my groups and routes. */
export async function start(fresh: boolean): Promise<void> {
  const [, kind, token] = hashParts();
  if (kind === 'link' && token) {
    setPendingInvite(decodeURIComponent(token));
    history.replaceState(null, '', location.pathname + location.search + '#/');
  } else if (kind === 'device' && token) {
    try {
      await post<LinkLoginResponse, TokenBody>('auth/device', { token });
      history.replaceState(null, '', location.pathname + location.search + '#/');
      toast(t('login.deviceLinked'));
    } catch (e) {
      history.replaceState(null, '', location.pathname + location.search + '#/');
      await showLogin();
      loginError((e as Error).message);
      return;
    }
    return start(false);
  }
  let me: MeResponse;
  const r = await fetch('/api/me', { credentials: 'same-origin' }).catch(() => null);
  if (!r?.ok) {
    S.me = null;
    if (r && r.status !== 401) toast(t('common.error'), true);
    if (hashParts()[1] === 'new') afterLogin('#/new');
    return showLogin();
  }
  S.me = me = await r.json();
  adoptAccountLang(me.lang);
  const invite = pendingInvite();
  if (invite) {
    setPendingInvite(null);
    try {
      const j = await post<LinkLoginResponse, InviteBody>('auth/link', { token: invite });
      S.me = me = await api<MeResponse>('me');
      toast(t('login.welcomeLink'));
      if (j.group) {
        location.hash = `#/${j.group}`;
        return;
      }
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  const after = takeAfterLogin();
  if (after && after !== location.hash) {
    location.hash = after;
    return;
  }
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
  const [, g] = hashParts();
  if (fresh && !g && me.groups.length === 1 && (me.meals || []).length <= 1) {
    location.hash = `#/${me.groups[0].id}`;
    return;
  }
  void route();
}
window.addEventListener('hashchange', route);
// Each navigation gets a number; when an older one's network answer arrives late, it is ignored
// (otherwise going quickly from home to a meal could show home again, or the wrong meal).
let routeSeq = 0;
export async function route(): Promise<void> {
  const seq = ++routeSeq,
    stale = (): boolean => seq !== routeSeq;
  const [, g, v, evId] = hashParts();
  if ((g === 'link' || g === 'device') && v) return start(false);
  if (!S.me) {
    if (g === 'new') afterLogin('#/new');
    return showLogin();
  }
  if (g === 'new') {
    $('#loginView').hidden = true;
    $('#appView').hidden = false;
    return viewCreate();
  }
  if (g && evId) {
    store.set('ev:' + g, decodeURIComponent(evId));
    if (S.gid === g) S.st = null;
    history.replaceState(null, '', `#/${g}/${v || 'menu'}`);
  }
  stopPoll();
  if (!g) {
    const me = await api<MeResponse>('me').catch(() => S.me);
    if (stale()) return;
    S.me = me;
    return viewHome();
  }
  S.view = VIEWS.includes(v as View) ? (v as View) : 'menu';
  try {
    if (S.gid !== g) {
      S.gid = g;
      S.st = null;
      S.hist = null;
      S.edit = null;
      S.prefill = S.view === 'bring' ? S.prefill : null;
      await load(store.get('ev:' + g, null), stale);
    } else if (!S.st) await load(store.get('ev:' + g, null), stale);
  } catch (err) {
    if (stale()) return;
    const e = err as ApiError;
    S.gid = null;
    S.st = null;
    if (e.status === 401) return;
    applyTheme('neutre');
    chromeHome();
    // A group without meals (created elsewhere, e.g. in Pigeon): its first meal is created here.
    if (e.status === 409) return firstMeal(g, e.message);
    $('#main').innerHTML =
      `<div class="narrow m-auto my-0"><p class="banner err">${h(e.message)}</p><p><a href="#/">${t('common.backToGroups')}</a></p></div>`;
    return;
  }
  if (stale() || !S.st) return;
  if (S.view === 'organize' && !cur().me.manage) S.view = 'menu';
  render(true);
  startPoll();
}
function firstMeal(g: string, msg: string): void {
  $('#main').innerHTML = `<div class="narrow m-auto my-0"><h1>${h(msg)}</h1>
    <p class="muted">${t('firstMeal.lead')}</p>
    <form class="card mt-16" id="firstMeal">
      <label class="f mt-0" for="fmTitle">${t('firstMeal.title')}</label>
      <input type="text" id="fmTitle" required maxlength="80" placeholder="${h(t('firstMeal.placeholder', { year: new Date().getFullYear() }))}">
      <label class="f" for="fmDate">${t('common.date')}</label><input type="date" id="fmDate">
      <p class="banner err" id="fmErr" hidden></p>
      <button class="btn mt-14">${t('firstMeal.create')}</button></form>
    <p><a href="#/">${t('common.backToGroups')}</a></p></div>`;
  $('#firstMeal').onsubmit = async ev => {
    ev.preventDefault();
    try {
      await api<IdResponse, EventBody>(`groups/${g}/events`, {
        method: 'POST',
        body: { title: $<HTMLInputElement>('#fmTitle').value, date: $<HTMLInputElement>('#fmDate').value || null },
      });
      S.gid = null;
      void route();
    } catch (x) {
      const el = $('#fmErr');
      el.textContent = (x as Error).message;
      el.hidden = false;
    }
  };
}
export function chromeHome(): void {
  brand(SKIN.logo, SKIN.name, '');
  $('#eventSel').hidden = true;
  $('#groupsBtn').hidden = true;
  drawAccount();
  $('#tabs').className = 'tabs home';
  $('#tabs').innerHTML = '';
  document.title = SKIN.name;
}
export function chrome(): void {
  const st = cur();
  applyTheme(st.event.theme);
  brand(T().icon, st.group.name, SKIN.name);
  const sel = $<HTMLSelectElement>('#eventSel');
  sel.hidden = false;
  sel.innerHTML =
    st.events
      .map(
        e =>
          `<option value="${h(e.id)}"${e.id === st.event.id ? ' selected' : ''}>${h(e.title)}${e.locked ? ' 🔒' : ''}${!e.invited ? h(t('header.notInvited')) : ''}</option>`,
      )
      .join('') + (st.me.canCreate ? `<option value="__new">${h(t('header.newMeal'))}</option>` : '');
  $('#groupsBtn').hidden = false;
  drawAccount();
  $('#tabs').className = 'tabs';
  const tab = (k: 'menu' | 'bring' | 'who' | 'past' | 'organize' | 'thisMeal') => t(`header.tabs.${k}`);
  $('#tabs').innerHTML = (
    [
      ['menu', tab('menu')],
      ['bring', tab('bring')],
      ['who', tab('who')],
      ['past', tab('past')],
      ...(st.me.admin ? [['organize', tab('organize')]] : st.me.manage ? [['organize', tab('thisMeal')]] : []),
    ] as [View, string][]
  )
    .map(([v, l]) => `<a href="${go(v)}" class="${v === S.view ? 'on' : ''}">${l}</a>`)
    .join('');
  document.title = `${st.event.title} · ${st.group.name}`;
}
// Compact bar: a copy of the meal picker and the tabs, shown once the banner has scrolled away.
(() => {
  const sel = $<HTMLSelectElement>('#eventSel'),
    mSel = $<HTMLSelectElement>('#miniSel'),
    tabs = $('#tabs'),
    mTabs = $('#miniTabs');
  const sync = () => {
    mSel.innerHTML = sel.innerHTML;
    mSel.value = sel.value;
    mSel.hidden = sel.hidden;
    mTabs.innerHTML = tabs.innerHTML;
  };
  new MutationObserver(sync).observe(sel, { childList: true, attributes: true, subtree: true });
  new MutationObserver(sync).observe(tabs, { childList: true, attributes: true, subtree: true });
  sel.addEventListener('change', sync);
  mSel.onchange = () => {
    sel.value = mSel.value;
    sel.dispatchEvent(new Event('change'));
  };
  new IntersectionObserver(
    ([e]) => {
      const on = !e.isIntersecting;
      document.body.classList.toggle('stuck', on);
      $('#mini').setAttribute('aria-hidden', String(!on));
      mSel.tabIndex = on ? 0 : -1;
    },
    { rootMargin: '-40px 0px 0px 0px' },
  ).observe($('#tabs'));
  sync();
})();
$('#eventSel').onchange = async e => {
  const sel = e.target as HTMLSelectElement;
  if (sel.value === '__new') {
    sel.value = cur().event.id;
    return openNewEvent();
  }
  try {
    await load(sel.value);
    store.set('ev:' + S.gid, cur().event.id);
    S.edit = null;
    render();
  } catch (err) {
    fail(err);
  }
};
/** Draws the current view of the group; `full` also scrolls back to the top. */
export function render(full = false): void {
  if (S.view === 'organize' && !cur().me.manage) S.view = 'menu';
  chrome();
  ({ menu: viewMenu, bring: viewBring, who: viewWho, past: viewPast, organize: viewAdmin })[S.view]();
  if (full) window.scrollTo(0, 0);
}

// Refreshes what the others added, without disturbing someone who is typing.
export let pollT: ReturnType<typeof setInterval> | undefined;
export function startPoll(): void {
  stopPoll();
  pollT = setInterval(poll, 20000);
}
export function stopPoll(): void {
  clearInterval(pollT);
}
export async function poll(): Promise<void> {
  if (!S.st || document.hidden || $('dialog[open]') || S.view === 'organize') return;
  try {
    const before = JSON.stringify([cur().dishes, cur().event, cur().events]);
    await load(cur().event.id);
    if (JSON.stringify([cur().dishes, cur().event, cur().events]) === before) return;
    if (S.view === 'bring') {
      chrome();
      renderBringSide();
      renderCatPick();
      checkDupes();
    } else if (!document.activeElement?.matches('input,textarea')) render();
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void poll();
});
