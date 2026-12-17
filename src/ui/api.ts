// @ts-nocheck -- typed module by module in #4, step 5.
// Calls to the API: with the session (api) and without (post).
import { toast } from './dom.ts';
import { showLogin } from './login.ts';

export async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
  if (init.method !== 'GET') { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(opts.body || {}); }
  const r = await fetch('/api/' + path, init);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && data.login) { showLogin(); const e = new Error(data.error); e.status = 401; throw e; }
  if (!r.ok) { const e = new Error(data.error || 'Erreur'); e.status = r.status; throw e; }
  return data;
}
export const fail = e => { if (e.status !== 401) toast(e.message || 'Erreur', true); };
// Appel sans session (création de groupe) : les erreurs restent sur la page.
export async function post(path, body) {
  const r = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Erreur');
  return d;
}
