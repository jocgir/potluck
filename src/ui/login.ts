// Signing in and up: descaps-common's shared form (descaps-common/ui/signin), the same in Pigeon and Popote, in
// Potluck's look. An email address, then its password, or a 6-digit code sent to it (a new address creates the account
// at the code step, where the person may choose a password); « Forgot password » sets a new one with a code. Potluck
// adds what comes around it: why to sign in (an invitation, creating a group, another app), and what to do once signed
// in (a personal link to accept, the page that asked, the other app to go back to).
import type { InviteResponse } from '../../shared/api.ts';
import { mountSignIn } from 'descaps-common/ui/signin';
import { $, h, store, toast } from './dom.ts';
import { choice, t, tHtml } from './i18n.ts';
import { applyTheme } from './themes.ts';
import { start, stopPoll } from './nav.ts';
import { post } from './api.ts';

// ---------- signing in for another app of the domain ----------
// Another app of descaps.ca may send people here with ?return=… (?retour=… in earlier versions): once signed in, they
// go back there through /api/auth/share, which sets the cookie for the whole domain.
const query = new URLSearchParams(location.search);
export const returnTo = query.get('return') ?? query.get('retour');
export const goBack = (): void => {
  location.href = '/api/auth/share?return=' + encodeURIComponent(returnTo as string);
};
const returnHost = (): string => {
  try {
    return new URL(returnTo as string).hostname;
  } catch {
    return '';
  }
};

// ---------- what to do once signed in ----------
// A member's personal link (#/link/<token>) invites to a group: it is kept here until the person is signed in, then
// accepted (their confirmed address becomes the member's email). Creating a group (#/new) also needs to sign in first.
const INVITE = 'invite',
  AFTER = 'after';
export const pendingInvite = (): string | null => sessionStorage.getItem(INVITE);
export const setPendingInvite = (token: string | null): void => {
  if (token) sessionStorage.setItem(INVITE, token);
  else sessionStorage.removeItem(INVITE);
};
export const afterLogin = (hash: string | null): void => {
  if (hash) sessionStorage.setItem(AFTER, hash);
  else sessionStorage.removeItem(AFTER);
};
export const takeAfterLogin = (): string | null => {
  const x = sessionStorage.getItem(AFTER);
  sessionStorage.removeItem(AFTER);
  return x;
};

// ---------- the form ----------
/** An error above the form (a device link that expired). The form shows its own refusals. */
export function loginError(msg: string): void {
  const e = $('#loginErr');
  e.textContent = msg;
  e.hidden = !msg;
}
let form: Awaited<ReturnType<typeof mountSignIn>> | null = null;
// The last address this browser used is prefilled; a language change (the page reloads) keeps the one being typed.
window.addEventListener('pl:langreload', () => {
  if (form?.flow.email) store.set('email', form.flow.email);
});

/** Why to sign in, as escaped HTML: an invitation, creating a group, another app waiting; '' otherwise. */
async function loginNote(): Promise<string> {
  const token = pendingInvite();
  if (token) {
    const r = await fetch('/api/auth/invite?token=' + encodeURIComponent(token)).catch(() => null);
    const inv: InviteResponse | null = r?.ok ? await r.json() : null;
    if (inv) return tHtml('login.invited', { name: `<b>${h(inv.name)}</b>`, group: `<b>${h(inv.groupName)}</b>` });
    setPendingInvite(null);
    loginError(t('login.inviteUsed'));
    return '';
  }
  if (sessionStorage.getItem(AFTER) === '#/new') return h(t('login.createNeedsAccount'));
  if (returnTo) return tHtml('login.continueTo', { host: `<b>${h(returnHost())}</b>` });
  return '';
}

export async function showLogin(): Promise<void> {
  stopPoll();
  applyTheme('neutre');
  const el = $('#signIn');
  // Shown again while it is on screen (e.g. a refused call): the form keeps its step.
  const resume = !$('#loginView').hidden && !!el.querySelector('form');
  $('#appView').hidden = true;
  $('#loginView').hidden = false;
  loginError('');
  const note = await loginNote();
  form?.destroy();
  form = null;
  form = await mountSignIn(el, {
    api: '/api/auth',
    account: '/api/account', // where a passkey offered after a code is added
    routes: { resetFinish: 'reset-finish' },
    lang: choice,
    title: false,
    resume,
    note,
    email: store.get('email', ''),
    classes: { button: 'btn big', secondary: 'btn ghost', small: 'link', label: 'f', hint: 'hint', error: 'banner err', notice: 'banner' },
    // Errors come in the person's language from Potluck's API.
    request: (_method, url, body) => post(url.replace(/^\/api\//, ''), body as object),
    notify: (text, error) => toast(text, error),
    onSignedIn: async r => {
      store.set('email', r.email);
      if (returnTo) {
        goBack();
        return;
      }
      await start(true);
    },
  });
}
