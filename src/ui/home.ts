// Home: my meals and my groups.
import type { Status } from '../../shared/api.ts';
import { $, fmtDate, h, shortDate } from './dom.ts';
import { applyTheme, SKIN, THEMES } from './themes.ts';
import { S } from './state.ts';
import { L } from './i18n.ts';
import { chromeHome } from './nav.ts';

// ---------- home: my groups ----------
export function viewHome(): void {
  S.gid = null; S.st = null;
  applyTheme('neutre'); chromeHome();
  const me = S.me!, gs = me.groups, meals = me.meals || [];
  const st: Record<Status, string> = { oui: '✅ ' + L.status.oui, 'peut-etre': '🤔 ' + L.status['peut-etre'], non: '❌ ' + L.status.non };
  $('#main').innerHTML = `
    ${meals.length ? `<h1>${L.home.myMeals}</h1>
    <div class="groups">${meals.map(e => `<a class="gcard" href="#/${h(e.group)}/menu/${h(e.id)}" data-theme="${h(SKIN.theme || e.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || e.theme] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(e.title)}</h3>
          <div class="small" style="margin-top:4px">${e.date ? h(fmtDate(e.date)) : L.home.dateToCome}${gs.length > 1 ? ` · ${h(e.groupName)}` : ''}</div>
          <div class="row small" style="margin-top:8px;gap:6px">${e.owner ? `<span class="pill gold">${L.common.organizer}</span>` : ''}${e.status && st[e.status] ? `<span class="pill">${st[e.status]}</span>` : `<span class="pill sec">${L.home.answer}</span>`}</div>
        </div></a>`).join('')}</div>` : ''}
    <div class="spread" style="margin-top:${meals.length ? 28 : 0}px"><h1>${L.home.myGroups}</h1><a class="btn" href="#/new">${L.home.createGroup}</a></div>
    ${gs.length ? '' : `<div class="card" style="margin-top:16px"><h3>${L.home.noGroupTitle}</h3>
      <p class="muted" style="margin:8px 0 0">${L.home.noGroupHtml(h(me.email || ''))}</p></div>`}
    <div class="groups">
      ${gs.map(g => `<a class="gcard" href="#/${h(g.id)}" data-theme="${h(SKIN.theme || g.latest?.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || g.latest?.theme || ''] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(g.name)}</h3>
          <div class="small" style="margin-top:4px">${g.latest ? `<b>${h(g.latest.title)}</b>${g.latest.date ? ' · ' + h(shortDate(g.latest.date)) : ''}` : ''}</div>
          <div class="row small muted" style="margin-top:8px;gap:6px">${L.common.members(g.members)} ${g.admin ? `<span class="pill gold">${L.common.organizer}</span>` : ''}</div>
        </div></a>`).join('')}
      <a class="gcard gnew" href="#/new"><span>＋<br>${L.home.createGroupCard}</span></a>
    </div>`;
}
