/**
 * Coaches (online version, supabase/coaching.sql). A family or an adult player finds a coach and asks
 * for a number of sessions; the coach accepts, suggests changes or declines. Once both agree the coach
 * sees the player. The coach logs each session (held and "didn't come" use one, cancelled doesn't), and
 * both sides see the same counter. The family can set a goal, ask for more sessions or remove the coach.
 * A coach can also share an invite link or QR code; whoever opens it chooses which children it's for.
 *
 * Family routes: #coaches, #coaches-find, #coaches-c-<username>, #coaches-request-<username>,
 *   #coaches-sent-<id>, #coaches-req-<id>, #coaches-cancel-<id>, #coaches-agreed-<plan>, #coaches-plan-<id>,
 *   #coaches-more-<plan>, #coaches-goal-<plan>, #coaches-remove-<plan>.
 * Coach routes: #coaching, #coaching-counter-<id>, #coaching-decline-<id>, #coaching-players,
 *   #coaching-player-<plan>, #coaching-stop-<plan>, #coaching-invite.
 * Invite link: #cinvite-<token> (signed in; signed out it is Invite.tsx's CoachInviteGate).
 * Every screen is a full screen from the design (rows "Coaches" and "Coach side"), built from screens/kit.
 */
import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import {
  getSocial,
  loadFamilyEvents,
  type CoachHit,
  type CoachInviteInfo,
  type CoachPlan,
  type CoachProfile,
  type CoachRequest,
  type CoachingOverview,
  type Minutes,
  type SessionStatus,
} from '../lib/social';
import { AREAS, coachError, coachText, type CoachKey } from '../lib/coachText';
import { firstName } from '../lib/familyText';
import { formatDate } from '../lib/i18n';
import { qrMatrix } from '../lib/qr';
import { S, Screen, Top, Title, Grow, Footer, Primary, Lime, Outline, ErrorLine, Avatar, Sheet, Dots, BottomNav, Icon, P, isFa } from '../screens/kit';
import { PlayersModal } from '../components/Players';
import { CertChips, CoachInviteInvalid, CoachLanding, certList, coachFacts } from '../screens/CoachInviteScreens';

