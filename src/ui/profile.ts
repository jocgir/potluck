// @ts-nocheck -- typed module by module in #4, step 5.
// Profile dialog, personal and device links, logout, leaving a group.
import { $, h, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { dietEditor, readDiet } from './diet.ts';
import { actFor, load, M, S } from './state.ts';
import { av, avatarEditor, bindAvatar, readAvatar } from './avatar.ts';
import { showLogin } from './login.ts';
import { render } from './nav.ts';

// ---------- profil ----------
$('#meBtn').onclick = () => {
  const inGroup = !!S.st;
  $('#meGroup').hidden = !inGroup; $('#meLeave').hidden = !inGroup;
  if (inGroup) { $('#meName').value = S.st.me.name; $('#meGroupName').textContent = S.st.group.name; $('#meDiet').innerHTML = dietEditor('mDiet', S.st.me.diet);
    $('#meAv').innerHTML = avatarEditor('mAv', M(S.st.me.id)); bindAvatar('mAv', M(S.st.me.id));
    $('#meKids').innerHTML = actFor().map((c, i) => `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">${av(M(c.id))}${h(c.name)} : photo, allergies, intolérances et régime</summary>
      <label class="f">Photo ou emoji de ${h(M(c.id)?.name || c.name)}</label>${avatarEditor('kAv' + i, M(c.id))}${dietEditor('kDiet' + i, c.diet)}</details>`).join('');
    actFor().forEach((c, i) => bindAvatar('kAv' + i, M(c.id))); }
  $('#meEmail').textContent = S.me.email ? 'Connecté avec ' + S.me.email : 'Connecté par lien personnel (sans courriel).';
  $('#meDlg').showModal();
};
$('#meSave').onclick = async () => {
  try { await api(`groups/${S.gid}/members/${S.st.me.id}`, { method: 'PUT', body: { name: $('#meName').value, diet: readDiet('mDiet'), avatar: readAvatar('mAv') } });
    for (const [i, c] of actFor().entries()) await api(`groups/${S.gid}/members/${c.id}`, { method: 'PUT', body: { diet: readDiet('kDiet' + i), avatar: readAvatar('kAv' + i) } });
    await load(S.st.event.id); render(); $('#meDlg').close(); toast('Profil enregistré'); } catch (e) { fail(e); }
};
$('#logout').onclick = async () => { await api('auth/logout', { method: 'POST' }).catch(() => {}); $('#meDlg').close(); S.me = null; S.st = null; S.gid = null; showLogin(); };
export function showLink(title, text, url) {
  $('#linkTitle').textContent = title; $('#linkText').textContent = text; $('#linkUrl').value = url;
  $('#linkShare').hidden = !navigator.share;
  $('#linkShare').onclick = () => navigator.share({ title, url }).catch(() => {});
  $('#linkCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(url); } catch { $('#linkUrl').select(); document.execCommand('copy'); }
    toast('Lien copié 📋');
  };
  if (!$('#linkDlg').open) $('#linkDlg').showModal();
  $('#linkUrl').select();
}
export const linkUrl = (kind, token) => `${location.origin}${location.pathname}#/${kind}/${token}`;
$('#deviceBtn').onclick = async () => {
  try {
    const r = await api('auth/device-link', { method: 'POST' });
    $('#meDlg').close();
    showLink('Connecter un autre appareil', `Ouvre ce lien sur ton autre appareil (téléphone, tablette, ordinateur) dans les ${r.minutes} prochaines minutes. Il ne sert qu'une fois : ne le partage avec personne.`, linkUrl('appareil', r.token));
  } catch (e) { fail(e); }
};
$('#logoutAll').onclick = async () => {
  if (!confirm('Déconnecter tous tes autres appareils ? Tu resteras connecté ici.')) return;
  try { await api('auth/logout-all', { method: 'POST' }); toast('Tes autres appareils sont déconnectés'); } catch (e) { fail(e); }
};
$('#leave').onclick = async () => {
  if (!confirm(`Quitter le groupe « ${S.st.group.name} » ? Tu n'y auras plus accès, sauf si on t'invite de nouveau.`)) return;
  try { await api(`groups/${S.gid}/leave`, { method: 'POST' }); $('#meDlg').close(); S.me = await api('me'); S.gid = null; S.st = null; location.hash = '#/'; toast('Tu as quitté le groupe'); } catch (e) { fail(e); }
};
