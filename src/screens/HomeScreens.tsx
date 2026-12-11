/**
 * Home, copied from the design canvas (row "Home"): HomePlayer (an adult player, or a child with their
 * own login), HomeParent (a parent, one tab per child), with the coach parts of ParentHomeNext and
 * ParentHomePending, and HomeCoach ("Today"). The top bar and bottom bar come from the layout.
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { catLabel, formatDate, type Lang } from '../lib/i18n';
import { homeText } from '../lib/homeText';
import { coachText, type CoachKey } from '../lib/coachText';
import { drillMap } from '../lib/reducer';
import { playerLogs, stats } from '../lib/selectors';
import { starsFor } from '../lib/kpi';
import { todayISO, toISO } from '../lib/schedule';
import { daysBetween, matchesOfPlayer } from '../lib/competition';
import { summary } from '../lib/match';
import type { CoachPlan, CoachRequest } from '../lib/social';
import { useFamilyCoaching, useCoachCoaching, useCoachRequestCount } from '../pages/Coaches';
import { IncomingRequestsCard, useMe } from '../components/Social';
import { PlayersModal } from '../components/Players';
import type { AppState, Category, Log, Match, Plan, Player, Session, Tournament } from '../types';
import { Avatar, Icon, Lime, P, S, Sheet, isFa } from './kit';

type F = ReturnType<typeof homeText>;

/* ───────── shared pieces ───────── */
export const card: CSSProperties = { border: '2px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)', boxSizing: 'border-box' };
const link: CSSProperties = {
  border: 0,
  padding: 0,
  background: 'transparent',
  color: 'var(--tp-ink)',
  fontFamily: 'inherit',
  fontSize: 15,
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
  minHeight: 32,
};
export const btnReset: CSSProperties = { width: 'calc(100% - 40px)', margin: '0 20px', fontFamily: 'inherit', color: 'var(--tp-ink)', textAlign: 'start', cursor: 'pointer', boxSizing: 'border-box' };
export const sub: CSSProperties = { display: 'block', fontSize: 15, color: 'var(--tp-muted)' };
export const chev = <Icon d={P.next} size={20} sw={2.4} color="var(--tp-muted)" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />;

export function useH() {
  const { lang } = useStore();
  return { h: homeText(lang), c: coachText(lang), lang };
}

/** A section heading with an optional link on the other side. */
export function Head({ children, aside, first, tight, id }: { children: ReactNode; aside?: ReactNode; first?: boolean; tight?: boolean; id?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, margin: `${first ? 20 : 32}px 20px ${tight ? 4 : 12}px` }}>
      <h2 id={id} style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
        {children}
      </h2>
      {aside}
    </div>
  );
}
const SeeLink = ({ to, children, testId }: { to: string; children: ReactNode; testId?: string }) => (
  <button type="button" style={link} onClick={() => navigate(to)} data-testid={testId}>
    {children}
  </button>
);

const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';
export function Stars({ n, label }: { n: number; label: string }) {
  return (
    <span role="img" aria-label={label} style={{ display: 'inline-flex', gap: 2, flexShrink: 0 }}>
      {[0, 1, 2].map((i) => (
        <svg key={i} width="18" height="18" viewBox="0 0 24 24" fill={i < n ? 'var(--tp-ink)' : 'none'} stroke="var(--tp-ink)" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d={STAR} />
        </svg>
      ))}
    </span>
  );
}

const lime: CSSProperties = { display: 'inline-flex', padding: '6px 12px', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)', fontSize: 14, fontWeight: 700 };
const pill = (bg: string, color = 'var(--tp-ink)'): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  padding: '3px 10px',
  borderRadius: 999,
  background: bg,
  color,
  fontSize: 14,
  fontWeight: 700,
});
export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

function greeting(h: F, name: string) {
  const hr = new Date().getHours();
  return h(hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening', { name });
}

/** "Thu 17 Dec · 17:00" */
function when(lang: Lang, s: Pick<Session, 'date' | 'time'>) {
  const d = formatDate(lang, s.date, { weekday: 'short', day: 'numeric', month: 'short' });
  return s.time ? `${d} · ${s.time}` : d;
}
function ago(h: F, iso: string) {
  const n = daysBetween(iso.slice(0, 10), todayISO());
  return n <= 0 ? h('today') : n === 1 ? h('dayAgo') : h('daysAgo', { n });
}
function nowHM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const byWhen = (a: Pick<Session, 'date' | 'time'>, b: Pick<Session, 'date' | 'time'>) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99');

/* ───────── the green live-match row ───────── */
function LiveRow({ m, name }: { m: Match; name: string }) {
  const { h } = useH();
  return (
    <button
      type="button"
      onClick={() => navigate(`match-${m.id}`)}
      data-testid={`live-card-${m.id}`}
      style={{
        ...btnReset,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '14px 16px',
        border: 0,
        borderRadius: 16,
        background: 'var(--tp-good)',
        color: 'var(--tp-surface)',
        marginBottom: 8,
      }}
    >
      <span aria-hidden="true" className="live-dot" style={{ width: 12, height: 12, flexShrink: 0, borderRadius: 999, background: '#fff' }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 800, letterSpacing: '0.06em' }}>{h('liveCaps')}</span>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{h('vsLine', { a: name, b: m.opponent || h('opponent') })}</span>
      </span>
      <Icon d={P.next} size={22} sw={2.4} color="currentColor" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />
    </button>
  );
}

