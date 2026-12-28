// Entry point: loads every module (in the order of the old single file), then starts the app.
import './i18n.ts';
import { $ } from './dom.ts';
import './api.ts';
import './people.ts';
import './audience.ts';
import './presence.ts';
import './diet.ts';
import './dishes.ts';
import './themes.ts';
import './state.ts';
import './avatar.ts';
import { showLogin, returnTo, goBack } from './login.ts';
import { start } from './nav.ts';
import { reopenAccount } from './account.ts';
import './home.ts';
import './create.ts';
import './profile.ts';
import './menu.ts';
import './print.ts';
import './bring.ts';
import './who.ts';
import './history.ts';
import './organize.ts';
import { startPwa } from 'descaps-common/ui/pwa';
import { bindAppSwitchers } from 'descaps-common/ui/apps';
import { bindHeaderEnds } from 'descaps-common/ui/header-end';
import { choice, setLang } from './i18n.ts';

// Installable: the service worker (dist/sw.js), the « new version » bar, the manifest in the page's language (a
// language change reloads the page, so this choice holds).
startPwa({ lang: choice, name: 'Potluck', classes: { button: 'btn sm', secondary: 'btn ghost sm' } });

// The logo, on the sign-in page and in the header, opens the other apps of descaps.ca (nav.ts draws it).
bindAppSwitchers();
// The header's end (nav.ts) and the language menus of the sign-in page and of « My account ».
bindHeaderEnds(l => setLang(l));

// Sent by another app to log in: if that is already done, go straight back.
if (returnTo)
  fetch('/api/me').then(
    r => (r.ok ? goBack() : showLogin()),
    () => showLogin(),
  );
// After a language change made in the account dialog, it opens again.
else
  start(true)
    .then(reopenAccount)
    .catch(() => showLogin());

// A "Close" button (data-close) closes its dialog; the shared link selects itself when clicked.
document.addEventListener('click', e => {
  const b = (e.target as Element).closest('[data-close]');
  if (b) b.closest('dialog')?.close();
});
$<HTMLInputElement>('#linkUrl').onclick = e => (e.target as HTMLInputElement).select();
