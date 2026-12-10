/**
 * Minimal in-memory stand-in for the Supabase endpoints the app uses: auth, PostgREST on `docs`,
 * `staff` and `subscriptions`, the RPCs of supabase/social.sql and social-2.sql (usernames,
 * connections, consents, privacy, approvals, moderation, push devices) with the same access rules,
 * and the two Edge Functions. Used by the e2e tests; the real rules are tested in SQL separately.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { handle as deleteAccountFunction } from '../supabase/functions/delete-account/index.ts';
import { handle as notifyFunction } from '../supabase/functions/notify/index.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const USERNAME = /^[a-z0-9][a-z0-9_.]{2,23}$/;
/** The service role key (edge functions): passes every access rule. */
export const SERVICE_KEY = 'service-role-test-key';

/* ---- the PostgREST filters the app and the edge function use: eq, like (* wildcard), in, data->>key ---- */
function filtersOf(url) {
  const out = [];
  for (const [key, v] of url.searchParams) {
    if (['select', 'order', 'on_conflict', 'limit', 'offset'].includes(key)) continue;
    const m = /^(eq|like|in|is)\.([\s\S]*)$/.exec(v);
    if (!m) throw new Error(`mock: unsupported filter ${key}=${v}`);
    out.push({ key, op: m[1], arg: m[2] });
  }
  return out;
}
function fieldOf(row, key) {
  const j = /^(\w+)->>(\w+)$/.exec(key);
  const v = j ? row[j[1]]?.[j[2]] : row[key];
  return v === undefined || v === null ? null : String(v);
}
function inList(arg) {
  const body = arg.replace(/^\(/, '').replace(/\)$/, '');
  const out = [];
  let cur = '';
  let quoted = false;
  for (const ch of body) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
const likeRe = (pat) => new RegExp('^' + [...pat].map((ch) => (ch === '*' || ch === '%' ? '.*' : ch === '_' ? '.' : ch.replace(/[.+?^${}()|[\]\\/]/g, '\\$&'))).join('') + '$', 's');
const passes = (row, filters) =>
  filters.every(({ key, op, arg }) => {
    const v = fieldOf(row, key);
    if (op === 'eq') return v === arg;
    if (op === 'like') return v !== null && likeRe(arg).test(v);
    if (op === 'is') return arg === 'null' ? v === null : v === arg;
    return v !== null && inList(arg).includes(v);
  });
const pick = (rows, url) => {
  const cols = (url.searchParams.get('select') ?? '').split(',');
  return rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]])));
};

