/**
 * The coach's "run or log a session" page (online version), in the design's style. The design has no
 * screen for it: it is built from the PlanSession and CoachPlanner pieces. One "Finish session" both
 * marks the planned session done and counts it against the sessions agreed with the family.
 * The demo keeps the older page (SessionExec).
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { formatDate } from '../lib/i18n';
import { sessionText, type SessionKey } from '../lib/sessionText';
import { drillMap } from '../lib/reducer';
import { computeKpis, isOverAttempting, pct, starsFor, validateCounts } from '../lib/kpi';
import { stats } from '../lib/selectors';
import { todayISO } from '../lib/schedule';
import { uid } from '../lib/id';
import { getSocial, type SessionStatus } from '../lib/social';
import { useCanDelete } from '../components/MatchBits';
import { useCoachCoaching, useRun } from '../pages/Coaches';
import { ERROR_TYPES, KPI_KEYS, type Drill, type ErrorType, type Log, type Plan, type Session } from '../types';
import { BottomNav, ErrorLine, Footer, Outline, Primary, S, Screen, Sheet, Top } from './kit';
import { Head, Stars, card, firstName, sub } from './HomeScreens';

type T = ReturnType<typeof sessionText>;
function useT() {
  const { lang } = useStore();
  return { s: sessionText(lang), lang };
}

const list: CSSProperties = { ...card, listStyle: 'none', margin: '0 20px', padding: 0, overflow: 'hidden' };
const tag = (bg: string): CSSProperties => ({ display: 'inline-flex', alignItems: 'center', padding: '3px 10px', borderRadius: 999, background: bg, fontSize: 14, fontWeight: 700, color: 'var(--tp-ink)', flexShrink: 0 });
const num: CSSProperties = { width: 36, height: 36, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 10, background: 'var(--tp-chip)', fontWeight: 800 };
const small: CSSProperties = { margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--tp-muted)' };
const goBack = (fallback: string) => (history.length > 1 ? history.back() : navigate(fallback));

export function CoachSessionPage({ sessionId }: { sessionId: string }) {
  const { s, lang } = useT();
  const { state } = useStore();
  const coaching = useCoachCoaching();
  const found = state.plans.flatMap((plan) => plan.sessions.map((x) => ({ x, plan }))).find((v) => v.x.id === sessionId);
  if (!found) {
    return (
      <Screen testId="run-session">
        <Top onBack={() => goBack('coaching-players')} />
        <p style={{ ...S.lead, padding: '20px 24px 0' }}>{s('notFound')}</p>
        <div style={{ flexGrow: 1 }} />
        <BottomNav kind="coach" active="coaching" />
      </Screen>
    );
  }
  const { x: session, plan } = found;
  const player = state.players.find((p) => p.id === plan.playerId);
  const name = player?.name ?? plan.name;
  const cp = (coaching?.plans ?? []).find((c) => c.playerId === plan.playerId);
  const total = Math.max(cp?.sessions ?? 0, plan.sessions.length);
  const drills = drillMap(state);
  const logs = state.logs.filter((l) => l.sessionId === session.id);
  const today = todayISO();
  const status =
    session.status === 'completed'
      ? [s('stHeld'), 'var(--tp-good-soft)']
      : session.status === 'skipped'
        ? [s('stSkipped'), 'var(--tp-warn-soft)']
        : session.date === today
          ? [s('stToday'), 'var(--tp-lime)']
          : [s('stPlanned'), 'var(--tp-chip)'];
  const minutes = session.items.reduce((a, i) => a + (drills.get(i.drillId)?.durationMin ?? 0), 0);
  return (
    <Screen testId="run-session">
      <Top onBack={() => goBack(`planner-${plan.id}`)} />
      <div style={{ padding: '20px 24px 0' }}>
        <p style={S.eyebrow}>{total ? s('sessionOf', { name, n: session.index, total }) : s('sessionN', { name, n: session.index })}</p>
        <h1 style={S.h1}>{s('title', { n: session.index })}</h1>
        <p style={{ ...S.lead, marginTop: 8 }} data-testid="run-when">
          {[formatDate(lang, session.date, { weekday: 'long', day: 'numeric', month: 'long' }) + (session.time ? ` · ${session.time}` : ''), session.court].filter(Boolean).join(' · ')}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <span style={tag(status[1])} data-testid="run-status">
            {status[0]}
          </span>
          {session.kind === 'baseline' && <span style={tag('var(--tp-accent-soft)')}>{s('testTag')}</span>}
          {session.focus && <span style={{ fontSize: 16, fontWeight: 700 }}>{session.focus}</span>}
        </div>
        {session.status === 'planned' && (
          <button type="button" onClick={() => navigate(`plansession-${session.id}`)} style={{ ...S.textLink, fontSize: 16, paddingInline: 0 }} data-testid="run-edit">
            {s('editPlan')}
          </button>
        )}
      </div>
      {session.kind === 'match-eval' && <p style={{ margin: '16px 20px 0', padding: 14, borderRadius: 14, background: 'var(--tp-chip)', fontSize: 15, lineHeight: 1.45 }}>{s('matchNote')}</p>}

      <Head>{minutes ? `${s('drills')} · ${s('minutes', { n: minutes })}` : s('drills')}</Head>
      {session.items.length === 0 ? (
        <div style={{ ...card, margin: '0 20px', padding: 16 }} data-testid="run-no-drills">
          <p style={{ margin: 0, fontSize: 16 }}>{s('noDrills')}</p>
          <button type="button" onClick={() => navigate(`plansession-${session.id}`)} style={{ ...S.textLink, fontSize: 16, paddingInline: 0, paddingBottom: 0 }}>
            {s('addInPlan')}
          </button>
        </div>
      ) : (
        <ul style={list} data-testid="run-drills">
          {session.items.map((it, i) => {
            const d = drills.get(it.drillId);
            if (!d) return null;
            return <DrillRow key={it.drillId} n={i + 1} drill={d} session={session} playerId={plan.playerId} playerName={firstName(name)} reason={it.reason} logs={logs.filter((l) => l.drillId === d.id)} />;
          })}
        </ul>
      )}

      <FamilyNote plan={plan} session={session} />
      <div style={{ flexGrow: 1, minHeight: 24 }} />
      <FinishFooter plan={plan} session={session} cp={cp ? { id: cp.id, sessions: cp.sessions, used: cp.used } : undefined} />
      <BottomNav kind="coach" active="coaching" />
    </Screen>
  );
}

/* ───────── one drill: open it to count and save a result ───────── */
const emptyErrors = (): Record<ErrorType, number> => ({ net: 0, long: 0, wide: 0, wrongChoice: 0, late: 0, other: 0 });

