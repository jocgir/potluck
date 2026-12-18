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
export const validDate = (d: unknown): string | null => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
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
/** Every value of a cookie: during the move to a cookie shared by the whole domain, a browser may send two. */
export function readCookies(req: Request, name: string): string[] {
  const out: string[] = [];
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) { const v = decodeURIComponent(part.slice(i + 1).trim()); if (v) out.push(v); }
  }
  return out;
}
export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export const sessionCookie = (token: string, maxAge: number): string => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// ---------- une connexion pour toutes les apps du domaine ----------
// With COOKIE_DOMAIN (e.g. descaps.ca), the session cookie is set for the whole domain, so the other apps
// on it (Pigeon) see who is logged in. Only when the request comes from that domain: elsewhere (pages.dev,
// localhost) the browser would refuse the cookie.
export function cookieDomain(req: Request, domain: string | undefined): string | null {
  const d = (domain || '').replace(/^\./, '').toLowerCase(), host = new URL(req.url).hostname.toLowerCase();
  return d && (host === d || host.endsWith('.' + d)) ? d : null;
}
/** The session cookie for the whole domain, then the old one for this host only, removed. Other cookies stay as they are. */
export function shareCookie(setCookie: string, domain: string): string[] {
  if (!setCookie.startsWith(COOKIE + '=')) return [setCookie];
  return [setCookie + `; Domain=${domain}`, sessionCookie('', 0)];
}
/** Where to go back after logging in for another app: an https address of the domain (or this very site, or localhost in DEV). */
export function safeReturn(raw: string | null, req: Request, domain: string | undefined, dev: boolean): string | null {
  let u: URL; try { u = new URL(raw || ''); } catch { return null; }
  const here = new URL(req.url), d = cookieDomain(req, domain);
  if (u.origin === here.origin) return u.href;
  if (dev && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return u.href;
  return u.protocol === 'https:' && d && (u.hostname === d || u.hostname.endsWith('.' + d)) ? u.href : null;
}
export const redirect = (to: string, cookie?: string): Response =>
  new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });
