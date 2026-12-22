// Home: my meals and my groups.
import type { Status } from '../../shared/api.ts';
import { $, fmtDate, h, shortDate } from './dom.ts';
import { applyTheme, SKIN, THEMES } from './themes.ts';
import { S } from './state.ts';
import { t, tHtml } from './i18n.ts';
import { chromeHome } from './nav.ts';
import { openAccount } from './account.ts';

// ---------- home: my groups ----------
export function viewHome(): void {
  S.gid = null;
  S.st = null;
  applyTheme('neutre');
  chromeHome();
  const me = S.me!,
    gs = me.groups,
    meals = me.meals || [];
  const st: Record<Status, string> = {
    oui: '✅ ' + t('status.oui'),
    'peut-etre': '🤔 ' + t('status.peut-etre'),
    non: '❌ ' + t('status.non'),
  };
  $('#main').innerHTML = `
    ${
      me.needsEmail
        ? `<div class="banner mb-16"><b>${h(t('home.addEmailTitle'))}</b><br>${h(t('home.addEmail'))}
      <div class="row mt-10"><button class="btn sm" type="button" id="addEmailBtn">${h(t('home.addEmailButton'))}</button></div></div>`
        : ''
    }
    ${
      meals.length
        ? `<h1>${t('home.myMeals')}</h1>
    <div class="groups">${meals
      .map(
        e => `<a class="gcard" href="#/${h(e.group)}/menu/${h(e.id)}" data-theme="${h(SKIN.theme || e.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || e.theme] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(e.title)}</h3>
          <div class="small mt-4">${e.date ? h(fmtDate(e.date)) : t('home.dateToCome')}${gs.length > 1 ? ` · ${h(e.groupName)}` : ''}</div>
          <div class="row small gap-6 mt-8">${e.owner ? `<span class="pill gold">${t('common.organizer')}</span>` : ''}${e.status && st[e.status] ? `<span class="pill">${st[e.status]}</span>` : `<span class="pill sec">${t('home.answer')}</span>`}</div>
        </div></a>`,
      )
      .join('')}</div>`
        : ''
    }
    <div class="spread ${meals.length ? 'mt-28' : 'mt-0'}"><h1>${t('home.myGroups')}</h1><a class="btn" href="#/new">${t('home.createGroup')}</a></div>
    ${
      gs.length
        ? ''
        : `<div class="card mt-16"><h3>${t('home.noGroupTitle')}</h3>
      <p class="muted m-0 mt-8">${me.email ? tHtml('home.noGroupEmail', { email: `<b>${h(me.email)}</b>` }) : h(t('home.noGroup'))}</p></div>`
    }
    <div class="groups">
      ${gs
        .map(
          g => `<a class="gcard" href="#/${h(g.id)}" data-theme="${h(SKIN.theme || g.latest?.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || g.latest?.theme || ''] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(g.name)}</h3>
          <div class="small mt-4">${g.latest ? `<b>${h(g.latest.title)}</b>${g.latest.date ? ' · ' + h(shortDate(g.latest.date)) : ''}` : ''}</div>
          <div class="row small muted gap-6 mt-8">${t('common.members', { n: g.members })} ${g.admin ? `<span class="pill gold">${t('common.organizer')}</span>` : ''}</div>
        </div></a>`,
        )
        .join('')}
      <a class="gcard gnew" href="#/new"><span>＋<br>${t('home.createGroupCard')}</span></a>
    </div>`;
  const add = document.getElementById('addEmailBtn');
  if (add) add.onclick = () => void openAccount();
}
