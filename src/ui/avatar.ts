// Avatars: the round badge of a person, and the photo or emoji picker.
import { $, $$, colorOf, h, toast } from './dom.ts';
import { S } from './state.ts';
import { t } from './i18n.ts';

/** What a badge needs: the account's image, else a photo version, else an emoji, else the initial of the name. */
export interface AvatarPerson {
  id?: string;
  name?: string;
  full?: string;
  /** The image the member's account chose for Potluck (« My account »): its URL. */
  image?: string | null;
  photo?: string | null;
  avatar?: string | null;
}

// A person's badge: their account's image, else the member's photo, their emoji, else their initial on a stable color.
export function av(p: AvatarPerson | null | undefined, s = 22): string {
  if (!p) return '';
  const st = `width:${s}px;height:${s}px`;
  if (p.image) return `<img class="av" style="${st}" src="${h(p.image)}" alt="" loading="lazy">`;
  if (p.photo)
    return `<img class="av" style="${st}" src="/api/groups/${S.gid}/avatars/${encodeURIComponent(p.id as string)}?v=${encodeURIComponent(p.photo)}" alt="" loading="lazy">`;
  if (p.avatar) return `<span class="av" style="${st};font-size:${Math.round(s * 0.7)}px" aria-hidden="true">${h(p.avatar)}</span>`;
  return `<span class="av ini" style="${st};font-size:${Math.round(s * 0.46)}px;background:${colorOf(p.name)}" aria-hidden="true">${h((p.full || p.name || '?').trim()[0].toUpperCase())}</span>`;
}
// Picking a photo (shrunk to 128 px in the browser) or an emoji. readAvatar(): undefined if nothing changed.
export const AV_EMOJIS = ['🎅', '🤶', '🧝', '🦌', '⛄', '🎄', '🦊', '🐻', '🐱', '🐶', '🦄', '🐧', '🌟', '🧑‍🍳', '🍰', '🍷'];
export function avatarEditor(id: string, p: AvatarPerson | null | undefined): string {
  // The member's own photo or emoji is edited here; an account image (« My account ») is shown before it.
  return `<div class="avEd" id="${id}"><span class="avPrev">${av(p && { ...p, image: null }, 52)}</span>
    <label class="btn ghost sm pointer">${t('avatar.photo')}<input type="file" accept="image/*" hidden></label>
    <input class="avEmoji" maxlength="16" placeholder="${h(t('avatar.emojiPlaceholder'))}" value="${h(p?.avatar || '')}" aria-label="${h(t('avatar.emoji'))}">
    <button type="button" class="btn ghost sm avClear">${t('avatar.clear')}</button>
    <div class="avPick">${AV_EMOJIS.map(e => `<button type="button" data-av="${e}" title="${h(t('avatar.choose', { emoji: e }))}">${e}</button>`).join('')}</div>
    ${p?.image ? `<p class="hint">${h(t('avatar.accountImage', { page: t('account.title') }))}</p>` : ''}</div>`;
}
export function bindAvatar(id: string, p: AvatarPerson | null | undefined): void {
  const box = $('#' + id);
  if (!box) return;
  const emoji = $<HTMLInputElement>('.avEmoji', box);
  const show = (v: string) => {
    box.dataset.val = v;
    $('.avPrev', box).innerHTML = v.startsWith('data:')
      ? `<img class="av w-52 h-52 m-0" src="${v}" alt="">`
      : av({ ...p, image: null, photo: null, avatar: v }, 52);
  };
  $<HTMLInputElement>('input[type=file]', box).onchange = async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const img = await createImageBitmap(f),
        n = Math.min(img.width, img.height),
        c = document.createElement('canvas');
      c.width = c.height = 128;
      c.getContext('2d')!.drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, 128, 128);
      emoji.value = '';
      show(c.toDataURL('image/jpeg', 0.82));
    } catch {
      toast(t('avatar.unreadable'), true);
    }
  };
  emoji.oninput = () => show(emoji.value.trim());
  $('.avClear', box).onclick = () => {
    emoji.value = '';
    show('');
  };
  $$('[data-av]', box).forEach(
    b =>
      (b.onclick = () => {
        emoji.value = b.dataset.av as string;
        show(b.dataset.av as string);
      }),
  );
}
/** The chosen photo (data: URL) or emoji, '' to remove it, undefined if nothing changed. */
export const readAvatar = (id: string): string | undefined => $('#' + id)?.dataset.val;
