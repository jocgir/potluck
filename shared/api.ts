// What the API sends to the browser: one set of types for both sides. The server's handlers are typed with
// these responses (server/groups.ts), and the UI reads them (src/ui/). The request bodies are at the end.
import type { Audience } from 'descaps-common';
import type { Lang } from 'descaps-common/i18n';

/** An answer, as stored in attendance.status: yes, no, maybe. These keys are data; the UI translates them. */
export type Status = 'oui' | 'non' | 'peut-etre';
export type DietSection = 'r' | 'a' | 'i';

/** Dietary needs (members.diet, JSON): known keys like 'a:noix', plus free text per section. */
export interface Diet {
  keys: string[];
  extra: Partial<Record<DietSection, string[]>>;
}
/** Anonymous summary of the guests' needs: how many have each key, and each free-text item. */
export interface DietSummary {
  counts: Record<string, number>;
  extra: { c: string; label: string; n: number }[];
}

// ---------- rows the browser sees as they are in D1 (SQLite flags are 0/1) ----------

export interface EventFields {
  id: string;
  group_id: string;
  title: string;
  theme: string;
  date: string | null;
  place: string | null;
  note: string | null;
  locked: number;
  audience: string | null;
  confidential: number;
  created: string;
}
export interface Category {
  id: string;
  group_id: string;
  name: string;
  emoji: string | null;
  pos: number;
}
export interface DishFields {
  id: string;
  group_id: string;
  event_id: string;
  member_id: string;
  category_id: string | null;
  real_name: string | null;
  fancy: string | null;
  note: string | null;
  /** Comma-separated tags, e.g. 'vege,sans-noix'. */
  tags: string | null;
  url: string | null;
  created: string;
  updated: string | null;
  created_by: string | null;
  updated_by: string | null;
}

// ---------- GET /api/me ----------

export interface EventSummary {
  id: string;
  title: string;
  date: string | null;
  theme: string;
}
export interface MyGroup {
  id: string;
  name: string;
  member_id: string;
  member_name: string;
  is_admin: number;
  members: number;
  latest: EventSummary | null;
  admin: boolean;
}
export interface MyMeal extends EventSummary {
  group: string;
  groupName: string;
  owner: boolean;
  status: Status | null;
}
export interface MeResponse {
  email: string | null;
  /** The language the person chose, kept on their account (null: none yet). */
  lang: Lang | null;
  /** The account signs in with a password. */
  password: boolean;
  /** An account made by an old personal link, with no confirmed address: the page asks for one. */
  needsEmail: boolean;
  groups: MyGroup[];
  meals: MyMeal[];
}

// ---------- GET /api/groups/:g/state ----------

/** Someone I act for (a child I am responsible for, or my partner). */
export interface PersonDiet {
  id: string;
  name: string;
  diet: Diet | null;
}
export interface Reaction {
  n: number;
  mine: boolean;
}
export interface Dish extends DishFields {
  /** emoji → count, and whether I gave it. */
  reactions: Record<string, Reaction>;
}
export interface StateMember {
  id: string;
  /** With ' 🕊️' for a member in memory. */
  name: string;
  active: boolean;
  avatar: string | null;
  /** Photo version (for the browser cache), or null without a photo. */
  photo: string | null;
  canLogin: boolean;
  memory: boolean;
  parents: string[];
  partner: string | null;
  canOwn: boolean;
  // Group organizers only:
  email?: string | null;
  admin?: boolean;
  invited?: string | null;
  lastSeen?: string | null;
  linked?: boolean;
  linkPending?: boolean;
  used?: number;
  /** Only for members who do not log in (organizers manage their needs). */
  diet?: Diet | null;
}
export interface StateGroup {
  id: string;
  name: string;
  /** Group organizers only. */
  mail?: { own: boolean; from: string | null; platform: boolean };
  canMail: boolean;
}
export interface StateMe {
  id: string;
  name: string;
  email: string | null;
  admin: boolean;
  /** Organizer of the group or of this meal. */
  manage: boolean;
  canCreate: boolean;
  diet: Diet | null;
  children: PersonDiet[];
  partner: PersonDiet | null;
}
export interface FamilyInfo {
  id: string;
  name: string;
  members: string[];
}
/** The selected meal. Its audience is sent to those who manage it only. */
export interface StateEvent extends Omit<EventFields, 'audience'> {
  audience?: Audience | null;
  forWho: string | null;
  owners: string[];
}
/** A meal in the meal picker. */
export interface EventListItem extends Omit<EventFields, 'audience'> {
  audience?: undefined;
  invited: boolean;
  restricted: boolean;
  mine: boolean;
}
export interface StateResponse {
  group: StateGroup;
  me: StateMe;
  needs: DietSummary;
  families: FamilyInfo[];
  /** Member ids on the list: guests of an upcoming meal, or those who were at a past one. */
  guests: string[];
  attendance: Record<string, Status>;
  /** Attendance deduced (a dish brought, or a past meal), not answered. */
  implied: string[];
  past: boolean;
  account: { email: string | null };
  event: StateEvent;
  events: EventListItem[];
  categories: Category[];
  members: StateMember[];
  dishes: Dish[];
}

