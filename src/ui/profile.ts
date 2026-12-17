// Profile dialog, personal and device links, logout, leaving a group.
import { $, h, toast } from './dom.ts';
import type { DeviceLinkResponse, MeResponse } from '../../shared/api.ts';
import { api, fail } from './api.ts';
import { dietEditor, readDiet } from './diet.ts';
import { actFor, cur, load, M, S } from './state.ts';
import { av, avatarEditor, bindAvatar, readAvatar } from './avatar.ts';
import { showLogin } from './login.ts';
import { render } from './nav.ts';

// ---------- profil ----------
$('#meBtn').onclick = () => {
  const inGroup = !!S.st;
  $('#meGroup').hidden = !inGroup; $('#meLeave').hidden = !inGroup;
  if (inGroup) { $<HTMLInputElement>('#meName').value = cur().me.name; $('#meGroupName').textContent = cur().group.name; $('#meDiet').innerHTML = dietEditor('mDiet', cur().me.diet);
    $('#meAv').innerHTML = avatarEditor('mAv', M(cur().me.id)); bindAvatar('mAv', M(cur().me.id));
    $('#meKids').innerHTML = actFor().map((c, i) => `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">${av(M(c.id))}${h(c.name)} : photo, allergies, intolérances et régime</summary>
      <label class="f">Photo ou emoji de ${h(M(c.id)?.name || c.name)}</label>${avatarEditor('kAv' + i, M(c.id))}${dietEditor('kDiet' + i, c.diet)}</details>`).join('');
    actFor().forEach((c, i) => bindAvatar('kAv' + i, M(c.id))); }
  $('#meEmail').textContent = S.me?.email ? 'Connecté avec ' + S.me.email : 'Connecté par lien personnel (sans courriel).';
  $<HTMLDialogElement>('#meDlg').showModal();
};
$('#meSave').onclick = async () => {
  try { await api(`groups/${S.gid}/members/${cur().me.id}`, { method: 'PUT', body: { name: $<HTMLInputElement>('#meName').value, diet: readDiet('mDiet'), avatar: readAvatar('mAv') } });
    for (const [i, c] of actFor().entries()) await api(`groups/${S.gid}/members/${c.id}`, { method: 'PUT', body: { diet: readDiet('kDiet' + i), avatar: readAvatar('kAv' + i) } });
    await load(cur().event.id); render(); $<HTMLDialogElement>('#meDlg').close(); toast('Profil enregistré'); } catch (e) { fail(e); }
};
$('#logout').onclick = async () => { await api('auth/logout', { method: 'POST' }).catch(() => {}); $<HTMLDialogElement>('#meDlg').close(); S.me = null; S.st = null; S.gid = null; showLogin(); };
/** Shows a link to copy or share (a member's personal link, or one for another device). */
export function showLink(title: string, text: string, url: string): void {
  $('#linkTitle').textContent = title; $('#linkText').textContent = text; $<HTMLInputElement>('#linkUrl').value = url;
  $('#linkShare').hidden = !navigator.share;
  $('#linkShare').onclick = () => navigator.share({ title, url }).catch(() => {});
  $('#linkCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(url); } catch { $<HTMLInputElement>('#linkUrl').select(); document.execCommand('copy'); }
    toast('Lien copié 📋');
  };
  if (!$<HTMLDialogElement>('#linkDlg').open) $<HTMLDialogElement>('#linkDlg').showModal();
  $<HTMLInputElement>('#linkUrl').select();
}
export const linkUrl = (kind: 'lien' | 'appareil', token: string): string => `${location.origin}${location.pathname}#/${kind}/${token}`;
$('#deviceBtn').onclick = async () => {
  try {
    const r = await api<DeviceLinkResponse>('auth/device-link', { method: 'POST' });
    $<HTMLDialogElement>('#meDlg').close();
    showLink('Connecter un autre appareil', `Ouvre ce lien sur ton autre appareil (téléphone, tablette, ordinateur) dans les ${r.minutes} prochaines minutes. Il ne sert qu'une fois : ne le partage avec personne.`, linkUrl('appareil', r.token));
  } catch (e) { fail(e); }
};
$('#logoutAll').onclick = async () => {
  if (!confirm('Déconnecter tous tes autres appareils ? Tu resteras connecté ici.')) return;
  try { await api('auth/logout-all', { method: 'POST' }); toast('Tes autres appareils sont déconnectés'); } catch (e) { fail(e); }
};
$('#leave').onclick = async () => {
  if (!confirm(`Quitter le groupe « ${cur().group.name} » ? Tu n'y auras plus accès, sauf si on t'invite de nouveau.`)) return;
  try { await api(`groups/${S.gid}/leave`, { method: 'POST' }); $<HTMLDialogElement>('#meDlg').close(); S.me = await api<MeResponse>('me'); S.gid = null; S.st = null; location.hash = '#/'; toast('Tu as quitté le groupe'); } catch (e) { fail(e); }
};
