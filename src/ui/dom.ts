// DOM helpers, local storage, toasts, dates and small text helpers.
import { L, locale } from './i18n.ts';

// ---------- helpers ----------
/** The first element matching a selector. The callers expect it to exist; check with `if` where it may not. */
export const $ = <E extends Element = HTMLElement>(s: string, el: ParentNode = document): E => el.querySelector(s) as E;
export const $$ = <E extends Element = HTMLElement>(s: string, el: ParentNode = document): E[] => [...el.querySelectorAll<E>(s)];
/** Escapes text for HTML (element content and quoted attributes). */
export const h = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
/** localStorage, as JSON, under the 'pl:' prefix. */
export const store = {
  get: <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem('pl:' + k) as string) ?? d; } catch { return d; } },
  set: (k: string, v: unknown): void => localStorage.setItem('pl:' + k, JSON.stringify(v))
};
export let toastT: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, err?: boolean): void {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, err ? 5000 : 2600);
}
export const fmtDate = (d: string | null | undefined): string => d ? new Date(d + 'T12:00:00').toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const shortDate = (d: string | null | undefined): string => d ? new Date(d + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const ago = (iso: string | null | undefined): string => {
  if (!iso) return L.dates.never;
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (d < 1) return L.dates.today; if (d < 2) return L.dates.yesterday; if (d < 30) return L.dates.daysAgo(Math.floor(d));
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
};
/** The exact date and time of a login: "mer. 17 déc. à 14 h 32" or "Wed, Dec 17 at 14:32", with the year if it is not this one. */
export const lastSeen = (iso: string): string => {
  const d = new Date(iso), y = d.getFullYear() !== new Date().getFullYear();
  const day = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
  return L.dates.at(day, d.getHours(), String(d.getMinutes()).padStart(2, '0'));
};
export const COLORS = ['#a3132b', '#1f5f3f', '#b7791f', '#6b3fa0', '#1c6e8c', '#b5476b', '#4d6b1f', '#8c4a1c'];
export const colorOf = (s: unknown): string => COLORS[[...String(s)].reduce((a, c) => a + (c.codePointAt(0) as number), 0) % COLORS.length];
export const initial = (n: string | null | undefined): string => (n || '?').trim().charAt(0).toUpperCase();
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
