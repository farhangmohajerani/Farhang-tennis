/**
 * Accounts and connections (Supabase, supabase/social.sql, social-2.sql and social-3.sql). People find
 * each other by first and last name and send a request; once accepted they are connected.
 */
export type Kind = 'coach' | 'family';
/** Who holds a family-type account: a parent (for one player) or the player themself. */
export type Holder = 'parent' | 'player';
/** What people choose at sign-up. */
export type SignupKind = 'coach' | 'family' | 'player';
export interface Profile {
  /** A hidden internal id (never shown): the requests use it. */
  username: string;
  displayName: string;
  kind: Kind;
  holder?: Holder | null;
}
/** Optional profile answers (coach: club, city, years coaching, certifications, bio; family: parent's name). */
export interface ProfileDetails {
  club?: string;
  city?: string;
  yearsCoaching?: '0-2' | '3-5' | '6-10' | '10+';
  certifications?: string;
  bio?: string;
  parentName?: string;
  /** Coach: languages they coach in and who they coach (comma-separated), a small photo (data URL). */
  languages?: string;
  coaches?: string;
  photo?: string;
  /** Tips and news by email: 'yes' when chosen at sign-up or in Settings. */
  tips?: 'yes';
  /** Your profile (supabase/onboarding.sql): an optional phone; 'off' turns family notifications off. */
  phone?: string;
  familyActivity?: 'off';
}
export interface MyProfile extends Profile {
  firstName: string;
  lastName: string;
  details: ProfileDetails;
  /** Families: coaches may find them by name (otherwise only by exact username). Coaches always. */
  discoverable: boolean;
  /** "Match started" notifications. */
  notifyLive: boolean;
  /** Coaches the academy confirmed. */
  verified: boolean;
  blocked: boolean;
  /** Families: a parent or guardian made the account. */
  guardian: boolean;
  /** When the privacy notice was accepted (null for accounts from before). */
  consentAt: string | null;
}
export interface SearchHit extends Profile {
  verified: boolean;
  /** Coaches: their club and city, to tell two people with the same name apart. */
  club?: string | null;
  city?: string | null;
  /** Between you and them, if anything. */
  status: 'pending' | 'accepted' | null;
  /** 'out' = you asked, 'in' = they asked. */
  direction: 'in' | 'out' | null;
}
export interface Connection extends Profile {
  verified: boolean;
  club?: string | null;
  city?: string | null;
  status: 'pending' | 'accepted';
  direction: 'in' | 'out';
  /** The player's id (a family account's id). */
  playerId: string;
  since: string;
}
/** A coach asks to move a player without an account into a family account; the family decides. */
export interface LinkRequest {
  id: string;
  offlineId: string;
  offlineName: string;
  coachUsername: string;
  coachName: string;
  familyUsername: string;
  familyName: string;
  direction: 'in' | 'out';
  createdAt: string;
}
export interface Member extends Profile {
  userId: string;
  email: string;
  createdAt: string;
  connections: number;
  blocked: boolean;
  verified: boolean;
  guardian: boolean;
  consentAt: string | null;
  staff: boolean;
}
export type Result = { status?: string; ok?: boolean; moved?: number; error?: string; until?: string; username?: string };
export interface PlayerPatch {
  name?: string;
  birthYear?: number;
  level?: 'beginner' | 'intermediate' | 'advanced' | 'professional';
  hand?: 'right' | 'left';
  backhand?: 'one' | 'two';
  yearsPlaying?: '<1' | '1-3' | '3-5' | '5+';
  goals?: string;
  aiConsent?: boolean;
}
/** A family: its children and its parents (supabase/family.sql, my_family). */
export interface FamilyChild {
  id: string;
  name: string;
  birthYear: number | null;
}
export interface FamilyParent {
  userId: string;
  name: string | null;
  role: 'admin' | 'parent';
  you: boolean;
  joinedAt: string;
  /** Admin only (supabase/family-2.sql): the children this parent follows (null = every child). */
  children?: string[] | null;
  email?: string | null;
  invitedBy?: string | null;
}
export interface FamilyInfo {
  id: string;
  admin: boolean;
  children: FamilyChild[];
  parents: FamilyParent[];
  /** The current invite (admin only). */
  invite: { code: string; token: string; expiresAt: string; children?: string[] | null } | null;
}
export type FamilyEventKind =
  | 'parent_joined'
  | 'parent_removed'
  | 'parent_left'
  | 'child_added'
  | 'child_removed'
  | 'admin_changed'
  | 'coach_accepted'
  | 'coach_countered'
  | 'coach_declined'
  | 'coach_ended'
  | 'session_logged';
