// The account dialog: its addresses (each one counts once confirmed by a code; groups go by them) and its password.
import type { AccountResponse, CodeResponse, MeResponse } from '../../shared/api.ts';
import { $, h, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { S } from './state.ts';
import { t } from './i18n.ts';

let confirming = '';
function render(a: AccountResponse): void {
  $('#accEmails').innerHTML = a.emails.length ? a.emails.map(e => `<div class="spread" style="gap:8px">
      <span><b>${h(e.email)}</b> ${e.primary ? `<span class="pill sec">${h(t('account.primary'))}</span>` : ''}</span>
      ${e.primary ? '' : `<span class="row" style="gap:6px"><button type="button" class="btn ghost sm" data-primary="${h(e.email)}">${h(t('account.makePrimary'))}</button>
        <button type="button" class="btn ghost sm" data-remove="${h(e.email)}">${h(t('common.remove'))}</button></span>`}</div>`).join('')
    + a.pending.map(p => `<div class="spread" style="gap:8px"><span class="muted">${h(p)} · ${h(t('account.waiting'))}</span>
      <button type="button" class="btn ghost sm" data-code="${h(p)}">${h(t('account.enterCode'))}</button></div>`).join('')
    : `<p class="banner" style="margin:0">${h(t('account.noEmail'))}</p>`;
  $('#accPwState').textContent = t(a.password ? 'account.hasPassword' : 'account.noPassword');
  $('#accCurrentBox').hidden = !a.password;
  $('#accPwBtn').textContent = t(a.password ? 'account.changePassword' : 'account.setPassword');
  $<HTMLInputElement>('#accCurrent').value = ''; $<HTMLInputElement>('#accPassword').value = '';
}
async function refresh(r?: AccountResponse): Promise<void> {
  render(r ?? await api<AccountResponse>('account'));
  S.me = await api<MeResponse>('me').catch(() => S.me);
}
function askCode(email: string, devCode?: string): void {
  confirming = email;
  $('#accConfirmFor').textContent = t('account.codeSentTo', { email });
  $('#accDev').hidden = !devCode; $('#accDev').textContent = devCode ? t('login.devCode', { code: devCode }) : '';
  $<HTMLInputElement>('#accCode').value = '';
  $('#accConfirm').hidden = false; $('#accCode').focus();
}
export async function openAccount(): Promise<void> {
  $('#accConfirm').hidden = true; $<HTMLInputElement>('#accNew').value = '';
  try { await refresh(); } catch (e) { fail(e); return; }
  $<HTMLDialogElement>('#accountDlg').showModal();
}
$('#accEmails').onclick = async e => {
  const b = (e.target as Element).closest('button');
  if (!b) return;
  try {
    if (b.dataset.primary) await refresh(await api<AccountResponse>('account/emails/primary', { method: 'POST', body: { email: b.dataset.primary } }));
    if (b.dataset.remove && confirm(t('account.confirmRemove', { email: b.dataset.remove })))
      await refresh(await api<AccountResponse>('account/emails/remove', { method: 'POST', body: { email: b.dataset.remove } }));
    if (b.dataset.code) askCode(b.dataset.code);
  } catch (err) { fail(err); }
};
$('#accAdd').onsubmit = async e => {
  e.preventDefault();
  const email = $<HTMLInputElement>('#accNew').value.trim().toLowerCase();
  try {
    const r = await api<CodeResponse>('account/emails', { method: 'POST', body: { email } });
    $<HTMLInputElement>('#accNew').value = '';
    await refresh();
    askCode(email, r.devCode);
  } catch (err) { fail(err); }
};
$('#accCode').oninput = e => { if ((e.target as HTMLInputElement).value.replace(/\D/g, '').length === 6) $<HTMLFormElement>('#accConfirm').requestSubmit(); };
$('#accConfirm').onsubmit = async e => {
  e.preventDefault();
  try {
    await refresh(await api<AccountResponse>('account/emails/confirm', { method: 'POST', body: { email: confirming, code: $<HTMLInputElement>('#accCode').value } }));
    $('#accConfirm').hidden = true;
    toast(t('account.confirmed', { email: confirming }));
  } catch (err) { fail(err); $<HTMLInputElement>('#accCode').select(); }
};
$('#accPw').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('account/password', { method: 'POST', body: { current: $<HTMLInputElement>('#accCurrent').value || undefined, password: $<HTMLInputElement>('#accPassword').value } });
    await refresh();
    toast(t('account.passwordSaved'));
  } catch (err) { fail(err); }
};
