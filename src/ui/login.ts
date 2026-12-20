// Signing in and up (descaps-common's shared accounts): an email address, then its password, or a 6-digit code sent to
// it. A new address creates the account at the code step, where the person may choose a password. A forgotten
// password is replaced with a code that only sets a new one: the person then signs in with it.
import type { AccountBody, EmailBody, StartResponse, CodeResponse, ErrorResponse, InviteResponse } from '../../shared/api.ts';
import { $, $$, h, store, toast } from './dom.ts';
import { t, tHtml } from './i18n.ts';
import { applyTheme } from './themes.ts';
import { start, stopPoll } from './nav.ts';

// ---------- signing in for another app of the domain ----------
// Another app of descaps.ca may send people here with ?return=… (?retour=… in earlier versions): once signed in, they
// go back there through /api/auth/share, which sets the cookie for the whole domain.
const query = new URLSearchParams(location.search);
export const returnTo = query.get('return') ?? query.get('retour');
export const goBack = (): void => { location.href = '/api/auth/share?return=' + encodeURIComponent(returnTo as string); };
const returnHost = (): string => { try { return new URL(returnTo as string).hostname; } catch { return ''; } };

// ---------- what to do once signed in ----------
// A member's personal link (#/link/<token>) invites to a group: it is kept here until the person is signed in, then
// accepted (their confirmed address becomes the member's email). Creating a group (#/new) also needs to sign in first.
const INVITE = 'invite', AFTER = 'after';
export const pendingInvite = (): string | null => sessionStorage.getItem(INVITE);
export const setPendingInvite = (token: string | null): void => { if (token) sessionStorage.setItem(INVITE, token); else sessionStorage.removeItem(INVITE); };
export const afterLogin = (hash: string | null): void => { if (hash) sessionStorage.setItem(AFTER, hash); else sessionStorage.removeItem(AFTER); };
export const takeAfterLogin = (): string | null => { const x = sessionStorage.getItem(AFTER); sessionStorage.removeItem(AFTER); return x; };

