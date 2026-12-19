// Creating a group.
import { $, $$, h, store, toast } from './dom.ts';
import type { CodeBody, CodeResponse, CreateRequestBody, IdResponse, MeResponse, NewGroupBody } from '../../shared/api.ts';
import { api, post } from './api.ts';
import { applyTheme, SKIN, themePicker } from './themes.ts';
import { S } from './state.ts';
import { loginEmail, setLoginEmail } from './login.ts';
import { chromeHome } from './nav.ts';
import { t, tHtml } from './i18n.ts';

// ---------- creating a group ----------
/** An example sender address: "Famille Tremblay <repas@tremblay.ca>". */
export const SENDER_EXAMPLE = `${t('create.senderName')} <${t('create.senderAddress')}>`;
const RESEND_LINK = (label: string) => `<a href="https://resend.com" target="_blank" rel="noopener">${label}</a>`;
/** How to get a Resend key, step by step. */
export const RESEND_HELP = `
  <details class="small" style="margin-top:10px"><summary style="cursor:pointer;font-weight:800">${h(t('create.help.summary'))}</summary>
    <ol style="margin:8px 0 0;padding-left:20px">
      <li>${tHtml('create.help.account', { site: RESEND_LINK('resend.com') })}</li>
      <li>${tHtml('create.help.domain', { menu: '<b>Domains → Add domain</b>', domain: '<i>tremblay.ca</i>' })}</li>
      <li>${tHtml('create.help.key', { menu: '<b>API Keys → Create API key</b>', permission: '<i>Sending access</i>' })}</li>
      <li>${tHtml('create.help.sender', { example: `<i>${h(SENDER_EXAMPLE)}</i>` })}</li>
    </ol>
    <p class="muted" style="margin:6px 0 0">${h(t('create.help.private'))}</p>
  </details>`;
