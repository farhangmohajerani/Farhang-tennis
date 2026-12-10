/**
 * Before the app opens (online version), screen for screen as on the 21GRAM design canvas, rows 1–4:
 * language → welcome → sign in / reset password, and sign-up for a player, a parent (one child or
 * more, made here or connected with a family code) or a coach → create your account → your privacy.
 * The answers wait on this device (lib/signupDraft) and are saved to the account once it exists.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { SupabaseAuth } from '../lib/storage';
import { CONSENT_VERSION } from '../lib/social';
import { PrivacyNoticeOverlay } from '../components/PrivacyNotice';
import { friendly } from '../lib/authText';
import { ST, fill } from './signupText';
import { S, Screen, Top, Title, Grow, Primary, Lime, Outline, Icon, P, ErrorLine, Why, Avatar, isFa } from './kit';
import {
  emptyPlayer, saveDraft, loadDraft, clearDraft, birthDate, ageOn, heightCm, weightKg, digits, inRange, RANGES,
  pendingFiles, MAX_FILE, FILE_TYPES, type PlayerAnswers, type Connected,
} from '../lib/signupDraft';

const PREFS = 'tennis-progress:prefs';
const savedLang = (): string | null => {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS) ?? '{}').lang ?? null;
  } catch {
    return null;
  }
};
const saveLang = (lang: string) => {
  try {
    const p = JSON.parse(window.localStorage.getItem(PREFS) ?? '{}');
    window.localStorage.setItem(PREFS, JSON.stringify({ ...p, lang }));
  } catch {
    /* ignore */
  }
};
const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim();
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Step =
  | 'language' | 'main' | 'signin' | 'forgot' | 'sent' | 'recovery' | 'persona'
  | 'about' | 'game' | 'rank' | 'pro' | 'account'
  | 'parent-about' | 'parent-child' | 'connect' | 'family'
  | 'coach-about' | 'consent';
export type StartScreen = 'signin' | 'signup' | 'recovery' | 'welcome';

/* ───────── small pieces copied from the design screens ───────── */
const footerStyle: CSSProperties = { ...S.footer, position: 'sticky', bottom: 0, paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))' };
export const formStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 24, padding: '20px 24px 24px', margin: 0 };
export const col8: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 };
const fieldset: CSSProperties = { border: 0, margin: 0, padding: 0, minWidth: 0 };
const legend = (mb: number): CSSProperties => ({ padding: 0, marginBottom: mb, fontSize: 16, fontWeight: 700 });
const hint: CSSProperties = { margin: '0 0 10px', fontSize: 15, color: 'var(--tp-muted)' };
const hintTight: CSSProperties = { margin: '-4px 0 0', fontSize: 15, color: 'var(--tp-muted)' };
const smallLabel: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15, fontWeight: 700 };
export const bad = '3px solid var(--tp-bad)';
export const inputStyle = (err?: boolean, extra?: CSSProperties): CSSProperties => ({ ...S.input52, ...(err ? { border: bad } : null), ...extra });
const small = (err?: boolean, width: number | string = '100%'): CSSProperties => ({ ...S.input52, width, padding: '0 12px', ...(err ? { border: bad } : null) });
const linkBtn: CSSProperties = { display: 'inline-block', padding: '12px 4px', fontWeight: 700, border: 0, background: 'transparent', color: 'var(--tp-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' };
const optionalPill: CSSProperties = { margin: '0 0 12px', display: 'inline-block', padding: '4px 12px', border: '2px solid var(--tp-ink)', borderRadius: 999, fontSize: 14, fontWeight: 700 };

function Footer({ children, pad = 28 }: { children: ReactNode; pad?: number }) {
  return <div style={{ ...footerStyle, paddingBottom: `max(${pad}px, env(safe-area-inset-bottom, 0px))` }}>{children}</div>;
}

