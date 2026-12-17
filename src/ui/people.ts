// @ts-nocheck -- typed module by module in #4, step 5.
// Lists of people: sorting, checkboxes, name pills, and the editable name lists.
import { $, $$, h, toast } from './dom.ts';
import { fail } from './api.ts';
import { load, S } from './state.ts';

// ---------- familles et invités ----------
export const famName = id => S.st.families.find(f => f.id === id)?.name;
// ---------- listes de personnes : une seule façon de les trier, de les cocher et de les afficher ----------
export const byName = (a, b) => a.name.localeCompare(b.name, 'fr');
export const activeMembers = () => S.st.members.filter(p => p.active).sort(byName);
export const formerMembers = () => S.st.members.filter(p => !p.active && !p.memory).sort(byName);
// Une case à cocher par personne ; « others » (anciens membres…) vient ensuite, sous son intertitre.
export function personBoxes(name, people, on, others = [], othersTitle = '') {
  const box = p => `<label><input type="checkbox" name="${name}" value="${h(p.id)}"${on.has(p.id) ? ' checked' : ''}><span>${h(p.name)}</span></label>`;
  return people.map(box).join('')
    + (others.length ? `<p class="small muted" style="flex-basis:100%;margin:10px 0 2px">${othersTitle}</p>${others.map(box).join('')}` : '');
}
// Les noms en pastilles, triés ; « empty » quand il n'y a personne.
export function namePills(people, empty) {
  const list = people.filter(Boolean).sort(byName);
  return list.length ? list.map(p => `<span class="pill" style="margin:3px 4px 3px 0">${h(p.name)}</span>`).join('') : `<span class="small muted">${empty}</span>`;
}
// Une liste de noms (présents, organisateurs) : ✏️ ouvre les cases à cocher ; « ✓ Enregistrer » (seulement s'il
// y a un changement) l'enregistre tout de suite, sans toucher au reste du formulaire ; ✕ annule.
export function editList(id, save, msg, view) {
  const inputs = () => $$(`#${id} input[type=checkbox]`), read = () => inputs().filter(i => i.checked).map(i => i.value);
  const start = new Set(read()), key = () => read().sort().join();
  const open = on => { $(`#${id}`).hidden = !on; $(`#${id}View`).hidden = on; $(`#${id}Edit`).hidden = on; $(`#${id}Acts`).hidden = !on; };
  const dirty = () => { $(`#${id}Ok`).disabled = key() === [...start].sort().join(); };
  $(`#${id}Edit`).onclick = () => { open(true); dirty(); };
  $(`#${id}Cancel`).onclick = () => { inputs().forEach(i => i.checked = start.has(i.value)); open(false); };
  inputs().forEach(i => i.onchange = dirty);
  $(`#${id}View`).innerHTML = view();
  $(`#${id}Ok`).onclick = async () => {
    try {
      await save(read()); await load(S.st.event.id);
      // On garde ce qui est en cours dans le formulaire : on redessine seulement cette liste.
      $(`#${id}View`).innerHTML = view();
      start.clear(); read().forEach(x => start.add(x)); open(false); toast(msg);
    } catch (e) { fail(e); }
  };
}
