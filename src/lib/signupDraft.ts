/**
 * The answers given on the sign-up screens before the account exists. They wait on this device and are
 * saved to the account right after it is made (applySignupDraft), then the draft is removed.
 */
export const DRAFT_KEY = 'tennis-progress:signup-draft';

/** One player's answers: the adult player themself, or one child of a family. */
export interface PlayerAnswers {
  first: string;
  last: string;
  day: string;
  month: string;
  year: string;
  heightUnit: 'cm' | 'ft';
  height: string;
  ft: string;
  inch: string;
  weightUnit: 'kg' | 'lb';
  weight: string;
  hand: '' | 'right' | 'left';
  backhand: '' | 'one' | 'two';
  utr: string;
  itfJunior: string;
  itfPro: string;
  te12: string;
  te14: string;
  te16: string;
  motherCm: string;
  fatherCm: string;
  tour: '' | 'atp' | 'wta';
  tourSingles: string;
  tourDoubles: string;
  vo2: string;
  health: boolean;
  fileName: string;
}
export const emptyPlayer = (): PlayerAnswers => ({
  first: '', last: '', day: '', month: '', year: '', heightUnit: 'cm', height: '', ft: '', inch: '', weightUnit: 'kg', weight: '',
  hand: '', backhand: '', utr: '', itfJunior: '', itfPro: '', te12: '', te14: '', te16: '', motherCm: '', fatherCm: '',
  tour: '', tourSingles: '', tourDoubles: '', vo2: '', health: false, fileName: '',
});

/** A child connected with a family code: its family's names, found before signing up. */
export interface Connected {
  code: string;
  children: string[];
  inviter: string;
}

export interface SignupDraft {
  kind: 'player' | 'family' | 'coach';
  parentFirst?: string;
  parentLast?: string;
  /** Player: [their own answers]. Family: the children they create, in order. */
  players: PlayerAnswers[];
  connected?: Connected;
  tips?: boolean;
  /** Set when "Agree and continue" is pressed: only that account receives these answers. */
  email?: string;
}

/**
 * Test-result files picked on the sign-up screens, by player (index in SignupDraft.players). Files stay
 * in memory only: they are uploaded right after the account is made, on this page.
 */
export const pendingFiles = new Map<number, File>();
export const MAX_FILE = 10 * 1024 * 1024;
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

export function saveDraft(d: SignupDraft) {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* private mode: the answers are just not kept */
  }
}
export function loadDraft(): SignupDraft | null {
  try {
    const d = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? 'null') as SignupDraft | null;
    return d && Array.isArray(d.players) ? d : null;
  } catch {
    return null;
  }
}
export function clearDraft() {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/* ───────── checking the answers ───────── */
const num = (s: string) => {
  const t = s.trim().replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٫,]/g, '.');
  return t === '' ? null : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
export const digits = num;

/** YYYY-MM-DD for a real date, else null. */
export function birthDate(p: Pick<PlayerAnswers, 'day' | 'month' | 'year'>): string | null {
  const d = num(p.day), m = num(p.month), y = num(p.year);
  if (!d || !m || !y || !Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y) || y < 1900) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function ageOn(iso: string, today = new Date()): number {
  const [y, m, d] = iso.split('-').map(Number);
  let a = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) a--;
  return a;
}

export function heightCm(p: PlayerAnswers): number | null {
  if (p.heightUnit === 'cm') return num(p.height);
  const f = num(p.ft), i = num(p.inch);
  if (f === null && i === null) return null;
  if (Number.isNaN(f) || Number.isNaN(i)) return NaN;
  return Math.round(((f ?? 0) * 12 + (i ?? 0)) * 2.54);
}
export function weightKg(p: PlayerAnswers): number | null {
  const w = num(p.weight);
  if (w === null || Number.isNaN(w) || p.weightUnit === 'kg') return w;
  return Math.round(w * 0.45359237 * 10) / 10;
}