// ---------- other responses ----------

export type HistoryDish = Pick<DishFields, 'id' | 'event_id' | 'member_id' | 'category_id' | 'real_name' | 'fancy' | 'note' | 'tags' | 'url'>;
export interface HistoryResponse {
  dishes: HistoryDish[];
}
export interface Ok {
  ok: true;
}
export interface IdResponse {
  id: string;
}
export interface SentResponse {
  sent: string[];
  failed: string[];
}
export interface TokenResponse {
  token: string;
}
export interface DeviceLinkResponse extends TokenResponse {
  minutes: number;
}
export interface CodeResponse {
  ok: true;
  /** Local development only (DEV=1): the code, shown on screen. */
  devCode?: string;
}
export interface LinkLoginResponse {
  group?: string;
  ok?: true;
}
/** POST /auth/start: sign in with the account's password, or with the code just sent (known: the account exists). */
export interface StartResponse {
  method: 'password' | 'code';
  known?: boolean;
  devCode?: string;
}
/** GET /auth/invite: what a personal link invites to. */
export interface InviteResponse {
  groupName: string;
  name: string;
}
/** GET /account: the account's confirmed addresses, those waiting for their code, and its password. */
export interface AccountResponse {
  emails: { email: string; primary: boolean }[];
  pending: string[];
  password: boolean;
  needsEmail: boolean;
}
/** POST /groups/create-request: the code was sent to this address with the group's own Resend settings. */
export interface CreateCodeResponse extends CodeResponse {
  email: string;
}
export interface AddMemberResponse {
  id: string;
  mailed: boolean;
}
export interface RemoveMemberResponse {
  ok: true;
  kept: boolean;
}
/** Every error: an HTTP status, a message in the request's language and its key (server/messages.ts).
 *  `login` asks the browser to show the login screen (401). */
export interface ErrorResponse {
  error: string;
  code: string;
  login?: boolean;
}

// ---------- request bodies ----------
// Bodies are untrusted JSON from the browser: every field may be missing or of another type.
// These interfaces say what the UI sends (src/ui/api.ts makes every call name its body); the handlers still
// check and clean every value.

export interface EmailBody {
  email?: string;
}
export interface CodeBody extends EmailBody {
  code?: string;
}
export interface TokenBody {
  token?: string;
}
/** Signing in or up, a reset, a new password, an added address: each route reads its own fields. */
export interface AccountBody extends CodeBody {
  password?: string;
  current?: string;
}
/** Accepting a personal link: the token, and which confirmed address the member gets (the primary one by default). */
export interface InviteBody extends TokenBody, EmailBody {}
export interface NewGroupBody {
  name?: string;
  memberName?: string;
  title?: string;
  theme?: string;
  date?: string;
  place?: string;
}
export interface CreateRequestBody extends NewGroupBody {
  resendKey?: string;
  mailFrom?: string;
}
export interface DishBody {
  event_id?: string;
  member_id?: string;
  category_id?: string | null;
  real_name?: string;
  fancy?: string;
  note?: string;
  url?: string;
  tags?: string[];
}
export interface ReactBody {
  emoji?: string;
}
export interface OwnersBody {
  owners?: string[];
}
export interface PresentsBody {
  ids?: string[];
}
export interface MemberBody {
  name?: string;
  email?: string | null;
  admin?: boolean;
  active?: boolean;
  memory?: boolean;
  send?: boolean;
  diet?: Diet | null;
  avatar?: string | null;
  parents?: string[];
  partner?: string | null;
}
export interface EventBody {
  title?: string;
  theme?: string;
  date?: string | null;
  place?: string | null;
  note?: string | null;
  locked?: boolean;
  confidential?: boolean;
  audience?: Audience | null;
  owners?: string[];
}
export interface FamiliesBody {
  families?: { id?: string | null; name?: string; members?: string[] }[];
}
export interface AttendanceBody {
  member_id?: string;
  status?: Status | null;
}
export interface AnnounceBody {
  kind?: string;
}
export interface CategoriesBody {
  categories?: { id?: string | null; name?: string; emoji?: string | null }[];
}
export interface LangBody {
  lang?: string;
}
export interface RenameBody {
  name?: string;
}
export interface MailBody {
  remove?: boolean;
  mailFrom?: string;
  resendKey?: string;
}