/** One row of "Needs your attention" (its own card). */
function AttentionRow({ letter, bg, title, line, onClick, testId }: { letter: ReactNode; bg?: string; title: string; line?: string; onClick: () => void; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} style={{ ...btnReset, ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', marginBottom: 10 }}>
      <span
        aria-hidden="true"
        style={{
          width: 44,
          height: 44,
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 999,
          background: bg ?? 'var(--tp-lime)',
          color: 'var(--tp-lime-ink)',
          fontFamily: S.display,
          fontSize: 19,
          fontWeight: 800,
        }}
      >
        {letter}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{title}</span>
        {line && <span style={sub}>{line}</span>}
      </span>
      {chev}
    </button>
  );
}

/** A row in a choice sheet: icon, title, a line under it. */
function ChoiceRow({ icon, title, line, onClick, testId }: { icon: ReactNode; title: string; line: string; onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', fontFamily: 'inherit', color: 'var(--tp-ink)', textAlign: 'start', cursor: 'pointer' }}
    >
      <span aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-chip)' }}>
        <Icon d={icon} size={22} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{title}</span>
        <span style={sub}>{line}</span>
      </span>
      {chev}
    </button>
  );
}

/* ───────── next session ───────── */
/** The next planned session of a player, across their plans (soonest first). */
function nextPlanned(state: AppState, playerId: string): { s: Session; plan: Plan } | null {
  const today = todayISO();
  const now = nowHM();
  // A session earlier today whose start time has passed is not "next" any more.
  const ahead = (s: Session) => s.status === 'planned' && (s.date > today || (s.date === today && (!s.time || s.time >= now)));
  const all = state.plans.filter((p) => p.playerId === playerId).flatMap((plan) => plan.sessions.filter(ahead).map((s) => ({ s, plan })));
  all.sort((a, b) => byWhen(a.s, b.s));
  return all[0] ?? null;
}
/** The coaching agreement that goes with a training plan (same coach), else the player's first. */
function coachPlanOf(plans: CoachPlan[], playerId: string, coachName?: string): CoachPlan | undefined {
  const mine = plans.filter((p) => p.playerId === playerId);
  return mine.find((p) => coachName && p.coach.name === coachName) ?? mine[0];
}

/** The dark card: a planned session with its time, coach, club, court and the drills. */
function SessionBand({ s, plan, cp }: { s: Session; plan: Plan; cp?: CoachPlan }) {
  const { h, lang } = useH();
  const { state } = useStore();
  const drills = drillMap(state);
  const coach = plan.createdByName || cp?.coach.name;
  const where = [cp?.coach.club, s.court].filter(Boolean).join(', ');
  const line = [coach ? h('withName', { name: firstName(coach) }) : '', where, cp?.minutes ? h('min', { n: cp.minutes }) : ''].filter(Boolean).join(' · ');
  const names = s.items.map((it) => drills.get(it.drillId)?.name ?? it.drillId);
  return (
    <section aria-label={h('nextSession')} data-testid="family-next" style={{ margin: '0 20px', padding: 20, borderRadius: 20, background: 'var(--tp-band)', color: 'var(--tp-band-ink)' }}>
      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-lime)' }}>{h('sessionOf', { n: s.index, total: plan.sessions.length })}</p>
      <p style={{ margin: '8px 0 0', fontFamily: S.display, fontSize: 30, lineHeight: 1.1, fontWeight: 800 }} data-testid="next-session-title">
        {when(lang, s)}
      </p>
      {line && <p style={{ margin: '6px 0 0', fontSize: 16, color: 'var(--tp-band-soft)' }}>{line}</p>}
      {names.length > 0 && (
        <>
          <p style={{ margin: '14px 0 6px', fontSize: 14, color: 'var(--tp-band-soft)' }}>{h('plan')}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {names.map((n, i) => (
              <span key={i} style={lime}>
                {n}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** ParentHomeNext: agreed with a coach, no session on the calendar yet. */
function AgreedBand({ cp, self }: { cp: CoachPlan; self: boolean }) {
  const { h, lang } = useH();
  const today = todayISO();
  const date = cp.startDate && cp.startDate >= today ? formatDate(lang, cp.startDate, { weekday: 'short', day: 'numeric', month: 'short' }) : h('dateNotSet');
  const who = self ? h('withName', { name: cp.coach.name }) : h('nameWith', { name: firstName(cp.playerName), coach: cp.coach.name });
  const line = [who, cp.minutes ? h('min', { n: cp.minutes }) : ''].filter(Boolean).join(' · ');
  const pct = cp.sessions ? Math.min(100, Math.round((cp.used / cp.sessions) * 100)) : 0;
  return (
    <button
      type="button"
      onClick={() => navigate(`coaches-plan-${cp.id}`)}
      data-testid="family-next"
      style={{ ...btnReset, display: 'block', padding: 20, border: 0, borderRadius: 20, background: 'var(--tp-band)', color: 'var(--tp-band-ink)' }}
    >
      <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: 'var(--tp-lime)' }}>{h('nextSession')}</span>
      <span style={{ display: 'block', margin: '8px 0 0', fontFamily: S.display, fontSize: 32, lineHeight: 1.1, fontWeight: 800 }} data-testid="next-session-title">
        {date}
      </span>
      <span style={{ display: 'block', margin: '6px 0 0', fontSize: 17, color: 'var(--tp-band-soft)' }}>{line}</span>
      {cp.coach.club && <span style={{ display: 'block', margin: '2px 0 0', fontSize: 17, color: 'var(--tp-band-soft)' }}>{cp.coach.club}</span>}
      <span style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, color: 'var(--tp-band-soft)' }}>
        {cp.sessions !== null && (
          <span
            role="progressbar"
            aria-label={h('sessionsUsed')}
            aria-valuemin={0}
            aria-valuemax={cp.sessions}
            aria-valuenow={cp.used}
            style={{ flex: 1, height: 8, borderRadius: 999, background: 'var(--tp-band-line, rgba(255,255,255,.18))', overflow: 'hidden' }}
          >
            <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: 'var(--tp-lime)' }} />
          </span>
        )}
        {cp.sessions === null ? h('loggedN', { n: cp.used }) : h('usedOf', { used: cp.used, total: cp.sessions })}
      </span>
    </button>
  );
}