/** Ranges the server checks too (supabase/onboarding.sql, clean_player_extra). */
export const RANGES: Record<string, [number, number]> = {
  heightCm: [50, 250], weightKg: [10, 250], utr: [1, 16.5], itfJunior: [1, 9999], itfPro: [1, 9999], te12: [1, 9999], te14: [1, 9999],
  te16: [1, 9999], motherCm: [100, 230], fatherCm: [100, 230], tourSingles: [1, 9999], tourDoubles: [1, 9999], vo2max: [10, 95],
};
export const inRange = (key: string, v: number | null) => v === null || (!Number.isNaN(v) && v >= RANGES[key][0] && v <= RANGES[key][1] && (RANGES[key][1] !== 9999 || Number.isInteger(v)));

/** The answers as the server stores them (update_player_details), and hand / backhand. */
export function toDetails(p: PlayerAnswers): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const bd = birthDate(p);
  if (bd) out.birthDate = bd;
  const put = (k: string, v: number | null) => {
    if (v !== null && !Number.isNaN(v) && inRange(k, v)) out[k] = v;
  };
  put('heightCm', heightCm(p));
  put('weightKg', weightKg(p));
  for (const k of ['utr', 'itfJunior', 'itfPro', 'te12', 'te14', 'te16', 'motherCm', 'fatherCm', 'tourSingles', 'tourDoubles'] as const) put(k, num(p[k]));
  if (p.tour) out.tour = p.tour;
  const vo2 = num(p.vo2);
  if (p.health) out.healthConsent = true;
  if (p.health && vo2 !== null) put('vo2max', vo2);
  return out;
}
export const handPatch = (p: PlayerAnswers) => ({ ...(p.hand ? { hand: p.hand } : {}), ...(p.backhand ? { backhand: p.backhand } : {}) });

type Rpc = <T>(name: string, args: Record<string, unknown>) => Promise<T>;
/** Puts a test-result file in the player's private folder (supabase/test-results.sql). */
export type Upload = (player: string, file: File) => Promise<boolean>;
type R = { ok?: boolean; error?: string; id?: string } | null;

/**
 * Saves a draft to the new account: the parent's name and the tips choice, the own player's answers,
 * and the other children (made here). Each step goes on if one fails; what failed can be filled in
 * later in the profile. Returns the steps that failed.
 */
export async function applySignupDraft(d: SignupDraft, me: string, rpc: Rpc, upload?: Upload, files: Map<number, File> = pendingFiles): Promise<string[]> {
  const failed: string[] = [];
  const step = async (name: string, fn: () => Promise<R>) => {
    try {
      const r = await fn();
      if (!r?.ok) failed.push(`${name}:${r?.error ?? 'failed'}`);
      return r;
    } catch {
      failed.push(`${name}:failed`);
      return null;
    }
  };
  const details: Record<string, string> = {};
  if (d.kind === 'family' && d.parentFirst && d.parentLast) details.parentName = `${d.parentFirst.trim()} ${d.parentLast.trim()}`;
  if (d.tips) details.tips = 'yes';
  if (Object.keys(details).length)
    await step('profile', () => rpc<R>('update_my_profile_v2', { p_first: null, p_last: null, p_details: details, p_discoverable: null, p_notify_live: null }));

  // Whose answers go to the account's own player: an adult player's, or a family's first child made
  // at sign-up (a family that joined with a code has no own player: every child it made is new).
  const own = d.kind === 'player' || (d.kind === 'family' && !d.connected) ? d.players[0] : null;
  // The test results, once the details (with the health consent) are saved.
  const addFile = async (i: number, player: string, p: PlayerAnswers) => {
    const f = files.get(i);
    if (!f || !upload || !p.health || !p.fileName) return;
    try {
      if (!(await upload(player, f))) failed.push('file:failed');
    } catch {
      failed.push('file:failed');
    }
  };
  if (own) {
    const hp = handPatch(own);
    if (Object.keys(hp).length) await step('hand', () => rpc<R>(d.kind === 'player' ? 'family_update_player' : 'family_update_child', d.kind === 'player' ? { p_patch: hp } : { p_player: me, p_patch: hp }));
    const det = toDetails(own);
    if (Object.keys(det).length) await step('details', () => rpc<R>('update_player_details', { p_player: me, p_patch: det }));
    await addFile(0, me, own);
  }
  if (d.kind === 'family') {
    for (const [k, c] of (own ? d.players.slice(1) : d.players).entries()) {
      const bd = birthDate(c);
      const r = await step('child', () => rpc<R>('family_add_child', { p_first: c.first.trim(), p_last: c.last.trim(), p_birth_year: bd ? Number(bd.slice(0, 4)) : null }));
      if (!r?.ok || !r.id) continue;
      const hp = handPatch(c);
      if (Object.keys(hp).length) await step('hand', () => rpc<R>('family_update_child', { p_player: r.id, p_patch: hp }));
      const det = toDetails(c);
      if (Object.keys(det).length) await step('details', () => rpc<R>('update_player_details', { p_player: r.id, p_patch: det }));
      await addFile(own ? k + 1 : k, r.id, c);
    }
  }
  return failed;
}