/* ───────── data ───────── */
let cached: CoachingOverview | null | undefined;
const listeners = new Set<() => void>();
export async function reloadCoaching(): Promise<CoachingOverview | null> {
  const s = getSocial();
  cached = s ? await s.coaching().catch(() => cached ?? null) : null;
  listeners.forEach((f) => f());
  return cached ?? null;
}
function useListen() {
  const [, setN] = useState(0);
  useEffect(() => {
    const on = () => setN((n) => n + 1);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
}
/** The overview (undefined while loading). Fresh on every coach screen: the other side may have answered. */
function useCoaching(screen = ''): CoachingOverview | null | undefined {
  useListen();
  useEffect(() => {
    void reloadCoaching();
  }, [screen]);
  return cached;
}
/** Coach: requests waiting for an answer (the top bar's count). */
export function useCoachRequestCount(): number {
  useListen();
  useEffect(() => {
    if (cached === undefined) void reloadCoaching();
    const onVis = () => document.visibilityState === 'visible' && void reloadCoaching();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return cached?.side === 'coach' ? cached.requests.filter((r) => r.status === 'pending').length : 0;
}

/** Family dashboard: the coaching plans and requests (null for a coach, undefined while loading). */
export function useFamilyCoaching(): Extract<CoachingOverview, { side: 'family' }> | null | undefined {
  useListen();
  useEffect(() => {
    void reloadCoaching();
  }, []);
  if (cached === undefined) return undefined;
  return cached?.side === 'family' ? cached : null;
}

/** Coach home: the coach's requests and plans (null for a family, undefined while loading). */
export function useCoachCoaching(): Extract<CoachingOverview, { side: 'coach' }> | null | undefined {
  useListen();
  useEffect(() => {
    void reloadCoaching();
  }, []);
  if (cached === undefined) return undefined;
  return cached?.side === 'coach' ? cached : null;
}

function useC() {
  const { lang } = useStore();
  return { f: coachText(lang), lang };
}

/** Runs one change: busy flag, error message, then the overview is fetched again. */
export function useRun() {
  const { lang } = useC();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async <R extends { ok?: boolean; error?: string } | null>(fn: () => Promise<R>, done: (r: R) => void) => {
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      if (r?.ok) {
        await reloadCoaching();
        void loadFamilyEvents();
        done(r);
      } else setError(coachError(lang, r?.error));
    } catch {
      setError(coachError(lang, 'failed'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/* ───────── helpers ───────── */
const DAY = 86400e3;
const short = (lang: string, iso: string) => formatDate(lang as 'en', iso.slice(0, 10), { day: 'numeric', month: 'short' });
const daysLeft = (iso: string) => Math.max(1, Math.round((Date.parse(iso) - Date.now()) / DAY));
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const shiftDay = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const coachFirst = (c: { name: string } | undefined) => firstName(c?.name) || c?.name || '';
const isSelf = () => getSocial()?.me.holder === 'player';
function names(lang: string, list: string[]) {
  const f = coachText(lang);
  if (list.length <= 1) return list[0] ?? '';
  return list.slice(0, -1).join(lang === 'fa' ? '، ' : ', ') + f('and') + list[list.length - 1];
}
function link(hash: string) {
  return `${window.location.origin}${window.location.pathname}#${hash}`;
}

/* ═════════ design pieces (design rows "Coaches" and "Coach side") ═════════ */
const fs: CSSProperties = { border: 0, margin: 0, padding: 0, minWidth: 0 };
const h2s: CSSProperties = { margin: '0 0 10px', fontSize: 16, fontWeight: 700 };
const cardLine: CSSProperties = { boxSizing: 'border-box', border: '2px solid var(--tp-card-line)', borderRadius: 14, background: 'var(--tp-surface)' };
const chip: CSSProperties = { display: 'inline-flex', alignItems: 'center', padding: '6px 12px', borderRadius: 999, background: 'var(--tp-chip)', fontSize: 15, fontWeight: 700 };
const pendingPill: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  padding: '3px 10px',
  borderRadius: 999,
  background: 'var(--tp-pending)',
  color: 'var(--tp-ink)',
  fontSize: 14,
  fontWeight: 700,
};
const redLink: CSSProperties = {
  minHeight: 48,
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 12px',
  border: 0,
  background: 'transparent',
  color: 'var(--tp-bad)',
  fontFamily: 'inherit',
  fontSize: 16,
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
};
const inkLink: CSSProperties = { ...S.textLink, fontSize: 16 };
const centerLink: CSSProperties = { ...S.textLink, fontSize: 17, textAlign: 'center' };
const smallBtn: CSSProperties = {
  flex: 1,
  height: 48,
  borderRadius: 10,
  fontFamily: 'inherit',
  fontSize: 16,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  padding: '0 8px',
};
const accentSmall: CSSProperties = { ...smallBtn, border: 0, background: 'var(--tp-accent)', color: 'var(--tp-accent-ink)' };
const outlineSmall: CSSProperties = { ...smallBtn, border: '2px solid var(--tp-ink)', background: 'var(--tp-surface)', color: 'var(--tp-ink)' };
const SEARCH = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </>
);

/** A coach screen: the design's frame with the bottom bar. */
function CScreen({ testId, children, nav = 'family', active }: { testId: string; children: ReactNode; nav?: 'family' | 'coach' | false; active?: string }) {
  return (
    <Screen testId={testId}>
      {children}
      {nav && <BottomNav kind={nav} active={active ?? (nav === 'coach' ? 'coaching' : 'dashboard')} />}
    </Screen>
  );
}
const Back = ({ to }: { to: string }) => <Top onBack={() => navigate(to)} />;
/** The footer of a screen that also has the bottom bar: it scrolls with the page. */
const Foot = ({ children }: { children: ReactNode }) => <Footer style={{ position: 'static', borderTop: 0 }}>{children}</Footer>;

function Loading({ nav = 'family' }: { nav?: 'family' | 'coach' | false }) {
  const { f } = useC();
  return (
    <CScreen testId="coach-loading" nav={nav}>
      <p style={{ margin: '40px 24px', color: 'var(--tp-muted)' }}>{f('loading')}</p>
    </CScreen>
  );
}
function Gone({ back, nav = 'family' }: { back: string; nav?: 'family' | 'coach' }) {
  const { f } = useC();
  return (
    <CScreen testId="coach-gone" nav={nav}>
      <Back to={back} />
      <p style={{ margin: '16px 24px', fontSize: 17, color: 'var(--tp-muted)' }}>{f('gone')}</p>
    </CScreen>
  );
}

/** A small line with a circle-i (privacy notes). */
function InfoLine({ children, style, lock }: { children: ReactNode; style?: CSSProperties; lock?: boolean }) {
  return (
    <p style={{ margin: '16px 24px 0', display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)', ...style }}>
      <Icon d={lock ? P.lock : P.info} size={18} style={{ flexShrink: 0, marginTop: 1 }} />
      <span>{children}</span>
    </p>
  );
}

/** Label and value rows in a card. */
function Facts({ rows, testId, style }: { rows: { label: string; value: ReactNode }[]; testId?: string; style?: CSSProperties }) {
  if (!rows.length) return null;
  return (
    <dl style={{ ...cardLine, margin: '24px 24px 0', ...style }} data-testid={testId}>
      {rows.map((r, i) => (
        <div key={r.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--tp-line)' : 0 }}>
          <dt style={{ fontSize: 15, color: 'var(--tp-muted)' }}>{r.label}</dt>
          <dd style={{ margin: 0, fontSize: 16, fontWeight: 700, textAlign: 'end' }}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Message from Mert" with the text in a card. */
function NoteBox({ label, text, style }: { label: string; text: string | null | undefined; style?: CSSProperties }) {
  if (!text) return null;
  return (
    <section style={{ padding: '20px 24px 0', ...style }} data-testid="coach-note">
      <h2 style={{ ...h2s, margin: '0 0 8px' }}>{label}</h2>
      <p style={{ ...cardLine, margin: 0, padding: '14px 16px', fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</p>
    </section>
  );
}

/** Coach's letter, name and a line under it (request cards, declined, expired). */
function CoachRow({ name, sub, aside, size = 52, style, testId }: { name: string; sub?: ReactNode; aside?: ReactNode; size?: number; style?: CSSProperties; testId?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, ...style }} data-testid={testId}>
      <Avatar name={name} size={size} fontSize={Math.round(size * 0.44)} bg="var(--tp-avatar)" color="var(--tp-ink)" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: size >= 52 ? 18 : 17, fontWeight: 700 }}>{name}</p>
        {sub && <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--tp-muted)' }}>{sub}</p>}
      </div>
      {aside}
    </div>
  );
}
const Pending = ({ children }: { children?: ReactNode }) => {
  const { f } = useC();
  return <span style={pendingPill}>{children ?? f('pending')}</span>;
};

function Chips({ items, style, testId }: { items: string[]; style?: CSSProperties; testId?: string }) {
  return (
    <p style={{ margin: 0, display: 'flex', flexWrap: 'wrap', gap: 6, ...style }} data-testid={testId}>
      {items.filter(Boolean).map((x) => (
        <span key={x} style={chip}>
          {x}
        </span>
      ))}
    </p>
  );
}

function Stepper({ value, set, label, hint, min = 1, max = 100 }: { value: number; set: (n: number) => void; label: string; hint?: string; min?: number; max?: number }) {
  const { f } = useC();
  // While typing the box shows what was typed; otherwise the number itself.
  const [text, setText] = useState<string | null>(null);
  return (
    <div style={{ padding: '24px 24px 0' }}>
      <label htmlFor="sessions" style={{ display: 'block', fontSize: 16, fontWeight: 700, marginBottom: hint ? 2 : 8 }}>
        {label}
      </label>
      {hint && (
        <p id="sessions-hint" style={{ margin: '0 0 8px', fontSize: 15, color: 'var(--tp-muted)' }}>
          {hint}
        </p>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button type="button" className="step" onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={f('fewer')} data-testid="sessions-minus">
          −
        </button>
        <input
          id="sessions"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={text ?? String(value)}
          aria-describedby={hint ? 'sessions-hint' : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= min && n <= max) set(n);
          }}
          onBlur={() => setText(null)}
          style={{
            flex: 1,
            minWidth: 0,
            height: 56,
            boxSizing: 'border-box',
            padding: '0 16px',
            border: '2px solid var(--tp-field)',
            borderRadius: 12,
            background: 'var(--tp-surface)',
            color: 'var(--tp-ink)',
            fontFamily: 'inherit',
            fontSize: 22,
            fontWeight: 700,
            textAlign: 'center',
          }}
          data-testid="sessions-value"
        />
        <button type="button" className="step" onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={f('more')} data-testid="sessions-plus">
          +
        </button>
      </div>
    </div>
  );
}

function LengthPick({ value, set }: { value: Minutes; set: (m: Minutes) => void }) {
  const { f } = useC();
  return (
    <div style={{ padding: '24px 24px 0' }}>
      <fieldset style={fs}>
        <legend style={{ padding: 0, margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>{f('length')}</legend>
        <div style={{ display: 'flex', gap: 10 }}>
          {([60, 90] as Minutes[]).map((n) => (
            <label key={n} className="opt opt-box" data-testid={`minutes-${n}`}>
              <input type="radio" name="len" value={n} checked={value === n} onChange={() => set(n)} />
              {f('min', { n })}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function Field({ id, label, hint, children, pad = '24px 24px 0' }: { id: string; label: string; hint?: string; children: ReactNode; pad?: string }) {
  return (
    <div style={{ padding: pad }}>
      <label htmlFor={id} style={{ display: 'block', fontSize: 16, fontWeight: 700, marginBottom: hint ? 2 : 6 }}>
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} style={{ margin: '0 0 8px', fontSize: 15, color: 'var(--tp-muted)' }}>
          {hint}
        </p>
      )}
      {children}
    </div>
  );
}
const area: CSSProperties = { ...S.input56, height: 'auto', minHeight: 96, padding: '14px 16px', lineHeight: 1.45, resize: 'vertical' };
function TextArea({ id, label, value, set, max = 300, pad }: { id: string; label: string; value: string; set: (v: string) => void; max?: number; pad?: string }) {
  return (
    <Field id={id} label={label} pad={pad}>
      <textarea id={id} rows={3} value={value} maxLength={max} onChange={(e) => set(e.target.value)} style={area} />
    </Field>
  );
}
function DateField({ id, label, value, set, min, max }: { id: string; label: string; value: string; set: (v: string) => void; min?: string; max?: string }) {
  return (
    <Field id={id} label={label}>
      <input id={id} type="date" value={value} min={min} max={max} onChange={(e) => set(e.target.value)} style={S.input56} />
    </Field>
  );
}

/** Children as cards with a tick box (send a request, accept an invite). */
function KidPicks({
  legend,
  hidden,
  chosen,
  options,
  toggle,
  testId,
}: {
  legend: string;
  hidden?: boolean;
  chosen: string[];
  options: { v: string; label: string }[];
  toggle: (v: string) => void;
  testId: string;
}) {
  return (
    <div style={{ padding: '20px 24px 0' }}>
      <fieldset style={fs}>
        <legend className={hidden ? 'sr' : undefined} style={hidden ? undefined : { padding: 0, margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>
          {legend}
        </legend>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {options.map((o) => (
            <label
              key={o.v}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 16px',
                border: '2px solid var(--tp-field)',
                borderRadius: 14,
                background: 'var(--tp-surface)',
                cursor: 'pointer',
              }}
              data-testid={`${testId}-${o.v}`}
            >
              <input
                type="checkbox"
                checked={chosen.includes(o.v)}
                onChange={() => toggle(o.v)}
                style={{ position: 'static', opacity: 1, width: 24, height: 24, margin: 0, accentColor: 'var(--tp-accent)', flexShrink: 0 }}
              />
              <Avatar name={o.label} size={36} fontSize={17} />
              <span style={{ fontSize: 18, fontWeight: 700 }}>{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** Dark success screen with the lime tick (agreed, accepted, invite done). */
function BandDone({
  testId,
  title,
  sub,
  rows,
  after,
  children,
  big = 96,
  size = 42,
}: {
  testId: string;
  title: string;
  sub?: ReactNode;
  rows?: { label: string; value: ReactNode }[];
  after?: ReactNode;
  children: ReactNode;
  big?: number;
  size?: number;
}) {
  return (
    <Screen band testId={testId}>
      <Grow />
      <section role="status" style={{ padding: '24px 24px 0', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span aria-hidden="true" style={{ width: big, height: big, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)' }}>
          <Icon d={P.check} size={Math.round(big * 0.5)} sw={3} />
        </span>
        <h1 style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: size, lineHeight: 1.05, fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</h1>
        {sub && <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{sub}</p>}
      </section>
      {rows && rows.length > 0 && (
        <dl style={{ margin: '28px 24px 0', padding: '4px 18px', border: '2px solid rgba(201,210,222,0.5)', borderRadius: 16 }} data-testid="band-facts">
          {rows.map((r, i) => (
            <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '14px 0', borderTop: i ? '1px solid rgba(201,210,222,0.3)' : 0 }}>
              <dt style={{ fontSize: 15, color: 'var(--tp-band-soft)' }}>{r.label}</dt>
              <dd style={{ margin: 0, fontSize: 17, fontWeight: 700, textAlign: 'end' }}>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {after}
      <Grow />
      <div style={{ padding: '24px 24px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
    </Screen>
  );
}
const limeLink: CSSProperties = { ...centerLink, color: 'var(--tp-lime)', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 };

/** A yes-or-no sheet over the screen it came from. */
function Confirm({
  back,
  behind,
  title,
  text,
  lines,
  confirm,
  keep,
  onConfirm,
  testId,
  children,
  nav = 'family',
}: {
  back: string;
  behind: ReactNode;
  title: string;
  text?: string;
  lines?: string[];
  confirm: string;
  keep?: string;
  onConfirm: (run: ReturnType<typeof useRun>['run']) => void;
  testId: string;
  children?: ReactNode;
  nav?: 'family' | 'coach';
}) {
  const { f } = useC();
  const r = useRun();
  const close = useCallback(() => navigate(back), [back]);
  return (
    <CScreen testId={`${testId}-page`} nav={nav}>
      <Back to={back} />
      {behind}
      <Grow />
      <Sheet title={title} onClose={close} testId={testId}>
        {text && <p style={{ margin: '10px 0 0', fontSize: 17, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{text}</p>}
        {lines && lines.filter(Boolean).length > 0 && <Dots items={lines.filter(Boolean)} />}
        {children}
        {r.error && <ErrorLine style={{ margin: '16px 0 0' }}>{r.error}</ErrorLine>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
          <button type="button" style={S.danger} disabled={r.busy} onClick={() => onConfirm(r.run)} data-testid="confirm-yes">
            {r.busy ? '…' : confirm}
          </button>
          <Outline onClick={close} testId="confirm-no">
            {keep ?? f('cancel')}
          </Outline>
        </div>
      </Sheet>
    </CScreen>
  );
}

/** The session counter both sides see. */
function Counter({ plan, children }: { plan: CoachPlan; children?: ReactNode }) {
  const { f, lang } = useC();
  const total = plan.sessions;
  const left = total === null ? null : Math.max(0, total - plan.used);
  const pct = total ? Math.min(100, (plan.used / Math.max(1, total)) * 100) : 0;
  const rest = [plan.minutes ? f('lengthEach', { n: plan.minutes }) : '', plan.startDate ? f('startedOn', { date: short(lang, plan.startDate) }) : ''].filter(Boolean);
  return (
    <section
      aria-labelledby="sess-h"
      style={{ margin: '20px 24px 0', padding: 18, border: '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}
      data-testid="session-counter"
    >
      <h2 id="sess-h" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>
        {f('sessionsShort')}
      </h2>
      {total === null ? (
        <p style={{ margin: '6px 0 0', fontFamily: S.display, fontSize: 28, lineHeight: 1.1, fontWeight: 800 }} data-testid="counter-used">
          {f('noCount')}
        </p>
      ) : (
        <>
          <p style={{ margin: '6px 0 0', fontFamily: S.display, fontSize: left === 0 ? 34 : 36, lineHeight: 1.1, fontWeight: 800 }} data-testid="counter-used">
            {left === 0 ? f('allUsed', { n: total }) : f('usedOf', { used: plan.used, total })}
          </p>
          <div
            role="progressbar"
            aria-label={f('usedOf', { used: plan.used, total })}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={plan.used}
            style={{ marginTop: 12, height: 12, borderRadius: 999, background: 'var(--tp-avatar)', overflow: 'hidden' }}
          >
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--tp-ink)', borderRadius: 999 }} />
          </div>
        </>
      )}
      {left !== 0 && (
        <p style={{ margin: '10px 0 0', fontSize: 16 }} data-testid="counter-sub">
          <strong>{left !== null ? f('left', { n: left }) : f('logged', { n: plan.used })}</strong>
          {rest.length > 0 && ` · ${rest.join(' · ')}`}
        </p>
      )}
      {children}
    </section>
  );
}

function History({ plan, coach, collapsed }: { plan: CoachPlan; coach: string; collapsed?: boolean }) {
  const { f, lang } = useC();
  // All sessions used: the list folds into one line until "See all".
  const [open, setAll] = useState(false);
  const all = open || !collapsed;
  const counted = plan.history.filter((s) => s.status !== 'cancelled');
  // Numbered oldest first; the list shows the newest at the top.
  const num = new Map<number, number>();
  [...counted].reverse().forEach((s, i) => num.set(s.id, i + 1));
  const n = plan.history.length;
  return (
    <section aria-labelledby="log-h" style={{ padding: '24px 24px 0' }}>
      <h2 id="log-h" style={{ ...h2s, margin: collapsed && !all ? '0 0 8px' : '0 0 10px' }}>
        {f('history')}
      </h2>
      {n === 0 ? (
        <p style={{ margin: 0, fontSize: 16, color: 'var(--tp-muted)' }}>{plan.sessions === null ? f('noSessionsYet', { coach }) : f('noHistory')}</p>
      ) : !all ? (
        <p style={{ margin: 0, fontSize: 16, color: 'var(--tp-muted)' }} data-testid="history-span">
          {f('historySpan', { n: counted.length, from: short(lang, plan.history[n - 1].date), to: short(lang, plan.history[0].date) })} ·{' '}
          <button type="button" onClick={() => setAll(true)} style={{ ...inkLink, padding: '12px 2px', color: 'var(--tp-ink)' }} data-testid="history-all">
            {f('seeAll')}
          </button>
        </p>
      ) : (
        <ul style={{ ...cardLine, listStyle: 'none', margin: 0, padding: 0 }} data-testid="session-history">
          {plan.history.map((s, i) => {
            const cancelled = s.status === 'cancelled';
            const tone = s.status === 'held' ? 'var(--tp-good)' : s.status === 'no_show' ? 'var(--tp-bad)' : 'var(--tp-muted)';
            const what = s.status === 'held' ? f('held') : s.status === 'no_show' ? f('noShow') : f('cancelledBy', { coach });
            return (
              <li key={s.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--tp-line)' : 0 }} data-testid={`session-${s.status}`}>
                <span style={{ width: 52, flexShrink: 0, fontSize: 15, color: 'var(--tp-muted)', paddingTop: 1 }}>{short(lang, s.date)}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>
                    {cancelled ? f('notCountedT') : f('sessionN', { n: num.get(s.id) ?? 0 })} · <span style={{ color: tone }}>{what}</span>
                  </span>
                  <span style={{ display: 'block', fontSize: 15, color: 'var(--tp-muted)', overflowWrap: 'anywhere' }}>
                    {s.status === 'held' ? s.note || f('counted') : [cancelled ? f('notCounted') : f('counted'), s.note].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function GoalCard({ plan, setBy }: { plan: CoachPlan; setBy?: string }) {
  const { f } = useC();
  const g = plan.goal;
  if (!g) return null;
  return (
    <div style={{ ...cardLine, padding: 16 }} data-testid="goal-view">
      {g.areas.length > 0 && (
        <p style={{ margin: 0, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {g.areas.map((a) => (
            <span key={a} style={{ ...chip, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)' }}>
              {f(`a_${a}` as CoachKey)}
            </span>
          ))}
        </p>
      )}
      {g.target && <p style={{ margin: g.areas.length ? '12px 0 0' : 0, fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>{g.target}</p>}
      {g.note && <p style={{ margin: '4px 0 0', fontSize: 15, color: 'var(--tp-muted)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{g.note}</p>}
      {setBy && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--tp-muted)' }}>{setBy}</p>}
    </div>
  );
}

/** Coach's letter in a circle and two lines, at the top of a plan. */
function PlanHead({ eyebrow, name, lime }: { eyebrow: string; name: string; lime?: boolean }) {
  return (
    <div style={{ padding: '20px 24px 4px', display: 'flex', alignItems: 'center', gap: 14 }}>
      <Avatar name={name} size={56} fontSize={25} bg={lime ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={lime ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>{eyebrow}</p>
        <h1 style={{ margin: 0, fontFamily: S.display, fontSize: 32, lineHeight: 1.1, fontWeight: 800 }} data-testid="plan-name">
          {name}
        </h1>
      </div>
    </div>
  );
}

const lengthLabel = (f: ReturnType<typeof coachText>) => f('lengthShort');

/* ═════════ family side ═════════ */
type FamilyOverview = Extract<CoachingOverview, { side: 'family' }>;

function statusPill(f: ReturnType<typeof coachText>, r: CoachRequest) {
  const tone: Record<string, CSSProperties> = {
    pending: pendingPill,
    countered: { ...pendingPill, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)' },
    declined: { ...pendingPill, background: 'var(--tp-bad-soft)', color: 'var(--tp-bad)' },
    accepted: { ...pendingPill, background: 'var(--tp-good-soft)', color: 'var(--tp-good)' },
  };
  const label = r.status === 'pending' ? f('pending') : r.status === 'countered' ? f('changed') : f(`st_${r.status}` as CoachKey);
  return <span style={tone[r.status] ?? { ...pendingPill, background: 'var(--tp-chip)' }}>{label}</span>;
}

function ListRow({ name, sub, aside, onClick, testId, lime, icon }: { name: string; sub: ReactNode; aside?: ReactNode; onClick: () => void; testId: string; lime?: boolean; icon?: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        data-testid={testId}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 14px 12px 16px',
          border: '2px solid var(--tp-card-line)',
          borderRadius: 14,
          background: 'var(--tp-surface)',
          color: 'inherit',
          fontFamily: 'inherit',
          textAlign: 'start',
          cursor: 'pointer',
        }}
      >
        {icon ? (
          <span aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-avatar)' }}>
            <Icon d={icon} size={22} />
          </span>
        ) : (
          <Avatar name={name} size={44} fontSize={19} bg={lime ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={lime ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
        )}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{name}</span>
          <span style={{ display: 'block', marginTop: 2, fontSize: 15, color: 'var(--tp-muted)' }}>{sub}</span>
        </span>
        {aside}
        <Icon d={P.next} size={20} sw={2.4} color="var(--tp-muted)" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />
      </button>
    </li>
  );
}
const listUl: CSSProperties = { listStyle: 'none', margin: 0, padding: '0 24px', display: 'flex', flexDirection: 'column', gap: 10 };

type CoachItem = { key: string; to: string; testId: string; who: string; sub: string; pill?: ReactNode };
/** One card per coach: the coach, then each child (or you) with where things stand. */
function CoachCardList({ ov }: { ov: FamilyOverview }) {
  const { f } = useC();
  const self = isSelf();
  const cards = new Map<string, { coach: CoachPlan['coach']; items: CoachItem[] }>();
  const add = (coach: CoachPlan['coach'], item: CoachItem) => {
    const c = cards.get(coach.username) ?? { coach, items: [] };
    c.items.push(item);
    cards.set(coach.username, c);
  };
  for (const p of ov.plans)
    add(p.coach, {
      key: p.id,
      to: `coaches-plan-${p.id}`,
      testId: `coach-plan-${p.id}`,
      who: self ? f('coach') : p.playerName,
      sub: p.sessions === null ? f('logged', { n: p.used }) : f('usedOf', { used: p.used, total: p.sessions }),
      pill: p.openMore ? statusPill(f, p.openMore) : undefined,
    });
  // Accepted requests show as plans; cancelled ones aren't worth showing again. Once a child has an
  // active plan with a coach, their old declined or expired requests to that coach are hidden too.
  const planned = new Set(ov.plans.map((p) => `${p.coach.username}|${p.playerId}`));
  const open = (x: CoachRequest) => x.status === 'pending' || x.status === 'countered';
  for (const r of ov.requests.filter((x) => x.status !== 'accepted' && x.status !== 'cancelled' && (open(x) || !planned.has(`${x.coach.username}|${x.playerId}`))))
    add(r.coach, {
      key: r.id,
      to: `coaches-req-${r.id}`,
      testId: `coach-req-${r.id}`,
      who: self ? f('sessionsN', { n: r.sessions }) : r.playerName,
      sub: self ? f('min', { n: r.minutes }) : `${f('sessionsN', { n: r.sessions })} · ${f('min', { n: r.minutes })}`,
      pill: statusPill(f, r),
    });
  return (
    <ul style={{ ...listUl, marginTop: 20, gap: 12 }} data-testid="coach-cards">
      {[...cards.values()].map(({ coach, items }) => (
        <li key={coach.username} style={{ ...cardLine, borderRadius: 16 }} data-testid={`coach-card-${coach.username}`}>
          <CoachRow name={coach.name} sub={whereOf(coach) || undefined} style={{ padding: 16 }} />
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={() => navigate(it.to)}
              data-testid={it.testId}
              style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px 12px 16px', border: 0, borderTop: '1px solid var(--tp-line)', background: 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{it.who}</span>
                {it.sub && <span style={{ display: 'block', marginTop: 2, fontSize: 15, color: 'var(--tp-muted)' }}>{it.sub}</span>}
              </span>
              {it.pill}
              <Icon d={P.next} size={20} sw={2.4} color="var(--tp-muted)" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />
            </button>
          ))}
        </li>
      ))}
    </ul>
  );
}

function MyCoaches({ ov }: { ov: FamilyOverview }) {
  const { f } = useC();
  const self = isSelf();
  const empty = ov.plans.length === 0 && ov.requests.every((r) => r.status === 'accepted' || r.status === 'cancelled');
  return (
    <CScreen testId="coaches-page">
      <Back to="dashboard" />
      <Title eyebrow={f('coaches')} title={f('myCoaches')} lead={self ? f('myCoachesSubSelf') : f('myCoachesSub')} />
      {empty ? <p style={{ margin: '16px 24px 0', fontSize: 16, color: 'var(--tp-muted)' }}>{f('noCoachYet')}</p> : <CoachCardList ov={ov} />}
      <Grow />
      <Foot>
        <Primary onClick={() => navigate('coaches-find')} testId="coaches-find">
          {f('findCoach')}
        </Primary>
      </Foot>
    </CScreen>
  );
}

function useShareApp() {
  const { f } = useC();
  const { toast } = useStore();
  const text = f('inviteMyCoachText', { link: `${window.location.origin}${window.location.pathname}` });
  return () => {
    if (typeof navigator.share === 'function') void navigator.share({ text }).catch(() => undefined);
    else
      void navigator.clipboard
        .writeText(text)
        .then(() => toast(f('copied')))
        .catch(() => toast(f('e_failed'), 'error'));
  };
}

function Find() {
  const { f } = useC();
  const social = getSocial()!;
  const share = useShareApp();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CoachHit[] | null>(null);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      social
        .coachSearch(query)
        .then((r) => live && setHits(r))
        .catch(() => live && setHits([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, social]);
  return (
    <CScreen testId="coach-find">
      <Back to="coaches" />
      <Title eyebrow={f('coaches')} title={f('findCoach')} lead={hits && hits.length === 0 ? undefined : f('findSub')} />
      <div style={{ padding: '20px 24px 0' }}>
        <label htmlFor="coach-search" style={S.label16}>
          {f('searchLabel')}
        </label>
        <div style={{ position: 'relative' }}>
          <Icon d={SEARCH} size={22} sw={2.4} color="var(--tp-muted)" style={{ position: 'absolute', insetInlineStart: 16, top: 17 }} />
          <input
            id="coach-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
            style={{ ...S.input56, paddingInlineStart: 48, borderColor: q ? 'var(--tp-ink)' : 'var(--tp-field)' }}
          />
        </div>
      </div>
      {hits && hits.length > 0 && (
        <>
          <p role="status" style={{ margin: '16px 24px 10px', fontSize: 15, color: 'var(--tp-muted)' }}>
            {hits.length === 1 ? f('found1') : f('foundN', { n: hits.length })}
          </p>
          <ul aria-label={f('coaches')} style={listUl} data-testid="coach-results">
            {hits.map((h) => (
              <li key={h.username}>
                <button
                  type="button"
                  onClick={() => navigate(`coaches-c-${h.username}`)}
                  data-testid="coach-hit"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '14px 14px 14px 16px',
                    border: '2px solid var(--tp-field)',
                    borderRadius: 16,
                    background: 'var(--tp-surface)',
                    color: 'inherit',
                    fontFamily: 'inherit',
                    textAlign: 'start',
                    cursor: 'pointer',
                  }}
                >
                  <Avatar name={h.displayName} size={52} fontSize={23} bg="var(--tp-avatar)" color="var(--tp-ink)" />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 18, fontWeight: 700 }}>
                      {h.displayName} {h.verified && <Icon d={P.check} size={16} sw={3} color="var(--tp-good)" style={{ verticalAlign: '-2px' }} />}
                    </span>
                    {(h.club || h.city) && <span style={{ display: 'block', marginTop: 2, fontSize: 15, color: 'var(--tp-muted)' }}>{[h.club, h.city].filter(Boolean).join(' · ')}</span>}
                    {certList(h.certifications).length > 0 && (
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                        {certList(h.certifications).map((c) => (
                          <span key={c} style={{ display: 'inline-flex', alignItems: 'center', padding: '3px 10px', borderRadius: 999, background: 'var(--tp-chip)', fontSize: 14, fontWeight: 700 }}>
                            {c}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <Icon d={P.next} size={20} sw={2.4} color="var(--tp-muted)" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {hits && hits.length === 0 ? (
        <>
          <div role="status" style={{ padding: '40px 24px 0', textAlign: 'center' }} data-testid="coach-none">
            <Icon d={SEARCH} size={40} sw={2} color="var(--tp-muted)" />
            <h2 style={{ margin: '12px 0 0', fontSize: 22, fontWeight: 700 }}>{f('noneFound')}</h2>
            <p style={{ margin: '8px 0 0', fontSize: 16, color: 'var(--tp-muted)' }}>{f('noneFoundSub')}</p>
          </div>
          <div style={{ margin: '28px 24px 0', padding: 18, borderRadius: 16, background: 'var(--tp-chip)' }} data-testid="invite-my-coach">
            <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{f('notHere')}</p>
            <p style={{ margin: '6px 0 14px', fontSize: 15, color: 'var(--tp-muted)' }}>{f('notHereSub2')}</p>
            <Outline onClick={share} testId="invite-my-coach-btn">
              {f('inviteMyCoach')}
            </Outline>
          </div>
        </>
      ) : (
        <p style={{ margin: '20px 24px 0', fontSize: 15, lineHeight: 1.45, color: 'var(--tp-muted)' }} data-testid="invite-my-coach">
          {f('coachNotHere')}{' '}
          <button type="button" onClick={share} style={{ ...S.textLink, padding: '12px 2px', fontSize: 15 }} data-testid="invite-my-coach-btn">
            {f('inviteThem')}
          </button>
        </p>
      )}
      <Grow />
    </CScreen>
  );
}

function useProfile(username: string) {
  const [p, setP] = useState<CoachProfile | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getSocial()
      ?.coachProfile(username)
      .then((r) => live && setP(r))
      .catch(() => live && setP(null));
    return () => {
      live = false;
    };
  }, [username]);
  return p;
}

function Profile({ username }: { username: string }) {
  const { f } = useC();
  const p = useProfile(username);
  if (p === undefined) return <Loading />;
  if (!p) return <Gone back="coaches-find" />;
  const self = isSelf();
  const free = p.players.filter((x) => !x.planId && !x.requestId);
  const linked = p.players.filter((x) => x.planId || x.requestId);
  const where = [p.club, p.city].filter(Boolean).join(' · ');
  return (
    <CScreen testId="coach-profile">
      <Back to="coaches-find" />
      <div style={{ padding: 28, paddingInline: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, background: 'var(--tp-band)', color: 'var(--tp-band-ink)' }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-band-soft)' }}>{f('coach')}</p>
        <Avatar name={p.name} size={88} fontSize={40} />
        <h1 style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: 34, lineHeight: 1.1, fontWeight: 800 }} data-testid="coach-name">
          {p.name} {p.verified && <Icon d={P.check} size={22} sw={3} color="var(--tp-lime)" />}
        </h1>
        {where && <p style={{ margin: 0, fontSize: 16, color: 'var(--tp-band-soft)' }}>{where}</p>}
        <CertChips text={p.certifications} style={{ justifyContent: 'center' }} />
      </div>
      {p.bio && (
        <section aria-labelledby="about-h" style={{ padding: 24, background: 'var(--tp-surface)' }}>
          <h2 id="about-h" style={{ ...h2s, margin: '0 0 8px' }}>
            {f('about')}
          </h2>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{p.bio}</p>
        </section>
      )}
      <Facts rows={coachFacts(p)} />
      {linked.length > 0 && (
        <ul style={{ ...listUl, marginTop: 20, gap: 8 }}>
          {linked.map((x) => (
            <li
              key={x.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--tp-chip)',
                fontSize: 15,
                fontWeight: 700,
              }}
              data-testid="coach-status"
            >
              {x.planId ? f('statusCoached', { coach: coachFirst(p), name: firstName(x.name) }) : f('statusPending', { name: firstName(x.name) })}
            </li>
          ))}
        </ul>
      )}
      {free.length === 0 && !self && p.players.length === 0 && <p style={{ margin: '16px 24px 0', fontSize: 15, color: 'var(--tp-muted)' }}>{f('chooseChild')}</p>}
      <Grow />
      {free.length > 0 && (
        <Foot>
          <Primary onClick={() => navigate(`coaches-request-${username}`)} testId="coach-send-request">
            {f('sendRequest')}
          </Primary>
        </Foot>
      )}
    </CScreen>
  );
}

function RequestForm({ username }: { username: string }) {
  const { f } = useC();
  const p = useProfile(username);
  const social = getSocial()!;
  const [kids, setKids] = useState<string[] | null>(null);
  const [sessions, setSessions] = useState(10);
  const [minutes, setMinutes] = useState<Minutes>(60);
  const [start, setStart] = useState('');
  const [note, setNote] = useState('');
  const { busy, error, run } = useRun();
  const free = useMemo(() => (p ? p.players.filter((x) => !x.planId && !x.requestId) : []), [p]);
  if (p === undefined) return <Loading />;
  if (!p || free.length === 0) return <Gone back={`coaches-c-${username}`} />;
  const self = isSelf();
  // One child (or an adult player): already chosen.
  const chosen = kids ?? (free.length === 1 ? [free[0].id] : []);
  const coach = coachFirst(p);
  const today = localToday();
  const ok = chosen.length > 0 && (!start || start >= today);
  return (
    <CScreen testId="coach-request">
      <Back to={`coaches-c-${username}`} />
      <Title eyebrow={p.name} title={f('sendTitle')} lead={f('sendSub', { coach })} />
      <form
        style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          void run(
            () => social.requestCoach(username, chosen, sessions, minutes, start || null, note.trim()),
            (r) => navigate(`coaches-sent-${r?.ids?.[0] ?? ''}`),
          );
        }}
      >
        {!self && (
          <div data-testid={free.length === 1 ? 'request-for' : undefined}>
            <KidPicks
              legend={f('whichChildren')}
              chosen={chosen}
              options={free.map((x) => ({ v: x.id, label: x.name }))}
              toggle={(v) => setKids(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])}
              testId="pick-child"
            />
          </div>
        )}
        <Stepper label={f('sessions')} hint={f('sessionsHint', { coach })} value={sessions} set={setSessions} />
        <LengthPick value={minutes} set={setMinutes} />
        <DateField id="start-date" label={f('startDate')} value={start} set={setStart} min={today} max={shiftDay(today, 365)} />
        <TextArea id="request-note" label={f('noteTo', { name: coach })} value={note} set={setNote} />
        <InfoLine lock>{f('privacyLine', { coach })}</InfoLine>
        {!self && free.length > 1 && chosen.length === 0 && <ErrorLine testId="choose-child">{f('chooseChild')}</ErrorLine>}
        {error && <ErrorLine>{error}</ErrorLine>}
        <Grow />
        <Foot>
          <Primary type="submit" disabled={!ok || busy} testId="request-send">
            {busy ? '…' : f('sendRequest')}
          </Primary>
        </Foot>
      </form>
    </CScreen>
  );
}

function askedChips(f: ReturnType<typeof coachText>, lang: string, r: { sessions: number; minutes: number; startDate: string | null }) {
  return [f('sessionsN', { n: r.sessions }), f('min', { n: r.minutes }), r.startDate ? f('startsOn', { date: short(lang, r.startDate) }) : ''].filter(Boolean);
}
const whereOf = (c: { club: string | null; city: string | null }) => [c.club, c.city].filter(Boolean).join(' · ');
const agoDays = (iso: string) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / DAY));
const meFirst = () => getSocial()?.me.firstName ?? '';

function Sent({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f, lang } = useC();
  const r = ov.requests.find((x) => x.id === id);
  if (!r) return <Gone back="coaches" />;
  const coach = coachFirst(r.coach);
  // Several children asked for at once: one request each.
  const together = ov.requests.filter((x) => x.coach.username === r.coach.username && x.status === 'pending');
  const sub = [
    isSelf()
      ? ''
      : f('forName', {
          name: names(
            lang,
            together.map((x) => firstName(x.playerName)),
          ),
        }),
    f('expiresIn', { n: daysLeft(r.expiresAt) }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <CScreen testId="coach-sent">
      <Back to="coaches" />
      <section role="status" style={{ padding: '28px 24px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span aria-hidden="true" style={{ width: 80, height: 80, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)' }}>
          <Icon d={P.check} size={40} sw={3} />
        </span>
        <h1 style={S.h1}>{f('sentTitle', { coach })}</h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{f('sentSub')}</p>
      </section>
      <div style={{ ...cardLine, borderRadius: 16, margin: '24px 24px 0', padding: 16 }} data-testid="sent-facts">
        <CoachRow name={r.coach.name} size={48} sub={sub} aside={<Pending />} />
      </div>
      <p style={{ margin: '12px 24px 0', textAlign: 'center' }}>
        <button type="button" onClick={() => navigate(`coaches-cancel-${r.id}`)} style={inkLink} data-testid="sent-cancel">
          {f('cancelRequest')}
        </button>
      </p>
      <Grow />
      <Foot>
        <Primary onClick={() => navigate('dashboard')} testId="sent-home">
          {f('goHome')}
        </Primary>
      </Foot>
    </CScreen>
  );
}

function RequestView({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f, lang } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const r = ov.requests.find((x) => x.id === id);
  if (!r) return <Gone back="coaches" />;
  const coach = coachFirst(r.coach);
  const child = firstName(r.playerName);
  const self = isSelf();
  const forWho = self ? r.coach.name : f('requestFor', { name: child });
  if (r.status === 'accepted' && r.planId) {
    const plan = ov.plans.find((p) => p.id === r.planId);
    const first = plan?.startDate ?? r.counter?.startDate ?? r.startDate;
    return (
      <BandDone
        testId="coach-accepted"
        size={40}
        title={f('acceptedTitle', { coach })}
        sub={[self ? '' : f('agreedSub', { coach, name: child }), first ? f('firstOn', { date: short(lang, first) }) : ''].filter(Boolean).join(' ')}
        rows={[
          ...(plan?.sessions ? [{ label: f('sessionsShort'), value: `${plan.sessions} · ${f('lengthEach', { n: plan.minutes ?? r.minutes })}` }] : []),
          ...(first ? [{ label: f('firstSession'), value: short(lang, first) }] : []),
        ]}
        after={<NoteBand label={f('messageFrom', { name: coach })} text={r.replyNote} />}
      >
        <Lime onClick={() => navigate('dashboard')} testId="accepted-home">
          {f('goHome')}
        </Lime>
        <button type="button" style={limeLink} onClick={() => navigate(`coaches-goal-${r.planId}`)} data-testid="see-plan">
          {f('setGoalFor')}
        </button>
      </BandDone>
    );
  }
  if (r.status === 'countered' && r.counter) {
    const c = r.counter;
    const row = (label: string, from: string, to: string) => ({
      label,
      value:
        from === to ? (
          to
        ) : (
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
            <span>
              <span style={{ color: 'var(--tp-muted)', fontWeight: 400 }}>{from}</span> <span aria-hidden="true">→</span>
              <span className="sr"> {f('changedTo')} </span> <strong>{to}</strong>
            </span>
            <Pending>{f('changed')}</Pending>
          </span>
        ),
    });
    return (
      <CScreen testId="coach-counter-family">
        <Back to="coaches" />
        <Title eyebrow={self ? r.coach.name : `${r.coach.name} · ${f('forName', { name: child })}`} title={f('counterTitle', { coach })} lead={f('counterSub')} />
        <Facts
          testId="counter-facts"
          style={{ marginTop: 20 }}
          rows={[
            row(f('sessionsShort'), String(r.sessions), String(c.sessions)),
            row(lengthLabel(f), f('min', { n: r.minutes }), f('min', { n: c.minutes })),
            ...(r.startDate || c.startDate ? [row(f('startDate'), r.startDate ? short(lang, r.startDate) : '—', c.startDate ? short(lang, c.startDate) : '—')] : []),
          ]}
        />
        <NoteBox label={f('noteFrom', { name: coach })} text={c.note} style={{ paddingTop: 24 }} />
        {error && <ErrorLine>{error}</ErrorLine>}
        <Grow />
        <Foot>
          <Primary
            disabled={busy}
            onClick={() =>
              void run(
                () => social.answerRequest(r.id, 'accept'),
                (x) => navigate(`coaches-agreed-${x?.planId ?? ''}`),
              )
            }
            testId="counter-accept"
          >
            {busy ? '…' : f('acceptChanges')}
          </Primary>
          <Outline
            disabled={busy}
            onClick={() =>
              void run(
                () => social.answerRequest(r.id, 'decline'),
                () => {
                  toast(f('declinedYou'));
                  navigate('coaches');
                },
              )
            }
            testId="counter-decline"
          >
            {f('decline')}
          </Outline>
        </Foot>
      </CScreen>
    );
  }
  if (r.status === 'declined') {
    const on = r.respondedAt ?? r.createdAt;
    return (
      <CScreen testId="coach-declined">
        <Back to="coaches" />
        <Title eyebrow={forWho} title={f('declinedTitle', { coach, name: self ? meFirst() : child })} />
        <CoachRow name={r.coach.name} sub={agoDays(on) === 0 ? f('declinedOn', { date: f('today') }) : f('declinedOn', { date: short(lang, on) })} style={{ margin: '20px 24px 0' }} />
        <NoteBox label={f('messageFrom', { name: coach })} text={r.replyNote} />
        <InfoLine>{f('nothingShared', { coach })}</InfoLine>
        <Grow />
        <Foot>
          <Primary onClick={() => navigate('coaches-find')} testId="find-another">
            {f('findAnother')}
          </Primary>
          <button type="button" style={centerLink} onClick={() => navigate('dashboard')}>
            {f('goHome')}
          </button>
        </Foot>
      </CScreen>
    );
  }
  if (r.status === 'expired' || r.status === 'cancelled')
    return (
      <CScreen testId={`coach-${r.status}`}>
        <Back to="coaches" />
        <Title eyebrow={forWho} title={r.status === 'expired' ? f('expiredTitle') : f('cancelledTitle')} />
        <CoachRow name={r.coach.name} sub={r.status === 'expired' ? f('sentAgoNoAnswer', { ago: agoDays(r.createdAt) ? f('daysAgo', { n: agoDays(r.createdAt) }) : f('today') }) : askedChips(f, lang, r).join(' · ')} style={{ margin: '20px 24px 0' }} />
        {r.status === 'expired' && <InfoLine>{f('expiredSub', { coach })}</InfoLine>}
        <Grow />
        <Foot>
          <Primary onClick={() => navigate(`coaches-c-${r.coach.username}`)} testId="send-again">
            {f('sendAgain')}
          </Primary>
          <Outline onClick={() => navigate('coaches-find')}>{f('findAnother')}</Outline>
        </Foot>
      </CScreen>
    );
  // Pending.
  const me = getSocial()?.me;
  // Sent by me (the parent's own name, or the account's name) or by another parent of the family.
  const mine = !r.requestedByName || [me?.details?.parentName, `${me?.firstName ?? ''} ${me?.lastName ?? ''}`.trim()].includes(r.requestedByName);
  return (
    <CScreen testId="coach-pending">
      <Back to="coaches" />
      <Title eyebrow={forWho} title={f('waitingFor', { coach })} lead={f('waitSub')} />
      {/* One card for the coach: who, the status, what was asked, and when (one card per coach). */}
      <section style={{ ...cardLine, borderRadius: 16, margin: '20px 24px 0' }} data-testid="pending-card">
        <CoachRow name={r.coach.name} sub={whereOf(r.coach) || undefined} aside={<Pending />} style={{ padding: 16 }} />
        <div style={{ padding: '16px 16px 0', borderTop: '1px solid var(--tp-line)' }}>
          <h2 id="asked-h" style={{ ...h2s, fontSize: 15, color: 'var(--tp-muted)' }}>
            {f('askedFor')}
          </h2>
          <Chips items={askedChips(f, lang, r)} />
          {r.note && <p style={{ margin: '12px 0 0', padding: 12, borderRadius: 10, background: 'var(--tp-bg)', fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{r.note}</p>}
        </div>
        <dl style={{ margin: '16px 0 0' }}>
          {[
            { label: f('sentOn'), value: mine ? f('byYou', { date: short(lang, r.createdAt) }) : f('sentBy', { date: short(lang, r.createdAt), name: firstName(r.requestedByName!) }) },
            { label: f('expires'), value: f('expiresOn', { date: short(lang, r.expiresAt), n: daysLeft(r.expiresAt) }) },
          ].map((x) => (
            <div key={x.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderTop: '1px solid var(--tp-line)' }}>
              <dt style={{ fontSize: 15, color: 'var(--tp-muted)' }}>{x.label}</dt>
              <dd style={{ margin: 0, fontSize: 16, fontWeight: 700, textAlign: 'end' }}>{x.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Grow />
      <div style={{ padding: '16px 24px 28px', textAlign: 'center' }}>
        <button type="button" style={redLink} onClick={() => navigate(`coaches-cancel-${r.id}`)} data-testid="pending-cancel">
          {f('cancelRequest')}
        </button>
      </div>
    </CScreen>
  );
}

function NoteBand({ label, text }: { label: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <section style={{ margin: '16px 24px 0' }} data-testid="coach-note">
      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-band-soft)' }}>{label}</p>
      <p style={{ margin: '4px 0 0', fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</p>
    </section>
  );
}

function CancelRequest({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const r = ov.requests.find((x) => x.id === id) ?? ov.plans.map((p) => p.openMore).find((x) => x?.id === id);
  if (!r) return <Gone back="coaches" />;
  const more = r.kind === 'more' && r.planId;
  const back = more ? `coaches-plan-${r.planId}` : `coaches-req-${r.id}`;
  const coach = coachFirst(r.coach);
  return (
    <Confirm
      back={back}
      testId="coach-cancel"
      behind={<Title eyebrow={more ? f('coachOf', { name: firstName(r.playerName) }) : f('sentTitle', { coach })} title="" />}
      title={f('cancelTitle')}
      text={f('cancelSub', { coach })}
      confirm={f('cancelRequest')}
      keep={f('keepRequest')}
      onConfirm={(run) =>
        void run(
          () => social.cancelRequest(r.id),
          () => {
            toast(f('cancelled'));
            navigate(more ? `coaches-plan-${r.planId}` : 'coaches');
          },
        )
      }
    />
  );
}

function Agreed({ ov, planId }: { ov: FamilyOverview; planId: string }) {
  const { f, lang } = useC();
  const plan = ov.plans.find((p) => p.id === planId);
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const self = isSelf();
  const name = self ? meFirst() : firstName(plan.playerName);
  return (
    <BandDone
      testId="coach-agreed"
      title={f('agreedTitle', { coach })}
      sub={self ? undefined : f('agreedTold', { coach, name })}
      rows={[
        ...(self ? [] : [{ label: f('player'), value: plan.playerName }]),
        { label: f('coachLabel'), value: plan.coach.name },
        ...(plan.sessions ? [{ label: f('sessionsShort'), value: String(plan.sessions) }] : []),
        ...(plan.minutes ? [{ label: lengthLabel(f), value: f('lengthEach', { n: plan.minutes }) }] : []),
        ...(plan.startDate ? [{ label: f('firstSession'), value: short(lang, plan.startDate) }] : []),
      ]}
      after={<p style={{ margin: '16px 24px 0', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{f('eachLogged', { coach, name })}</p>}
    >
      <Lime onClick={() => navigate('dashboard')} testId="agreed-home">
        {f('goHome')}
      </Lime>
      <button type="button" style={limeLink} onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="agreed-goal">
        {f('setGoalFor')}
        <Icon d={P.next} size={20} sw={2.4} style={{ transform: isFa() ? 'scaleX(-1)' : undefined }} />
      </button>
    </BandDone>
  );
}

function PlanView({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f } = useC();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const plan = ov.plans.find((p) => p.id === id);
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const child = firstName(plan.playerName);
  const self = isSelf();
  const more = plan.openMore;
  const allUsed = plan.sessions !== null && plan.used >= plan.sessions;
  const setBy = plan.goal?.setBy ? f('setByName', { name: firstName(plan.goal.setBy), coach }) : undefined;
  return (
    <CScreen testId="coach-plan" active="parent">
      <Back to="coaches" />
      <PlanHead eyebrow={self ? f('coach') : f('coachOf', { name: child })} name={plan.coach.name} />
      <Counter plan={plan}>
        {!more && allUsed && (
          <div data-testid="all-used">
            <p style={{ margin: '12px 0 0', fontSize: 16, lineHeight: 1.45 }}>{self ? f('moreSub', { coach }) : f('keepTraining', { name: child, coach })}</p>
            <div style={{ marginTop: 14 }}>
              <Primary onClick={() => navigate(`coaches-more-${plan.id}`)} testId="ask-more">
                {f('askMore')}
              </Primary>
            </div>
          </div>
        )}
        {!more && !allUsed && plan.sessions !== null && (
          <div style={{ marginTop: 14 }}>
            <Outline onClick={() => navigate(`coaches-more-${plan.id}`)} testId="ask-more">
              {f('askMore')}
            </Outline>
          </div>
        )}
        {more?.status === 'pending' && (
          <div
            style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, background: 'var(--tp-pending)' }}
            data-testid="more-pending"
          >
            <span style={{ fontSize: 15, fontWeight: 700 }}>{f('moreOpen', { n: more.sessions })}</span>
            <button type="button" style={{ ...inkLink, padding: '6px 2px', fontSize: 15 }} onClick={() => navigate(`coaches-cancel-${more.id}`)} data-testid="more-cancel">
              {f('cancel')}
            </button>
          </div>
        )}
      </Counter>
      {more?.status === 'countered' && more.counter && (
        <section
          aria-labelledby="ctr-h"
          style={{ margin: '16px 24px 0', padding: 18, border: '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}
          data-testid="more-countered"
        >
          <h2 id="ctr-h" style={{ margin: 0, fontFamily: S.display, fontSize: 24, lineHeight: 1.15, fontWeight: 800 }}>
            {f('moreCountered', { coach, n: more.counter.sessions, asked: more.sessions })}
          </h2>
          <p style={{ margin: '8px 0 0', fontSize: 16 }}>{f('nothingChanges')}</p>
          <dl style={{ margin: '14px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 12px', fontSize: 16 }}>
            <dt style={{ color: 'var(--tp-muted)' }}>{f('moreSessionsLabel')}</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>
              {more.counter.sessions !== more.sessions && <s style={{ color: 'var(--tp-muted)', fontWeight: 400 }}>{more.sessions}</s>} {more.counter.sessions !== more.sessions && '→ '}
              {more.counter.sessions}
            </dd>
            <dt style={{ color: 'var(--tp-muted)' }}>{lengthLabel(f)}</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>{f('min', { n: more.counter.minutes })}</dd>
          </dl>
          {more.counter.note && (
            <p style={{ margin: '14px 0 0', padding: 12, borderRadius: 10, background: 'var(--tp-bg)', fontSize: 15, lineHeight: 1.45, overflowWrap: 'anywhere' }} data-testid="coach-note">
              <strong>{coach}:</strong> {more.counter.note}
            </p>
          )}
          {error && <ErrorLine style={{ margin: '12px 0 0' }}>{error}</ErrorLine>}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button
              type="button"
              style={accentSmall}
              disabled={busy}
              onClick={() =>
                void run(
                  () => social.answerRequest(more.id, 'accept'),
                  () => undefined,
                )
              }
              data-testid="more-accept"
            >
              {f('accept')}
            </button>
            <button
              type="button"
              style={outlineSmall}
              disabled={busy}
              onClick={() =>
                void run(
                  () => social.answerRequest(more.id, 'decline'),
                  () => undefined,
                )
              }
              data-testid="more-decline"
            >
              {f('decline')}
            </button>
          </div>
        </section>
      )}
      {plan.goal ? (
        <section aria-labelledby="goal-h" style={{ padding: '24px 24px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
            <h2 id="goal-h" style={{ ...h2s, margin: 0 }}>
              {f('goalFor')}
            </h2>
            <button type="button" style={{ ...inkLink, padding: '8px 2px' }} onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="edit-goal">
              {f('change')}
            </button>
          </div>
          <GoalCard plan={plan} setBy={setBy} />
        </section>
      ) : (
        !allUsed && (
          <div style={{ padding: '16px 24px 0' }}>
            <button type="button" style={{ ...inkLink, padding: '8px 2px' }} onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="set-goal">
              {f('setGoalFor')}
            </button>
          </div>
        )
      )}
      <History plan={plan} coach={coach} collapsed={allUsed && !more} />
      <Grow />
      <div style={{ padding: '16px 24px 28px' }}>
        <button type="button" style={redLink} onClick={() => navigate(`coaches-remove-${plan.id}`)} data-testid="remove-coach">
          {self ? f('removeBtn', { coach }) : f('removeCoach', { coach, name: child })}
        </button>
      </div>
    </CScreen>
  );
}

function MoreForm({ ov, planId }: { ov: FamilyOverview; planId: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === planId);
  const [sessions, setSessions] = useState(10);
  const [minutes, setMinutes] = useState<Minutes>(plan?.minutes ?? 60);
  const [note, setNote] = useState('');
  const { busy, error, run } = useRun();
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const self = isSelf();
  return (
    <CScreen testId="coach-more" active="parent">
      <Back to={`coaches-plan-${plan.id}`} />
      <Title eyebrow={self ? plan.coach.name : f('withCoach', { name: firstName(plan.playerName), coach })} title={f('moreTitle')} lead={f('moreSub', { coach })} />
      <form
        style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          void run(
            () => social.moreSessions(plan.id, sessions, minutes, note.trim()),
            () => {
              toast(f('moreSent', { coach }));
              navigate(`coaches-plan-${plan.id}`);
            },
          );
        }}
      >
        <Stepper label={f('howMany')} hint={self ? f('sessionsHint', { coach }) : f('addedToPlan', { name: firstName(plan.playerName), coach })} value={sessions} set={setSessions} />
        <LengthPick value={minutes} set={setMinutes} />
        <TextArea id="more-note" label={f('noteTo', { name: coach })} value={note} set={setNote} pad="20px 24px 0" />
        {error && <ErrorLine>{error}</ErrorLine>}
        <Grow />
        <Foot>
          <Primary type="submit" disabled={busy} testId="more-send">
            {busy ? '…' : f('sendTo', { name: coach })}
          </Primary>
        </Foot>
      </form>
    </CScreen>
  );
}

function GoalForm({ ov, planId }: { ov: FamilyOverview; planId: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === planId);
  const [areas, setAreas] = useState<string[]>(plan?.goal?.areas ?? []);
  const [target, setTarget] = useState(plan?.goal?.target ?? '');
  const [note, setNote] = useState(plan?.goal?.note ?? '');
  const { busy, error, run } = useRun();
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const self = isSelf();
  const name = self ? meFirst() : firstName(plan.playerName);
  const ok = areas.length > 0 || !!target.trim() || !!note.trim();
  const eyebrow = plan.sessions
    ? f('goalEyebrow', { name: self ? plan.coach.name : name, n: plan.sessions, coach }).replace(/^(.+?) · (\d+) sessions with \1$/, '$2 sessions with $1')
    : self
      ? plan.coach.name
      : f('coachOf', { name });
  return (
    <CScreen testId="coach-goal" active="parent">
      <Back to={`coaches-plan-${plan.id}`} />
      <Title eyebrow={eyebrow} title={f('goalTitle')} lead={f('goalSub', { coach })} />
      <form
        style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          void run(
            () => social.setGoal(plan.id, areas, target.trim(), note.trim()),
            () => {
              toast(f('goalSaved', { coach }));
              navigate(`coaches-plan-${plan.id}`);
            },
          );
        }}
      >
        <div style={{ padding: '24px 24px 0' }}>
          <fieldset style={fs}>
            <legend style={{ padding: 0, margin: '0 0 4px', fontSize: 16, fontWeight: 700 }}>{f('workOn', { name })}</legend>
            <p style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--tp-muted)' }}>{f('upTo3')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {AREAS.map((a) => {
                const on = areas.includes(a);
                const off = !on && areas.length >= 3;
                return (
                  <label key={a} className="chip" style={off ? { opacity: 0.45, cursor: 'default' } : undefined} data-testid={`area-${a}`}>
                    <input type="checkbox" checked={on} disabled={off} onChange={() => setAreas(on ? areas.filter((x) => x !== a) : [...areas, a])} />
                    {on && <Icon d={P.check} size={18} sw={3} />}
                    {f(`a_${a}` as CoachKey)}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>
        <Field id="goal-target" label={f('target')} hint={f('targetHint')}>
          <input id="goal-target" type="text" value={target} maxLength={80} aria-describedby="goal-target-hint" onChange={(e) => setTarget(e.target.value)} style={S.input56} />
        </Field>
        <TextArea id="goal-note" label={f('anythingElse', { coach })} value={note} set={setNote} />
        {error && <ErrorLine>{error}</ErrorLine>}
        <Grow />
        <Foot>
          <Primary type="submit" disabled={!ok || busy} testId="goal-save">
            {busy ? '…' : f('shareWith', { coach })}
          </Primary>
          <button type="button" style={centerLink} onClick={() => navigate(`coaches-plan-${plan.id}`)} data-testid="goal-skip">
            {f('notNow')}
          </button>
        </Foot>
      </form>
    </CScreen>
  );
}

function RemoveCoach({ ov, planId }: { ov: FamilyOverview; planId: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === planId);
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const self = isSelf();
  const name = self ? meFirst() : firstName(plan.playerName);
  return (
    <Confirm
      back={`coaches-plan-${plan.id}`}
      testId="coach-remove"
      behind={<Title eyebrow={self ? f('coach') : f('coachOf', { name })} title="" />}
      title={f('removeTitle', { coach, name })}
      text={f('removeText', { coach, name })}
      lines={[plan.sessions !== null && plan.sessions > plan.used ? f('removeUsed', { used: plan.used, total: plan.sessions, left: plan.sessions - plan.used }) : '', f('removeKeep', { name })]}
      confirm={f('removeBtn', { coach })}
      onConfirm={(run) =>
        void run(
          () => social.endPlan(plan.id),
          () => {
            toast(f('removed', { coach }));
            navigate('coaches');
          },
        )
      }
    />
  );
}

export function CoachesPage({ param }: { param: string }) {
  const { f } = useC();
  const ov = useCoaching(param);
  if (param === 'find') return <Find />;
  const [, kind, rest = ''] = /^([a-z]+)(?:-(.+))?$/.exec(param) ?? [];
  if (kind === 'c')
    return (
      <Fragment key={param}>
        <Profile username={rest} />
      </Fragment>
    );
  if (kind === 'request')
    return (
      <Fragment key={param}>
        <RequestForm username={rest} />
      </Fragment>
    );
  if (ov === undefined) return <Loading />;
  if (!ov || ov.side !== 'family')
    return (
      <CScreen testId="coaches-wrong-side" nav={false}>
        <Back to="dashboard" />
        <p style={{ margin: '32px 24px', fontSize: 17, color: 'var(--tp-muted)' }}>{f('wrongSide')}</p>
      </CScreen>
    );
  let page: ReactNode;
  switch (kind) {
    case 'sent':
      page = <Sent ov={ov} id={rest} />;
      break;
    case 'req':
      page = <RequestView ov={ov} id={rest} />;
      break;
    case 'cancel':
      page = <CancelRequest ov={ov} id={rest} />;
      break;
    case 'agreed':
      page = <Agreed ov={ov} planId={rest} />;
      break;
    case 'plan':
      page = <PlanView ov={ov} id={rest} />;
      break;
    case 'more':
      page = <MoreForm ov={ov} planId={rest} />;
      break;
    case 'goal':
      page = <GoalForm ov={ov} planId={rest} />;
      break;
    case 'remove':
      page = <RemoveCoach ov={ov} planId={rest} />;
      break;
    default:
      page = <MyCoaches ov={ov} />;
  }
  // Each screen is its own tree (a button is never reused as the next screen's submit button).
  return <Fragment key={param}>{page}</Fragment>;
}

/* ═════════ coach side ═════════ */
type CoachOverview = Extract<CoachingOverview, { side: 'coach' }>;

const ageOf = (birthYear: number | null) => (birthYear ? new Date().getFullYear() - birthYear : null);
/** "Junior · U14" or "Adult". */
function groupOf(f: ReturnType<typeof coachText>, birthYear: number | null, byPlayer: boolean) {
  const age = ageOf(birthYear);
  if (age !== null && age < 18) return `${f('junior')} · ${f('ageGroup', { n: Math.max(8, Math.ceil((age + 1) / 2) * 2) })}`;
  if (age === null && !byPlayer) return f('junior');
  return f('adultShort');
}
/** Whom the coach answers: the parent who asked, or the player. */
const askerName = (r: CoachRequest) => firstName(r.byPlayer ? r.playerName : (r.requestedByName ?? r.playerName));

function RequestCard({ r, plan }: { r: CoachRequest; plan?: CoachPlan }) {
  const { f, lang } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const ago = agoDays(r.createdAt);
  const when = ago === 0 ? f('today') : f('daysAgo', { n: ago });
  const sub =
    r.kind === 'more'
      ? [f('yourPlayer'), plan && plan.sessions !== null ? f('usedOf', { used: plan.used, total: plan.sessions }) : '', r.byPlayer ? '' : f('fromName', { name: r.requestedByName ?? '' })]
          .filter(Boolean)
          .join(' · ')
      : r.byPlayer
        ? `${f('adult')} · ${when}`
        : `${f('junior')} · ${f('fromParent', { name: r.requestedByName ?? '' })}`;
  const chips = r.kind === 'more' ? [f('plusN', { n: r.sessions }), f('min', { n: r.minutes })] : askedChips(f, lang, r);
  return (
    <li
      style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16, border: '2px solid var(--tp-field)', borderRadius: 16, background: 'var(--tp-surface)' }}
      data-testid="coach-request-card"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar name={r.playerName} size={48} fontSize={21} bg={r.kind === 'more' ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={r.kind === 'more' ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{r.playerName}</p>
          <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--tp-muted)' }}>{sub}</p>
        </div>
      </div>
      {r.kind === 'more' && <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{f('asksMore')}</p>}
      {r.note && (
        <p style={{ margin: 0, padding: 12, borderRadius: 10, background: 'var(--tp-bg)', fontSize: 15, lineHeight: 1.45, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }} data-testid="coach-note">
          {r.note}
        </p>
      )}
      <Chips items={chips} testId="request-summary" />
      {error && <ErrorLine style={{ margin: 0 }}>{error}</ErrorLine>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          style={accentSmall}
          disabled={busy}
          aria-label={`${f('accept')} ${r.playerName}`}
          onClick={() =>
            void run(
              () => social.answerRequest(r.id, 'accept'),
              () => toast(f('acceptedToast', { name: firstName(r.playerName) })),
            )
          }
          data-testid="request-accept"
        >
          {busy ? '…' : f('accept')}
        </button>
        <button type="button" style={outlineSmall} onClick={() => navigate(`coaching-counter-${r.id}`)} data-testid="request-counter">
          {f('suggestChanges')}
        </button>
      </div>
      <div style={{ textAlign: 'center' }}>
        <button
          type="button"
          style={{ ...inkLink, padding: '0 12px', minHeight: 44 }}
          aria-label={`${f('decline')} ${r.playerName}`}
          onClick={() => navigate(`coaching-decline-${r.id}`)}
          data-testid="request-decline"
        >
          {f('decline')}
        </button>
      </div>
    </li>
  );
}

function Requests({ ov }: { ov: CoachOverview }) {
  const { f, lang } = useC();
  const open = ov.requests.filter((r) => r.status === 'pending');
  const rest = ov.requests.filter((r) => r.status !== 'pending');
  return (
    <CScreen testId="coaching-page" nav="coach">
      <Back to="dashboard" />
      <Title eyebrow={f('coach')} title={f('requests')} lead={f('requestsSub')} />
      {open.length === 0 && (
        <p style={{ margin: '20px 24px 0', fontSize: 16, color: 'var(--tp-muted)' }} data-testid="no-requests">
          {f('noRequests')}
        </p>
      )}
      {open.length > 0 && (
        <ul aria-label={f('requests')} style={{ listStyle: 'none', margin: 0, padding: '20px 24px 0', display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="open-requests">
          {open.map((r) => (
            <RequestCard key={r.id} r={r} plan={r.planId ? ov.plans.find((p) => p.id === r.planId) : undefined} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <>
          <h2 style={{ ...h2s, margin: '24px 24px 10px' }}>{f('answered')}</h2>
          <ul style={{ ...cardLine, listStyle: 'none', margin: '0 24px', padding: 0 }} data-testid="answered-requests">
            {rest.map((r, i) => (
              <li
                key={r.id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--tp-line)' : 0 }}
                data-testid={`answered-${r.status}`}
              >
                <span style={{ fontSize: 16, fontWeight: 700 }}>{r.playerName}</span>
                <span style={{ fontSize: 15, color: 'var(--tp-muted)', textAlign: 'end' }}>
                  {r.status === 'countered' ? f('st_countered') : `${f(`st_${r.status}` as CoachKey)} · ${short(lang, r.respondedAt ?? r.createdAt)}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Grow />
      <Foot>
        {open.length > 0 ? (
          <Outline onClick={() => navigate('coaching-invite')} testId="coaching-invite">
            {f('invitePlayers')}
          </Outline>
        ) : (
          <Primary onClick={() => navigate('coaching-invite')} testId="coaching-invite">
            {f('invitePlayers')}
          </Primary>
        )}
        <button type="button" style={centerLink} onClick={() => navigate('coaching-players')} data-testid="coaching-players">
          {f('myPlayers')} ({ov.plans.length})
        </button>
      </Foot>
    </CScreen>
  );
}

function CounterForm({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f, lang } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const r = ov.requests.find((x) => x.id === id && x.status === 'pending');
  const [sessions, setSessions] = useState(r?.sessions ?? 10);
  const [minutes, setMinutes] = useState<Minutes>(r?.minutes ?? 60);
  const [start, setStart] = useState(r?.startDate ?? '');
  const [note, setNote] = useState('');
  const { busy, error, run } = useRun();
  if (!r) return <Gone back="coaching" nav="coach" />;
  const asker = askerName(r);
  const today = localToday();
  return (
    <CScreen testId="coaching-counter" nav="coach">
      <Back to="coaching" />
      <Title
        eyebrow={r.byPlayer ? r.playerName : `${r.playerName} · ${f('fromParent', { name: r.requestedByName ?? '' }).replace(/ parent /, ' ')}`}
        title={f('counterTitleCoach')}
        lead={f('counterSubCoach', { name: asker })}
      />
      <div style={{ margin: '20px 24px 0', padding: '14px 16px', borderRadius: 14, background: 'var(--tp-chip)' }}>
        <p style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>{f('theyAskedFor')}</p>
        <p style={{ margin: 0, fontSize: 16 }}>{(r.kind === 'more' ? [f('plusN', { n: r.sessions }), f('min', { n: r.minutes })] : askedChips(f, lang, r)).join(' · ')}</p>
      </div>
      <form
        style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          void run(
            () => social.answerRequest(r.id, 'counter', { sessions, minutes, start: r.kind === 'more' ? null : start || null }, note.trim()),
            () => {
              toast(f('sentToast', { name: asker }));
              navigate('coaching');
            },
          );
        }}
      >
        <Stepper label={r.kind === 'more' ? f('howMany') : f('sessions')} hint={f('noExpire')} value={sessions} set={setSessions} />
        <LengthPick value={minutes} set={setMinutes} />
        {r.kind === 'new' && <DateField id="counter-start" label={f('startDate')} value={start} set={setStart} min={shiftDay(today, -1)} max={shiftDay(today, 365)} />}
        <TextArea id="counter-note" label={f('noteTo', { name: asker })} value={note} set={setNote} />
        {error && <ErrorLine>{error}</ErrorLine>}
        <Grow />
        <Foot>
          <Primary type="submit" disabled={busy} testId="counter-send">
            {busy ? '…' : f('sendTo', { name: asker })}
          </Primary>
        </Foot>
      </form>
    </CScreen>
  );
}

function DeclineRequest({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const [note, setNote] = useState('');
  const r = ov.requests.find((x) => x.id === id && x.status === 'pending');
  if (!r) return <Gone back="coaching" nav="coach" />;
  const asker = askerName(r);
  const player = firstName(r.playerName);
  return (
    <Confirm
      back="coaching"
      nav="coach"
      testId="coaching-decline"
      behind={<Title eyebrow={f('coach')} title={f('requests')} />}
      title={f('declineTitle', { name: player })}
      text={r.byPlayer ? f('declineSubSelf', { name: asker }) : f('declineSub', { name: asker, player })}
      confirm={f('declineBtn')}
      onConfirm={(run) =>
        void run(
          () => social.answerRequest(r.id, 'decline', undefined, note.trim()),
          () => {
            toast(f('declinedToast'));
            navigate('coaching');
          },
        )
      }
    >
      <div style={{ marginTop: 18 }}>
        <label htmlFor="decline-note" style={{ ...S.label16 }}>
          {f('declineNote', { name: asker })}
        </label>
        <textarea id="decline-note" rows={3} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={area} />
      </div>
    </Confirm>
  );
}

function Players({ ov }: { ov: CoachOverview }) {
  const { f } = useC();
  const inv = ov.invite;
  // Finding a player by name, players without an account, connection requests (the older way in).
  const [people, setPeople] = useState(false);
  return (
    <CScreen testId="coaching-players-page" nav="coach">
      <Back to="coaching" />
      <Title eyebrow={f('coach')} title={f('myPlayers')} />
      <h2 style={{ ...h2s, margin: '20px 24px 10px' }}>{f('playersN', { n: ov.plans.length })}</h2>
      {ov.plans.length === 0 && <p style={{ margin: '0 24px', fontSize: 16, color: 'var(--tp-muted)' }}>{f('noPlayers')}</p>}
      <ul style={listUl} data-testid="coach-players">
        {ov.plans.map((p) => (
          <ListRow
            key={p.id}
            lime
            name={p.playerName}
            sub={[groupOf(f, p.birthYear, false), p.sessions === null ? f('logged', { n: p.used }) : f('usedOf', { used: p.used, total: p.sessions })].join(' · ')}
            onClick={() => navigate(`coaching-player-${p.id}`)}
            testId={`coach-player-${p.id}`}
          />
        ))}
      </ul>
      {inv && (
        <>
          <h2 style={{ ...h2s, margin: '24px 24px 10px' }}>{f('inviteLinkH')}</h2>
          <ul style={listUl}>
            <ListRow name={f('yourLink')} icon={P.link} sub={f('expiresIn', { n: daysLeft(inv.expiresAt) })} onClick={() => navigate('coaching-invite')} testId="players-link" />
          </ul>
        </>
      )}
      <ul style={{ ...listUl, marginTop: 12 }}>
        <ListRow name={f('findByName')} icon={P.search} sub={f('findByNameSub')} onClick={() => setPeople(true)} testId="open-people" />
      </ul>
      {people && (
        <div className="nodk">
          <PlayersModal open onClose={() => setPeople(false)} />
        </div>
      )}
      <Grow />
      <Foot>
        <Primary onClick={() => navigate('coaching-invite')} testId="players-invite">
          {f('invitePlayers')}
        </Primary>
      </Foot>
    </CScreen>
  );
}

function PlayerPlan({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const { toast, state, dispatch, lang } = useStore();
  const social = getSocial()!;
  const today = localToday();
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<SessionStatus>('held');
  const [note, setNote] = useState('');
  const { busy, error, run } = useRun();
  const plan = ov.plans.find((p) => p.id === id);
  if (!plan) return <Gone back="coaching-players" nav="coach" />;
  const full = plan.sessions !== null && plan.used >= plan.sessions && status !== 'cancelled';
  return (
    <CScreen testId="coaching-player" nav="coach">
      <Back to="coaching-players" />
      <PlanHead eyebrow={plan.sessions ? f('planN', { n: plan.sessions }) : f('myPlayers')} name={plan.playerName} lime />
      <Counter plan={plan} />
      {plan.goal && (
        <section style={{ padding: '24px 24px 0' }}>
          <h2 style={h2s}>{f('goalFromFamily')}</h2>
          <GoalCard plan={plan} />
        </section>
      )}
      {/* This player's planner and progress: the coach works on one player at a time from here. */}
      <ul style={{ ...listUl, marginTop: 24 }}>
        <ListRow
          name={f('planSessions')}
          icon={P.calendar}
          sub={(() => {
            const next = state.plans
              .filter((x) => x.playerId === plan.playerId)
              .flatMap((x) => x.sessions)
              .filter((x) => x.status === 'planned' && x.date >= today)
              .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'))[0];
            return next ? f('planNext', { when: formatDate(lang, next.date, { weekday: 'short', day: 'numeric', month: 'short' }) + (next.time ? ` · ${next.time}` : '') }) : f('planNone');
          })()}
          onClick={() => {
            dispatch({ type: 'setActivePlayer', id: plan.playerId });
            navigate('planner');
          }}
          testId="player-planner"
        />
        <ListRow
          name={f('seeProgress')}
          icon={P.chart}
          sub={f('progressSub', { name: firstName(plan.playerName) })}
          onClick={() => {
            dispatch({ type: 'setActivePlayer', id: plan.playerId });
            navigate('progress');
          }}
          testId="player-progress"
        />
      </ul>
      <form
        style={{ margin: '24px 24px 0', padding: '0 0 20px', border: '2px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || full) return;
          void run(
            () => social.logSession(plan.id, date, status, note.trim()),
            () => {
              toast(f('loggedToast'));
              setNote('');
            },
          );
        }}
        data-testid="log-form"
      >
        <h2 style={{ ...S.h2, padding: '18px 16px 0' }}>{f('logSession')}</h2>
        <Field id="log-date" label={f('date')} pad="16px 16px 0">
          <input id="log-date" type="date" value={date} min={shiftDay(today, -60)} max={shiftDay(today, 1)} onChange={(e) => setDate(e.target.value)} style={S.input56} />
        </Field>
        <div style={{ padding: '20px 16px 0' }}>
          <fieldset style={fs}>
            <legend style={{ padding: 0, margin: '0 0 8px', fontSize: 16, fontWeight: 700 }}>{f('whatHappened')}</legend>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['held', 'no_show', 'cancelled'] as SessionStatus[]).map((s) => (
                <label key={s} className="opt opt-box" style={{ fontSize: 15, padding: '0 6px', textAlign: 'center' }} data-testid={`log-status-${s}`}>
                  <input type="radio" name="st" checked={status === s} onChange={() => setStatus(s)} />
                  {s === 'held' ? f('held') : s === 'no_show' ? f('noShow') : f('cancelledS')}
                </label>
              ))}
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 14, color: 'var(--tp-muted)' }}>{status === 'cancelled' ? f('notCounted') : f('counted')}</p>
          </fieldset>
        </div>
        <Field id="log-note" label={f('note')} pad="20px 16px 0">
          <input id="log-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} style={S.input56} />
        </Field>
        {full && (
          <p style={{ margin: '16px 16px 0', padding: 12, borderRadius: 12, background: 'var(--tp-pending)', fontSize: 15, fontWeight: 700 }} data-testid="log-full">
            {f('e_no_sessions_left')}
          </p>
        )}
        {error && <ErrorLine style={{ margin: '16px 16px 0' }}>{error}</ErrorLine>}
        <div style={{ padding: '20px 16px 0' }}>
          <Primary type="submit" disabled={busy || full || !date} testId="log-save">
            {busy ? '…' : f('logBtn')}
          </Primary>
        </div>
      </form>
      <History plan={plan} coach={coachFirst(plan.coach)} />
      <Grow />
      <div style={{ padding: '16px 24px 28px' }}>
        <button type="button" style={redLink} onClick={() => navigate(`coaching-stop-${plan.id}`)} data-testid="stop-coaching">
          {f('stopCoaching', { name: firstName(plan.playerName) })}
        </button>
      </div>
    </CScreen>
  );
}

function StopCoaching({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === id);
  if (!plan) return <Gone back="coaching-players" nav="coach" />;
  const name = firstName(plan.playerName);
  // Who is told: the parent who asked (from the request), else the player.
  const req = ov.requests.find((r) => r.planId === plan.id && r.kind === 'new');
  const family = req && !req.byPlayer && req.requestedByName ? firstName(req.requestedByName) : '';
  return (
    <Confirm
      back={`coaching-player-${plan.id}`}
      nav="coach"
      testId="coaching-stop"
      behind={<PlanHead eyebrow={plan.sessions ? f('planN', { n: plan.sessions }) : f('myPlayers')} name={plan.playerName} lime />}
      title={f('stopTitle', { name })}
      text={f('stopText2', { name })}
      lines={[
        plan.sessions !== null && plan.sessions > plan.used ? f('stopUsed', { used: plan.used, total: plan.sessions, left: plan.sessions - plan.used }) : '',
        family ? f('stopFamily', { name: family, player: name }) : f('stopFamilySelf'),
      ]}
      confirm={f('stopBtn')}
      onConfirm={(run) =>
        void run(
          () => social.endPlan(plan.id),
          () => navigate('coaching-players'),
        )
      }
    />
  );
}

/** The invite link drawn as a QR code (dark modules as one path, with the quiet zone). */
function QrCode({ text, label }: { text: string; label: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  if (!m) return null;
  const n = m.length + 8;
  let d = '';
  m.forEach((row, r) => row.forEach((on, c) => on && (d += `M${c + 4} ${r + 4}h1v1h-1z`)));
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={196} height={196} role="img" aria-label={label} shapeRendering="crispEdges" data-testid="invite-qr" data-size={m.length}>
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#0B1B2E" />
    </svg>
  );
}

function CoachInvite({ ov }: { ov: CoachOverview }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const [copied, setCopied] = useState(false);
  const inv = ov.invite;
  const url = inv ? link(`cinvite-${inv.token}`) : '';
  const make = () =>
    void run(
      () => social.coachNewInvite(),
      () => setCopied(false),
    );
  const copy = () =>
    void navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        toast(f('copied'));
      })
      .catch(() => toast(f('e_failed'), 'error'));
  // Share sheet where the phone has one, otherwise the link is copied.
  const share = () => (typeof navigator.share === 'function' ? void navigator.share({ text: f('shareText', { link: url }) }).catch(() => undefined) : copy());
  return (
    <CScreen testId="coaching-invite-page" nav="coach">
      <Back to="coaching" />
      <Title eyebrow={f('coach')} title={f('inviteTitle')} lead={f('inviteSub')} />
      {!inv ? (
        <>
          <p style={{ margin: '20px 24px 0', fontSize: 16, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{f('noLink')}</p>
          {error && <ErrorLine>{error}</ErrorLine>}
          <div style={{ padding: '20px 24px 0' }}>
            <Primary disabled={busy} onClick={make} testId="cinvite-make">
              {busy ? '…' : f('makeLink')}
            </Primary>
          </div>
        </>
      ) : (
        <>
          <section
            aria-labelledby="qr-h"
            style={{
              margin: '20px 24px 0',
              padding: 20,
              border: '2px solid var(--tp-ink)',
              borderRadius: 16,
              background: 'var(--tp-surface)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              textAlign: 'center',
            }}
          >
            <h2 id="qr-h" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
              {f('scan')}
            </h2>
            <QrCode text={url} label={f('qrAlt')} />
            <p style={{ margin: 0, fontSize: 14, color: 'var(--tp-muted)' }}>{f('scanSub', { n: daysLeft(inv.expiresAt) })}</p>
          </section>
          <p className="sr" dir="ltr" data-testid="cinvite-link">
            {url}
          </p>
          {error && <ErrorLine>{error}</ErrorLine>}
          <div style={{ padding: '12px 24px 0', display: 'flex', gap: 8 }}>
            <Primary onClick={share} testId="cinvite-share" style={{ height: 52, fontSize: 17, gap: 8 }}>
              <Icon d={SHARE} size={20} />
              {f('shareLink')}
            </Primary>
            <Outline onClick={copy} testId="cinvite-copy" style={{ background: 'transparent', gap: 8 }}>
              <Icon d={P.link} size={20} />
              {copied ? f('copied') : f('copyLink')}
            </Outline>
          </div>
          <p style={{ margin: '24px 24px 0', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
            <button type="button" style={inkLink} onClick={() => navigate('coaching-players')} data-testid="cinvite-players">
              {f('seeMyPlayers')}
            </button>
            <button type="button" style={{ ...inkLink, color: 'var(--tp-muted)', fontWeight: 400 }} disabled={busy} onClick={make} data-testid="cinvite-new">
              {f('newLink')}
            </button>
          </p>
        </>
      )}
      <Grow />
    </CScreen>
  );
}
const SHARE = (
  <>
    <path d="M12 15V3M7 8l5-5 5 5" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </>
);

export function CoachingPage({ param }: { param: string }) {
  const { f } = useC();
  const ov = useCoaching(param);
  if (ov === undefined) return <Loading nav="coach" />;
  if (!ov || ov.side !== 'coach')
    return (
      <CScreen testId="coaching-wrong-side" nav={false}>
        <Back to="dashboard" />
        <p style={{ margin: '32px 24px', fontSize: 17, color: 'var(--tp-muted)' }}>{f('wrongSideCoach')}</p>
      </CScreen>
    );
  const [, kind, rest = ''] = /^([a-z]+)(?:-(.+))?$/.exec(param) ?? [];
  let page: ReactNode;
  switch (kind) {
    case 'counter':
      page = <CounterForm ov={ov} id={rest} />;
      break;
    case 'decline':
      page = <DeclineRequest ov={ov} id={rest} />;
      break;
    case 'players':
      page = <Players ov={ov} />;
      break;
    case 'player':
      page = <PlayerPlan ov={ov} id={rest} />;
      break;
    case 'stop':
      page = <StopCoaching ov={ov} id={rest} />;
      break;
    case 'invite':
      page = <CoachInvite ov={ov} />;
      break;
    default:
      page = <Requests ov={ov} />;
  }
  return <Fragment key={param}>{page}</Fragment>;
}

/* ═════════ coach invite link, signed in ═════════ */
export function CoachInvitePage({ token }: { token: string }) {
  const { f, lang } = useC();
  const social = getSocial();
  const ov = useCoaching(token);
  const [info, setInfo] = useState<CoachInviteInfo | null>(null);
  const [step, setStep] = useState<'landing' | 'choose'>('landing');
  const [kids, setKids] = useState<string[] | null>(null);
  const [done, setDone] = useState<string[] | null>(null);
  const { busy, error, run } = useRun();
  useEffect(() => {
    let live = true;
    social
      ?.coachInviteInfo(token)
      .then((r) => live && setInfo(r))
      .catch(() => live && setInfo({ error: 'failed' }));
    return () => {
      live = false;
    };
  }, [social, token]);
  if (!social) return null;
  if (!info || ov === undefined) return <Loading nav={false} />;
  if (!info.ok || !info.coach) return <CoachInviteInvalid testId="cinvite-invalid" onFind={() => navigate('coaches-find')} onBack={() => navigate('dashboard')} />;
  const coach = coachFirst(info.coach);
  if (done) {
    const self = isSelf();
    return (
      <BandDone testId="cinvite-done" big={112} size={46} title={self ? f('inviteDoneTitleMe', { coach }) : f('inviteDoneTitle', { coach, names: names(lang, done) })} sub={f('inviteDoneSub')}>
        <Lime onClick={() => navigate('dashboard')} testId="cinvite-home">
          {f('goHome')}
        </Lime>
        <button type="button" style={limeLink} onClick={() => navigate('coaches')} data-testid="cinvite-see">
          {f('myCoaches')}
        </button>
      </BandDone>
    );
  }
  if (!ov || ov.side !== 'family')
    return (
      <CoachLanding
        testId="cinvite-coach"
        coach={info.coach}
        onAccept={() => undefined}
        onLater={() => navigate('dashboard')}
        busy
        extra={<p style={{ margin: '10px 0 0', padding: 14, borderRadius: 12, background: 'rgba(201,210,222,0.15)', fontSize: 16 }}>{f('notForCoaches')}</p>}
      />
    );
  const self = isSelf();
  const players = ov.players;
  const chosen = kids ?? (players.length === 1 || self ? players.map((p) => p.id) : []);
  const chosenNames = players.filter((p) => chosen.includes(p.id)).map((p) => firstName(p.name));
  const accept = () =>
    void run(
      () => social.coachInviteAccept(token, chosen),
      () => setDone(chosenNames),
    );
  // An adult player accepts for themselves; a parent chooses which children next.
  if (step === 'landing' || self)
    return (
      <>
        <CoachLanding
          testId="cinvite-landing"
          coach={info.coach}
          onAccept={self ? accept : () => setStep('choose')}
          onLater={() => navigate('dashboard')}
          busy={busy}
          accept={self ? f('acceptInvite') : undefined}
        />
        {error && (
          <div className="dk" style={{ position: 'fixed', insetInline: 0, bottom: 150, display: 'flex', justifyContent: 'center' }}>
            <ErrorLine style={{ margin: 0, padding: '10px 14px', borderRadius: 12, background: 'var(--tp-surface)' }}>{error}</ErrorLine>
          </div>
        )}
      </>
    );
  return (
    <Screen testId="cinvite-choose">
      <Top onBack={() => setStep('landing')} />
      <Title eyebrow={f('inviteFromName', { coach: info.coach.name })} title={f('whoTrains', { coach })} lead={f('onlyChosen', { coach })} />
      {players.length > 0 ? (
        <KidPicks
          legend={f('whichChildren')}
          hidden
          chosen={chosen}
          options={players.map((p) => ({ v: p.id, label: p.name }))}
          toggle={(v) => setKids(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])}
          testId="cinvite-child"
        />
      ) : (
        <p style={{ margin: '20px 24px 0', fontSize: 16, color: 'var(--tp-muted)' }}>{f('chooseChild')}</p>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
      <Grow />
      <Footer>
        <Primary disabled={busy || chosen.length === 0} onClick={accept} testId="cinvite-accept">
          {busy ? '…' : chosen.length ? f('acceptFor', { names: names(lang, chosenNames) }) : f('acceptInvite')}
        </Primary>
        <button type="button" style={centerLink} onClick={() => navigate('dashboard')} data-testid="cinvite-not-now">
          {f('notNow')}
        </button>
      </Footer>
    </Screen>
  );
}
