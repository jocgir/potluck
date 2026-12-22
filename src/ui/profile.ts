// Profile dialog, the account, personal and device links, signing out, leaving a group.
import { $, h, toast } from './dom.ts';
import type { DeviceLinkResponse, MeResponse, MemberBody, Ok } from '../../shared/api.ts';
import { api, fail } from './api.ts';
import { dietEditor, readDiet } from './diet.ts';
import { actFor, cur, load, M, S } from './state.ts';
import { av, avatarEditor, bindAvatar, readAvatar } from './avatar.ts';
import { showLogin } from './login.ts';
import { openAccount } from './account.ts';
import { render } from './nav.ts';
import { t } from './i18n.ts';

// ---------- profile ----------
/** « My profile »: my name, photo and diet in this group, and this account's devices. */
export function openProfile(): void {
  const inGroup = !!S.st;
  $('#meGroup').hidden = !inGroup;
  $('#meLeave').hidden = !inGroup;
  if (inGroup) {
    $<HTMLInputElement>('#meName').value = cur().me.name;
    $('#meNameLabel').textContent = t('profile.nameIn', { group: cur().group.name });
    $('#meDiet').innerHTML = dietEditor('mDiet', cur().me.diet);
    $('#meAv').innerHTML = avatarEditor('mAv', M(cur().me.id));
    bindAvatar('mAv', M(cur().me.id));
    $('#meKids').innerHTML = actFor()
      .map(
        (
          c,
          i,
        ) => `<details class="mt-14"><summary class="pointer w800">${av(M(c.id))}${h(t('profile.kidSummary', { name: c.name }))}</summary>
      <label class="f">${h(t('profile.kidPhoto', { name: M(c.id)?.name || c.name }))}</label>${avatarEditor('kAv' + i, M(c.id))}${dietEditor('kDiet' + i, c.diet)}</details>`,
      )
      .join('');
    actFor().forEach((c, i) => bindAvatar('kAv' + i, M(c.id)));
  }
  $('#meEmail').textContent = S.me?.email ? t('profile.loggedInWith', { email: S.me.email }) : t('profile.loggedInByLink');
  $<HTMLDialogElement>('#meDlg').showModal();
}
async function logout(): Promise<void> {
  await api('auth/logout', { method: 'POST' }).catch(() => {});
  $<HTMLDialogElement>('#meDlg').close();
  S.me = null;
  S.st = null;
  S.gid = null;
  void showLogin();
}
// The header's account menu (nav.ts): My account, My profile, Sign out.
$('#acct').addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[role=menuitem]');
  if (!b) return;
  if (b.dataset.accountAction === 'account') void openAccount();
  else if (b.dataset.accountAction === 'profile') openProfile();
  else if ('signout' in b.dataset) void logout();
});
$('#meSave').onclick = async () => {
  try {
    await api<Ok, MemberBody>(`groups/${S.gid}/members/${cur().me.id}`, {
      method: 'PUT',
      body: { name: $<HTMLInputElement>('#meName').value, diet: readDiet('mDiet'), avatar: readAvatar('mAv') },
    });
    for (const [i, c] of actFor().entries())
      await api<Ok, MemberBody>(`groups/${S.gid}/members/${c.id}`, {
        method: 'PUT',
        body: { diet: readDiet('kDiet' + i), avatar: readAvatar('kAv' + i) },
      });
    await load(cur().event.id);
    render();
    $<HTMLDialogElement>('#meDlg').close();
    toast(t('profile.saved'));
  } catch (e) {
    fail(e);
  }
};
$('#accountBtn').onclick = () => {
  $<HTMLDialogElement>('#meDlg').close();
  void openAccount();
};
$('#logout').onclick = logout;
/** Shows a link to copy or share (a member's personal link, or one for another device). */
export function showLink(title: string, text: string, url: string): void {
  $('#linkTitle').textContent = title;
  $('#linkText').textContent = text;
  $<HTMLInputElement>('#linkUrl').value = url;
  $('#linkShare').hidden = !navigator.share;
  $('#linkShare').onclick = () => navigator.share({ title, url }).catch(() => {});
  $('#linkCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      $<HTMLInputElement>('#linkUrl').select();
      document.execCommand('copy');
    }
    toast(t('profile.linkCopied'));
  };
  if (!$<HTMLDialogElement>('#linkDlg').open) $<HTMLDialogElement>('#linkDlg').showModal();
  $<HTMLInputElement>('#linkUrl').select();
}
export const linkUrl = (kind: 'link' | 'device', token: string): string => `${location.origin}${location.pathname}#/${kind}/${token}`;
$('#deviceBtn').onclick = async () => {
  try {
    const r = await api<DeviceLinkResponse>('auth/device-link', { method: 'POST' });
    $<HTMLDialogElement>('#meDlg').close();
    showLink(t('profile.deviceTitle'), t('profile.deviceText', { minutes: r.minutes }), linkUrl('device', r.token));
  } catch (e) {
    fail(e);
  }
};
$('#logoutAll').onclick = async () => {
  if (!confirm(t('profile.confirmLogoutOthers'))) return;
  try {
    await api('auth/logout-all', { method: 'POST' });
    toast(t('profile.othersLoggedOut'));
  } catch (e) {
    fail(e);
  }
};
$('#leave').onclick = async () => {
  if (!confirm(t('profile.confirmLeave', { group: cur().group.name }))) return;
  try {
    await api(`groups/${S.gid}/leave`, { method: 'POST' });
    $<HTMLDialogElement>('#meDlg').close();
    S.me = await api<MeResponse>('me');
    S.gid = null;
    S.st = null;
    location.hash = '#/';
    toast(t('profile.left'));
  } catch (e) {
    fail(e);
  }
};
