import { useStore } from '../lib/store';
import { KPI_KEYS, type Match } from '../types';
import { formatDate, type DictKey } from '../lib/i18n';
import { href, navigate } from '../lib/router';
import { useFamilyCoaching } from './Coaches';
import { activePlayer, drillMap } from '../lib/reducer';
import { playerLogs, stats } from '../lib/selectors';
import { findConflicts, todayISO } from '../lib/schedule';
import { Badge, Card, Empty, Icon, KpiTile, PageHeader, SectionTitle } from '../components/ui';
import { PlayerForm } from '../components/Players';
import { ParentConnect } from '../components/ParentLink';
import { CoachRequestsBanner } from '../components/TeamPanel';
import { FindCoachCard, FindPlayersCard, IncomingRequestsCard, useMe, useSocialState, VerifiedBadge, WhoLine } from '../components/Social';
import { getSocial } from '../lib/social';
import { Guide, NotifyPrompt, PlanSwitcher, usePlanChoice } from '../components/Onboarding';
import { daysBetween, matchesOfPlayer } from '../lib/competition';
import { LiveElsewhere, ResultBadge, scoreLine, useCanChart } from '../components/MatchBits';

function MatchesCard({ playerId }: { playerId: string }) {
  const { state, t, lang } = useStore();
  const all = matchesOfPlayer(state, playerId);
  const live = all.filter((m) => m.status === 'live');
  const last = [...all].reverse().find((m) => m.status === 'done');
  const canChart = useCanChart();
  return (
    <Card className="p-5">
      <SectionTitle aside={<a href={href('matches')} className="text-sm font-semibold text-accent">{t('nav_matches')} →</a>}>{t('matchesCard')}</SectionTitle>
      <div className="flex flex-col gap-2" data-testid="dash-matches">
        {live.map((m) => (
          <a key={m.id} href={href(`match-${m.id}`)} className="flex flex-wrap items-center gap-2 rounded-xl bg-bad-soft p-2.5 text-sm">
            <ResultBadge m={m} />
            <span className="font-semibold">{t('vsName', { name: m.opponent || t('opponent') })}</span>
            <span className="num ms-auto font-mono font-semibold" dir="ltr">{scoreLine(m, t)}</span>
          </a>
        ))}
        {last ? (
          <a href={href(`match-${last.id}`)} className="flex flex-wrap items-center gap-2 text-sm hover:text-accent">
            <span className="eyebrow w-full">{t('lastMatch')} · {formatDate(lang, last.date, { day: 'numeric', month: 'short' })}</span>
            <ResultBadge m={last} />
            <span className="num font-mono font-semibold" dir="ltr">{scoreLine(last, t)}</span>
            <span className="min-w-0 flex-1 truncate">{t('vsName', { name: last.opponent || t('opponent') })}</span>
          </a>
        ) : (
          !live.length && <p className="text-sm text-muted">{t('noMatches')}</p>
        )}
        {canChart && (
          <a href={href('newmatch')} className="mt-1 inline-flex h-9 items-center self-start rounded-full border border-line px-3.5 text-sm font-semibold hover:border-accent">
            + {t('newMatch')}
          </a>
        )}
      </div>
    </Card>
  );
}

/** A live match, big: the one thing a family wants to see first. */
function LiveCard({ m, name }: { m: Match; name: string }) {
  const { t } = useStore();
  return (
    <a href={href(`match-${m.id}`)} className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-bad bg-bad-soft p-4" data-testid={`live-card-${m.id}`}>
      <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bad opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-bad" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-bold uppercase tracking-wide text-bad">{t('live')}</p>
        <p className="font-semibold">
          {name} · {t('vsName', { name: m.opponent || t('opponent') })}
        </p>
      </div>
      <span className="num font-mono text-xl font-semibold" dir="ltr">
        {scoreLine(m, t)}
      </span>
      <span className="w-full text-sm font-semibold text-bad sm:w-auto">{t('followLive')} →</span>
    </a>
  );
}

