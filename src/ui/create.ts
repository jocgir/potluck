// Creating a group.
import { $, $$, h, store, toast } from './dom.ts';
import type { CodeResponse, IdResponse, MeResponse } from '../../shared/api.ts';
import { api, post } from './api.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { S } from './state.ts';
import { loginEmail, setLoginEmail } from './login.ts';
import { chromeHome } from './nav.ts';
import { L } from './i18n.ts';

// ---------- creating a group ----------
export const RESEND_HELP = L.create.resendHelpHtml;
export function viewCreate(): void {
  S.gid = null; S.st = null;
  chromeHome();
  const myName = S.me?.groups[0]?.member_name || '';
  const year = new Date().getFullYear();
  $('#main').innerHTML = `
    <div class="narrow" style="margin:0 auto">
      <p><a href="#/">${S.me ? L.common.backToGroups : '← ' + L.create.backToLogin}</a></p>
      <h1>${L.create.title}</h1>
      <p class="muted">${L.create.lead}</p>
      <form class="card" id="createForm" style="margin-top:16px">
        <label class="f" for="cName" style="margin-top:0">${L.create.groupName}</label>
        <input type="text" id="cName" maxlength="80" required placeholder="${h(L.create.groupNamePlaceholder)}">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:180px"><label class="f" for="cMe">${L.create.yourName}</label><input type="text" id="cMe" maxlength="60" required value="${h(myName)}" placeholder="${h(L.create.yourNamePlaceholder)}"></div>
          <div style="flex:1;min-width:200px" id="cEmailBox" hidden><label class="f" for="cEmail">${L.create.yourEmail}</label><input type="email" id="cEmail" maxlength="200" value="${h(S.me?.email || loginEmail)}"></div>
        </div>
        <h2 style="margin-top:26px">${L.create.firstMeal}</h2>
        <label class="f" for="cTitle">${L.common.title}</label>
        <input type="text" id="cTitle" maxlength="80" required placeholder="${h(L.create.mealPlaceholder(year))}">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:150px"><label class="f" for="cDate">${L.common.date}</label><input type="date" id="cDate"></div>
          <div style="flex:2;min-width:180px"><label class="f" for="cPlace">${L.common.place}</label><input type="text" id="cPlace" maxlength="120" placeholder="${h(L.common.placePlaceholder)}"></div>
        </div>
        <label class="f">${L.common.theme}</label>
        <div class="themes" id="cThemes"></div>
        <h2 style="margin-top:26px">${L.create.howMembersEnter}</h2>
        <div class="stack" style="margin-top:10px">
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="links" checked style="margin-top:3px"><span>${L.create.linksHtml}<br><span class="small muted" style="font-weight:600">${L.create.linksHint}</span></span></label>
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="resend" style="margin-top:3px"><span>${L.create.resendHtml}<br><span class="small muted" style="font-weight:600">${L.create.resendHintHtml}</span></span></label>
        </div>
        <p class="hint">${L.create.switchLater}</p>
        <div id="cResend" hidden>
        <label class="f" for="cKey">${L.create.resendKey}</label>
        <input type="text" id="cKey" autocomplete="off" spellcheck="false" placeholder="re_…" style="font-family:ui-monospace,monospace">
        <label class="f" for="cFrom">${L.create.sender}</label>
        <input type="text" id="cFrom" maxlength="120" placeholder="${h(L.create.senderPlaceholder)}">
        ${RESEND_HELP}
        <p class="hint">${L.create.codeCheck}</p>
        </div>
        <button class="btn big" style="margin-top:18px" id="cSubmit">${L.create.submit}</button>
      </form>
      <form class="card" id="createCode" style="margin-top:16px" hidden>
        <p style="margin-top:0" id="ccSent"></p>
        <label class="f" for="ccCode">${L.login.code}</label>
        <input type="text" id="ccCode" class="codeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="000000">
        <p id="ccDev" class="hint" hidden></p>
        <div class="row" style="margin-top:14px"><button class="btn big">${L.create.submit}</button><button type="button" class="btn ghost big" id="ccBack">${L.create.change}</button></div>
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
    $('#cSubmit').textContent = r ? L.create.getCode : L.create.submit;
  });
  const done = async (id: string) => {
    S.me = await api<MeResponse>('me');
    toast(L.create.created);
    location.hash = `#/${id}/organize`;
  };
  $('#createForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
    if (mode() === 'links') {
      try {
        const r = await post<IdResponse>('auth/create-group', { name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme() });
        await done(r.id);
      } catch (err) { toast((err as Error).message, true); if (b) b.disabled = false; }
      return;
    }
    try {
      const r = await post<CodeResponse>('auth/create-request', { email: $<HTMLInputElement>('#cEmail').value, name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme(), resendKey: $<HTMLInputElement>('#cKey').value, mailFrom: $<HTMLInputElement>('#cFrom').value });
      $('#ccSent').innerHTML = L.create.codeSentHtml(h($<HTMLInputElement>('#cEmail').value.trim()));
      $('#ccDev').hidden = !r.devCode; $('#ccDev').textContent = r.devCode ? L.login.devCode(r.devCode) : '';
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
