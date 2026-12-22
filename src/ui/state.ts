// App state (S), the loaded group, and who may do what.
import type { MeResponse, StateResponse, StateMember, HistoryDish, HistoryResponse, PersonDiet } from '../../shared/api.ts';
import { api } from './api.ts';
import { THEMES, type Theme } from './themes.ts';

export type View = 'menu' | 'bring' | 'who' | 'past' | 'organize';
/** A member as the UI shows it: `name` is shortened (see shortNames), `full` keeps the full name. */
export interface Member extends StateMember {
  full: string;
}
export interface GroupState extends StateResponse {
  members: Member[];
}
/** Values to start the dish form with (a classic to redo, or a category to fill). */
export interface Prefill {
  category_id?: string | null;
  real_name?: string | null;
  fancy?: string | null;
  note?: string | null;
  tags?: string | null;
  url?: string | null;
  member_id?: string;
}
/** Something that belongs to a member, like a dish. */
interface OfMember {
  member_id: string;
}

// ---------- state ----------
export const S: {
  me: MeResponse | null;
  st: GroupState | null;
  hist: HistoryDish[] | null;
  gid: string | null;
  view: View;
  edit: string | null;
  prefill: Prefill | null;
} = { me: null, st: null, hist: null, gid: null, view: 'menu', edit: null, prefill: null };
/** The loaded group. Views only run once it is loaded. */
export function cur(): GroupState {
  if (!S.st) throw new Error('No group loaded');
  return S.st;
}
export const M = (id: string | null | undefined): Member | undefined => cur().members.find(p => p.id === id);
export const evOf = (id: string) => cur().events.find(e => e.id === id);
// A child with no email nor access of their own: their parents handle everything (to give them access later, add their email with ✏️).
export const viaParents = (p: Member): boolean =>
  !!(p.parents?.length && !p.email && !p.linked && !p.lastSeen && !p.linkPending && !p.invited);
// Login status of an active member, as shown in the "Login" column: in, out (not yet) or parents (children who don't log in).
export const loginStatus = (p: Member): 'in' | 'parents' | 'out' =>
  p.lastSeen && (p.linked || p.email) ? 'in' : viaParents(p) ? 'parents' : 'out';
// Those I act for: my partner and the children I am responsible for.
export const actFor = (): PersonDiet[] => [...(cur().me.partner ? [cur().me.partner as PersonDiet] : []), ...(cur().me.children || [])];
// "Mine": me and those I act for.
export const myIds = (): Set<string> => new Set([cur().me.id, ...actFor().map(c => c.id)]);
export const isOurs = (d: OfMember): boolean => myIds().has(d.member_id);
export const boss = (): boolean => cur().me.manage; // organizer of the group or of this meal
export const invitedHere = (): boolean => boss() || [...myIds()].some(id => cur().guests.includes(id));
export const locked = (): boolean => !!cur().event.locked && !boss();
export const canEdit = (d: OfMember): boolean => (isOurs(d) || boss()) && (!locked() || cur().past);
export const T = (): Theme => THEMES[S.st?.event.theme as string] || THEMES.neutre;

/** Loads a group's state. Drops the answer if the user has meanwhile left for another group or page. */
export async function load(eventId: string | null, stale: () => boolean = () => false): Promise<void> {
  const gid = S.gid;
  const st = await api<GroupState>(`groups/${gid}/state${eventId ? '?event=' + encodeURIComponent(eventId) : ''}`);
  if (stale() || S.gid !== gid) return;
  S.st = st;
  shortNames(st.members);
}
// Everywhere, the first name is enough; if two members share a first name: "Maude G.", and the full name
// only if the initial is not enough. The full name stays in p.full.
export function shortNames(members: Member[]): void {
  const parts = (p: Member) => {
    const [f, ...rest] = p.name.replace(/ 🕊️$/, '').split(' ');
    return [f, rest.join(' ')];
  };
  const count = (key: (p: Member) => string) => {
    const n: Record<string, number> = {};
    for (const p of members) {
      const k = key(p).toLowerCase();
      n[k] = (n[k] || 0) + 1;
    }
    return n;
  };
  const byFirst = count(p => parts(p)[0]);
  const withInitial = (p: Member) => {
    const [f, l] = parts(p);
    return l ? `${f} ${l[0].toUpperCase()}.` : f;
  };
  const byInitial = count(withInitial);
  for (const p of members) {
    p.full = p.name;
    const short =
      byFirst[parts(p)[0].toLowerCase()] === 1 ? parts(p)[0] : byInitial[withInitial(p).toLowerCase()] === 1 ? withInitial(p) : null;
    if (short) p.name = short + (p.memory ? ' 🕊️' : '');
  }
}
export const go = (v: View): string => `#/${S.gid}/${v}`;

export async function loadHistory(): Promise<void> {
  try {
    S.hist = (await api<HistoryResponse>(`groups/${S.gid}/history`)).dishes;
  } catch {
    S.hist = [];
  }
}
