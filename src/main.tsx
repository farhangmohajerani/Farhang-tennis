import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { StoreProvider } from './lib/store';
import { createDemoState } from './data/demo';
import { todayISO } from './lib/schedule';
import { LocalStorageAdapter, MemoryAdapter, SupabaseAuth, supabaseConfig, type SupabaseConfig, type StorageAdapter } from './lib/storage';
import type { AppState } from './types';
import { ArtifactDbAdapter, artifactAdapter } from './lib/artifactDb';
import { SupabaseDocDb, supabaseUser } from './lib/supabaseDb';
import { roomPairing, setPairing } from './lib/pairing';
import { setTeam, type TeamMember } from './lib/team';
import { setMyPlan } from './lib/access';
import {
  CONSENT_VERSION,
  profileChanged,
  setSocial,
  type Connection,
  type Holder,
  type LinkRequest,
  type Member,
  type MyProfile,
  type ProfileDetails,
  type Result,
  type SearchHit,
  type SignupKind,
  type Social,
  type FamilyInfo,
  type CoachProfile,
  type CoachingOverview,
  type CoachInviteInfo,
  type FamilyResult,
  type FamilyEventKind,
  type InviteInfo,
} from './lib/social';
import { CoachInviteGate, InviteGate, PENDING_CINVITE, PENDING_JOIN, coachInviteTokenFromHash, inviteTokenFromHash } from './components/Invite';
import { PrivacyNoticeOverlay } from './components/PrivacyNotice';
import { Signup, type StartScreen } from './screens/Signup';
import { applySignupDraft, clearDraft, loadDraft } from './lib/signupDraft';
import { AuthPage, KindPicker, LegalLine, NameFields, Title, cleanName, namesOk, primaryCls, secondaryCls } from './components/Auth';
import { T, fa } from './lib/authText';
import { disablePush, registerWorker, setPushKeySource, setPushUser, syncPush } from './lib/push';

async function boot(adapter: StorageAdapter): Promise<AppState> {
  try {
    const loaded = await adapter.load();
    if (loaded) return loaded;
  } catch (e) {
    console.warn('Load failed, starting from seed data', e);
  }
  const seed = createDemoState(todayISO());
  if (navigator.language?.toLowerCase().startsWith('fa')) seed.settings.lang = 'fa';
  return seed;
}

function render(state: AppState, adapter: StorageAdapter) {
  root.render(
    <StrictMode>
      <StoreProvider initial={state} adapter={adapter}>
        <App />
      </StoreProvider>
    </StrictMode>,
  );
}

type Consent = { agree: boolean; guardian: boolean };
const consentOk = (kind: 'coach' | 'family', c: Consent) => c.agree && (kind === 'coach' || c.guardian);

/** Accounts from before consent was asked: the privacy notice and, for a parent, the guardian line. */
function ConsentFields({ kind, c, set }: { kind: 'coach' | 'family'; c: Consent; set: (c: Consent) => void }) {
  const [reading, setReading] = useState(false);
  const row = 'flex items-start gap-3 rounded-[14px] border-2 border-muted/40 bg-surface p-3.5 text-[16px] leading-snug';
  const box = 'mt-0.5 h-6 w-6 shrink-0 accent-[var(--tp-ink)]';
  return (
    <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0" data-testid="consent-fields">
      <label className={row}>
        <input type="checkbox" className={box} checked={c.agree} onChange={(e) => set({ ...c, agree: e.target.checked })} data-testid="consent-privacy" />
        <span>
          {T.agree}{' '}
          <button type="button" className="font-bold text-link underline" onClick={(e) => { e.preventDefault(); setReading(true); }} data-testid="open-privacy">
            {T.readNotice}
          </button>
        </span>
      </label>
      {kind === 'family' && (
        <label className={row}>
          <input type="checkbox" className={box} checked={c.guardian} onChange={(e) => set({ ...c, guardian: e.target.checked })} data-testid="consent-guardian" />
          <span>{T.guardian}</span>
        </label>
      )}
      {reading && <PrivacyNoticeOverlay lang={fa ? 'fa' : 'en'} onClose={() => setReading(false)} closeLabel={T.close} />}
    </fieldset>
  );
}

type RegisterResult = { ok?: boolean; error?: string } | null;
type Registration = { kind: SignupKind; firstName: string; lastName: string; consent: string };

