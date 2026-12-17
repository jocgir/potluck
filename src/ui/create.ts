// Creating a group.
import { $, $$, h, store, toast } from './dom.ts';
import type { CodeResponse, IdResponse, MeResponse } from '../../shared/api.ts';
import { api, post } from './api.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { S } from './state.ts';
import { loginEmail, setLoginEmail } from './login.ts';
import { chromeHome } from './nav.ts';

// ---------- créer un groupe ----------
export const RESEND_HELP = `
  <details class="small" style="margin-top:10px"><summary style="cursor:pointer;font-weight:800">Comment obtenir une clé Resend (gratuit, 5 minutes)</summary>
    <ol style="margin:8px 0 0;padding-left:20px">
      <li>Crée un compte sur <a href="https://resend.com" target="_blank" rel="noopener">resend.com</a> (gratuit jusqu'à 100 courriels par jour).</li>
      <li><b>Domains → Add domain</b> : ajoute ton domaine (ex. <i>tremblay.ca</i>) et les enregistrements DNS demandés.</li>
      <li><b>API Keys → Create API key</b>, permission <i>Sending access</i>, puis colle-la ici.</li>
      <li>L'adresse d'envoi doit utiliser ce domaine : <i>Famille Tremblay &lt;repas@tremblay.ca&gt;</i>.</li>
    </ol>
    <p class="muted" style="margin:6px 0 0">La clé est chiffrée et ne sert qu'à envoyer les codes de connexion et les invitations de ton groupe.</p>
  </details>`;
