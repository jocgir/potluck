// Lists of people: sorting, checkboxes, name pills, and the editable name lists.
import { $, $$, h, toast } from './dom.ts';

/** Anyone with an id and a name to show: a member, a child, a partner. */
export interface Person {
  id: string;
  name: string;
}
import { fail } from './api.ts';
import { cur, load, S } from './state.ts';
import { locale } from './i18n.ts';

// ---------- families and guests ----------
export const famName = (id: string): string | undefined => cur().families.find(f => f.id === id)?.name;
// ---------- lists of people: one way to sort them, check them and show them ----------
export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, locale);
export const activeMembers = () =>
  cur()
    .members.filter(p => p.active)
    .sort(byName);
export const formerMembers = () =>
  cur()
    .members.filter(p => !p.active && !p.memory)
    .sort(byName);
// One checkbox per person; "others" (former members…) come next, under their own heading.
export function personBoxes(name: string, people: Person[], on: Set<string>, others: Person[] = [], othersTitle = ''): string {
  const box = (p: Person) =>
    `<label><input type="checkbox" name="${name}" value="${h(p.id)}"${on.has(p.id) ? ' checked' : ''}><span>${h(p.name)}</span></label>`;
  return (
    people.map(box).join('') +
    (others.length ? `<p class="small muted basis-full m-0 mt-10 mb-2">${othersTitle}</p>${others.map(box).join('')}` : '')
  );
}
// The names as sorted pills; "empty" when there is nobody.
export function namePills(people: (Person | undefined)[], empty: string): string {
  const list = people.filter((p): p is Person => !!p).sort(byName);
  return list.length
    ? list.map(p => `<span class="pill m-3 mr-4 ml-0">${h(p.name)}</span>`).join('')
    : `<span class="small muted">${empty}</span>`;
}
// A list of names (present, organizers): ✏️ opens the checkboxes; "✓ Save" (only when something changed)
// saves it at once, without touching the rest of the form; ✕ cancels.
export function editList(id: string, save: (ids: string[]) => Promise<unknown>, msg: string, view: () => string): void {
  const inputs = () => $$<HTMLInputElement>(`#${id} input[type=checkbox]`),
    read = () =>
      inputs()
        .filter(i => i.checked)
        .map(i => i.value);
  const start = new Set(read()),
    key = () => read().sort().join();
  const open = (on: boolean) => {
    $(`#${id}`).hidden = !on;
    $(`#${id}View`).hidden = on;
    $(`#${id}Edit`).hidden = on;
    $(`#${id}Acts`).hidden = !on;
  };
  const dirty = () => {
    $<HTMLButtonElement>(`#${id}Ok`).disabled = key() === [...start].sort().join();
  };
  $(`#${id}Edit`).onclick = () => {
    open(true);
    dirty();
  };
  $(`#${id}Cancel`).onclick = () => {
    inputs().forEach(i => (i.checked = start.has(i.value)));
    open(false);
  };
  inputs().forEach(i => (i.onchange = dirty));
  $(`#${id}View`).innerHTML = view();
  $(`#${id}Ok`).onclick = async () => {
    try {
      await save(read());
      await load(cur().event.id);
      // Keep what is being typed in the form: redraw only this list.
      $(`#${id}View`).innerHTML = view();
      start.clear();
      read().forEach(x => start.add(x));
      open(false);
      toast(msg);
    } catch (e) {
      fail(e);
    }
  };
}