/** Signed in without a profile (the admin's first sign-in, or an older sign-in): kind and name only. */
function ProfileSetup({
  initial, fixedKind, error, register, onDone, onSignOut,
}: {
  initial: { kind: SignupKind | null; firstName: string; lastName: string };
  fixedKind: 'coach' | null;
  error: string;
  register: (p: Registration) => Promise<RegisterResult>;
  onDone: () => void;
  onSignOut: () => void;
}) {
  const [kind, setKind] = useState<SignupKind | null>(fixedKind ?? initial.kind);
  const [first, setFirst] = useState(initial.firstName);
  const [last, setLast] = useState(initial.lastName);
  const [msg, setMsg] = useState(error === 'invite' ? T.inviteGone : error ? T.setupFailed : '');
  const [busy, setBusy] = useState(false);
  const ok = !!kind && namesOk(first, last);
  return (
    <AuthPage testId="profile-setup">
      {!kind ? (
        <>
          <Title title={T.personaTitle} sub={T.setupText} />
          <div className="mt-5">
            <KindPicker value={kind} onPick={setKind} testPrefix="setup-kind" />
          </div>
        </>
      ) : (
        <form
          className="mt-2 flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ok || !kind) return setMsg(T.needName);
            setBusy(true);
            setMsg('');
            try {
              const r = await register({ kind, firstName: cleanName(first), lastName: cleanName(last), consent: CONSENT_VERSION });
              if (r?.ok || r?.error === 'exists') return onDone();
              setMsg(r?.error === 'bad_name' ? T.needName : T.setupFailed);
            } catch {
              setMsg(T.setupFailed);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Title title={T.setupTitle} sub={T.setupText} />
          {fixedKind ? (
            <p className="rounded-xl bg-accent-soft px-3 py-2 text-[13px] font-semibold">📋 {T.kind_coach} — {T.adminCoach}</p>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-sunken px-3.5 py-2.5">
              <span className="font-bold">{T[`p_${kind}`]}</span>
              <button type="button" className="text-sm font-semibold text-accent" onClick={() => setKind(null)} data-testid="change-kind">
                {T.change}
              </button>
            </div>
          )}
          <NameFields kind={kind} first={first} setFirst={setFirst} last={last} setLast={setLast} />
          <LegalLine kind={kind} />
          {msg && <p className="text-[15px] font-bold text-bad" role="alert">{msg}</p>}
          <button type="submit" disabled={busy || !ok} className={primaryCls} data-testid="setup-save">
            {busy ? '…' : T.setupSave}
          </button>
          <button type="button" className={secondaryCls} onClick={onSignOut}>
            {T.signOut}
          </button>
        </form>
      )}
    </AuthPage>
  );
}

/** Accounts made before consent was asked: accept once, then continue. */
function ConsentGate({ kind, give, onDone, onSignOut }: { kind: 'coach' | 'family'; give: (guardian: boolean) => Promise<Result>; onDone: () => void; onSignOut: () => void }) {
  const [c, setC] = useState<Consent>({ agree: false, guardian: false });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <AuthPage testId="consent-gate">
      <form
        className="mt-2 flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!consentOk(kind, c)) return setMsg(c.agree ? T.needGuardian : T.needConsent);
          setBusy(true);
          setMsg('');
          try {
            const r = await give(kind === 'family' && c.guardian);
            if (r?.ok) return onDone();
            setMsg(r?.error === 'guardian_required' ? T.needGuardian : r?.error === 'consent_required' ? T.needConsent : T.setupFailed);
          } catch {
            setMsg(T.setupFailed);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Title eyebrow={T.consentTitle} title={T.privacyTitle} sub={T.consentText} />
        <ConsentFields kind={kind} c={c} set={setC} />
        {msg && <p className="text-[15px] font-bold text-bad" role="alert">{msg}</p>}
        <button type="submit" disabled={busy || !consentOk(kind, c)} className={primaryCls} data-testid="consent-accept">
          {busy ? '…' : T.accept}
        </button>
        <button type="button" className={secondaryCls} onClick={onSignOut}>
          {T.signOut}
        </button>
      </form>
    </AuthPage>
  );
}

/** The academy paused this account: nothing else opens. */
function Blocked({ onSignOut }: { onSignOut: () => void }) {
  return (
    <AuthPage
      testId="blocked"
      actions={
        <button type="button" className={secondaryCls} onClick={onSignOut} data-testid="blocked-sign-out">
          {T.signOut}
        </button>
      }
    >
      <Title title={T.blockedTitle} sub={T.blockedText} />
    </AuthPage>
  );
}

interface RawFamilyEvent {
  id: number; kind: FamilyEventKind; actor_name: string | null; subject_name: string | null; about_you: boolean; created_at: string; unseen: boolean;
}
interface RawHit {
  username: string; display_name: string; kind: 'coach' | 'family'; holder: Holder | null; verified: boolean; club: string | null; city: string | null;
  status: SearchHit['status']; direction: SearchHit['direction'];
}
interface RawConn {
  username: string; display_name: string; kind: 'coach' | 'family'; holder: Holder | null; verified: boolean; club: string | null; city: string | null;
  status: Connection['status']; direction: Connection['direction']; player_id: string; since: string;
}
interface RawLink {
  id: string; offline_id: string; offline_name: string; coach_username: string; coach_name: string; family_username: string; family_name: string; direction: 'in' | 'out'; created_at: string;
}
interface RawMember {
  user_id: string; username: string; display_name: string; kind: 'coach' | 'family'; holder: Holder | null; email: string; created_at: string; connections: number;
  blocked: boolean; verified: boolean; guardian: boolean; consent_at: string | null; staff: boolean;
}

/** Edge Functions (supabase/functions): JSON in, JSON out, with the signed-in person's token. */
async function callFunction(cfg: SupabaseConfig, auth: SupabaseAuth, name: string, body: unknown): Promise<{ status: number; data: Result & { detail?: string } }> {
  const s = await auth.refresh();
  const res = await fetch(`${cfg.url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${s?.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as Result & { detail?: string } };
}

/** A test-result file into the player's private folder (supabase/test-results.sql). */
async function uploadTestResult(cfg: SupabaseConfig, auth: SupabaseAuth, player: string, file: File): Promise<boolean> {
  const s = await auth.refresh();
  const safe = file.name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'file';
  const res = await fetch(`${cfg.url}/storage/v1/object/test-results/${encodeURIComponent(player)}/${Date.now()}-${encodeURIComponent(safe)}`, {
    method: 'POST',
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${s?.access_token}`, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' },
    body: file,
  });
  return res.ok;
}