export interface FamilyEvent {
  id: number;
  kind: FamilyEventKind;
  actorName: string | null;
  subjectName: string | null;
  aboutYou: boolean;
  createdAt: string;
  unseen: boolean;
}
export type FamilyResult = Result & { id?: string; code?: string; token?: string; expiresAt?: string; already?: boolean };

export interface Social {
  me: MyProfile;
  myId: string;
  search(q: string): Promise<SearchHit[]>;
  connections(): Promise<Connection[]>;
  links(): Promise<LinkRequest[]>;
  send(username: string): Promise<Result>;
  respond(username: string, accept: boolean): Promise<Result>;
  remove(username: string): Promise<Result>;
  /** Coach: ask the family to take a player added without an account. */
  requestLink(offlinePlayerId: string, username: string): Promise<Result>;
  cancelLink(id: string): Promise<Result>;
  /** Family: allow or refuse it. */
  respondLink(id: string, accept: boolean): Promise<Result>;
  /** Admin: move it at once. */
  merge(offlinePlayerId: string, username: string): Promise<Result>;
  updateProfile(p: { firstName?: string; lastName?: string; details?: ProfileDetails; discoverable?: boolean; notifyLive?: boolean }): Promise<Result>;
  /** Family: their player's own details and the AI-analysis choice. */
  updatePlayer(patch: PlayerPatch): Promise<Result>;
  /** Family: hide a match they charted. */
  deleteMatch(id: string): Promise<Result>;
  /** Tell the family and coaches that a live match started (one notification per match). */
  notifyMatch(id: string): Promise<void>;
  savePush(sub: { endpoint: string; p256dh: string; auth: string; lang: string }): Promise<Result>;
  disablePush(endpoint: string): Promise<Result>;
  /** Admin. */
  members(): Promise<Member[]>;
  setFlags(username: string, flags: { blocked?: boolean; verified?: boolean }): Promise<Result>;
  removeAccount(userId: string): Promise<Result>;
  /** Fetch data again now (new access after a request was accepted). */
  refresh(): void;
  /** Family (parents): null for coaches and players. */
  family(): Promise<FamilyInfo | null>;
  addChild(first: string, last: string, birthYear: number | null): Promise<FamilyResult>;
  updateChild(id: string, patch: PlayerPatch): Promise<Result>;
  /** Date of birth, height, rankings, VO2 max… (supabase/onboarding.sql, update_player_details). null removes an answer. */
  updatePlayerDetails(id: string, patch: Record<string, unknown>): Promise<Result>;
  /** A test-result file into the player's private folder (supabase/test-results.sql). */
  uploadTestResult(player: string, file: File): Promise<boolean>;
  /** Admin: the child leaves the family (marked as removed, nothing is deleted). */
  removeChild(id: string): Promise<Result>;
  /** Admin: a new code and link; the old ones stop working. */
  newInvite(children?: string[] | null): Promise<FamilyResult>;
  /** Admin: which children another parent follows (null = every child, now and later). */
  setParentChildren(userId: string, children: string[] | null): Promise<Result>;
  /** Join a family with a code or an invite link. */
  join(key: string): Promise<FamilyResult>;
  inviteInfo(token: string): Promise<InviteInfo>;
  removeParent(userId: string): Promise<Result>;
  leave(): Promise<Result>;
  makeAdmin(userId: string): Promise<Result>;
  familyEvents(): Promise<FamilyEvent[]>;
  markFamilySeen(): Promise<Result>;
  /* ---- coaching (supabase/coaching.sql) ---- */
  coachSearch(q: string): Promise<CoachHit[]>;
  coachProfile(username: string): Promise<CoachProfile | null>;
  coaching(): Promise<CoachingOverview | null>;
  requestCoach(username: string, players: string[], sessions: number, minutes: Minutes, start: string | null, note: string): Promise<Result & { ids?: string[] }>;
  moreSessions(planId: string, sessions: number, minutes: Minutes, note: string): Promise<Result & { id?: string }>;
  cancelRequest(id: string): Promise<Result>;
  /** Coach: accept, decline or counter a pending request. Family: accept or decline a counter. */
  answerRequest(id: string, action: 'accept' | 'decline' | 'counter', counter?: { sessions: number; minutes: Minutes; start: string | null }, note?: string): Promise<Result & { planId?: string }>;
  logSession(planId: string, date: string, status: SessionStatus, note: string): Promise<Result & { used?: number }>;
  setGoal(planId: string, areas: string[], target: string, note: string): Promise<Result>;
  endPlan(planId: string): Promise<Result>;
  coachNewInvite(): Promise<Result & { token?: string; expiresAt?: string }>;
  coachInviteInfo(token: string): Promise<CoachInviteInfo>;
  coachInviteAccept(token: string, players: string[]): Promise<Result & { added?: number; coach?: string }>;
}

