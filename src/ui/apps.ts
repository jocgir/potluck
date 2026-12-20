// The other apps of descaps.ca that share sign-in (descaps-common/apps): one session, so a link opens them signed in.
// Listed in the "Me" dialog, next to signing out, and quietly at the foot of the sign-in page. Potluck itself is left out.
import { descapsApps } from 'descaps-common/apps';
import { $, h } from './dom.ts';
import { lang, t } from './i18n.ts';

const apps = descapsApps(lang, 'potluck');
const link = (a: typeof apps[number], full: boolean): string =>
  `<a href="${h(a.url)}" data-app="${h(a.id)}" title="${h(a.description)}">${a.icon}<span><b>${h(a.name)}</b>${full ? `<small>${h(a.description)}</small>` : ''}</span></a>`;

$('#meApps').innerHTML = `<h3>${h(t('apps.others'))}</h3>${apps.map(a => link(a, true)).join('')}`;
$('#loginApps').innerHTML = `<h3>${h(t('apps.others'))}</h3><div>${apps.map(a => link(a, false)).join('')}</div>`;