async function startSupabase(cfg: SupabaseConfig, auth: SupabaseAuth, restart: () => void) {
  const db = new SupabaseDocDb(cfg, auth);
  let user = await supabaseUser(db, auth);
  // This device's notifications go with the person signed in (and stop at sign-out).
  void registerWorker();
  const signOut = async () => {
    db.stop();
    await Promise.race([disablePush((endpoint) => db.rpc<Result>('disable_push_subscription', { p_endpoint: endpoint })), new Promise((r) => setTimeout(r, 1500))]).catch(() => undefined);
    auth.signOut();
    window.location.reload();
  };
  // A new account goes to its profile first (the questions sign-up no longer asks).
  let fresh = false;
  let joinedFamily = false;
  let signupDone = false;
  if (!user.profile) {
    // Everyone has a profile (supabase/social-3.sql). The admin's account works as a coach.
    const fixedKind = user.role ? 'coach' : null;
    const typed = auth.signupProfile();
    const register = (x: Registration) =>
      db.rpc<RegisterResult>('register_profile_v3', { p_first: x.firstName, p_last: x.lastName, p_kind: x.kind, p_consent: x.consent });
    let error = '';
    const kind = fixedKind ?? typed.kind;
    if (typed.invite && kind === 'family' && typed.firstName.trim() && typed.lastName.trim() && typed.consent) {
      // Invited by a family's admin: a parent account in that family, without a player of its own.
      const r = await db
        .rpc<FamilyResult>('register_invited_parent', { p_key: typed.invite, p_first: typed.firstName, p_last: typed.lastName, p_consent: typed.consent })
        .catch((): FamilyResult => ({ error: 'failed' }));
      user = await supabaseUser(db, auth);
      if (r?.ok) joinedFamily = true;
      // The invite stopped working in the meantime: no account was made from it. They choose again
      // (their names were their own, not a child's, so nothing is saved for them here).
      else if (!user.profile) error = r?.error === 'invalid' ? 'invite' : r?.error ?? 'failed';
      // The account was made but joining failed (for example too many tries): show the invite again.
      else window.localStorage.setItem(PENDING_JOIN, typed.invite);
    }
    if (!user.profile && !typed.invite && kind && typed.firstName.trim() && typed.lastName.trim() && typed.consent) {
      // Typed and accepted at sign-up: save it now.
      const r = await register({ kind, firstName: typed.firstName, lastName: typed.lastName, consent: typed.consent }).catch((): RegisterResult => ({ error: 'failed' }));
      if (r?.ok || r?.error === 'exists') user = await supabaseUser(db, auth);
      else error = r?.error ?? 'failed';
    }
    if (!user.profile) {
      db.stop();
      root.render(
        <ProfileSetup
          initial={{ kind: fixedKind ?? typed.kind, firstName: typed.invite ? '' : typed.firstName, lastName: typed.invite ? '' : typed.lastName }}
          fixedKind={fixedKind}
          error={error}
          register={register}
          onDone={() => {
            window.location.hash = 'profile-welcome';
            restart();
          }}
          onSignOut={() => void signOut()}
        />,
      );
      return;
    }
    fresh = true;
    // The answers given on the sign-up screens (date of birth, height, rankings, more children…).
    const draft = loadDraft();
    if (draft && draft.kind === kind && draft.email && draft.email === user.email.trim().toLowerCase()) {
      const failed = await applySignupDraft(draft, (await user.id()) ?? '', (name, args) => db.rpc(name, args), (player, file) => uploadTestResult(cfg, auth, player, file)).catch(() => ['failed']);
      if (failed.length) console.warn('sign-up answers not saved', failed);
      user = await supabaseUser(db, auth);
      signupDone = true;
    }
    clearDraft();
  }
  const profile: MyProfile = user.profile!;
  if (profile.blocked) {
    db.stop();
    root.render(<Blocked onSignOut={() => void signOut()} />);
    return;
  }
  if (!profile.consentAt) {
    // Accounts from before consent was asked.
    db.stop();
    root.render(
      <ConsentGate
        kind={profile.kind}
        give={(guardian) => db.rpc<Result>('give_consent', { p_guardian: guardian, p_consent: CONSENT_VERSION })}
        onDone={restart}
        onSignOut={() => void signOut()}
      />,
    );
    return;
  }
  const myId = (await user.id()) ?? '';
  const fn = (name: string, body: unknown) => callFunction(cfg, auth, name, body);
  // Notifications on this device: the server holds the key pair and hands out the public half.
  setPushUser(myId);
  setPushKeySource(async () => {
    const r = await fn('notify', { action: 'publicKey' });
    return (r.data as { publicKey?: string }).publicKey ?? '';
  });
  const rpc = (name: string, args: Record<string, unknown> = {}) => db.rpc<Result>(name, args);
  const social: Social = {
    me: profile,
    myId,
    async search(q) {
      const rows = (await db.rpc<RawHit[]>('search_people_v2', { p_query: q })) ?? [];
      return rows.map((h) => ({
        username: h.username,
        displayName: h.display_name,
        kind: h.kind,
        holder: h.holder,
        verified: !!h.verified,
        club: h.club,
        city: h.city,
        status: h.status ?? null,
        direction: h.direction ?? null,
      }));
    },
    async connections() {
      const rows = (await db.rpc<RawConn[]>('my_connections_v3')) ?? [];
      return rows.map((c) => ({
        username: c.username,
        displayName: c.display_name,
        kind: c.kind,
        holder: c.holder,
        verified: !!c.verified,
        club: c.club,
        city: c.city,
        status: c.status,
        direction: c.direction,
        playerId: c.player_id,
        since: c.since,
      }));
    },
    async links() {
      const rows = (await db.rpc<RawLink[]>('my_link_requests')) ?? [];
      return rows.map(
        (l): LinkRequest => ({
          id: l.id,
          offlineId: l.offline_id,
          offlineName: l.offline_name,
          coachUsername: l.coach_username,
          coachName: l.coach_name,
          familyUsername: l.family_username,
          familyName: l.family_name,
          direction: l.direction,
          createdAt: l.created_at,
        }),
      );
    },
    send: (u) => rpc('send_request', { p_username: u }),
    respond: (u, accept) => rpc('respond_request', { p_username: u, p_accept: accept }),
    remove: (u) => rpc('remove_connection', { p_username: u }),
    requestLink: (id, u) => rpc('request_link', { p_offline: id, p_username: u }),
    cancelLink: (id) => rpc('cancel_link', { p_id: id }),
    respondLink: (id, accept) => rpc('respond_link', { p_id: id, p_accept: accept }),
    merge: (id, u) => rpc('merge_offline_player', { p_offline: id, p_username: u }),
    async updateProfile(p) {
      const r = await rpc('update_my_profile_v2', {
        p_first: p.firstName ?? null,
        p_last: p.lastName ?? null,
        p_details: p.details ?? null,
        p_discoverable: p.discoverable ?? null,
        p_notify_live: p.notifyLive ?? null,
      });
      if (r?.ok) {
        // The database's copy is the truth (it tidies names and answers).
        const fresh = await db.rpc<Partial<MyProfile> | null>('my_profile').catch(() => null);
        if (fresh?.username) {
          Object.assign(social.me, {
            displayName: fresh.displayName ?? social.me.displayName,
            firstName: fresh.firstName ?? social.me.firstName,
            lastName: fresh.lastName ?? social.me.lastName,
            details: (fresh.details as ProfileDetails) ?? social.me.details,
            discoverable: fresh.discoverable ?? social.me.discoverable,
            notifyLive: fresh.notifyLive ?? social.me.notifyLive,
          });
        }
        adapter.myName = social.me.displayName;
        if (p.firstName !== undefined || p.lastName !== undefined) void db.poll();
        profileChanged();
      }
      return r;
    },
    async updatePlayer(patch) {
      const r = await rpc('family_update_player', { p_patch: patch });
      if (r?.ok) {
        if (patch.name) {
          social.me.displayName = patch.name.trim();
          adapter.myName = social.me.displayName;
          profileChanged();
        }
        void db.poll();
      }
      return r;
    },
    deleteMatch: (id) => rpc('family_delete_match', { p_id: id }),
    async notifyMatch(id) {
      try {
        const r = await fn('notify', { matchId: id });
        if (r.status >= 400 && r.status !== 404) console.warn('notify', r.status, r.data);
      } catch (e) {
        console.warn('notify', e);
      }
    },
    savePush: (x) => rpc('save_push_subscription', { p_endpoint: x.endpoint, p_p256dh: x.p256dh, p_auth: x.auth, p_lang: x.lang, p_user_agent: navigator.userAgent.slice(0, 300) }),
    disablePush: (endpoint) => rpc('disable_push_subscription', { p_endpoint: endpoint }),
    async members() {
      const rows = (await db.rpc<RawMember[]>('admin_profiles_v3')) ?? [];
      return rows.map(
        (m): Member => ({
          userId: m.user_id,
          username: m.username,
          displayName: m.display_name,
          kind: m.kind,
          holder: m.holder,
          email: m.email,
          createdAt: m.created_at,
          connections: m.connections,
          blocked: !!m.blocked,
          verified: !!m.verified,
          guardian: !!m.guardian,
          consentAt: m.consent_at,
          staff: !!m.staff,
        }),
      );
    },
    setFlags: (u, f) => rpc('admin_set_flags', { p_username: u, p_blocked: f.blocked ?? null, p_verified: f.verified ?? null }),
    async removeAccount(userId) {
      const r = await fn('delete-account', { userId });
      if (r.status >= 400 || !r.data.ok) return { error: r.data.error || `http_${r.status}` };
      return { ok: true };
    },
    refresh: () => void db.poll(),
    family: () => db.rpc<FamilyInfo | null>('my_family'),
    // Family changes add or remove players this person can see: fetch the data again.
    async addChild(first, last, birthYear) {
      const r = await db.rpc<FamilyResult>('family_add_child', { p_first: first, p_last: last, p_birth_year: birthYear });
      if (r?.ok) void db.poll();
      return r;
    },
    async updateChild(id, patch) {
      const r = await rpc('family_update_child', { p_player: id, p_patch: patch });
      if (r?.ok) void db.poll();
      return r;
    },
    async removeChild(id) {
      const r = await rpc('family_remove_child', { p_player: id });
      if (r?.ok) void db.poll();
      return r;
    },
    newInvite: (children) => db.rpc<FamilyResult>('family_new_invite', { p_children: children ?? null }),
    setParentChildren: (userId, children) => rpc('family_set_parent_children', { p_user: userId, p_children: children }),
    async updatePlayerDetails(id, patch) {
      const r = await rpc('update_player_details', { p_player: id, p_patch: patch });
      if (r?.ok) void db.poll();
      return r;
    },
    uploadTestResult: (player, file) => uploadTestResult(cfg, auth, player, file),
    async join(key) {
      const r = await db.rpc<FamilyResult>('family_join', { p_key: key });
      if (r?.ok) void db.poll();
      return r;
    },
    inviteInfo: (token) => db.rpc<InviteInfo>('family_invite_info', { p_token: token }),
    removeParent: (userId) => rpc('family_remove_parent', { p_user: userId }),
    async leave() {
      const r = await rpc('family_leave');
      if (r?.ok) void db.poll();
      return r;
    },
    makeAdmin: (userId) => rpc('family_make_admin', { p_user: userId }),
    async familyEvents() {
      const rows = (await db.rpc<RawFamilyEvent[]>('my_family_events')) ?? [];
      return rows.map((e) => ({
        id: e.id,
        kind: e.kind,
        actorName: e.actor_name,
        subjectName: e.subject_name,
        aboutYou: !!e.about_you,
        createdAt: e.created_at,
        unseen: !!e.unseen,
      }));
    },
    markFamilySeen: () => rpc('family_mark_seen'),
    async coachSearch(q) {
      const rows = (await db.rpc<{ username: string; display_name: string; verified: boolean; club: string | null; city: string | null; certifications: string | null }[]>('coach_search', { p_query: q })) ?? [];
      return rows.map((h) => ({ username: h.username, displayName: h.display_name, verified: !!h.verified, club: h.club, city: h.city, certifications: h.certifications }));
    },
    coachProfile: (u) => db.rpc<CoachProfile | null>('coach_profile', { p_username: u }),
    coaching: () => db.rpc<CoachingOverview | null>('coaching_overview'),
    requestCoach: (u, players, sessions, minutes, start, note) =>
      db.rpc('coaching_request', { p_username: u, p_players: players, p_sessions: sessions, p_minutes: minutes, p_start: start, p_note: note || null }),
    moreSessions: (plan, sessions, minutes, note) => db.rpc('coaching_more', { p_plan: plan, p_sessions: sessions, p_minutes: minutes, p_note: note || null }),
    cancelRequest: (id) => rpc('coaching_cancel', { p_id: id }),
    // Accepting gives the coach access to the player (or the family's access to the plan): fetch the data again.
    async answerRequest(id, action, counter, note) {
      const r = await db.rpc<Result & { planId?: string }>('coaching_answer', {
        p_id: id,
        p_action: action,
        p_sessions: counter?.sessions ?? null,
        p_minutes: counter?.minutes ?? null,
        p_start: counter?.start ?? null,
        p_note: note || null,
      });
      if (r?.ok && action === 'accept') void db.poll();
      return r;
    },
    logSession: (plan, date, status, note) => db.rpc('coaching_log_session', { p_plan: plan, p_date: date, p_status: status, p_note: note || null }),
    setGoal: (plan, areas, target, note) => rpc('coaching_set_goal', { p_plan: plan, p_areas: areas, p_target: target || null, p_note: note || null }),
    async endPlan(plan) {
      const r = await rpc('coaching_end', { p_plan: plan });
      if (r?.ok) void db.poll();
      return r;
    },
    coachNewInvite: () => db.rpc('coach_new_invite'),
    coachInviteInfo: (token) => db.rpc<CoachInviteInfo>('coach_invite_info', { p_token: token }),
    async coachInviteAccept(token, players) {
      const r = await db.rpc<Result & { added?: number; coach?: string }>('coach_invite_accept', { p_token: token, p_players: players });
      if (r?.ok) void db.poll();
      return r;
    },
  };
  setSocial(social);
  const adapter = new ArtifactDbAdapter(db, user, `Online (Supabase) — each coach sees their connected players, each family their own player`);
  adapter.social = true;
  adapter.myName = profile.displayName;
  const rest = async (path: string, init: RequestInit = {}) => {
    const s = await auth.refresh();
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${s?.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(init.headers as Record<string, string>) },
    });
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res;
  };
  // The account's own plan (a parent's Family plan). Missing table or no plan = no plan.
  try {
    const rows = (await (await rest(`subscriptions?select=plan,expires_at&user_id=eq.${myId}`)).json()) as { plan: 'coach' | 'family'; expires_at: string | null }[];
    if (rows[0]) setMyPlan({ plan: rows[0].plan, until: rows[0].expires_at });
  } catch {
    /* subscriptions not set up */
  }
  setTeam({
    myEmail: user.email,
    signOut: () => void signOut(),
    async parents(ids) {
      if (!ids.length) return [];
      const emails = await db.rpc<{ id: string; email: string }[]>('user_emails', { p_ids: ids });
      let subs: { user_id: string; plan: 'coach' | 'family'; expires_at: string | null }[] = [];
      try {
        subs = (await (await rest('subscriptions?select=user_id,plan,expires_at')).json()) as typeof subs;
      } catch {
        /* subscriptions not set up */
      }
      return ids.map((id) => {
        const sub = subs.find((x) => x.user_id === id);
        return { userId: id, email: emails.find((e) => e.id === id)?.email ?? '', plan: sub ? { plan: sub.plan, until: sub.expires_at } : null };
      });
    },
    async setPlan(userId, plan) {
      if (!plan) {
        await rest(`subscriptions?user_id=eq.${userId}`, { method: 'DELETE' });
        return;
      }
      await rest('subscriptions?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: userId, plan: plan.plan, expires_at: plan.until, source: 'manual', updated_at: new Date().toISOString() }),
      });
    },
    async deleteAccount() {
      // supabase/functions/delete-account; projects set up before it have the database function instead.
      await Promise.race([disablePush((endpoint) => db.rpc<Result>('disable_push_subscription', { p_endpoint: endpoint })), new Promise((r) => setTimeout(r, 1500))]).catch(() => undefined);
      const r = await fn('delete-account', {});
      if (r.status === 404) await db.rpc('delete_my_account');
      else if (r.status >= 400 || !r.data.ok) throw new Error(r.data.error === 'failed' && r.data.detail ? r.data.detail : r.data.error || `HTTP ${r.status}`);
      db.stop();
      auth.signOut();
    },
    async list() {
      const staff = (await (await rest('staff?select=user_id,email,role&order=email')).json()) as { user_id: string; email: string; role: 'admin' | 'coach' }[];
      const invites = user.role === 'admin' ? ((await (await rest('staff_invites?select=email,role,code&used_at=is.null&order=email')).json()) as { email: string; role: 'admin' | 'coach'; code: string }[]) : [];
      let requests: { user_id: string; email: string }[] = [];
      if (user.role === 'admin') {
        try {
          requests = (await (await rest('staff_requests?select=user_id,email&order=created_at')).json()) as typeof requests;
        } catch {
          /* table not set up yet */
        }
      }
      return [
        ...requests.filter((r) => !staff.some((x) => x.user_id === r.user_id)).map((r): TeamMember => ({ email: r.email, role: 'coach', pending: true, requested: true, userId: r.user_id })),
        ...staff.map((s): TeamMember => ({ email: s.email, role: s.role, pending: false, userId: s.user_id })),
        ...invites.map((i): TeamMember => ({ ...i, pending: true })),
      ];
    },
    async invite(email, role) {
      const r = await db.rpc<{ code: string }>('staff_invite', { p_email: email, p_role: role });
      return { code: r.code };
    },
    async changePassword(password) {
      await auth.updatePassword(password);
    },
    async approve(m) {
      await db.rpc('approve_coach', { p_user: m.userId, p_role: 'coach' });
    },
    async remove(m) {
      if (m.requested) await rest(`staff_requests?user_id=eq.${m.userId}`, { method: 'DELETE' });
      else if (m.pending) await rest(`staff_invites?email=eq.${encodeURIComponent(m.email)}`, { method: 'DELETE' });
      else await rest(`staff?user_id=eq.${m.userId}`, { method: 'DELETE' });
    },
  });
  // Families chart their own player's matches through a checked database function (supabase/social.sql).
  adapter.familyWriter = { save: (match) => db.rpc('family_save_match', { p_match: match }) };
  // A live match this person just started: tell the family and coaches once (supabase/functions/notify).
  const announced = new Set<string>();
  adapter.onSaved = (coll, body) => {
    const id = typeof body.id === 'string' ? body.id : '';
    if (coll !== 'matches' || body.status !== 'live' || !id || announced.has(id)) return;
    if (body.scorerId && body.scorerId !== myId) return;
    const started = Date.parse(String(body.createdAt ?? ''));
    if (!started || Date.now() - started > 6 * 3600 * 1000) return;
    announced.add(id);
    void social.notifyMatch(id);
  };
  const state = await adapter.load();
  void syncPush(social.savePush, state.settings.lang);
  // Signed in to accept an invite: open it now.
  const pending = window.localStorage.getItem(PENDING_JOIN);
  if (pending) window.localStorage.removeItem(PENDING_JOIN);
  const pendingCoach = window.localStorage.getItem(PENDING_CINVITE);
  if (pendingCoach) window.localStorage.removeItem(PENDING_CINVITE);
  // An invite link opened before signing up goes first; then "You're all set" after the sign-up screens.
  if (pending) window.location.hash = 'join-' + pending;
  else if (pendingCoach && /^[0-9a-f]{64}$/.test(pendingCoach)) window.location.hash = 'cinvite-' + pendingCoach;
  else if (signupDone) window.location.hash = user.profile?.kind === 'coach' ? 'coach-setup' : 'welcome';
  else if (joinedFamily) window.location.hash = 'family-joined';
  else if (fresh) window.location.hash = 'profile-welcome';
  render(state, adapter);
}

