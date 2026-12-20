// Who is invited: the guest-list editor of a meal.
import type { Audience } from 'descaps-common';
import { $, $$, h } from './dom.ts';
import { activeMembers, famName, formerMembers, personBoxes } from './people.ts';
import { cur, M } from './state.ts';
import { listOf, t, locale } from './i18n.ts';

/** A guest list as the UI reads it: null or undefined is the whole group; missing lists are empty. */
export type AudienceIn = Partial<Audience> | null | undefined;
type Mode = 'all' | 'fam' | 'people';

// The guests of an audience: null is the whole group.
export function audienceSet(a: AudienceIn): Set<string> {
  const all = activeMembers();
  if (!a) return new Set(all.map(p => p.id));
  const extra = formerMembers().filter(p => (a.add || []).includes(p.id)).map(p => p.id);
  const fams = new Set(a.families || []);
  return new Set(all.filter(p => !(a.remove || []).includes(p.id) && (a.all || (a.add || []).includes(p.id) || cur().families.some(f => fams.has(f.id) && f.members.includes(p.id)))).map(p => p.id).concat(extra));
}
export function audienceLabel(a: AudienceIn): string {
  if (!a) return t('audience.wholeGroup');
  if (!a.all && !(a.families || []).length) return t('common.people', { n: (a.add || []).length });
  const base = a.all ? t('audience.wholeGroup') : listOf((a.families || []).map(famName).filter((x): x is string => !!x)) || t('audience.fewPeople');
  const plus = (a.add || []).length, minus = (a.remove || []).length;
  return base + (plus ? ` + ${plus}` : '') + (minus ? ` − ${minus}` : '');
}
// Three ways to invite: the whole group (and its future members), some families, or a list of people.
// A list adjusted by hand (older additions and removals included) opens as "some people".
export function audienceMode(a: AudienceIn): Mode {
  if (!a) return 'all';
  if ((a.add || []).length || (a.remove || []).length) return 'people';
  return a.all ? 'all' : 'fam';
}
export function audienceEditor(id: string, a: AudienceIn): string {
  const fams = cur().families, mode = audienceMode(a);
  const radio = (v: Mode, label: string, off?: boolean) => `<label class="chk" style="margin:0"><input type="radio" name="${id}Mode" value="${v}"${mode === v ? ' checked' : ''}${off ? ' disabled' : ''}> ${label}</label>`;
  return `<div class="stack" style="gap:6px;margin-top:6px">
      ${radio('all', t('audience.wholeGroup'))}
      ${radio('fam', t('audience.someSubgroups') + (fams.length ? '' : ` <span class="small muted">${h(t('audience.noSubgroups'))}</span>`), !fams.length)}
      ${radio('people', t('audience.somePeople'))}
    </div>
    <div class="catPick" id="${id}Fams" style="margin-top:6px"${mode === 'fam' ? '' : ' hidden'}>${fams.map(f => `<label><input type="checkbox" name="${id}Fam" value="${h(f.id)}"${(a?.families || []).includes(f.id) ? ' checked' : ''}><span>${h(f.name)}</span></label>`).join('')}</div>
    <div class="catPick" id="${id}People" style="margin-top:6px"${mode === 'people' ? '' : ' hidden'}></div>
    <p class="small muted" id="${id}Count" style="margin:6px 0 0"></p>`;
}
/** Wires the editor drawn by audienceEditor; returns a function that reads the chosen guest list. */
export function bindAudience(id: string, a: AudienceIn): () => Audience {
  const mode = () => $<HTMLInputElement>(`input[name=${id}Mode]:checked`).value as Mode;
  const famIds = () => $$<HTMLInputElement>(`input[name=${id}Fam]:checked`).map(i => i.value);
  const setOf = (m: Mode) => m === 'all' ? audienceSet(null) : m === 'fam' ? audienceSet({ all: false, families: famIds(), add: [], remove: [] }) : new Set(picked);
  let picked = audienceSet(a), last = mode();
  const plural = (n: number) => t('common.guestsN', { n });
  const count = () => {
    const m = mode(), set = setOf(m), names = [...set].map(x => M(x)?.name).filter((x): x is string => !!x).sort((x, y) => x.localeCompare(y, locale));
    $(`#${id}Count`).textContent = m === 'all' ? t('audience.andFutureMembers', { guests: plural(set.size) })
      : m === 'fam' ? (set.size ? t('common.labeled', { label: plural(set.size), value: names.join(', ') }) : t('audience.checkSubgroup'))
      : (set.size ? plural(set.size) : t('audience.checkPerson'));
  };
  const drawPeople = () => {
    $(`#${id}People`).innerHTML = personBoxes(`${id}P`, activeMembers(), picked, formerMembers(), t('audience.formerMembers'));
    $$<HTMLInputElement>(`input[name=${id}P]`).forEach(i => i.onchange = () => { i.checked ? picked.add(i.value) : picked.delete(i.value); count(); });
  };
  // Switching to "some people" starts from the list we had: only checking or unchecking is left.
  $$<HTMLInputElement>(`input[name=${id}Mode]`).forEach(i => i.onchange = () => {
    const m = mode();
    if (m === 'people' && last !== 'people') { picked = setOf(last); drawPeople(); }
    $(`#${id}Fams`).hidden = m !== 'fam'; $(`#${id}People`).hidden = m !== 'people';
    last = m; count();
  });
  $$<HTMLInputElement>(`input[name=${id}Fam]`).forEach(i => i.onchange = count);
  drawPeople(); count();
  return () => {
    const m = mode();
    return m === 'all' ? { all: true, families: [], add: [], remove: [] }
      : m === 'fam' ? { all: false, families: famIds(), add: [], remove: [] }
      : { all: false, families: [], add: [...picked], remove: [] };
  };
}