export function viewCreate(): void {
  S.gid = null; S.st = null;
  chromeHome();
  const myName = S.me?.groups[0]?.member_name || '';
  const year = new Date().getFullYear();
  $('#main').innerHTML = `
    <div class="narrow" style="margin:0 auto">
      <p><a href="#/">← ${S.me ? 'Mes groupes' : 'Retour à la connexion'}</a></p>
      <h1>Créer un groupe</h1>
      <p class="muted">Un groupe, ce sont les gens qui mangent ensemble : une famille, une équipe, des voisins. Il garde l'historique de tous ses repas, invisible pour les autres groupes.</p>
      <form class="card" id="createForm" style="margin-top:16px">
        <label class="f" for="cName" style="margin-top:0">Nom du groupe</label>
        <input type="text" id="cName" maxlength="80" required placeholder="Ex. : Famille Tremblay, Équipe Marketing, Les voisins">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:180px"><label class="f" for="cMe">Ton nom</label><input type="text" id="cMe" maxlength="60" required value="${h(myName)}" placeholder="Comme les autres te connaissent"></div>
          <div style="flex:1;min-width:200px" id="cEmailBox" hidden><label class="f" for="cEmail">Ton courriel</label><input type="email" id="cEmail" maxlength="200" value="${h(S.me?.email || loginEmail)}"></div>
        </div>
        <h2 style="margin-top:26px">Le premier repas</h2>
        <label class="f" for="cTitle">Titre</label>
        <input type="text" id="cTitle" maxlength="80" required placeholder="Ex. : Réveillon ${year}, Dîner de Noël du bureau, BBQ de l'été">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:150px"><label class="f" for="cDate">Date</label><input type="date" id="cDate"></div>
          <div style="flex:2;min-width:180px"><label class="f" for="cPlace">Lieu</label><input type="text" id="cPlace" maxlength="120" placeholder="Chez…"></div>
        </div>
        <label class="f">Thème</label>
        <div class="themes" id="cThemes"></div>
        <h2 style="margin-top:26px">Comment les membres entrent</h2>
        <div class="stack" style="margin-top:10px">
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="liens" checked style="margin-top:3px"><span><b>Liens personnels</b> <span class="pill sec">le plus simple</span><br><span class="small muted" style="font-weight:600">Tu copies le lien de chaque membre et tu le lui envoies par texto, Messenger ou courriel. Aucune configuration.</span></span></label>
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="resend" style="margin-top:3px"><span><b>Courriels avec ma clé Resend</b><br><span class="small muted" style="font-weight:600">Les membres se connectent avec leur courriel (code à 6 chiffres) et reçoivent les invitations par courriel, envoyées par ton propre compte <a href="https://resend.com" target="_blank" rel="noopener">Resend</a>.</span></span></label>
        </div>
        <p class="hint">Tu pourras passer de l'un à l'autre plus tard, dans Organiser → Courriels. Les liens personnels fonctionnent toujours.</p>
        <div id="cResend" hidden>
        <label class="f" for="cKey">Clé Resend</label>
        <input type="text" id="cKey" autocomplete="off" spellcheck="false" placeholder="re_…" style="font-family:ui-monospace,monospace">
        <label class="f" for="cFrom">Adresse d'envoi</label>
        <input type="text" id="cFrom" maxlength="120" placeholder="Famille Tremblay <repas@tremblay.ca>">
        ${RESEND_HELP}
        <p class="hint">On t'enverra un code avec cette configuration : ça confirme ton courriel et que la clé fonctionne.</p>
        </div>
        <button class="btn big" style="margin-top:18px" id="cSubmit">Créer le groupe</button>
      </form>
      <form class="card" id="createCode" style="margin-top:16px" hidden>
        <p style="margin-top:0">Code envoyé à <b id="ccTo"></b> par ta configuration Resend. Regarde aussi dans tes indésirables.</p>
        <label class="f" for="ccCode">Code à 6 chiffres</label>
        <input type="text" id="ccCode" class="codeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="000000">
        <p id="ccDev" class="hint" hidden></p>
        <div class="row" style="margin-top:14px"><button class="btn big">Créer le groupe</button><button type="button" class="btn ghost big" id="ccBack">Modifier</button></div>
      </form>
    </div>`;
  themePicker($('#cThemes'), 'ctheme', SKIN.theme || 'neutre');
  applyTheme(SKIN.theme || 'neutre');
  const theme = () => $<HTMLSelectElement>('#cThemes select').value;
  $('#cThemes select').onchange = () => applyTheme(theme());
  $('#ccBack').onclick = () => { $('#createCode').hidden = true; $('#createForm').hidden = false; };
  const mode = () => $<HTMLInputElement>('input[name=cmode]:checked').value;
  $$<HTMLInputElement>('input[name=cmode]').forEach(i => i.onchange = () => {
    const r = mode() === 'resend';
    $('#cResend').hidden = !r; $('#cEmailBox').hidden = !r;
    ['#cKey', '#cFrom', '#cEmail'].forEach(id => $<HTMLInputElement>(id).required = r);
    $('#cSubmit').textContent = r ? 'Recevoir mon code' : 'Créer le groupe';
  });
  const done = async (id: string) => {
    S.me = await api<MeResponse>('me');
    toast('Groupe créé 🎉 Ajoute maintenant les autres membres.');
    location.hash = `#/${id}/organiser`;
  };
  $('#createForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
    if (mode() === 'liens') {
      try {
        const r = await post<IdResponse>('auth/create-group', { name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme() });
        await done(r.id);
      } catch (err) { toast((err as Error).message, true); if (b) b.disabled = false; }
      return;
    }
    try {
      const r = await post<CodeResponse>('auth/create-request', { email: $<HTMLInputElement>('#cEmail').value, name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme(), resendKey: $<HTMLInputElement>('#cKey').value, mailFrom: $<HTMLInputElement>('#cFrom').value });
      $('#ccTo').textContent = $<HTMLInputElement>('#cEmail').value.trim();
      $('#ccDev').hidden = !r.devCode; $('#ccDev').textContent = r.devCode ? `Mode local : le code est ${r.devCode}` : '';
      $('#createForm').hidden = true; $('#createCode').hidden = false; $<HTMLInputElement>('#ccCode').value = ''; $('#ccCode').focus();
    } catch (err) { toast((err as Error).message, true); } finally { if (b) b.disabled = false; }
  };
  $('#ccCode').oninput = e => { if ((e.target as HTMLInputElement).value.replace(/\D/g, '').length === 6) $<HTMLFormElement>('#createCode').requestSubmit(); };
  $('#createCode').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await post<IdResponse>('auth/create-verify', { email: $<HTMLInputElement>('#cEmail').value, code: $<HTMLInputElement>('#ccCode').value });
      setLoginEmail($<HTMLInputElement>('#cEmail').value.trim().toLowerCase()); store.set('email', loginEmail);
      await done(r.id);
    } catch (err) { toast((err as Error).message, true); $<HTMLInputElement>('#ccCode').select(); }
  };
}