/* ---- Coaching: requests with a session count, plans, logged sessions, goals, coach invite links ---- */
export type Minutes = 60 | 90;
export type SessionStatus = 'held' | 'no_show' | 'cancelled';
export interface CoachCard {
  username: string;
  name: string;
  verified: boolean;
  club: string | null;
  city: string | null;
  certifications: string | null;
  bio: string | null;
  yearsCoaching: string | null;
  /** coaching-2.sql: "Turkish, English" and "juniors,adults" (missing before that file runs). */
  languages?: string | null;
  coaches?: string | null;
}
export interface CoachHit {
  username: string;
  displayName: string;
  verified: boolean;
  club: string | null;
  city: string | null;
  certifications: string | null;
}
export interface CoachProfile extends CoachCard {
  /** The players this person manages, and where each stands with this coach. */
  players: { id: string; name: string; planId: string | null; requestId: string | null }[];
}
export type RequestStatus = 'pending' | 'countered' | 'accepted' | 'declined' | 'cancelled' | 'expired';
export interface CoachRequest {
  id: string;
  kind: 'new' | 'more';
  coach: CoachCard;
  playerId: string;
  playerName: string;
  birthYear: number | null;
  planId: string | null;
  sessions: number;
  minutes: Minutes;
  startDate: string | null;
  note: string | null;
  status: RequestStatus;
  counter: { sessions: number; minutes: Minutes; startDate: string | null; note: string | null } | null;
  replyNote: string | null;
  createdAt: string;
  expiresAt: string;
  respondedAt: string | null;
  requestedByName: string | null;
  byPlayer: boolean;
}
export interface CoachGoal {
  areas: string[];
  target: string | null;
  note: string | null;
  setBy: string | null;
  setAt: string;
}
export interface CoachPlan {
  id: string;
  coach: CoachCard;
  playerId: string;
  playerName: string;
  birthYear: number | null;
  /** null: no count agreed (joined with an invite link). */
  sessions: number | null;
  minutes: Minutes | null;
  startDate: string | null;
  goal: CoachGoal | null;
  createdAt: string;
  used: number;
  history: { id: number; date: string; status: SessionStatus; note: string | null }[];
  openMore: CoachRequest | null;
}
export type CoachingOverview =
  | { side: 'coach'; requests: CoachRequest[]; plans: CoachPlan[]; invite: { token: string; expiresAt: string } | null }
  | { side: 'family'; players: { id: string; name: string; birthYear: number | null }[]; requests: CoachRequest[]; plans: CoachPlan[] };
