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
 */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { getSocial, loadFamilyEvents, type CoachCard, type CoachHit, type CoachInviteInfo, type CoachPlan, type CoachProfile, type CoachRequest, type CoachingOverview, type Minutes, type SessionStatus } from '../lib/social';
import { AREAS, coachError, coachText, type CoachKey } from '../lib/coachText';
import { firstName } from '../lib/familyText';
import { formatDate } from '../lib/i18n';
import { qrMatrix } from '../lib/qr';
import { cx } from '../components/ui';
import { Alert, Avatar, Back, Head, Page, Row, btnDanger, btnPrimary, btnSecondary, fieldCls, linkDanger } from './Family';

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

function useC() {
  const { lang } = useStore();
  return { f: coachText(lang), lang };
}

/** Runs one change: busy flag, error message, then the overview is fetched again. */
function useRun() {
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

function Loading() {
  const { f } = useC();
  return <p className="mt-8 text-muted">{f('loading')}</p>;
}
function Gone({ back }: { back: string }) {
  const { f } = useC();
  return (
    <Page testId="coach-gone">
      <Back to={back} />
      <p className="mt-4 text-[17px] text-muted">{f('gone')}</p>
    </Page>
  );
}
function Done({ title, sub, children, testId }: { title: string; sub?: ReactNode; children?: ReactNode; testId: string }) {
  return (
    <Page testId={testId}>
      <div className="mt-10 flex flex-col gap-4">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
          ✓
        </span>
        <Head title={title} sub={sub} />
        {children}
      </div>
    </Page>
  );
}

/** A two-column list: what was agreed or asked for. */
function Facts({ rows, testId }: { rows: { label: string; value: ReactNode }[]; testId?: string }) {
  if (!rows.length) return null;
  return (
    <dl className="m-0 mt-4 divide-y divide-line rounded-2xl border-2 border-line bg-surface" data-testid={testId}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-3 px-4 py-3">
          <dt className="text-[15px] text-muted">{r.label}</dt>
          <dd className="m-0 text-end text-[16px] font-bold">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Note({ label, text }: { label: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div className="mt-4 rounded-xl bg-sunken p-3.5" data-testid="coach-note">
      <p className="m-0 text-[14px] font-bold text-muted">{label}</p>
      <p className="m-0 mt-1 whitespace-pre-line text-[16px] leading-normal [overflow-wrap:anywhere]">{text}</p>
    </div>
  );
}

function Tag({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'good' | 'bad' | 'warn' | 'lime' }) {
  const cls = {
    muted: 'bg-sunken text-muted',
    good: 'bg-good-soft text-good',
    bad: 'bg-bad-soft text-bad',
    warn: 'bg-warn-soft text-warn',
    lime: 'bg-lime text-lime-ink',
  }[tone];
  return <span className={cx('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[13px] font-bold', cls)}>{children}</span>;
}

function Stepper({ value, set, label, min = 1, max = 50 }: { value: number; set: (n: number) => void; label: string; min?: number; max?: number }) {
  const { f } = useC();
  const btn = 'grid h-12 w-12 place-items-center rounded-full border-2 border-ink text-[24px] font-bold disabled:opacity-30';
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-bold">{label}</legend>
      <div className="flex items-center gap-4">
        <button type="button" className={btn} onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={f('fewer')} data-testid="sessions-minus">
          −
        </button>
        <output className="num min-w-[3ch] text-center font-display text-[36px]" aria-live="polite" data-testid="sessions-value">
          {value}
        </output>
        <button type="button" className={btn} onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={f('more')} data-testid="sessions-plus">
          +
        </button>
      </div>
    </fieldset>
  );
}

function Pills<T extends string | number>({ label, value, options, onPick, testId }: { label: string; value: T | null; options: { v: T; label: string }[]; onPick: (v: T) => void; testId: string }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-bold">{label}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onPick(o.v)}
            data-testid={`${testId}-${o.v}`}
            className={cx('min-h-11 rounded-full border-2 px-4 text-[15px] font-bold', value === o.v ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface hover:border-accent')}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Choose several (children, goal areas). */
function Picks({ label, hint, chosen, options, toggle, testId, max }: { label: string; hint?: string; chosen: string[]; options: { v: string; label: string }[]; toggle: (v: string) => void; testId: string; max?: number }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-[15px] font-bold">{label}</legend>
      {hint && <p className="m-0 mb-1 text-[14px] text-muted">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = chosen.includes(o.v);
          return (
            <button
              key={o.v}
              type="button"
              aria-pressed={on}
              disabled={!on && max !== undefined && chosen.length >= max}
              onClick={() => toggle(o.v)}
              data-testid={`${testId}-${o.v}`}
              className={cx('min-h-11 rounded-full border-2 px-4 text-[15px] font-bold disabled:opacity-40', on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface hover:border-accent')}
            >
              {on ? '✓ ' : ''}
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function TextArea({ id, label, value, set, max = 300 }: { id: string; label: string; value: string; set: (v: string) => void; max?: number }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[15px] font-bold">{label}</span>
      <textarea id={id} className={cx(fieldCls, 'h-auto min-h-24 py-2.5')} rows={3} value={value} maxLength={max} onChange={(e) => set(e.target.value)} />
    </label>
  );
}

function DateField({ id, label, value, set, min, max }: { id: string; label: string; value: string; set: (v: string) => void; min?: string; max?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[15px] font-bold">{label}</span>
      <input id={id} type="date" className={fieldCls} value={value} min={min} max={max} onChange={(e) => set(e.target.value)} />
    </label>
  );
}

function CoachLine({ c }: { c: Pick<CoachCard, 'club' | 'city' | 'verified'> }) {
  const where = [c.club, c.city].filter(Boolean).join(' · ');
  return where ? <>{where}</> : null;
}

/** The session counter both sides see. */
function Counter({ plan }: { plan: CoachPlan }) {
  const { f, lang } = useC();
  const total = plan.sessions;
  const left = total === null ? null : Math.max(0, total - plan.used);
  const bits = [
    left !== null ? f('left', { n: left }) : f('logged', { n: plan.used }),
    plan.minutes ? f('lengthEach', { n: plan.minutes }) : '',
    plan.startDate ? f('startedOn', { date: short(lang, plan.startDate) }) : '',
  ].filter(Boolean);
  return (
    <div className="mt-4 rounded-2xl border-2 border-line bg-surface p-4" data-testid="session-counter">
      <p className="m-0 text-[15px] font-bold text-muted">{f('sessions')}</p>
      {total === null ? (
        <p className="m-0 mt-1 font-display text-[28px] leading-tight" data-testid="counter-used">
          {f('noCount')}
        </p>
      ) : (
        <>
          <p className="m-0 mt-1 font-display text-[30px] leading-tight" data-testid="counter-used">
            {left === 0 ? f('allUsed', { n: total }) : f('usedOf', { used: plan.used, total })}
          </p>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (plan.used / Math.max(1, total)) * 100)}%` }} />
          </div>
        </>
      )}
      <p className="m-0 mt-2 text-[15px] text-muted" data-testid="counter-sub">
        {bits.join(' · ')}
      </p>
    </div>
  );
}

function History({ plan, coach }: { plan: CoachPlan; coach: string }) {
  const { f, lang } = useC();
  const n = plan.history.length;
  const label: Record<SessionStatus, string> = { held: f('held'), no_show: f('noShow'), cancelled: f('cancelledS') };
  return (
    <>
      <h2 className="mb-2.5 mt-7 text-[16px] font-bold">{f('history')}</h2>
      {n === 0 ? (
        <p className="m-0 text-[16px] text-muted">{plan.sessions === null ? f('noSessionsYet', { coach }) : f('noHistory')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="session-history">
          {plan.history.map((s, i) => (
            <li key={s.id} className="flex items-center gap-3 rounded-[14px] border-2 border-line bg-surface px-4 py-3" data-testid={`session-${s.status}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-bold">
                  {f('sessionN', { n: n - i })} · {short(lang, s.date)}
                </span>
                {s.note && <span className="block text-[14px] text-muted [overflow-wrap:anywhere]">{s.note}</span>}
              </span>
              <span className="flex flex-col items-end gap-1">
                <Tag tone={s.status === 'held' ? 'good' : s.status === 'no_show' ? 'warn' : 'muted'}>{label[s.status]}</Tag>
                <span className="text-[13px] text-muted">{s.status === 'cancelled' ? f('notCounted') : f('counted')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function GoalView({ plan }: { plan: CoachPlan }) {
  const { f } = useC();
  const g = plan.goal;
  if (!g) return null;
  return (
    <div className="mt-3 rounded-2xl border-2 border-line bg-surface p-4" data-testid="goal-view">
      {g.areas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {g.areas.map((a) => (
            <Tag key={a} tone="lime">
              {f(`a_${a}` as CoachKey)}
            </Tag>
          ))}
        </div>
      )}
      {g.target && <p className="m-0 mt-2 text-[17px] font-bold [overflow-wrap:anywhere]">{g.target}</p>}
      {g.note && <p className="m-0 mt-1 whitespace-pre-line text-[15px] text-muted [overflow-wrap:anywhere]">{g.note}</p>}
    </div>
  );
}

/** A yes-or-no question before a change. */
function Confirm({ back, title, lines, confirm, onConfirm, testId, children }: { back: string; title: string; lines: string[]; confirm: string; onConfirm: (run: ReturnType<typeof useRun>['run']) => void; testId: string; children?: ReactNode }) {
  const { f } = useC();
  const r = useRun();
  return (
    <Page testId={testId}>
      <Back to={back} />
      <Head title={title} />
      <ul className="m-0 mt-3 flex list-disc flex-col gap-2 ps-5 text-[17px] leading-normal">
        {lines.filter(Boolean).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {children}
      {r.error && <Alert text={r.error} />}
      <div className="mt-8 flex flex-col gap-2.5">
        <button type="button" className={btnDanger} disabled={r.busy} onClick={() => onConfirm(r.run)} data-testid="confirm-yes">
          {r.busy ? '…' : confirm}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate(back)} data-testid="confirm-no">
          {f('cancel')}
        </button>
      </div>
    </Page>
  );
}

/* ═════════ family side ═════════ */
type FamilyOverview = Extract<CoachingOverview, { side: 'family' }>;

function statusTag(f: ReturnType<typeof coachText>, r: CoachRequest) {
  if (r.status === 'pending') return <Tag tone="warn">{f('pending')}</Tag>;
  if (r.status === 'countered') return <Tag tone="lime">{f('changed')}</Tag>;
  if (r.status === 'declined') return <Tag tone="bad">{f('st_declined')}</Tag>;
  if (r.status === 'expired') return <Tag>{f('st_expired')}</Tag>;
  if (r.status === 'cancelled') return <Tag>{f('st_cancelled')}</Tag>;
  return <Tag tone="good">{f('st_accepted')}</Tag>;
}

function MyCoaches({ ov }: { ov: FamilyOverview }) {
  const { f } = useC();
  const self = isSelf();
  // Accepted requests show as plans; cancelled ones aren't worth showing again.
  const reqs = ov.requests.filter((r) => r.status !== 'accepted' && r.status !== 'cancelled');
  return (
    <Page testId="coaches-page">
      <Head eyebrow={f('coaches')} title={f('myCoaches')} sub={self ? f('myCoachesSubSelf') : f('myCoachesSub')} />
      {ov.plans.length === 0 && reqs.length === 0 && <p className="mt-3 text-[16px] text-muted">{f('noCoachYet')}</p>}
      {ov.plans.length > 0 && (
        <ul className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0" data-testid="coach-plans">
          {ov.plans.map((p) => (
            <Row
              key={p.id}
              name={p.coach.name}
              sub={[self ? '' : p.playerName, p.sessions === null ? f('logged', { n: p.used }) : f('usedOf', { used: p.used, total: p.sessions })].filter(Boolean).join(' · ')}
              onClick={() => navigate(`coaches-plan-${p.id}`)}
              testId={`coach-plan-${p.id}`}
              aside={p.openMore ? statusTag(f, p.openMore) : undefined}
            />
          ))}
        </ul>
      )}
      {reqs.length > 0 && (
        <>
          <h2 className="mb-2.5 mt-6 text-[16px] font-bold">{f('requests')}</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0" data-testid="coach-requests">
            {reqs.map((r) => (
              <Row
                key={r.id}
                name={r.coach.name}
                sub={self ? f('sessionsN', { n: r.sessions }) : f('forName', { name: r.playerName })}
                onClick={() => navigate(`coaches-req-${r.id}`)}
                testId={`coach-req-${r.id}`}
                aside={statusTag(f, r)}
              />
            ))}
          </ul>
        </>
      )}
      <button type="button" className={cx(btnPrimary, 'mt-6')} onClick={() => navigate('coaches-find')} data-testid="coaches-find">
        {f('findCoach')}
      </button>
    </Page>
  );
}

function InviteMyCoach() {
  const { f } = useC();
  const { toast } = useStore();
  const text = f('inviteMyCoachText', { link: `${window.location.origin}${window.location.pathname}` });
  return (
    <div className="mt-6 rounded-2xl border-2 border-dashed border-line p-4" data-testid="invite-my-coach">
      <p className="m-0 text-[17px] font-bold">{f('notHere')}</p>
      <p className="m-0 mt-1 text-[15px] text-muted">{f('notHereSub')}</p>
      <button
        type="button"
        className={cx(btnSecondary, 'mt-3')}
        onClick={() => {
          if (typeof navigator.share === 'function') void navigator.share({ text }).catch(() => undefined);
          else
            void navigator.clipboard
              .writeText(text)
              .then(() => toast(f('copied')))
              .catch(() => toast(f('e_failed'), 'error'));
        }}
        data-testid="invite-my-coach-btn"
      >
        {f('inviteMyCoach')}
      </button>
    </div>
  );
}

function Find() {
  const { f } = useC();
  const social = getSocial()!;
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
    <Page testId="coach-find">
      <Back to="coaches" />
      <Head title={f('findCoach')} sub={f('findSub')} />
      <label className="mt-3 flex flex-col gap-1.5">
        <span className="sr-only">{f('searchLabel')}</span>
        <input id="coach-search" type="search" className={fieldCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder={f('searchLabel')} autoComplete="off" enterKeyHint="search" />
      </label>
      {hits && hits.length > 0 && (
        <>
          <p className="mb-2 mt-4 text-[15px] font-bold text-muted" aria-live="polite">
            {hits.length === 1 ? f('found1') : f('foundN', { n: hits.length })}
          </p>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0" data-testid="coach-results">
            {hits.map((h) => (
              <li key={h.username}>
                <button type="button" className="flex w-full items-start gap-3 rounded-[14px] border-2 border-line bg-surface px-4 py-3 text-start hover:border-accent" onClick={() => navigate(`coaches-c-${h.username}`)} data-testid="coach-hit">
                  <Avatar name={h.displayName} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold">
                      {h.displayName} {h.verified && <span className="text-good" aria-label="verified">✓</span>}
                    </span>
                    <span className="block text-[15px] text-muted">
                      <CoachLine c={h} />
                    </span>
                    {h.certifications && <span className="block text-[14px] text-muted">{h.certifications}</span>}
                  </span>
                  <span className="text-[20px] text-muted rtl:rotate-180" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {hits && hits.length === 0 && (
        <div className="mt-5" data-testid="coach-none">
          <p className="m-0 text-[19px] font-bold">{f('noneFound')}</p>
          <p className="m-0 mt-1 text-[16px] text-muted">{f('noneFoundSub')}</p>
        </div>
      )}
      <InviteMyCoach />
    </Page>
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
  return (
    <Page testId="coach-profile">
      <Back to="coaches-find" />
      <div className="mt-2 flex items-center gap-4">
        <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
          {p.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="m-0 text-[15px] font-bold text-muted">{f('coach')}</p>
          <h1 className="m-0 font-display text-[30px] leading-tight" data-testid="coach-name">
            {p.name} {p.verified && <span className="text-[22px] text-good">✓</span>}
          </h1>
          <p className="m-0 text-[16px] text-muted">
            <CoachLine c={p} />
          </p>
        </div>
      </div>
      {p.players.some((x) => x.planId || x.requestId) && (
        <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0">
          {p.players
            .filter((x) => x.planId || x.requestId)
            .map((x) => (
              <li key={x.id} className="rounded-xl bg-sunken px-3.5 py-2.5 text-[15px] font-bold" data-testid="coach-status">
                {x.planId ? f('statusCoached', { coach: coachFirst(p), name: firstName(x.name) }) : f('statusPending', { name: firstName(x.name) })}
              </li>
            ))}
        </ul>
      )}
      <Facts
        rows={[
          ...(p.certifications ? [{ label: f('coach'), value: p.certifications }] : []),
          ...(p.yearsCoaching ? [{ label: f('experience'), value: f('years', { n: p.yearsCoaching }) }] : []),
        ]}
      />
      {p.bio && <Note label={f('about')} text={p.bio} />}
      {free.length > 0 && (
        <button type="button" className={cx(btnPrimary, 'mt-6')} onClick={() => navigate(`coaches-request-${username}`)} data-testid="coach-send-request">
          {f('sendRequest')}
        </button>
      )}
      {free.length === 0 && !self && p.players.length === 0 && <p className="mt-4 text-[15px] text-muted">{f('chooseChild')}</p>}
    </Page>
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
  // One child (or an adult player): no need to choose.
  const chosen = kids ?? (free.length === 1 ? [free[0].id] : []);
  const coach = coachFirst(p);
  const today = localToday();
  const ok = chosen.length > 0 && (!start || start >= today);
  return (
    <Page testId="coach-request">
      <Back to={`coaches-c-${username}`} />
      <Head eyebrow={p.name} title={f('sendTitle')} sub={f('sendSub', { coach })} />
      <form
        className="mt-4 flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          void run(
            () => social.requestCoach(username, chosen, sessions, minutes, start || null, note.trim()),
            (r) => navigate(`coaches-sent-${r?.ids?.[0] ?? ''}`),
          );
        }}
      >
        {!self && free.length > 1 && (
          <Picks
            label={f('whichChildren')}
            chosen={chosen}
            options={free.map((x) => ({ v: x.id, label: x.name }))}
            toggle={(v) => setKids(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])}
            testId="pick-child"
          />
        )}
        {!self && free.length === 1 && (
          <p className="m-0 rounded-xl bg-sunken px-3.5 py-2.5 text-[16px] font-bold" data-testid="request-for">
            {f('forName', { name: free[0].name })}
          </p>
        )}
        <div>
          <Stepper label={f('sessions')} value={sessions} set={setSessions} />
          <p className="m-0 mt-2 text-[14px] text-muted">{f('sessionsHint', { coach })}</p>
        </div>
        <Pills label={f('length')} value={minutes} options={[60, 90].map((n) => ({ v: n as Minutes, label: f('min', { n }) }))} onPick={setMinutes} testId="minutes" />
        <DateField id="start-date" label={f('startDate')} value={start} set={setStart} min={today} max={shiftDay(today, 365)} />
        <TextArea id="request-note" label={f('noteTo', { name: coach })} value={note} set={setNote} />
        <p className="m-0 rounded-xl bg-sunken p-3.5 text-[15px] leading-normal">{f('privacyLine', { coach })}</p>
        {!self && free.length > 1 && chosen.length === 0 && <p className="m-0 text-[15px] text-muted">{f('chooseChild')}</p>}
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={!ok || busy} data-testid="request-send">
          {busy ? '…' : f('sendRequest')}
        </button>
      </form>
    </Page>
  );
}

function askedRows(f: ReturnType<typeof coachText>, lang: string, r: { sessions: number; minutes: number; startDate: string | null }) {
  return [
    { label: f('sessions'), value: f('sessionsN', { n: r.sessions }) },
    { label: f('length'), value: f('min', { n: r.minutes }) },
    ...(r.startDate ? [{ label: f('startDate'), value: short(lang, r.startDate) }] : []),
  ];
}

function Sent({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f, lang } = useC();
  const r = ov.requests.find((x) => x.id === id);
  if (!r) return <Gone back="coaches" />;
  const coach = coachFirst(r.coach);
  // Several children asked for at once: one request each.
  const together = ov.requests.filter((x) => x.coach.username === r.coach.username && x.status === 'pending');
  return (
    <Done
      testId="coach-sent"
      title={f('sentTitle', { coach })}
      sub={
        <>
          {f('sentSub')} <Tag tone="warn">{f('pending')}</Tag>
        </>
      }
    >
      <Facts
        testId="sent-facts"
        rows={[
          ...(isSelf() ? [] : [{ label: f('player'), value: names(lang, together.map((x) => firstName(x.playerName))) }]),
          ...askedRows(f, lang, r),
          { label: f('expires'), value: f('expiresOn', { date: short(lang, r.expiresAt), n: daysLeft(r.expiresAt) }) },
        ]}
      />
      <div className="mt-4 flex flex-col gap-2.5">
        <button type="button" className={btnPrimary} onClick={() => navigate('dashboard')} data-testid="sent-home">
          {f('goHome')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate(`coaches-cancel-${r.id}`)} data-testid="sent-cancel">
          {f('cancelRequest')}
        </button>
      </div>
    </Done>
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
  if (r.status === 'accepted' && r.planId) {
    const plan = ov.plans.find((p) => p.id === r.planId);
    return (
      <Done testId="coach-accepted" title={f('acceptedTitle', { coach })} sub={isSelf() ? undefined : f('agreedSub', { coach, name: child })}>
        <Note label={f('messageFrom', { name: coach })} text={r.replyNote} />
        {plan && <Counter plan={plan} />}
        <button type="button" className={cx(btnPrimary, 'mt-4')} onClick={() => navigate(`coaches-plan-${r.planId}`)} data-testid="see-plan">
          {f('coachOf', { name: child })}
        </button>
      </Done>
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
          <span className="flex flex-wrap items-center justify-end gap-2">
            <s className="font-normal text-muted">{from}</s>
            <span>{to}</span>
            <Tag tone="lime">{f('changed')}</Tag>
          </span>
        ),
    });
    return (
      <Page testId="coach-counter-family">
        <Back to="coaches" />
        <Head eyebrow={isSelf() ? r.coach.name : f('forName', { name: r.playerName })} title={f('counterTitle', { coach })} sub={f('counterSub')} />
        <Facts
          testId="counter-facts"
          rows={[
            row(f('sessions'), f('sessionsN', { n: r.sessions }), f('sessionsN', { n: c.sessions })),
            row(f('length'), f('min', { n: r.minutes }), f('min', { n: c.minutes })),
            ...(r.startDate || c.startDate ? [row(f('startDate'), r.startDate ? short(lang, r.startDate) : '—', c.startDate ? short(lang, c.startDate) : '—')] : []),
          ]}
        />
        <Note label={f('noteFrom', { name: coach })} text={c.note} />
        {error && <Alert text={error} />}
        <div className="mt-8 flex flex-col gap-2.5">
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run(() => social.answerRequest(r.id, 'accept'), (x) => navigate(`coaches-agreed-${x?.planId ?? ''}`))} data-testid="counter-accept">
            {busy ? '…' : f('acceptChanges')}
          </button>
          <button
            type="button"
            className={btnSecondary}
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
            data-testid="counter-decline"
          >
            {f('decline')}
          </button>
        </div>
      </Page>
    );
  }
  if (r.status === 'declined')
    return (
      <Page testId="coach-declined">
        <Back to="coaches" />
        <Head eyebrow={f('declinedOn', { date: short(lang, r.respondedAt ?? r.createdAt) })} title={f('declinedTitle', { coach, name: isSelf() ? getSocial()!.me.firstName : child })} />
        <Note label={f('messageFrom', { name: coach })} text={r.replyNote} />
        <p className="mt-4 text-[16px] text-muted">{f('nothingShared', { coach })}</p>
        <button type="button" className={cx(btnPrimary, 'mt-6')} onClick={() => navigate('coaches-find')} data-testid="find-another">
          {f('findAnother')}
        </button>
      </Page>
    );
  if (r.status === 'expired' || r.status === 'cancelled')
    return (
      <Page testId={`coach-${r.status}`}>
        <Back to="coaches" />
        <Head title={r.status === 'expired' ? f('expiredTitle') : f('cancelledTitle')} sub={r.status === 'expired' ? f('expiredSub', { coach }) : undefined} />
        <Facts rows={askedRows(f, lang, r)} />
        <div className="mt-6 flex flex-col gap-2.5">
          <button type="button" className={btnPrimary} onClick={() => navigate(`coaches-c-${r.coach.username}`)} data-testid="send-again">
            {f('sendAgain')}
          </button>
          <button type="button" className={btnSecondary} onClick={() => navigate('coaches-find')}>
            {f('findAnother')}
          </button>
        </div>
      </Page>
    );
  // Pending.
  return (
    <Page testId="coach-pending">
      <Back to="coaches" />
      <Head eyebrow={isSelf() ? r.coach.name : f('forName', { name: r.playerName })} title={f('waitingFor', { coach })} sub={<Tag tone="warn">{f('pending')}</Tag>} />
      <h2 className="mb-0 mt-5 text-[16px] font-bold">{f('askedFor')}</h2>
      <Facts
        rows={[
          ...askedRows(f, lang, r),
          { label: f('sentOn'), value: r.requestedByName ? f('sentBy', { date: short(lang, r.createdAt), name: firstName(r.requestedByName) }) : short(lang, r.createdAt) },
          { label: f('expires'), value: f('expiresOn', { date: short(lang, r.expiresAt), n: daysLeft(r.expiresAt) }) },
        ]}
      />
      <Note label={f('noteTo', { name: coach }).replace(/\s*\(.*\)$/, '')} text={r.note} />
      <button type="button" className={cx(btnSecondary, 'mt-6')} onClick={() => navigate(`coaches-cancel-${r.id}`)} data-testid="pending-cancel">
        {f('cancelRequest')}
      </button>
    </Page>
  );
}

function CancelRequest({ ov, id }: { ov: FamilyOverview; id: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const r = ov.requests.find((x) => x.id === id) ?? ov.plans.map((p) => p.openMore).find((x) => x?.id === id);
  if (!r) return <Gone back="coaches" />;
  const back = r.kind === 'more' && r.planId ? `coaches-plan-${r.planId}` : `coaches-req-${r.id}`;
  return (
    <Confirm
      back={back}
      testId="coach-cancel"
      title={f('cancelTitle')}
      lines={[f('cancelSub', { coach: coachFirst(r.coach) })]}
      confirm={f('cancelRequest')}
      onConfirm={(run) =>
        void run(
          () => social.cancelRequest(r.id),
          () => {
            toast(f('cancelled'));
            navigate(r.kind === 'more' && r.planId ? `coaches-plan-${r.planId}` : 'coaches');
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
  return (
    <Done testId="coach-agreed" title={f('agreedTitle', { coach })} sub={isSelf() ? undefined : f('agreedSub', { coach, name: firstName(plan.playerName) })}>
      <Facts
        rows={[
          ...(isSelf() ? [] : [{ label: f('player'), value: plan.playerName }]),
          ...(plan.sessions ? [{ label: f('sessions'), value: f('sessionsN', { n: plan.sessions }) }] : []),
          ...(plan.minutes ? [{ label: f('length'), value: f('lengthEach', { n: plan.minutes }) }] : []),
          ...(plan.startDate ? [{ label: f('firstSession'), value: short(lang, plan.startDate) }] : []),
        ]}
      />
      <p className="m-0 text-[15px] text-muted">{f('eachLogged', { coach })}</p>
      <div className="mt-2 flex flex-col gap-2.5">
        <button type="button" className={btnPrimary} onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="agreed-goal">
          {f('setGoalFor')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')} data-testid="agreed-home">
          {f('goHome')}
        </button>
      </div>
    </Done>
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
  return (
    <Page testId="coach-plan">
      <Back to="coaches" />
      <Head eyebrow={self ? f('coach') : f('coachOf', { name: child })} title={plan.coach.name} sub={<CoachLine c={plan.coach} />} />
      <Counter plan={plan} />
      {more?.status === 'pending' && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-sunken px-3.5 py-3" data-testid="more-pending">
          <span className="text-[15px] font-bold">{f('moreOpen', { n: more.sessions })}</span>
          <button type="button" className="min-h-11 text-[15px] font-bold text-link underline" onClick={() => navigate(`coaches-cancel-${more.id}`)} data-testid="more-cancel">
            {f('cancel')}
          </button>
        </div>
      )}
      {more?.status === 'countered' && more.counter && (
        <div className="mt-3 rounded-2xl border-2 border-accent bg-surface p-4" data-testid="more-countered">
          <p className="m-0 text-[16px] font-bold">{f('moreCountered', { coach, n: more.counter.sessions, asked: more.sessions })}</p>
          <p className="m-0 mt-1 text-[15px] text-muted">{f('lengthEach', { n: more.counter.minutes })}</p>
          <Note label={f('noteFrom', { name: coach })} text={more.counter.note} />
          {error && <Alert text={error} />}
          <div className="mt-3 flex flex-col gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run(() => social.answerRequest(more.id, 'accept'), () => undefined)} data-testid="more-accept">
              {f('acceptChanges')}
            </button>
            <button type="button" className={btnSecondary} disabled={busy} onClick={() => void run(() => social.answerRequest(more.id, 'decline'), () => undefined)} data-testid="more-decline">
              {f('decline')}
            </button>
          </div>
        </div>
      )}
      {!more && allUsed && (
        <div className="mt-3 rounded-2xl border-2 border-accent bg-surface p-4" data-testid="all-used">
          <p className="m-0 text-[16px]">{self ? f('moreSub', { coach }) : f('keepTraining', { name: child, coach })}</p>
          <button type="button" className={cx(btnPrimary, 'mt-3')} onClick={() => navigate(`coaches-more-${plan.id}`)} data-testid="ask-more">
            {f('askMore')}
          </button>
        </div>
      )}
      {!more && !allUsed && (
        <button type="button" className={cx(btnSecondary, 'mt-3')} onClick={() => navigate(`coaches-more-${plan.id}`)} data-testid="ask-more">
          {f('askMore')}
        </button>
      )}
      <h2 className="mb-0 mt-7 text-[16px] font-bold">{f('goal')}</h2>
      {plan.goal ? (
        <>
          <GoalView plan={plan} />
          <button type="button" className="mt-2 min-h-11 text-[15px] font-bold text-link underline" onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="edit-goal">
            {f('editGoal')}
          </button>
        </>
      ) : (
        <button type="button" className={cx(btnSecondary, 'mt-3')} onClick={() => navigate(`coaches-goal-${plan.id}`)} data-testid="set-goal">
          {f('setGoalFor')}
        </button>
      )}
      <History plan={plan} coach={coach} />
      <div className="mt-8 text-center">
        <button type="button" className={linkDanger} onClick={() => navigate(`coaches-remove-${plan.id}`)} data-testid="remove-coach">
          {self ? f('removeBtn', { coach }) : f('removeCoach', { coach, name: child })}
        </button>
      </div>
    </Page>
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
  return (
    <Page testId="coach-more">
      <Back to={`coaches-plan-${plan.id}`} />
      <Head eyebrow={plan.coach.name} title={f('moreTitle')} sub={f('moreSub', { coach })} />
      <form
        className="mt-4 flex flex-col gap-6"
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
        <div>
          <Stepper label={f('howMany')} value={sessions} set={setSessions} />
          <p className="m-0 mt-2 text-[14px] text-muted">{isSelf() ? f('sessionsHint', { coach }) : f('addedToPlan', { name: firstName(plan.playerName), coach })}</p>
        </div>
        <Pills label={f('length')} value={minutes} options={[60, 90].map((n) => ({ v: n as Minutes, label: f('min', { n }) }))} onPick={setMinutes} testId="minutes" />
        <TextArea id="more-note" label={f('noteTo', { name: coach })} value={note} set={setNote} />
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={busy} data-testid="more-send">
          {busy ? '…' : f('sendTo', { name: coach })}
        </button>
      </form>
    </Page>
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
  const ok = areas.length > 0 || !!target.trim() || !!note.trim();
  return (
    <Page testId="coach-goal">
      <Back to={`coaches-plan-${plan.id}`} />
      <Head eyebrow={isSelf() ? plan.coach.name : f('coachOf', { name: firstName(plan.playerName) })} title={f('goalTitle')} sub={f('goalSub', { coach })} />
      <form
        className="mt-4 flex flex-col gap-6"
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
        <Picks
          label={f('workOn', { name: isSelf() ? getSocial()!.me.firstName : firstName(plan.playerName) })}
          hint={f('upTo3')}
          chosen={areas}
          max={3}
          options={AREAS.map((a) => ({ v: a, label: f(`a_${a}` as CoachKey) }))}
          toggle={(v) => setAreas(areas.includes(v) ? areas.filter((x) => x !== v) : [...areas, v])}
          testId="area"
        />
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-bold">{f('target')}</span>
          <input id="goal-target" className={fieldCls} value={target} maxLength={80} onChange={(e) => setTarget(e.target.value)} />
          <span className="text-[14px] text-muted">{f('targetHint')}</span>
        </label>
        <TextArea id="goal-note" label={f('anythingElse', { coach })} value={note} set={setNote} />
        {error && <Alert text={error} />}
        <div className="flex flex-col gap-2.5">
          <button type="submit" className={btnPrimary} disabled={!ok || busy} data-testid="goal-save">
            {busy ? '…' : f('shareWith', { coach })}
          </button>
          <button type="button" className={btnSecondary} onClick={() => navigate(`coaches-plan-${plan.id}`)} data-testid="goal-skip">
            {f('notNow')}
          </button>
        </div>
      </form>
    </Page>
  );
}

function RemoveCoach({ ov, planId }: { ov: FamilyOverview; planId: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === planId);
  if (!plan) return <Gone back="coaches" />;
  const coach = coachFirst(plan.coach);
  const name = isSelf() ? getSocial()!.me.firstName : firstName(plan.playerName);
  return (
    <Confirm
      back={`coaches-plan-${plan.id}`}
      testId="coach-remove"
      title={f('removeTitle', { coach, name })}
      lines={[
        f('removeText', { coach, name }),
        plan.sessions !== null && plan.sessions > plan.used ? f('removeUsed', { used: plan.used, total: plan.sessions, left: plan.sessions - plan.used }) : '',
        f('removeKeep', { name }),
      ]}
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
  if (kind === 'c') return <Fragment key={param}><Profile username={rest} /></Fragment>;
  if (kind === 'request') return <Fragment key={param}><RequestForm username={rest} /></Fragment>;
  if (ov === undefined) return <Loading />;
  if (!ov || ov.side !== 'family')
    return (
      <Page testId="coaches-wrong-side">
        <p className="mt-8 text-[17px] text-muted">{f('wrongSide')}</p>
      </Page>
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

function who(f: ReturnType<typeof coachText>, r: CoachRequest) {
  const age = r.birthYear ? new Date().getFullYear() - r.birthYear : null;
  const junior = age !== null && age < 18;
  const group = junior && age !== null ? `${f('junior')} · ${f('ageGroup', { n: Math.max(8, Math.ceil((age + 1) / 2) * 2) })}` : r.byPlayer ? f('adult') : f('junior');
  const from = r.byPlayer ? f('fromPlayer') : f('fromParent', { name: r.requestedByName ?? '' });
  return `${group} · ${from}`;
}
/** Whom the coach answers: the parent who asked, or the player. */
const askerName = (r: CoachRequest) => firstName(r.byPlayer ? r.playerName : r.requestedByName ?? r.playerName);

function RequestCard({ r }: { r: CoachRequest }) {
  const { f, lang } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const summary = [r.kind === 'more' ? f('moreRequest', { n: r.sessions }) : f('sessionsN', { n: r.sessions }), f('min', { n: r.minutes }), r.startDate ? f('startsOn', { date: short(lang, r.startDate) }) : ''].filter(Boolean);
  return (
    <li className="rounded-2xl border-2 border-line bg-surface p-4" data-testid="coach-request-card">
      <div className="flex items-center gap-3">
        <Avatar name={r.playerName} child />
        <span className="min-w-0 flex-1">
          <span className="block text-[18px] font-bold">{r.playerName}</span>
          <span className="block text-[14px] text-muted">{who(f, r)}</span>
        </span>
      </div>
      <Note label={f('noteFrom', { name: askerName(r) })} text={r.note} />
      <p className="m-0 mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[15px] font-bold" data-testid="request-summary">
        {summary.map((s, i) => (
          <span key={s}>
            {i > 0 && <span className="me-3 text-line" aria-hidden="true">|</span>}
            {s}
          </span>
        ))}
      </p>
      {error && <Alert text={error} />}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={busy}
          onClick={() => void run(() => social.answerRequest(r.id, 'accept'), () => toast(f('acceptedToast', { name: firstName(r.playerName) })))}
          data-testid="request-accept"
        >
          {busy ? '…' : f('accept')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate(`coaching-counter-${r.id}`)} data-testid="request-counter">
          {f('suggestChanges')}
        </button>
      </div>
      <div className="mt-1 text-center">
        <button type="button" className={linkDanger} onClick={() => navigate(`coaching-decline-${r.id}`)} data-testid="request-decline">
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
    <Page testId="coaching-page">
      <Head eyebrow={f('coach')} title={f('requests')} sub={f('requestsSub')} />
      {open.length === 0 && <p className="mt-3 text-[16px] text-muted" data-testid="no-requests">{f('noRequests')}</p>}
      {open.length > 0 && (
        <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0" data-testid="open-requests">
          {open.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <>
          <h2 className="mb-2.5 mt-7 text-[16px] font-bold">{f('answered')}</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="answered-requests">
            {rest.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-[14px] border-2 border-line bg-surface px-4 py-3" data-testid={`answered-${r.status}`}>
                <Avatar name={r.playerName} child />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold">{r.playerName}</span>
                  <span className="block text-[14px] text-muted">{f(`st_${r.status}` as CoachKey)} · {short(lang, r.respondedAt ?? r.createdAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-7 flex flex-col gap-2.5">
        <button type="button" className={btnPrimary} onClick={() => navigate('coaching-invite')} data-testid="coaching-invite">
          {f('invitePlayers')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate('coaching-players')} data-testid="coaching-players">
          {f('playersN', { n: ov.plans.length })}
        </button>
      </div>
    </Page>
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
  if (!r) return <Gone back="coaching" />;
  const asker = askerName(r);
  const today = localToday();
  return (
    <Page testId="coaching-counter">
      <Back to="coaching" />
      <Head eyebrow={r.playerName} title={f('counterTitleCoach')} sub={f('counterSubCoach', { name: asker })} />
      <h2 className="mb-0 mt-4 text-[16px] font-bold">{f('theyAskedFor')}</h2>
      <Facts rows={askedRows(f, lang, r)} />
      <form
        className="mt-6 flex flex-col gap-6"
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
        <Stepper label={f('sessions')} value={sessions} set={setSessions} />
        <Pills label={f('length')} value={minutes} options={[60, 90].map((n) => ({ v: n as Minutes, label: f('min', { n }) }))} onPick={setMinutes} testId="minutes" />
        {r.kind === 'new' && <DateField id="counter-start" label={f('startDate')} value={start} set={setStart} min={shiftDay(today, -1)} max={shiftDay(today, 365)} />}
        <TextArea id="counter-note" label={f('noteTo', { name: asker })} value={note} set={setNote} />
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={busy} data-testid="counter-send">
          {busy ? '…' : f('sendTo', { name: asker })}
        </button>
      </form>
    </Page>
  );
}

function DeclineRequest({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const [note, setNote] = useState('');
  const r = ov.requests.find((x) => x.id === id && x.status === 'pending');
  if (!r) return <Gone back="coaching" />;
  const asker = askerName(r);
  return (
    <Confirm
      back="coaching"
      testId="coaching-decline"
      title={f('declineTitle', { name: asker })}
      lines={[]}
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
      <div className="mt-2">
        <TextArea id="decline-note" label={f('declineNote', { name: asker })} value={note} set={setNote} />
      </div>
    </Confirm>
  );
}

function Players({ ov }: { ov: CoachOverview }) {
  const { f } = useC();
  return (
    <Page testId="coaching-players-page">
      <Back to="coaching" />
      <Head title={f('myPlayers')} />
      {ov.plans.length === 0 && <p className="mt-3 text-[16px] text-muted">{f('noPlayers')}</p>}
      <ul className="m-0 mt-3 flex list-none flex-col gap-2.5 p-0" data-testid="coach-players">
        {ov.plans.map((p) => (
          <Row
            key={p.id}
            name={p.playerName}
            child
            sub={p.sessions === null ? f('logged', { n: p.used }) : f('usedOf', { used: p.used, total: p.sessions })}
            onClick={() => navigate(`coaching-player-${p.id}`)}
            testId={`coach-player-${p.id}`}
          />
        ))}
      </ul>
      <button type="button" className={cx(btnSecondary, 'mt-5')} onClick={() => navigate('coaching-invite')} data-testid="players-invite">
        {f('invitePlayers')}
      </button>
    </Page>
  );
}

function PlayerPlan({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const today = localToday();
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<SessionStatus>('held');
  const [note, setNote] = useState('');
  const { busy, error, run } = useRun();
  const plan = ov.plans.find((p) => p.id === id);
  if (!plan) return <Gone back="coaching-players" />;
  const full = plan.sessions !== null && plan.used >= plan.sessions && status !== 'cancelled';
  return (
    <Page testId="coaching-player">
      <Back to="coaching-players" />
      <Head eyebrow={f('myPlayers')} title={plan.playerName} />
      <Counter plan={plan} />
      {plan.goal && (
        <>
          <h2 className="mb-0 mt-6 text-[16px] font-bold">{f('goalFromFamily')}</h2>
          <GoalView plan={plan} />
        </>
      )}
      <form
        className="mt-6 flex flex-col gap-5 rounded-2xl border-2 border-line bg-surface p-4"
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
        <h2 className="m-0 text-[18px] font-bold">{f('logSession')}</h2>
        <DateField id="log-date" label={f('date')} value={date} set={setDate} min={shiftDay(today, -60)} max={shiftDay(today, 1)} />
        <Pills
          label={f('whatHappened')}
          value={status}
          options={[
            { v: 'held' as SessionStatus, label: f('held') },
            { v: 'no_show' as SessionStatus, label: f('noShow') },
            { v: 'cancelled' as SessionStatus, label: f('cancelledS') },
          ]}
          onPick={setStatus}
          testId="log-status"
        />
        <p className="m-0 -mt-2 text-[14px] text-muted">{status === 'cancelled' ? f('notCounted') : f('counted')}</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-bold">{f('note')}</span>
          <input id="log-note" className={fieldCls} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        {full && <p className="m-0 rounded-xl bg-warn-soft p-3 text-[15px] font-bold text-warn" data-testid="log-full">{f('e_no_sessions_left')}</p>}
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={busy || full || !date} data-testid="log-save">
          {busy ? '…' : f('logBtn')}
        </button>
      </form>
      <History plan={plan} coach={coachFirst(plan.coach)} />
      <div className="mt-8 text-center">
        <button type="button" className={linkDanger} onClick={() => navigate(`coaching-stop-${plan.id}`)} data-testid="stop-coaching">
          {f('stopCoaching', { name: firstName(plan.playerName) })}
        </button>
      </div>
    </Page>
  );
}

function StopCoaching({ ov, id }: { ov: CoachOverview; id: string }) {
  const { f } = useC();
  const social = getSocial()!;
  const plan = ov.plans.find((p) => p.id === id);
  if (!plan) return <Gone back="coaching-players" />;
  const name = firstName(plan.playerName);
  return (
    <Confirm
      back={`coaching-player-${plan.id}`}
      testId="coaching-stop"
      title={f('stopTitle', { name })}
      lines={[f('stopText', { name })]}
      confirm={f('stopBtn')}
      onConfirm={(run) => void run(() => social.endPlan(plan.id), () => navigate('coaching-players'))}
    />
  );
}

/** The invite link drawn as a QR code (dark modules as one path, with the quiet zone). */
export function QrCode({ text, label }: { text: string; label: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  if (!m) return null;
  const n = m.length + 8;
  let d = '';
  m.forEach((row, r) => row.forEach((on, c) => on && (d += `M${c + 4} ${r + 4}h1v1h-1z`)));
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className="h-auto w-full max-w-[260px]" role="img" aria-label={label} shapeRendering="crispEdges" data-testid="invite-qr" data-size={m.length}>
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#0B1B2E" />
    </svg>
  );
}

function CoachInvite({ ov }: { ov: CoachOverview }) {
  const { f, lang } = useC();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const [copied, setCopied] = useState(false);
  const inv = ov.invite;
  const url = inv ? link(`cinvite-${inv.token}`) : '';
  const make = () => void run(() => social.coachNewInvite(), () => setCopied(false));
  return (
    <Page testId="coaching-invite-page">
      <Back to="coaching" />
      <Head title={f('inviteTitle')} sub={f('inviteSub')} />
      {!inv ? (
        <>
          <p className="mt-4 text-[16px] text-muted">{f('noLink')}</p>
          {error && <Alert text={error} />}
          <button type="button" className={cx(btnPrimary, 'mt-5')} disabled={busy} onClick={make} data-testid="cinvite-make">
            {busy ? '…' : f('makeLink')}
          </button>
        </>
      ) : (
        <>
          <div className="mt-5 flex flex-col items-center gap-2 rounded-2xl border-2 border-line bg-surface p-5 text-center">
            <p className="m-0 text-[17px] font-bold">{f('scan')}</p>
            <QrCode text={url} label={f('qrAlt')} />
            <p className="m-0 text-[15px] text-muted">{f('scanSub', { date: short(lang, inv.expiresAt) })}</p>
          </div>
          <p className="m-0 mt-4 rounded-xl bg-sunken p-3.5 text-[14px] [overflow-wrap:anywhere]" dir="ltr" data-testid="cinvite-link">
            {url}
          </p>
          {error && <Alert text={error} />}
          <div className="mt-5 flex flex-col gap-2.5">
            {typeof navigator.share === 'function' && (
              <button type="button" className={btnPrimary} onClick={() => void navigator.share({ text: f('shareText', { link: url }) }).catch(() => undefined)} data-testid="cinvite-share">
                {f('shareLink')}
              </button>
            )}
            <button
              type="button"
              className={btnSecondary}
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => {
                    setCopied(true);
                    toast(f('copied'));
                  })
                  .catch(() => toast(f('e_failed'), 'error'))
              }
              data-testid="cinvite-copy"
            >
              {copied ? f('copied') : f('copyLink')}
            </button>
            <button type="button" className={btnSecondary} onClick={() => navigate('coaching-players')}>
              {f('seeMyPlayers')}
            </button>
            <button type="button" className="mt-2 min-h-12 text-[16px] font-bold text-link underline underline-offset-2" disabled={busy} onClick={make} data-testid="cinvite-new">
              {f('newLink')} <span className="font-normal text-muted no-underline">{f('newLinkNote')}</span>
            </button>
          </div>
        </>
      )}
    </Page>
  );
}

export function CoachingPage({ param }: { param: string }) {
  const { f } = useC();
  const ov = useCoaching(param);
  if (ov === undefined) return <Loading />;
  if (!ov || ov.side !== 'coach')
    return (
      <Page testId="coaching-wrong-side">
        <p className="mt-8 text-[17px] text-muted">{f('wrongSideCoach')}</p>
      </Page>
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
export function CoachInviteCard({ coach }: { coach: Omit<CoachCard, 'username'> }) {
  const { f } = useC();
  return (
    <div className="flex flex-col gap-4" data-testid="cinvite-card">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
        {coach.name.charAt(0).toUpperCase()}
      </span>
      <Head eyebrow={f('inviteFromCoach')} title={f('trainWith', { coach: coach.name })} sub={<CoachLine c={coach} />} />
      {coach.certifications && <p className="m-0 text-[16px]">{coach.certifications}</p>}
      {coach.bio && <p className="m-0 text-[16px] text-muted">{coach.bio}</p>}
    </div>
  );
}

export function CoachInvitePage({ token }: { token: string }) {
  const { f, lang } = useC();
  const social = getSocial();
  const ov = useCoaching(token);
  const [info, setInfo] = useState<CoachInviteInfo | null>(null);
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
  if (!info || ov === undefined) return <Loading />;
  if (!info.ok || !info.coach)
    return (
      <Page testId="cinvite-invalid">
        <div className="mt-8 flex flex-col gap-4">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-bad-soft text-[34px] text-bad" aria-hidden="true">
            !
          </span>
          <Head title={f('inviteBad')} sub={f('inviteBadSub')} />
          <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')}>
            {f('goHome')}
          </button>
        </div>
      </Page>
    );
  const coach = coachFirst(info.coach);
  if (done) {
    const self = isSelf();
    return (
      <Done testId="cinvite-done" title={self ? f('inviteDoneTitleMe', { coach }) : f('inviteDoneTitle', { coach, names: names(lang, done) })} sub={f('inviteDoneSub')}>
        <button type="button" className={cx(btnPrimary, 'mt-4')} onClick={() => navigate('coaches')} data-testid="cinvite-see">
          {f('myCoaches')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')}>
          {f('goHome')}
        </button>
      </Done>
    );
  }
  if (!ov || ov.side !== 'family')
    return (
      <Page testId="cinvite-coach">
        <div className="mt-8">
          <CoachInviteCard coach={info.coach} />
        </div>
        <p className="mt-6 rounded-xl bg-sunken p-3.5 text-[16px]">{f('notForCoaches')}</p>
      </Page>
    );
  const self = isSelf();
  const players = ov.players;
  const chosen = kids ?? (players.length === 1 ? [players[0].id] : []);
  const accept = () =>
    void run(
      () => social.coachInviteAccept(token, chosen),
      () => setDone(players.filter((p) => chosen.includes(p.id)).map((p) => firstName(p.name))),
    );
  return (
    <Page testId="cinvite-landing">
      <div className="mt-8">
        <CoachInviteCard coach={info.coach} />
      </div>
      {!self && players.length > 0 && (
        <div className="mt-6">
          <Picks
            label={f('whoTrains', { coach })}
            hint={f('onlyChosen', { coach })}
            chosen={chosen}
            options={players.map((p) => ({ v: p.id, label: p.name }))}
            toggle={(v) => setKids(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])}
            testId="cinvite-child"
          />
        </div>
      )}
      {!self && players.length === 0 && <p className="mt-6 text-[16px] text-muted">{f('chooseChild')}</p>}
      {error && <Alert text={error} />}
      <div className="mt-8 flex flex-col gap-2.5">
        <button type="button" className={btnPrimary} disabled={busy || chosen.length === 0} onClick={accept} data-testid="cinvite-accept">
          {busy ? '…' : self ? f('acceptForMe') : chosen.length ? f('acceptFor', { names: names(lang, players.filter((p) => chosen.includes(p.id)).map((p) => firstName(p.name))) }) : f('acceptInvite')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')} data-testid="cinvite-not-now">
          {f('notNow')}
        </button>
      </div>
    </Page>
  );
}
