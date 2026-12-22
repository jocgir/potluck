// Who is invited: the guest-list editor of a meal.
import type { Audience } from 'descaps-common';
import { $, $$, h } from './dom.ts';
import { activeMembers, famName, formerMembers, personBoxes } from './people.ts';
import { cur, M } from './state.ts';
import { listOf, t, locale } from './i18n.ts';

/** A guest list as the UI reads it: undefined (not sent to those who do not manage the meal) is the whole group. */
export type AudienceIn = Audience | undefined;
type Mode = 'all' | 'fam' | 'people';
const WHOLE: Audience = { kind: 'group', add: [], remove: [] };
/** The people a guest list names: on it even when they are no longer active members. */
const named = (a: Audience) => (a.kind === 'people' ? a.ids : a.add);

// The guests of an audience.
export function audienceSet(a: AudienceIn = WHOLE): Set<string> {
  const names = new Set(named(a)),
    extra = formerMembers()
      .filter(p => names.has(p.id))
      .map(p => p.id);
  const fams = new Set(a.kind === 'families' ? a.families : []);
  const on = (id: string) =>
    a.kind === 'people'
      ? names.has(id)
      : !a.remove.includes(id) &&
        (a.kind === 'group' || names.has(id) || cur().families.some(f => fams.has(f.id) && f.members.includes(id)));
  return new Set(
    activeMembers()
      .filter(p => on(p.id))
      .map(p => p.id)
      .concat(extra),
  );
}
const adjusted = (a: Audience) => a.kind !== 'people' && (a.add.length > 0 || a.remove.length > 0);
export function audienceLabel(a: AudienceIn = WHOLE): string {
  if (a.kind === 'people') return t('common.people', { n: a.ids.length });
  const base =
    a.kind === 'group'
      ? t('audience.wholeGroup')
      : listOf(a.families.map(famName).filter((x): x is string => !!x)) || t('audience.fewPeople');
  return base + (a.add.length ? ` + ${a.add.length}` : '') + (a.remove.length ? ` − ${a.remove.length}` : '');
}
// Three ways to invite: the whole group (and its future members), some families, or a list of people.
// A list adjusted by hand (older additions and removals included) opens as "some people".
export function audienceMode(a: AudienceIn = WHOLE): Mode {
  if (a.kind === 'people' || adjusted(a)) return 'people';
  return a.kind === 'group' ? 'all' : 'fam';
}
export function audienceEditor(id: string, a: AudienceIn): string {
  const fams = cur().families,
    mode = audienceMode(a);
  const radio = (v: Mode, label: string, off?: boolean) =>
    `<label class="chk m-0"><input type="radio" name="${id}Mode" value="${v}"${mode === v ? ' checked' : ''}${off ? ' disabled' : ''}> ${label}</label>`;
  return `<div class="stack gap-6 mt-6">
      ${radio('all', t('audience.wholeGroup'))}
      ${radio('fam', t('audience.someSubgroups') + (fams.length ? '' : ` <span class="small muted">${h(t('audience.noSubgroups'))}</span>`), !fams.length)}
      ${radio('people', t('audience.somePeople'))}
    </div>
    <div class="catPick mt-6" id="${id}Fams"${mode === 'fam' ? '' : ' hidden'}>${fams.map(f => `<label><input type="checkbox" name="${id}Fam" value="${h(f.id)}"${a?.kind === 'families' && a.families.includes(f.id) ? ' checked' : ''}><span>${h(f.name)}</span></label>`).join('')}</div>
    <div class="catPick mt-6" id="${id}People"${mode === 'people' ? '' : ' hidden'}></div>
    <p class="small muted m-0 mt-6" id="${id}Count"></p>`;
}
/** Wires the editor drawn by audienceEditor; returns a function that reads the chosen guest list. */
export function bindAudience(id: string, a: AudienceIn): () => Audience {
  const mode = () => $<HTMLInputElement>(`input[name=${id}Mode]:checked`).value as Mode;
  const famIds = () => $$<HTMLInputElement>(`input[name=${id}Fam]:checked`).map(i => i.value);
  const setOf = (m: Mode) =>
    m === 'all'
      ? audienceSet(WHOLE)
      : m === 'fam'
        ? audienceSet({ kind: 'families', families: famIds(), add: [], remove: [] })
        : new Set(picked);
  let picked = audienceSet(a),
    last = mode();
  const plural = (n: number) => t('common.guestsN', { n });
  const count = () => {
    const m = mode(),
      set = setOf(m),
      names = [...set]
        .map(x => M(x)?.name)
        .filter((x): x is string => !!x)
        .sort((x, y) => x.localeCompare(y, locale));
    $(`#${id}Count`).textContent =
      m === 'all'
        ? t('audience.andFutureMembers', { guests: plural(set.size) })
        : m === 'fam'
          ? set.size
            ? t('common.labeled', { label: plural(set.size), value: names.join(', ') })
            : t('audience.checkSubgroup')
          : set.size
            ? plural(set.size)
            : t('audience.checkPerson');
  };
  const drawPeople = () => {
    $(`#${id}People`).innerHTML = personBoxes(`${id}P`, activeMembers(), picked, formerMembers(), t('audience.formerMembers'));
    $$<HTMLInputElement>(`input[name=${id}P]`).forEach(
      i =>
        (i.onchange = () => {
          i.checked ? picked.add(i.value) : picked.delete(i.value);
          count();
        }),
    );
  };
  // Switching to "some people" starts from the list we had: only checking or unchecking is left.
  $$<HTMLInputElement>(`input[name=${id}Mode]`).forEach(
    i =>
      (i.onchange = () => {
        const m = mode();
        if (m === 'people' && last !== 'people') {
          picked = setOf(last);
          drawPeople();
        }
        $(`#${id}Fams`).hidden = m !== 'fam';
        $(`#${id}People`).hidden = m !== 'people';
        last = m;
        count();
      }),
  );
  $$<HTMLInputElement>(`input[name=${id}Fam]`).forEach(i => (i.onchange = count));
  drawPeople();
  count();
  return () => {
    const m = mode();
    return m === 'all'
      ? { kind: 'group', add: [], remove: [] }
      : m === 'fam'
        ? { kind: 'families', families: famIds(), add: [], remove: [] }
        : { kind: 'people', ids: [...picked] };
  };
}