export function viewCreate(): void {
  S.gid = null; S.st = null;
  chromeHome();
  const myName = S.me?.groups[0]?.member_name || '';
  const year = new Date().getFullYear();
  $('#main').innerHTML = `
    <div class="narrow" style="margin:0 auto">
      <p><a href="#/">${S.me ? t('common.backToGroups') : '← ' + t('create.backToLogin')}</a></p>
      <h1>${t('create.title')}</h1>
      <p class="muted">${t('create.lead')}</p>
      <form class="card" id="createForm" style="margin-top:16px">
        <label class="f" for="cName" style="margin-top:0">${t('create.groupName')}</label>
        <input type="text" id="cName" maxlength="80" required placeholder="${h(t('create.groupNamePlaceholder'))}">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:180px"><label class="f" for="cMe">${t('create.yourName')}</label><input type="text" id="cMe" maxlength="60" required value="${h(myName)}" placeholder="${h(t('create.yourNamePlaceholder'))}"></div>
          <div style="flex:1;min-width:200px" id="cEmailBox" hidden><label class="f" for="cEmail">${t('create.yourEmail')}</label><input type="email" id="cEmail" maxlength="200" value="${h(S.me?.email || loginEmail)}"></div>
        </div>
        <h2 style="margin-top:26px">${t('create.firstMeal')}</h2>
        <label class="f" for="cTitle">${t('common.title')}</label>
        <input type="text" id="cTitle" maxlength="80" required placeholder="${h(t('create.mealPlaceholder', { year }))}">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1;min-width:150px"><label class="f" for="cDate">${t('common.date')}</label><input type="date" id="cDate"></div>
          <div style="flex:2;min-width:180px"><label class="f" for="cPlace">${t('common.place')}</label><input type="text" id="cPlace" maxlength="120" placeholder="${h(t('common.placePlaceholder'))}"></div>
        </div>
        <label class="f">${t('common.theme')}</label>
        <div class="themes" id="cThemes"></div>
        <h2 style="margin-top:26px">${t('create.howMembersEnter')}</h2>
        <div class="stack" style="margin-top:10px">
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="links" checked style="margin-top:3px"><span><b>${h(t('create.links'))}</b> <span class="pill sec">${h(t('create.simplest'))}</span><br><span class="small muted" style="font-weight:600">${t('create.linksHint')}</span></span></label>
          <label class="chk" style="align-items:flex-start;margin:0"><input type="radio" name="cmode" value="resend" style="margin-top:3px"><span><b>${h(t('create.resendTitle'))}</b><br><span class="small muted" style="font-weight:600">${tHtml('create.resendHint', { resend: RESEND_LINK('Resend') })}</span></span></label>
        </div>
        <p class="hint">${t('create.switchLater')}</p>
        <div id="cResend" hidden>
        <label class="f" for="cKey">${t('create.resendKey')}</label>
        <input type="text" id="cKey" autocomplete="off" spellcheck="false" placeholder="re_…" style="font-family:ui-monospace,monospace">
        <label class="f" for="cFrom">${t('create.sender')}</label>
        <input type="text" id="cFrom" maxlength="120" placeholder="${h(SENDER_EXAMPLE)}">
        ${RESEND_HELP}
        <p class="hint">${t('create.codeCheck')}</p>
        </div>
        <button class="btn big" style="margin-top:18px" id="cSubmit">${t('create.submit')}</button>
      </form>
      <form class="card" id="createCode" style="margin-top:16px" hidden>
        <p style="margin-top:0" id="ccSent"></p>
        <label class="f" for="ccCode">${t('login.code')}</label>
        <input type="text" id="ccCode" class="codeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="000000">
        <p id="ccDev" class="hint" hidden></p>
        <div class="row" style="margin-top:14px"><button class="btn big">${t('create.submit')}</button><button type="button" class="btn ghost big" id="ccBack">${t('create.change')}</button></div>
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
    $('#cSubmit').textContent = r ? t('create.getCode') : t('create.submit');
  });
  const done = async (id: string) => {
    S.me = await api<MeResponse>('me');
    toast(t('create.created'));
    location.hash = `#/${id}/organize`;
  };
  $('#createForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter as HTMLButtonElement | null; if (b) b.disabled = true;
    if (mode() === 'links') {
      try {
        const r = await post<IdResponse, NewGroupBody>('auth/create-group', { name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme() });
        await done(r.id);
      } catch (err) { toast((err as Error).message, true); if (b) b.disabled = false; }
      return;
    }
    try {
      const r = await post<CodeResponse, CreateRequestBody>('auth/create-request', { email: $<HTMLInputElement>('#cEmail').value, name: $<HTMLInputElement>('#cName').value, memberName: $<HTMLInputElement>('#cMe').value, title: $<HTMLInputElement>('#cTitle').value, date: $<HTMLInputElement>('#cDate').value, place: $<HTMLInputElement>('#cPlace').value, theme: theme(), resendKey: $<HTMLInputElement>('#cKey').value, mailFrom: $<HTMLInputElement>('#cFrom').value });
      $('#ccSent').innerHTML = tHtml('create.codeSent', { email: `<b>${h($<HTMLInputElement>('#cEmail').value.trim())}</b>` });
      $('#ccDev').hidden = !r.devCode; $('#ccDev').textContent = r.devCode ? t('login.devCode', { code: r.devCode }) : '';
      $('#createForm').hidden = true; $('#createCode').hidden = false; $<HTMLInputElement>('#ccCode').value = ''; $('#ccCode').focus();
    } catch (err) { toast((err as Error).message, true); } finally { if (b) b.disabled = false; }
  };
  $('#ccCode').oninput = e => { if ((e.target as HTMLInputElement).value.replace(/\D/g, '').length === 6) $<HTMLFormElement>('#createCode').requestSubmit(); };
  $('#createCode').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await post<IdResponse, CodeBody>('auth/create-verify', { email: $<HTMLInputElement>('#cEmail').value, code: $<HTMLInputElement>('#ccCode').value });
      setLoginEmail($<HTMLInputElement>('#cEmail').value.trim().toLowerCase()); store.set('email', loginEmail);
      await done(r.id);
    } catch (err) { toast((err as Error).message, true); $<HTMLInputElement>('#ccCode').select(); }
  };
}
