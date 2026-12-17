// @ts-nocheck -- typed module by module in #4, step 5.
// App state (S), the loaded group, and who may do what.
import { api } from './api.ts';
import { THEMES } from './themes.ts';

// ---------- état ----------
export const S = { me: null, st: null, hist: null, gid: null, view: 'menu', edit: null, prefill: null };
export const M = id => S.st.members.find(p => p.id === id);
export const evOf = id => S.st.events.find(e => e.id === id);
// Enfant sans courriel ni accès à lui : ses parents s'occupent de tout (pour lui donner un accès plus tard, ajouter son courriel avec ✏️).
export const viaParents = p => p.parents?.length && !p.email && !p.linked && !p.lastSeen && !p.linkPending && !p.invited;
// Login status of an active member, as shown in the "Connexion" column: in, out (not yet) or parents (children who don't log in).
export const loginStatus = p => p.lastSeen && (p.linked || p.email) ? 'in' : viaParents(p) ? 'parents' : 'out';
// Ceux pour qui j'agis : mon conjoint et les enfants dont je suis responsable.
export const actFor = () => [...(S.st.me.partner ? [S.st.me.partner] : []), ...(S.st.me.children || [])];
// « Les miens » : moi et ceux pour qui j'agis.
export const myIds = () => new Set([S.st.me.id, ...actFor().map(c => c.id)]);
export const isOurs = d => myIds().has(d.member_id);
export const boss = () => S.st.me.manage; // organisateur du groupe ou de ce repas
export const invitedHere = () => boss() || [...myIds()].some(id => S.st.guests.includes(id));
export const locked = () => S.st.event.locked && !boss();
export const canEdit = d => (isOurs(d) || boss()) && (!locked() || S.st.past);
export const T = () => THEMES[S.st?.event.theme] || THEMES.neutre;

export async function load(eventId) {
  S.st = await api(`groups/${S.gid}/state${eventId ? '?event=' + encodeURIComponent(eventId) : ''}`);
  shortNames(S.st.members);
}
// Partout, le prénom suffit ; si deux membres ont le même prénom : « Nadia B. », et le nom
// complet seulement si l'initiale ne suffit pas. Le nom complet reste dans p.full.
export function shortNames(members) {
  const parts = p => { const [f, ...rest] = p.name.replace(/ 🕊️$/, '').split(' '); return [f, rest.join(' ')]; };
  const count = key => { const n = {}; for (const p of members) { const k = key(p).toLowerCase(); n[k] = (n[k] || 0) + 1; } return n; };
  const byFirst = count(p => parts(p)[0]);
  const withInitial = p => { const [f, l] = parts(p); return l ? `${f} ${l[0].toUpperCase()}.` : f; };
  const byInitial = count(withInitial);
  for (const p of members) {
    p.full = p.name;
    const short = byFirst[parts(p)[0].toLowerCase()] === 1 ? parts(p)[0]
      : byInitial[withInitial(p).toLowerCase()] === 1 ? withInitial(p) : null;
    if (short) p.name = short + (p.memory ? ' 🕊️' : '');
  }
}
export const go = v => `#/${S.gid}/${v}`;

export async function loadHistory() { try { S.hist = (await api(`groups/${S.gid}/history`)).dishes; } catch { S.hist = []; } }