/* ───────── editing a player's answers later (Your family → a child → Basics, Game…) ───────── */
type Stored = Partial<Record<'name' | 'birthDate' | 'tour' | 'hand' | 'backhand', string | null>> &
  Partial<Record<'birthYear' | 'heightCm' | 'weightKg' | 'utr' | 'itfJunior' | 'itfPro' | 'te12' | 'te14' | 'te16' | 'motherCm' | 'fatherCm' | 'tourSingles' | 'tourDoubles' | 'vo2max', number | null>> & {
    healthConsent?: boolean | null;
  };

/** A saved player as the answers on the sign-up screens. */
export function fromPlayer(pl: Stored): PlayerAnswers {
  const p = emptyPlayer();
  const words = (pl.name ?? '').trim().split(/\s+/);
  p.first = words[0] ?? '';
  p.last = words.slice(1).join(' ');
  const bd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pl.birthDate ?? '');
  if (bd) {
    p.year = bd[1];
    p.month = String(Number(bd[2]));
    p.day = String(Number(bd[3]));
  } else if (pl.birthYear) p.year = String(pl.birthYear);
  const str = (v: number | null | undefined) => (v == null ? '' : String(v));
  p.height = str(pl.heightCm);
  p.weight = str(pl.weightKg);
  if (pl.hand === 'right' || pl.hand === 'left') p.hand = pl.hand;
  if (pl.backhand === 'one' || pl.backhand === 'two') p.backhand = pl.backhand;
  for (const k of ['utr', 'itfJunior', 'itfPro', 'te12', 'te14', 'te16', 'motherCm', 'fatherCm', 'tourSingles', 'tourDoubles'] as const) p[k] = str(pl[k]);
  if (pl.tour === 'atp' || pl.tour === 'wta') p.tour = pl.tour;
  p.vo2 = str(pl.vo2max);
  p.health = pl.healthConsent === true;
  return p;
}

export const SECTION_KEYS = {
  about: ['birthDate'],
  game: ['heightCm', 'weightKg'],
  rank: ['utr', 'itfJunior', 'itfPro', 'te12', 'te14', 'te16', 'motherCm', 'fatherCm'],
  pro: ['tour', 'tourSingles', 'tourDoubles', 'healthConsent', 'vo2max'],
} as const;

/** The details of one section, an emptied answer as null (removed). */
export function sectionPatch(p: PlayerAnswers, section: keyof typeof SECTION_KEYS): Record<string, unknown> {
  const all = toDetails(p);
  const out: Record<string, unknown> = {};
  for (const k of SECTION_KEYS[section]) out[k] = k in all ? all[k] : null;
  if (section === 'pro' && !p.health) out.healthConsent = false;
  return out;
}