function DrillRow({ n, drill, session, playerId, playerName, reason, logs }: { n: number; drill: Drill; session: Session; playerId: string; playerName: string; reason: string; logs: Log[] }) {
  const { s } = useT();
  const { state, dispatch, toast } = useStore();
  const canDelete = useCanDelete();
  const done = session.status !== 'planned';
  const ctx0: Log['context'] = session.kind === 'baseline' ? 'baseline' : session.kind === 'match-eval' ? 'match' : 'practice';
  const [open, setOpen] = useState(n === 1 && !done);
  const [ctx, setCtx] = useState<Log['context']>(ctx0);
  const [c, setC] = useState({ eligible: 0, attempts: 0, correctDecisions: 0, successful: 0 });
  const [errors, setErrors] = useState(emptyErrors());
  const [notes, setNotes] = useState('');
  const [sure, setSure] = useState('');
  const errs = validateCounts(c);
  const bad = (f: string) => errs.some((e) => e.startsWith(f + ':'));
  const live = computeKpis(c);
  const levels = drill.thresholds;
  const all = stats(logs);
  const id = drill.id;
  const save = () => {
    if (errs.length || c.eligible + c.attempts === 0) return;
    dispatch({ type: 'addLog', log: { id: uid('log'), playerId, drillId: id, sessionId: session.id, date: session.date, context: ctx, ...c, errors, notes: notes.trim(), createdAt: new Date().toISOString() } });
    toast(s('resultSaved'));
    setC({ eligible: 0, attempts: 0, correctDecisions: 0, successful: 0 });
    setErrors(emptyErrors());
    setNotes('');
  };
  return (
    <li style={{ borderTop: n > 1 ? '1px solid var(--tp-line)' : 0 }} data-drill={id}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid={`run-drill-${id}`}
        style={{ width: '100%', display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', border: 0, background: 'transparent', color: 'var(--tp-ink)', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' }}
      >
        <span style={num}>{n}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>
            {drill.name} <span style={{ fontWeight: 400, color: 'var(--tp-muted)' }}>· {s('minutes', { n: drill.durationMin })}</span>
          </span>
          {reason && <span style={sub}>{reason}</span>}
        </span>
        {logs.length > 0 && <span style={tag('var(--tp-good-soft)')}>{s('loggedN', { n: logs.length })}</span>}
        <span aria-hidden="true" style={{ fontSize: 18, color: 'var(--tp-muted)', transform: open ? 'rotate(180deg)' : undefined }}>
          ⌄
        </span>
      </button>
      {open && (
        <div style={{ padding: '0 16px 18px' }}>
          <p style={{ margin: 0, padding: 12, borderRadius: 12, background: 'var(--tp-chip)', fontSize: 15, lineHeight: 1.45 }}>
            <strong>{s('when')}</strong> {drill.eligibility}{' '}
            <button type="button" onClick={() => navigate(`drill-${id}`)} style={{ ...S.textLink, padding: 0, fontSize: 15 }}>
              {s('seeDrill')}
            </button>
          </p>
          <fieldset style={{ border: 0, margin: '16px 0 0', padding: 0, minWidth: 0 }}>
            <legend style={{ ...S.label, padding: 0, marginBottom: 8 }}>{s('where')}</legend>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['baseline', 'practice', 'match'] as const).map((x) => (
                <label key={x} className="opt opt-box" style={{ fontSize: 16, padding: '0 6px', minHeight: 48 }} data-testid={`ctx-${id}-${x}`}>
                  <input type="radio" name={`ctx-${id}`} checked={ctx === x} onChange={() => setCtx(x)} />
                  {s(`ctx_${x}` as SessionKey)}
                </label>
              ))}
            </div>
          </fieldset>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 12, marginTop: 16 }}>
            <Stepper id={`${id}-eligible`} label={s('eligible')} hint={s('eligibleSub')} value={c.eligible} onChange={(v) => setC({ ...c, eligible: v })} />
            <Stepper id={`${id}-attempts`} label={s('attempts')} hint={s('attemptsSub')} value={c.attempts} onChange={(v) => setC({ ...c, attempts: v })} />
            <Stepper id={`${id}-decisions`} label={s('decisions')} hint={s('decisionsSub')} value={c.correctDecisions} onChange={(v) => setC({ ...c, correctDecisions: v })} bad={bad('correctDecisions')} />
            <Stepper id={`${id}-successful`} label={s('successful')} hint={s('successfulSub')} value={c.successful} onChange={(v) => setC({ ...c, successful: v })} bad={bad('successful')} />
          </div>
          {bad('correctDecisions') && <ErrorLine style={{ margin: '12px 0 0' }}>{s('errGtAttempts')}</ErrorLine>}
          {bad('successful') && <ErrorLine style={{ margin: '12px 0 0' }}>{s('errGtDecisions')}</ErrorLine>}
          {isOverAttempting(c) && (
            <p style={{ margin: '12px 0 0', padding: 12, borderRadius: 12, background: 'var(--tp-warn-soft)', fontSize: 15, fontWeight: 700 }} data-testid={`forcing-${id}`}>
              {s('forcing', { name: playerName })}
            </p>
          )}
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', fontSize: 16, fontWeight: 700, textDecoration: 'underline', minHeight: 32 }}>{s('misses')}</summary>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 12, marginTop: 10 }}>
              {ERROR_TYPES.map((et) => (
                <Stepper key={et} id={`${id}-err-${et}`} label={s(`err_${et}` as SessionKey)} value={errors[et]} onChange={(v) => setErrors({ ...errors, [et]: v })} />
              ))}
            </div>
          </details>
          <label style={{ display: 'block', marginTop: 14, ...S.label }}>
            {s('notes')}
            <input id={`${id}-notes`} value={notes} maxLength={200} placeholder={s('notesHint')} onChange={(e) => setNotes(e.target.value)} style={{ ...S.input52, marginTop: 6 }} />
          </label>
          <p style={{ ...small, marginTop: 16 }}>{s('thisRound')}</p>
          <Kpis s={s} k={live} levels={levels} testId={`live-${id}`} />
          <Outline onClick={save} disabled={errs.length > 0 || c.eligible + c.attempts === 0} testId={`save-log-${id}`} style={{ marginTop: 14, ...(errs.length > 0 || c.eligible + c.attempts === 0 ? { opacity: 0.45, cursor: 'default' } : null) }}>
            {s('saveResult')}
          </Outline>
          {logs.length > 0 && (
            <div style={{ marginTop: 18 }} data-testid={`results-${id}`}>
              <p style={small}>{s('results')}</p>
              <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
                {logs.map((l) => (
                  <li key={l.id} data-log-id={l.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid var(--tp-line)', fontSize: 15 }}>
                    <span style={tag(l.context === 'match' ? 'var(--tp-lime)' : l.context === 'baseline' ? 'var(--tp-accent-soft)' : 'var(--tp-chip)')}>{s(`ctx_${l.context}` as SessionKey)}</span>
                    <span className="num">
                      {l.eligible} · {l.attempts} · {l.correctDecisions} · {l.successful}
                    </span>
                    {l.notes && <span style={{ flex: 1, minWidth: 0, color: 'var(--tp-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.notes}</span>}
                    {canDelete(l) && state.settings.role !== 'parent' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (sure !== l.id) return setSure(l.id);
                          dispatch({ type: 'deleteLog', id: l.id });
                          toast(s('removed'));
                        }}
                        style={{ ...S.textLink, marginInlineStart: 'auto', padding: '6px 0', fontSize: 15, color: 'var(--tp-bad)' }}
                      >
                        {sure === l.id ? s('removeSure') : s('remove')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {logs.length > 1 && <Kpis s={s} k={all.kpis} levels={levels} />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Kpis({ s, k, levels, testId }: { s: T; k: ReturnType<typeof computeKpis>; levels: Drill['thresholds']; testId?: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginTop: 8 }} data-testid={testId}>
      {KPI_KEYS.map((key) => {
        const st = starsFor(k[key], levels[key]);
        return (
          <div key={key} style={{ padding: '10px 8px', borderRadius: 12, background: 'var(--tp-bg)', border: '1px solid var(--tp-line)', textAlign: 'center', minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--tp-muted)', overflowWrap: 'anywhere' }}>{s(`k_${key}` as SessionKey)}</p>
            <p className="num" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 800 }}>
              {pct(k[key])}
            </p>
            {st !== null && (
              <div style={{ marginTop: 4, display: 'flex', justifyContent: 'center' }}>
                <Stars n={st} label={`${st}/3`} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Stepper({ id, label, hint, value, onChange, bad }: { id: string; label: string; hint?: string; value: number; onChange: (n: number) => void; bad?: boolean }) {
  const btn: CSSProperties = { width: 44, flexShrink: 0, border: 0, background: 'transparent', color: 'var(--tp-ink)', fontSize: 24, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={id} style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>
        {label}
      </label>
      {hint && <span style={{ display: 'block', fontSize: 13, color: 'var(--tp-muted)', lineHeight: 1.3, minHeight: 34 }}>{hint}</span>}
      <div style={{ display: 'flex', height: 52, marginTop: 6, border: `2px solid ${bad ? 'var(--tp-bad)' : 'var(--tp-field)'}`, borderRadius: 12, background: 'var(--tp-surface)', overflow: 'hidden', boxSizing: 'border-box' }}>
        <button type="button" aria-label={`${label} −1`} onClick={() => onChange(Math.max(0, value - 1))} style={btn}>
          −
        </button>
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          aria-invalid={bad || undefined}
          value={String(value)}
          onChange={(e) => {
            const v = parseInt(e.target.value.replace(/\D/g, '') || '0', 10);
            onChange(Number.isFinite(v) ? v : 0);
          }}
          className="num"
          style={{ flex: 1, minWidth: 0, border: 0, borderInline: '1px solid var(--tp-line)', background: 'transparent', textAlign: 'center', fontSize: 20, fontWeight: 700, color: 'var(--tp-ink)', fontFamily: 'inherit' }}
        />
        <button type="button" aria-label={`${label} +1`} onClick={() => onChange(value + 1)} style={btn}>
          +
        </button>
      </div>
    </div>
  );
}

/* ───────── note for the family ───────── */
function FamilyNote({ plan, session }: { plan: Plan; session: Session }) {
  const { s } = useT();
  const { dispatch, toast } = useStore();
  const [note, setNote] = useState(session.coachNote);
  useEffect(() => setNote(session.coachNote), [session.id, session.coachNote]);
  const changed = note.trim() !== session.coachNote;
  return (
    <>
      <Head>{s('family')}</Head>
      <div style={{ padding: '0 20px' }}>
        <textarea
          id="coach-note"
          rows={3}
          value={note}
          maxLength={400}
          placeholder={s('familyHint')}
          onChange={(e) => setNote(e.target.value)}
          aria-label={s('family')}
          style={{ ...S.input56, height: 'auto', padding: '14px 16px', lineHeight: 1.45, resize: 'vertical' }}
        />
        {changed && (
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'setSessionNote', planId: plan.id, sessionId: session.id, note: note.trim() });
              toast(s('saved'));
            }}
            style={{ ...S.textLink, fontSize: 16, paddingInline: 0 }}
            data-testid="save-note"
          >
            {s('saveNote')}
          </button>
        )}
      </div>
    </>
  );
}

/* ───────── finish: held / didn't come / cancelled ───────── */
function FinishFooter({ plan, session, cp }: { plan: Plan; session: Session; cp?: { id: string; sessions: number | null; used: number } }) {
  const { s } = useT();
  const { dispatch, toast } = useStore();
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<SessionStatus>('held');
  const { busy, error, run } = useRun();
  const total = cp?.sessions ?? 0;
  const full = !!cp && cp.sessions !== null && cp.used >= cp.sessions;
  const mark = () => {
    dispatch({ type: 'setSessionStatus', planId: plan.id, sessionId: session.id, status: status === 'held' ? 'completed' : 'skipped' });
    toast(s('done'));
    setAsking(false);
  };
  const finish = () => {
    if (busy) return;
    const social = getSocial();
    // Count it with the family's agreement (a cancelled session is recorded but not counted).
    if (cp && social && !(full && status !== 'cancelled')) void run(() => social.logSession(cp.id, session.date, status, session.coachNote.slice(0, 200)), mark);
    else mark();
  };
  if (session.status !== 'planned') {
    return (
      <Footer style={{ position: 'static' }}>
        <p style={{ margin: 0, fontSize: 16, fontWeight: 700 }} data-testid="run-finished">
          {session.status === 'completed' ? s('finishedHeld') : s('finishedNot')}
        </p>
        <Outline onClick={() => dispatch({ type: 'setSessionStatus', planId: plan.id, sessionId: session.id, status: 'planned' })} testId="reopen-session">
          {s('reopen')}
        </Outline>
        {cp && <p style={{ margin: 0, fontSize: 14, color: 'var(--tp-muted)' }}>{s('reopenSub')}</p>}
      </Footer>
    );
  }
  return (
    <Footer style={{ position: 'static' }}>
      <Primary onClick={() => setAsking(true)} testId="complete-session">
        {s('finish')}
      </Primary>
      {asking && (
        <Sheet title={s('finishQ')} onClose={() => setAsking(false)} testId="finish-sheet">
          <div style={{ display: 'flex', gap: 8 }}>
            {(['held', 'no_show', 'cancelled'] as SessionStatus[]).map((x) => (
              <label key={x} className="opt opt-box" style={{ fontSize: 16, padding: '0 6px', textAlign: 'center' }} data-testid={`finish-${x}`}>
                <input type="radio" name="finish" checked={status === x} onChange={() => setStatus(x)} />
                {x === 'held' ? s('held') : x === 'no_show' ? s('noShow') : s('cancelled')}
              </label>
            ))}
          </div>
          <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.45, color: 'var(--tp-muted)' }} data-testid="finish-count">
            {status === 'cancelled' ? s('notCounted') : full ? s('fullNote', { total }) : total ? s('counted', { total }) : s('countedFree')}
          </p>
          {error && <ErrorLine style={{ margin: '12px 0 0' }}>{error}</ErrorLine>}
          <Primary onClick={finish} disabled={busy} testId="finish-save" style={{ marginTop: 18 }}>
            {busy ? '…' : s('finish')}
          </Primary>
        </Sheet>
      )}
    </Footer>
  );
}
