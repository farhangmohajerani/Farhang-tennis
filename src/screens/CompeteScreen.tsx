/**
 * Matches & tournaments (online version), from the design's MatchHistory and NewTournaments screens,
 * joined on one page with underline tabs (Farhang's call): the tabs are navigation, the lime button is
 * the one action, and the navy pills above stay the player switch.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { formatDate, type DictKey } from '../lib/i18n';
import { activePlayer } from '../lib/reducer';
import { todayISO } from '../lib/schedule';
import { chartedStats, daysBetween, evaluateTournament, matchesOfPlayer, phaseOf } from '../lib/competition';
import { METRIC_META, metricValue, summary } from '../lib/match';
import type { GoalMetric, Match, Tournament } from '../types';
import { roundLabel, scoreLine, surfaceLabel, useCanChart, useCanEdit, useMatchRights } from '../components/MatchBits';
import { fmtMetric, metricLabel } from '../pages/TournamentDetail';
import { NewTournament } from '../pages/Compete';
import { Head, btnReset, card, chev, firstName, sub, useH } from './HomeScreens';
import { Icon, S, isFa } from './kit';

const SEASON_METRICS: GoalMetric[] = ['firstServeIn', 'firstServeWon', 'secondServeWon', 'returnPointsWon', 'breakPointsSaved', 'doubleFaults', 'winners', 'unforcedErrors'];
const PLUS = <path d="M12 5v14M5 12h14" />;
const list: CSSProperties = { ...card, listStyle: 'none', margin: '0 20px', padding: 0, overflow: 'hidden' };
const row = (first: boolean): CSSProperties => ({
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
const tag = (bg: string, color: string): CSSProperties => ({ display: 'inline-block', marginTop: 6, padding: '2px 10px', borderRadius: 999, background: bg, color, fontSize: 13, fontWeight: 700 });
const dash = (s: string) => s.replace(/-/g, '–').replace(/ +/g, ', ');

/** The underline tabs: Matches | Tournaments, with how many of each. */
function Tabs({ tab, counts }: { tab: 'matches' | 'tournaments'; counts: Record<'matches' | 'tournaments', number> }) {
  const { t } = useStore();
  return (
    <nav aria-label={t('competeTitle')} style={{ display: 'flex', margin: '16px 20px 0', borderBottom: '1px solid var(--tp-card-line)' }}>
      {(['matches', 'tournaments'] as const).map((k) => {
        const on = tab === k;
        return (
          <a
            key={k}
            href={`#${k}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(k);
            }}
            aria-current={on ? 'page' : undefined}
            data-testid={`tab-${k}`}
            style={{
              flex: 1,
              minHeight: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              marginBottom: -1,
              borderBottom: `3px solid ${on ? 'var(--tp-ink)' : 'transparent'}`,
              color: on ? 'var(--tp-ink)' : 'var(--tp-muted)',
              fontSize: 17,
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            {t(`tab_${k}` as DictKey)}
            <span
              style={{
                minWidth: 22,
                padding: '0 6px',
                borderRadius: 999,
                background: on ? 'var(--tp-ink)' : 'var(--tp-chip)',
                color: on ? 'var(--tp-surface)' : 'var(--tp-muted)',
                fontSize: 13,
                lineHeight: '20px',
                textAlign: 'center',
              }}
            >
              {counts[k]}
            </span>
          </a>
        );
      })}
    </nav>
  );
}

/** The one action of the tab, in lime so it never reads like a tab or the player pills. */
function Action({ children, onClick, testId }: { children: string; onClick: () => void; testId: string }) {
  return (
    <div style={{ padding: '16px 20px 0' }}>
      <button type="button" onClick={onClick} data-testid={testId} style={{ ...S.lime, gap: 8 }}>
        <Icon d={PLUS} size={22} sw={2.6} color="currentColor" />
        {children}
      </button>
    </div>
  );
}

/** A live match: green, with the score, "Continue charting" for the scorer and "Follow live" for the rest. */
function LiveRow({ m, name, other }: { m: Match; name: string; other?: boolean }) {
  const { h } = useH();
  const { t, dispatch } = useStore();
  const { canEdit } = useMatchRights(m);
  return (
    <button
      type="button"
      onClick={() => {
        // Another player's match (a coach with several): switch to that player first.
        if (other) dispatch({ type: 'setActivePlayer', id: m.playerId });
        navigate(`match-${m.id}`);
      }}
      data-testid={other ? 'live-elsewhere-item' : 'live-banner'}
      style={{
        ...btnReset,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '14px 16px',
        marginTop: 16,
        border: 0,
        borderRadius: 16,
        background: 'var(--tp-good)',
        color: 'var(--tp-surface)',
      }}
    >
      <span aria-hidden="true" className="live-dot" style={{ width: 12, height: 12, flexShrink: 0, borderRadius: 999, background: '#fff' }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 800, letterSpacing: '0.06em' }}>{h('liveCaps')}</span>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{h('vsLine', { a: name, b: m.opponent || h('opponent') })}</span>
        <span style={{ display: 'block', fontSize: 15 }}>
          <span dir="ltr">{dash(scoreLine(m, t))}</span> · {canEdit ? t('continueCharting') : t('followLive')}
        </span>
      </span>
      <Icon d={<path d="M9 6l6 6-6 6" />} size={22} sw={2.4} color="currentColor" style={{ flexShrink: 0, transform: isFa() ? 'scaleX(-1)' : undefined }} />
    </button>
  );
}

/** One finished (or stopped) match: W / L, the score, who, and where. */
function MatchLine({ m, first }: { m: Match; first: boolean }) {
  const { h, lang } = useH();
  const { state, t } = useStore();
  const s = summary(m);
  const won = s.winner === 'p';
  const tour = m.tournamentId ? state.tournaments.find((x) => x.id === m.tournamentId) : undefined;
  const where = m.kind === 'practice' ? h('practice') : [tour?.name ?? t('kind_official'), m.round ? roundLabel(t, m.round) : ''].filter(Boolean).join(' · ');
  const meta = [where, formatDate(lang, m.date, { weekday: 'short', day: 'numeric', month: 'short' }), m.mode === 'live' ? t('charted') : ''].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" onClick={() => navigate(`match-${m.id}`)} data-match-id={m.id} style={row(first)}>
        <span
          aria-label={s.winner ? (won ? h('won') : h('lost')) : h('noResult')}
          style={{
            width: 36,
            height: 36,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            borderRadius: 10,
            background: won ? 'var(--tp-lime)' : 'var(--tp-chip)',
            color: won ? 'var(--tp-lime-ink)' : 'var(--tp-ink)',
            fontWeight: 800,
          }}
        >
          {s.winner ? (won ? (isFa() ? 'ب' : 'W') : isFa() ? 'خ' : 'L') : '–'}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>
            <span dir="ltr">{dash(scoreLine(m, t))}</span> <span style={{ fontWeight: 400, color: 'var(--tp-muted)' }}>{h('vsName', { name: m.opponent.trim() || h('opponent') })}</span>
          </span>
          <span style={{ ...sub, fontSize: 14 }}>{meta}</span>
        </span>
        {chev}
      </button>
    </li>
  );
}

type Filter = 'all' | 'tour' | 'practice';
function MatchesTab({ matches, name }: { matches: Match[]; name: string }) {
  const { h } = useH();
  const { state, t } = useStore();
  const elsewhere = state.matches.filter((m) => m.status === 'live' && m.playerId !== state.settings.activePlayerId);
  const [filter, setFilter] = useState<Filter>('all');
  const live = matches.filter((m) => m.status === 'live');
  const done = matches.filter((m) => m.status !== 'live');
  const official = done.filter((m) => m.kind !== 'practice');
  const both = official.length > 0 && official.length < done.length;
  const shown = !both || filter === 'all' ? done : filter === 'tour' ? official : done.filter((m) => m.kind === 'practice');
  const record = done.reduce(
    (acc, m) => {
      const w = summary(m).winner;
      if (w === 'p') acc.w++;
      else if (w === 'o') acc.l++;
      return acc;
    },
    { w: 0, l: 0 },
  );
  const st = chartedStats(matches);
  return (
    <>
      {live.map((m) => (
        <LiveRow key={m.id} m={m} name={name} />
      ))}
      {elsewhere.map((m) => (
        <LiveRow key={m.id} m={m} name={firstName(state.players.find((p) => p.id === m.playerId)?.name ?? t('player'))} other />
      ))}
      {both && (
        <div role="group" aria-label={h('showTabs')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '20px 20px 0' }}>
          {(['all', 'tour', 'practice'] as const).map((k) => {
            const on = filter === k;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(k)}
                data-testid={`filter-${k}`}
                style={{
                  minHeight: 40,
                  padding: '0 14px',
                  border: `2px solid ${on ? 'var(--tp-ink)' : 'var(--tp-card-line)'}`,
                  borderRadius: 999,
                  background: on ? 'var(--tp-chip)' : 'var(--tp-surface)',
                  color: 'var(--tp-ink)',
                  fontFamily: 'inherit',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {h(k === 'all' ? 'fAll' : k === 'tour' ? 'fTour' : 'fPractice')}
              </button>
            );
          })}
        </div>
      )}
      <div style={{ height: 14 }} />
      {done.length === 0 ? (
        <p style={{ ...card, margin: '0 20px', padding: 16, borderStyle: 'dashed', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)' }} data-testid="no-matches">
          {h('noMatchesYet')}
        </p>
      ) : (
        <ul style={list} data-testid="match-list">
          {shown.map((m, i) => (
            <MatchLine key={m.id} m={m} first={i === 0} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <>
          <Head
            aside={
              <span style={{ fontSize: 15, color: 'var(--tp-muted)' }} data-testid="record">
                {h('record', { w: record.w, l: record.l })}
              </span>
            }
          >
            {h('stats')}
          </Head>
          {st.matches === 0 ? (
            <p style={{ margin: '0 20px', fontSize: 15, lineHeight: 1.5, color: 'var(--tp-muted)' }}>{t('noChartedYet')}</p>
          ) : (
            <>
              <div style={{ margin: '0 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }} data-testid="season-stats">
                {SEASON_METRICS.map((mm) => {
                  const v = metricValue(mm, st);
                  return (
                    <div key={mm} style={{ ...card, padding: 14, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 14, color: 'var(--tp-muted)', overflowWrap: 'anywhere' }}>{metricLabel(t, mm)}</p>
                      <p style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: 24, fontWeight: 800 }}>{v === null ? '—' : fmtMetric(mm, v)}</p>
                      {METRIC_META[mm].unit === 'perMatch' && <p style={{ margin: 0, fontSize: 13, color: 'var(--tp-muted)' }}>{t('perMatchUnit')}</p>}
                    </div>
                  );
                })}
              </div>
              <p style={{ margin: '8px 20px 0', fontSize: 14, color: 'var(--tp-muted)' }}>{t('chartedMatchesN', { n: st.matches })}</p>
            </>
          )}
        </>
      )}
    </>
  );
}

function TourLine({ tour, first }: { tour: Tournament; first: boolean }) {
  const { h, lang } = useH();
  const { state, t } = useStore();
  const today = todayISO();
  const phase = phaseOf(tour, today);
  const ev = evaluateTournament(state, tour, today);
  const end = formatDate(lang, tour.end, { day: 'numeric', month: 'short' });
  const dates = tour.start === tour.end ? end : `${formatDate(lang, tour.start, { day: 'numeric', ...(tour.start.slice(0, 7) === tour.end.slice(0, 7) ? {} : { month: 'short' }) })}–${end}`;
  const line = [dates, tour.surface ? surfaceLabel(t, tour.surface) : '', tour.category, phase === 'done' && ev.reached ? roundLabel(t, ev.reached) : ''].filter(Boolean).join(' · ');
  const met = ev.evals.filter((x) => x.ev.status === 'met').length;
  const n = daysBetween(today, tour.start);
  return (
    <li>
      <button type="button" onClick={() => navigate(`tournament-${tour.id}`)} data-tournament-id={tour.id} style={row(first)}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 17, fontWeight: 700, overflowWrap: 'anywhere' }}>{tour.name}</span>
          <span style={sub}>{line}</span>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {phase === 'live' && <span style={tag('var(--tp-good-soft)', 'var(--tp-good)')}>{h('onNow')}</span>}
            {phase === 'upcoming' && <span style={tag('var(--tp-accent-soft)', 'var(--tp-link)')}>{n === 1 ? h('tomorrow') : h('inDays', { n })}</span>}
            {(ev.record.won > 0 || ev.record.lost > 0) && <span style={tag('var(--tp-chip)', 'var(--tp-muted)')}>{h('winsLosses', { w: ev.record.won, l: ev.record.lost })}</span>}
            {tour.goals.length > 0 && <span style={tag('var(--tp-chip)', 'var(--tp-muted)')}>{h('goalsOf', { met, n: tour.goals.length })}</span>}
          </span>
        </span>
        {chev}
      </button>
    </li>
  );
}

function TournamentsTab({ tournaments }: { tournaments: Tournament[] }) {
  const { h } = useH();
  const today = todayISO();
  const upcoming = tournaments.filter((x) => x.end >= today).sort((a, b) => a.start.localeCompare(b.start));
  const past = tournaments.filter((x) => x.end < today).sort((a, b) => b.start.localeCompare(a.start));
  return (
    <>
      <Head>{h('comingUp')}</Head>
      {upcoming.length === 0 ? (
        <p style={{ ...card, margin: '0 20px', padding: 16, borderStyle: 'dashed', fontSize: 15, color: 'var(--tp-muted)' }}>{h('noToursYet')}</p>
      ) : (
        <ul style={list} data-testid="upcoming-tournaments">
          {upcoming.map((x, i) => (
            <TourLine key={x.id} tour={x} first={i === 0} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <>
          <Head>{h('pastTours')}</Head>
          <ul style={list} data-testid="past-tournaments">
            {past.map((x, i) => (
              <TourLine key={x.id} tour={x} first={i === 0} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function CompeteScreen({ tab }: { tab: 'matches' | 'tournaments' }) {
  const { h } = useH();
  const { state, t } = useStore();
  const player = activePlayer(state);
  const canEdit = useCanEdit();
  const canChart = useCanChart();
  const [adding, setAdding] = useState(false);
  const matches = useMemo(() => (player ? matchesOfPlayer(state, player.id).reverse() : []), [state, player]);
  if (!player) return <p style={{ margin: '32px 20px', fontSize: 16, color: 'var(--tp-muted)' }}>{t('noPlayerYet')}</p>;
  const tournaments = state.tournaments.filter((x) => x.playerId === player.id);
  return (
    <div style={{ paddingBottom: 32 }} data-testid="compete">
      <div style={{ padding: '14px 20px 0' }}>
        {/* With several players the pills above already say whose page this is. */}
        {state.players.length < 2 && <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>{firstName(player.name)}</p>}
        <h1 style={{ margin: 0, fontFamily: S.display, fontSize: 28, lineHeight: 1.15, fontWeight: 800 }}>{t('competeTitle')}</h1>
      </div>
      <Tabs tab={tab} counts={{ matches: matches.length, tournaments: tournaments.length }} />
      {tab === 'matches' ? (
        <>
          {canChart && (
            <Action onClick={() => navigate('newmatch')} testId="new-match">
              {h('startMatch')}
            </Action>
          )}
          <MatchesTab matches={matches} name={firstName(player.name)} />
        </>
      ) : (
        <>
          {canEdit && !adding && (
            <Action onClick={() => setAdding(true)} testId="open-new-tournament">
              {h('addTour')}
            </Action>
          )}
          {adding && (
            <div className="nodk" style={{ margin: '16px 20px 0' }}>
              <NewTournament playerId={player.id} onClose={() => setAdding(false)} />
            </div>
          )}
          <TournamentsTab tournaments={tournaments} />
        </>
      )}
    </div>
  );
}