/** The red circle-i. */
const ErrIcon = ({ size = 18, sw = 2.6 }: { size?: number; sw?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 7v6M12 16.5v.5" />
  </svg>
);

/** "There's a problem" with a link to each question to fix (StateErrors on the canvas). */
export type Errs = Record<string, string>;
export function ProblemBox({ errs }: { errs: Errs }) {
  const ref = useRef<HTMLDivElement>(null);
  const keys = Object.keys(errs);
  useEffect(() => {
    if (keys.length) ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join()]);
  if (!keys.length) return null;
  return (
    <div ref={ref} role="alert" tabIndex={-1} data-testid="problem" style={{ margin: '16px 24px 0', padding: 16, border: bad, borderRadius: 14, background: 'var(--tp-surface)', outline: 'none' }}>
      <p style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 700, color: 'var(--tp-bad)' }}>
        <ErrIcon size={22} sw={2.4} />
        {ST.problem}
      </p>
      <ul style={{ margin: 0, paddingInlineStart: 20, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 16 }}>
        {keys.map((k) => (
          <li key={k}>
            <a
              href={`#${k}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(k)?.focus();
              }}
              style={{ display: 'inline-block', padding: '4px 0', fontWeight: 700, color: 'var(--tp-bad)' }}
            >
              {errs[k]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
/** The red line above a question that needs fixing. */
export function FieldErr({ id, children, style }: { id: string; children?: string; style?: CSSProperties }) {
  if (!children) return null;
  return (
    <p id={id} data-testid="field-error" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: 'var(--tp-bad)', ...style }}>
      <ErrIcon />
      <span>
        <span className="sr">{ST.errorPrefix}</span>
        {children}
      </span>
    </p>
  );
}

/** A big choice card with an icon (who's joining, how to add your child). */
function PickCard({ name, value, checked, onPick, icon, title, text, testId }: { name: string; value: string; checked: boolean; onPick: () => void; icon: ReactNode; title: string; text: string; testId: string }) {
  return (
    <label className="pick" data-testid={testId} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14, padding: 16, border: '2px solid var(--tp-field)', borderRadius: 16, background: 'var(--tp-surface)', cursor: 'pointer' }}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onPick} />
      <span aria-hidden="true" style={{ width: 52, height: 52, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 14, background: 'var(--tp-lime-soft)' }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--tp-ink)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {icon}
        </svg>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 18, fontWeight: 700 }}>{title}</span>
        <span style={{ display: 'block', marginTop: 2, fontSize: 15, lineHeight: 1.4, color: 'var(--tp-muted)' }}>{text}</span>
      </span>
      <span className="off" aria-hidden="true" style={{ width: 24, height: 24, flexShrink: 0, borderRadius: 999, border: '2px solid var(--tp-field)', boxSizing: 'border-box' }} />
      <span className="on" aria-hidden="true" style={{ width: 26, height: 26, flexShrink: 0, placeItems: 'center', borderRadius: 999, background: 'var(--tp-ink)' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--tp-lime)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    </label>
  );
}

/** Two equal boxes that fill dark when picked (Right / Left, One- / Two-handed, ATP / WTA). */
function TwoBoxes<V extends string>({ name, value, options, onPick }: { name: string; value: V | ''; options: [V, string][]; onPick: (v: V) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
      {options.map(([v, label]) => (
        <label key={v} className="opt" data-testid={`${name}-${v}`} style={{ position: 'relative', height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: '2px solid var(--tp-field)', borderRadius: 12, background: 'var(--tp-surface)', fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onPick(v)} />
          {label}
        </label>
      ))}
    </div>
  );
}

/** cm / ft in, kg / lb. */
function UnitToggle<V extends string>({ name, label, value, options, onPick }: { name: string; label: string; value: V; options: [V, string][]; onPick: (v: V) => void }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 12, background: 'var(--tp-avatar)' }}>
      {options.map(([v, l]) => (
        <label key={v} className="opt" data-testid={`${name}-${v}`} style={{ position: 'relative', minWidth: 56, height: 40, display: 'grid', placeItems: 'center', padding: '0 10px', border: '2px solid transparent', borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          <input type="radio" name={name} checked={value === v} onChange={() => onPick(v)} />
          {l}
        </label>
      ))}
    </div>
  );
}

/** Password with Show / Hide and the 8-characters rule (the account screens). */
export function NewPassword({ id, value, onChange, err, hintText }: { id: string; value: string; onChange: (v: string) => void; err?: string; hintText?: string }) {
  const [show, setShow] = useState(false);
  const ok = value.length >= 8;
  return (
    <div style={col8}>
      <label htmlFor={id} style={S.label}>
        {ST.password}
      </label>
      <FieldErr id={`${id}-err`}>{err}</FieldErr>
      <div style={{ position: 'relative' }}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={err ? true : undefined}
          aria-describedby={`${id}-rule${hintText ? ` ${id}-hint` : ''}`}
          data-testid="password"
          style={inputStyle(!!err, { paddingTop: 0, paddingBottom: 0, paddingInlineStart: 14, paddingInlineEnd: 84 })}
        />
        <button type="button" aria-controls={id} onClick={() => setShow(!show)} data-testid="password-show" style={{ position: 'absolute', insetInlineEnd: 4, top: 4, height: 44, minWidth: 72, border: 0, borderRadius: 9, background: 'var(--tp-avatar)', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          {show ? ST.hide : ST.show}
        </button>
      </div>
      <p id={`${id}-rule`} data-testid="pw-rule" data-ok={ok} style={{ margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700 }}>
        {ok ? (
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="11" fill="var(--tp-good)" />
            <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="var(--tp-surface)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="var(--tp-field)" strokeWidth="2.4" />
          </svg>
        )}
        {ST.rule8}
        <span className="sr" aria-live="polite">
          {ok ? ST.ruleOk : ST.ruleNotYet}
        </span>
      </p>
      {hintText && (
        <p id={`${id}-hint`} style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
          {hintText}
        </p>
      )}
    </div>
  );
}

/** Password on sign-in and new-password screens: underlined Show. */
function PasswordBig({ id, value, onChange, autoComplete, label }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ padding: '20px 24px 0' }}>
      <label htmlFor={id} style={S.label16}>
        {label}
      </label>
      <div style={{ position: 'relative' }}>
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} data-testid={id} style={{ ...S.input56, paddingInlineEnd: 84 }} />
        <button type="button" onClick={() => setShow(!show)} data-testid={`${id}-show`} aria-controls={id} style={{ position: 'absolute', insetInlineEnd: 4, top: 4, height: 48, padding: '0 14px', border: 0, background: 'transparent', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 16, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
          {show ? ST.hide : ST.show}
        </button>
      </div>
    </div>
  );
}

function EmailBig({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div style={{ padding: '20px 24px 0' }}>
      <label htmlFor="em" style={S.label16}>
        {ST.email}
      </label>
      <input id="em" type="email" inputMode="email" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="email" data-testid="email" style={S.input56} />
    </div>
  );
}

/** "By creating an account you agree to our Privacy notice." */
export function AgreeLine({ onRead }: { onRead: () => void }) {
  const [a, b] = ST.agreeLine.split('{privacy}');
  return (
    <p style={{ margin: '0 0 4px', fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }} data-testid="legal-line">
      {a}
      <a
        href="#privacy"
        data-testid="open-privacy"
        onClick={(e) => {
          e.preventDefault();
          onRead();
        }}
        style={{ fontWeight: 700 }}
      >
        {ST.privacyNotice}
      </a>
      {b}
    </p>
  );
}

const PERSONA_ICONS = {
  player: (
    <>
      <ellipse cx="14.5" cy="8.5" rx="5.5" ry="6.5" transform="rotate(40 14.5 8.5)" />
      <path d="M10.2 13.6 4 20" />
      <path d="M11.5 6.2l5.6 4.6M10.4 9.6l4.3 3.5" />
    </>
  ),
  family: (
    <>
      <circle cx="8.5" cy="6.5" r="3" />
      <path d="M2.5 20c0-3.6 2.7-6.2 6-6.2s6 2.6 6 6.2" />
      <circle cx="17.5" cy="10" r="2.3" />
      <path d="M15 20c0-2.7 1.1-4.5 2.9-4.5s3.1 1.8 3.1 4.5" />
    </>
  ),
  coach: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V2.8h6V4" />
      <path d="M8.5 10.5h7M8.5 14.5h4.5" />
    </>
  ),
  create: (
    <>
      <circle cx="10" cy="7.5" r="3.5" />
      <path d="M3.5 20c0-3.8 2.9-6.5 6.5-6.5 1.4 0 2.6.4 3.6 1" />
      <path d="M18 14v6M15 17h6" />
    </>
  ),
  connect: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
};

/* ───────── the flow ───────── */
type Kind = 'player' | 'family' | 'coach';

/**
 * The same screens, for a family that already has an account: 'edit' changes one section of a child's
 * (or your own) answers, 'add' goes through the four screens for a new child. onSave returns an error
 * message, or null when it worked.
 */
export interface EditMode {
  mode: 'edit' | 'add';
  section: 'about' | 'game' | 'rank' | 'pro';
  child: boolean;
  player: PlayerAnswers;
  onSave: (p: PlayerAnswers) => Promise<string | null>;
  onBack: () => void;
}

export function Signup({
  auth, onDone, screen, notice, codeInfo, edit,
}: {
  auth?: SupabaseAuth;
  onDone?: () => void;
  edit?: EditMode;
  screen?: StartScreen;
  notice?: string;
  /** Who invites with a family code, checked before signing up (family_code_info). */
  codeInfo?: (code: string) => Promise<{ ok?: boolean; error?: string; inviter?: string; children?: string[] }>;
}) {
  const startStep: Step = edit ? edit.section : screen === 'recovery' ? 'recovery' : screen === 'signup' ? 'persona' : notice || screen === 'signin' ? 'signin' : savedLang() ? 'main' : 'language';
  const [step, setStepRaw] = useState<Step>(startStep);
  const old = edit ? null : loadDraft();
  const [kind, setKind] = useState<Kind | null>(edit ? (edit.child ? 'family' : 'player') : old?.kind ?? null);
  const [players, setPlayers] = useState<PlayerAnswers[]>(
    // A picked file is kept in memory only: after a reload it has to be picked again.
    edit ? [edit.player] : old?.players.length ? old.players.map((x, i) => (pendingFiles.has(i) ? x : { ...x, fileName: '' })) : [emptyPlayer()],
  );
  const [cur, setCur] = useState(0);
  const [parentFirst, setParentFirst] = useState(old?.parentFirst ?? '');
  const [parentLast, setParentLast] = useState(old?.parentLast ?? '');
  const [connected, setConnected] = useState<Connected | undefined>(old?.connected);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guardian, setGuardian] = useState(false);
  const [consent, setConsent] = useState({ agree: false, children: false, tips: old?.tips ?? false });
  const [reading, setReading] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(notice ? { text: notice, bad: true } : null);
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState(isFa() ? 'fa' : 'en');
  const [how, setHow] = useState<'create' | 'connect' | null>(null);
  const [personaErr, setPersonaErr] = useState(false);
  const [code, setCode] = useState('');
  const [found, setFound] = useState<Connected | null>(null);
  const [codeErr, setCodeErr] = useState('');

  const p = players[cur] ?? emptyPlayer();
  const child = kind === 'family';
  const setP = (patch: Partial<PlayerAnswers>) => setPlayers((ps) => ps.map((x, i) => (i === cur ? { ...x, ...patch } : x)));

  // The answers wait on this device in case the page is closed half-way.
  useEffect(() => {
    if (kind && !edit) saveDraft({ kind, players, parentFirst, parentLast, connected, tips: consent.tips });
  }, [kind, players, parentFirst, parentLast, connected, consent.tips]);

  // Each screen is a browser history entry, so the phone's back gesture goes one screen back.
  useEffect(() => {
    history.replaceState({ ...(history.state ?? {}), authStep: startStep }, '');
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { authStep?: Step; cur?: number } | null)?.authStep;
      if (s) {
        setStepRaw(s);
        if (typeof (e.state as { cur?: number }).cur === 'number') setCur((e.state as { cur: number }).cur);
        setMsg(null);
        setErrs({});
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (s: Step, at = cur) => {
    setMsg(null);
    setErrs({});
    setPersonaErr(false);
    setStepRaw(s);
    setCur(at);
    history.pushState({ ...(history.state ?? {}), authStep: s, cur: at }, '');
    window.scrollTo(0, 0);
  };
  const back = (fallback: Step) => () => {
    if (edit && step === edit.section) return edit.onBack();
    if ((history.state as { authStep?: Step } | null)?.authStep && history.length > 1 && step !== startStep) history.back();
    else go(fallback);
  };

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      setMsg({ text: friendly(e instanceof Error ? e.message : String(e)), bad: true });
    } finally {
      setBusy(false);
    }
  };
  const check = (e: Errs, next: () => void) => {
    setErrs(e);
    if (!Object.keys(e).length) next();
  };
  // Editing: the answers are saved where sign-up would go to the next screen.
  // over: answers just cleared (Skip), which this render's p does not show yet.
  const saveEdit = (over?: Partial<PlayerAnswers>) => {
    if (!edit || busy) return;
    setBusy(true);
    setMsg(null);
    edit
      .onSave(over ? { ...p, ...over } : p)
      .then((err) => err && setMsg({ text: err, bad: true }))
      .catch(() => setMsg({ text: ST.saveFailed, bad: true }))
      .finally(() => setBusy(false));
  };
  const editing = edit?.mode === 'edit';
  const nextOr = (go2: () => void) => (editing ? saveEdit : go2);
  const nextLabel = editing ? ST.saveChanges : ST.continue;

  const msgLine = msg && (msg.bad ? <ErrorLine style={{ margin: 0 }} testId="auth-message">{msg.text}</ErrorLine> : <p role="status" data-testid="auth-message" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--tp-good)' }}>{msg.text}</p>);

  /* ---------- answers checks ---------- */
  const aboutErrs = (): Errs => {
    const e: Errs = {};
    if (!cleanName(p.first)) e.first = child ? ST.errFirstChild : ST.errFirst;
    if (!cleanName(p.last)) e.last = child ? ST.errLastChild : ST.errLast;
    const bd = birthDate(p);
    if (!p.day.trim() && !p.month.trim() && !p.year.trim()) e.day = ST.errDobMissing;
    else if (!bd) e.day = ST.errDob;
    else if (!child && ageOn(bd) < 16) e.day = ST.errAge16;
    else if (child && (ageOn(bd) < 3 || ageOn(bd) > 25)) e.day = ST.errChildAge;
    return e;
  };
  const rangeErr = (key: string, label: string, v: number | null, id: string, e: Errs) => {
    if (!inRange(key, v)) e[id] = fill(ST.errRange, { label, min: RANGES[key][0], max: RANGES[key][1] });
  };
  const gameErrs = (): Errs => {
    const e: Errs = {};
    rangeErr('heightCm', ST.height, heightCm(p), 'height', e);
    rangeErr('weightKg', ST.weight, weightKg(p), 'weight', e);
    return e;
  };
  const rankErrs = (): Errs => {
    const e: Errs = {};
    rangeErr('utr', ST.utr, digits(p.utr), 'utr', e);
    rangeErr('itfJunior', `${ST.itf} · ${ST.junior}`, digits(p.itfJunior), 'itfJunior', e);
    rangeErr('itfPro', `${ST.itf} · ${ST.pro}`, digits(p.itfPro), 'itfPro', e);
    rangeErr('te12', `${ST.te} · ${ST.u12}`, digits(p.te12), 'te12', e);
    rangeErr('te14', `${ST.te} · ${ST.u14}`, digits(p.te14), 'te14', e);
    rangeErr('te16', `${ST.te} · ${ST.u16}`, digits(p.te16), 'te16', e);
    rangeErr('motherCm', ST.mother, digits(p.motherCm), 'motherCm', e);
    rangeErr('fatherCm', ST.father, digits(p.fatherCm), 'fatherCm', e);
    return e;
  };
  const proErrs = (): Errs => {
    const e: Errs = {};
    rangeErr('tourSingles', `${ST.tourRank} · ${ST.singles}`, digits(p.tourSingles), 'tourSingles', e);
    rangeErr('tourDoubles', `${ST.tourRank} · ${ST.doubles}`, digits(p.tourDoubles), 'tourDoubles', e);
    rangeErr('vo2max', ST.vo2, digits(p.vo2), 'vo2', e);
    if ((digits(p.vo2) !== null || p.fileName) && !p.health) e.health = ST.needHealth;
    return e;
  };
  const NO_PRO = { tour: '', tourSingles: '', tourDoubles: '', vo2: '', health: false, fileName: '' } as const;
  const NO_RANK = { utr: '', itfJunior: '', itfPro: '', te12: '', te14: '', te16: '', motherCm: '', fatherCm: '' } as const;
  const clearPro = () => (pendingFiles.delete(cur), setP(NO_PRO));
  const clearRank = () => setP(NO_RANK);
  const pickFile = (input: HTMLInputElement) => {
    const f = input.files?.[0];
    const { file: _, ...rest } = errs;
    if (!f) return;
    const typeOk = FILE_TYPES.includes(f.type) || /\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name);
    if (!typeOk || f.size > MAX_FILE) {
      input.value = '';
      setErrs({ ...rest, file: typeOk ? ST.errFileBig : ST.errFileType });
      return;
    }
    pendingFiles.set(cur, f);
    setErrs(rest);
    setP({ fileName: f.name });
  };
  const afterPro = (over?: Partial<PlayerAnswers>) => (edit ? saveEdit(over) : child ? go('family') : go('account'));

  const accountErrs = (): Errs => {
    const e: Errs = {};
    if (!emailRe.test(email.trim())) e.email = ST.errEmail;
    if (password.length < 8) e.pw = ST.errPw;
    if (kind === 'family' && !guardian) e.guardian = ST.errGuardian;
    return e;
  };

  const createAccount = () =>
    run(async () => {
      if (!kind) return;
      const own = players[0] ?? emptyPlayer();
      // A family that joined with a code: the account is the parent's own (register_invited_parent);
      // otherwise it carries the first player's names (register_profile_v3), and the rest follow.
      const byCode = kind === 'family' && !!connected;
      const names = byCode
        ? { firstName: cleanName(parentFirst), lastName: cleanName(parentLast) }
        : { firstName: cleanName(own.first), lastName: cleanName(own.last) };
      const profile = { ...names, kind, consent: CONSENT_VERSION, ...(kind === 'family' && connected ? { invite: connected.code } : {}) };
      saveDraft({ kind, players: kind === 'coach' ? [] : players, parentFirst, parentLast, connected, tips: consent.tips, email: email.trim().toLowerCase() });
      try {
        await auth!.signUp(email.trim(), password, kind === 'coach' ? 'coach' : 'parent', profile);
      } catch (err) {
        // Accounts are confirmed automatically on the server; sign straight in.
        if (/confirm/i.test(err instanceof Error ? err.message : String(err))) await auth!.signIn(email.trim(), password);
        else throw err;
      }
      if (!auth!.current()) await auth!.signIn(email.trim(), password);
    }, onDone);

  /* ---------- screens ---------- */
  switch (step) {
    case 'language': {
      const langs = [
        { code: 'en', name: 'English', sub: 'English', ready: true },
        { code: 'tr', name: 'Türkçe', sub: 'Turkish', ready: false },
        { code: 'fa', name: 'فارسی', sub: 'Persian', ready: true },
      ];
      return (
        <Screen testId="auth-language">
          <header style={{ padding: '24px 24px 0' }}>
            <p dir="ltr" style={{ margin: 0, fontFamily: S.display, fontWeight: 800, fontSize: 20, letterSpacing: '0.04em' }}>
              21GRAM <span style={{ fontWeight: 600 }}>TENNIS</span>
            </p>
          </header>
          <Title eyebrow={ST.welcome} title={ST.langTitle} lead={ST.langSub} />
          <fieldset style={{ margin: 0, padding: '24px 24px 0', border: 0 }}>
            <legend className="sr">{ST.langLegend}</legend>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {langs.map((l) => (
                <label key={l.code} data-testid={`lang-${l.code}`} style={{ minHeight: 64, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', border: '2px solid var(--tp-field)', borderRadius: 14, background: 'var(--tp-surface)', cursor: l.ready ? 'pointer' : 'default', opacity: l.ready ? 1 : 0.55 }}>
                  <input type="radio" name="lang" value={l.code} checked={lang === l.code} disabled={!l.ready} onChange={() => setLang(l.code)} style={{ width: 24, height: 24, margin: 0, accentColor: 'var(--tp-ink)' }} />
                  <span style={{ flex: 1 }}>
                    <span lang={l.code} dir={l.code === 'fa' ? 'rtl' : 'ltr'} style={{ display: 'block', fontSize: 19, fontWeight: 700, fontFamily: l.code === 'fa' ? 'Vazirmatn, system-ui, sans-serif' : undefined, textAlign: 'start' }}>
                      {l.name}
                    </span>
                    <span style={{ display: 'block', fontSize: 15, color: 'var(--tp-muted)' }}>{l.ready ? l.sub : `${l.sub} · ${ST.soon}`}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Grow />
          <Footer>
            <Primary
              testId="lang-continue"
              onClick={() => {
                saveLang(lang);
                if ((lang === 'fa') !== isFa()) window.location.reload();
                else go('main');
              }}
            >
              {ST.continue}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'main':
      return (
        <Screen band testId="auth-welcome" style={{ overflow: 'hidden' }}>
          <svg aria-hidden="true" width="390" height="560" viewBox="0 0 390 560" fill="none" stroke="var(--tp-court)" strokeWidth="2" style={{ position: 'absolute', top: 0, insetInlineStart: 0 }}>
            <rect x="36" y="-80" width="318" height="560" />
            <line x1="76" y1="-80" x2="76" y2="480" />
            <line x1="314" y1="-80" x2="314" y2="480" />
            <line x1="76" y1="236" x2="314" y2="236" />
            <line x1="195" y1="-80" x2="195" y2="236" />
          </svg>
          <svg aria-hidden="true" width="230" height="230" viewBox="0 0 230 230" style={{ position: 'absolute', top: 132, insetInlineEnd: -64 }}>
            <circle cx="115" cy="115" r="110" fill="var(--tp-lime)" />
            <path d="M34 42c48 30 66 96 36 154M196 42c-48 30-66 96-36 154" stroke="var(--tp-bg)" strokeWidth="7" fill="none" strokeLinecap="round" />
          </svg>
          <header style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 16, paddingInlineEnd: 20, paddingBottom: 0, paddingInlineStart: 24 }}>
            <p dir="ltr" style={{ margin: 0, fontFamily: S.display, fontWeight: 800, fontSize: 20, letterSpacing: '0.04em' }}>
              21GRAM <span style={{ fontWeight: 600, color: 'var(--tp-lime)' }}>TENNIS</span>
            </p>
            <button
              type="button"
              lang={isFa() ? 'en' : 'fa'}
              data-testid="lang-toggle"
              onClick={() => {
                saveLang(isFa() ? 'en' : 'fa');
                window.location.reload();
              }}
              style={{ minHeight: 48, padding: '0 18px', borderRadius: 999, border: '2px solid var(--tp-band-muted)', background: 'transparent', color: 'var(--tp-band-ink)', fontFamily: isFa() ? 'inherit' : 'Vazirmatn, system-ui, sans-serif', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}
            >
              {ST.otherLang}
            </button>
          </header>
          <Grow />
          <section style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 16, padding: '0 24px 36px', paddingBottom: 'max(36px, env(safe-area-inset-bottom, 0px))' }}>
            <h1 style={{ margin: 0, fontFamily: S.display, fontWeight: 800, fontSize: 64, lineHeight: 0.96, letterSpacing: '-0.02em' }}>
              {ST.heroTitle.map((t, i) => (
                <span key={i}>
                  {i > 0 && <br />}
                  {t}
                </span>
              ))}
            </h1>
            <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{ST.heroText}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <Lime testId="start" onClick={() => go('persona')}>
                {ST.getStarted}
              </Lime>
              <button type="button" data-testid="have-account" onClick={() => go('signin')} style={{ height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, border: '2px solid var(--tp-band-ink)', background: 'transparent', color: 'var(--tp-band-ink)', fontWeight: 700, fontSize: 18, boxSizing: 'border-box', width: '100%', cursor: 'pointer', fontFamily: 'inherit' }}>
                {ST.haveAccount}
              </button>
            </div>
          </section>
        </Screen>
      );

    case 'signin':
      return (
        <Screen testId="auth-signin">
          <Top onBack={back('main')} />
          <form
            style={{ display: 'contents' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (email && password) void run(() => auth!.signIn(email.trim(), password), onDone);
            }}
          >
            <Title eyebrow={ST.welcomeBack} title={ST.signIn} />
            <EmailBig value={email} onChange={setEmail} />
            <PasswordBig id="pw" label={ST.password} value={password} onChange={setPassword} autoComplete="current-password" />
            <p style={{ margin: '8px 24px 0', textAlign: 'end' }}>
              <button type="button" onClick={() => go('forgot')} data-testid="forgot" style={{ ...linkBtn, padding: '12px 0', fontSize: 16 }}>
                {ST.forgot}
              </button>
            </p>
            <Grow />
            <Footer>
              {msgLine}
              <Primary type="submit" disabled={busy || !email || !password} testId="sign-in">
                {busy ? '…' : ST.signIn}
              </Primary>
              <p style={{ margin: 0, textAlign: 'center', fontSize: 15 }}>
                {ST.newHere}{' '}
                <button type="button" onClick={() => go('persona')} data-testid="to-signup" style={linkBtn}>
                  {ST.createAccountLink}
                </button>
              </p>
            </Footer>
          </form>
        </Screen>
      );

    case 'forgot':
      return (
        <Screen testId="auth-forgot">
          <Top onBack={back('signin')} />
          <form
            style={{ display: 'contents' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (emailRe.test(email.trim())) void run(() => auth!.resetPassword(email.trim()), () => go('sent'));
            }}
          >
            <Title eyebrow={ST.signIn} title={ST.resetTitle} lead={ST.resetText} />
            <EmailBig value={email} onChange={setEmail} />
            <Grow />
            <Footer>
              {msgLine}
              <Primary type="submit" disabled={busy || !emailRe.test(email.trim())} testId="send-link">
                {busy ? '…' : ST.sendLink}
              </Primary>
            </Footer>
          </form>
        </Screen>
      );

    case 'sent': {
      const [a, b] = ST.checkText.split('{email}');
      return (
        <Screen testId="auth-sent">
          <Top onBack={back('forgot')} />
          <div style={{ padding: '28px 24px 0' }}>
            <span aria-hidden="true" style={{ width: 80, height: 80, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)' }}>
              <Icon d={P.mail} size={40} sw={2.2} color="var(--tp-lime-ink)" />
            </span>
            <h1 style={{ ...S.h1, margin: '20px 0 0', letterSpacing: undefined }}>{ST.checkTitle}</h1>
            <p style={S.lead}>
              {a}
              <strong dir="ltr" style={{ color: 'var(--tp-ink)' }}>
                {email.trim()}
              </strong>
              {b}
            </p>
          </div>
          <p style={{ margin: '16px 24px 0', display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--tp-ink)" strokeWidth="2.2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v6M12 7.5v.5" />
            </svg>
            {ST.spam}
          </p>
          <Grow />
          <Footer>
            {msgLine}
            <Primary testId="open-mail" onClick={() => (window.location.href = 'mailto:')}>
              {ST.openMail}
            </Primary>
            <button
              type="button"
              data-testid="send-again"
              disabled={busy}
              onClick={() => void run(() => auth!.resetPassword(email.trim()), () => setMsg({ text: ST.sentAgain, bad: false }))}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 48, fontWeight: 700, fontSize: 17, border: 0, background: 'transparent', color: 'var(--tp-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}
            >
              {ST.sendAgain}
            </button>
          </Footer>
        </Screen>
      );
    }

    case 'recovery': {
      const long = password.length >= 8;
      const number = /\d/.test(password);
      const Rule = ({ ok, text, testId }: { ok: boolean; text: string; testId: string }) => (
        <li data-testid={testId} data-ok={ok} style={{ display: 'flex', alignItems: 'center', gap: 8, color: ok ? 'var(--tp-good)' : 'var(--tp-muted)', fontWeight: ok ? 700 : 400 }}>
          {ok ? (
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--tp-good)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : (
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" fill="none" stroke="var(--tp-field)" strokeWidth="2.4" />
            </svg>
          )}
          {text}
          <span className="sr">{ok ? ST.ruleOk : ST.ruleNotYet}</span>
        </li>
      );
      return (
        <Screen testId="auth-recovery">
          <Top onBack={undefined} />
          <form
            style={{ display: 'contents' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (long && number) void run(() => auth!.updatePassword(password), onDone);
            }}
          >
            <Title eyebrow={ST.resetEyebrow} title={ST.newPassTitle} />
            <PasswordBig id="npw" label={ST.newPass} value={password} onChange={setPassword} autoComplete="new-password" />
            <ul aria-label={ST.password} style={{ listStyle: 'none', margin: '10px 24px 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15 }}>
              <Rule ok={long} text={ST.rule8} testId="rule-length" />
              <Rule ok={number} text={ST.ruleNum} testId="rule-number" />
            </ul>
            <Grow />
            <Footer>
              {msgLine}
              <Primary type="submit" disabled={busy || !long || !number} testId="save-new-password">
                {busy ? '…' : ST.saveSignIn}
              </Primary>
            </Footer>
          </form>
        </Screen>
      );
    }

    case 'persona':
      return (
        <Screen testId="auth-persona">
          <Top onBack={back('main')} />
          <Title title={ST.personaTitle} lead={ST.personaSub} wrap={{ padding: '16px 24px 8px' }} id="persona-title" />
          <fieldset style={{ border: 0, margin: 0, padding: '16px 24px 0', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <legend className="sr">{ST.personaTitle}</legend>
            {(
              [
                ['player', ST.player, ST.playerText],
                ['family', ST.parent, ST.parentText],
                ['coach', ST.coach, ST.coachText],
              ] as const
            ).map(([k, title, text]) => (
              <PickCard
                key={k}
                name="persona"
                value={k}
                checked={kind === k}
                onPick={() => {
                  setKind(k);
                  setPersonaErr(false);
                }}
                icon={PERSONA_ICONS[k]}
                title={title}
                text={text}
                testId={`kind-${k}`}
              />
            ))}
          </fieldset>
          {personaErr && <ErrorLine testId="persona-error">{ST.pickOne}</ErrorLine>}
          <Grow />
          <Footer>
            <Primary
              testId="persona-continue"
              onClick={() => {
                if (!kind) return setPersonaErr(true);
                if (kind === 'family') go('parent-about', 0);
                else if (kind === 'coach') go('coach-about', 0);
                else {
                  setPlayers((ps) => ps.slice(0, 1));
                  go('about', 0);
                }
              }}
            >
              {ST.continue}
            </Primary>
          </Footer>
        </Screen>
      );

    case 'about':
    case 'coach-about': {
      const coach = step === 'coach-about';
      const nameErr = (k: 'first' | 'last') => errs[k];
      const save = () => {
        if (coach) {
          const e: Errs = {};
          if (!cleanName(p.first)) e.first = ST.errFirst;
          if (!cleanName(p.last)) e.last = ST.errLast;
          return check(e, () => go('account'));
        }
        check(aboutErrs(), nextOr(() => go('game')));
      };
      const whyId = coach ? 'coname-why' : 'name-why';
      return (
        <Screen testId={coach ? 'auth-coach-about' : child ? 'auth-child-about' : 'auth-about'}>
          <Top onBack={back(coach ? 'persona' : child ? 'parent-child' : 'persona')} />
          <Title
            eyebrow={coach ? ST.aboutYou : child ? ST.yourChild : ST.aboutYou}
            title={coach ? ST.coachWelcome : child ? ST.childAboutTitle : ST.playerAboutTitle}
            lead={coach ? ST.coachWelcomeSub : child ? ST.childAboutSub : undefined}
          />
          <ProblemBox errs={errs} />
          <form
            style={formStyle}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {(['first', 'last'] as const).map((k) => (
              <div key={k} style={col8}>
                <label htmlFor={k} style={S.label}>
                  {child ? (k === 'first' ? ST.childFirst : ST.childLast) : k === 'first' ? ST.firstName : ST.lastName}
                </label>
                <FieldErr id={`${k}-err`}>{nameErr(k)}</FieldErr>
                <input
                  id={k}
                  value={p[k]}
                  onChange={(e) => setP({ [k]: e.target.value })}
                  autoComplete={child ? 'off' : k === 'first' ? 'given-name' : 'family-name'}
                  aria-invalid={nameErr(k) ? true : undefined}
                  aria-describedby={`${nameErr(k) ? `${k}-err ` : ''}${whyId}`}
                  data-testid={`${k}-name`}
                  style={inputStyle(!!nameErr(k))}
                />
                {coach && k === 'last' && <Why id={whyId} style={{ margin: 0 }}>{ST.coachNameWhy}</Why>}
              </div>
            ))}
            {!coach && (
              <fieldset aria-describedby={`${errs.day ? 'dob-err ' : ''}dob-hint dob-why`} style={fieldset}>
                <legend style={legend(4)}>{child ? ST.childDob : ST.dob}</legend>
                {errs.day ? <FieldErr id="dob-err" style={{ margin: '0 0 10px' }}>{errs.day}</FieldErr> : <p id="dob-hint" style={hint}>{child ? ST.dobHintChild : ST.dobHint}</p>}
                <div style={{ display: 'flex', gap: 12 }}>
                  {(
                    [
                      ['day', ST.day, 2, 68, 'bday-day'],
                      ['month', ST.month, 2, 68, 'bday-month'],
                      ['year', ST.year, 4, 100, 'bday-year'],
                    ] as const
                  ).map(([k, label, max, w, ac]) => (
                    <label key={k} style={smallLabel}>
                      {label}
                      <input
                        id={k}
                        inputMode="numeric"
                        maxLength={max}
                        autoComplete={child ? 'off' : ac}
                        value={p[k]}
                        onChange={(e) => setP({ [k]: e.target.value })}
                        aria-invalid={errs.day && k !== 'year' ? true : undefined}
                        data-testid={`dob-${k}`}
                        style={small(!!errs.day && (k !== 'year' || !p.year.trim()), w)}
                      />
                    </label>
                  ))}
                </div>
                <Why id="dob-why">{child ? ST.dobWhyChild : ST.dobWhy}</Why>
              </fieldset>
            )}
            <button type="submit" hidden />
          </form>
          <Grow />
          <Footer>
            {edit && msgLine}
            <Primary testId="about-continue" onClick={save} disabled={busy}>
              {coach ? ST.continue : nextLabel}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'game': {
      const ft = p.heightUnit === 'ft';
      return (
        <Screen testId={child ? 'auth-child-game' : 'auth-game'}>
          <Top onBack={back('about')} />
          <Title eyebrow={child ? ST.yourChild : ST.yourGame} title={child ? ST.childGameTitle : ST.gameTitle} lead={child ? ST.childGameSub : ST.gameSub} />
          <ProblemBox errs={errs} />
          <form style={formStyle} noValidate onSubmit={(e) => e.preventDefault()}>
            <div style={col8}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <label htmlFor="height" style={S.label}>
                  {ST.height}
                  <span className="sr"> {ft ? ST.heightSrFt : ST.heightSr}</span>
                </label>
                <UnitToggle name="hu" label={ST.heightUnit} value={p.heightUnit} options={[['cm', 'cm'], ['ft', ST.ftIn]]} onPick={(v) => setP({ heightUnit: v })} />
              </div>
              <FieldErr id="height-err">{errs.height}</FieldErr>
              {ft ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  {(
                    [
                      ['ft', ST.ft],
                      ['inch', ST.inch],
                    ] as const
                  ).map(([k, unit], i) => (
                    <div key={k} style={{ position: 'relative' }}>
                      <input id={i === 0 ? 'height' : 'height-in'} aria-label={i ? ST.inch : undefined} inputMode="numeric" maxLength={2} value={p[k]} onChange={(e) => setP({ [k]: e.target.value })} data-testid={`height-${k}`} style={inputStyle(!!errs.height, { paddingTop: 0, paddingBottom: 0, paddingInlineStart: 14, paddingInlineEnd: 56 })} />
                      <span aria-hidden="true" style={{ position: 'absolute', insetInlineEnd: 16, top: 15, fontSize: 17, color: 'var(--tp-muted)' }}>
                        {unit}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ position: 'relative' }}>
                  <input id="height" inputMode="numeric" maxLength={3} value={p.height} onChange={(e) => setP({ height: e.target.value })} aria-describedby={child ? 'height-why' : undefined} aria-invalid={errs.height ? true : undefined} data-testid="height" style={inputStyle(!!errs.height, { paddingTop: 0, paddingBottom: 0, paddingInlineStart: 14, paddingInlineEnd: 56 })} />
                  <span aria-hidden="true" style={{ position: 'absolute', insetInlineEnd: 16, top: 15, fontSize: 17, color: 'var(--tp-muted)' }}>
                    cm
                  </span>
                </div>
              )}
              {child && <Why id="height-why" style={{ margin: 0 }}>{ST.heightWhyChild}</Why>}
            </div>
            <div style={col8}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <label htmlFor="weight" style={S.label}>
                  {ST.weight}
                  <span className="sr"> {p.weightUnit === 'lb' ? ST.weightSrLb : ST.weightSr}</span>
                </label>
                <UnitToggle name="wu" label={ST.weightUnit} value={p.weightUnit} options={[['kg', 'kg'], ['lb', 'lb']]} onPick={(v) => setP({ weightUnit: v })} />
              </div>
              <FieldErr id="weight-err">{errs.weight}</FieldErr>
              <div style={{ position: 'relative' }}>
                <input id="weight" inputMode="decimal" maxLength={5} value={p.weight} onChange={(e) => setP({ weight: e.target.value })} aria-describedby={child ? 'weight-why' : undefined} aria-invalid={errs.weight ? true : undefined} data-testid="weight" style={inputStyle(!!errs.weight, { paddingTop: 0, paddingBottom: 0, paddingInlineStart: 14, paddingInlineEnd: 56 })} />
                <span aria-hidden="true" style={{ position: 'absolute', insetInlineEnd: 16, top: 15, fontSize: 17, color: 'var(--tp-muted)' }}>
                  {p.weightUnit}
                </span>
              </div>
              {child && <Why id="weight-why" style={{ margin: 0 }}>{ST.weightWhyChild}</Why>}
            </div>
            <fieldset aria-describedby="hand-why" style={fieldset}>
              <legend style={legend(8)}>{ST.hand}</legend>
              <TwoBoxes name="hand" value={p.hand} options={[['right', ST.right], ['left', ST.left]]} onPick={(v) => setP({ hand: v })} />
              <Why id="hand-why">{child ? ST.handWhyChild : ST.handWhy}</Why>
            </fieldset>
            <fieldset aria-describedby="bh-why" style={fieldset}>
              <legend style={legend(8)}>{ST.backhand}</legend>
              <TwoBoxes name="bh" value={p.backhand} options={[['one', ST.oneHanded], ['two', ST.twoHanded]]} onPick={(v) => setP({ backhand: v })} />
              <Why id="bh-why">{child ? ST.backhandWhyChild : ST.backhandWhy}</Why>
            </fieldset>
          </form>
          <Grow />
          <Footer>
            {edit && msgLine}
            <Primary testId="game-continue" disabled={busy} onClick={() => check(gameErrs(), nextOr(() => go('rank')))}>
              {nextLabel}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'rank': {
      const numInput = (k: 'itfJunior' | 'itfPro' | 'te12' | 'te14' | 'te16' | 'motherCm' | 'fatherCm', label: string, max?: number) => (
        <label style={smallLabel}>
          {label}
          <input id={k} inputMode="numeric" maxLength={max} value={p[k]} onChange={(e) => setP({ [k]: e.target.value })} aria-invalid={errs[k] ? true : undefined} data-testid={k} style={small(!!errs[k])} />
        </label>
      );
      const errsOf = (...ks: string[]) => ks.filter((k) => errs[k]).map((k) => <FieldErr key={k} id={`${k}-err`} style={{ margin: '0 0 10px' }}>{errs[k]}</FieldErr>);
      return (
        <Screen testId={child ? 'auth-child-rank' : 'auth-rank'}>
          <Top onBack={back('game')} />
          <div style={S.titleWrap}>
            <p style={optionalPill}>{ST.optional}</p>
            <h1 style={S.h1}>{child ? ST.rankTitleChild : ST.rankTitle}</h1>
          </div>
          <ProblemBox errs={errs} />
          <form style={formStyle} noValidate onSubmit={(e) => e.preventDefault()}>
            <div style={col8}>
              <label htmlFor="utr" style={S.label}>
                {ST.utr}
              </label>
              <p id="utr-hint" style={hintTight}>
                {child ? ST.utrHintChild : ST.utrHint}
              </p>
              {errsOf('utr')}
              <input id="utr" inputMode="decimal" value={p.utr} onChange={(e) => setP({ utr: e.target.value })} aria-describedby="utr-hint utr-why" aria-invalid={errs.utr ? true : undefined} data-testid="utr" style={inputStyle(!!errs.utr)} />
              <Why id="utr-why" style={{ margin: 0 }}>{child ? ST.utrWhyChild : ST.utrWhy}</Why>
            </div>
            <fieldset aria-describedby="itf-hint itf-why" style={fieldset}>
              <legend style={legend(4)}>{ST.itf}</legend>
              <p id="itf-hint" style={hint}>
                {child ? ST.itfHintChild : ST.itfHint}
              </p>
              {errsOf('itfJunior', 'itfPro')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                {numInput('itfJunior', ST.junior)}
                {numInput('itfPro', ST.pro)}
              </div>
              <Why id="itf-why">{child ? ST.itfWhyChild : ST.itfWhy}</Why>
            </fieldset>
            <fieldset aria-describedby="te-why" style={fieldset}>
              <legend style={legend(10)}>{ST.te}</legend>
              {errsOf('te12', 'te14', 'te16')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                {numInput('te12', ST.u12)}
                {numInput('te14', ST.u14)}
                {numInput('te16', ST.u16)}
              </div>
              <Why id="te-why">{child ? ST.teWhyChild : ST.teWhy}</Why>
            </fieldset>
            <fieldset aria-describedby="ph-why" style={fieldset}>
              <legend style={legend(10)}>{ST.parentsHeight}</legend>
              {errsOf('motherCm', 'fatherCm')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                {numInput('motherCm', ST.mother, 3)}
                {numInput('fatherCm', ST.father, 3)}
              </div>
              <Why id="ph-why">{child ? ST.parentsWhyChild : ST.parentsWhy}</Why>
            </fieldset>
          </form>
          <Grow />
          <Footer>
            {edit && msgLine}
            <Primary testId="rank-continue" disabled={busy} onClick={() => check(rankErrs(), nextOr(() => go('pro')))}>
              {nextLabel}
            </Primary>
            {!editing && <Outline
              style={{ background: 'transparent' }}
              testId="rank-skip"
              onClick={() => {
                clearRank();
                clearPro();
                afterPro({ ...NO_RANK, ...NO_PRO });
              }}
            >
              {child ? ST.skipNoneChild : ST.skipNone}
            </Outline>}
            {!edit && <p style={{ margin: '2px 0 0', textAlign: 'center', fontSize: 14, color: 'var(--tp-muted)' }}>{child ? ST.laterProfileChild : ST.laterProfile}</p>}
          </Footer>
        </Screen>
      );
    }

    case 'pro':
      return (
        <Screen testId={child ? 'auth-child-pro' : 'auth-pro'}>
          <Top onBack={back('rank')} />
          <div style={S.titleWrap}>
            <p style={optionalPill}>{ST.optional}</p>
            <h1 style={S.h1}>{ST.proTitle}</h1>
            <p style={S.lead}>
              <strong style={{ color: 'var(--tp-ink)' }}>{ST.why}</strong> {child ? ST.proWhyChild : ST.proWhy}
            </p>
          </div>
          <ProblemBox errs={errs} />
          <form style={formStyle} noValidate onSubmit={(e) => e.preventDefault()}>
            <fieldset style={fieldset}>
              <legend style={legend(8)}>{ST.tour}</legend>
              <TwoBoxes name="tour" value={p.tour} options={[['atp', 'ATP'], ['wta', 'WTA']]} onPick={(v) => setP({ tour: v })} />
            </fieldset>
            <fieldset aria-describedby="rank-hint rank-why" style={fieldset}>
              <legend style={legend(4)}>{ST.tourRank}</legend>
              <p id="rank-hint" style={hint}>
                {child ? ST.tourHintChild : ST.tourHint}
              </p>
              {(['tourSingles', 'tourDoubles'] as const).filter((k) => errs[k]).map((k) => (
                <FieldErr key={k} id={`${k}-err`} style={{ margin: '0 0 10px' }}>{errs[k]}</FieldErr>
              ))}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                {(
                  [
                    ['tourSingles', ST.singles],
                    ['tourDoubles', ST.doubles],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} style={smallLabel}>
                    {label}
                    <input id={k} inputMode="numeric" value={p[k]} onChange={(e) => setP({ [k]: e.target.value })} aria-invalid={errs[k] ? true : undefined} data-testid={k} style={small(!!errs[k])} />
                  </label>
                ))}
              </div>
              <Why id="rank-why">{child ? ST.tourWhyChild : ST.tourWhy}</Why>
            </fieldset>
            <div style={col8}>
              <label htmlFor="vo2" style={S.label}>
                {ST.vo2}
              </label>
              <FieldErr id="vo2-err">{errs.vo2}</FieldErr>
              <div style={{ position: 'relative' }}>
                <input id="vo2" inputMode="decimal" value={p.vo2} onChange={(e) => setP({ vo2: e.target.value })} aria-describedby="vo2-why" aria-invalid={errs.vo2 ? true : undefined} data-testid="vo2" style={inputStyle(!!errs.vo2, { paddingTop: 0, paddingBottom: 0, paddingInlineStart: 14, paddingInlineEnd: 104 })} />
                <span aria-hidden="true" dir="ltr" style={{ position: 'absolute', insetInlineEnd: 16, top: 15, fontSize: 16, color: 'var(--tp-muted)' }}>
                  {ST.vo2Unit}
                </span>
              </div>
              <Why id="vo2-why" style={{ margin: 0 }}>{ST.vo2Why}</Why>
            </div>
            <div style={col8}>
              <p id="test-label" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                {ST.tests}
              </p>
              <p id="test-hint" style={hintTight}>
                {child ? ST.testsHintChild : ST.testsHint}
              </p>
              <label className="up" style={{ position: 'relative', height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, border: '2px dashed var(--tp-field)', borderRadius: 12, background: 'var(--tp-surface)', fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
                <input type="file" accept="application/pdf,image/*" aria-labelledby="test-label" aria-describedby="test-hint test-why" data-testid="test-file" aria-invalid={errs.file ? true : undefined} onChange={(e) => pickFile(e.target)} />
                <Icon d={P.upload} size={22} />
                {ST.upload}
              </label>
              <FieldErr id="file-err">{errs.file}</FieldErr>
              {p.fileName && (
                <p role="status" data-testid="file-note" style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
                  <strong>{fill(ST.uploadPicked, { name: p.fileName })}</strong> <span style={{ color: 'var(--tp-muted)' }}>{ST.uploadLater}</span>
                </p>
              )}
              <Why id="test-why" style={{ margin: 0 }}>{child ? ST.testsWhyChild : ST.testsWhy}</Why>
            </div>
            <div style={{ padding: 16, border: errs.health ? bad : '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}>
              <p style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>{ST.health}</p>
              <FieldErr id="health-err" style={{ margin: '0 0 10px' }}>{errs.health}</FieldErr>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, fontSize: 16, lineHeight: 1.45, cursor: 'pointer' }}>
                <input id="health" type="checkbox" checked={p.health} onChange={(e) => setP({ health: e.target.checked })} aria-describedby="consent-hint" data-testid="health" style={{ width: 24, height: 24, margin: '1px 0 0', flexShrink: 0, accentColor: 'var(--tp-ink)' }} />
                <span>{child ? ST.healthAgreeChild : ST.healthAgree}</span>
              </label>
              <p id="consent-hint" style={{ marginTop: 10, marginInlineEnd: 0, marginBottom: 0, marginInlineStart: 36, fontSize: 14, color: 'var(--tp-muted)' }}>
                {ST.healthHint}
              </p>
            </div>
          </form>
          <Grow />
          <Footer>
            {edit && msgLine}
            <Primary testId="pro-continue" disabled={busy} onClick={() => check(proErrs(), afterPro)}>
              {edit ? ST.saveChanges : ST.continue}
            </Primary>
            {!editing && <Outline
              style={{ background: 'transparent' }}
              testId="pro-skip"
              onClick={() => {
                clearPro();
                afterPro(NO_PRO);
              }}
            >
              {child ? ST.skipTheseChild : ST.skipThese}
            </Outline>}
            {!edit && <p style={{ margin: '2px 0 0', textAlign: 'center', fontSize: 14, color: 'var(--tp-muted)' }}>{child ? ST.laterProfileChild : ST.laterProfile}</p>}
          </Footer>
        </Screen>
      );

    case 'parent-about': {
      const save = () => {
        const e: Errs = {};
        if (!cleanName(parentFirst)) e.pfirst = ST.errFirst;
        if (!cleanName(parentLast)) e.plast = ST.errLast;
        check(e, () => go('parent-child'));
      };
      return (
        <Screen testId="auth-parent-about">
          <Top onBack={back('persona')} />
          <Title eyebrow={ST.aboutYou} title={ST.parentAboutTitle} lead={ST.parentAboutSub} />
          <ProblemBox errs={errs} />
          <form
            style={formStyle}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            {(
              [
                ['pfirst', ST.yourFirst, parentFirst, setParentFirst, 'given-name'],
                ['plast', ST.yourLast, parentLast, setParentLast, 'family-name'],
              ] as const
            ).map(([id, label, v, set, ac]) => (
              <div key={id} style={col8}>
                <label htmlFor={id} style={S.label}>
                  {label}
                </label>
                <FieldErr id={`${id}-err`}>{errs[id]}</FieldErr>
                <input id={id} value={v} onChange={(e) => set(e.target.value)} autoComplete={ac} aria-invalid={errs[id] ? true : undefined} data-testid={id} style={inputStyle(!!errs[id])} />
              </div>
            ))}
            <button type="submit" hidden />
          </form>
          <Grow />
          <Footer>
            <Primary testId="parent-about-continue" onClick={save}>
              {ST.continue}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'parent-child': {
      // A new child goes at the end of the list (the first time, the list holds one empty child).
      const firstTime = !connected && players.length === 1 && !players[0].first.trim();
      const created = connected ? players : players.filter((x) => x.first.trim());
      return (
        <Screen testId="auth-parent-child">
          <Top onBack={back(created.length || connected ? 'family' : 'parent-about')} />
          <Title eyebrow={ST.yourChild} title={ST.addChildTitle} lead={ST.addChildSub} />
          <fieldset style={{ border: 0, margin: 0, padding: '20px 24px 0', display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <legend className="sr">{ST.addChildLegend}</legend>
            <PickCard name="how" value="create" checked={how === 'create'} onPick={() => { setHow('create'); setPersonaErr(false); }} icon={PERSONA_ICONS.create} title={ST.createNew} text={ST.createNewText} testId="how-create" />
            <PickCard name="how" value="connect" checked={how === 'connect'} onPick={() => { setHow('connect'); setPersonaErr(false); }} icon={PERSONA_ICONS.connect} title={ST.connect} text={ST.connectText} testId="how-connect" />
          </fieldset>
          {personaErr && <ErrorLine testId="how-error">{how === 'connect' && connected ? ST.oneCode : ST.pickHow}</ErrorLine>}
          <Grow />
          <Footer>
            <Primary
              testId="how-continue"
              onClick={() => {
                if (!how) return setPersonaErr(true);
                if (how === 'connect') {
                  if (connected) return setPersonaErr(true);
                  setCode('');
                  setFound(null);
                  setCodeErr('');
                  return go('connect');
                }
                const list = connected ? players.filter((x) => x.first.trim()) : created;
                if (firstTime) return go('about', 0);
                setPlayers([...list, emptyPlayer()]);
                go('about', list.length);
              }}
            >
              {ST.continue}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'connect': {
      const lookup = async (v: string) => {
        setFound(null);
        setCodeErr('');
        if (!/^[A-Z0-9]{6}$/.test(v)) return;
        setBusy(true);
        try {
          const r = await codeInfo!(v);
          if (r?.ok) setFound({ code: v, inviter: r.inviter ?? '', children: r.children ?? [] });
          else setCodeErr(r?.error === 'expired' ? ST.codeExpired : r?.error === 'busy' ? ST.codeBusy : ST.codeInvalid);
        } catch {
          setCodeErr(ST.failed);
        } finally {
          setBusy(false);
        }
      };
      return (
        <Screen testId="auth-connect">
          <Top onBack={back('parent-child')} />
          <Title eyebrow={ST.yourChild} title={ST.connectTitle} lead={ST.connectSub} />
          <form
            style={{ ...formStyle, gap: 20 }}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void lookup(code);
            }}
          >
            <div style={col8}>
              <label htmlFor="code" style={S.label}>
                {ST.familyCode}
              </label>
              <p id="code-hint" style={hintTight}>
                {ST.codeHint}
              </p>
              <FieldErr id="code-err">{codeErr}</FieldErr>
              <input
                id="code"
                dir="ltr"
                maxLength={6}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
                  setCode(v);
                  void lookup(v);
                }}
                aria-invalid={codeErr ? true : undefined}
                aria-describedby="code-hint code-why"
                data-testid="family-code"
                style={{ ...S.input52, height: 56, fontSize: 22, fontWeight: 700, letterSpacing: '0.3em', ...(codeErr ? { border: bad } : null) }}
              />
              <div aria-live="polite">
                {busy && <p style={{ margin: '4px 0 0', fontSize: 15, color: 'var(--tp-muted)' }}>{ST.codeChecking}</p>}
                {found && (
                  <>
                    <div data-testid="code-found" style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4, padding: '12px 14px', border: '2px solid var(--tp-good)', borderRadius: 12, background: 'var(--tp-surface)' }}>
                      <Avatar name={found.children[0] ?? '?'} size={40} fontSize={18} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 16, fontWeight: 700, color: 'var(--tp-good)' }}>
                          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                          </svg>
                          {fill(ST.codeFound, { name: found.children.join(isFa() ? '، ' : ', ') })}
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: 14, color: 'var(--tp-muted)' }}>{fill(ST.codeFrom, { name: found.inviter })}</p>
                      </div>
                    </div>
                    <p style={{ margin: '8px 0 0', fontSize: 14, color: 'var(--tp-muted)' }}>{ST.notYourChild}</p>
                  </>
                )}
              </div>
              <Why id="code-why" style={{ margin: 0 }}>{ST.codeWhy}</Why>
            </div>
            <div style={{ display: 'flex', gap: 12, padding: 16, borderRadius: 16, background: 'var(--tp-chip)' }}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--tp-ink)" strokeWidth="2.2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}>
                <circle cx="12" cy="12" r="9.5" />
                <path d="M12 11v6M12 7.5v.5" />
              </svg>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{ST.codeInfo}</p>
            </div>
            <button type="submit" hidden />
          </form>
          <Grow />
          <Footer pad={24}>
            <Primary
              testId="connect-continue"
              disabled={busy}
              onClick={() => {
                if (!found) return setCodeErr(code.length === 6 ? codeErr || ST.codeInvalid : ST.codeHint);
                setConnected(found);
                // The first, empty child is not kept: every child made from here on is added to the family.
                setPlayers((ps) => ps.filter((x) => x.first.trim()));
                go('family');
              }}
            >
              {ST.continue}
            </Primary>
            <p style={{ margin: 0, textAlign: 'center', fontSize: 15 }}>
              {ST.noCode}{' '}
              <button
                type="button"
                data-testid="create-instead"
                style={linkBtn}
                onClick={() => {
                  const list = players.filter((x) => x.first.trim());
                  if (!connected && list.length === 0) {
                    setPlayers([emptyPlayer()]);
                    return go('about', 0);
                  }
                  setPlayers([...list, emptyPlayer()]);
                  go('about', list.length);
                }}
              >
                {ST.createInstead}
              </button>
            </p>
          </Footer>
        </Screen>
      );
    }

    case 'family': {
      const made = players.filter((x) => x.first.trim());
      // The newest child first, as on the design.
      const rows: { name: string; via?: boolean }[] = [
        ...made.map((x) => ({ name: `${cleanName(x.first)} ${cleanName(x.last)}` })).reverse(),
        ...(connected ? connected.children.map((n) => ({ name: n, via: true })) : []),
      ];
      return (
        <Screen testId="auth-family">
          <Top onBack={back('parent-child')} />
          <Title eyebrow={ST.almostDone} title={ST.familyTitle} lead={ST.familySub} />
          <ul aria-label={ST.children} style={{ listStyle: 'none', margin: 0, padding: '20px 24px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {rows.map((r, k) => (
              <li key={k} data-testid="family-child" style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, boxSizing: 'border-box', padding: '12px 16px', border: '1px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)' }}>
                <Avatar name={r.name} size={40} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 18, fontWeight: 700 }}>{r.name}</span>
                  {r.via && <span style={{ display: 'block', fontSize: 14, color: 'var(--tp-muted)' }}>{ST.viaCode}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div style={{ padding: '16px 24px 0' }}>
            <button
              type="button"
              data-testid="add-another"
              onClick={() => {
                setHow(null);
                setPlayers(made);
                go('parent-child', made.length);
              }}
              style={{ width: '100%', height: 56, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14, border: '2px dashed var(--tp-ink)', background: 'transparent', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 17, fontWeight: 700, cursor: 'pointer' }}
            >
              <Icon d={P.plus} size={20} sw={2.6} />
              {ST.addAnother}
            </button>
          </div>
          <Grow />
          <Footer>
            <Primary
              testId="family-continue"
              onClick={() => {
                setPlayers(made.length ? made : players);
                go('account');
              }}
            >
              {ST.continue}
            </Primary>
          </Footer>
        </Screen>
      );
    }

    case 'account': {
      const fam = kind === 'family';
      const coach = kind === 'coach';
      return (
        <Screen testId="auth-account">
          <Top onBack={back(fam ? 'family' : coach ? 'coach-about' : 'pro')} />
          <Title eyebrow={ST.lastStep} title={ST.accountTitle} lead={fam ? ST.accountSubParent : ST.accountSub} />
          <ProblemBox errs={errs} />
          <form
            style={formStyle}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              check(accountErrs(), () => go('consent'));
            }}
          >
            <div style={col8}>
              <label htmlFor="email" style={S.label}>
                {ST.email}
              </label>
              <FieldErr id="email-err">{errs.email}</FieldErr>
              <input id="email" type="email" inputMode="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errs.email ? true : undefined} aria-describedby={fam ? 'email-why' : undefined} data-testid="email" style={inputStyle(!!errs.email)} />
              {fam && <Why id="email-why" style={{ margin: 0 }}>{ST.emailWhy}</Why>}
            </div>
            <div id="pw-wrap">
              <NewPassword id="pw" value={password} onChange={setPassword} err={errs.pw} hintText={fam ? ST.pwHint : undefined} />
            </div>
            {fam && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', border: errs.guardian ? bad : '2px solid var(--tp-ink)', borderRadius: 14, background: 'var(--tp-surface)', fontSize: 16, lineHeight: 1.45, cursor: 'pointer' }}>
                <input id="guardian" type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} data-testid="consent-guardian" style={{ width: 24, height: 24, margin: '1px 0 0', flexShrink: 0, accentColor: 'var(--tp-ink)' }} />
                <span>{ST.guardian}</span>
              </label>
            )}
            <button type="submit" hidden />
          </form>
          <Grow />
          <Footer pad={24}>
            <AgreeLine onRead={() => setReading(true)} />
            <Primary testId="account-continue" onClick={() => check(accountErrs(), () => go('consent'))}>
              {ST.createAccount}
            </Primary>
            <p style={{ margin: 0, textAlign: 'center', fontSize: 15 }}>
              {ST.alreadyHave}{' '}
              <button type="button" onClick={() => go('signin')} style={linkBtn}>
                {ST.signIn}
              </button>
            </p>
          </Footer>
          {reading && <PrivacyNoticeOverlay lang={isFa() ? 'fa' : 'en'} onClose={() => setReading(false)} closeLabel={isFa() ? 'بستن' : 'Close'} />}
        </Screen>
      );
    }

    case 'consent': {
      const fam = kind === 'family';
      const ok = consent.agree && (!fam || consent.children);
      const box: CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', border: '2px solid var(--tp-field)', borderRadius: 14, background: 'var(--tp-surface)', cursor: 'pointer' };
      const cb: CSSProperties = { flexShrink: 0, width: 24, height: 24, margin: 0, accentColor: 'var(--tp-ink)' };
      return (
        <Screen testId="auth-consent">
          <Top onBack={back('account')} />
          <Title eyebrow={ST.beforeStart} title={ST.privacyTitle} lead={fam ? ST.privacySub : ST.privacySubSelf} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '24px 24px 0' }}>
            <label style={{ ...box, ...(errs.agree ? { border: bad } : null) }}>
              <input type="checkbox" required checked={consent.agree} onChange={(e) => setConsent({ ...consent, agree: e.target.checked })} data-testid="consent-privacy" style={cb} />
              <span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>
                  {ST.cAgree} <span style={{ color: 'var(--tp-bad)' }}>{ST.required}</span>
                </span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 15, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
                  <button type="button" onClick={(e) => { e.preventDefault(); setReading(true); }} data-testid="read-privacy" style={{ ...linkBtn, padding: 0, fontSize: 15 }}>
                    {ST.readNotice}
                  </button>
                  {' · '}
                  <button type="button" onClick={(e) => { e.preventDefault(); setReading(true); }} style={{ ...linkBtn, padding: 0, fontSize: 15 }}>
                    {ST.terms}
                  </button>
                </span>
              </span>
            </label>
            {fam && (
              <label style={{ ...box, ...(errs.children ? { border: bad } : null) }}>
                <input type="checkbox" required checked={consent.children} onChange={(e) => setConsent({ ...consent, children: e.target.checked })} data-testid="consent-children" style={cb} />
                <span>
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>
                    {ST.cChildren} <span style={{ color: 'var(--tp-bad)' }}>{ST.required}</span>
                  </span>
                  <span style={{ display: 'block', marginTop: 2, fontSize: 15, lineHeight: 1.45, color: 'var(--tp-muted)' }}>{ST.cChildrenText}</span>
                </span>
              </label>
            )}
            <label style={box}>
              <input type="checkbox" checked={consent.tips} onChange={(e) => setConsent({ ...consent, tips: e.target.checked })} data-testid="consent-tips" style={cb} />
              <span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>
                  {ST.cTips} <span style={{ fontWeight: 400, color: 'var(--tp-muted)' }}>{ST.cOptional}</span>
                </span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 15, lineHeight: 1.45, color: 'var(--tp-muted)' }}>{ST.cTipsText}</span>
              </span>
            </label>
          </div>
          <p style={{ margin: '16px 24px 0', display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--tp-ink)" strokeWidth="2.2" strokeLinecap="round" style={{ flexShrink: 0, marginTop: 1 }}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v6M12 7.5v.5" />
            </svg>
            {ST.cData}
          </p>
          <Grow />
          <Footer>
            {(errs.agree || errs.children) && <ErrorLine style={{ margin: 0 }} testId="consent-error">{ST.needConsent}</ErrorLine>}
            {msgLine}
            <Primary
              testId="sign-up"
              disabled={busy}
              onClick={() => {
                const e: Errs = {};
                if (!consent.agree) e.agree = ST.needConsent;
                if (fam && !consent.children) e.children = ST.needConsent;
                setErrs(e);
                if (ok) void createAccount();
              }}
            >
              {busy ? ST.saving : ST.agreeContinue}
            </Primary>
          </Footer>
          {reading && <PrivacyNoticeOverlay lang={isFa() ? 'fa' : 'en'} onClose={() => setReading(false)} closeLabel={isFa() ? 'بستن' : 'Close'} />}
        </Screen>
      );
    }
  }
}

/** Once the account exists, the answers kept here are no longer needed. */
export { clearDraft };
