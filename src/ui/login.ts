// Login by email code.
import type { CodeBody, CodeResponse, EmailBody, ErrorResponse } from '../../shared/api.ts';
import { $, h, store, toast } from './dom.ts';
import { t, tHtml } from './i18n.ts';
import { applyTheme } from './themes.ts';
import { start, stopPoll } from './nav.ts';

// ---------- logging in for another app of the domain ----------
// Pigeon (or another app of descaps.ca) sends people here with ?return=… (?retour=… in earlier versions): once
// logged in, they go back there through /api/auth/share, which sets the cookie for the whole domain.
const query = new URLSearchParams(location.search);
export const returnTo = query.get('return') ?? query.get('retour');
export const goBack = (): void => { location.href = '/api/auth/share?return=' + encodeURIComponent(returnTo as string); };
const returnHost = (): string => { try { return new URL(returnTo as string).hostname; } catch { return ''; } };

// ---------- logging in ----------
export let loginEmail = store.get('email', '');
export const setLoginEmail = (v: string): void => { loginEmail = v; };
export function showLogin(): void {
  stopPoll(); applyTheme('neutre');
  $('#appView').hidden = true; $('#loginView').hidden = false;
  if (returnTo && !$('#returnNote')) $('#emailForm').insertAdjacentHTML('beforebegin', `<p id="returnNote" class="hint">${tHtml('login.continueTo', { host: `<b>${h(returnHost())}</b>` })}</p>`);
  $<HTMLInputElement>('#loginEmail').value = loginEmail; $('#emailForm').hidden = false; $('#codeForm').hidden = true; $('#loginErr').hidden = true;
  setTimeout(() => $('#loginEmail').focus(), 50);
}
export function loginError(msg: string): void { const e = $('#loginErr'); e.textContent = msg; e.hidden = !msg; }
export async function askCode(): Promise<boolean> {
  loginError('');
  const r = await fetch('/api/auth/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail } satisfies EmailBody) });
  const d: Partial<CodeResponse & ErrorResponse> = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || t('common.error')); return false; }
  $('#codeSent').innerHTML = tHtml('login.codeSent', { email: `<b>${h(loginEmail)}</b>` });
  $('#devCode').hidden = !d.devCode; $('#devCode').textContent = d.devCode ? t('login.devCode', { code: d.devCode }) : '';
  $('#emailForm').hidden = true; $('#codeForm').hidden = false; $<HTMLInputElement>('#loginCode').value = '';
  setTimeout(() => $('#loginCode').focus(), 50);
  return true;
}
$('#emailForm').onsubmit = async e => {
  e.preventDefault();
  loginEmail = $<HTMLInputElement>('#loginEmail').value.trim().toLowerCase(); store.set('email', loginEmail);
  const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
  try { await askCode(); } finally { if (b) b.disabled = false; }
};
$('#resend').onclick = async () => { if (await askCode()) toast(t('login.newCodeSent')); };
$('#otherEmail').onclick = () => { $('#emailForm').hidden = false; $('#codeForm').hidden = true; loginError(''); $('#loginEmail').focus(); };
$('#loginCode').oninput = e => { if ((e.target as HTMLInputElement).value.replace(/\D/g, '').length === 6) $<HTMLFormElement>('#codeForm').requestSubmit(); };
$('#codeForm').onsubmit = async e => {
  e.preventDefault(); loginError('');
  const r = await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail, code: $<HTMLInputElement>('#loginCode').value } satisfies CodeBody) });
  const d: Partial<ErrorResponse> = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || t('common.error')); $<HTMLInputElement>('#loginCode').select(); return; }
  if (returnTo) { goBack(); return; }
  start(true);
};