export function startMockSupabase(port = 4300, ownerEmail = 'owner@example.com') {
  const users = new Map(); // email -> {id, email, password, meta}
  const tokens = new Map(); // token -> user
  const staff = new Map(); // user_id -> {user_id, email, role}
  const invites = new Map([[ownerEmail, { email: ownerEmail, role: 'admin', used_at: null }]]);
  const docs = new Map(); // path -> {path, data, updated_at}
  const subs = new Map(); // user_id -> {user_id, plan, expires_at, source}
  const profiles = new Map(); // user_id -> {user_id, username, display_name, kind, created_at, discoverable, blocked, verified, notify_live, guardian, consent_version, consent_at}
  const connections = new Map(); // `${coach}|${family}` -> {coach_id, family_id, status, requested_by, created_at, responded_at, closed_by}
  const links = new Map(); // id -> {id, coach_id, family_id, offline_id, offline_name, status, created_at, responded_at}
  const pushSubs = new Map(); // endpoint -> {endpoint, user_id, p256dh, auth, lang, user_agent, created_at, disabled_at}
  const matchNotes = new Map(); // match_id -> {match_id, sent_by, sent_at}
  const appKeys = new Map([['app_url', { name: 'app_url', value: 'https://example.com/app/' }]]); // name -> {name, value} (server only)
  // Families (supabase/family.sql): rows are never deleted, removal stamps removed_at.
  const families = new Map(); // id -> {id, created_by, created_at}
  const familyParents = []; // {family_id, user_id, role, joined_at, removed_at, removed_by}
  const familyChildren = []; // {family_id, player_id, added_by, added_at, removed_at, removed_by}
  const codeLookups = []; // {at, ok}: family codes checked before signing up (supabase/onboarding.sql)
  // supabase/onboarding.sql, clean_player_extra: {clean} or {error}. null removes an answer.
  const EXTRA_NUMS = {
    heightCm: [50, 250, 0], weightKg: [10, 250, 1], utr: [1, 16.5, 2], itfJunior: [1, 9999, 0], itfPro: [1, 9999, 0],
    te12: [1, 9999, 0], te14: [1, 9999, 0], te16: [1, 9999, 0], motherCm: [100, 230, 0], fatherCm: [100, 230, 0],
    tourSingles: [1, 9999, 0], tourDoubles: [1, 9999, 0], vo2max: [10, 95, 1],
  };
  const cleanPlayerExtra = (p) => {
    const v = {};
    for (const [k, x] of Object.entries(p)) {
      if (x === null) {
        if (k in EXTRA_NUMS || ['birthDate', 'tour', 'healthConsent'].includes(k)) v[k] = null;
        continue;
      }
      if (k in EXTRA_NUMS) {
        const [lo, hi, dp] = EXTRA_NUMS[k];
        if (typeof x !== 'number' || x < lo || x > hi) return { error: `bad_${k}` };
        v[k] = Math.round(x * 10 ** dp) / 10 ** dp;
      } else if (k === 'birthDate') {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x));
        const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
        const age = d && (now() - d.getTime()) / (365.25 * 86400e3);
        if (!d || d.toISOString().slice(0, 10) !== x || age < 3 || age > 90) return { error: 'bad_birthDate' };
        v.birthDate = x;
        v.birthYear = +m[1];
      } else if (k === 'tour') {
        if (!['atp', 'wta'].includes(x)) return { error: 'bad_tour' };
        v.tour = x;
      } else if (k === 'healthConsent') {
        if (typeof x !== 'boolean') return { error: 'bad_healthConsent' };
        v.healthConsent = x;
      }
    }
    if (typeof v.vo2max === 'number' && v.healthConsent !== true) return { error: 'health_consent_required' };
    return { clean: v };
  };
  const familyInvites = new Map(); // code -> {code, token, family_id, created_by, created_at, expires_at, used_at, used_by, revoked_at}
  const familyAttempts = []; // {user_id, at}
  const familyEvents = []; // {id, family_id, kind, actor, subject_user, subject_player, subject_name, created_at}
  const familySeen = new Map(); // user_id -> iso
  // Coaching (supabase/coaching.sql): plans end, requests close; nothing is deleted.
  const coachPlans = []; // {id, coach_id, player_id, sessions, minutes, start_date, goal, created_by, created_at, ended_at, ended_by}
  const coachRequests = []; // {id, kind, coach_id, player_id, plan_id, requested_by, sessions, minutes, start_date, note, status, counter, reply_note, created_at, expires_at, responded_at, responded_by}
  const coachSessions = []; // {id, plan_id, on_date, status, note, logged_by, created_at}
  const coachInvites = new Map(); // token -> {token, coach_id, created_at, expires_at, revoked_at}
  /** What the notify function sent (the push services are not called in tests). */
  const pushes = [];
  let clock = 0;
  // Starts now (whole second), then one second per change, so the order of changes is always clear.
  const start = Math.floor(Date.now() / 1000) * 1000;
  const stamp = () => new Date(start + ++clock * 1000).toISOString();
  const now = () => new Date(start + clock * 1000).getTime();

  const role = (u) => staff.get(u?.id)?.role ?? null;
  const isAdmin = (u) => role(u) === 'admin';
  const myKind = (u) => profiles.get(u?.id)?.kind ?? null;
  const blocked = (u) => profiles.get(u?.id)?.blocked === true;
  const createdOk = (u, data) => data?.createdBy === undefined || data?.createdBy === null || data.createdBy === u?.id;
  const byUsername = (name) => [...profiles.values()].find((p) => p.username === String(name ?? '').trim().toLowerCase()) ?? null;
  const parentOf = (p) => p.split('/').slice(0, -1).join('/');
  const seg = (path) => path.split('/')[3];
  const isPlayerPath = (path) => path.startsWith('academy/data/players/');

  /* ---- access rules: the earlier staff rules OR the social rules (supabase/social.sql) ---- */
  const docPlayer = (path, data) => (isPlayerPath(path) ? seg(path) : /^academy\/data\/(plans|logs|tournaments|matches)\//.test(path) ? data?.playerId ?? null : null);
  const canCoachPlayer = (u, p) => {
    if (!u || !p || blocked(u)) return false;
    if (coachPlans.some((c) => c.coach_id === u.id && c.player_id === p && !c.ended_at)) return true;
    if (UUID.test(p)) return connections.get(`${u.id}|${p}`)?.status === 'accepted';
    const d = docs.get(`academy/data/players/${p}`)?.data;
    return !!d && d.ownerId === u.id && d.archived !== true;
  };
  const activeParent = (uid) => familyParents.find((fp) => fp.user_id === uid && !fp.removed_at) ?? null;
  const myFamilyId = (u) => activeParent(u?.id)?.family_id ?? null;
  const isFamilyAdmin = (u) => activeParent(u?.id)?.role === 'admin';
  // supabase/family-2.sql: the admin follows every child, another parent the children chosen (null = all).
  const follows = (fp, p) => fp.role === 'admin' || fp.children == null || fp.children.includes(p);
  const isFamilyOf = (u, p) => {
    const fp = activeParent(u?.id);
    return !!fp && follows(fp, p) && familyChildren.some((c) => c.family_id === fp.family_id && c.player_id === p && !c.removed_at);
  };
  const cleanChildren = (fam, list) =>
    list == null ? null : familyChildren.filter((c) => c.family_id === fam && !c.removed_at && list.includes(c.player_id)).map((c) => c.player_id);
  const childrenOf = (fam, allowed) => familyChildren.filter((c) => c.family_id === fam && !c.removed_at && (allowed == null || allowed.includes(c.player_id)));
  const canSeePlayer = (u, p) =>
    !!p && ((p === u?.id && !familyChildren.some((c) => c.player_id === p)) || isFamilyOf(u, p) || canCoachPlayer(u, p));
  const ownOffline = (u, path, data) => isPlayerPath(path) && !UUID.test(seg(path)) && data?.ownerId === u?.id && data?.archived !== true && !blocked(u);
  const staffRead = (u, path) => !!role(u) || path.startsWith(`family/${u?.id}/`);
  const staffWrite = (u, path) => isAdmin(u) || (role(u) === 'coach' && !path.startsWith('academy/library/') && path !== 'academy/config');
  const canRead = (u, path, data) =>
    staffRead(u, path) ||
    path.startsWith('academy/library/') ||
    path === 'academy/config' ||
    (path.startsWith('academy/data/') && canSeePlayer(u, docPlayer(path, data))) ||
    ownOffline(u, path, data);
  const canInsert = (u, path, data) =>
    staffWrite(u, path) ||
    (path.startsWith('academy/data/') && createdOk(u, data) && (canCoachPlayer(u, docPlayer(path, data)) || (ownOffline(u, path, data) && myKind(u) === 'coach')));
  const canUpdate = (u, path, oldData, newData) =>
    staffWrite(u, path) || (path.startsWith('academy/data/') && canCoachPlayer(u, docPlayer(path, oldData)) && canCoachPlayer(u, docPlayer(path, newData)));
  const canDelete = (u, path, data) =>
    staffWrite(u, path) ||
    (path.startsWith('academy/data/') && !(isPlayerPath(path) && UUID.test(seg(path))) && createdOk(u, data) && canCoachPlayer(u, docPlayer(path, data)));

  const issue = (u) => {
    const t = crypto.randomBytes(16).toString('hex');
    tokens.set(t, u);
    const payload = Buffer.from(JSON.stringify({ sub: u.id, email: u.email, user_metadata: u.meta ?? {}, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
    return { access_token: `x.${payload}.${t}`, refresh_token: t, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: u.email } };
  };
  const SERVICE = { id: 'service', email: '', service: true };
  const who = (req) => {
    const authz = req.headers.authorization ?? '';
    if (authz === `Bearer ${SERVICE_KEY}` || (!authz && req.headers.apikey === SERVICE_KEY)) return SERVICE;
    const t = authz.split('.').pop();
    return tokens.get(t) ?? null;
  };
  /** Remove an account the way auth.users' "on delete cascade" does. */
  const dropUser = (id) => {
    for (const [k, c] of connections) if (c.coach_id === id || c.family_id === id) connections.delete(k);
    for (const [k, l] of links) if (l.coach_id === id || l.family_id === id) links.delete(k);
    for (const [k, x] of pushSubs) if (x.user_id === id) pushSubs.delete(k);
    profiles.delete(id);
    staff.delete(id);
    subs.delete(id);
    for (const [email, x] of users) if (x.id === id) users.delete(email);
    for (const [t, x] of tokens) if (x.id === id) tokens.delete(t);
  };
  // Like the docs_keep_created_by trigger: who created a document never changes.
  const putDoc = (path, data) => {
    const old = docs.get(path)?.data;
    const next = old && 'createdBy' in old ? { ...data, createdBy: old.createdBy } : data;
    docs.set(path, { path, parent: parentOf(path), data: next, updated_at: stamp() });
  };
  // supabase/family-2.sql (keep_player_details): writes from the app keep a player's details as they were.
  const DETAIL_KEYS = ['birthDate', 'heightCm', 'weightKg', 'utr', 'itfJunior', 'itfPro', 'te12', 'te14', 'te16', 'motherCm', 'fatherCm', 'tour', 'tourSingles', 'tourDoubles', 'vo2max', 'healthConsent'];
  const appPutDoc = (path, data) => {
    if (!path.startsWith('academy/data/players/')) return putDoc(path, data);
    const old = docs.get(path)?.data ?? {};
    const next = { ...data };
    for (const k of DETAIL_KEYS) {
      if (k in old) next[k] = old[k];
      else delete next[k];
    }
    putDoc(path, next);
  };
  const newProfile = (u, name, display, kind, extra = {}) => ({
    user_id: u.id,
    username: name,
    display_name: display,
    first_name: display.split(' ')[0] ?? display,
    last_name: display.split(' ').slice(1).join(' ') || null,
    holder: kind === 'family' ? 'parent' : null,
    details: {},
    kind,
    created_at: stamp(),
    discoverable: kind === 'coach',
    blocked: false,
    verified: false,
    notify_live: true,
    guardian: false,
    consent_version: null,
    consent_at: null,
    ...extra,
  });
  const familyPlayer = (u, name, display, a) => {
    const year = new Date().getFullYear();
    const by = Number(a.p_birth_year);
    putDoc(`academy/data/players/${u.id}`, {
      id: u.id,
      name: display,
      birthYear: by >= year - 90 && by <= year - 3 ? by : year - 12,
      level: 'beginner',
      hand: 'right',
      backhand: 'two',
      coachId: '',
      parentId: '',
      parentIds: [],
      goals: '',
      accountId: u.id,
      username: name,
      aiConsent: false,
    });
  };
  const pairOf = (u, other) => (myKind(u) === 'coach' ? `${u.id}|${other}` : `${other}|${u.id}`);
  const moveOffline = (off, familyId) => {
    const pdoc = docs.get(`academy/data/players/${off}`);
    let moved = 0;
    for (const d of docs.values()) {
      if (/^academy\/data\/(plans|logs|tournaments|matches)\//.test(d.path) && d.data.playerId === off) {
        d.data = { ...d.data, playerId: familyId };
        d.updated_at = stamp();
        moved++;
      }
    }
    const famDoc = docs.get(`academy/data/players/${familyId}`);
    if (famDoc && pdoc && 'level' in pdoc.data) {
      famDoc.data = { ...famDoc.data, level: pdoc.data.level, goals: pdoc.data.goals };
      famDoc.updated_at = stamp();
    }
    if (pdoc) {
      pdoc.data = { ...pdoc.data, archived: true, mergedInto: familyId };
      pdoc.updated_at = stamp();
    }
    return moved;
  };

  const checkPlayerPatch = (patch) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { error: 'bad_patch' };
    const year = new Date().getFullYear();
    const clean = {};
    if ('name' in patch) {
      const n = String(patch.name ?? '').trim();
      if (n.length < 1 || n.length > 60) return { error: 'bad_name' };
      clean.name = n;
    }
    if ('birthYear' in patch) {
      if (typeof patch.birthYear !== 'number' || patch.birthYear < year - 90 || patch.birthYear > year - 3) return { error: 'bad_year' };
      clean.birthYear = Math.trunc(patch.birthYear);
    }
    if ('hand' in patch) {
      if (!['right', 'left'].includes(patch.hand)) return { error: 'bad_hand' };
      clean.hand = patch.hand;
    }
    if ('backhand' in patch) {
      if (!['one', 'two'].includes(patch.backhand)) return { error: 'bad_backhand' };
      clean.backhand = patch.backhand;
    }
    if ('level' in patch) {
      if (!['beginner', 'intermediate', 'advanced', 'professional'].includes(patch.level)) return { error: 'bad_level' };
      clean.level = patch.level;
    }
    if ('yearsPlaying' in patch) {
      if (!['<1', '1-3', '3-5', '5+'].includes(patch.yearsPlaying)) return { error: 'bad_years' };
      clean.yearsPlaying = patch.yearsPlaying;
    }
    if ('goals' in patch) clean.goals = String(patch.goals ?? '').trim().slice(0, 500);
    if ('aiConsent' in patch) {
      if (typeof patch.aiConsent !== 'boolean') return { error: 'bad_consent' };
      clean.aiConsent = patch.aiConsent;
    }
    return { clean };
  };
  const parentName = (uid) => {
    const pr = profiles.get(uid);
    if (!pr) return null;
    const own = String(pr.details?.parentName ?? '').trim();
    if (own) return own;
    return pr.holder !== 'parent' || !docs.has(`academy/data/players/${uid}`) ? pr.display_name : null;
  };
  const familyLog = (u, fam, kind, subjectUser, subjectPlayer, subjectName) =>
    familyEvents.push({ id: familyEvents.length + 1, family_id: fam, kind, actor: u?.id ?? null, subject_user: subjectUser, subject_player: subjectPlayer, subject_name: subjectName, created_at: stamp() });
  const ensureFamily = (u) => {
    const mine = myFamilyId(u);
    if (!u || mine) return mine;
    const pr = profiles.get(u.id);
    if (!pr || pr.kind !== 'family' || pr.holder === 'player') return null;
    if (familyParents.some((fp) => fp.user_id === u.id)) return null;
    const id = crypto.randomUUID();
    families.set(id, { id, created_by: u.id, created_at: stamp() });
    familyParents.push({ family_id: id, user_id: u.id, role: 'admin', joined_at: stamp(), removed_at: null, removed_by: null });
    if (docs.has(`academy/data/players/${u.id}`) && !familyChildren.some((c) => c.player_id === u.id && !c.removed_at))
      familyChildren.push({ family_id: id, player_id: u.id, added_by: u.id, added_at: stamp(), removed_at: null, removed_by: null });
    return id;
  };
  const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const activeInvite = (key) => {
    const k = String(key ?? '').trim();
    const inv = familyInvites.get(k.toUpperCase()) ?? [...familyInvites.values()].find((i) => i.token === k);
    return inv && !inv.used_at && !inv.revoked_at && Date.parse(inv.expires_at) > now() ? inv : null;
  };
  const tidyName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const childName = (pid) => docs.get(`academy/data/players/${pid}`)?.data.name ?? '';
  const familyJoin = (u, key) => {
    if (!u) return { error: 'not_signed_in' };
    if (familyAttempts.filter((x) => x.user_id === u.id && x.at > now() - 3600e3).length >= 10) return { error: 'too_many' };
    const inv = activeInvite(key);
    if (!inv) {
      familyAttempts.push({ user_id: u.id, at: now() });
      return { error: 'invalid' };
    }
    const pr = profiles.get(u.id);
    if (!pr || pr.kind !== 'family' || pr.holder === 'player') return { error: 'not_parent' };
    const mine = myFamilyId(u);
    if (mine === inv.family_id) return { ok: true, already: true };
    if (mine) {
      const busy =
        familyChildren.some((c) => c.family_id === mine && !c.removed_at) || familyParents.some((fp) => fp.family_id === mine && !fp.removed_at && fp.user_id !== u.id);
      if (busy) return { error: 'already_in_family' };
      Object.assign(activeParent(u.id), { removed_at: stamp(), removed_by: u.id });
    }
    const old = familyParents.find((fp) => fp.family_id === inv.family_id && fp.user_id === u.id);
    const kids = cleanChildren(inv.family_id, inv.children ?? null);
    if (old) Object.assign(old, { role: 'parent', joined_at: stamp(), removed_at: null, removed_by: null, children: kids });
    else familyParents.push({ family_id: inv.family_id, user_id: u.id, role: 'parent', joined_at: stamp(), removed_at: null, removed_by: null, children: kids });
    Object.assign(inv, { used_at: stamp(), used_by: u.id });
    familyLog(u, inv.family_id, 'parent_joined', u.id, null, parentName(u.id));
    return { ok: true, familyId: inv.family_id };
  };

  // ---- coaching (supabase/coaching.sql) ----
  const realToday = () => new Date().toISOString().slice(0, 10);
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  const managesPlayer = (u, p) => !!u && !!p && !blocked(u) && (isFamilyOf(u, p) || (p === u.id && profiles.get(u.id)?.kind === 'family' && profiles.get(u.id)?.holder === 'player'));
  const managedPlayers = (u) => {
    ensureFamily(u);
    return [...docs.values()]
      .filter((d) => isPlayerPath(d.path) && (isFamilyOf(u, d.data.id) || (d.data.id === u.id && profiles.get(u.id)?.holder === 'player')))
      .map((d) => ({ id: d.data.id, name: d.data.name, birthYear: d.data.birthYear ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  };
  const coachCard = (cid) => {
    const p = profiles.get(cid);
    return p && {
      username: p.username, name: p.display_name, verified: !!p.verified, club: p.details?.club ?? null, city: p.details?.city ?? null,
      certifications: p.details?.certifications ?? null, bio: p.details?.bio ?? null, yearsCoaching: p.details?.yearsCoaching ?? null, languages: p.details?.languages ?? null, coaches: p.details?.coaches ?? null,
    };
  };
  const coachLog = (u, player, kind) => {
    const fc = familyChildren.find((c) => c.player_id === player && !c.removed_at);
    if (fc) familyLog(u, fc.family_id, kind, null, player, childName(player));
  };
  const isOpen = (r) => r.status === 'pending' || r.status === 'countered';
  const expired = (r) => Date.parse(r.expires_at) <= now();
  const birthYearOf = (pid) => docs.get(`academy/data/players/${pid}`)?.data.birthYear ?? null;
  const requestJson = (r) => ({
    id: r.id, kind: r.kind, coach: coachCard(r.coach_id), playerId: r.player_id, playerName: childName(r.player_id), birthYear: birthYearOf(r.player_id),
    planId: r.plan_id, sessions: r.sessions, minutes: r.minutes, startDate: r.start_date, note: r.note,
    status: isOpen(r) && expired(r) ? 'expired' : r.status, counter: r.counter, replyNote: r.reply_note,
    createdAt: r.created_at, expiresAt: r.expires_at, respondedAt: r.responded_at, requestedByName: parentName(r.requested_by), byPlayer: r.requested_by === r.player_id && profiles.get(r.requested_by)?.holder === 'player',
  });
  const used = (planId) => coachSessions.filter((s) => s.plan_id === planId && s.status !== 'cancelled').length;
  const planJson = (c) => ({
    id: c.id, coach: coachCard(c.coach_id), playerId: c.player_id, playerName: childName(c.player_id), birthYear: birthYearOf(c.player_id),
    sessions: c.sessions, minutes: c.minutes, startDate: c.start_date, goal: c.goal, createdAt: c.created_at, endedAt: c.ended_at,
    used: used(c.id),
    history: coachSessions
      .filter((s) => s.plan_id === c.id)
      .sort((a, b) => b.on_date.localeCompare(a.on_date) || b.id - a.id)
      .map((s) => ({ id: s.id, date: s.on_date, status: s.status, note: s.note })),
    openMore: (() => {
      const r = coachRequests.find((x) => x.plan_id === c.id && x.kind === 'more' && isOpen(x) && !expired(x));
      return r ? requestJson(r) : null;
    })(),
  });
  const activePlan = (coach, player) => coachPlans.find((c) => c.coach_id === coach && c.player_id === player && !c.ended_at);
  const closeExpired = (coach, player) => {
    for (const r of coachRequests) if (r.coach_id === coach && r.player_id === player && isOpen(r) && expired(r)) Object.assign(r, { status: 'cancelled', responded_at: stamp() });
  };
  const openRequest = (coach, player) => coachRequests.find((r) => r.coach_id === coach && r.player_id === player && isOpen(r));
  const badDate = (d) => d != null && (d < addDays(realToday(), -1) || d > addDays(realToday(), 365));
  const agree = (r, sessions, minutes, start) => {
    if (r.kind === 'more') {
      const c = coachPlans.find((x) => x.id === r.plan_id && !x.ended_at);
      Object.assign(c, { sessions: (c.sessions ?? used(c.id)) + sessions, minutes });
      return c.id;
    }
    const c = { id: crypto.randomUUID(), coach_id: r.coach_id, player_id: r.player_id, sessions, minutes, start_date: start, goal: null, created_by: r.requested_by, created_at: stamp(), ended_at: null, ended_by: null };
    coachPlans.push(c);
    return c.id;
  };
  const tidyNote = (v) => (String(v ?? '').trim() ? String(v).trim() : null);

  const rpc = {
    coach_search(u, a) {
      const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
      const q = norm(a.p_query).replace(/[^\p{L}\p{N}_. '-]/gu, '').trim();
      if (myKind(u) !== 'family' || q.length < 2 || blocked(u)) return [];
      return [...profiles.values()]
        .filter((p) => p.kind === 'coach' && !p.blocked)
        .filter((p) => [p.first_name, p.last_name, p.display_name, p.details?.city].some((x) => norm(x).startsWith(q)) || norm(p.display_name).includes(' ' + q) || norm(p.details?.club).includes(q))
        .sort((x, y) => Number(!!y.verified) - Number(!!x.verified) || norm(x.display_name).localeCompare(norm(y.display_name)))
        .slice(0, 20)
        .map((p) => ({ username: p.username, display_name: p.display_name, verified: !!p.verified, club: p.details?.club ?? null, city: p.details?.city ?? null, certifications: p.details?.certifications ?? null }));
    },
    coach_profile(u, a) {
      if (myKind(u) !== 'family') return null;
      const c = byUsername(a.p_username);
      if (!c || c.kind !== 'coach' || c.blocked) return null;
      return {
        ...coachCard(c.user_id),
        players: managedPlayers(u).map((m) => {
          const r = openRequest(c.user_id, m.id);
          return { id: m.id, name: m.name, planId: activePlan(c.user_id, m.id)?.id ?? null, requestId: r && !expired(r) ? r.id : null };
        }),
      };
    },
    coaching_request(u, a) {
      if (myKind(u) !== 'family') return { error: 'not_family' };
      if (blocked(u)) return { error: 'blocked' };
      ensureFamily(u);
      const c = byUsername(a.p_username);
      if (!c || c.kind !== 'coach' || c.blocked) return { error: 'not_found' };
      const players = a.p_players ?? [];
      if (!players.length || players.length > 10) return { error: 'no_player' };
      if (!(a.p_sessions >= 1 && a.p_sessions <= 50)) return { error: 'bad_sessions' };
      if (![60, 90].includes(a.p_minutes)) return { error: 'bad_minutes' };
      if (badDate(a.p_start)) return { error: 'bad_date' };
      const note = tidyNote(a.p_note);
      if ((note ?? '').length > 300) return { error: 'too_long' };
      for (const p of players) {
        if (!managesPlayer(u, p)) return { error: 'not_family' };
        if (activePlan(c.user_id, p)) return { error: 'already_coached' };
      }
      const ids = [];
      for (const p of players) {
        closeExpired(c.user_id, p);
        if (openRequest(c.user_id, p)) return { error: 'already_requested' };
        const created = stamp();
        const r = {
          id: crypto.randomUUID(), kind: 'new', coach_id: c.user_id, player_id: p, plan_id: null, requested_by: u.id, sessions: a.p_sessions, minutes: a.p_minutes,
          start_date: a.p_start ?? null, note, status: 'pending', counter: null, reply_note: null, created_at: created,
          expires_at: new Date(Date.parse(created) + 14 * 86400e3).toISOString(), responded_at: null, responded_by: null,
        };
        coachRequests.push(r);
        ids.push(r.id);
      }
      return { ok: true, ids };
    },
    coaching_more(u, a) {
      const c = coachPlans.find((x) => x.id === a.p_plan && !x.ended_at);
      if (!c || !managesPlayer(u, c.player_id)) return { error: 'not_found' };
      if (!(a.p_sessions >= 1 && a.p_sessions <= 50)) return { error: 'bad_sessions' };
      if (![60, 90].includes(a.p_minutes)) return { error: 'bad_minutes' };
      closeExpired(c.coach_id, c.player_id);
      if (openRequest(c.coach_id, c.player_id)) return { error: 'already_requested' };
      const created = stamp();
      const r = {
        id: crypto.randomUUID(), kind: 'more', coach_id: c.coach_id, player_id: c.player_id, plan_id: c.id, requested_by: u.id, sessions: a.p_sessions, minutes: a.p_minutes,
        start_date: null, note: tidyNote(a.p_note), status: 'pending', counter: null, reply_note: null, created_at: created,
        expires_at: new Date(Date.parse(created) + 14 * 86400e3).toISOString(), responded_at: null, responded_by: null,
      };
      coachRequests.push(r);
      return { ok: true, id: r.id };
    },
    coaching_cancel(u, a) {
      const r = coachRequests.find((x) => x.id === a.p_id);
      if (!r || !managesPlayer(u, r.player_id)) return { error: 'not_found' };
      if (!isOpen(r)) return { error: 'closed' };
      Object.assign(r, { status: 'cancelled', responded_at: stamp(), responded_by: u.id });
      return { ok: true };
    },
    coaching_answer(u, a) {
      const r = coachRequests.find((x) => x.id === a.p_id);
      if (!r) return { error: 'not_found' };
      if (blocked(u)) return { error: 'blocked' };
      const note = tidyNote(a.p_note);
      if (!isOpen(r)) return { error: 'closed' };
      if (expired(r)) return { error: 'expired' };
      if (r.coach_id === u.id && r.status === 'pending') {
        if (a.p_action === 'accept') {
          if (r.kind === 'new' && activePlan(u.id, r.player_id)) return { error: 'already_coached' };
          const plan = agree(r, r.sessions, r.minutes, r.start_date);
          Object.assign(r, { status: 'accepted', responded_at: stamp(), responded_by: u.id, reply_note: note, plan_id: plan });
          coachLog(u, r.player_id, 'coach_accepted');
          return { ok: true, planId: plan };
        }
        if (a.p_action === 'decline') {
          Object.assign(r, { status: 'declined', responded_at: stamp(), responded_by: u.id, reply_note: note });
          coachLog(u, r.player_id, 'coach_declined');
          return { ok: true };
        }
        if (a.p_action === 'counter') {
          if (!(a.p_sessions >= 1 && a.p_sessions <= 50)) return { error: 'bad_sessions' };
          if (![60, 90].includes(a.p_minutes)) return { error: 'bad_minutes' };
          if (badDate(a.p_start)) return { error: 'bad_date' };
          if (a.p_sessions === r.sessions && a.p_minutes === r.minutes && (a.p_start ?? null) === (r.start_date ?? null)) return { error: 'no_change' };
          const at = stamp();
          Object.assign(r, {
            status: 'countered', responded_at: at, responded_by: u.id,
            counter: { sessions: a.p_sessions, minutes: a.p_minutes, startDate: a.p_start ?? null, note },
            expires_at: new Date(Date.parse(at) + 14 * 86400e3).toISOString(),
          });
          coachLog(u, r.player_id, 'coach_countered');
          return { ok: true };
        }
        return { error: 'bad_action' };
      }
      if (r.status === 'countered' && managesPlayer(u, r.player_id)) {
        if (a.p_action === 'accept') {
          if (r.kind === 'new' && activePlan(r.coach_id, r.player_id)) return { error: 'already_coached' };
          const plan = agree(r, r.counter.sessions, r.counter.minutes, r.counter.startDate ?? null);
          Object.assign(r, { status: 'accepted', responded_at: stamp(), responded_by: u.id, plan_id: plan });
          return { ok: true, planId: plan };
        }
        if (a.p_action === 'decline') {
          Object.assign(r, { status: 'declined', responded_at: stamp(), responded_by: u.id });
          return { ok: true };
        }
        return { error: 'bad_action' };
      }
      return { error: 'not_found' };
    },
    coaching_log_session(u, a) {
      const c = coachPlans.find((x) => x.id === a.p_plan && !x.ended_at);
      if (!c || c.coach_id !== u.id || blocked(u)) return { error: 'not_found' };
      if (!['held', 'no_show', 'cancelled'].includes(a.p_status)) return { error: 'bad_status' };
      if (!a.p_date || a.p_date > addDays(realToday(), 1) || a.p_date < addDays(realToday(), -60)) return { error: 'bad_date' };
      const n = used(c.id);
      if (a.p_status !== 'cancelled' && c.sessions != null && n >= c.sessions) return { error: 'no_sessions_left' };
      coachSessions.push({ id: coachSessions.length + 1, plan_id: c.id, on_date: a.p_date, status: a.p_status, note: tidyNote(a.p_note), logged_by: u.id, created_at: stamp() });
      coachLog(u, c.player_id, 'session_logged');
      return { ok: true, used: n + (a.p_status === 'cancelled' ? 0 : 1) };
    },
    coaching_set_goal(u, a) {
      const c = coachPlans.find((x) => x.id === a.p_plan && !x.ended_at);
      if (!c || !managesPlayer(u, c.player_id)) return { error: 'not_found' };
      const areas = a.p_areas ?? [];
      const ok = ['serve', 'forehand', 'backhand', 'return', 'volley', 'footwork', 'fitness', 'matchplay', 'confidence'];
      if (areas.length > 3 || areas.some((x) => !ok.includes(x)) || new Set(areas).size !== areas.length) return { error: 'bad_areas' };
      const target = tidyNote(a.p_target);
      const note = tidyNote(a.p_note);
      if ((target ?? '').length > 80 || (note ?? '').length > 300) return { error: 'too_long' };
      if (!areas.length && !target && !note) return { error: 'empty' };
      c.goal = { areas, target, note, setBy: parentName(u.id), setAt: stamp() };
      return { ok: true };
    },
    coaching_end(u, a) {
      const c = coachPlans.find((x) => x.id === a.p_plan && !x.ended_at);
      if (!c || !(c.coach_id === u.id || managesPlayer(u, c.player_id))) return { error: 'not_found' };
      Object.assign(c, { ended_at: stamp(), ended_by: u.id });
      for (const r of coachRequests) if (r.plan_id === c.id && isOpen(r)) Object.assign(r, { status: 'cancelled', responded_at: stamp(), responded_by: u.id });
      if (c.coach_id === u.id) coachLog(u, c.player_id, 'coach_ended');
      return { ok: true };
    },
    coaching_overview(u) {
      const kind = myKind(u);
      if (!kind) return null;
      const recent = (r) => isOpen(r) || (r.responded_at && now() - Date.parse(r.responded_at) < 30 * 86400e3);
      const byNew = (x, y) => y.created_at.localeCompare(x.created_at);
      if (kind === 'coach') {
        const inv = [...coachInvites.values()].filter((i) => i.coach_id === u.id && !i.revoked_at && Date.parse(i.expires_at) > now()).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
        return {
          side: 'coach',
          requests: coachRequests.filter((r) => r.coach_id === u.id && recent(r)).sort(byNew).map(requestJson),
          plans: coachPlans.filter((c) => c.coach_id === u.id && !c.ended_at).sort((x, y) => childName(x.player_id).localeCompare(childName(y.player_id))).map(planJson),
          invite: inv ? { token: inv.token, expiresAt: inv.expires_at } : null,
        };
      }
      const players = managedPlayers(u);
      return {
        side: 'family',
        players,
        requests: coachRequests.filter((r) => r.kind === 'new' && managesPlayer(u, r.player_id) && recent(r)).sort(byNew).map(requestJson),
        plans: coachPlans.filter((c) => !c.ended_at && managesPlayer(u, c.player_id)).sort((x, y) => x.created_at.localeCompare(y.created_at)).map(planJson),
      };
    },
    coach_new_invite(u) {
      if (myKind(u) !== 'coach' || blocked(u)) return { error: 'not_coach' };
      for (const i of coachInvites.values()) if (i.coach_id === u.id && !i.revoked_at) i.revoked_at = stamp();
      const token = crypto.randomBytes(32).toString('hex');
      const created = stamp();
      const expiresAt = new Date(Date.parse(created) + 14 * 86400e3).toISOString();
      coachInvites.set(token, { token, coach_id: u.id, created_at: created, expires_at: expiresAt, revoked_at: null });
      return { ok: true, token, expiresAt };
    },
    coach_invite_info(_u, a) {
      const t = String(a.p_token ?? '');
      if (!/^[0-9a-f]{64}$/.test(t)) return { error: 'invalid' };
      const i = coachInvites.get(t);
      if (!i || profiles.get(i.coach_id)?.blocked) return { error: 'invalid' };
      if (i.revoked_at || Date.parse(i.expires_at) <= now()) return { error: 'expired' };
      const { username: _x, ...coach } = coachCard(i.coach_id);
      return { ok: true, coach };
    },
    coach_invite_accept(u, a) {
      if (myKind(u) !== 'family') return { error: 'not_family' };
      ensureFamily(u);
      const i = coachInvites.get(String(a.p_token ?? ''));
      if (!i || i.revoked_at || Date.parse(i.expires_at) <= now()) return { error: 'invalid' };
      const players = a.p_players ?? [];
      if (!players.length || players.length > 10) return { error: 'no_player' };
      if (players.some((p) => !managesPlayer(u, p))) return { error: 'not_family' };
      let added = 0;
      for (const p of players) {
        if (activePlan(i.coach_id, p)) continue;
        coachPlans.push({ id: crypto.randomUUID(), coach_id: i.coach_id, player_id: p, sessions: null, minutes: null, start_date: null, goal: null, created_by: u.id, created_at: stamp(), ended_at: null, ended_by: null });
        for (const r of coachRequests) if (r.coach_id === i.coach_id && r.player_id === p && isOpen(r)) Object.assign(r, { status: 'cancelled', responded_at: stamp(), responded_by: u.id });
        added++;
      }
      return { ok: true, added, coach: coachCard(i.coach_id).name };
    },
    my_family(u) {
      const fam = ensureFamily(u);
      if (!fam) return null;
      const admin = isFamilyAdmin(u);
      const inv = admin
        ? [...familyInvites.values()]
            .filter((i) => i.family_id === fam && !i.used_at && !i.revoked_at && Date.parse(i.expires_at) > now())
            .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
        : null;
      const mine = activeParent(u.id);
      const inviterOf = (uid) => {
        const i = [...familyInvites.values()].filter((x) => x.family_id === fam && x.used_by === uid).sort((a, b) => b.used_at.localeCompare(a.used_at))[0];
        return i ? parentName(i.created_by) : null;
      };
      return {
        id: fam,
        admin,
        children: childrenOf(fam, admin ? null : mine.children ?? null)
          .map((c) => ({ id: c.player_id, name: childName(c.player_id), birthYear: docs.get(`academy/data/players/${c.player_id}`)?.data.birthYear ?? null })),
        parents: familyParents
          .filter((fp) => fp.family_id === fam && !fp.removed_at)
          .sort((a, b) => a.role.localeCompare(b.role) || a.joined_at.localeCompare(b.joined_at))
          .map((fp) => ({
            userId: fp.user_id, name: parentName(fp.user_id), role: fp.role, you: fp.user_id === u.id, joinedAt: fp.joined_at,
            ...(admin ? { children: fp.children ?? null, email: [...users.values()].find((x) => x.id === fp.user_id)?.email ?? null, invitedBy: inviterOf(fp.user_id) } : {}),
          })),
        invite: inv ? { code: inv.code, token: inv.token, expiresAt: inv.expires_at, children: inv.children ?? null } : null,
      };
    },
    family_invite_info(_u, a) {
      const t = String(a.p_token ?? '');
      if (t.length < 40) return { error: 'invalid' };
      const inv = [...familyInvites.values()].find((i) => i.token === t);
      if (!inv) return { error: 'invalid' };
      if (inv.used_at || inv.revoked_at || Date.parse(inv.expires_at) <= now()) return { error: 'expired' };
      return {
        ok: true,
        inviter: String(parentName(inv.created_by) ?? '').split(' ')[0],
        children: childrenOf(inv.family_id, inv.children ?? null).map((c) => childName(c.player_id).split(' ')[0]),
        expiresAt: inv.expires_at,
      };
    },
    family_add_child(u, a) {
      const fam = ensureFamily(u);
      if (!fam) return { error: 'not_family' };
      const first = tidyName(a.p_first);
      const last = tidyName(a.p_last);
      const year = new Date().getFullYear();
      if (first.length < 1 || first.length > 40 || last.length < 1 || last.length > 40) return { error: 'bad_name' };
      const by = a.p_birth_year ?? null;
      if (by !== null && (by < year - 25 || by > year - 3)) return { error: 'bad_year' };
      if (familyChildren.filter((c) => c.family_id === fam && !c.removed_at).length >= 10) return { error: 'too_many' };
      const id = 'kid-' + crypto.randomUUID().replace(/-/g, '');
      putDoc(`academy/data/players/${id}`, {
        id, name: `${first} ${last}`, birthYear: by, level: null, hand: null, backhand: null,
        coachId: '', parentId: '', parentIds: [], goals: '', familyId: fam, aiConsent: false, createdBy: u.id,
      });
      familyChildren.push({ family_id: fam, player_id: id, added_by: u.id, added_at: stamp(), removed_at: null, removed_by: null });
      familyLog(u, fam, 'child_added', null, id, `${first} ${last}`);
      return { ok: true, id };
    },
    // supabase/onboarding.sql: the sign-up answers beyond name, hand and backhand.
    update_player_details(u, a) {
      if (!u) return { error: 'not_signed_in' };
      ensureFamily(u);
      const own = a.p_player === u.id && profiles.get(u.id)?.kind === 'family';
      if (!isFamilyOf(u, a.p_player) && !own) return { error: 'not_family' };
      const d = docs.get(`academy/data/players/${a.p_player}`);
      if (!d) return { error: 'not_found' };
      const patch = a.p_patch && typeof a.p_patch === 'object' ? { ...a.p_patch } : null;
      if (!patch) return { error: 'bad_patch' };
      if ('vo2max' in patch && !('healthConsent' in patch) && 'healthConsent' in d.data) patch.healthConsent = d.data.healthConsent;
      const r = cleanPlayerExtra(patch);
      if (r.error) return r;
      const next = { ...d.data, ...r.clean };
      if ('healthConsent' in r.clean && r.clean.healthConsent !== true) delete next.vo2max;
      putDoc(d.path, next);
      return { ok: true };
    },
    family_code_info(_u, a) {
      const code = String(a.p_code ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) return { error: 'invalid' };
      if (codeLookups.filter((l) => !l.ok && l.at > now() - 600e3).length >= 50) return { error: 'busy' };
      const inv = familyInvites.get(code);
      if (!inv || inv.used_at || inv.revoked_at || Date.parse(inv.expires_at) <= now()) {
        codeLookups.push({ at: now(), ok: false });
        return { error: inv ? 'expired' : 'invalid' };
      }
      codeLookups.push({ at: now(), ok: true });
      return {
        ok: true,
        inviter: (parentName(inv.created_by) ?? '').trim().split(/\s+/)[0],
        children: childrenOf(inv.family_id, inv.children ?? null).map((c) => (childName(c.player_id) ?? '').trim().split(/\s+/)[0]),
        expiresAt: inv.expires_at,
      };
    },
    family_update_child(u, a) {
      ensureFamily(u);
      if (!u || !isFamilyOf(u, a.p_player)) return { error: 'not_family' };
      const r = checkPlayerPatch(a.p_patch);
      if (r.error) return r;
      const d = docs.get(`academy/data/players/${a.p_player}`);
      if (d) putDoc(d.path, { ...d.data, ...r.clean });
      if (r.clean.name && a.p_player === u.id) profiles.get(u.id).display_name = r.clean.name;
      return { ok: true };
    },
    family_remove_child(u, a) {
      const fam = myFamilyId(u);
      if (!fam || !isFamilyAdmin(u)) return { error: 'not_admin' };
      const c = familyChildren.find((x) => x.family_id === fam && x.player_id === a.p_player && !x.removed_at);
      if (!c) return { error: 'not_found' };
      Object.assign(c, { removed_at: stamp(), removed_by: u.id });
      familyLog(u, fam, 'child_removed', null, a.p_player, childName(a.p_player));
      return { ok: true };
    },
    family_new_invite(u, a) {
      const fam = ensureFamily(u);
      if (!fam || !isFamilyAdmin(u)) return { error: 'not_admin' };
      const kids = cleanChildren(fam, a?.p_children ?? null);
      if (kids && kids.length === 0) return { error: 'no_children' };
      for (const i of familyInvites.values()) if (i.family_id === fam && !i.used_at && !i.revoked_at) i.revoked_at = stamp();
      let code;
      do code = [...crypto.randomBytes(6)].map((b) => CODE_ABC[b % 31]).join('');
      while (familyInvites.has(code));
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(now() + 7 * 86400e3).toISOString();
      familyInvites.set(code, { code, token, family_id: fam, created_by: u.id, created_at: stamp(), expires_at: expiresAt, used_at: null, used_by: null, revoked_at: null, children: kids });
      return { ok: true, code, token, expiresAt, children: kids };
    },
    family_set_parent_children(u, a) {
      const fam = myFamilyId(u);
      if (!fam || !isFamilyAdmin(u)) return { error: 'not_admin' };
      if (a.p_user === u.id) return { error: 'is_you' };
      const kids = cleanChildren(fam, a.p_children ?? null);
      if (kids && kids.length === 0) return { error: 'no_children' };
      const fp = familyParents.find((x) => x.family_id === fam && x.user_id === a.p_user && !x.removed_at);
      if (!fp) return { error: 'not_found' };
      fp.children = kids;
      return { ok: true };
    },
    family_join: (u, a) => familyJoin(u, a.p_key),
    register_invited_parent(u, a) {
      if (!u) return { error: 'not_signed_in' };
      if (profiles.has(u.id)) return familyJoin(u, a.p_key);
      const first = tidyName(a.p_first);
      const last = tidyName(a.p_last);
      if (first.length < 1 || first.length > 40 || last.length < 1 || last.length > 40) return { error: 'bad_name' };
      const consent = String(a.p_consent ?? '').trim();
      if (consent.length < 1 || consent.length > 40) return { error: 'consent_required' };
      if (!activeInvite(a.p_key)) return { error: 'invalid' };
      let name;
      do name = 'u' + crypto.randomBytes(6).toString('hex').slice(0, 11);
      while (byUsername(name));
      profiles.set(
        u.id,
        newProfile(u, name, `${first} ${last}`, 'family', {
          first_name: first, last_name: last, holder: 'parent', discoverable: false, guardian: true,
          consent_version: consent, consent_at: stamp(), details: { parentName: `${first} ${last}` },
        }),
      );
      return familyJoin(u, a.p_key);
    },
    family_remove_parent(u, a) {
      const fam = myFamilyId(u);
      if (!fam || !isFamilyAdmin(u)) return { error: 'not_admin' };
      if (a.p_user === u.id) return { error: 'is_you' };
      const fp = familyParents.find((x) => x.family_id === fam && x.user_id === a.p_user && !x.removed_at);
      if (!fp) return { error: 'not_found' };
      Object.assign(fp, { removed_at: stamp(), removed_by: u.id });
      familyLog(u, fam, 'parent_removed', a.p_user, null, parentName(a.p_user));
      return { ok: true };
    },
    family_leave(u) {
      const fam = myFamilyId(u);
      if (!fam) return { error: 'not_family' };
      if (isFamilyAdmin(u)) return { error: 'admin_must_hand_over' };
      Object.assign(activeParent(u.id), { removed_at: stamp(), removed_by: u.id });
      familyLog(u, fam, 'parent_left', u.id, null, parentName(u.id));
      return { ok: true };
    },
    family_make_admin(u, a) {
      const fam = myFamilyId(u);
      if (!fam || !isFamilyAdmin(u)) return { error: 'not_admin' };
      const to = familyParents.find((x) => x.family_id === fam && x.user_id === a.p_user && !x.removed_at);
      if (!to || a.p_user === u.id) return { error: 'not_found' };
      activeParent(u.id).role = 'parent';
      to.role = 'admin';
      familyLog(u, fam, 'admin_changed', a.p_user, null, parentName(a.p_user));
      return { ok: true };
    },
    my_family_events(u) {
      const fam = myFamilyId(u);
      if (!fam) return [];
      const since = activeParent(u.id).joined_at;
      const seen = familySeen.get(u.id) ?? '';
      return familyEvents
        .filter((e) => e.family_id === fam && e.created_at >= since && e.actor !== u.id && (!e.subject_player || follows(activeParent(u.id), e.subject_player)))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 50)
        .map((e) => ({
          id: e.id, kind: e.kind, actor_name: parentName(e.actor), subject_name: e.subject_name,
          about_you: e.subject_user === u.id, created_at: e.created_at, unseen: e.created_at > seen,
        }));
    },
    family_mark_seen(u) {
      familySeen.set(u.id, stamp());
      return { ok: true };
    },

    claim_staff(u) {
      // Only a new academy's first admin claims by email (supabase/staff-codes.sql).
      const inv = invites.get(u.email);
      const hasAdmin = [...staff.values()].some((x) => x.role === 'admin');
      if (inv && !inv.used_at && inv.role === 'admin' && !hasAdmin) {
        staff.set(u.id, { user_id: u.id, email: u.email, role: 'admin' });
        inv.used_at = stamp();
      }
      return role(u);
    },
    my_profile(u) {
      const p = profiles.get(u.id);
      return p
        ? {
            username: p.username,
            displayName: p.display_name,
            kind: p.kind,
            firstName: p.first_name ?? p.display_name,
            lastName: p.last_name ?? '',
            holder: p.holder ?? null,
            details: p.details ?? {},
            discoverable: p.discoverable,
            notifyLive: p.notify_live,
            verified: p.verified,
            blocked: p.blocked,
            guardian: p.guardian,
            consentAt: p.consent_at,
          }
        : null;
    },
    username_available(_u, a) {
      const name = String(a.p_username ?? '').trim().toLowerCase();
      return USERNAME.test(name) && !byUsername(name);
    },
    register_profile(u, a) {
      // Replaced by register_profile_v2 (no longer callable by signed-in people in production).
      return { status: 403, body: { code: '42501', message: 'permission denied for function register_profile' } };
    },
    register_profile_v3(u, a) {
      const tidy = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
      const first = tidy(a.p_first);
      const last = tidy(a.p_last);
      if (profiles.has(u.id)) return { error: 'exists' };
      if (first.length < 1 || first.length > 40 || last.length < 1 || last.length > 40) return { error: 'bad_name' };
      if (!['coach', 'family', 'player'].includes(a.p_kind)) return { error: 'bad_kind' };
      const consent = String(a.p_consent ?? '').trim();
      if (consent.length < 1 || consent.length > 40) return { error: 'consent_required' };
      const kind = a.p_kind === 'coach' ? 'coach' : 'family';
      let name;
      do name = 'u' + crypto.randomBytes(6).toString('hex').slice(0, 11);
      while (byUsername(name));
      profiles.set(
        u.id,
        newProfile(u, name, `${first} ${last}`, kind, {
          first_name: first,
          last_name: last,
          holder: a.p_kind === 'family' ? 'parent' : a.p_kind === 'player' ? 'player' : null,
          discoverable: true,
          guardian: a.p_kind === 'family',
          consent_version: consent,
          consent_at: stamp(),
        }),
      );
      if (kind === 'family' && !docs.has(`academy/data/players/${u.id}`)) {
        // Nothing is assumed: birth year, level, hand and backhand wait for the profile.
        putDoc(`academy/data/players/${u.id}`, {
          id: u.id, name: `${first} ${last}`, birthYear: null, level: null, hand: null, backhand: null,
          coachId: '', parentId: '', parentIds: [], goals: '', accountId: u.id, username: name, aiConsent: false,
        });
      }
      return { ok: true };
    },
    update_my_profile_v2(u, a) {
      const p = profiles.get(u.id);
      if (!p) return { error: 'no_profile' };
      const tidy = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
      const first = tidy(a.p_first);
      const last = tidy(a.p_last);
      if ((a.p_first != null && (first.length < 1 || first.length > 40)) || (a.p_last != null && (last.length < 1 || last.length > 40))) return { error: 'bad_name' };
      if (a.p_first != null) p.first_name = first;
      if (a.p_last != null) p.last_name = last;
      if (a.p_first != null || a.p_last != null) {
        p.display_name = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim();
        const own = docs.get(`academy/data/players/${u.id}`);
        if (p.kind === 'family' && own) putDoc(own.path, { ...own.data, name: p.display_name });
      }
      if (a.p_details && typeof a.p_details === 'object') {
        // supabase/onboarding.sql (clean_details): languages, who they coach, a small photo, the tips choice.
        const allowed = p.kind === 'coach'
          ? ['club', 'city', 'yearsCoaching', 'certifications', 'bio', 'languages', 'coaches', 'photo', 'tips', 'phone']
          : p.holder === 'parent' ? ['parentName', 'city', 'tips', 'phone', 'photo', 'familyActivity'] : ['city', 'tips', 'phone', 'photo'];
        const limits = { club: 80, city: 60, certifications: 200, bio: 300, parentName: 80, languages: 200, coaches: 60 };
        const d = { ...(p.details ?? {}) };
        for (const [k, v] of Object.entries(a.p_details)) {
          if (!allowed.includes(k)) continue;
          const val = String(v ?? '').trim();
          if (!val) delete d[k];
          else if (k === 'yearsCoaching') {
            if (['0-2', '3-5', '6-10', '10+'].includes(val)) d[k] = val;
          } else if (k === 'tips') {
            if (val === 'yes') d[k] = val;
            else delete d[k];
          } else if (k === 'familyActivity') {
            if (val === 'off') d[k] = val;
            else delete d[k];
          } else if (k === 'phone') {
            if (/^\+?[0-9 ()-]{6,24}$/.test(val)) d[k] = val;
          } else if (k === 'photo') {
            if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val) && val.length <= 120000) d[k] = val;
          } else d[k] = val.slice(0, limits[k]);
        }
        p.details = d;
      }
      p.discoverable = p.kind === 'coach' ? true : a.p_discoverable == null ? p.discoverable : !!a.p_discoverable;
      if (a.p_notify_live != null) p.notify_live = !!a.p_notify_live;
      return { ok: true };
    },
    search_people_v2(u, a) {
      const kind = myKind(u);
      const norm = (v) => String(v ?? '').toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, '').replace(/\s+/g, ' ').trim();
      const q = norm(a.p_query).replace(/[^\p{L}\p{N}_. '-]/gu, '').trim();
      if (!kind || q.length < 2 || blocked(u)) return [];
      return [...profiles.values()]
        .filter((p) => p.kind !== kind && p.user_id !== u.id && !p.blocked && (p.kind === 'coach' || p.discoverable))
        .filter((p) => [p.first_name, p.last_name, p.display_name].some((x) => norm(x).startsWith(q)) || norm(p.display_name).includes(' ' + q))
        .sort((x, y) => Number(y.verified) - Number(x.verified) || norm(x.display_name).localeCompare(norm(y.display_name)))
        .slice(0, 20)
        .map((p) => {
          const c = connections.get(kind === 'coach' ? `${u.id}|${p.user_id}` : `${p.user_id}|${u.id}`);
          const live = c && ['pending', 'accepted'].includes(c.status);
          return {
            username: p.username,
            display_name: p.display_name,
            kind: p.kind,
            holder: p.holder ?? null,
            verified: p.verified,
            club: p.kind === 'coach' ? p.details?.club ?? null : null,
            city: p.kind === 'coach' ? p.details?.city ?? null : null,
            status: live ? c.status : null,
            direction: live ? (c.requested_by === kind ? 'out' : 'in') : null,
          };
        });
    },
    register_profile_v2(u, a) {
      // Replaced by register_profile_v3 (names only, nothing assumed about the player).
      return { status: 403, body: { code: '42501', message: 'permission denied for function register_profile_v2' } };
    },
    register_profile_v2_old(u, a) {
      const name = String(a.p_username ?? '').trim().toLowerCase();
      const display = String(a.p_display_name ?? '').trim();
      if (profiles.has(u.id)) return { error: 'exists' };
      if (!USERNAME.test(name)) return { error: 'bad_username' };
      if (display.length < 1 || display.length > 60) return { error: 'bad_name' };
      if (!['coach', 'family'].includes(a.p_kind)) return { error: 'bad_kind' };
      const consent = String(a.p_consent ?? '').trim();
      if (consent.length < 1 || consent.length > 40) return { error: 'consent_required' };
      if (a.p_kind === 'family' && a.p_guardian !== true) return { error: 'guardian_required' };
      if (byUsername(name)) return { error: 'username_taken' };
      profiles.set(
        u.id,
        newProfile(u, name, display, a.p_kind, {
          discoverable: a.p_kind === 'coach' ? true : a.p_discoverable === true,
          guardian: a.p_kind === 'family',
          consent_version: consent,
          consent_at: stamp(),
        }),
      );
      if (a.p_kind === 'family' && !docs.has(`academy/data/players/${u.id}`)) familyPlayer(u, name, display, a);
      return { ok: true, username: name };
    },
    give_consent(u, a) {
      const p = profiles.get(u.id);
      if (!p) return { error: 'no_profile' };
      const consent = String(a.p_consent ?? '').trim();
      if (consent.length < 1 || consent.length > 40) return { error: 'consent_required' };
      const parent = p.kind === 'family' && (p.holder ?? 'parent') === 'parent';
      if (parent && a.p_guardian !== true) return { error: 'guardian_required' };
      Object.assign(p, { consent_version: consent, consent_at: stamp(), guardian: parent });
      return { ok: true };
    },
    update_my_profile(u, a) {
      const p = profiles.get(u.id);
      if (!p) return { error: 'no_profile' };
      const name = String(a.p_display_name ?? '').trim();
      if (a.p_display_name != null && (name.length < 1 || name.length > 60)) return { error: 'bad_name' };
      if (a.p_display_name != null) p.display_name = name;
      p.discoverable = p.kind === 'coach' ? true : a.p_discoverable == null ? p.discoverable : !!a.p_discoverable;
      if (a.p_notify_live != null) p.notify_live = !!a.p_notify_live;
      const own = docs.get(`academy/data/players/${u.id}`);
      if (p.kind === 'family' && a.p_display_name != null && own) putDoc(own.path, { ...own.data, name });
      return { ok: true };
    },
    change_username(u, a) {
      const p = profiles.get(u.id);
      if (!p) return { error: 'no_profile' };
      const name = String(a.p_username ?? '').trim().toLowerCase();
      if (!USERNAME.test(name)) return { error: 'bad_username' };
      const other = byUsername(name);
      if (other && other.user_id !== u.id) return { error: 'username_taken' };
      p.username = name;
      const own = docs.get(`academy/data/players/${u.id}`);
      if (p.kind === 'family' && own) putDoc(own.path, { ...own.data, username: name });
      return { ok: true, username: name };
    },
    family_update_player(u, a) {
      if (myKind(u) !== 'family') return { error: 'not_family' };
      const r = checkPlayerPatch(a.p_patch);
      if (r.error) return r;
      const clean = r.clean;
      const own = docs.get(`academy/data/players/${u.id}`);
      if (own) putDoc(own.path, { ...own.data, ...clean });
      if (clean.name) profiles.get(u.id).display_name = clean.name;
      return { ok: true };
    },
    search_people(u, a) {
      const kind = myKind(u);
      const q = String(a.p_query ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N}_. ]/gu, '').trim();
      if (!kind || q.length < 2 || blocked(u)) return [];
      return [...profiles.values()]
        .filter((p) => p.kind !== kind && p.user_id !== u.id && !p.blocked)
        .filter(
          (p) =>
            p.username === q ||
            ((p.kind === 'coach' || p.discoverable) && (p.username.startsWith(q) || p.display_name.toLowerCase().startsWith(q) || p.display_name.toLowerCase().includes(' ' + q))),
        )
        .sort((x, y) => Number(y.username === q) - Number(x.username === q) || Number(y.verified) - Number(x.verified) || x.username.localeCompare(y.username))
        .slice(0, 20)
        .map((p) => {
          const c = connections.get(kind === 'coach' ? `${u.id}|${p.user_id}` : `${p.user_id}|${u.id}`);
          const live = c && ['pending', 'accepted'].includes(c.status);
          return {
            username: p.username,
            display_name: p.display_name,
            kind: p.kind,
            verified: p.verified,
            status: live ? c.status : null,
            direction: live ? (c.requested_by === kind ? 'out' : 'in') : null,
          };
        });
    },
    search_profiles(u, a) {
      return rpc.search_people(u, a).map(({ verified: _v, ...rest }) => rest);
    },
    send_request(u, a) {
      const kind = myKind(u);
      if (!kind) return { error: 'no_profile' };
      if (blocked(u)) return { error: 'blocked' };
      const target = byUsername(a.p_username);
      if (!target || target.user_id === u.id || target.blocked) return { error: 'not_found' };
      if (target.kind === kind) return { error: 'same_kind' };
      const coach = kind === 'coach' ? u.id : target.user_id;
      const family = kind === 'family' ? u.id : target.user_id;
      const key = `${coach}|${family}`;
      const row = connections.get(key);
      if (row?.status === 'accepted') return { status: 'accepted' };
      if (row?.status === 'pending' && row.requested_by !== kind) {
        row.status = 'accepted';
        row.responded_at = stamp();
        row.closed_by = null;
        return { status: 'accepted' };
      }
      if (row?.status === 'pending') return { status: 'pending' };
      if (row && ['declined', 'removed'].includes(row.status) && row.closed_by && row.closed_by !== kind && now() - Date.parse(row.responded_at) < 30 * 86400_000) {
        return { error: 'wait', until: new Date(Date.parse(row.responded_at) + 30 * 86400_000).toISOString() };
      }
      const recent = [...connections.values()].filter(
        (c) => c.requested_by === kind && now() - Date.parse(c.created_at) < 3600_000 && (kind === 'coach' ? c.coach_id === u.id : c.family_id === u.id),
      ).length;
      if (recent >= 30) return { error: 'too_many' };
      connections.set(key, { coach_id: coach, family_id: family, status: 'pending', requested_by: kind, created_at: stamp(), responded_at: null, closed_by: null });
      return { status: 'pending' };
    },
    respond_request(u, a) {
      const kind = myKind(u);
      if (!kind) return { error: 'no_profile' };
      const other = byUsername(a.p_username);
      if (!other || other.kind === kind) return { error: 'not_found' };
      const row = connections.get(kind === 'coach' ? `${u.id}|${other.user_id}` : `${other.user_id}|${u.id}`);
      if (blocked(u)) return { error: 'blocked' };
      if (!row || row.status !== 'pending' || row.requested_by === kind) return { error: 'not_found' };
      row.status = a.p_accept ? 'accepted' : 'declined';
      row.responded_at = stamp();
      row.closed_by = a.p_accept ? null : kind;
      return { status: row.status };
    },
    remove_connection(u, a) {
      const kind = myKind(u);
      if (!kind) return { error: 'no_profile' };
      const other = byUsername(a.p_username);
      if (!other || other.kind === kind) return { error: 'not_found' };
      const row = connections.get(kind === 'coach' ? `${u.id}|${other.user_id}` : `${other.user_id}|${u.id}`);
      if (row && ['pending', 'accepted'].includes(row.status)) {
        row.status = 'removed';
        row.responded_at = stamp();
        row.closed_by = kind;
      }
      return { status: 'removed' };
    },
    my_connections_v3(u) {
      return rpc.my_connections(u).map((c) => {
        const p = byUsername(c.username);
        return {
          ...c,
          holder: p?.holder ?? null,
          verified: p?.verified === true,
          club: p?.kind === 'coach' ? p.details?.club ?? null : null,
          city: p?.kind === 'coach' ? p.details?.city ?? null : null,
        };
      });
    },
    my_connections_v2(u) {
      return rpc.my_connections(u).map((c) => ({ ...c, verified: byUsername(c.username)?.verified === true }));
    },
    my_connections(u) {
      const kind = myKind(u);
      if (!kind) return [];
      return [...connections.values()]
        .filter((c) => ['pending', 'accepted'].includes(c.status) && (kind === 'coach' ? c.coach_id === u.id : c.family_id === u.id))
        .map((c) => {
          const p = profiles.get(kind === 'coach' ? c.family_id : c.coach_id);
          return { username: p.username, display_name: p.display_name, kind: p.kind, status: c.status, direction: c.requested_by === kind ? 'out' : 'in', player_id: c.family_id, since: c.responded_at ?? c.created_at };
        })
        .sort((x, y) => y.status.localeCompare(x.status) || x.username.localeCompare(y.username));
    },
    merge_offline_player(u, a) {
      // Coaches ask the family (request_link); the direct move is the admin's.
      if (!isAdmin(u)) return { error: 'not_allowed' };
      const off = String(a.p_offline ?? '');
      if (UUID.test(off)) return { error: 'not_offline' };
      const pdoc = docs.get(`academy/data/players/${off}`);
      if (!pdoc || pdoc.data.archived === true) return { error: 'not_found' };
      const fam = byUsername(a.p_username);
      if (!fam || fam.kind !== 'family') return { error: 'not_found' };
      return { ok: true, moved: moveOffline(off, fam.user_id) };
    },
    request_link(u, a) {
      if (myKind(u) !== 'coach' || blocked(u)) return { error: 'not_allowed' };
      const off = String(a.p_offline ?? '');
      if (UUID.test(off)) return { error: 'not_offline' };
      const pdoc = docs.get(`academy/data/players/${off}`);
      if (!pdoc || pdoc.data.archived === true || pdoc.data.ownerId !== u.id) return { error: 'not_found' };
      const fam = byUsername(a.p_username);
      if (!fam || fam.kind !== 'family') return { error: 'not_found' };
      if (connections.get(`${u.id}|${fam.user_id}`)?.status !== 'accepted') return { error: 'not_connected' };
      const open = [...links.values()].find((l) => l.offline_id === off && l.status === 'pending');
      if (open && open.family_id === fam.user_id) return { ok: true, id: open.id };
      if (open) Object.assign(open, { status: 'cancelled', responded_at: stamp() });
      const id = crypto.randomUUID();
      links.set(id, { id, coach_id: u.id, family_id: fam.user_id, offline_id: off, offline_name: String(pdoc.data.name ?? '').trim() || '—', status: 'pending', created_at: stamp(), responded_at: null });
      return { ok: true, id };
    },
    cancel_link(u, a) {
      const l = links.get(a.p_id);
      if (!l || l.status !== 'pending' || l.coach_id !== u.id) return { error: 'not_found' };
      Object.assign(l, { status: 'cancelled', responded_at: stamp() });
      return { ok: true };
    },
    respond_link(u, a) {
      const l = links.get(a.p_id);
      if (!l || l.status !== 'pending' || l.family_id !== u.id) return { error: 'not_found' };
      if (!a.p_accept) {
        Object.assign(l, { status: 'declined', responded_at: stamp() });
        return { ok: true, status: 'declined' };
      }
      const pdoc = docs.get(`academy/data/players/${l.offline_id}`);
      if (!pdoc || pdoc.data.archived === true || pdoc.data.ownerId !== l.coach_id || connections.get(`${l.coach_id}|${u.id}`)?.status !== 'accepted') {
        Object.assign(l, { status: 'cancelled', responded_at: stamp() });
        return { error: 'not_found' };
      }
      const moved = moveOffline(l.offline_id, u.id);
      Object.assign(l, { status: 'accepted', responded_at: stamp() });
      return { ok: true, status: 'accepted', moved };
    },
    my_link_requests(u) {
      return [...links.values()]
        .filter((l) => l.status === 'pending' && (l.coach_id === u.id || l.family_id === u.id))
        .sort((x, y) => x.created_at.localeCompare(y.created_at))
        .map((l) => {
          const c = profiles.get(l.coach_id);
          const f = profiles.get(l.family_id);
          return {
            id: l.id,
            offline_id: l.offline_id,
            offline_name: l.offline_name,
            coach_username: c?.username,
            coach_name: c?.display_name,
            family_username: f?.username,
            family_name: f?.display_name,
            direction: l.coach_id === u.id ? 'out' : 'in',
            created_at: l.created_at,
          };
        });
    },
    family_save_match(u, a) {
      const m = a.p_match;
      if (myKind(u) !== 'family') return { error: 'not_family' };
      if (blocked(u)) return { error: 'blocked' };
      if (!m || typeof m !== 'object' || Array.isArray(m) || !/^[\w.~:@+-]{1,100}$/.test(String(m.id))) return { error: 'bad_match' };
      if (m.playerId !== u.id) return { error: 'not_linked' };
      const path = `academy/data/matches/${m.id}`;
      const old = docs.get(path);
      if (old && (old.data.playerId !== u.id || (old.data.scorerId ?? '') !== u.id)) return { error: 'not_scorer' };
      putDoc(path, { ...m, scorerId: u.id, scorerRole: 'parent', ai: old?.data.ai ?? null, createdBy: old?.data.createdBy ?? u.id });
      return { ok: true };
    },
    family_delete_match(u, a) {
      if (myKind(u) !== 'family') return { error: 'not_family' };
      const d = docs.get(`academy/data/matches/${a.p_id ?? ''}`);
      if (!d || d.data.playerId !== u.id || (d.data.createdBy !== u.id && d.data.scorerId !== u.id)) return { error: 'not_found' };
      putDoc(d.path, { ...d.data, deletedAt: new Date().toISOString() });
      return { ok: true };
    },
    admin_set_flags(u, a) {
      if (!isAdmin(u)) return { error: 'not_admin' };
      const p = byUsername(a.p_username);
      if (!p) return { error: 'not_found' };
      if (a.p_blocked === true && staff.has(p.user_id)) return { error: 'staff' };
      if (a.p_blocked != null) p.blocked = !!a.p_blocked;
      if (a.p_verified != null) p.verified = !!a.p_verified;
      return { ok: true };
    },
    admin_profiles_v3(u) {
      return rpc.admin_profiles(u).map((p) => ({ ...p, holder: p.holder ?? null, staff: staff.has(p.user_id) }));
    },
    admin_profiles_v2(u) {
      return rpc.admin_profiles(u).map((p) => ({ ...p, staff: staff.has(p.user_id) }));
    },
    save_push_subscription(u, a) {
      if (!myKind(u)) return { error: 'no_profile' };
      const ep = String(a.p_endpoint ?? '');
      if (!/^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//.test(ep) || ep.length > 2000 || !/^[A-Za-z0-9_-]{80,100}$/.test(a.p_p256dh ?? '') || !/^[A-Za-z0-9_-]{16,30}$/.test(a.p_auth ?? '')) return { error: 'bad_subscription' };
      pushSubs.set(ep, { endpoint: ep, user_id: u.id, p256dh: a.p_p256dh, auth: a.p_auth, lang: a.p_lang === 'fa' ? 'fa' : 'en', user_agent: String(a.p_user_agent ?? '').slice(0, 300), created_at: stamp(), disabled_at: null });
      return { ok: true };
    },
    disable_push_subscription(u, a) {
      const x = pushSubs.get(a.p_endpoint);
      if (x && x.user_id === u.id) x.disabled_at = stamp();
      return { ok: true };
    },
    admin_profiles(u) {
      if (!isAdmin(u)) return [];
      return [...profiles.values()]
        .sort((x, y) => x.kind.localeCompare(y.kind) || x.username.localeCompare(y.username))
        .map((p) => ({
          ...p,
          consent_at: p.consent_at,
          email: [...users.values()].find((x) => x.id === p.user_id)?.email ?? '',
          connections: [...connections.values()].filter((c) => c.status === 'accepted' && (c.coach_id === p.user_id || c.family_id === p.user_id)).length,
        }));
    },
    user_emails(u, a) {
      if (!role(u)) return [];
      return [...users.values()].filter((x) => a.p_ids.includes(x.id)).map((x) => ({ id: x.id, email: x.email }));
    },
    delete_my_account(u) {
      if (isAdmin(u) && [...staff.values()].filter((x) => x.role === 'admin').length <= 1) return { status: 400, body: { message: 'last_admin' } };
      const offline = new Set([...docs.values()].filter((d) => isPlayerPath(d.path) && !UUID.test(seg(d.path)) && d.data.ownerId === u.id).map((d) => seg(d.path)));
      for (const d of [...docs.values()]) {
        const pid = docPlayer(d.path, d.data);
        if (d.path === `academy/data/players/${u.id}` || d.path.startsWith(`family/${u.id}/`)) docs.delete(d.path);
        else if (/^academy\/data\/(plans|logs|tournaments|matches)\//.test(d.path) && (pid === u.id || offline.has(pid))) docs.delete(d.path);
        else if (isPlayerPath(d.path) && offline.has(seg(d.path))) docs.delete(d.path);
      }
      dropUser(u.id);
      return undefined;
    },
  };

  const testFiles = new Map();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    if (req.method === 'OPTIONS') return res.end();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const send = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(obj === undefined ? '' : JSON.stringify(obj));
    };
    const p = url.pathname;
    // Storage: the private test-results space (supabase/test-results.sql): upload only.
    if (p.startsWith('/storage/v1/object/')) {
      const u = who(req);
      if (!u) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'JWT required' });
      const [bucket, ...rest] = decodeURIComponent(p.slice('/storage/v1/object/'.length)).split('/');
      const player = rest.length > 1 ? rest[0] : null;
      const d = player && docs.get(`academy/data/players/${player}`);
      const mayAdd = d && d.data.healthConsent === true && (isFamilyOf(u, player) || (player === u.id && profiles.get(u.id)?.kind === 'family'));
      if (req.method !== 'POST' || bucket !== 'test-results' || !mayAdd) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      if (raw.length > 10485760) return send(413, { statusCode: '413', error: 'Payload too large' });
      const name = rest.join('/');
      if (testFiles.has(name)) return send(400, { statusCode: '409', error: 'Duplicate' });
      testFiles.set(name, { owner: u.id, type: req.headers['content-type'], size: raw.length, bytes: raw });
      return send(200, { Key: `test-results/${name}` });
    }
    const body = raw.toString();
    const json = body ? JSON.parse(body) : {};
    if (p === '/auth/v1/signup') {
      const email = String(json.email).toLowerCase();
      if (users.has(email)) return send(422, { msg: 'User already registered' });
      const u = { id: crypto.randomUUID(), email, password: json.password, meta: json.data ?? {} };
      users.set(email, u);
      return send(200, issue(u));
    }
    if (p === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const u = tokens.get(json.refresh_token);
        return u ? send(200, issue(u)) : send(400, { error_description: 'Invalid refresh token' });
      }
      const u = users.get(String(json.email).toLowerCase());
      return u && u.password === json.password ? send(200, issue(u)) : send(400, { error_description: 'Invalid login credentials' });
    }
    if (p === '/auth/v1/recover') return send(200, {});
    if (p === '/functions/v1/delete-account') {
      // Like the platform's JWT check: a signed-in user's token is required before the function runs.
      if (!who(req) || who(req).service) return send(401, { msg: 'Invalid JWT' });
      const r = await deleteAccountFunction(
        new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: { authorization: req.headers.authorization ?? '', apikey: req.headers.apikey ?? '' }, body: body || undefined }),
        { url: `http://localhost:${port}`, serviceKey: SERVICE_KEY, anonKey: 'test' },
      );
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      return res.end(await r.text());
    }
    if (p === '/functions/v1/notify') {
      if (!who(req) || who(req).service) return send(401, { msg: 'Invalid JWT' });
      const r = await notifyFunction(
        new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: { authorization: req.headers.authorization ?? '', apikey: req.headers.apikey ?? '' }, body: body || undefined }),
        // No secrets: the function makes its key pair and keeps it in app_keys, like on Supabase.
        { url: `http://localhost:${port}`, serviceKey: SERVICE_KEY, anonKey: 'test', vapid: { publicKey: '', privateKey: '', subject: '' }, appUrl: '' },
        async (sub, message, vapid) => {
          pushes.push({ endpoint: sub.endpoint, message, vapidPublic: vapid.publicKey, subject: vapid.subject });
          return sub.endpoint.includes('gone') ? 410 : 201;
        },
      );
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      return res.end(await r.text());
    }
    // The invite link's page is shown before signing in (granted to anon in supabase/family.sql).
    if (p === '/rest/v1/rpc/family_invite_info') return send(200, rpc.family_invite_info(null, json));
    if (p === '/rest/v1/rpc/coach_invite_info') return send(200, rpc.coach_invite_info(null, json));
    if (p === '/rest/v1/rpc/family_code_info') return send(200, rpc.family_code_info(null, json));
    const u = who(req);
    if (!u) return send(401, { message: 'JWT required' });
    if (p === '/auth/v1/user' && req.method === 'GET') return u.service ? send(401, {}) : send(200, { id: u.id, email: u.email });
    if (p === '/auth/v1/user' && req.method === 'PUT') {
      u.password = json.password;
      return send(200, { id: u.id, email: u.email });
    }
    if (p.startsWith('/auth/v1/admin/users/') && req.method === 'DELETE') {
      if (!u.service) return send(403, { msg: 'User not allowed' });
      const id = p.split('/').pop();
      if (![...users.values()].some((x) => x.id === id)) return send(404, { msg: 'User not found' });
      dropUser(id);
      return send(200, {});
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = rpc[p.split('/').pop()];
      if (!fn) return send(404, { code: 'PGRST202', message: 'Could not find the function' });
      const out = fn(u, json);
      if (out && typeof out === 'object' && 'status' in out && 'body' in out) return send(out.status, out.body);
      return out === undefined ? send(204) : send(200, out);
    }
    if (p === '/rest/v1/docs') {
      const filters = filtersOf(url);
      const visible = [...docs.values()].filter((d) => (u.service || canRead(u, d.path, d.data)) && passes(d, filters)).sort((a, b) => a.path.localeCompare(b.path));
      if (req.method === 'GET') {
        const [from, to] = (req.headers.range ?? '0-9999').split('-').map(Number);
        return send(200, pick(visible.slice(from, to + 1), url));
      }
      if (req.method === 'POST') {
        const old = docs.get(json.path);
        const ok =
          u.service ||
          (old ? canUpdate(u, json.path, old.data, json.data) && canRead(u, json.path, old.data) : canInsert(u, json.path, json.data) && canRead(u, json.path, json.data));
        if (!ok) return send(403, { message: 'new row violates row-level security policy for table "docs"' });
        appPutDoc(json.path, json.data);
        return send(201);
      }
      if (req.method === 'DELETE') {
        if (!filters.length) return send(400, { message: 'DELETE requires a WHERE clause' });
        // Like PostgREST: rows the rules do not allow are simply not deleted.
        const gone = [];
        for (const d of visible) {
          if (u.service || canDelete(u, d.path, d.data)) {
            docs.delete(d.path);
            gone.push(d);
          }
        }
        if (/return=representation/.test(req.headers.prefer ?? '')) return send(200, url.searchParams.get('select') ? pick(gone, url) : gone);
        return send(204);
      }
      if (req.method === 'PATCH') {
        if (!filters.length) return send(400, { message: 'UPDATE requires a WHERE clause' });
        for (const d of visible) if (u.service || canUpdate(u, d.path, d.data, json.data)) appPutDoc(d.path, json.data);
        return send(204);
      }
    }
    if (p === '/rest/v1/subscriptions') {
      const eq = (k) => url.searchParams.get(k)?.replace(/^eq\./, '');
      if (req.method === 'GET') {
        let rows = [...subs.values()].filter((r) => r.user_id === u.id || isAdmin(u));
        if (eq('user_id')) rows = rows.filter((r) => r.user_id === eq('user_id'));
        return send(200, rows);
      }
      if (!isAdmin(u)) return send(403, { message: 'row-level security' });
      if (req.method === 'POST') {
        if (json.source !== 'manual') return send(403, { message: 'row-level security' });
        subs.set(json.user_id, { user_id: json.user_id, plan: json.plan, expires_at: json.expires_at ?? null, source: 'manual' });
        return send(201);
      }
      if (req.method === 'DELETE') {
        subs.delete(eq('user_id'));
        return send(204);
      }
    }
    // Tables only the Edge Functions reach (service role); signed-in people use the RPCs.
    const tables = {
      profiles: [profiles, 'user_id'],
      connections: [connections, null],
      push_subscriptions: [pushSubs, 'endpoint'],
      match_notifications: [matchNotes, 'match_id'],
      app_keys: [appKeys, 'name'],
    };
    const tname = p.replace('/rest/v1/', '');
    if (tables[tname]) {
      if (!u.service) return send(req.method === 'GET' ? 200 : 403, req.method === 'GET' ? [] : { message: 'row-level security' });
      const [map, pk] = tables[tname];
      const filters = filtersOf(url);
      const rows = [...map.values()].filter((r) => passes(r, filters));
      if (req.method === 'GET') return send(200, pick(rows, url));
      if (req.method === 'PATCH') {
        for (const r of rows) Object.assign(r, json);
        return send(204);
      }
      if (req.method === 'POST' && pk) {
        const ignore = /ignore-duplicates/.test(req.headers.prefer ?? '');
        const added = [];
        for (const item of Array.isArray(json) ? json : [json]) {
          if (map.has(item[pk]) && ignore) continue;
          const row = tname === 'match_notifications' ? { sent_at: stamp(), ...item } : item;
          map.set(item[pk], { ...(map.get(item[pk]) ?? {}), ...row });
          added.push(row);
        }
        return send(201, /return=representation/.test(req.headers.prefer ?? '') ? added : undefined);
      }
      return send(405, {});
    }
    if (p === '/rest/v1/staff') {
      if (req.method === 'GET') return send(200, u.service || role(u) ? pick([...staff.values()].filter((r) => passes(r, filtersOf(url))), url) : []);
      return send(403, {});
    }
    send(404, { message: 'not found ' + p });
  });
  const linkFor = (email) => issue(users.get(email));
  /** For tests: a direct call as a user, through the same rules. */
  const as = (email) => {
    const user = users.get(email);
    return {
      rpc: (fn, args = {}) => rpc[fn](user, args),
      read: () => [...docs.values()].filter((d) => canRead(user, d.path, d.data)).map((d) => d.path),
      canInsert: (path, data) => canInsert(user, path, data),
      canUpdate: (path, data) => canUpdate(user, path, docs.get(path)?.data, data),
      canDelete: (path) => canDelete(user, path, docs.get(path)?.data),
    };
  };
  return new Promise((r) => server.listen(port, () => r({ server, docs, staff, invites, subs, users, profiles, connections, links, pushSubs, matchNotes, appKeys, pushes, linkFor, as, families, familyParents, familyChildren, familyInvites, familyEvents, coachPlans, coachRequests, coachSessions, coachInvites, testFiles })));
}
