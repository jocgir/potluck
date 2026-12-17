// Email: per-group sender, encrypted Resend keys, sending and throttling.
import { DAY, LIMITS, fail } from './util.ts';
import type { Env, GroupRow, ThrottleRow } from './types.ts';

/** Who sends a group's emails: a Resend key and address, or a simulated sender (DEV=1). */
export interface Sender {
  key?: string;
  from?: string | null;
  own?: boolean;
  group?: string;
  simulated?: boolean;
}

// Chaque groupe envoie ses courriels avec SA clé Resend (chiffrée dans la base).
// La clé de l'app (RESEND_API_KEY) ne sert qu'aux groupes marqués platform_mail (les nôtres).
// Même app, deux adresses : menu-noel.descaps.ca porte le nom « Menu de Noël ».
export const appName = (req: Request): string => new URL(req.url).hostname.startsWith('menu-noel.') ? 'Menu de Noël' : 'Potluck';
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
export function mailShell(title: string, inner: string): string {
  return `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f6efe6;font-family:Arial,Helvetica,sans-serif;color:#2a1a12">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:18px;overflow:hidden">
<tr><td style="background:#c2410c;color:#fff;padding:22px 26px;font-size:22px;font-weight:bold">🍲 ${esc(title)}</td></tr>
<tr><td style="padding:26px;font-size:16px;line-height:1.5">${inner}</td></tr>
</table></td></tr></table></body></html>`;
}
// Chiffrement des clés Resend des groupes (AES-GCM, clé dérivée du secret CONFIG_KEY).
export async function cfgKey(env: Env): Promise<CryptoKey> {
  if (!env.CONFIG_KEY) fail(500, 'Le secret CONFIG_KEY n\'est pas configuré.');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.CONFIG_KEY));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export const b64 = (u: Uint8Array): string => btoa(String.fromCharCode(...u));
export const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function encrypt(env: Env, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cfgKey(env), new TextEncoder().encode(text)));
  return b64(iv) + '.' + b64(ct);
}
export async function decrypt(env: Env, blob: string): Promise<string> {
  const [iv, ct] = blob.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await cfgKey(env), unb64(ct)));
}
// Valide « Nom <adresse> » ou « adresse » ; retourne l'adresse d'envoi complète.
export function mailFrom(raw: unknown, fallbackName?: string | null): string {
  const s = String(raw || '').trim();
  const m = s.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+\.[^<>\s]+)\s*>$/) || s.match(/^()([^<>\s]+@[^<>\s]+\.[^<>\s]+)$/);
  if (!m) return fail(400, 'L\'adresse d\'envoi doit ressembler à « Nom <repas@mondomaine.ca> »');
  const name = (m[1] || fallbackName || 'Potluck').replace(/["<>]/g, '').slice(0, 60);
  return `${name} <${m[2].toLowerCase()}>`;
}
export function checkResendKey(raw: unknown): string {
  const k = String(raw || '').trim();
  if (!/^re_[A-Za-z0-9_]{10,}$/.test(k)) fail(400, 'La clé Resend commence par « re_ ». Copie-la depuis resend.com → API Keys.');
  return k;
}
// L'expéditeur d'un groupe : sa propre clé, sinon celle de l'app s'il y a droit, sinon rien.
export async function senderOf(env: Env, g: GroupRow, app?: string): Promise<Sender | null> {
  if (g.mail_key) return { key: await decrypt(env, g.mail_key), from: g.mail_from, own: true, group: g.id };
  if (g.platform_mail && env.RESEND_API_KEY)
    return { key: env.RESEND_API_KEY, from: (env.MAIL_FROM || 'Potluck <potluck@descaps.ca>').replace(/^[^<]*</, `"${g.name.replace(/["\\<>]/g, '')}" <`), group: g.id };
  if (g.platform_mail && env.DEV === '1') return { simulated: true, group: g.id };
  return null;
}
// Le nom affiché de l'expéditeur (« Famille X <repas@…> » → « Famille X »). Le bandeau du courriel
// reprend ce nom : un expéditeur qui ne correspond pas au contenu fait classer en indésirables (Outlook).
export const senderName = (sender: Sender | null, fallback: string): string => ((sender && sender.from || '').match(/^\s*"?([^"<]*?)"?\s*</) || [])[1] || fallback;
// replyTo : les réponses vont à une vraie personne (ex. l'organisateur qui invite), car l'adresse d'envoi ne reçoit rien.
export async function sendMail(env: Env, sender: Sender | null, to: string, subject: string, html: string, text: string, replyTo?: string): Promise<{ simulated?: boolean }> {
  if (!sender) fail(400, 'Ce groupe n\'a pas d\'envoi de courriels configuré. Un organisateur peut l\'ajouter dans Organiser → Courriels.');
  if (sender.simulated || (env.DEV === '1' && sender.key === 'simule')) {
    console.log(`[courriel simulé] de ${sender.from || 'Potluck'} à ${to}${replyTo ? ` (réponse à ${replyTo})` : ''} : ${subject}\n${text}`); return { simulated: true };
  }
  // Garde-fou : la clé de l'app reste sous le palier gratuit de Resend.
  if (!sender.own) await throttle(env, 'day:app', LIMITS.perDay, DAY, 'Trop de courriels envoyés aujourd\'hui. Réessaie demain.');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${sender.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: sender.from, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) })
  });
  if (!r.ok) {
    const detail = await r.text();
    console.log('Resend', r.status, detail);
    let msg = '';
    try { msg = (JSON.parse(detail) as { message?: string }).message || ''; } catch {}
    fail(422, sender.own
      ? `Resend a refusé le courriel${msg ? ' : ' + msg : ''}. Vérifie la clé et que le domaine de l'adresse d'envoi est vérifié chez Resend.`
      : 'Le courriel n\'a pas pu être envoyé. Réessaie dans un moment.');
  }
  return {};
}
// Compteur à fenêtre fixe ; lève une erreur 429 au-delà de la limite.
export async function throttle(env: Env, key: string, limit: number, windowMs: number, msg: string): Promise<void> {
  const t = Date.now();
  const row = await env.DB.prepare('SELECT n, start FROM throttle WHERE key=?').bind(key).first<Pick<ThrottleRow, 'n' | 'start'>>();
  if (row && row.start > t - windowMs) {
    if (row.n >= limit) fail(429, msg);
    await env.DB.prepare('UPDATE throttle SET n=n+1 WHERE key=?').bind(key).run();
  } else {
    await env.DB.prepare('INSERT INTO throttle (key,n,start) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET n=1, start=excluded.start').bind(key, t).run();
  }
}