const root = createRoot(document.getElementById('root')!);

(async () => {
  // Inside claude.ai: shared academy database (falls back to browser demo storage if unavailable).
  const shared = await artifactAdapter().catch(() => null);
  if (shared) {
    const p = roomPairing();
    if (p) setPairing(p);
    render(await shared.load(), shared);
    return;
  }
  const cfg = supabaseConfig();
  if (cfg) {
    const auth = new SupabaseAuth(cfg);
    // The family code is checked before the account exists (supabase/onboarding.sql, family_code_info).
    const codeInfo = (code: string) =>
      fetch(`${cfg.url}/rest/v1/rpc/family_code_info`, {
        method: 'POST',
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_code: code }),
      }).then((r) => (r.ok ? r.json() : { error: 'failed' }));
    const SignIn = (p: { auth: SupabaseAuth; onDone: () => void; screen?: StartScreen; notice?: string }) => <Signup {...p} codeInfo={codeInfo} />;
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const linkType = h.get('type');
    const linkError = h.get('error_code') || h.get('error');
    if (linkError) history.replaceState(null, '', window.location.pathname + window.location.search);
    // Only an email-link hash (#access_token=… / #error=…) is cleared; a normal page hash
    // (#planner, #session-…) is kept so a refresh stays on the same page.
    const authHash = /(^|[#&])(access_token|error|error_code|type)=/.test(window.location.hash);
    const fromLink = auth.fromUrl();
    const go = () => {
      if (authHash && /(access_token|error|type)=/.test(window.location.hash)) window.location.hash = '';
      void startSupabase(cfg, auth, go).catch((e) => {
        console.error(e);
        root.render(<SignIn auth={auth} onDone={go} screen="signin" />);
      });
    };
    const deleted = window.location.hash === '#account-deleted';
    if (deleted) history.replaceState(null, '', window.location.pathname + window.location.search);
    if (deleted) root.render(<SignIn auth={auth} onDone={go} notice={T.deleted} />);
    else if (linkError) root.render(<SignIn auth={auth} onDone={go} notice={T.expired} />);
    else if (fromLink && linkType === 'recovery') root.render(<SignIn auth={auth} onDone={go} screen="recovery" />);
    else if (fromLink && (linkType === 'signup' || linkType === 'invite' || linkType === 'email_change')) go();
    else if (await auth.refresh()) go();
    else if (inviteTokenFromHash()) {
      // An invite link opened before signing in: who invited them, then their own account.
      const token = inviteTokenFromHash()!;
      const info = (url: string) => (t: string) =>
        fetch(`${url}/rest/v1/rpc/family_invite_info`, {
          method: 'POST',
          headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_token: t }),
        }).then((r) => (r.ok ? (r.json() as Promise<InviteInfo>) : { error: 'failed' }));
      root.render(
        <InviteGate
          token={token}
          auth={auth}
          info={info(cfg.url)}
          onDone={go}
          onSignIn={() => {
            window.localStorage.setItem(PENDING_JOIN, token);
            root.render(<SignIn auth={auth} onDone={go} screen="signin" />);
          }}
          onLeave={() => {
            history.replaceState(null, '', window.location.pathname + window.location.search);
            root.render(<SignIn auth={auth} onDone={go} />);
          }}
        />,
      );
    } else if (coachInviteTokenFromHash()) {
      // A coach's invite link opened before signing in: who it's from, then sign in or create an account.
      const token = coachInviteTokenFromHash()!;
      const leave = () => {
        history.replaceState(null, '', window.location.pathname + window.location.search);
        root.render(<SignIn auth={auth} onDone={go} />);
      };
      root.render(
        <CoachInviteGate
          token={token}
          info={(t) =>
            fetch(`${cfg.url}/rest/v1/rpc/coach_invite_info`, {
              method: 'POST',
              headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ p_token: t }),
            }).then((r) => (r.ok ? (r.json() as Promise<CoachInviteInfo>) : { error: 'failed' }))
          }
          onAccept={() => {
            // Accept starts creating an account; the invite opens once it is made.
            window.localStorage.setItem(PENDING_CINVITE, token);
            history.replaceState(null, '', window.location.pathname + window.location.search);
            root.render(<SignIn auth={auth} onDone={go} screen="signup" />);
          }}
          onSignIn={() => {
            window.localStorage.setItem(PENDING_CINVITE, token);
            history.replaceState(null, '', window.location.pathname + window.location.search);
            root.render(<SignIn auth={auth} onDone={go} screen="signin" />);
          }}
          onLeave={leave}
        />,
      );
    } else root.render(<SignIn auth={auth} onDone={go} />);
    return;
  }
  const local: StorageAdapter = LocalStorageAdapter.available() ? new LocalStorageAdapter() : new MemoryAdapter();
  render(await boot(local), local);
})();