/** Signed-in family (online version): live score, requests, next session, last result, coaches. */
function FamilyHome() {
  const { state, t, lang, adapter } = useStore();
  const me = useMe();
  const player = state.players.find((p) => p.id === adapter.myId) ?? activePlayer(state);
  const { plans, plan, choose } = usePlanChoice(player?.id);
  const { conns } = useSocialState();
  const coaching = useFamilyCoaching();
  const coaches = (conns ?? []).filter((c) => c.status === 'accepted');
  // Coaches agreed through a request or an invite link (one row per coach and player).
  const coachPlans = coaching?.plans ?? [];
  const noCoach = !coaches.length && !coachPlans.length && !(coaching?.requests ?? []).some((r) => r.status === 'pending' || r.status === 'countered');
  const today = todayISO();
  const drills = drillMap(state);
  const all = player ? matchesOfPlayer(state, player.id) : [];
  const live = all.filter((m) => m.status === 'live');
  const next = plan?.sessions.find((s) => s.status === 'planned' && s.date >= today);
  const tour = player ? state.tournaments.filter((x) => x.playerId === player.id && x.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0] : undefined;
  const name = player?.name ?? me?.displayName ?? '';
  return (
    <div data-testid="family-home">
      <PageHeader eyebrow={t(me?.holder === 'player' ? 'selfEyebrow' : 'familyEyebrow')} title={name} />
      <Guide />
      <IncomingRequestsCard />
      <NotifyPrompt />
      {conns !== null && coaching !== undefined && noCoach && <FindCoachCard />}
      {live.map((m) => (
        <LiveCard key={m.id} m={m} name={name} />
      ))}
      {player && (
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <Card className="overflow-hidden" data-testid="family-next">
            <div className="flex flex-col gap-2 bg-band p-5 text-band-ink">
              <PlanSwitcher plans={plans} plan={plan} choose={choose} dark />
              <div className="eyebrow !text-band-muted">{t('nextSession')}</div>
              {next ? (
                <>
                  <h2 className="font-display text-[28px] leading-tight" data-testid="next-session-title">
                    {next.title}
                  </h2>
                  <p className="num text-band-muted">
                    {formatDate(lang, next.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                    {plan?.createdByName && ` · ${t('withCoach', { name: plan.createdByName })}`}
                  </p>
                  {next.focus && <p className="text-band-muted">{next.focus}</p>}
                </>
              ) : (
                <p data-testid="family-no-session">{t(plan ? 'noUpcomingFamily' : coaches.length ? 'noPlanFromCoach' : 'noPlanNoCoach')}</p>
              )}
            </div>
            {next && (
              <div className="p-5">
                <ol className="flex flex-col divide-y divide-line">
                  {next.items.map((it) => {
                    const d = drills.get(it.drillId);
                    return (
                      <li key={it.drillId} className="py-2.5">
                        <a href={href(`drill-${it.drillId}`)} className="font-semibold hover:text-accent">
                          {d?.name ?? it.drillId}
                        </a>
                        {it.reason && <p className="text-sm text-muted">{it.reason}</p>}
                      </li>
                    );
                  })}
                </ol>
                <a href={href('parent')} className="mt-3 inline-flex h-10 items-center rounded-full border border-line px-4 text-sm font-semibold">
                  {t('seeWholePlan')} →
                </a>
              </div>
            )}
          </Card>
          <div className="flex flex-col gap-5">
            <MatchesCard playerId={player.id} />
            {tour && (
              <Card className="p-5" data-testid="family-tournament">
                <div className="eyebrow mb-1">{t('nextTournament')}</div>
                <a href={href(`tournament-${tour.id}`)} className="font-display text-xl leading-tight hover:text-accent">
                  {tour.name}
                </a>
                <p className="num mt-1 text-sm text-muted">
                  {formatDate(lang, tour.start, { day: 'numeric', month: 'short' })}–{formatDate(lang, tour.end, { day: 'numeric', month: 'short' })}
                </p>
              </Card>
            )}
            <Card className="p-5" data-testid="family-coaches">
              <SectionTitle
                aside={
                  <button type="button" className="text-sm font-semibold text-accent" onClick={() => navigate('coaches')} data-testid="family-manage-coaches">
                    {t('manage')} →
                  </button>
                }
              >
                {t('myCoachesTitle')}
              </SectionTitle>
              {coaches.length || coachPlans.length ? (
                <ul className="flex flex-col gap-2">
                  {coachPlans.map((p) => (
                    <li key={p.id}>
                      <a href={href(`coaches-plan-${p.id}`)} className="font-semibold hover:text-accent" data-testid="dash-coach-plan">
                        {p.coach.name}
                      </a>{' '}
                      {p.coach.verified && <VerifiedBadge />}
                      <span className="block text-[13px] text-muted">
                        {[me?.holder === 'player' ? '' : p.playerName, p.sessions === null ? '' : `${p.used}/${p.sessions}`].filter(Boolean).join(' · ')}
                      </span>
                    </li>
                  ))}
                  {coaches
                    .filter((c) => !coachPlans.some((p) => p.coach.username === c.username))
                    .map((c) => (
                      <li key={c.username}>
                        <span className="font-semibold">{c.displayName}</span> {c.verified && <VerifiedBadge />}
                        <WhoLine p={c} />
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t('noCoachYet')}</p>
              )}
            </Card>
          </div>
        </div>
      )}
      {player && (
        <a href={href('progress')} className="mt-5 inline-flex h-10 items-center rounded-full border border-line px-4 text-sm font-semibold">
          {t('nav_progress')} →
        </a>
      )}
    </div>
  );
}

export function Dashboard() {
  const { state, t, lang, adapter } = useStore();
  const player = activePlayer(state);
  const choice = usePlanChoice(player?.id);
  if (adapter.social && adapter.maxRole === 'parent') return <FamilyHome />;
  if (!player) {
    const canAdd = state.settings.role !== 'parent' && adapter.canWrite !== false;
    if (adapter.social) {
      // Usernames mode: coaches find their players (or add one without an account).
      return (
        <div>
          <PageHeader eyebrow={t('appName')} title={t('welcomeName', { name: getSocial()?.me.displayName ?? '' })} />
          <Guide />
          <IncomingRequestsCard />
          {adapter.maxRole === 'parent' ? <FindCoachCard /> : <FindPlayersCard />}
          {canAdd && (
            <Card className="max-w-2xl p-5">
              <SectionTitle>{t('addOfflinePlayer')}</SectionTitle>
              <p className="-mt-1 mb-3 text-[13px] text-muted">{t('offlineHelp')}</p>
              <PlayerForm />
            </Card>
          )}
        </div>
      );
    }
    if (adapter.kind === 'artifact' && adapter.maxRole === 'parent') {
      return (
        <div className="py-6">
          <ParentConnect />
        </div>
      );
    }
    return (
      <div>
        <PageHeader eyebrow={t('appName')} title={t('firstPlayerTitle')} />
        <p className="-mt-2 mb-5 max-w-[65ch] text-muted">{t('firstPlayerHelp')}</p>
        {canAdd ? (
          <Card className="max-w-2xl p-5">
            <PlayerForm />
          </Card>
        ) : (
          <Empty>{t(state.settings.role === 'parent' ? 'noUpcomingFamily' : 'noUpcoming')}</Empty>
        )}
      </div>
    );
  }
  const plan = choice.plan;
  const drills = drillMap(state);
  const today = todayISO();
  const sessions = plan?.sessions ?? [];
  const upcoming = sessions.filter((s) => s.status === 'planned' && s.date >= today);
  const next = upcoming[0];
  const done = sessions.filter((s) => s.status === 'completed').length;
  const logs = playerLogs(state, player.id);
  const practice = stats(logs.filter((l) => l.context !== 'match'));
  const levels = state.settings.levelDefaults[player.level ?? 'beginner'];
  const tournaments = state.tournaments.filter((x) => x.playerId === player.id && x.end >= today);
  const conflicts = plan ? findConflicts(plan.sessions, state.tournaments) : [];
  const isCoach = state.settings.role !== 'parent';

  return (
    <div>
      <PageHeader eyebrow={plan?.name} title={t('nav_dashboard')} />
      {adapter.social && <Guide />}
      <CoachRequestsBanner />
      <IncomingRequestsCard />
      <LiveElsewhere />
      {state.settings.role === 'parent' && <FindCoachCard />}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card className="overflow-hidden">
          <div className="bg-band p-5 text-band-ink">
            {choice.plans.length > 1 && (
              <div className="mb-3">
                <PlanSwitcher plans={choice.plans} plan={plan} choose={choice.choose} dark />
              </div>
            )}
            <div className="eyebrow !text-band-muted mb-1">{t('nextSession')}</div>
            {next ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h2 className="font-display text-[30px] leading-tight" data-testid="next-session-title">
                    {t('session')} {next.index} · {next.title}
                  </h2>
                  <span className="num text-band-muted">{formatDate(lang, next.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                </div>
                <p className="mt-1 text-band-muted">{next.focus}</p>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p>{sessions.length ? t(isCoach ? 'noUpcoming' : 'noUpcomingFamily') : t('noPlanYet')}</p>
                {isCoach && (
                  <a href={href('planner')} className="inline-flex h-10 items-center rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink">
                    {t('buildPlan')} →
                  </a>
                )}
              </div>
            )}
          </div>
          {next && (
            <div className="p-5">
              <ol className="flex flex-col divide-y divide-line">
                {next.items.map((it, i) => {
                  const d = drills.get(it.drillId);
                  return (
                    <li key={it.drillId} className="flex gap-3 py-2.5">
                      <span className="num mt-0.5 font-mono text-[13px] text-muted">{String(i + 1).padStart(2, '0')}</span>
                      <div className="min-w-0">
                        <a href={href(`drill-${it.drillId}`)} className="font-semibold hover:text-accent">
                          {d?.name ?? it.drillId}
                        </a>
                        <p className="text-sm text-muted">{it.reason}</p>
                      </div>
                      <span className="num ms-auto shrink-0 text-[12px] text-muted">{d?.durationMin} {t('minutes')}</span>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-3 flex flex-wrap gap-2">
                {isCoach && (
                  <a href={href(`session-${next.id}`)} className="inline-flex h-10 items-center rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink">
                    {t('executeTitle')} →
                  </a>
                )}
                <a href={href('parent')} className="inline-flex h-10 items-center rounded-full border border-line px-4 text-sm font-semibold">
                  {t('nav_parent')}
                </a>
              </div>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="p-5">
            <SectionTitle>{t('planProgress')}</SectionTitle>
            <div className="num mb-2 text-sm" data-testid="plan-progress">{t('sessionsDone', { done, total: sessions.length })}</div>
            <div className="flex gap-1" aria-hidden="true">
              {sessions.map((s) => (
                <span key={s.id} title={`${s.index}`} className={`h-2.5 flex-1 rounded-full ${s.status === 'completed' ? 'bg-accent' : s.status === 'skipped' ? 'bg-warn' : 'bg-sunken'}`} />
              ))}
            </div>
            {conflicts.length > 0 && (
              <p className="mt-3 rounded-xl bg-warn-soft p-2.5 text-[13px] font-semibold text-warn">
                {conflicts.map((c) => `${t('session')} ${c.session.index}: ${t('conflict', { t: c.tournament.name })}`).join(' · ')}
                {isCoach && (
                  <>
                    {' '}
                    <a href={href('planner')} className="underline">{t('nav_planner')} →</a>
                  </>
                )}
              </p>
            )}
          </Card>
          <Card className="p-5">
            <SectionTitle aside={<a href={href('tournaments')} className="text-sm font-semibold text-accent">{t('tab_tournaments')} →</a>}>{t('tournaments')}</SectionTitle>
            {tournaments.length ? (
              <ul className="flex flex-col gap-1" data-testid="dash-tournaments">
                {tournaments.map((x) => {
                  const days = daysBetween(today, x.start);
                  return (
                    <li key={x.id}>
                      <a href={href(`tournament-${x.id}`)} className="flex items-center gap-3 rounded-lg py-1.5 hover:text-accent">
                        <Icon.trophy className="h-5 w-5 shrink-0 text-accent" />
                        <span className="min-w-0 flex-1 truncate font-semibold">{x.name}</span>
                        <span className="num shrink-0 text-[13px] text-muted">
                          {x.start > today ? (days === 1 ? t('startsTomorrow') : t('startsIn', { n: days })) : t('inProgress')}
                        </span>
                      </a>
                      <span className="num block ps-8 text-[12px] text-muted">
                        {formatDate(lang, x.start, { day: 'numeric', month: 'short' })}–{formatDate(lang, x.end, { day: 'numeric', month: 'short' })}
                        {x.goals.length > 0 && ` · ${t('goalsTitle')}: ${x.goals.length}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">—</p>
            )}
          </Card>
          <MatchesCard playerId={player.id} />
        </div>
      </div>

      <section className="mt-8">
        <SectionTitle aside={<a href={href('progress')} className="text-sm font-semibold text-accent">{t('nav_progress')} →</a>}>{t('kpiOverview')}</SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {KPI_KEYS.map((k) => (
            <KpiTile key={k} k={k} r={practice.kpis[k]} levels={levels[k]} />
          ))}
        </div>
        <p className="mt-2 text-[12px] text-muted">{t('provisional')}</p>
      </section>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section>
          <SectionTitle>{t('upcoming')}</SectionTitle>
          {upcoming.length ? (
            <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
              {upcoming.slice(0, 6).map((s) => {
                const c = conflicts.find((x) => x.session.id === s.id);
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                    <span className="num w-24 shrink-0 text-[13px] text-muted">{formatDate(lang, s.date)}</span>
                    <span className="min-w-0 flex-1 font-semibold">
                      {s.index}. {s.title}
                    </span>
                    <Badge tone={s.kind === 'training' ? 'neutral' : 'accent'}>{t(`kind_${s.kind}` as DictKey)}</Badge>
                    {c && <Badge tone="warn">{t('conflict', { t: c.tournament.name })}</Badge>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>{t(state.settings.role === 'parent' ? 'noUpcomingFamily' : 'noUpcoming')}</Empty>
          )}
        </section>
        <section>
          <SectionTitle>{t('recentLogs')}</SectionTitle>
          {logs.length ? (
            <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
              {logs.slice(-6).reverse().map((l) => {
                const s = stats([l]);
                return (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                    <span className="num w-24 shrink-0 text-[13px] text-muted">{formatDate(lang, l.date)}</span>
                    <a href={href(`drill-${l.drillId}`)} className="min-w-0 flex-1 font-semibold hover:text-accent">
                      {drills.get(l.drillId)?.name ?? l.drillId}
                    </a>
                    <span className="num font-mono text-[12px] text-muted">
                      D {s.kpis.decision.ok ? Math.round(s.kpis.decision.value * 100) + '%' : '—'} · X {s.kpis.execution.ok ? Math.round(s.kpis.execution.value * 100) + '%' : '—'}
                    </span>
                    <Badge tone={l.context === 'match' ? 'band' : l.context === 'baseline' ? 'warn' : 'neutral'}>{t(`ctx_${l.context}` as DictKey)}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>{t('noLogs')}</Empty>
          )}
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-line bg-surface p-5">
        <div className="eyebrow mb-2">{t('methodology')}</div>
        <p className="font-display text-xl leading-snug">{t('method_steps')}</p>
        <p className="mt-2 text-sm text-muted">{t('winLossNote')}</p>
      </section>
    </div>
  );
}
