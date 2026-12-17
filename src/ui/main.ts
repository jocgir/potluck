// @ts-nocheck -- typed module by module in #4, step 5.
'use strict';
// Entry point: loads every module (in the order of the old single file), then starts the app.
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
import { showLogin } from './login.ts';
import { start } from './nav.ts';
import './home.ts';
import './create.ts';
import './profile.ts';
import './menu.ts';
import './print.ts';
import './bring.ts';
import './who.ts';
import './history.ts';
import './organize.ts';

start(true).catch(() => showLogin());

// A "Fermer" button (data-close) closes its dialog; the shared link selects itself when clicked.
document.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if (b) b.closest('dialog')?.close(); });
$('#linkUrl').onclick = e => e.target.select();
