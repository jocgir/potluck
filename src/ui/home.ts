// Home: my meals and my groups.
import type { Status } from '../../shared/api.ts';
import { $, fmtDate, h, shortDate } from './dom.ts';
import { applyTheme, SKIN, THEMES } from './themes.ts';
import { S } from './state.ts';
import { chromeHome } from './nav.ts';

// ---------- accueil : mes groupes ----------
export function viewHome(): void {
  S.gid = null; S.st = null;
  applyTheme('neutre'); chromeHome();
  const me = S.me!, gs = me.groups, meals = me.meals || [];
  const st: Record<Status, string> = { oui: '✅ Présent', 'peut-etre': '🤔 Peut-être', non: '❌ Absent' };
  $('#main').innerHTML = `
    ${meals.length ? `<h1>Mes repas</h1>
    <div class="groups">${meals.map(e => `<a class="gcard" href="#/${h(e.group)}/menu/${h(e.id)}" data-theme="${h(SKIN.theme || e.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || e.theme] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(e.title)}</h3>
          <div class="small" style="margin-top:4px">${e.date ? h(fmtDate(e.date)) : 'Date à venir'}${gs.length > 1 ? ` · ${h(e.groupName)}` : ''}</div>
          <div class="row small" style="margin-top:8px;gap:6px">${e.owner ? '<span class="pill gold">organisateur</span>' : ''}${e.status && st[e.status] ? `<span class="pill">${st[e.status]}</span>` : '<span class="pill sec">Réponds !</span>'}</div>
        </div></a>`).join('')}</div>` : ''}
    <div class="spread" style="margin-top:${meals.length ? 28 : 0}px"><h1>Mes groupes</h1><a class="btn" href="#/nouveau">＋ Créer un groupe</a></div>
    ${gs.length ? '' : `<div class="card" style="margin-top:16px"><h3>Tu ne fais encore partie d'aucun groupe</h3>
      <p class="muted" style="margin:8px 0 0">Si quelqu'un t'a invité, ouvre le lien personnel qu'il t'a envoyé${me.email ? `, ou vérifie qu'il a bien utilisé ce courriel : <b>${h(me.email)}</b>` : ''}. Sinon, crée ton propre groupe : une famille, une équipe, des amis…</p></div>`}
    <div class="groups">
      ${gs.map(g => `<a class="gcard" href="#/${h(g.id)}" data-theme="${h(SKIN.theme || g.latest?.theme || 'neutre')}">
        <div class="band">${(THEMES[SKIN.theme || g.latest?.theme || ''] || THEMES.neutre).icon}</div>
        <div class="in"><h3>${h(g.name)}</h3>
          <div class="small" style="margin-top:4px">${g.latest ? `<b>${h(g.latest.title)}</b>${g.latest.date ? ' · ' + h(shortDate(g.latest.date)) : ''}` : ''}</div>
          <div class="row small muted" style="margin-top:8px;gap:6px">${g.members} membre${g.members > 1 ? 's' : ''} ${g.admin ? '<span class="pill gold">organisateur</span>' : ''}</div>
        </div></a>`).join('')}
      <a class="gcard gnew" href="#/nouveau"><span>＋<br>Créer un groupe</span></a>
    </div>`;
}
