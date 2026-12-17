// @ts-nocheck -- typed module by module in #4, step 5.
// Who is invited: the guest-list editor of a meal.
import { $, $$, h } from './dom.ts';
import { activeMembers, famName, formerMembers, personBoxes } from './people.ts';
import { M, S } from './state.ts';

// Invités d'après une audience : null = tout le groupe.
export function audienceSet(a) {
  const all = activeMembers();
  if (!a) return new Set(all.map(p => p.id));
  const extra = formerMembers().filter(p => (a.add || []).includes(p.id)).map(p => p.id);
  const fams = new Set(a.families || []);
  return new Set(all.filter(p => !(a.remove || []).includes(p.id) && (a.all || (a.add || []).includes(p.id) || S.st.families.some(f => fams.has(f.id) && f.members.includes(p.id)))).map(p => p.id).concat(extra));
}
export function audienceLabel(a) {
  if (!a) return 'Tout le groupe';
  if (!a.all && !(a.families || []).length) { const n = (a.add || []).length; return `${n} personne${n > 1 ? 's' : ''}`; }
  const base = a.all ? 'Tout le groupe' : (a.families || []).map(famName).filter(Boolean).join(' et ') || 'Quelques personnes';
  const plus = (a.add || []).length, minus = (a.remove || []).length;
  return base + (plus ? ` + ${plus}` : '') + (minus ? ` − ${minus}` : '');
}
// Trois façons d'inviter : tout le groupe (et ses futurs membres), certaines familles, ou une liste de personnes.
// Une liste ajustée à la main (anciens ajouts et retraits compris) s'ouvre en « Certaines personnes ».
export function audienceMode(a) {
  if (!a) return 'all';
  if ((a.add || []).length || (a.remove || []).length) return 'people';
  return a.all ? 'all' : 'fam';
}
export function audienceEditor(id, a) {
  const fams = S.st.families, mode = audienceMode(a);
  const radio = (v, label, off) => `<label class="chk" style="margin:0"><input type="radio" name="${id}Mode" value="${v}"${mode === v ? ' checked' : ''}${off ? ' disabled' : ''}> ${label}</label>`;
  return `<div class="stack" style="gap:6px;margin-top:6px">
      ${radio('all', 'Tout le groupe')}
      ${radio('fam', 'Certaines familles' + (fams.length ? '' : ' <span class="small muted">(crée d\'abord des familles, plus bas)</span>'), !fams.length)}
      ${radio('people', 'Certaines personnes')}
    </div>
    <div class="catPick" id="${id}Fams" style="margin-top:6px"${mode === 'fam' ? '' : ' hidden'}>${fams.map(f => `<label><input type="checkbox" name="${id}Fam" value="${h(f.id)}"${(a?.families || []).includes(f.id) ? ' checked' : ''}><span>${h(f.name)}</span></label>`).join('')}</div>
    <div class="catPick" id="${id}People" style="margin-top:6px"${mode === 'people' ? '' : ' hidden'}></div>
    <p class="small muted" id="${id}Count" style="margin:6px 0 0"></p>`;
}
export function bindAudience(id, a) {
  const mode = () => $(`input[name=${id}Mode]:checked`).value;
  const famIds = () => $$(`input[name=${id}Fam]:checked`).map(i => i.value);
  const setOf = m => m === 'all' ? audienceSet(null) : m === 'fam' ? audienceSet({ all: false, families: famIds(), add: [], remove: [] }) : new Set(picked);
  let picked = audienceSet(a), last = mode();
  const plural = n => `${n} invité${n > 1 ? 's' : ''}`;
  const count = () => {
    const m = mode(), set = setOf(m), names = [...set].map(x => M(x)?.name).filter(Boolean).sort((x, y) => x.localeCompare(y, 'fr'));
    $(`#${id}Count`).textContent = m === 'all' ? `${plural(set.size)}, et les futurs membres du groupe`
      : m === 'fam' ? (set.size ? `${plural(set.size)} : ${names.join(', ')}` : 'Coche au moins une famille')
      : (set.size ? plural(set.size) : 'Coche au moins une personne');
  };
  const drawPeople = () => {
    $(`#${id}People`).innerHTML = personBoxes(`${id}P`, activeMembers(), picked, formerMembers(), 'Anciens membres (ils ne se connectent pas : un organisateur note leur réponse et leurs plats)');
    $$(`input[name=${id}P]`).forEach(i => i.onchange = () => { i.checked ? picked.add(i.value) : picked.delete(i.value); count(); });
  };
  // Passer à « Certaines personnes » part de la liste qu'on avait : on n'a plus qu'à cocher ou décocher.
  $$(`input[name=${id}Mode]`).forEach(i => i.onchange = () => {
    const m = mode();
    if (m === 'people' && last !== 'people') { picked = setOf(last); drawPeople(); }
    $(`#${id}Fams`).hidden = m !== 'fam'; $(`#${id}People`).hidden = m !== 'people';
    last = m; count();
  });
  $$(`input[name=${id}Fam]`).forEach(i => i.onchange = count);
  drawPeople(); count();
  return () => {
    const m = mode();
    return m === 'all' ? { all: true, families: [], add: [], remove: [] }
      : m === 'fam' ? { all: false, families: famIds(), add: [], remove: [] }
      : { all: false, families: [], add: [...picked], remove: [] };
  };
}