export type CoachInviteInfo = { ok?: boolean; error?: string; coach?: Omit<CoachCard, 'username'> };
/** What an invite link shows before joining: first names only. */
export type InviteInfo = { ok?: boolean; error?: string; inviter?: string; children?: string[]; expiresAt?: string };

/* ---- Family events: the unseen count in the top bar ---- */
let famEvents: FamilyEvent[] | null = null;
const famListeners = new Set<() => void>();
export const familyEventsChanged = (rows: FamilyEvent[] | null) => {
  famEvents = rows;
  famListeners.forEach((f) => f());
};
export const getFamilyEvents = () => famEvents;
export const onFamilyEvents = (f: () => void) => {
  famListeners.add(f);
  return () => {
    famListeners.delete(f);
  };
};
/** Fetch the family events again (after a change, or when the app comes back). */
export async function loadFamilyEvents(): Promise<FamilyEvent[]> {
  const s = current;
  if (!s || s.me.kind !== 'family' || s.me.holder === 'player') return [];
  const rows = await s.familyEvents().catch(() => famEvents ?? []);
  familyEventsChanged(rows);
  return rows;
}

let current: Social | null = null;
export const setSocial = (s: Social) => {
  current = s;
};
export const getSocial = () => current;

/** The privacy notice people accept; a new version would be asked again. */
export const CONSENT_VERSION = 'privacy-2026-11b';

/* ---- Connections and link requests, shared by the top bar, the dashboard and the people screens ---- */
let conns: Connection[] | null = null;
let linkList: LinkRequest[] | null = null;
let connsKey = '';
let snapshot: { conns: Connection[] | null; links: LinkRequest[] | null } = { conns: null, links: null };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let loading: Promise<void> | null = null;

/** Fetch connections and link requests again; when access changed, documents are fetched again too. */
export function reloadConnections(): Promise<void> {
  const s = current;
  if (!s) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    try {
      const [list, links] = await Promise.all([s.connections(), s.links().catch(() => [] as LinkRequest[])]);
      const key = JSON.stringify(list.map((c) => [c.username, c.status, c.direction]));
      if (key !== connsKey) {
        if (conns !== null) s.refresh();
        connsKey = key;
      }
      // Only a real change re-renders what shows them.
      if (conns !== null && JSON.stringify(list) === JSON.stringify(conns) && JSON.stringify(links) === JSON.stringify(linkList)) return;
      conns = list;
      linkList = links;
      snapshot = { conns, links: linkList };
      listeners.forEach((f) => f());
    } catch (e) {
      console.warn('connections', e);
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** For useSyncExternalStore: polls every 20 s while anything is watching and the page is visible. */
export function subscribeConnections(f: () => void): () => void {
  listeners.add(f);
  if (!timer && current) {
    void reloadConnections();
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reloadConnections();
    }, 20000);
  }
  return () => {
    listeners.delete(f);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
export const connectionsSnapshot = () => snapshot.conns;
export const socialSnapshot = () => snapshot;

/** My profile changed (settings): everything showing it re-renders. */
export function profileChanged() {
  snapshot = { ...snapshot };
  listeners.forEach((f) => f());
}

/** Requests waiting for this person's answer. */
export const incoming = (list: Connection[] | null) => (list ?? []).filter((c) => c.status === 'pending' && c.direction === 'in');

/** A name everyone can read: first name, last name. */
export const nameOf = (p: { displayName: string }) => p.displayName;

/** How many of the profile questions are answered (a player's own questions, or a coach's). */
export function profileProgress(
  me: Pick<MyProfile, 'kind' | 'details'>,
  player?: { birthYear: number | null; level: string | null; hand: string | null; backhand: string | null } | null,
): { done: number; total: number } {
  if (me.kind === 'coach') {
    const d = me.details ?? {};
    const answers = [d.club, d.city, d.yearsCoaching];
    return { done: answers.filter(Boolean).length, total: answers.length };
  }
  const answers = [player?.birthYear, player?.level, player?.hand, player?.backhand];
  return { done: answers.filter((x) => x !== null && x !== undefined).length, total: answers.length };
}
