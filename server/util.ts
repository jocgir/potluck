// Constants and small helpers: responses, errors, ids, cookies, validation.

export const DAY = 86400000;
export const SESSION_DAYS = 180;
export const CODE_MINUTES = 10;
export const COOKIE = 'pl_session';
export const EMOJIS = ['❤️', '🤤', '😍', '🤔', '🙅'];
// 🤔 et 🙅 ne vont pas avec ❤️ 🤤 😍 : en choisir un retire les autres de l'autre camp.
export const DOUBTS = ['🤔', '🙅'];
export const TAGS = ['vege', 'sans-gluten', 'sans-noix', 'sans-lactose', 'epice', 'alcool'];
export const THEMES = ['neutre', 'noel', 'automne', 'ete', 'printemps', 'halloween', 'fete'];
export const LIMITS = { perEmailHour: 6, perIpHour: 15, perDay: 90 }; // perDay : clé de l'app seulement
export const DEFAULT_CATEGORIES: [string, string][] = [
  ['Entrées', '🥗'], ['Plats principaux', '🍲'], ['Accompagnements', '🥔'], ['Salades', '🥬'],
  ['Desserts', '🍰'], ['Boissons', '🥤'], ['Autres', '🧺']
];
export const now = (): string => new Date().toISOString();
export const rid = (n = 12): string => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});
export class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}
export function fail(status: number, msg: string): never { throw new HttpError(status, msg); }
export const clip = (s: unknown, n: number): string | null => (s == null ? null : String(s).trim().slice(0, n)) || null;
// Lien vers une recette : http(s) seulement ; « www.site.com/x » devient https://www.site.com/x.
export function cleanUrl(raw: unknown): string | null {
  let s = clip(raw, 600);
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u: URL; try { u = new URL(s); } catch { return fail(400, 'Le lien de la recette n\'est pas une adresse web valide'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) fail(400, 'Le lien de la recette doit être une adresse web (https://…)');
  return u.href.slice(0, 600);
}
export const normEmail = (e: unknown): string => String(e || '').trim().toLowerCase();
export const validEmail = (e: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;
export const theme = (t: unknown): string => typeof t === 'string' && THEMES.includes(t) ? t : 'neutre';
// RegExp.test converts its argument to a string, so a non-string that prints as a date passes too (unchanged behaviour).
export const validDate = (d: unknown): string | null => d && /^\d{4}-\d{2}-\d{2}$/.test(d as string) ? d as string : null;
export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function sixDigits(): string {
  const max = 4294967296 - (4294967296 % 1000000);
  let x: number;
  do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= max);
  return String(x % 1000000).padStart(6, '0');
}
export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export const sessionCookie = (token: string, maxAge: number): string => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
