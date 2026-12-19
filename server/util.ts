// Constants and small helpers: responses, errors, ids, cookies, validation.

export const DAY = 86400000;
export const SESSION_DAYS = 180;
export const CODE_MINUTES = 10;
export const COOKIE = 'pl_session';
export const EMOJIS = ['❤️', '🤤', '😍', '🤔', '🙅'];
// 🤔 and 🙅 do not go with ❤️ 🤤 😍: choosing one removes those of the other side.
export const DOUBTS = ['🤔', '🙅'];
// Dish tags and meal themes are stored as these keys (dishes.tags, events.theme): they are data, not text to translate.
export const TAGS = ['vege', 'sans-gluten', 'sans-noix', 'sans-lactose', 'epice', 'alcool'];
export const THEMES = ['neutre', 'noel', 'automne', 'ete', 'printemps', 'halloween', 'fete'];
export const LIMITS = { perEmailHour: 6, perIpHour: 15, perDay: 90 }; // perDay: the app's key only
export const now = (): string => new Date().toISOString();
export const rid = (n = 12): string => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});
// Refusals of the shared group code (descaps-common) carry their own message key; the router answers them like HttpError.
import { Refusal } from '../common/groups/utils.ts';
import { LANG_COOKIE, pickLang, type Lang } from '../shared/i18n.ts';
import { errorText, type ErrorKey, type ErrorParams } from './messages.ts';
export { Refusal };
/** An error to show to the person: an HTTP status and a message key (server/messages.ts), translated by the router. */
export class HttpError extends Error {
  status: number;
  key: ErrorKey;
  params?: object;
  constructor(status: number, key: ErrorKey, params?: object) { super(errorText('fr', key, params)); this.status = status; this.key = key; this.params = params; }
}
export function fail<K extends ErrorKey>(status: number, key: K, ...params: ErrorParams<K>): never { throw new HttpError(status, key, params[0] as object | undefined); }
export const clip = (s: unknown, n: number): string | null => (s == null ? null : String(s).trim().slice(0, n)) || null;
// A link to a recipe: http(s) only; "www.site.com/x" becomes https://www.site.com/x.
export function cleanUrl(raw: unknown): string | null {
  let s = clip(raw, 600);
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u: URL; try { u = new URL(s); } catch { return fail(400, 'recipeUrlInvalid'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) fail(400, 'recipeUrlHttp');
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

// ---------- one login for every app of the domain ----------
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

// ---------- language ----------
/** The language of a request: the `lang` cookie, else Accept-Language, else French. */
export const langOf = (req: Request): Lang => pickLang(readCookie(req, LANG_COOKIE), req.headers.get('accept-language'));
/** The `lang` cookie: readable by the page, and set for the whole domain (when there is one) so Pigeon shares it. */
export const langCookie = (lang: Lang, domain: string | null): string =>
  `${LANG_COOKIE}=${lang}; Path=/; Secure; SameSite=Lax; Max-Age=${400 * 86400}${domain ? `; Domain=${domain}` : ''}`;