/** ParentHomePending: a request waiting for the coach (or a coach's changes waiting for you). */
function RequestCard({ r, self }: { r: CoachRequest; self: boolean }) {
  const { h } = useH();
  const countered = r.status === 'countered';
  return (
    <button
      type="button"
      onClick={() => navigate(`coaches-req-${r.id}`)}
      data-testid="home-request"
      style={{ ...btnReset, display: 'flex', alignItems: 'center', gap: 14, padding: 16, border: '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}
    >
      <Avatar name={r.coach.name} size={48} fontSize={21} bg="var(--tp-avatar)" color="var(--tp-ink)" />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--tp-muted)' }}>{self ? h('requestYours') : h('requestFor', { name: firstName(r.playerName) })}</span>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 800 }}>{countered ? h('changedBy', { name: firstName(r.coach.name) }) : h('waitingFor', { name: r.coach.name })}</span>
        <span style={{ display: 'block', fontSize: 14, color: 'var(--tp-muted)' }}>{h('sentAgo', { ago: ago(h, r.createdAt) })}</span>
      </span>
      <span style={countered ? pill('var(--tp-lime)', 'var(--tp-lime-ink)') : pill('var(--tp-pending)')}>{countered ? h('changed') : h('pending')}</span>
    </button>
  );
}

/** No coach: a child row with "Find a coach". */
function NoCoachCard({ name, self }: { name: string; self: boolean }) {
  const { h } = useH();
  return (
    <button type="button" onClick={() => navigate('coaches-find')} data-testid="find-coach-card" style={{ ...btnReset, ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px' }}>
      <Avatar name={name} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{self ? h('findCoach') : firstName(name)}</span>
        <span style={sub}>
          {self ? (
            h('noCoachSub')
          ) : (
            <>
              {h('noCoach')} · <span style={{ textDecoration: 'underline' }}>{h('findCoach')}</span>
            </>
          )}
        </span>
      </span>
      {chev}
    </button>
  );
}

/** Dashed card: "Set a goal for Deniz". */
function SetGoalCard({ cp, self, started }: { cp: CoachPlan; self: boolean; started: boolean }) {
  const { h } = useH();
  return (
    <button
      type="button"
      onClick={() => navigate(`coaches-goal-${cp.id}`)}
      data-testid="home-set-goal"
      style={{ ...btnReset, marginTop: 12, display: 'flex', alignItems: 'center', gap: 12, padding: 16, border: '2px dashed var(--tp-ink)', borderRadius: 16, background: 'transparent' }}
    >
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.5" />
      </svg>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{self ? h('setGoalSelf') : h('setGoalFor', { name: firstName(cp.playerName) })}</span>
        <span style={{ ...sub, marginTop: 2 }}>{h(started ? 'setGoalNext' : 'setGoalSub', { coach: firstName(cp.coach.name) })}</span>
      </span>
      {chev}
    </button>
  );
}

/** Have this player's sessions started? (sessions used on the agreement, a session done, or a test logged) */
function hasStarted(state: AppState, playerId: string, cp: CoachPlan) {
  return (
    cp.used > 0 ||
    cp.history.some((x) => x.status === 'held') ||
    state.plans.some((p) => p.playerId === playerId && p.sessions.some((x) => x.status === 'completed')) ||
    playerLogs(state, playerId).length > 0
  );
}

/** The next-session slot: a planned session, else the agreement, else the request, else "Find a coach". */
function NextSlot({ player, self }: { player: Player; self: boolean }) {
  const { h } = useH();
  const { state } = useStore();
  const coaching = useFamilyCoaching();
  const plans = coaching?.plans ?? [];
  const next = nextPlanned(state, player.id);
  const cp = coachPlanOf(plans, player.id, next?.plan.createdByName);
  const req = (coaching?.requests ?? []).find((r) => r.playerId === player.id && r.kind === 'new' && (r.status === 'pending' || r.status === 'countered'));
  let body: ReactNode;
  if (next) body = <SessionBand s={next.s} plan={next.plan} cp={cp} />;
  else if (cp) body = <AgreedBand cp={cp} self={self} />;
  else if (req) body = <RequestCard r={req} self={self} />;
  else if (coaching === undefined) body = null;
  else if (state.plans.some((p) => p.playerId === player.id))
    body = (
      <p style={{ margin: '0 20px', fontSize: 16, color: 'var(--tp-muted)' }} data-testid="family-no-session">
        {h('noSessionYet')}
      </p>
    );
  else body = <NoCoachCard name={player.name} self={self} />;
  return (
    <>
      {/* The agreement card carries "Next session" itself (ParentHomeNext). */}
      {next || !cp ? <Head>{h('nextSession')}</Head> : <div style={{ height: 16 }} />}
      {body}
      {/* Only while no goal is set; once sessions have started it is about the next sessions, not the first. */}
      {cp && !cp.goal && <SetGoalCard cp={cp} self={self} started={hasStarted(state, player.id, cp)} />}
    </>
  );
}
/* ───────── goal ───────── */
function GoalSection({ player }: { player: Player }) {
  const { h, c } = useH();
  const coaching = useFamilyCoaching();
  const cp = (coaching?.plans ?? []).find((p) => p.playerId === player.id && p.goal);
  const g = cp?.goal;
  if (!cp || !g) return null;
  return (
    <>
      <Head>{h('myGoal')}</Head>
      <div style={{ ...card, margin: '0 20px', padding: 16 }} data-testid="home-goal">
        {g.areas.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {g.areas.map((a) => (
              <span key={a} style={pill('var(--tp-chip)')}>
                {c(`a_${a}` as CoachKey)}
              </span>
            ))}
          </div>
        )}
        {g.target && <p style={{ margin: g.areas.length ? '10px 0 0' : 0, fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}>{g.target}</p>}
        <button type="button" onClick={() => navigate(`coaches-goal-${cp.id}`)} style={{ ...link, marginTop: 6, padding: '8px 0' }} data-testid="home-change-goal">
          {h('changeGoal')}
        </button>
      </div>
    </>
  );
}

/* ───────── progress (by drill area, against the first test) ───────── */
interface Tile {
  cat: Category;
  stars: number;
  trend: 'better' | 'same' | 'worse';
}
function progressTiles(state: AppState, player: Player): Tile[] {
  const logs = playerLogs(state, player.id).filter((l) => l.context !== 'match');
  const levels = state.settings.levelDefaults[player.level ?? 'beginner'].execution;
  const drills = drillMap(state);
  const byCat = new Map<Category, Log[]>();
  for (const l of logs) {
    const c = drills.get(l.drillId)?.category;
    if (c) byCat.set(c, [...(byCat.get(c) ?? []), l]);
  }
  const out: Tile[] = [];
  for (const [cat, ls] of byCat) {
    const base = ls.filter((l) => l.context === 'baseline');
    if (!base.length) continue;
    const day = base.map((l) => l.date).sort()[0];
    const first = base.filter((l) => l.date === day);
    const after = ls.filter((l) => !first.includes(l)).slice(-3);
    const b = stats(first).kpis.execution;
    const now = after.length ? stats(after).kpis.execution : b;
    const st = starsFor(now, levels);
    if (st === null) continue;
    const d = now.ok && b.ok ? now.value - b.value : 0;
    out.push({ cat, stars: st, trend: d >= 0.05 ? 'better' : d <= -0.05 ? 'worse' : 'same' });
  }
  return out.slice(0, 4);
}
function ProgressSection({ player, self }: { player: Player; self: boolean }) {
  const { h, lang } = useH();
  const { state } = useStore();
  const coaching = useFamilyCoaching();
  const tiles = progressTiles(state, player);
  // Nothing to compare yet: say when it will show (a player, or a child who has a coach).
  if (!tiles.length && !self && !(coaching?.plans ?? []).some((p) => p.playerId === player.id)) return null;
  if (!tiles.length)
    return (
      <>
        <Head tight>{self ? h('myProgress') : h('progress')}</Head>
        <p style={{ ...card, margin: '0 20px', padding: 16, fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)', borderStyle: 'dashed' }} data-testid="home-progress-empty">
          {self ? h('progressEmptySelf') : h('progressEmpty', { name: firstName(player.name) })}
        </p>
      </>
    );
  const color = { better: 'var(--tp-good)', same: 'var(--tp-muted)', worse: 'var(--tp-bad)' };
  return (
    <>
      <Head tight aside={<SeeLink to="progress">{h('seeAll')}</SeeLink>}>
        {self ? h('myProgress') : h('progress')}
      </Head>
      <p style={{ margin: '0 20px 12px', fontSize: 15, color: 'var(--tp-muted)' }}>{self ? h('comparedSelf') : h('comparedName', { name: firstName(player.name) })}</p>
      <div style={{ margin: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }} data-testid="home-progress">
        {tiles.map((t) => (
          <div key={t.cat} style={{ ...card, padding: 14, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 15, color: 'var(--tp-muted)', overflowWrap: 'anywhere' }}>{catLabel(lang, t.cat)}</p>
            <p style={{ margin: '6px 0 0' }}>
              <Stars n={t.stars} label={h('stars', { n: t.stars })} />
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 14, fontWeight: 700, color: color[t.trend] }}>{h(t.trend)}</p>
          </div>
        ))}
      </div>
    </>
  );
}

/* ───────── last session (parent), last match (player), next tournament ───────── */
function LastSession({ player }: { player: Player }) {
  const { h, lang } = useH();
  const { state } = useStore();
  const drills = drillMap(state);
  const levels = state.settings.levelDefaults[player.level ?? 'beginner'].execution;
  const done = state.plans
    .filter((p) => p.playerId === player.id)
    .flatMap((plan) => plan.sessions.filter((s) => s.status === 'completed').map((s) => ({ s, plan })))
    .sort((a, b) => byWhen(b.s, a.s))[0];
  if (!done) return null;
  const { s, plan } = done;
  const logs = state.logs.filter((l) => l.sessionId === s.id && l.playerId === player.id);
  const rows = s.items
    .map((it) => {
      const ls = logs.filter((l) => l.drillId === it.drillId);
      return { name: drills.get(it.drillId)?.name ?? it.drillId, stars: ls.length ? starsFor(stats(ls).kpis.execution, levels) : null };
    })
    .filter((r) => r.stars !== null || logs.length === 0);
  return (
    <>
      <Head aside={<SeeLink to="parent">{h('allSessions')}</SeeLink>}>{h('lastSession')}</Head>
      <button type="button" onClick={() => navigate('parent')} data-testid="home-last-session" style={{ ...btnReset, ...card, display: 'block', padding: 16 }}>
        <span style={{ display: 'block', fontSize: 15, color: 'var(--tp-muted)' }}>
          {formatDate(lang, s.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {h('sessionN', { n: s.index })}
        </span>
        {rows.length > 0 && (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            {rows.map((r, i) => (
              <span key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 16, fontWeight: 700 }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{r.name}</span>
                {r.stars !== null && <Stars n={r.stars} label={h('stars', { n: r.stars })} />}
              </span>
            ))}
          </span>
        )}
        {s.coachNote && (
          <span style={{ display: 'block', margin: '12px 0 0', paddingTop: 12, borderTop: '1px solid var(--tp-line)', fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
            “{s.coachNote}”{plan.createdByName && <span style={{ color: 'var(--tp-muted)' }}> – {firstName(plan.createdByName)}</span>}
          </span>
        )}
      </button>
    </>
  );
}

function LastMatch({ player }: { player: Player }) {
  const { h, lang } = useH();
  const { state } = useStore();
  const m = [...matchesOfPlayer(state, player.id)].reverse().find((x) => x.status === 'done');
  if (!m) return null;
  const s = summary(m);
  const won = s.winner === 'p';
  const tour = m.tournamentId ? state.tournaments.find((x) => x.id === m.tournamentId) : undefined;
  const meta = [
    h('vsName', { name: m.opponent || h('opponent') }),
    tour?.name ?? (m.kind === 'practice' ? h('practice') : h('official')),
    formatDate(lang, m.date, { weekday: 'short', day: 'numeric', month: 'short' }),
  ].join(' · ');
  return (
    <>
      <Head aside={<SeeLink to="matches">{h('allMatches')}</SeeLink>}>{h('lastMatch')}</Head>
      <button type="button" onClick={() => navigate(`match-${m.id}`)} data-testid="dash-matches" style={{ ...btnReset, ...card, display: 'block', padding: 16 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            aria-label={s.winner ? (won ? h('won') : h('lost')) : h('noResult')}
            style={{
              width: 40,
              height: 40,
              flexShrink: 0,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 10,
              background: won ? 'var(--tp-lime)' : s.winner ? 'var(--tp-bad-soft)' : 'var(--tp-chip)',
              color: won ? 'var(--tp-lime-ink)' : s.winner ? 'var(--tp-bad)' : 'var(--tp-ink)',
              fontWeight: 800,
            }}
          >
            {s.winner ? (won ? (isFa() ? 'ب' : 'W') : isFa() ? 'خ' : 'L') : '–'}
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontFamily: S.display, fontSize: 24, fontWeight: 800 }} dir="ltr">
              {s.text.replace(/-/g, '–').replace(/ +/g, ', ') || '–'}
            </span>
            <span style={sub}>{meta}</span>
          </span>
        </span>
        {m.notes && (
          <span style={{ display: 'block', margin: '12px 0 0', paddingTop: 12, borderTop: '1px solid var(--tp-line)', fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }}>“{m.notes}”</span>
        )}
      </button>
    </>
  );
}

function tourWhen(h: F, t: Tournament) {
  const today = todayISO();
  if (t.start <= today) return h('onNow');
  const n = daysBetween(today, t.start);
  return n === 1 ? h('tomorrow') : h('inDays', { n });
}
function NextTournament({ player }: { player: Player }) {
  const { h, lang } = useH();
  const { state, t } = useStore();
  const today = todayISO();
  const tour = state.tournaments.filter((x) => x.playerId === player.id && x.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!tour) return null;
  const end = formatDate(lang, tour.end, { day: 'numeric', month: 'short' });
  const dates = tour.start === tour.end ? end : `${formatDate(lang, tour.start, { day: 'numeric', ...(tour.start.slice(0, 7) === tour.end.slice(0, 7) ? {} : { month: 'short' }) })}–${end}`;
  const surface = tour.surface ? t(`surface_${tour.surface}` as Parameters<typeof t>[0]) : '';
  return (
    <>
      <Head aside={<SeeLink to="tournaments">{h('seeAll')}</SeeLink>}>{h('nextTournament')}</Head>
      <button
        type="button"
        onClick={() => navigate(`tournament-${tour.id}`)}
        data-testid="family-tournament"
        style={{ ...btnReset, ...card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px' }}
      >
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>{tour.name}</span>
          <span style={sub}>{[dates, surface].filter(Boolean).join(' · ')}</span>
        </span>
        <span style={{ flexShrink: 0, fontSize: 15, fontWeight: 700 }}>{tourWhen(h, tour)}</span>
      </button>
    </>
  );
}

/* ───────── needs your attention (family) ───────── */
function FamilyAttention({ players, self }: { players: Player[]; self: boolean }) {
  const { h } = useH();
  const coaching = useFamilyCoaching();
  const ids = new Set(players.map((p) => p.id));
  const reqs = (coaching?.requests ?? []).filter((r) => ids.has(r.playerId));
  const plans = (coaching?.plans ?? []).filter((p) => ids.has(p.playerId));
  const week = toISO(new Date(Date.now() - 7 * 864e5));
  const rows: { key: string; letter: string; title: string; line: string; to: string; bg?: string }[] = [];
  const who = (r: { playerName: string }) => firstName(r.playerName);
  // A coach changed a request (new coach, or more sessions): review it.
  for (const r of [...reqs, ...plans.map((p) => p.openMore).filter((x): x is CoachRequest => !!x && ids.has(x.playerId))])
    if (r.status === 'countered')
      rows.push({
        key: `req-${r.id}`,
        letter: r.coach.name.charAt(0).toUpperCase(),
        title:
          r.kind === 'more'
            ? h('moreChanged', { coach: firstName(r.coach.name) })
            : self
              ? h('changedSelf', { coach: firstName(r.coach.name) })
              : h('changedFor', { coach: firstName(r.coach.name), name: who(r) }),
        line: h('review'),
        to: `coaches-req-${r.id}`,
      });
  // A coach said no, or never answered, in the last week, and the child has no coach or open request yet: find another.
  for (const r of reqs)
    if (
      r.kind === 'new' &&
      (r.status === 'declined' || r.status === 'expired') &&
      (r.respondedAt ?? r.expiresAt).slice(0, 10) >= week &&
      !plans.some((p) => p.playerId === r.playerId) &&
      !reqs.some((x) => x.playerId === r.playerId && x.kind === 'new' && (x.status === 'pending' || x.status === 'countered' || (x.createdAt > r.createdAt && x.status !== 'cancelled')))
    )
      rows.push({
        key: `req-${r.id}`,
        letter: r.coach.name.charAt(0).toUpperCase(),
        bg: 'var(--tp-chip)',
        title:
          r.status === 'declined'
            ? self
              ? h('declinedSelf', { coach: firstName(r.coach.name) })
              : h('declinedFor', { coach: firstName(r.coach.name), name: who(r) })
            : self
              ? h('expiredSelf', { coach: firstName(r.coach.name) })
              : h('expiredFor', { coach: firstName(r.coach.name), name: who(r) }),
        line: h('findAnother'),
        to: `coaches-req-${r.id}`,
      });
  // Every agreed session is used and nobody has asked for more yet.
  for (const p of plans)
    if (p.sessions != null && p.used >= p.sessions && !p.openMore)
      rows.push({
        key: `used-${p.id}`,
        letter: p.coach.name.charAt(0).toUpperCase(),
        title: self ? h('allUsedSelf', { n: p.sessions }) : h('allUsedFor', { name: who(p), n: p.sessions }),
        line: h('askMore', { coach: firstName(p.coach.name) }),
        to: `coaches-more-${p.id}`,
      });
  const incoming = <IncomingRequestsCard />;
  return (
    <>
      {rows.length > 0 && <Head>{h('attention')}</Head>}
      {rows.map((r) => (
        <AttentionRow key={r.key} letter={r.letter} bg={r.bg} title={r.title} line={r.line} onClick={() => navigate(r.to)} testId={`attention-${r.key}`} />
      ))}
      <div className="nodk" style={{ margin: '0 20px' }}>
        {incoming}
      </div>
    </>
  );
}

/* ───────── family homes ───────── */
function LiveSection({ player, title }: { player: Player; title: string }) {
  const { state } = useStore();
  const live = matchesOfPlayer(state, player.id).filter((m) => m.status === 'live');
  if (!live.length) return null;
  return (
    <>
      <Head>{title}</Head>
      {live.map((m) => (
        <LiveRow key={m.id} m={m} name={firstName(player.name)} />
      ))}
    </>
  );
}

/** HomePlayer: an adult player, or a child with their own login. */
function PlayerHome({ player }: { player: Player }) {
  const { h } = useH();
  return (
    <div data-testid="family-home">
      <div style={{ padding: '16px 20px 0' }}>
        <p style={{ margin: 0, fontSize: 17, color: 'var(--tp-muted)' }} data-testid="home-hello">
          {h('hi', { name: firstName(player.name) })}
        </p>
      </div>
      <LiveSection player={player} title={h('liveMatch')} />
      <FamilyAttention players={[player]} self />
      <NextSlot player={player} self />
      <GoalSection player={player} />
      <ProgressSection player={player} self />
      <LastMatch player={player} />
      <NextTournament player={player} />
      <div style={{ minHeight: 32 }} />
    </div>
  );
}

/** HomeParent: one tab per child. */
function ParentHome({ kids }: { kids: Player[] }) {
  const { h } = useH();
  const { state, dispatch } = useStore();
  const me = useMe();
  const player = kids.find((k) => k.id === state.settings.activePlayerId) ?? kids[0];
  const parent = me?.details.parentName || me?.firstName || '';
  return (
    <div data-testid="family-home">
      {parent && (
        <div style={{ padding: '16px 20px 0' }}>
          <p style={{ margin: 0, fontSize: 17, color: 'var(--tp-muted)' }} data-testid="home-hello">
            {greeting(h, firstName(parent))}
          </p>
        </div>
      )}
      {kids.length > 1 && <PlayerTabs players={kids} active={player.id} onPick={(id) => dispatch({ type: 'setActivePlayer', id })} label={h('childTabs')} />}
      <LiveSection player={player} title={h('liveMatch')} />
      <FamilyAttention players={kids} self={false} />
      <NextSlot player={player} self={false} />
      <ProgressSection player={player} self={false} />
      <LastSession player={player} />
      <NextTournament player={player} />
      <div style={{ minHeight: 32 }} />
    </div>
  );
}

/** The child (or player) tabs under the top bar. */
export function PlayerTabs({ players, active, onPick, label }: { players: Pick<Player, 'id' | 'name'>[]; active: string; onPick: (id: string) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} data-testid="player-tabs" style={{ display: 'flex', gap: 8, padding: '16px 20px 0', overflowX: 'auto' }}>
      {players.map((p) => {
        const on = p.id === active;
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onPick(p.id)}
            data-testid={`player-tab-${p.id}`}
            style={{
              minHeight: 44,
              flexShrink: 0,
              padding: '0 18px',
              borderRadius: 999,
              border: `2px solid ${on ? 'var(--tp-ink)' : 'var(--tp-field)'}`,
              background: on ? 'var(--tp-accent)' : 'var(--tp-surface)',
              color: on ? 'var(--tp-accent-ink)' : 'var(--tp-ink)',
              fontFamily: 'inherit',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {firstName(p.name)}
          </button>
        );
      })}
    </div>
  );
}

/** Signed-in family: the player's own home, or the parent's. */
export function FamilyHome() {
  const { state, adapter } = useStore();
  const me = useMe();
  if (me?.holder === 'player') {
    const p = state.players.find((x) => x.id === adapter.myId) ?? state.players[0];
    return p ? <PlayerHome player={p} /> : null;
  }
  const kids = state.players;
  if (!kids.length) return null;
  return <ParentHome kids={kids} />;
}

/* ───────── HomeCoach: Today ───────── */
interface Slot {
  s: Session;
  plan: Plan;
  player?: Player;
}
function slotsOn(state: AppState, from: string, to: string): Slot[] {
  return state.plans
    .flatMap((plan) => plan.sessions.filter((s) => s.date >= from && s.date <= to).map((s) => ({ s, plan, player: state.players.find((p) => p.id === plan.playerId) })))
    .sort((a, b) => byWhen(a.s, b.s));
}
/** Monday of this week. */
function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function TodayRow({ slot, start }: { slot: Slot; start: boolean }) {
  const { h } = useH();
  const { dispatch } = useStore();
  const { s, plan, player } = slot;
  const name = player?.name ?? '—';
  const past = s.status === 'planned' && !!s.time && s.time < nowHM();
  const open = () => {
    if (player) dispatch({ type: 'setActivePlayer', id: player.id });
    navigate(`session-${s.id}`);
  };
  const action: CSSProperties = {
    minHeight: 44,
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0 14px',
    borderRadius: 10,
    fontFamily: 'inherit',
    fontSize: 15,
    fontWeight: 700,
    cursor: 'pointer',
  };
  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderTop: '1px solid var(--tp-line)' }} data-testid={`today-${s.id}`}>
      <span style={{ width: 48, flexShrink: 0, fontSize: 16, fontWeight: 700 }} dir="ltr">
        {s.time ?? '—'}
      </span>
      <Avatar name={name} size={40} fontSize={18} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}>{name}</span>
        <span style={{ display: 'block', fontSize: 14, color: 'var(--tp-muted)' }}>{[h('sessionOf', { n: s.index, total: plan.sessions.length }), s.court].filter(Boolean).join(' · ')}</span>
        {past && <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--tp-warn)' }}>{h('notLogged')}</span>}
      </span>
      {s.status === 'completed' && <span style={pill('var(--tp-good-soft)')}>{h('logged')}</span>}
      {s.status === 'skipped' && <span style={pill('var(--tp-chip)')}>{h('skipped')}</span>}
      {past && (
        <button
          type="button"
          onClick={open}
          aria-label={h('logWith', { name })}
          style={{ ...action, border: '2px solid var(--tp-warn)', background: 'var(--tp-pending)', color: 'var(--tp-ink)' }}
          data-testid={`log-now-${s.id}`}
        >
          {h('logNow')}
        </button>
      )}
      {!past && start && (
        <button
          type="button"
          onClick={open}
          aria-label={h('startWith', { name })}
          style={{ ...action, padding: '0 16px', border: 0, background: 'var(--tp-accent)', color: 'var(--tp-accent-ink)' }}
          data-testid={`start-${s.id}`}
        >
          {h('start')}
        </button>
      )}
    </li>
  );
}

export function CoachHome() {
  const { h, lang } = useH();
  const { state, dispatch } = useStore();
  // "Add your player": ask whether they have an account, then find them by name or invite them.
  const [adding, setAdding] = useState<null | 'ask' | 'find'>(null);
  const coaching = useCoachCoaching();
  const reqs = useCoachRequestCount();
  const today = todayISO();
  const now = new Date();
  const live = state.matches.filter((m) => m.status === 'live');
  const todays = slotsOn(state, today, today);
  const firstOpen = todays.find((x) => x.s.status === 'planned' && !(x.s.time && x.s.time < nowHM()));
  // Sessions from the last two weeks still marked planned: they need logging.
  const from = toISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14));
  const toLog = slotsOn(state, from, today).filter((x) => x.s.status === 'planned' && (x.s.date < today || (!!x.s.time && x.s.time < nowHM())));
  const mon = weekStart(now);
  const days = Array.from({ length: 7 }, (_, i) => toISO(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
  const week = slotsOn(state, days[0], days[6]);
  const tours = state.tournaments.filter((x) => x.start <= days[6] && x.end >= days[0]).sort((a, b) => a.start.localeCompare(b.start));
  const pending = coaching?.requests.filter((r) => r.status === 'pending') ?? [];
  const count = (n: number) => (n === 1 ? h('sessions1') : h('sessionsN', { n }));
  const nameOf = (id: string) => state.players.find((p) => p.id === id)?.name ?? '—';
  return (
    <div data-testid="coach-home">
      <div style={{ padding: '16px 20px 0' }}>
        <p style={{ margin: 0, fontSize: 17, color: 'var(--tp-muted)' }}>{formatDate(lang, today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: 32, lineHeight: 1.1, fontWeight: 800 }}>{h('todayTitle')}</h1>
      </div>
      {live.length > 0 && (
        <>
          <Head first>{h('liveNow')}</Head>
          {live.map((m) => (
            <LiveRow key={m.id} m={m} name={nameOf(m.playerId)} />
          ))}
        </>
      )}
      {!state.players.length ? (
        <>
          <Head>{h('noPlayers')}</Head>
          <p style={{ margin: '0 20px 12px', fontSize: 16, color: 'var(--tp-muted)' }}>{h('noPlayersSub')}</p>
          <div style={{ padding: '0 20px' }}>
            <Lime onClick={() => setAdding('ask')} testId="home-add-player" style={{ gap: 8 }}>
              <Icon d={<path d="M12 5v14M5 12h14" />} size={22} sw={2.6} color="currentColor" />
              {h('addPlayer')}
            </Lime>
          </div>
          {adding === 'ask' && (
            <Sheet title={h('addPlayerQ')} onClose={() => setAdding(null)} testId="add-player-sheet">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
                <ChoiceRow icon={P.search} title={h('hasAccount')} line={h('hasAccountSub')} onClick={() => setAdding('find')} testId="add-has-account" />
                <ChoiceRow icon={P.link} title={h('noAccount')} line={h('noAccountSub')} onClick={() => navigate('coaching-invite')} testId="add-no-account" />
              </div>
            </Sheet>
          )}
          {adding === 'find' && (
            <div className="nodk">
              <PlayersModal open onClose={() => setAdding(null)} />
            </div>
          )}
        </>
      ) : (
        <>
          <Head aside={<span style={{ fontSize: 15, color: 'var(--tp-muted)' }}>{count(todays.length)}</span>}>{h('todaysSessions')}</Head>
          {todays.length ? (
            <ul style={{ ...card, listStyle: 'none', margin: '0 20px', padding: 0, overflow: 'hidden' }} data-testid="today-sessions" className="today-list">
              {todays.map((x) => (
                <TodayRow key={x.s.id} slot={x} start={x === firstOpen} />
              ))}
            </ul>
          ) : (
            <p style={{ margin: '0 20px', fontSize: 16, color: 'var(--tp-muted)' }} data-testid="today-none">
              {h('noSessionsToday')}
            </p>
          )}
        </>
      )}
      {(pending.length > 0 || reqs > 0 || toLog.length > 0) && <Head>{h('attention')}</Head>}
      {(pending.length > 0 || reqs > 0) && (
        <AttentionRow
          letter={pending.length || reqs}
          title={(pending.length || reqs) === 1 ? h('newRequests1') : h('newRequestsN', { n: pending.length || reqs })}
          line={pending.map((r) => r.playerName).join(', ')}
          onClick={() => navigate('coaching')}
          testId="attention-requests"
        />
      )}
      {toLog.length > 0 && (
        <AttentionRow
          letter="!"
          bg="var(--tp-pending)"
          title={toLog.length === 1 ? h('toLog1') : h('toLogN', { n: toLog.length })}
          line={[
            toLog[0].player?.name,
            `${toLog[0].s.date === today ? h('today') : formatDate(lang, toLog[0].s.date, { weekday: 'short', day: 'numeric', month: 'short' })}${toLog[0].s.time ? ' ' + toLog[0].s.time : ''}`,
          ]
            .filter(Boolean)
            .join(' · ')}
          onClick={() => {
            if (toLog[0].player) dispatch({ type: 'setActivePlayer', id: toLog[0].player.id });
            navigate(`session-${toLog[0].s.id}`);
          }}
          testId="attention-log"
        />
      )}
      <div className="nodk" style={{ margin: '0 20px' }}>
        <IncomingRequestsCard />
      </div>
      {state.players.length > 0 && (
        <>
          <Head
            aside={
              <SeeLink to="coaching-players" testId="week-planner">
                {count(week.length)}
              </SeeLink>
            }
          >
            {h('thisWeek')}
          </Head>
          <ul aria-label={h('thisWeek')} data-testid="week-strip" style={{ ...card, listStyle: 'none', margin: '0 20px', padding: 6, display: 'flex', gap: 2 }}>
            {days.map((d) => {
              const n = week.filter((x) => x.s.date === d).length;
              const on = d === today;
              const label = h('dayLabel', { day: formatDate(lang, d, { weekday: 'short', day: 'numeric', month: 'long' }), n });
              return (
                <li key={d} style={{ flex: 1, minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      // One player at a time: one session opens its plan; several open the player list.
                      const that = week.filter((x) => x.s.date === d);
                      if (that.length === 1 && that[0].player) {
                        dispatch({ type: 'setActivePlayer', id: that[0].player.id });
                        navigate(`plansession-${that[0].s.id}`);
                      } else navigate('coaching-players');
                    }}
                    aria-label={label}
                    aria-current={on ? 'date' : undefined}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      minHeight: 72,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      padding: '6px 0',
                      border: 0,
                      borderRadius: 14,
                      background: on ? 'var(--tp-accent)' : 'transparent',
                      color: on ? 'var(--tp-accent-ink)' : 'var(--tp-ink)',
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{formatDate(lang, d, { weekday: 'short' })}</span>
                    <span style={{ fontSize: 18, fontWeight: 800 }}>{formatDate(lang, d, { day: 'numeric' })}</span>
                    <span aria-hidden="true" style={{ height: 6, display: 'flex', gap: 3 }}>
                      {Array.from({ length: Math.min(n, 4) }, (_, i) => (
                        <span key={i} style={{ width: 6, height: 6, borderRadius: 999, background: on ? 'var(--tp-lime)' : 'var(--tp-ink)' }} />
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {tours.length > 0 && (
        <>
          <Head aside={<SeeLink to="tournaments">{h('seeAll')}</SeeLink>}>{h('tournamentsWeek')}</Head>
          <ul style={{ ...card, listStyle: 'none', margin: '0 20px', padding: 0, overflow: 'hidden' }} data-testid="week-tournaments">
            {tours.map((x, i) => {
              const name = nameOf(x.playerId);
              return (
                <li key={x.id} style={{ borderTop: i ? '1px solid var(--tp-line)' : 0 }}>
                  <button
                    type="button"
                    onClick={() => navigate(`tournament-${x.id}`)}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '14px 16px',
                      border: 0,
                      background: 'transparent',
                      color: 'var(--tp-ink)',
                      fontFamily: 'inherit',
                      textAlign: 'start',
                      cursor: 'pointer',
                    }}
                  >
                    <Avatar name={name} size={40} fontSize={18} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{name}</span>
                      <span style={{ display: 'block', fontSize: 14, color: 'var(--tp-muted)', overflowWrap: 'anywhere' }}>{x.name}</span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 14, fontWeight: 700 }}>{x.start <= today ? h('onNow') : formatDate(lang, x.start, { weekday: 'short' })}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div style={{ minHeight: 32 }} />
    </div>
  );
}
