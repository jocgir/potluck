// Types shared by the API modules: the environment, D1 row shapes (schema.sql) and request bodies.
// SQLite has no booleans: flags are INTEGER 0/1. Timestamps stored as TEXT are ISO strings; those stored
// as INTEGER are milliseconds since the epoch.

/** Bindings and variables of the Pages project (see the header of functions/api/[[path]].ts). */
export interface Env {
  DB: D1Database;
  CONFIG_KEY?: string;
  PEPPER?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  DEV?: string;
}

// ---------- D1 rows (one interface per table) ----------

export interface GroupRow {
  id: string;
  name: string;
  created: string;
  created_by: string | null;
  mail_key: string | null;
  mail_from: string | null;
  platform_mail: number;
}
export interface PendingGroupRow {
  email: string;
  payload: string;
  hash: string;
  expires: number;
  tries: number;
  last_sent: number;
}
/** The JSON stored in pending_groups.payload. */
export interface PendingGroupPayload {
  name: string;
  memberName: string;
  title: string;
  theme: string;
  date: string | null;
  place: string | null;
  from: string;
  key: string;
}
export interface AccountRow {
  id: string;
  email: string | null;
  created: string;
}
export interface MemberRow {
  id: string;
  group_id: string;
  name: string;
  email: string | null;
  account_id: string | null;
  link_hash: string | null;
  link_created: string | null;
  is_admin: number;
  in_memory: number;
  diet: string | null;
  active: number;
  created: string;
  invited: string | null;
  last_seen: string | null;
  avatar: string | null;
  avatar_v: string | null;
}
export interface FamilyRow {
  id: string;
  group_id: string;
  name: string;
  pos: number;
}
export type Status = 'oui' | 'non' | 'peut-etre';
export interface AttendanceRow {
  event_id: string;
  member_id: string;
  status: Status;
  updated: string;
}
export interface LoginCodeRow {
  email: string;
  hash: string;
  expires: number;
  tries: number;
  sent: number;
  window_start: number;
  last_sent: number;
}
export interface ThrottleRow {
  key: string;
  n: number;
  start: number;
}
export interface SessionRow {
  hash: string;
  account_id: string;
  created: string;
  seen: string;
  agent: string | null;
}
export interface DeviceLinkRow {
  hash: string;
  account_id: string;
  expires: number;
}
export interface EventRow {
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
export interface CategoryRow {
  id: string;
  group_id: string;
  name: string;
  emoji: string | null;
  pos: number;
}
export interface DishRow {
  id: string;
  group_id: string;
  event_id: string;
  member_id: string;
  category_id: string | null;
  real_name: string | null;
  fancy: string | null;
  note: string | null;
  tags: string | null;
  url: string | null;
  created: string;
  updated: string | null;
  created_by: string | null;
  updated_by: string | null;
}
export interface ReactionRow {
  dish_id: string;
  member_id: string;
  emoji: string;
}
/** A COUNT(*) AS n query. */
export interface CountRow {
  n: number;
}

// ---------- who is calling ----------

/** The logged-in account, from the session cookie. */
export interface User {
  id: string;
  email: string | null;
  hash: string;
  token: string;
  refresh: boolean;
}
/** A member's request inside a group: their member row, the group, and the account. */
export interface Ctx {
  m: MemberRow;
  g: GroupRow;
  user: User;
}
/** The parts of a Ctx that the guest-list rules read (myGroups and myMeals build a partial one). */
export interface ViewerCtx {
  m: Pick<MemberRow, 'id' | 'is_admin'>;
  g: Pick<GroupRow, 'id'>;
}

// ---------- request bodies ----------
// Bodies are untrusted JSON from the browser: every field may be missing or of another type.
// These interfaces say what the UI sends; the handlers still check and clean every value.

export interface Diet {
  keys: string[];
  extra: Partial<Record<'r' | 'a' | 'i', string[]>>;
}
export interface EmailBody {
  email?: string;
}
export interface CodeBody extends EmailBody {
  code?: string;
}
export interface TokenBody {
  token?: string;
}
export interface NewGroupBody {
  name?: string;
  memberName?: string;
  title?: string;
  theme?: string;
  date?: string;
  place?: string;
}
export interface CreateRequestBody extends NewGroupBody, EmailBody {
  resendKey?: string;
  mailFrom?: string;
}
export interface DishBody {
  event_id?: string;
  member_id?: string;
  category_id?: string;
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
  audience?: unknown;
  owners?: string[];
}
export interface FamiliesBody {
  families?: { id?: string; name?: string; members?: string[] }[];
}
export interface AttendanceBody {
  member_id?: string;
  status?: Status | null;
}
export interface AnnounceBody {
  kind?: string;
}
export interface CategoriesBody {
  categories?: { id?: string; name?: string; emoji?: string }[];
}
export interface RenameBody {
  name?: string;
}
export interface MailBody {
  remove?: boolean;
  mailFrom?: string;
  resendKey?: string;
}
