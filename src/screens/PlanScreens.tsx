/**
 * The coach's planner for one player (design: CoachPlanner), planning one session (PlanSession), and
 * the progress page (ProgressFamily) for parents, players and coaches. Online version only; the demo
 * keeps the older planner and progress pages.
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { catLabel, formatDate } from '../lib/i18n';
import { planText, howOften } from '../lib/planText';
import { activePlayer, drillMap, plansForPlayer, primaryPlan } from '../lib/reducer';
import { playerLogs, stats } from '../lib/selectors';
import { pct, starsFor } from '../lib/kpi';
import { findConflicts, rescheduleAroundTournaments, todayISO } from '../lib/schedule';
import { uid } from '../lib/id';
import { useCoachCoaching } from '../pages/Coaches';
import { matchesQuery } from '../pages/Library';
import type { CoachPlan } from '../lib/social';
import type { AppState, Category, Log, Plan, Player, Session } from '../types';
import { Avatar, BottomNav, Footer, Icon, Outline, Primary, S, Screen, Sheet, Top, isFa } from './kit';
import { Head, Stars, card, chev, firstName, sub } from './HomeScreens';

type F = ReturnType<typeof planText>;
function useP() {
  const { lang } = useStore();
  return { p: planText(lang), lang };
}

const list: CSSProperties = { ...card, listStyle: 'none', margin: '0 20px', padding: 0, overflow: 'hidden' };
const rowBtn = (first: boolean): CSSProperties => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '14px 16px',
  border: 0,
  borderTop: first ? 0 : '1px solid var(--tp-line)',
  background: 'transparent',
  color: 'var(--tp-ink)',
  fontFamily: 'inherit',
  textAlign: 'start',
  cursor: 'pointer',
  boxSizing: 'border-box',
});
const tag = (bg: string): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  padding: '3px 10px',
  borderRadius: 999,
  background: bg,
  fontSize: 14,
  fontWeight: 700,
  color: 'var(--tp-ink)',
});
const num: CSSProperties = { width: 36, height: 36, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 10, background: 'var(--tp-chip)', fontWeight: 800 };
const label: CSSProperties = { display: 'block', fontSize: 16, fontWeight: 700 };
const input: CSSProperties = { ...S.input56, marginTop: 6 };
const byWhen = (a: Session, b: Session) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.index - b.index;
const renumber = (ss: Session[]) => ss.map((s, i) => ({ ...s, index: i + 1 }));

/** The player being planned, this coach's plan for them, and the agreement with the family. */
function usePlanning(planId = '') {
  const { state, adapter } = useStore();
  const coaching = useCoachCoaching();
  const player = activePlayer(state);
  const plans = player ? plansForPlayer(state, player.id) : [];
  const plan = plans.find((x) => x.id === planId) ?? plans.find((x) => adapter.myId && x.createdBy === adapter.myId) ?? (player ? primaryPlan(state, player.id) : undefined);
  const cp = player ? (coaching?.plans ?? []).find((x) => x.playerId === player.id) : undefined;
  return { player, plan, cp };
}
const backTo = (cp?: CoachPlan) => (cp ? `coaching-player-${cp.id}` : 'dashboard');

function CoachScreen({ testId, back, children, footer }: { testId: string; back: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <Screen testId={testId}>
      <Top onBack={() => navigate(back)} />
      {children}
      <div style={{ flexGrow: 1, minHeight: 24 }} />
      {footer}
      <BottomNav kind="coach" active="coaching" />
    </Screen>
  );
}

function when(lang: string, s: Pick<Session, 'date' | 'time'>) {
  return formatDate(lang as 'en', s.date, { weekday: 'short', day: 'numeric', month: 'short' }) + (s.time ? ` · ${s.time}` : '');
}

