// View: Organiser (members, mail, group, meal, families, categories).
import type { AddMemberResponse, Diet, IdResponse, MeResponse, RemoveMemberResponse, SentResponse, StateGroup, TokenResponse } from '../../shared/api.ts';
import type { Audience } from '../../shared/audience.ts';
import { $, $$, ago, h, lastSeen, store, toast } from './dom.ts';
import { api, fail } from './api.ts';
import { activeMembers, byName, editList, namePills, personBoxes } from './people.ts';
import { audienceEditor, bindAudience } from './audience.ts';
import { dietEditor, readDiet } from './diet.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { cur, go, load, loginStatus, M, S, viaParents, type Member } from './state.ts';
import { av, avatarEditor, bindAvatar, readAvatar } from './avatar.ts';
import { render } from './nav.ts';
import { RESEND_HELP } from './create.ts';
import { linkUrl, showLink } from './profile.ts';

/** A category or family being edited: `id` is null until saved. */
interface CatDraft {
  id: string | null;
  name: string;
  emoji: string | null;
}
interface FamDraft {
  id: string | null;
  name: string;
  members: string[];
}
type MailInfo = Partial<NonNullable<StateGroup['mail']>>;

export let memberFilter = 'all';
// ---------- vue : organiser ----------
export let catDraft: CatDraft[] = [];
export function viewAdmin(): void {
  const st = cur(), ev = st.event, admin = st.me.admin;
  const members = st.members.filter(p => p.active).sort(byName);
  const former = st.members.filter(p => !p.active).sort(byName);
  catDraft = st.categories.map(c => ({ ...c }));
  $('#main').innerHTML = `
    <h1>${admin ? 'Organiser' : 'Ce repas'}</h1>
    <div class="${admin ? 'grid2' : 'narrow'}" style="margin-top:16px">
      ${admin ? `<div class="stack">
        <section class="card">
          <div class="spread"><h2>Membres</h2><button class="btn sm" id="addMember">＋ Inviter quelqu'un</button></div>
          ${(() => { const n = notYet().length; return st.group.canMail && n ? `<button class="btn ghost sm" id="inviteAll" style="margin-top:8px">✉️ Inviter tous ceux qui ne sont pas encore venus (${n})</button>` : ''; })()}
          <p class="small muted" style="margin:6px 0 10px">Seuls les membres actifs voient ce groupe. Avec 🔗, copie le lien personnel d'un membre et envoie-le-lui comme tu veux (texto, Messenger…) : il le connecte sans courriel.${st.group.canMail ? ' Avec ✉️, l\'invitation part par courriel.' : ''}</p>
          ${(() => {
            const n = (k: string) => members.filter(p => loginStatus(p) === k).length;
            const opts = ([['all', 'Tous', members.length], ['in', 'Connectés', n('in')], ['out', 'Pas encore', n('out')], ['parents', 'Via leurs parents', n('parents')]] as [string, string, number][])
              .filter(([k, , c]) => k === 'all' || k === 'in' || c);
            if (!opts.some(o => o[0] === memberFilter)) memberFilter = 'all';
            return `<div class="catPick" id="memberFilter" style="margin-bottom:10px">${opts.map(([k, l, c]) => `<label><input type="radio" name="memberFilter" value="${k}"${memberFilter === k ? ' checked' : ''}><span>${l} (${c})</span></label>`).join('')}</div>`;
          })()}
          <div style="overflow-x:auto"><table class="t">
            <thead><tr><th>Nom</th><th>Connexion</th><th></th></tr></thead>
            <tbody>${members.map(p => `<tr data-login="${loginStatus(p)}"${memberFilter === 'all' || loginStatus(p) === memberFilter ? '' : ' hidden'}>
              <td>${av(p, 26)}<b>${h(p.full)}</b> ${p.admin ? '<span class="pill gold">organisateur</span>' : ''}
                <div class="small muted">${p.email ? h(p.email) : p.parents.length ? `géré par ${h(p.parents.map(x => M(x)?.name.split(' ')[0]).filter(Boolean).join(', '))}` : 'sans courriel'}</div>${p.partner && M(p.partner) ? `<div class="small muted">💞 ${h(M(p.partner)!.name.split(' ')[0])}</div>` : ''}</td>
              <td class="small">${!p.active ? '—' : p.lastSeen && (p.linked || p.email) ? `<span title="Dernière connexion, à Potluck ou à Pigeon">✅ ${lastSeen(p.lastSeen)}</span>` : p.linkPending ? '🔗 lien pas encore ouvert' : p.invited ? `✉️ invité ${ago(p.invited)}` : viaParents(p) ? '<span class="muted">via ses parents</span>' : '<span class="muted">pas encore invité</span>'}</td>
              <td style="white-space:nowrap;text-align:right">
                ${p.active && !viaParents(p) ? `<button class="btn ghost sm" data-link="${h(p.id)}" title="Lien personnel à lui envoyer">🔗</button>` : ''}
                ${p.email && p.active && st.group.canMail ? `<button class="btn ghost sm" data-invite="${h(p.id)}" title="Envoyer l'invitation par courriel">✉️</button>` : ''}
                <button class="btn ghost sm" data-member="${h(p.id)}" title="Modifier">✏️</button>
                ${p.id !== st.me.id ? `<button class="btn ghost sm" data-remove="${h(p.id)}" title="Retirer">🗑️</button>` : ''}
              </td></tr>`).join('')}</tbody>
          </table></div>
          ${former.length ? `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:800">Anciens membres (${former.length})</summary>
            <p class="small muted" style="margin:6px 0 8px">Ils n'ont pas accès au groupe. Ceux qui ont déjà apporté des plats restent ici pour l'historique des repas passés.</p>
            <table class="t"><tbody>${former.map(p => `<tr style="opacity:.75">
              <td><b>${h(p.full)}</b><div class="small muted">${p.used ? `${p.used} plat${p.used > 1 ? 's' : ''} dans l'historique` : 'aucun plat'}</div></td>
              <td style="white-space:nowrap;text-align:right">
                ${p.memory ? `<span class="small muted">En mémoire</span> <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="0" title="Retirer la mention « en mémoire »">↩︎</button>`
                  : `<button class="btn ghost sm" data-reactivate="${h(p.id)}">Réactiver</button>
                     <button class="btn ghost sm" data-memory="${h(p.id)}" data-on="1" title="En mémoire (personne décédée)">🕊️</button>
                     ${p.used ? '' : `<button class="btn ghost sm" data-remove="${h(p.id)}" title="Supprimer">🗑️</button>`}`}
              </td></tr>`).join('')}</tbody></table></details>` : ''}
        </section>
        <section class="card">
          <h2>Courriels</h2>
          ${mailCard(st.group.mail || {})}
        </section>
        <section class="card">
          <h2>Groupe</h2>
          <form id="groupForm" class="row" style="margin-top:10px;align-items:flex-end">
            <div style="flex:1;min-width:200px"><label class="f" for="gName" style="margin-top:0">Nom du groupe</label><input type="text" id="gName" maxlength="80" value="${h(st.group.name)}" required></div>
            <button class="btn">Renommer</button>
          </form>
        </section>
      </div>` : ''}
      <div class="stack">
        <section class="card">
          <div class="spread"><h2>${admin ? 'Ce repas' : h(ev.title)}</h2>${st.me.canCreate ? '<button type="button" class="btn ghost sm" id="newEvent">＋ Nouveau repas</button>' : ''}</div>
          <form id="eventEdit">
            <label class="f" for="eTitle">Titre</label><input type="text" id="eTitle" maxlength="80" required value="${h(ev.title)}">
            <div class="row" style="align-items:flex-start">
              <div style="flex:1;min-width:150px"><label class="f" for="eDate">Date</label><input type="date" id="eDate" value="${h(ev.date || '')}"></div>
              <div style="flex:2;min-width:180px"><label class="f" for="ePlace">Lieu</label><input type="text" id="ePlace" maxlength="120" value="${h(ev.place || '')}" placeholder="Chez…"></div>
            </div>
            <label class="f">Thème</label>
            <div class="themes" id="eThemes"></div>
            <label class="f" for="eNote">Mot aux invités</label><textarea id="eNote" maxlength="1000" rows="4" placeholder="Ex. : on sera environ 25, apportez vos plats prêts à servir.">${h(ev.note || '')}</textarea>
            ${st.past ? `<div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="ePresTitle">Présents</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="ePresEdit" title="Modifier les présents">✏️</button>
              <span id="ePresActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="ePresOk">✓ Enregistrer</button><button type="button" class="btn ghost sm" id="ePresCancel" title="Annuler">✕</button></span></span></div>
            <div id="ePresView" style="margin-top:6px"></div>
            <div class="catPick" id="ePres" style="margin-top:6px" hidden>${personBoxes('ePresP', activeMembers(), new Set(st.guests.filter(x => st.attendance[x] !== 'non')),
              st.members.filter(p => !p.active).sort(byName), 'Anciens membres et membres en mémoire')}</div>`
            : `<label class="f">Invités</label>${audienceEditor('eAud', ev.audience)}`}
            <label class="chk"><input type="checkbox" id="eConf"${ev.confidential ? ' checked' : ''}> 🤫 Repas confidentiel : seuls les invités le voient (sinon, tout le groupe le voit, sans pouvoir y apporter de plat)</label>
            <div class="spread" style="margin-top:14px"><label class="f" style="margin:0" id="eOwnersTitle">Organisateurs de ce repas</label>
              <span class="row" style="gap:6px"><button type="button" class="btn ghost sm" id="eOwnersEdit" title="Modifier les organisateurs">✏️</button>
              <span id="eOwnersActs" class="row" style="gap:6px" hidden><button type="button" class="btn sm" id="eOwnersOk">✓ Enregistrer</button><button type="button" class="btn ghost sm" id="eOwnersCancel" title="Annuler">✕</button></span></span></div>
            <div id="eOwnersView" style="margin-top:6px"></div>
            <div class="catPick" id="eOwners" style="margin-top:6px" hidden>${personBoxes('eOwner', st.members.filter(p => p.canOwn).sort(byName), new Set(ev.owners))}</div>
            <p class="small muted" style="margin:4px 0 0">Ils peuvent modifier ce repas, ses invités et les plats de chacun, et l'annoncer.${admin ? '' : ' Les organisateurs du groupe le peuvent aussi.'}</p>
            <label class="chk"><input type="checkbox" id="eLocked"${ev.locked ? ' checked' : ''}> Verrouiller le menu (seuls les organisateurs peuvent le modifier)</label>
            <div class="row" style="margin-top:16px"><button class="btn">Enregistrer</button>${st.group.canMail ? `<button type="button" class="btn ghost" id="announce">📣 Annoncer aux invités</button>${!st.past ? `<button type="button" class="btn ghost" id="remind" title="Courriel : le menu prend forme, venez donner votre avis sur les plats (et répondre ou proposer un plat si ce n'est pas fait)">📬 Rappel : venez voir le menu</button>` : ''}` : ''}${st.events.length > 1 ? `<button type="button" class="btn danger" id="delEvent">Supprimer ce repas</button>` : ''}</div>
          </form>
        </section>
        ${admin ? `<section class="card">
          <h2>Familles</h2>
          <p class="small muted" style="margin:6px 0 0">Pour inviter seulement une partie du groupe à un repas (ex. « Famille Tremblay »). Une personne peut faire partie de plusieurs familles.</p>
          <div id="famList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="famAdd">＋ Ajouter une famille</button></div>
        </section>
        <section class="card">
          <h2>Catégories de plats</h2>
          <p class="small muted" style="margin:6px 0 0">Communes à tous les repas du groupe.</p>
          <div id="catList"></div>
          <div class="row" style="margin-top:14px"><button type="button" class="btn ghost sm" id="catAdd">＋ Ajouter</button><button type="button" class="btn sm" id="catSave">Enregistrer les catégories</button></div>
        </section>` : ''}
      </div>
    </div>`;
  themePicker($('#eThemes'), 'etheme', ev.theme);
  const theme = () => $<HTMLSelectElement>('#eThemes select').value;
  $('#eThemes select').onchange = () => applyTheme(theme());
  const reload = async (id: string | null = ev.id) => { await load(id); store.set('ev:' + S.gid, cur().event.id); render(); };
  const readAud = st.past ? () => undefined : bindAudience('eAud', ev.audience);
  // Présents (repas passé) et organisateurs : comme les familles, ✏️ ouvre les cases, « ✓ Enregistrer » enregistre, ✕ annule.
  if (st.past) editList('ePres', ids => api(`groups/${S.gid}/events/${ev.id}/presents`, { method: 'PUT', body: { ids } }), 'Présents enregistrés', () => {
    const here = cur().guests.filter(x => cur().attendance[x] !== 'non');
    $('#ePresTitle').textContent = `Présents (${here.length})`;
    return namePills(here.map(M), 'Personne pour l\'instant');
  });
  editList('eOwners', owners => api(`groups/${S.gid}/events/${ev.id}/owners`, { method: 'PUT', body: { owners } }), 'Organisateurs enregistrés',
    () => namePills(cur().event.owners.map(M), 'Aucun : les organisateurs du groupe s\'en occupent.'));
  if (admin) {
  drawCats();
  bindMail();
  famOpen = null; drawFams();
  $('#famAdd').onclick = () => { famOpen = null; drawFams(); famDraft.push({ id: null, name: '', members: [] }); famOpen = famDraft.length - 1; drawFams(); $('#famList input[data-k=name]').focus(); };
  famSave = async (msg: string) => {
    try { await api(`groups/${S.gid}/families`, { method: 'PUT', body: { families: famDraft } }); famOpen = null; await reload(); toast(msg); } catch (e) { fail(e); }
  };
  }
  const mailOut = (id: string, kind: string, what: string, icon: string) => { if ($('#' + id)) $('#' + id).onclick = async () => {
    const n = st.guests.filter(id => M(id)?.canLogin && M(id)?.active && st.attendance[id] !== 'non').length;
    if (!n) return toast('Aucun invité avec un courriel à prévenir', true);
    if (!confirm(`Envoyer ${what} de « ${ev.title} » par courriel à ${n} invité${n > 1 ? 's' : ''} ?\n\nCeux qui ont répondu « Absent » ne ${kind ? 'le' : 'la'} recevront pas.`)) return;
    const b = $<HTMLButtonElement>('#' + id), label = b.textContent; b.disabled = true; b.textContent = `${icon} Envoi en cours…`;
    try {
      const r = await api<SentResponse>(`groups/${S.gid}/events/${ev.id}/annoncer`, { method: 'POST', body: { kind } });
      toast(r.failed.length ? `${r.sent.length} envoyé(s). Échec pour : ${r.failed.join(', ')}` : `${kind ? 'Rappel envoyé' : 'Annonce envoyée'} à ${r.sent.length} invité${r.sent.length > 1 ? 's' : ''} ${icon}`, !!r.failed.length);
    } catch (e) { fail(e); }
    b.disabled = false; b.textContent = label;
  }; };
  mailOut('announce', '', "l'annonce", '📣');
  mailOut('remind', 'rappel', 'le rappel', '📬');
  if (admin) {
  $('#addMember').onclick = () => openMember(null);
  // Filtering hides rows in place, so unsaved edits elsewhere on the page are kept.
  $$<HTMLInputElement>('input[name=memberFilter]').forEach(i => i.onchange = () => {
    memberFilter = i.value;
    $$('tr[data-login]').forEach(tr => tr.hidden = memberFilter !== 'all' && tr.dataset.login !== memberFilter);
  });
  $$('[data-member]').forEach(b => b.onclick = () => openMember(M(b.dataset.member)));
  $$('[data-link]').forEach(b => b.onclick = () => memberLink(M(b.dataset.link)!));
  if ($('#inviteAll')) $('#inviteAll').onclick = async () => {
    const list = notYet();
    const again = list.filter(p => p.invited).length;
    if (!confirm(`Envoyer l'invitation par courriel à ${list.length} personne${list.length > 1 ? 's' : ''} ?\n\n${list.map(p => p.name).join(', ')}${again ? `\n\n(${again} avai${again > 1 ? 'ent' : 't'} déjà reçu une invitation : elle${again > 1 ? 's' : ''} la recevr${again > 1 ? 'ont' : 'a'} de nouveau.)` : ''}`)) return;
    const b = $<HTMLButtonElement>('#inviteAll'); b.disabled = true; b.textContent = `✉️ Envoi en cours… (${list.length})`;
    try {
      const r = await api<SentResponse>(`groups/${S.gid}/members/inviter-tous`, { method: 'POST' });
      toast(r.failed.length ? `${r.sent.length} invitation(s) envoyée(s). Échec pour : ${r.failed.join(', ')}` : `${r.sent.length} invitation${r.sent.length > 1 ? 's' : ''} envoyée${r.sent.length > 1 ? 's' : ''} ✉️`, !!r.failed.length);
      await reload();
    } catch (e) { fail(e); b.disabled = false; }
  };
  $$<HTMLButtonElement>('[data-invite]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.invite)!;
    if (!confirm(`Envoyer l'invitation à ${p.name} (${p.email}) ?`)) return;
    b.disabled = true;
    try { await api(`groups/${S.gid}/members/${p.id}/invite`, { method: 'POST' }); toast(`Invitation envoyée à ${p.name}`); await reload(); } catch (e) { fail(e); b.disabled = false; }
  });
  $$('[data-remove]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.remove)!;
    if (!confirm(p.used ? `Retirer ${p.name} du groupe ?\n\n${p.name} n'y aura plus accès. Ses plats restent dans l'historique, et sa fiche passe dans « Anciens membres ».` : `Supprimer ${p.name} du groupe ?`)) return;
    try { const r = await api<RemoveMemberResponse>(`groups/${S.gid}/members/${p.id}`, { method: 'DELETE' }); toast(r.kept ? `${p.name} est retiré : déplacé dans « Anciens membres »` : `${p.name} est supprimé`); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-memory]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.memory)!, on = b.dataset.on === '1';
    const name = p.full.replace(/ 🕊️$/, '');
    if (!confirm(on ? `Garder ${name} en mémoire ?\n\nUne colombe 🕊️ s'affichera à côté de son nom dans les repas passés, et on ne pourra plus l'inviter par erreur.` : `Retirer la mention « en mémoire » pour ${name} ?`)) return;
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { name, memory: on } }); await reload(); } catch (e) { fail(e); }
  });
  $$('[data-reactivate]').forEach(b => b.onclick = async () => {
    const p = M(b.dataset.reactivate)!;
    try { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body: { active: true } }); toast(`${p.name} est de retour dans le groupe`); await reload(); } catch (e) { fail(e); }
  });
  $('#groupForm').onsubmit = async e => {
    e.preventDefault();
    try { await api(`groups/${S.gid}`, { method: 'PUT', body: { name: $<HTMLInputElement>('#gName').value } }); S.me = await api<MeResponse>('me'); await reload(); toast('Groupe renommé'); } catch (err) { fail(err); }
  };
  }
  $('#eventEdit').onsubmit = async e => {
    e.preventDefault();
    try {
      await api(`groups/${S.gid}/events/${ev.id}`, { method: 'PUT', body: { title: $<HTMLInputElement>('#eTitle').value, date: $<HTMLInputElement>('#eDate').value, place: $<HTMLInputElement>('#ePlace').value, note: $<HTMLTextAreaElement>('#eNote').value, theme: theme(), locked: $<HTMLInputElement>('#eLocked').checked, confidential: $<HTMLInputElement>('#eConf').checked, audience: readAud() } });
      await reload(); toast('Enregistré');
    } catch (err) { fail(err); }
  };
  if ($('#delEvent')) $('#delEvent').onclick = async () => {
    if (!confirm(`Supprimer « ${ev.title} » et ses ${st.dishes.length} plat(s) ? C'est définitif.`)) return;
    try { await api(`groups/${S.gid}/events/${ev.id}`, { method: 'DELETE' }); store.set('ev:' + S.gid, null); await reload(null); toast('Repas supprimé'); } catch (e) { fail(e); }
  };
  if ($('#newEvent')) $('#newEvent').onclick = openNewEvent;
  if (admin) {
  $('#catAdd').onclick = () => { catDraft.push({ id: null, name: '', emoji: '' }); drawCats(); $$('#catList input[data-k=name]').pop()!.focus(); };
  $('#catSave').onclick = async () => {
    try { await api(`groups/${S.gid}/categories`, { method: 'PUT', body: { categories: catDraft } }); await reload(); toast('Catégories enregistrées'); } catch (e) { fail(e); }
  };
  }
}
// Nouveau repas : depuis Organiser, le sélecteur de repas ou l'accueil. Propose la suite logique
// (« Réveillon 2026 » → « Réveillon 2027 », même thème) ; l'auteur en devient l'organisateur.
export function openNewEvent(): void {
  const ev = cur().event, m = ev.title.match(/(.*?)(\d{4})(.*)/);
  $<HTMLInputElement>('#nTitle').value = m ? `${m[1]}${+m[2] + 1}${m[3]}` : '';
  $<HTMLInputElement>('#nDate').value = ev.date && m ? ev.date.replace(/^\d{4}/, String(+ev.date.slice(0, 4) + 1)) : '';
  themePicker($('#nThemes'), 'ntheme', ev.theme);
  const aud = cur().me.manage ? ev.audience : null;
  $('#nAud').innerHTML = audienceEditor('nA', aud);
  readNew = bindAudience('nA', aud);
  $<HTMLInputElement>('#nConf').checked = false;
  $<HTMLDialogElement>('#eventDlg').showModal(); $('#nTitle').focus();
}
$('#eventForm').onsubmit = async e => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== 'ok') return;
  e.preventDefault();
  try {
    const r = await api<IdResponse>(`groups/${S.gid}/events`, { method: 'POST', body: { title: $<HTMLInputElement>('#nTitle').value, date: $<HTMLInputElement>('#nDate').value, theme: $<HTMLSelectElement>('#nThemes select').value, audience: readNew(), confidential: $<HTMLInputElement>('#nConf').checked } });
    $<HTMLDialogElement>('#eventDlg').close(); await load(r.id); store.set('ev:' + S.gid, r.id);
    location.hash = go('organiser'); render(); toast('Repas créé 🎉 Tu en es l\'organisateur.');
  } catch (err) { fail(err); }
};
export let famDraft: FamDraft[] = [], famOpen: number | null = null, famSave = async (_msg: string): Promise<void> => {}, readNew: () => Audience | null = () => null;
// Familles : on voit seulement leurs membres ; ✏️ ouvre une famille (une à la fois), ✓ l'enregistre, ✕ annule.
export function drawFams(): void {
  if (famOpen === null) famDraft = cur().families.map(f => ({ ...f, members: [...f.members] }));
  const people = activeMembers();
  const count = (f: FamDraft) => f.members.filter(id => M(id)?.active).length;
  $('#famList').innerHTML = famDraft.length ? famDraft.map((f, i) => famOpen === i
    ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="row" style="gap:6px"><input type="text" data-k="name" maxlength="40" value="${h(f.name)}" placeholder="Ex. : Famille Gagnon" style="flex:1">
        <button type="button" class="btn sm" id="famOk">✓ Enregistrer</button>
        <button type="button" class="btn ghost sm" id="famCancel" title="Annuler">✕</button></div>
      <div class="catPick" style="margin-top:6px">${personBoxes('famP', people, new Set(f.members))}</div>
      <div class="spread" style="margin-top:6px"><span class="small muted" id="famCount">${count(f)} membre(s)</span>
        ${f.id ? '<button type="button" class="link small" id="famDel" style="color:var(--acc)">🗑️ Supprimer cette famille</button>' : ''}</div></div>`
    : `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <div class="spread"><b>${h(f.name || 'Sans nom')} <span class="small muted">(${count(f)})</span></b>
        <button type="button" class="btn ghost sm" data-famedit="${i}" title="Modifier cette famille">✏️</button></div>
      <div style="margin-top:6px">${namePills(f.members.map(M).filter(p => p?.active), 'Personne pour l\'instant')}</div></div>`).join('')
    : `<p class="muted" style="margin-top:10px">Aucune famille : les repas sont pour tout le groupe.</p>`;
  const f = famOpen === null ? undefined : famDraft[famOpen];
  $$('#famList [data-famedit]').forEach(b => b.onclick = () => { famOpen = null; drawFams(); famOpen = +(b.dataset.famedit as string); drawFams(); });
  if (!f) return;
  // « Enregistrer » seulement s'il y a un changement (et un nom).
  const key = (x: Pick<FamDraft, 'name' | 'members'>) => JSON.stringify([x.name.trim(), [...x.members].sort()]);
  const orig = cur().families.find(x => x.id && x.id === f.id);
  const dirty = () => { $<HTMLButtonElement>('#famOk').disabled = !f.name.trim() || (orig ? key(orig) === key(f) : false); };
  dirty();
  $('#famList input[data-k=name]').oninput = e => { f.name = (e.target as HTMLInputElement).value; dirty(); };
  $$<HTMLInputElement>('#famList input[name=famP]').forEach(i => i.onchange = () => {
    f.members = i.checked ? [...new Set([...f.members, i.value])] : f.members.filter(x => x !== i.value);
    $('#famCount').textContent = `${count(f)} membre(s)`; dirty();
  });
  $('#famOk').onclick = () => famSave(`${f.name || 'Famille'} : enregistrée`);
  $('#famCancel').onclick = () => { famOpen = null; drawFams(); };
  if ($('#famDel')) $('#famDel').onclick = () => {
    if (!confirm(`Supprimer « ${f.name} » ? Les repas réservés à cette famille ne l'utiliseront plus.`)) return;
    famDraft.splice(famOpen as number, 1); famSave('Famille supprimée');
  };
}
export function mailCard(m: MailInfo): string {
  const status = m.own ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">✅ Les courriels partent de <b>${h(m.from)}</b>, avec la clé Resend du groupe.</p>`
    : m.platform ? `<p class="banner" style="background:var(--sec-bg);color:var(--sec);margin-top:10px">✅ Ce groupe utilise l'envoi de courriels de ${h(SKIN.name)}. Tu peux le remplacer par ta propre clé Resend.</p>`
    : `<p class="banner" style="margin-top:10px">🔗 Ce groupe fonctionne avec les liens personnels. Ajoute une clé Resend si tu veux aussi que les membres se connectent avec leur courriel et reçoivent les invitations par courriel.</p>`;
  return `${status}
    <form id="mailForm">
      <label class="f" for="mFrom">Adresse d'envoi</label>
      <input type="text" id="mFrom" maxlength="120" required value="${h(m.from || '')}" placeholder="Famille Tremblay <repas@tremblay.ca>">
      <label class="f" for="mKey">Clé Resend</label>
      <input type="text" id="mKey" autocomplete="off" spellcheck="false" placeholder="${m.own ? 'Enregistrée (laisser vide pour la garder)' : 're_…'}" style="font-family:ui-monospace,monospace">
      ${RESEND_HELP}
      <div class="row" style="margin-top:14px"><button class="btn">Enregistrer et m'envoyer un test</button>${m.own ? `<button type="button" class="btn danger" id="mRemove">Retirer</button>` : ''}</div>
    </form>`;
}
export function bindMail(): void {
  $('#mailForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
    try {
      await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { mailFrom: $<HTMLInputElement>('#mFrom').value, resendKey: $<HTMLInputElement>('#mKey').value } });
      toast('Enregistré : un courriel test vient de partir ✉️'); await load(cur().event.id); render();
    } catch (err) { fail(err); } finally { if (b) b.disabled = false; }
  };
  if ($('#mRemove')) $('#mRemove').onclick = async () => {
    if (!confirm(cur().group.mail?.platform ? 'Retirer la clé du groupe ? Il reviendra à l\'envoi de courriels de l\'app.' : 'Retirer la clé du groupe ? Les membres se connecteront seulement avec leur lien personnel.')) return;
    try { await api(`groups/${S.gid}/mail`, { method: 'PUT', body: { remove: true } }); await load(cur().event.id); render(); toast('Clé retirée'); } catch (e) { fail(e); }
  };
}
export function drawCats(): void {
  $('#catList').innerHTML = catDraft.map((c, i) => `<div class="catRow" data-i="${i}">
    <button type="button" class="grip" aria-label="Déplacer (glisser, ou flèches du clavier)" title="Glisser pour déplacer">⠿</button>
    <input type="text" data-i="${i}" data-k="emoji" value="${h(c.emoji || '')}" maxlength="16" aria-label="Émoji" style="text-align:center">
    <input type="text" data-i="${i}" data-k="name" value="${h(c.name)}" maxlength="40" aria-label="Nom">
    <div class="row" style="gap:4px;flex-wrap:nowrap">
      <button type="button" class="btn ghost sm" data-rm="${i}" aria-label="Supprimer">✕</button>
    </div></div>`).join('');
  $$<HTMLInputElement>('#catList input').forEach(inp => inp.oninput = () => { catDraft[+(inp.dataset.i as string)][inp.dataset.k as 'name' | 'emoji'] = inp.value; });
  sortable($('#catList'), '.catRow', order => { catDraft = order.map(i => catDraft[i]); drawCats(); });
  $$('#catList [data-rm]').forEach(b => b.onclick = () => { catDraft.splice(+(b.dataset.rm as string), 1); drawCats(); });
}
// Glisser-déposer par la poignée ⠿ (souris et tactile) ; au clavier, flèches haut et bas sur la poignée.
// onDrop reçoit le nouvel ordre : la liste des anciens indices (data-i) des lignes.
export function sortable(box: HTMLElement, rowSel: string, onDrop: (order: number[]) => void): void {
  const rows = () => [...box.querySelectorAll<HTMLElement>(rowSel)];
  const done = () => onDrop(rows().map(r => +(r.dataset.i as string)));
  box.querySelectorAll<HTMLElement>('.grip').forEach(g => {
    const row = g.closest<HTMLElement>(rowSel)!;
    g.onkeydown = e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      if (!sib) return;
      e.key === 'ArrowUp' ? box.insertBefore(row, sib) : box.insertBefore(sib, row);
      const at = rows().indexOf(row); done(); rows()[at]?.querySelector<HTMLElement>('.grip')!.focus();
    };
    g.onpointerdown = e => {
      e.preventDefault(); // écoute sur la fenêtre : déplacer la ligne dans la page ferait perdre la capture du pointeur
      const startY = e.clientY, start = row.offsetTop;
      const follow = (ev: PointerEvent) => { row.style.transform = `translateY(${ev.clientY - startY - (row.offsetTop - start)}px)`; };
      row.classList.add('dragging'); document.body.classList.add('sorting');
      const move = (ev: PointerEvent) => {
        // La ligne suit le doigt ; elle change de place quand elle dépasse le milieu d'une voisine.
        follow(ev);
        // Nouvelle place : avant la première voisine dont le milieu est sous le pointeur.
        const others = rows().filter(o => o !== row); if (!others.length) return;
        const next = others.find(o => { const r = o.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
        if (next ? row.nextElementSibling !== next : row !== others.at(-1)?.nextElementSibling) {
          next ? box.insertBefore(row, next) : others.at(-1)!.after(row);
          follow(ev);
        }
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        row.classList.remove('dragging'); row.style.transform = ''; document.body.classList.remove('sorting');
        done();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
  });
}
/** Makes a new personal link for a member and shows it. */
export async function memberLink(p: Member): Promise<void> {
  if (p.linkPending && !confirm(`${p.name} a déjà un lien qui n'a pas encore servi. En créer un nouveau ? L'ancien ne fonctionnera plus.`)) return;
  try {
    const r = await api<TokenResponse>(`groups/${S.gid}/members/${p.id}/link`, { method: 'POST' });
    const mine = p.id === cur().me.id;
    showLink(mine ? 'Mon lien personnel' : `Lien personnel de ${p.name}`,
      mine ? 'Ouvre ce lien sur ton autre appareil. Il ne sert qu\'une fois.'
           : `Envoie ce lien à ${p.name} (texto, Messenger, courriel…). En l'ouvrant, son appareil sera connecté au groupe « ${cur().group.name} ». Il ne sert qu'une fois : au besoin, crées-en un nouveau.`,
      linkUrl('lien', r.token));
    await load(cur().event.id);
    if (S.view === 'organiser') render();
  } catch (e) { fail(e); }
}
// Même règle que le serveur : actifs, avec courriel, jamais connectés.
export const notYet = () => cur().members.filter(p => p.active && p.email && !p.lastSeen && !p.linked);
export let memberEditing: Member | null | undefined = null;
/** The member dialog: edit `p`, or invite someone new without it. */
export function openMember(p?: Member | null): void {
  memberEditing = p;
  $('#memberTitle').textContent = p ? `Modifier ${p.full}` : 'Inviter quelqu\'un';
  $<HTMLInputElement>('#pName').value = (p?.full || '').replace(/ 🕊️$/, ''); $<HTMLInputElement>('#pEmail').value = p?.email || '';
  $<HTMLInputElement>('#pAdmin').checked = !!p?.admin; $<HTMLInputElement>('#pActive').checked = p ? p.active : true;
  $('#pActiveRow').hidden = !p; $('#pSendRow').hidden = !!p || !cur().group.canMail; $<HTMLInputElement>('#pSend').checked = cur().group.canMail;
  const dietHere = !!p && !p.email && !p.linked;
  $('#pAvBox').hidden = !p; $('#pAv').innerHTML = p ? avatarEditor('pAvIn', p) : ''; if (p) bindAvatar('pAvIn', p);
  $('#pDietBox').hidden = !dietHere; $('#pDiet').innerHTML = dietHere && p ? dietEditor('pDietIn', p.diet) : '';
  $('#pPartnerBox').hidden = !p;
  $('#pPartner').innerHTML = p ? `<option value="">Aucun</option>` + cur().members.filter(q => q.id !== p.id && (q.active || q.id === p.partner)).sort(byName)
    .map(q => `<option value="${h(q.id)}"${q.id === p.partner ? ' selected' : ''}>${h(q.name)}${q.partner && q.partner !== p.id ? ` (conjoint·e de ${h(M(q.partner)?.name.split(' ')[0] || '?')})` : ''}</option>`).join('') : '';
  $('#pParents').innerHTML = dietHere && p ? personBoxes('pParent', cur().members.filter(q => q.active && q.id !== p.id && (q.email || q.linked)).sort(byName), new Set(p.parents)) : '';
  $('#pEmailHint').textContent = cur().group.canMail
    ? 'Avec un courriel, la personne peut se connecter par code et recevoir l\'invitation par courriel. Sans courriel, envoie-lui son lien personnel (🔗).'
    : 'Facultatif : ce groupe n\'envoie pas de courriels. Tu enverras plutôt son lien personnel (🔗).';
  $<HTMLDialogElement>('#memberDlg').showModal(); $('#pName').focus();
}
$('#memberForm').onsubmit = async e => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== 'ok') return;
  e.preventDefault();
  const p = memberEditing;
  const body: { name: string; email: string; admin: boolean; active: boolean; send: boolean; avatar?: string; partner?: string | null; diet?: Diet; parents?: string[] } = { name: $<HTMLInputElement>('#pName').value, email: $<HTMLInputElement>('#pEmail').value.trim(), admin: $<HTMLInputElement>('#pAdmin').checked, active: $<HTMLInputElement>('#pActive').checked, send: $<HTMLInputElement>('#pSend').checked, avatar: p ? readAvatar('pAvIn') : undefined };
  if (p) body.partner = $<HTMLSelectElement>('#pPartner').value || null;
  if (!$('#pDietBox').hidden) { body.diet = readDiet('pDietIn'); body.parents = $$<HTMLInputElement>('input[name=pParent]:checked').map(i => i.value); }
  try {
    if (p) { await api(`groups/${S.gid}/members/${p.id}`, { method: 'PUT', body }); toast('Enregistré'); }
    else {
      const r = await api<AddMemberResponse>(`groups/${S.gid}/members`, { method: 'POST', body });
      $<HTMLDialogElement>('#memberDlg').close(); await load(cur().event.id); render();
      if (r.mailed) toast(`${body.name} est invité, courriel envoyé ✉️`);
      else await memberLink(M(r.id)!);
      return;
    }
    $<HTMLDialogElement>('#memberDlg').close(); await load(cur().event.id);
    if (!cur().me.manage) location.hash = go('menu'); else render();
  } catch (err) { fail(err); }
};
