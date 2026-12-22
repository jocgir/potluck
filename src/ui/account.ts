// The account dialog: « My account », descaps-common's page (addresses, password, language, images, signing out of
// every device), drawn in Potluck's look inside #accountDlg. Its texts are descaps-common's; its server is accountApi,
// mounted on /api/account.
import type { MeResponse } from '../../shared/api.ts';
import { mountAccountPage } from 'descaps-common/ui/account';
import { $, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { S } from './state.ts';
import { choice } from './i18n.ts';
import { showLogin } from './login.ts';
import { drawAccount } from './nav.ts';

// After a language change (its own language menu), the page reloads in the new language: it opens the dialog again.
const REOPEN = 'reopenAccount';
let page: Awaited<ReturnType<typeof mountAccountPage>> | null = null;

export async function openAccount(): Promise<void> {
  const dlg = $<HTMLDialogElement>('#accountDlg');
  page?.destroy();
  page = null;
  try {
    page = await mountAccountPage($('#accPage'), {
      api: '/api/account',
      lang: choice,
      title: false,
      classes: {
        heading: 'acc-h',
        button: 'btn sm',
        secondary: 'btn ghost sm',
        small: 'btn ghost sm',
        label: 'f',
        hint: 'hint',
        error: 'acc-err',
        notice: 'banner',
        tag: 'pill sec',
      },
      // Potluck's API helper: its errors in the person's language, a 401 shows the login screen.
      request: <T>(method: 'GET' | 'POST', url: string, body?: unknown) =>
        api<T, object>(url.replace(/^\/api\//, ''), { method, body: body as object | undefined }),
      notify: (text, error) => toast(text, error),
      // The primary address, the password and « needs an address » are also in the session's view.
      onChange: () => {
        void api<MeResponse>('me').then(
          me => {
            S.me = me;
            drawAccount();
          },
          () => {},
        );
      },
      onSignedOut: () => {
        dlg.close();
        S.me = null;
        S.st = null;
        S.gid = null;
        location.hash = '#/';
        void showLogin();
      },
    });
  } catch (e) {
    fail(e);
    return;
  }
  if (!dlg.open) dlg.showModal();
}
$('#accountDlg').addEventListener('close', () => {
  page?.destroy();
  page = null;
});

// setLang (i18n.ts) announces the reload: if the dialog is open, it opens again in the new language.
window.addEventListener('pl:langreload', () => {
  if ($<HTMLDialogElement>('#accountDlg').open) sessionStorage.setItem(REOPEN, '1');
});
/** Once signed in (S.me), opens the dialog again if it was open when the language changed. */
export function reopenAccount(): void {
  if (!sessionStorage.getItem(REOPEN)) return;
  sessionStorage.removeItem(REOPEN);
  if (S.me) void openAccount();
}
