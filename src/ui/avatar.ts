// @ts-nocheck -- typed module by module in #4, step 5.
// Avatars: the round badge of a person, and the photo or emoji picker.
import { $, colorOf, h, toast } from './dom.ts';
import { S } from './state.ts';

// Pastille d'une personne : sa photo, son emoji, sinon son initiale sur une couleur stable.
export function av(p, s = 22) {
  if (!p) return '';
  const st = `width:${s}px;height:${s}px`;
  if (p.photo) return `<img class="av" style="${st}" src="/api/groups/${S.gid}/avatars/${encodeURIComponent(p.id)}?v=${encodeURIComponent(p.photo)}" alt="" loading="lazy">`;
  if (p.avatar) return `<span class="av" style="${st};font-size:${Math.round(s * .7)}px" aria-hidden="true">${h(p.avatar)}</span>`;
  return `<span class="av ini" style="${st};font-size:${Math.round(s * .46)}px;background:${colorOf(p.name)}" aria-hidden="true">${h((p.full || p.name || '?').trim()[0].toUpperCase())}</span>`;
}
// Choisir sa photo (réduite à 128 px dans le navigateur) ou un emoji. readAvatar() : undefined si rien n'a changé.
export const AV_EMOJIS = ['🎅', '🤶', '🧝', '🦌', '⛄', '🎄', '🦊', '🐻', '🐱', '🐶', '🦄', '🐧', '🌟', '🧑‍🍳', '🍰', '🍷'];
export function avatarEditor(id, p) {
  return `<div class="avEd" id="${id}"><span class="avPrev">${av(p, 52)}</span>
    <label class="btn ghost sm" style="cursor:pointer">📷 Photo<input type="file" accept="image/*" hidden></label>
    <input class="avEmoji" maxlength="16" placeholder="ou un emoji" value="${h(p?.avatar || '')}" aria-label="Emoji">
    <button type="button" class="btn ghost sm avClear">Enlever</button>
    <div class="avPick">${AV_EMOJIS.map(e => `<button type="button" data-av="${e}" title="Choisir ${e}">${e}</button>`).join('')}</div></div>`;
}
export function bindAvatar(id, p) {
  const box = $('#' + id); if (!box) return;
  const show = v => { box.dataset.val = v; box.querySelector('.avPrev').innerHTML = v.startsWith('data:') ? `<img class="av" style="width:52px;height:52px;margin:0" src="${v}" alt="">` : av({ ...p, photo: null, avatar: v }, 52); };
  box.querySelector('input[type=file]').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await createImageBitmap(f), n = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = 128;
      c.getContext('2d').drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 128, 128);
      box.querySelector('.avEmoji').value = ''; show(c.toDataURL('image/jpeg', .82));
    } catch { toast('Impossible de lire cette image', true); }
  };
  box.querySelector('.avEmoji').oninput = e => show(e.target.value.trim());
  box.querySelector('.avClear').onclick = () => { box.querySelector('.avEmoji').value = ''; show(''); };
  box.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { box.querySelector('.avEmoji').value = b.dataset.av; show(b.dataset.av); });
}
export const readAvatar = id => $('#' + id)?.dataset.val;
