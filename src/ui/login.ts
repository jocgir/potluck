// @ts-nocheck -- typed module by module in #4, step 5.
// Login by email code.
import { $, store, toast } from './dom.ts';
import { applyTheme } from './themes.ts';
import { start, stopPoll } from './nav.ts';

// ---------- connexion ----------
export let loginEmail = store.get('email', '');
export const setLoginEmail = v => { loginEmail = v; };
export function showLogin() {
  stopPoll(); applyTheme('neutre');
  $('#appView').hidden = true; $('#loginView').hidden = false;
  $('#loginEmail').value = loginEmail; $('#emailForm').hidden = false; $('#codeForm').hidden = true; $('#loginErr').hidden = true;
  setTimeout(() => $('#loginEmail').focus(), 50);
}
export function loginError(msg) { const e = $('#loginErr'); e.textContent = msg; e.hidden = !msg; }
export async function askCode() {
  loginError('');
  const r = await fetch('/api/auth/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || 'Erreur'); return false; }
  $('#codeTo').textContent = loginEmail;
  $('#devCode').hidden = !d.devCode; $('#devCode').textContent = d.devCode ? `Mode local : le code est ${d.devCode}` : '';
  $('#emailForm').hidden = true; $('#codeForm').hidden = false; $('#loginCode').value = '';
  setTimeout(() => $('#loginCode').focus(), 50);
  return true;
}
$('#emailForm').onsubmit = async e => {
  e.preventDefault();
  loginEmail = $('#loginEmail').value.trim().toLowerCase(); store.set('email', loginEmail);
  const b = e.submitter; if (b) b.disabled = true;
  try { await askCode(); } finally { if (b) b.disabled = false; }
};
$('#resend').onclick = async () => { if (await askCode()) toast('Nouveau code envoyé'); };
$('#otherEmail').onclick = () => { $('#emailForm').hidden = false; $('#codeForm').hidden = true; loginError(''); $('#loginEmail').focus(); };
$('#loginCode').oninput = e => { if (e.target.value.replace(/\D/g, '').length === 6) $('#codeForm').requestSubmit(); };
$('#codeForm').onsubmit = async e => {
  e.preventDefault(); loginError('');
  const r = await fetch('/api/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: loginEmail, code: $('#loginCode').value }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { loginError(d.error || 'Erreur'); $('#loginCode').select(); return; }
  start(true);
};
