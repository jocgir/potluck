// Calls to the API: with the session (api) and without (post). Response types are in shared/api.ts.
import type { ErrorResponse, Ok } from '../../shared/api.ts';
import { toast } from './dom.ts';
import { t } from './i18n.ts';
import { showLogin } from './login.ts';

/** An Error with the HTTP status of the failed call. */
export type ApiError = Error & { status?: number };
const apiError = (msg: string, status: number): ApiError => Object.assign(new Error(msg), { status });

/** A call with the session cookie. A 401 that asks for login shows the login screen.
 *  T is the response, B the body (shared/api.ts): a call that sends a body must name its type, api<Ok, OwnersBody>(…). */
export async function api<T = Ok, B extends object = never>(path: string, opts: { method?: string; body?: NoInfer<B> } = {}): Promise<T> {
  const init: RequestInit & { method: string; headers: Record<string, string> } = {
    method: opts.method || 'GET',
    credentials: 'same-origin',
    headers: {},
  };
  if (init.method !== 'GET') {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(opts.body || {});
  }
  const r = await fetch('/api/' + path, init);
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && (data as ErrorResponse).login) {
    void showLogin();
    throw apiError((data as ErrorResponse).error, 401);
  }
  if (!r.ok) throw apiError((data as ErrorResponse).error || t('common.error'), r.status);
  return data as T;
}
/** Shows the error of a failed call (a 401 already shows the login screen). */
export const fail = (e: unknown): void => {
  const x = e as ApiError;
  if (x.status !== 401) toast(x.message || t('common.error'), true);
};
// A call without a session (creating a group): errors stay on the page. T is the response, B the body.
export async function post<T, B extends object>(path: string, body: NoInfer<B>): Promise<T> {
  const r = await fetch('/api/' + path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d as ErrorResponse).error || t('common.error'));
  return d as T;
}
