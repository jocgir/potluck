// Lists of people: sorting, checkboxes, name pills, and the editable name lists.
import { $, $$, h, toast } from './dom.ts';

/** Anyone with an id and a name to show: a member, a child, a partner. */
export interface Person {
  id: string;
  name: string;
}
import { fail } from './api.ts';
import { cur, load, S } from './state.ts';

// ---------- familles et invités ----------
export const famName = (id: string): string | undefined => cur().families.find(f => f.id === id)?.name;
// ---------- listes de personnes : une seule façon de les trier, de les cocher et de les afficher ----------
export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'fr');
export const activeMembers = () => cur().members.filter(p => p.active).sort(byName);
export const formerMembers = () => cur().members.filter(p => !p.active && !p.memory).sort(byName);
// Une case à cocher par personne ; « others » (anciens membres…) vient ensuite, sous son intertitre.
export function personBoxes(name: string, people: Person[], on: Set<string>, others: Person[] = [], othersTitle = ''): string {
  const box = (p: Person) => `<label><input type="checkbox" name="${name}" value="${h(p.id)}"${on.has(p.id) ? ' checked' : ''}><span>${h(p.name)}</span></label>`;
  return people.map(box).join('')
    + (others.length ? `<p class="small muted" style="flex-basis:100%;margin:10px 0 2px">${othersTitle}</p>${others.map(box).join('')}` : '');
}
// Les noms en pastilles, triés ; « empty » quand il n'y a personne.
export function namePills(people: (Person | undefined)[], empty: string): string {
  const list = people.filter((p): p is Person => !!p).sort(byName);
  return list.length ? list.map(p => `<span class="pill" style="margin:3px 4px 3px 0">${h(p.name)}</span>`).join('') : `<span class="small muted">${empty}</span>`;
}
// Une liste de noms (présents, organisateurs) : ✏️ ouvre les cases à cocher ; « ✓ Enregistrer » (seulement s'il
// y a un changement) l'enregistre tout de suite, sans toucher au reste du formulaire ; ✕ annule.
export function editList(id: string, save: (ids: string[]) => Promise<unknown>, msg: string, view: () => string): void {
  const inputs = () => $$<HTMLInputElement>(`#${id} input[type=checkbox]`), read = () => inputs().filter(i => i.checked).map(i => i.value);
  const start = new Set(read()), key = () => read().sort().join();
  const open = (on: boolean) => { $(`#${id}`).hidden = !on; $(`#${id}View`).hidden = on; $(`#${id}Edit`).hidden = on; $(`#${id}Acts`).hidden = !on; };
  const dirty = () => { $<HTMLButtonElement>(`#${id}Ok`).disabled = key() === [...start].sort().join(); };
  $(`#${id}Edit`).onclick = () => { open(true); dirty(); };
  $(`#${id}Cancel`).onclick = () => { inputs().forEach(i => i.checked = start.has(i.value)); open(false); };
  inputs().forEach(i => i.onchange = dirty);
  $(`#${id}View`).innerHTML = view();
  $(`#${id}Ok`).onclick = async () => {
    try {
      await save(read()); await load(cur().event.id);
      // On garde ce qui est en cours dans le formulaire : on redessine seulement cette liste.
      $(`#${id}View`).innerHTML = view();
      start.clear(); read().forEach(x => start.add(x)); open(false); toast(msg);
    } catch (e) { fail(e); }
  };
}