// ---------- the forms ----------
export let loginEmail = store.get('email', '');
export const setLoginEmail = (v: string): void => { loginEmail = v; };
type Step = 'email' | 'password' | 'code' | 'reset';
function show(step: Step): void {
  $('#emailForm').hidden = step !== 'email'; $('#passwordForm').hidden = step !== 'password';
  $('#codeForm').hidden = step !== 'code'; $('#resetForm').hidden = step !== 'reset';
  const focus = { email: '#loginEmail', password: '#loginPassword', code: '#loginCode', reset: '#resetCode' }[step];
  setTimeout(() => $(focus).focus(), 50);
}
export function loginError(msg: string): void { const e = $('#loginErr'); e.textContent = msg; e.hidden = !msg; }
/** A note above the forms: why to sign in (an invitation, creating a group, another app). */
function loginNote(html: string): void { $('#loginNote').innerHTML = html; $('#loginNote').hidden = !html; }
export async function showLogin(): Promise<void> {
  stopPoll(); applyTheme('neutre');
  $('#appView').hidden = true; $('#loginView').hidden = false;
  loginError('');
  const token = pendingInvite();
  if (token) {
    const r = await fetch('/api/auth/invite?token=' + encodeURIComponent(token)).catch(() => null);
    const inv: InviteResponse | null = r?.ok ? await r.json() : null;
    if (inv) loginNote(tHtml('login.invited', { name: `<b>${h(inv.name)}</b>`, group: `<b>${h(inv.groupName)}</b>` }));
    else { setPendingInvite(null); loginNote(''); loginError(t('login.inviteUsed')); }
  } else if (sessionStorage.getItem(AFTER) === '#/new') loginNote(h(t('login.createNeedsAccount')));
  else if (returnTo) loginNote(tHtml('login.continueTo', { host: `<b>${h(returnHost())}</b>` }));
  else loginNote('');
  $<HTMLInputElement>('#loginEmail').value = loginEmail;
  show('email');
}
async function call<T, B extends object>(path: string, body: NoInfer<B>): Promise<T | null> {
  loginError('');
  const r = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d: Partial<ErrorResponse> = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || t('common.error')); return null; }
  return d as T;
}
const devNote = (sel: string, code?: string): void => { $(sel).hidden = !code; $(sel).textContent = code ? t('login.devCode', { code }) : ''; };
/** The first step: the address decides between its password and a code. */
async function begin(): Promise<boolean> {
  const r = await call<StartResponse, EmailBody>('auth/start', { email: loginEmail });
  if (!r) return false;
  if (r.method === 'password') {
    $('#pwFor').innerHTML = tHtml('login.passwordFor', { email: `<b>${h(loginEmail)}</b>` });
    $<HTMLInputElement>('#loginPassword').value = '';
    show('password');
    return true;
  }
  $('#codeSent').innerHTML = tHtml(r.known ? 'login.codeSent' : 'login.codeSentNew', { email: `<b>${h(loginEmail)}</b>` });
  devNote('#devCode', r.devCode);
  $('#newPwBox').hidden = !!r.known; $<HTMLInputElement>('#newPassword').value = '';
  $<HTMLInputElement>('#loginCode').value = '';
  show('code');
  return true;
}
async function signedIn(): Promise<void> {
  $<HTMLInputElement>('#loginPassword').value = ''; $<HTMLInputElement>('#newPassword').value = '';
  if (returnTo) { goBack(); return; }
  await start(true);
}
$('#emailForm').onsubmit = async e => {
  e.preventDefault();
  loginEmail = $<HTMLInputElement>('#loginEmail').value.trim().toLowerCase(); store.set('email', loginEmail);
  const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
  try { await begin(); } finally { if (b) b.disabled = false; }
};
$$<HTMLElement>('[data-other-email]').forEach(b => b.onclick = () => { loginError(''); show('email'); });
$('#resend').onclick = async () => { if (await begin()) toast(t('login.newCodeSent')); };
// A known address: six digits sign in at once. A new one may first choose a password.
$('#loginCode').oninput = e => {
  if ($('#newPwBox').hidden && (e.target as HTMLInputElement).value.replace(/\D/g, '').length === 6) $<HTMLFormElement>('#codeForm').requestSubmit();
};
$('#codeForm').onsubmit = async e => {
  e.preventDefault();
  const password = $('#newPwBox').hidden ? undefined : $<HTMLInputElement>('#newPassword').value || undefined;
  const r = await call<{ created: boolean }, AccountBody>('auth/code', { email: loginEmail, code: $<HTMLInputElement>('#loginCode').value, password });
  if (!r) { $<HTMLInputElement>('#loginCode').select(); return; }
  if (r.created) toast(t('login.accountCreated'));
  await signedIn();
};
$('#passwordForm').onsubmit = async e => {
  e.preventDefault();
  if (await call<object, AccountBody>('auth/password', { email: loginEmail, password: $<HTMLInputElement>('#loginPassword').value })) await signedIn();
  else $<HTMLInputElement>('#loginPassword').select();
};
$('#forgot').onclick = async () => {
  const r = await call<CodeResponse, EmailBody>('auth/reset', { email: loginEmail });
  if (!r) return;
  $('#resetSent').innerHTML = tHtml('login.resetSent', { email: `<b>${h(loginEmail)}</b>` });
  devNote('#resetDev', r.devCode);
  $<HTMLInputElement>('#resetCode').value = ''; $<HTMLInputElement>('#resetPassword').value = '';
  show('reset');
};
$('#resetForm').onsubmit = async e => {
  e.preventDefault();
  if (!(await call<object, AccountBody>('auth/reset-finish', { email: loginEmail, code: $<HTMLInputElement>('#resetCode').value, password: $<HTMLInputElement>('#resetPassword').value }))) return;
  toast(t('login.passwordReset'));
  $<HTMLInputElement>('#loginPassword').value = '';
  $('#pwFor').innerHTML = tHtml('login.passwordFor', { email: `<b>${h(loginEmail)}</b>` });
  show('password');
};
