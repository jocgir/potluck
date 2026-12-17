// @ts-nocheck -- typed module by module in #4, step 5.
// DOM helpers, local storage, toasts, dates and small text helpers.

// ---------- outils ----------
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('pl:' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('pl:' + k, JSON.stringify(v)) };
export let toastT;
export function toast(msg, err) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, err ? 5000 : 2600);
}
export const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const shortDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const ago = iso => {
  if (!iso) return 'jamais';
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (d < 1) return 'aujourd\'hui'; if (d < 2) return 'hier'; if (d < 30) return `il y a ${Math.floor(d)} jours`;
  return new Date(iso).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const COLORS = ['#a3132b', '#1f5f3f', '#b7791f', '#6b3fa0', '#1c6e8c', '#b5476b', '#4d6b1f', '#8c4a1c'];
export const colorOf = s => COLORS[[...String(s)].reduce((a, c) => a + c.codePointAt(0), 0) % COLORS.length];
export const initial = n => (n || '?').trim().charAt(0).toUpperCase();
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
export const pick = a => a[Math.floor(Math.random() * a.length)];