/* ───────── CoachPlanner ───────── */
export function CoachPlannerPage({ planId }: { planId: string }) {
  const { p, lang } = useP();
  const { state, t, dispatch, toast } = useStore();
  const { player, plan, cp } = usePlanning(planId);
  const [showLogged, setShowLogged] = useState(false);
  if (!player)
    return (
      <CoachScreen testId="coach-planner" back="dashboard">
        <p style={{ margin: '24px', color: 'var(--tp-muted)' }}>{t('noPlayerYet')}</p>
      </CoachScreen>
    );
  const today = todayISO();
  const sessions = [...(plan?.sessions ?? [])].sort((a, b) => a.index - b.index);
  const tournaments = state.tournaments.filter((x) => x.playerId === player.id);
  const clashes = findConflicts(sessions, tournaments);
  // Move sessions off tournament days (the ones after them move too), then save.
  const reschedule = () => {
    if (!plan) return;
    const moved = rescheduleAroundTournaments(sessions, tournaments);
    const n = moved.filter((m) => m.date !== sessions.find((x) => x.id === m.id)?.date).length;
    dispatch({ type: 'savePlan', plan: { ...plan, sessions: moved } });
    toast(n === 1 ? p('rescheduled1') : p('rescheduledN', { n }));
  };
  // Logged sessions at the start fold away ("Sessions 1–3 logged · Show").
  let fold = 0;
  while (fold < sessions.length && sessions[fold].status !== 'planned') fold++;
  const folded = sessions.slice(0, fold);
  const shown = showLogged ? sessions : sessions.slice(fold);
  const placeholders = cp?.sessions ? Math.max(0, cp.sessions - sessions.length) : 0;
  const goal = cp?.goal ? [cp.goal.areas.map((a) => catLabel(lang, a as Category).toLowerCase()).join(isFa() ? ' و ' : ' and '), cp.goal.target].filter(Boolean).join(isFa() ? '، ' : ', ') : '';
  const foldLabel = folded.length === 1 ? p('loggedOne', { a: folded[0].index }) : p('loggedRange', { a: folded[0]?.index ?? 1, b: folded[folded.length - 1]?.index ?? 1 });
  return (
    <CoachScreen testId="coach-planner" back={backTo(cp)}>
      <div style={{ padding: '12px 20px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
        <Avatar name={player.name} size={52} fontSize={23} />
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>{cp?.sessions ? p('planN', { n: cp.sessions }) : p('plan')}</p>
          <h1 style={{ margin: 0, fontFamily: S.display, fontSize: 30, lineHeight: 1.15, fontWeight: 800, overflowWrap: 'anywhere' }}>{player.name}</h1>
        </div>
      </div>
      {cp && (
        <div style={{ margin: '16px 20px 0', padding: '14px 16px', borderRadius: 14, background: 'var(--tp-chip)', fontSize: 16, lineHeight: 1.45 }} data-testid="planner-band">
          <strong>{cp.sessions ? p('usedLeft', { used: cp.used, left: Math.max(0, cp.sessions - cp.used) }) : p('usedOnly', { used: cp.used })}</strong> {goal ? p('goalLine', { goal }) : p('noGoal')}
        </div>
      )}
      {clashes.length > 0 && (
        <div style={{ margin: '12px 20px 0', padding: '14px 16px', borderRadius: 14, background: 'var(--tp-warn-soft)' }} data-testid="planner-clash">
          <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{clashes.length === 1 ? p('clash1') : p('clashN', { n: clashes.length })}</p>
          <p style={{ margin: '4px 0 12px', fontSize: 15, lineHeight: 1.45 }}>{clashes.length === 1 ? p('clashSub1') : p('clashSub')}</p>
          <Outline onClick={reschedule} testId="reschedule" style={{ height: 48, fontSize: 16 }}>
            {p('reschedule')}
          </Outline>
        </div>
      )}
      {folded.length > 0 && (
        <p style={{ margin: '18px 20px 8px', fontSize: 15, color: 'var(--tp-muted)' }}>
          {foldLabel} ·{' '}
          <button
            type="button"
            onClick={() => setShowLogged(!showLogged)}
            aria-expanded={showLogged}
            data-testid="planner-show-logged"
            style={{ border: 0, padding: 0, background: 'transparent', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, color: 'var(--tp-ink)', textDecoration: 'underline', cursor: 'pointer' }}
          >
            {showLogged ? p('hide') : p('show')}
          </button>
        </p>
      )}
      {!folded.length && <div style={{ height: 18 }} />}
      {sessions.length === 0 && placeholders === 0 ? (
        <p style={{ ...card, margin: '0 20px', padding: 16, borderStyle: 'dashed', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{p('noSessions', { name: firstName(player.name) })}</p>
      ) : (
        (shown.length > 0 || placeholders > 0) && (
          <ul style={list} data-testid="planner-sessions">
            {shown.map((s, i) => {
              const clash = clashes.find((c) => c.session.id === s.id)?.tournament.name;
              const past = s.status === 'planned' && s.date < today;
              const n = s.items.length;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => navigate(`plansession-${s.id}`)} style={rowBtn(i === 0)} data-testid={`plan-row-${s.index}`}>
                    <span aria-hidden="true" style={num}>
                      {s.index}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{when(lang, s)}</span>
                      <span style={{ ...sub, fontSize: 14 }}>
                        {clash ? p('clash', { t: clash }) : [n ? (n === 1 ? p('drills1') : p('drillsN', { n })) : p('noDrills'), s.court].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {s.status === 'completed' && <span style={tag('var(--tp-good-soft)')}>{p('logged')}</span>}
                    {s.status === 'skipped' && <span style={tag('var(--tp-chip)')}>{p('skipped')}</span>}
                    {past && <span style={tag('var(--tp-pending)')}>{p('notLogged')}</span>}
                    {clash && !past && <span style={tag('var(--tp-warn-soft)')}>{p('clashTag')}</span>}
                    {chev}
                  </button>
                </li>
              );
            })}
            {Array.from({ length: placeholders }, (_, k) => (
              <li key={`ph${k}`}>
                <button type="button" onClick={() => navigate('plansession-new')} style={rowBtn(shown.length === 0 && k === 0)} data-testid={`plan-row-${sessions.length + k + 1}`}>
                  <span aria-hidden="true" style={num}>
                    {sessions.length + k + 1}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{p('noDate')}</span>
                    <span style={{ ...sub, fontSize: 14 }}>{p('noDrills')}</span>
                  </span>
                  <span style={tag('var(--tp-pending)')}>{p('noDateTag')}</span>
                  {chev}
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {placeholders === 0 && (
        <button
          type="button"
          onClick={() => navigate('plansession-new')}
          data-testid="plan-add-session"
          style={{
            margin: '10px 20px 0',
            minHeight: 52,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '2px dashed var(--tp-ink)',
            borderRadius: 14,
            background: 'transparent',
            color: 'var(--tp-ink)',
            fontFamily: 'inherit',
            fontSize: 16,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {p('addSession')}
        </button>
      )}
      <p style={{ margin: '14px 20px 0', fontSize: 15, color: 'var(--tp-muted)' }}>{p('parentsSee')}</p>
    </CoachScreen>
  );
}

/* ───────── PlanSession ───────── */
function DrillSheet({ exclude, onPick, onClose }: { exclude: string[]; onPick: (id: string, why: string) => void; onClose: () => void }) {
  const { p, lang } = useP();
  const { state } = useStore();
  const [q, setQ] = useState('');
  const found = useMemo(
    () =>
      state.drills
        .filter((d) => !d.archived && !exclude.includes(d.id) && (q.trim().length < 2 || matchesQuery(d, q.trim())))
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
        .slice(0, 40),
    [q, state.drills, exclude],
  );
  return (
    <Sheet title={p('pickDrill')} onClose={onClose} testId="drill-sheet">
      <label style={{ display: 'block', marginTop: 16 }}>
        <span className="sr-only">{p('searchDrills')}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={p('searchDrills')} style={S.input52} data-testid="drill-search" />
      </label>
      {found.length === 0 ? (
        <p style={{ margin: '16px 0 0', color: 'var(--tp-muted)' }}>{p('noDrillFound')}</p>
      ) : (
        <ul style={{ ...card, listStyle: 'none', margin: '12px 0 0', padding: 0, overflow: 'hidden' }}>
          {found.map((d, i) => (
            <li key={d.id}>
              <button type="button" onClick={() => onPick(d.id, d.objective)} style={rowBtn(i === 0)} data-testid={`pick-${d.id}`}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{d.name}</span>
                  <span style={{ ...sub, fontSize: 14 }}>
                    {catLabel(lang, d.category)} · {d.durationMin} min
                  </span>
                </span>
                <Icon d={<path d="M12 5v14M5 12h14" />} size={20} sw={2.4} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function firstEver(state: AppState, playerId: string) {
  return !playerLogs(state, playerId).length && !state.plans.some((x) => x.playerId === playerId && x.sessions.length);
}

export function PlanSessionPage({ param }: { param: string }) {
  const { p } = useP();
  const { state, dispatch, toast } = useStore();
  const { player, plan, cp } = usePlanning();
  const stored = param === 'new' ? undefined : state.plans.flatMap((x) => x.sessions.map((s) => ({ s, plan: x }))).find((x) => x.s.id === param);
  const own = stored?.plan ?? plan;
  const isNew = !stored;
  const [draft, setDraft] = useState<Session>(
    () =>
      stored?.s ?? {
        id: uid('sess'),
        index: (plan?.sessions.length ?? 0) + 1,
        date: '',
        title: '',
        focus: '',
        items: [],
        status: 'planned',
        coachNote: '',
        kind: player && firstEver(state, player.id) ? 'baseline' : 'training',
      },
  );
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [sure, setSure] = useState(false);
  if (!player) return <CoachPlannerPage planId="" />;
  const drills = drillMap(state);
  const back = own ? `planner-${own.id}` : 'planner';
  const total = Math.max(cp?.sessions ?? 0, (own?.sessions.length ?? 0) + (isNew ? 1 : 0));
  const minutes = draft.items.reduce((a, i) => a + (drills.get(i.drillId)?.durationMin ?? 0), 0);
  const patch = (x: Partial<Session>) => setDraft((d) => ({ ...d, ...x }));
  const move = (i: number, dir: -1 | 1) => {
    const arr = [...draft.items];
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    patch({ items: arr });
  };
  const write = (sessions: Session[]) => {
    const sorted = renumber([...sessions].sort(byWhen));
    const next: Plan = own
      ? { ...own, sessions: sorted }
      : { id: uid('plan'), playerId: player.id, name: player.name, priority: '', owner: 'coach', sharedWithCoachId: null, createdAt: new Date().toISOString(), sessions: sorted };
    dispatch({ type: 'savePlan', plan: next });
    return next;
  };
  const save = () => {
    setTried(true);
    if (!draft.date) return;
    // Merge into the latest saved plan, so changes others made meanwhile stay.
    const latest = own ? (state.plans.find((x) => x.id === own.id)?.sessions ?? []) : [];
    const s = { ...draft, title: draft.title || p('sessionWord', { n: draft.index }), court: draft.court?.trim() || undefined, focus: draft.focus.trim() };
    const saved = write([...latest.filter((x) => x.id !== s.id), s]);
    toast(p('saved'));
    navigate(`planner-${saved.id}`);
  };
  const remove = () => {
    if (!own) return;
    if (!sure) return setSure(true);
    const saved = write((state.plans.find((x) => x.id === own.id)?.sessions ?? []).filter((x) => x.id !== draft.id));
    toast(p('removed'));
    navigate(`planner-${saved.id}`);
  };
  const first = firstName(player.name);
  return (
    <CoachScreen
      testId="plan-session"
      back={back}
      footer={
        <Footer style={{ position: 'static' }}>
          {tried && !draft.date && (
            <p role="alert" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-bad)' }} data-testid="plan-need-date">
              {p('needDate')}
            </p>
          )}
          <Primary onClick={save} testId="plan-save">
            {p('save')}
          </Primary>
          {!isNew && draft.status === 'planned' && (
            <button type="button" onClick={remove} style={{ ...S.textLink, alignSelf: 'center', color: 'var(--tp-bad)', fontSize: 16 }} data-testid="plan-remove">
              {sure ? p('removeSure') : p('removeSession')}
            </button>
          )}
        </Footer>
      }
    >
      <div style={{ padding: '20px 24px 4px' }}>
        <p style={S.eyebrow}>{total ? p('sessionOf', { name: player.name, n: draft.index, total }) : p('sessionN', { name: player.name, n: draft.index })}</p>
        <h1 style={S.h1}>{p('planSession', { n: draft.index })}</h1>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, padding: '20px 20px 0' }}>
        <label style={label}>
          {p('date')}
          <input
            type="date"
            value={draft.date}
            onChange={(e) => patch({ date: e.target.value })}
            style={{ ...input, minWidth: 0, padding: '0 10px', borderColor: tried && !draft.date ? 'var(--tp-bad)' : undefined }}
            data-testid="plan-date"
          />
        </label>
        <label style={label}>
          {p('time')}
          <input
            type="time"
            value={draft.time ?? ''}
            onChange={(e) => patch({ time: /^\d{2}:\d{2}$/.test(e.target.value) ? e.target.value : undefined })}
            style={{ ...input, minWidth: 0, padding: '0 10px' }}
            data-testid="plan-time"
          />
        </label>
      </div>
      <div style={{ padding: '14px 20px 0' }}>
        <label style={label}>
          {p('court')}
          <input value={draft.court ?? ''} maxLength={40} placeholder={p('courtHint')} onChange={(e) => patch({ court: e.target.value })} style={input} data-testid="plan-court" />
        </label>
      </div>
      <div style={{ padding: '14px 20px 0' }}>
        <label style={label}>
          {p('focus')}
          <input value={draft.focus} maxLength={80} placeholder={p('focusHint')} onChange={(e) => patch({ focus: e.target.value })} style={input} data-testid="plan-focus" />
        </label>
      </div>
      <label style={{ margin: '16px 20px 0', display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={draft.kind === 'baseline'}
          onChange={(e) => patch({ kind: e.target.checked ? 'baseline' : 'training' })}
          style={{ width: 22, height: 22, marginTop: 2, flexShrink: 0, accentColor: 'var(--tp-ink)' }}
          data-testid="plan-test"
        />
        <span>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{p('test')}</span>
          <span style={{ ...sub, fontSize: 14 }}>{p('testSub', { name: first })}</span>
        </span>
      </label>
      <Head>{p('drillsMin', { n: minutes })}</Head>
      {draft.items.length > 0 && (
        <ul style={list} data-testid="plan-drills">
          {draft.items.map((it, i) => {
            const d = drills.get(it.drillId);
            const name = d?.name ?? it.drillId;
            const open = menu === it.drillId;
            return (
              <li key={it.drillId} style={{ display: 'flex', gap: 10, padding: '14px 12px 14px 8px', borderTop: i ? '1px solid var(--tp-line)' : 0 }} data-item={it.drillId}>
                <button
                  type="button"
                  aria-label={p('move', { name })}
                  aria-expanded={open}
                  onClick={() => setMenu(open ? null : it.drillId)}
                  style={{ width: 32, minHeight: 44, flexShrink: 0, border: 0, background: 'transparent', color: 'var(--tp-muted)', fontSize: 20, cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  ⋮⋮
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}>
                    {name} <span style={{ fontWeight: 400, color: 'var(--tp-muted)' }}>· {d?.durationMin ?? 0} min</span>
                  </p>
                  {open && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                      {(
                        [
                          [p('moveUp'), () => move(i, -1), i === 0],
                          [p('moveDown'), () => move(i, 1), i === draft.items.length - 1],
                          [p('remove'), () => patch({ items: draft.items.filter((x) => x.drillId !== it.drillId) }), false],
                        ] as const
                      ).map(([txt, fn, off]) => (
                        <button
                          key={txt}
                          type="button"
                          disabled={off}
                          onClick={fn}
                          style={{
                            minHeight: 40,
                            padding: '0 14px',
                            border: '2px solid var(--tp-card-line)',
                            borderRadius: 999,
                            background: 'var(--tp-surface)',
                            color: txt === p('remove') ? 'var(--tp-bad)' : 'var(--tp-ink)',
                            fontFamily: 'inherit',
                            fontSize: 15,
                            fontWeight: 700,
                            cursor: 'pointer',
                            opacity: off ? 0.4 : 1,
                          }}
                        >
                          {txt}
                        </button>
                      ))}
                    </div>
                  )}
                  <label style={{ display: 'block', marginTop: 8, fontSize: 14, fontWeight: 700, color: 'var(--tp-muted)' }}>
                    {p('why')}
                    <input
                      value={it.reason}
                      maxLength={120}
                      onChange={(e) => patch({ items: draft.items.map((x) => (x.drillId === it.drillId ? { ...x, reason: e.target.value } : x)) })}
                      style={{ ...S.input56, height: 48, marginTop: 4, fontSize: 15 }}
                    />
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setPicking(true)}
        data-testid="plan-add-drill"
        style={{
          margin: '10px 20px 0',
          minHeight: 52,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          border: '2px dashed var(--tp-ink)',
          borderRadius: 14,
          background: 'transparent',
          color: 'var(--tp-ink)',
          fontFamily: 'inherit',
          fontSize: 16,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        {p('addDrill')}
      </button>
      {!isNew && draft.date && draft.date <= todayISO() && (
        <button type="button" onClick={() => navigate(`session-${draft.id}`)} style={{ ...S.textLink, margin: '16px 20px 0', alignSelf: 'flex-start', fontSize: 16 }} data-testid="plan-run">
          {p('runLog')}
        </button>
      )}
      {picking && (
        <DrillSheet
          exclude={draft.items.map((i) => i.drillId)}
          onClose={() => setPicking(false)}
          onPick={(id, why) => {
            patch({ items: [...draft.items, { drillId: id, reason: why }] });
            setPicking(false);
          }}
        />
      )}
    </CoachScreen>
  );
}

/* ───────── Progress ───────── */
type Area = { cat: Category; stars: number; trend: 'better' | 'same' | 'lower' | 'new' };
export function areasOf(state: AppState, player: Player): { areas: Area[]; since?: string } {
  const logs = playerLogs(state, player.id).filter((l) => l.context !== 'match');
  const levels = state.settings.levelDefaults[player.level ?? 'beginner'].execution;
  const drills = drillMap(state);
  const byCat = new Map<Category, Log[]>();
  for (const l of logs) {
    const c = drills.get(l.drillId)?.category;
    if (c) byCat.set(c, [...(byCat.get(c) ?? []), l]);
  }
  const areas: Area[] = [];
  let since: string | undefined;
  for (const [cat, ls] of byCat) {
    const base = ls.filter((l) => l.context === 'baseline');
    const day = base.map((l) => l.date).sort()[0];
    if (day && (!since || day < since)) since = day;
    const first = day ? base.filter((l) => l.date === day) : [];
    const after = ls.filter((l) => !first.includes(l)).slice(-3);
    const now = stats(after.length ? after : ls).kpis.execution;
    const st = starsFor(now, levels);
    if (st === null) continue;
    if (!first.length || !after.length) {
      areas.push({ cat, stars: st, trend: first.length ? 'same' : 'new' });
      continue;
    }
    const b = stats(first).kpis.execution;
    const d = now.ok && b.ok ? now.value - b.value : 0;
    areas.push({ cat, stars: st, trend: d >= 0.05 ? 'better' : d <= -0.05 ? 'lower' : 'same' });
  }
  return { areas, since };
}

function ProgressBody({ coach, self }: { coach: boolean; self: boolean }) {
  const { p, lang } = useP();
  const { state } = useStore();
  const player = activePlayer(state);
  if (!player) return null;
  const first = firstName(player.name);
  const { areas, since } = areasOf(state, player);
  const logs = playerLogs(state, player.id);
  const drills = drillMap(state);
  const ids = Array.from(new Set(logs.map((l) => l.drillId)));
  const transfers = ids
    .map((id) => {
      const ls = logs.filter((l) => l.drillId === id);
      const pr = stats(ls.filter((l) => l.context === 'practice')).kpis.execution;
      const ma = stats(ls.filter((l) => l.context === 'match')).kpis.execution;
      return pr.ok && ma.ok && pr.value > 0 ? { id, pr, ma, r: ma.value / pr.value } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const color = { better: 'var(--tp-good)', same: 'var(--tp-muted)', lower: 'var(--tp-bad)', new: 'var(--tp-muted)' };
  return (
    <div data-testid="progress-page" style={{ paddingBottom: 32 }}>
      <div style={{ padding: '14px 20px 0' }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>
          {since ? p('since', { name: first, date: formatDate(lang, since, { day: 'numeric', month: 'short' }) }) : first}
        </p>
        <h1 style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: 32, lineHeight: 1.1, fontWeight: 800 }}>{p('progress')}</h1>
      </div>
      <p style={{ margin: '10px 20px 0', fontSize: 16, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{self ? p('leadSelf') : p('lead', { name: first })}</p>
      <Head>{p('byArea')}</Head>
      {areas.length === 0 ? (
        <p style={{ ...card, margin: '0 20px', padding: 16, borderStyle: 'dashed', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)' }} data-testid="progress-empty">
          {p('noArea')}
        </p>
      ) : (
        <ul style={list} data-testid="progress-areas">
          {areas.map((a, i) => (
            <li key={a.cat} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--tp-line)' : 0 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>{catLabel(lang, a.cat)}</span>
              <Stars n={a.stars} label={p('starsN', { n: a.stars })} />
              <span style={{ width: 84, flexShrink: 0, textAlign: 'end', fontSize: 14, fontWeight: 700, color: color[a.trend] }}>{p(a.trend)}</span>
            </li>
          ))}
        </ul>
      )}
      <Head>{p('toMatch')}</Head>
      {transfers.length === 0 ? (
        <p style={{ margin: '0 20px', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{p('toMatchNone')}</p>
      ) : (
        <div style={{ ...card, margin: '0 20px', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="progress-transfer">
          {transfers.map((x) => (
            <p key={x.id} style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>
              <strong>{drills.get(x.id)?.name ?? x.id}:</strong> {p('toMatchLine', { p: pct(x.pr), m: pct(x.ma) })}{' '}
              {x.r >= 0.95 ? p('toMatchFull', { name: self ? (isFa() ? 'شما' : 'You') : first }) : p('toMatchHow', { name: self ? (isFa() ? 'شما' : 'You') : first, how: howOften(lang, x.r) })}
            </p>
          ))}
        </div>
      )}
      {coach && ids.length > 0 && (
        <>
          <Head aside={<CoachAllLink f={p} />}>{p('byDrill')}</Head>
          <ul style={list} data-testid="progress-drills">
            {ids.map((id, i) => {
              const ls = logs.filter((l) => l.drillId === id && l.context !== 'match');
              if (!ls.length) return null;
              const base = ls.filter((l) => l.context === 'baseline');
              const day = base.map((l) => l.date).sort()[0];
              const firstLogs = day ? base.filter((l) => l.date === day) : ls.slice(0, 1);
              const b = stats(firstLogs).kpis.execution;
              const later = ls.filter((l) => !firstLogs.includes(l)).slice(-3);
              const n = stats(later.length ? later : firstLogs).kpis.execution;
              return (
                <li key={id}>
                  <button type="button" onClick={() => navigate(`drill-${id}`)} style={rowBtn(i === 0)}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, fontWeight: 700, overflowWrap: 'anywhere' }}>{drills.get(id)?.name ?? id}</span>
                      <span style={{ ...sub, fontSize: 14 }}>{ls.length === 1 ? p('test1') : p('testsN', { n: ls.length })}</span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 15, fontWeight: 700 }} dir="ltr">
                      {pct(b)} → {pct(n)}
                    </span>
                    {chev}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
const CoachAllLink = ({ f }: { f: F }) => (
  <button
    type="button"
    onClick={() => navigate('progressall')}
    data-testid="progress-all"
    style={{
      border: 0,
      padding: 0,
      background: 'transparent',
      fontFamily: 'inherit',
      fontSize: 15,
      fontWeight: 700,
      color: 'var(--tp-ink)',
      textDecoration: 'underline',
      textUnderlineOffset: 3,
      cursor: 'pointer',
      minHeight: 32,
    }}
  >
    {f('allNumbers')}
  </button>
);

/** Parents and players: inside the app's bars. */
export function ProgressPage({ self }: { self?: boolean }) {
  return <ProgressBody coach={false} self={!!self} />;
}
/** Coaches: a screen of its own, back to the player's page. */
export function CoachProgressPage() {
  const { state } = useStore();
  const coaching = useCoachCoaching();
  const player = activePlayer(state);
  const cp = player ? (coaching?.plans ?? []).find((x) => x.playerId === player.id) : undefined;
  return (
    <CoachScreen testId="coach-progress" back={backTo(cp)}>
      <ProgressBody coach self={false} />
    </CoachScreen>
  );
}
