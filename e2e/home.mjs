/**
 * Home and the app's bars (online version), against e2e/mock-supabase.mjs: a parent with two children
 * (tabs, live match, next session with time and court, progress against the first test, last session,
 * next tournament, a request waiting), an adult player (goal, last match), and the coach's "Today"
 * (sessions with Log now / Start / Logged, needs your attention, this week, tournaments), the planner's
 * start time and court, Persian and a 320px phone.
 *   OUT_DIR=e2e/.sb-build SUPABASE_URL=http://localhost:4300 SUPABASE_ANON_KEY=test node scripts/build.mjs
 *   node e2e/home.mjs            (SHOTS=dir to keep a screenshot of every screen)
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from '../scripts/serve.mjs';
import { startMockSupabase } from './mock-supabase.mjs';
import { signUpFlow } from './signup.mjs';

const mock = await startMockSupabase(4300, 'owner@example.com');
const site = await serve(new URL('./.sb-build', import.meta.url).pathname, 4301);
const URL_ = 'http://localhost:4301/';
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch();
let passed = 0;
const errors = [];
const step = async (name, fn) => {
  await fn();
  passed++;
  console.log('  ✓ ' + name);
};
async function person({ viewport = { width: 390, height: 844 }, lang = 'en' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route(/fonts\./, (r) => r.abort());
  await ctx.addInitScript((l) => {
    if (!localStorage.getItem('tennis-progress:prefs')) localStorage.setItem('tennis-progress:prefs', JSON.stringify({ lang: l }));
  }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_);
  return page;
}
const shot = async (page, name) => {
  if (!SHOTS) return;
  const style = await page.addStyleTag({ content: '[data-testid="bottom-nav"] { position: static !important; }' });
  const vp = page.viewportSize();
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  if (h > vp.height) await page.setViewportSize({ width: vp.width, height: h });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await page.setViewportSize(vp);
  await style.evaluate((el) => el.remove());
};
const noOverflow = async (page, where) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(w <= 0, `${where}: page is ${w}px wider than the screen`);
};
const idOf = (email) => mock.users.get(email).id;
const app = (page) => page.locator('[data-testid="app-top"]').waitFor();
const go = (page, hash) => page.evaluate((h) => (window.location.hash = h), hash);
const reload = async (page) => {
  await go(page, 'dashboard');
  await page.reload();
  await app(page);
};

/* ---------- dates ---------- */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};
const TODAY = day(0);
const short = (s) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${s}T12:00:00`));

/* ---------- people ---------- */
const m = await person();
await signUpFlow(m, { kind: 'coach', first: 'Mert', last: 'Aksoy', email: 'mert@example.com' });
await app(m);
const MERT = idOf('mert@example.com');
Object.assign(mock.profiles.get(MERT), { details: { club: 'Topspin Tennis Academy', city: 'Izmir' } });

const a = await person();
await signUpFlow(a, { first: 'Deniz', last: 'Kaya', email: 'aylin@example.com' });
await app(a);
const AYLIN = idOf('aylin@example.com');
mock.profiles.get(AYLIN).details = { ...mock.profiles.get(AYLIN).details, parentName: 'Aylin Kaya' };
let ELA = '';
await step('setup: Aylin adds Ela; home shows one tab per child', async () => {
  await go(a, 'family-add');
  await a.getByTestId('first-name').fill('Ela');
  await a.getByTestId('dob-day').fill('1');
  await a.getByTestId('dob-month').fill('3');
  await a.getByTestId('dob-year').fill(String(new Date().getFullYear() - 11));
  await a.getByTestId('about-continue').click();
  await a.getByTestId('game-continue').click();
  await a.getByTestId('rank-skip').click();
  await a.getByTestId('family-page').waitFor();
  ELA = mock.familyChildren.find((c) => !c.removed_at && c.player_id.startsWith('kid-')).player_id;
  await go(a, 'dashboard');
  await a.getByTestId(`player-tab-${AYLIN}`).waitFor();
  await a.getByTestId(`player-tab-${ELA}`).waitFor();
});

const c = await person();
await signUpFlow(c, { kind: 'player', first: 'Can', last: 'Demir', email: 'can@example.com' });
await app(c);
const CAN = idOf('can@example.com');

/* ---------- what the coach planned, logged and charted (put straight into the mock database) ---------- */
const put = (path, data) => mock.docs.set(path, { path, parent: path.split('/').slice(0, -1).join('/'), data, updated_at: new Date().toISOString() });
const now = new Date().toISOString();
const plan = (id, playerId, sessions) =>
  put(`academy/data/plans/${id}`, {
    id,
    playerId,
    name: 'Spring block',
    priority: '',
    owner: 'coach',
    sharedWithCoachId: null,
    createdAt: now,
    sessions,
    createdBy: MERT,
    createdByName: 'Mert Aksoy',
  });
const session = (id, index, date, status, extra = {}) => ({ id, index, date, title: `Session ${index}`, focus: '', items: [], status, coachNote: '', kind: 'training', ...extra });
const log = (id, playerId, drillId, sessionId, date, context, successful) =>
  put(`academy/data/logs/${id}`, {
    id,
    playerId,
    drillId,
    sessionId,
    date,
    context,
    eligible: 10,
    attempts: 10,
    correctDecisions: 8,
    successful,
    errors: {},
    notes: '',
    createdAt: `${date}T10:00:00.000Z`,
    createdBy: MERT,
  });
const FMT = { sets: 3, games: 6, finalSet: 'full', noAd: false };
const match = (id, playerId, extra) =>
  put(`academy/data/matches/${id}`, {
    id,
    playerId,
    date: TODAY,
    kind: 'practice',
    tournamentId: null,
    round: null,
    opponent: '',
    opponentRating: '',
    opponentHand: null,
    surface: null,
    indoor: false,
    format: FMT,
    firstServer: 'p',
    mode: 'score',
    points: [],
    oppNet: [],
    sets: [],
    status: 'done',
    endReason: 'completed',
    winner: null,
    notes: '',
    ai: null,
    createdAt: now,
    updatedAt: now,
    createdBy: MERT,
    ...extra,
  });
const tour = (id, playerId, name, start, end, surface) =>
  put(`academy/data/tournaments/${id}`, { id, playerId, name, start, end, location: '', category: '', surface, indoor: false, aim: 'both', goals: [], notes: '', result: null });

await step('setup: Mert coaches Deniz and Can; Ela’s request is waiting; plans, logs, matches and tournaments', async () => {
  const cp = (player, sessions, minutes, goal = null) =>
    mock.coachPlans.push({
      id: crypto.randomUUID(),
      coach_id: MERT,
      player_id: player,
      sessions,
      minutes,
      start_date: TODAY,
      goal,
      created_by: AYLIN,
      created_at: now,
      ended_at: null,
      ended_by: null,
    });
  cp(AYLIN, 8, 60);
  cp(CAN, 10, 90, { areas: ['serve', 'backhand'], target: 'Play the Izmir Open in March', note: null, set_by: CAN, set_at: now });
  mock.coachRequests.push({
    id: crypto.randomUUID(),
    kind: 'new',
    coach_id: MERT,
    player_id: ELA,
    plan_id: null,
    requested_by: AYLIN,
    sessions: 10,
    minutes: 60,
    start_date: null,
    note: null,
    status: 'pending',
    counter: null,
    reply_note: null,
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    expires_at: new Date(Date.now() + 11 * 86400000).toISOString(),
    responded_at: null,
    responded_by: null,
  });
  // Deniz: one session done three days ago (two drills, a note), the next one tonight at 23:59 on Court 4.
  plan('plan-deniz', AYLIN, [
    session('d1', 1, day(-3), 'completed', {
      items: [
        { drillId: 'sv-001', reason: '' },
        { drillId: 'bh-001', reason: '' },
      ],
      coachNote: 'Good first-serve rhythm. Keep the toss in front.',
    }),
    session('d2', 2, TODAY, 'planned', {
      time: '23:59',
      court: 'Court 4',
      items: [
        { drillId: 'sv-002', reason: '' },
        { drillId: 'fh-001', reason: '' },
      ],
    }),
    session('d3', 3, day(4), 'planned'),
  ]);
  // Can: logged early today, one not logged yet (00:00, already past), the next in two days.
  plan('plan-can', CAN, [
    session('c1', 1, TODAY, 'completed', { time: '00:01' }),
    session('c2', 2, TODAY, 'planned', { time: '00:00', court: 'Court 2' }),
    session('c3', 3, day(2), 'planned', { time: '17:00', court: 'Court 2' }),
  ]);
  // Deniz's first test (serve 3 of 10, backhand 4 of 10), then serve 7 of 10 in session 1: serve better.
  log('l1', AYLIN, 'sv-001', null, day(-10), 'baseline', 3);
  log('l2', AYLIN, 'bh-001', null, day(-10), 'baseline', 4);
  log('l3', AYLIN, 'sv-001', 'd1', day(-3), 'practice', 7);
  log('l4', AYLIN, 'bh-001', 'd1', day(-3), 'practice', 4);
  // The serve drill measured in a match too (5 of 8, against 7 of 8 in practice).
  log('l9', AYLIN, 'sv-001', null, day(-2), 'match', 5);
  // Can's first test (forehand 3, serve 4 of 10), then forehand 8 and serve 4 in session 1.
  log('l5', CAN, 'fh-001', null, day(-14), 'baseline', 3);
  log('l6', CAN, 'sv-001', null, day(-14), 'baseline', 4);
  log('l7', CAN, 'fh-001', 'c1', TODAY, 'practice', 8);
  log('l8', CAN, 'sv-001', 'c1', TODAY, 'practice', 4);
  // Deniz lost in round of 16 at a past tournament, and won a practice match.
  tour('t-past', AYLIN, 'Ankara Winter Cup', day(-21), day(-19), 'clay');
  match('m-tour', AYLIN, { kind: 'official', tournamentId: 't-past', round: 'R16', opponent: 'Emre', sets: [{ p: 4, o: 6, tb: null }, { p: 6, o: 7, tb: 5 }], winner: 'o', date: day(-20) });
  match('m-prac', AYLIN, { opponent: 'Bora', sets: [{ p: 6, o: 2, tb: null }, { p: 6, o: 1, tb: null }], winner: 'p', date: day(-5) });
  match('m-live', AYLIN, { mode: 'live', status: 'live', opponent: 'Ali Yılmaz' });
  match('m-can', CAN, {
    opponent: 'Ali',
    sets: [
      { p: 6, o: 4, tb: null },
      { p: 6, o: 3, tb: null },
    ],
    winner: 'p',
    notes: 'Served well under pressure in the second set.',
    date: day(-1),
  });
  tour('t-deniz', AYLIN, 'U14 Ankara Open', day(0), day(0), 'clay');
  tour('t-can', CAN, 'Izmir Open', day(30), day(33), 'hard');
});

/* ---------- parent ---------- */
await step('parent: greeting, child tabs, live match, next session with time, club, court and drills', async () => {
  await reload(a);
  await a
    .getByTestId('home-hello')
    .getByText(/Good (morning|afternoon|evening), Aylin/)
    .waitFor();
  await a.getByTestId(`player-tab-${AYLIN}`).click();
  assert.equal(await a.getByTestId(`player-tab-${AYLIN}`).getAttribute('aria-selected'), 'true');
  await a.getByTestId('live-card-m-live').getByText('Deniz vs Ali Yılmaz').waitFor();
  const next = a.getByTestId('family-next');
  await next.getByText('Session 2 of 3').waitFor();
  await next
    .getByTestId('next-session-title')
    .getByText(`${short(TODAY)} · 23:59`)
    .waitFor();
  await next.getByText('With Mert · Topspin Tennis Academy, Court 4 · 60 min').waitFor();
  assert.equal((await next.locator('span').filter({ hasText: /\S/ }).count()) >= 2, true, 'the drills are listed');
});
await step('parent: progress against the first test, last session with stars and the coach’s note, next tournament', async () => {
  const pr = a.getByTestId('home-progress');
  await a.getByText('Compared with Deniz’s first session').waitFor();
  await pr.getByText('Serve').waitFor();
  await pr.getByText('↑ better than baseline').waitFor();
  await pr.getByText('→ same as baseline').waitFor();
  const last = a.getByTestId('home-last-session');
  await last.getByText(`${short(day(-3))} · Session 1`).waitFor();
  await last.getByText('“Good first-serve rhythm. Keep the toss in front.”').waitFor();
  await last.getByRole('img', { name: '3 of 3 stars' }).waitFor();
  await a.getByTestId('family-tournament').getByText('U14 Ankara Open').waitFor();
  await a.getByTestId('family-tournament').getByText('On now').waitFor();
  // No goal yet, and Deniz has started with Mert: the card is about the next sessions, not the first.
  await a.getByTestId('home-set-goal').getByText('Set a goal for Deniz').waitFor();
  await a.getByTestId('home-set-goal').getByText('Helps Mert plan the next sessions').waitFor();
  await noOverflow(a, 'parent home');
  await shot(a, 'home-parent');
});
await step('parent: Ela’s tab shows her request waiting for Mert; it opens the request', async () => {
  await a.getByTestId(`player-tab-${ELA}`).click();
  const card = a.getByTestId('home-request');
  await card.getByText('Request for Ela').waitFor();
  await card.getByText('Waiting for Mert Aksoy').waitFor();
  await card.getByText('Sent 3 days ago').waitFor();
  await card.getByText('Pending').waitFor();
  await shot(a, 'home-parent-pending');
  await card.click();
  await a.getByTestId('pending-card').waitFor();
  await go(a, 'dashboard');
});
await step('parent: the bottom bar is Home, Sessions, Matches, Progress; per-child pages have the tabs', async () => {
  assert.deepEqual(await a.locator('[data-testid="bottom-nav"] a').allInnerTexts(), ['Home', 'Sessions', 'Matches', 'Progress']);
  await a.getByTestId('nav-progress').click();
  await a.getByTestId('player-tabs').waitFor();
  await a.locator('[data-testid="nav-progress"][aria-current="page"]').waitFor();
  await a.getByTestId(`player-tab-${AYLIN}`).click();
  await a.getByTestId('progress-areas').locator('li', { hasText: 'Serve' }).getByText('↑ Better').waitFor();
  await a.getByText('Compared with Deniz’s first session (the baseline).', { exact: false }).waitFor();
  assert.equal(await a.getByTestId('progress-drills').count(), 0, 'parents see the design’s page without the coach’s extras');
  await noOverflow(a, 'parent progress');
  await shot(a, 'page-progress');
  await a.getByTestId('nav-parent').click();
  await a.waitForTimeout(300);
  await noOverflow(a, 'sessions page');
  await shot(a, 'page-sessions');
  await a.getByTestId('open-settings').click();
  await a.getByTestId('settings').waitFor();
});

/* ---------- player ---------- */
await step('player: "Hi Can", next session on Court 2, goal, last match, next tournament', async () => {
  await reload(c);
  await c.getByTestId('home-hello').getByText('Hi Can 👋').waitFor();
  assert.equal(await c.getByTestId('bell').count(), 0, 'a player has no family notifications');
  const next = c.getByTestId('family-next');
  await next.getByText('Session 3 of 3').waitFor();
  await next
    .getByTestId('next-session-title')
    .getByText(`${short(day(2))} · 17:00`)
    .waitFor();
  await next.getByText('With Mert · Topspin Tennis Academy, Court 2 · 90 min').waitFor();
  const goal = c.getByTestId('home-goal');
  await goal.getByText('Serve').waitFor();
  await goal.getByText('Play the Izmir Open in March').waitFor();
  await goal.getByTestId('home-change-goal').waitFor();
  const last = c.getByTestId('dash-matches');
  await last.getByLabel('Won').waitFor();
  await last.getByText('6–4, 6–3').waitFor();
  await last.getByText(`vs Ali · Practice · ${short(day(-1))}`).waitFor();
  await last.getByText('“Served well under pressure in the second set.”').waitFor();
  await c.getByTestId('family-tournament').getByText('In 30 days').waitFor();
  await c.getByText('My progress').waitFor();
  await c.getByText('Compared with your first session').waitFor();
  const pr = c.getByTestId('home-progress');
  await pr.getByText('Forehand').waitFor();
  await pr.getByText('↑ better than baseline').waitFor();
  await pr.getByText('→ same as baseline').waitFor();
  await noOverflow(c, 'player home');
  await shot(c, 'home-player');
});

/* ---------- coach ---------- */
await step('coach: "Today" lists today’s sessions in time order: Log now, Logged, Start; the live match', async () => {
  await reload(m);
  await m.getByTestId('coach-home').getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await m.getByText('3 sessions', { exact: true }).first().waitFor();
  const rows = m.getByTestId('today-sessions').locator('li');
  assert.equal(await rows.count(), 3);
  await m.getByTestId('today-c2').getByText('Not logged yet').waitFor();
  await m.getByTestId('log-now-c2').waitFor();
  await m.getByTestId('today-c2').getByText('Session 2 of 3 · Court 2').waitFor();
  await m.getByTestId('today-c1').getByText('Logged').waitFor();
  await m.getByTestId('start-d2').waitFor();
  assert.equal(await m.getByTestId('start-c2').count(), 0, 'only the next session has Start');
  await m.getByTestId('live-card-m-live').getByText('Deniz Kaya vs Ali Yılmaz').waitFor();
});
await step('coach: needs your attention (1 new request, 1 session to log), this week and tournaments', async () => {
  await m.getByTestId('attention-requests').getByText('1 new request').waitFor();
  await m.getByTestId('attention-requests').getByText('Ela Kaya').waitFor();
  await m.getByTestId('attention-log').getByText('1 session to log').waitFor();
  await m.getByTestId('attention-log').getByText('Can Demir · today 00:00').waitFor();
  await m.getByTestId('bell-dot').waitFor();
  const strip = m.getByTestId('week-strip');
  assert.equal(await strip.locator('li').count(), 7);
  await strip.locator('[aria-current="date"]').waitFor();
  await m.getByTestId('week-tournaments').getByText('U14 Ankara Open').waitFor();
  await m.getByTestId('week-tournaments').getByText('On now').waitFor();
  await noOverflow(m, 'coach home');
  assert.deepEqual(await m.locator('[data-testid="bottom-nav"] a').allInnerTexts(), ['Today', 'Players', 'Drills', 'Matches']);
  await noOverflow(m, 'coach home');
  await shot(m, 'home-coach');
});
await step('coach: "This week" opens the players (one player at a time); "Log now" opens that session', async () => {
  await m.getByTestId('week-planner').click();
  await m.waitForFunction(() => location.hash === '#coaching-players');
  await go(m, 'dashboard');
  await m.getByTestId('log-now-c2').click();
  await m.waitForFunction(() => location.hash === '#session-c2');
});

/* ---------- planner and progress (coach) ---------- */
const openDeniz = async () => {
  const cpId = mock.coachPlans.find((x) => x.player_id === AYLIN).id;
  await go(m, 'coaching-players');
  await m.getByTestId(`coach-player-${cpId}`).click();
  await m.getByTestId('coaching-player').waitFor();
};
await step('planner: Deniz’s plan from his page: used and left, logged sessions folded, the rest to plan', async () => {
  await openDeniz();
  await m.getByTestId('player-planner').getByText(`Next: ${short(TODAY)} · 23:59`).waitFor();
  await m.getByTestId('player-planner').click();
  await m.getByTestId('coach-planner').waitFor();
  await m.getByText('Plan · 8 sessions').waitFor();
  await m.getByRole('heading', { name: 'Deniz Kaya' }).waitFor();
  await m.getByTestId('planner-band').getByText('0 used, 8 left.').waitFor();
  await m.getByTestId('planner-band').getByText('No goal set yet.').waitFor();
  await m.getByText('Session 1 logged').waitFor();
  assert.equal(await m.getByTestId('plan-row-1').count(), 0, 'session 1 is folded');
  await m.getByTestId('plan-row-2').getByText(`${short(TODAY)} · 23:59`).waitFor();
  // Tonight's session falls on the U14 Ankara Open: the row says so.
  await m.getByTestId('plan-row-2').getByText('Clashes with U14 Ankara Open').waitFor();
  await m.getByTestId('plan-row-2').getByText('Tournament').waitFor();
  await m.getByTestId('planner-clash').getByText('1 session falls on a tournament').waitFor();
  for (let i = 4; i <= 8; i++) await m.getByTestId(`plan-row-${i}`).getByText('No date yet').waitFor();
  await m.locator('[data-testid="nav-coaching"][aria-current="page"]').waitFor();
  await noOverflow(m, 'planner');
  await shot(m, 'coach-planner');
  await m.getByTestId('planner-show-logged').click();
  await m.getByTestId('plan-row-1').getByText('Logged').waitFor();
  // "Move around tournaments": tonight's session moves to tomorrow, after the one-day tournament.
  await m.getByTestId('reschedule').click();
  await m.getByText('1 session moved').waitFor();
  await toastClear(m, 'planner');
  await m.getByTestId('plan-row-2').getByText(`${short(day(1))} · 23:59`).waitFor();
  assert.equal(await m.getByTestId('planner-clash').count(), 0);
  const d2 = () => mock.docs.get('academy/data/plans/plan-deniz').data.sessions.find((x) => x.id === 'd2').date;
  for (let i = 0; i < 50 && d2() !== day(1); i++) await m.waitForTimeout(100);
  assert.equal(d2(), day(1), 'saved');
});
// A message at the bottom never covers what is pinned there (the Save footer, the bottom bar).
async function toastClear(pg, what) {
  const boxes = await pg.evaluate(() => {
    const r = (el) => el.getBoundingClientRect();
    const toasts = [...document.querySelectorAll('[data-testid="toasts"] > div')].map(r);
    const docks = [...document.querySelectorAll('[data-dock]')].map(r).filter((b) => b.height);
    return { toasts: toasts.map((b) => [b.top, b.bottom]), docks: docks.map((b) => [b.top, b.bottom]) };
  });
  assert.ok(boxes.toasts.length, `${what}: a message is showing`);
  for (const [t, b] of boxes.toasts) for (const [dt, db] of boxes.docks) assert.ok(b <= dt || t >= db, `${what}: message ${t}-${b} overlaps ${dt}-${db}`);
}
await step('plan session 3: time, court, focus and a drill with its "why"; saved, the planner shows it', async () => {
  await m.getByTestId('plan-row-3').click();
  await m.getByTestId('plan-session').waitFor();
  // "1 session moved" is still showing: above the Save footer, not on it.
  await toastClear(m, 'plan session');
  await shot(m, 'plan-session-toast');
  await m.getByRole('heading', { name: 'Plan session 3' }).waitFor();
  await m.getByText('Deniz Kaya · Session 3 of 8').waitFor();
  await m.getByTestId('plan-time').fill('16:30');
  await m.getByTestId('plan-court').fill('Court 1');
  await m.getByTestId('plan-focus').fill('Serve and first ball');
  await m.getByTestId('plan-add-drill').click();
  await m.getByTestId('drill-sheet').waitFor();
  await m.getByTestId('drill-search').fill('serve');
  await m.locator('[data-testid^="pick-"]').first().click();
  const items = m.getByTestId('plan-drills').locator('li');
  assert.equal(await items.count(), 1);
  await items.first().locator('input').fill('Win more points on first serve');
  await noOverflow(m, 'plan session');
  await shot(m, 'plan-session');
  await m.getByTestId('plan-save').click();
  await m.getByTestId('coach-planner').waitFor();
  await m.getByTestId('plan-row-3').getByText(`${short(day(4))} · 16:30`).waitFor();
  await m.getByTestId('plan-row-3').getByText('1 drill · Court 1').waitFor();
  const saved = JSON.parse(JSON.stringify(mock.docs.get('academy/data/plans/plan-deniz').data));
  const s3 = saved.sessions.find((x) => x.index === 3);
  assert.equal(s3.time, '16:30');
  assert.equal(s3.focus, 'Serve and first ball');
  assert.equal(s3.items[0].reason, 'Win more points on first serve');
});
await step('a "No date yet" row plans session 4 (a date is needed); it can be removed again', async () => {
  await m.getByTestId('plan-row-4').click();
  await m.getByRole('heading', { name: 'Plan session 4' }).waitFor();
  await m.getByTestId('plan-save').click();
  await m.getByTestId('plan-need-date').getByText('Choose a date.').waitFor();
  await m.getByTestId('plan-date').fill(day(7));
  await m.getByTestId('plan-save').click();
  await m.getByTestId('coach-planner').waitFor();
  await m.getByTestId('plan-row-4').getByText(short(day(7))).waitFor();
  assert.equal(await m.getByText('No date yet').count(), 4);
  await m.getByTestId('plan-row-4').click();
  // Under "Save session", in the middle.
  const [save, rm] = [await m.getByTestId('plan-save').boundingBox(), await m.getByTestId('plan-remove').boundingBox()];
  assert.ok(rm.y > save.y, 'Remove is below Save');
  assert.ok(Math.abs(rm.x + rm.width / 2 - (save.x + save.width / 2)) < 2, 'Remove is centred');
  await shot(m, 'plan-session-remove');
  await m.getByTestId('plan-remove').click();
  await m.getByTestId('plan-remove').getByText('Tap again to remove it').waitFor();
  await m.getByTestId('plan-remove').click();
  await m.getByTestId('coach-planner').waitFor();
  await m.getByTestId('plan-row-4').getByText('No date yet').waitFor();
});
await step('coach progress: by area against the first test, by drill, back to Deniz’s page', async () => {
  await openDeniz();
  await m.getByTestId('player-progress').click();
  await m.getByTestId('coach-progress').waitFor();
  await m.getByText(`Deniz · since ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${day(-10)}T12:00:00`))}`).waitFor();
  const areas = m.getByTestId('progress-areas');
  await areas.locator('li', { hasText: 'Serve' }).getByText('↑ Better').waitFor();
  await areas.locator('li', { hasText: 'Backhand' }).getByText('→ Same').waitFor();
  await m.getByTestId('progress-drills').getByText('38% → 88%').waitFor();
  await m.getByTestId('progress-transfer').getByText('88% in practice, 63% in matches. Deniz uses it in matches about 3 times out of 4 compared with practice.', { exact: false }).waitFor();
  await noOverflow(m, 'coach progress');
  await shot(m, 'coach-progress');
  await m.getByTestId('progress-all').click();
  await m.waitForFunction(() => location.hash === '#progressall');
  await openDeniz();
});
await step('run a session: count a drill, see the numbers, save it; finish counts it with the family', async () => {
  // Can's session 2 has no drills: a short card points to the plan.
  await go(m, 'session-c2');
  await m.getByTestId('run-session').waitFor();
  await m.getByText('Can Demir · Session 2 of 10').waitFor();
  await m.getByTestId('run-no-drills').getByText('Add drills in the plan').waitFor();
  // Deniz's session 2 (moved to tomorrow): two drills, the first one open.
  await go(m, 'session-d2');
  await m.getByRole('heading', { name: 'Session 2' }).waitFor();
  await m.getByTestId('run-when').getByText('Court 4', { exact: false }).waitFor();
  await m.getByTestId('run-status').getByText('Planned').waitFor();
  const d = 'sv-002';
  await m.getByTestId(`ctx-${d}-practice`).locator('input').isChecked();
  await m.locator(`#${d}-eligible`).fill('10');
  await m.locator(`#${d}-attempts`).fill('8');
  await m.locator(`#${d}-decisions`).fill('9');
  await m.getByText('“Right choice” can’t be more than “Tried”.').waitFor();
  assert.ok(await m.getByTestId(`save-log-${d}`).isDisabled(), 'cannot save wrong counts');
  await m.locator(`#${d}-decisions`).fill('6');
  await m.locator(`#${d}-successful`).fill('3');
  await m.getByTestId(`live-${d}`).getByText('80%').waitFor();
  await m.getByTestId(`live-${d}`).getByText('75%').waitFor();
  await m.getByTestId(`live-${d}`).getByText('50%').waitFor();
  await m.locator(`#${d}-eligible`).fill('6');
  await m.getByTestId(`forcing-${d}`).waitFor();
  await m.locator(`#${d}-eligible`).fill('10');
  await noOverflow(m, 'run session');
  await shot(m, 'run-session');
  await m.getByTestId(`save-log-${d}`).click();
  await m.getByText('Result saved').waitFor();
  await m.getByTestId(`results-${d}`).getByText('10 · 8 · 6 · 3').waitFor();
  await m.getByTestId(`run-drill-${d}`).getByText('1 logged').waitFor();
  assert.equal(await m.locator(`#${d}-eligible`).inputValue(), '0', 'the counts start again');
  // A note for the family, then finish: held, counted as 1 of the 8 sessions.
  await m.locator('#coach-note').fill('Strong serve today.');
  await m.getByTestId('save-note').click();
  await m.getByText('Saved', { exact: true }).waitFor();
  const cp = mock.coachPlans.find((x) => x.player_id === AYLIN);
  const before = mock.coachSessions.filter((x) => x.plan_id === cp.id).length;
  await m.getByTestId('complete-session').click();
  await m.getByTestId('finish-sheet').waitFor();
  await m.getByTestId('finish-count').getByText('Counts as 1 of the 8 sessions agreed with the family.').waitFor();
  await m.getByTestId('finish-cancelled').click();
  await m.getByTestId('finish-count').getByText('Doesn’t count as a session.').waitFor();
  await m.getByTestId('finish-held').click();
  await shot(m, 'run-session-finish');
  await m.getByTestId('finish-save').click();
  await m.getByTestId('run-finished').getByText('Finished · Held').waitFor();
  await m.getByTestId('run-status').getByText('Held').waitFor();
  const logged = mock.coachSessions.filter((x) => x.plan_id === cp.id);
  assert.equal(logged.length, before + 1);
  assert.equal(logged.at(-1).status, 'held');
  assert.equal(logged.at(-1).note, 'Strong serve today.');
  for (let i = 0; i < 50 && mock.docs.get('academy/data/plans/plan-deniz').data.sessions.find((x) => x.id === 'd2').status !== 'completed'; i++) await m.waitForTimeout(100);
  const d2 = mock.docs.get('academy/data/plans/plan-deniz').data.sessions.find((x) => x.id === 'd2');
  assert.equal(d2.status, 'completed');
  assert.equal(d2.coachNote, 'Strong serve today.');
  await shot(m, 'run-session-done');
  await m.getByTestId('reopen-session').click();
  await m.getByTestId('complete-session').waitFor();
});
await step('coach: Drills and Matches open under the same bars', async () => {
  await m.getByTestId('nav-library').click();
  await m.waitForTimeout(300);
  await m.locator('[data-testid="nav-library"][aria-current="page"]').waitFor();
  await noOverflow(m, 'drills');
  await shot(m, 'page-drills');
  await m.getByTestId('nav-matches').click();
  await m.waitForTimeout(300);
  await noOverflow(m, 'matches');
  await shot(m, 'page-matches');
});
await step('the players page opens "Find a player by name"', async () => {
  await go(m, 'coaching-players');
  await m.getByTestId('open-people').click();
  await m.getByRole('dialog').waitFor();
  await m.keyboard.press('Escape');
});

await step('parent: once Mert accepts Ela, her tab shows the agreement and "Set a goal for Ela"', async () => {
  const r = mock.coachRequests.find((x) => x.player_id === ELA);
  r.status = 'accepted';
  mock.coachPlans.push({
    id: crypto.randomUUID(),
    coach_id: MERT,
    player_id: ELA,
    sessions: 10,
    minutes: 60,
    start_date: day(4),
    goal: null,
    created_by: AYLIN,
    created_at: now,
    ended_at: null,
    ended_by: null,
  });
  await reload(a);
  await a.getByTestId(`player-tab-${ELA}`).click();
  const next = a.getByTestId('family-next');
  await next.getByText('Next session').waitFor();
  await next
    .getByTestId('next-session-title')
    .getByText(short(day(4)))
    .waitFor();
  await next.getByText('Ela with Mert Aksoy · 60 min').waitFor();
  await next.getByText('Topspin Tennis Academy').waitFor();
  await next.getByText('0 of 10 used').waitFor();
  await a.getByTestId('home-set-goal').getByText('Set a goal for Ela').waitFor();
  await a.getByTestId('home-set-goal').getByText('Helps Mert plan the first session').waitFor();
  await a.getByTestId('home-progress-empty').getByText('Ela’s progress shows here after the first test with a coach.').waitFor();
  await shot(a, 'home-parent-next');
});

/* ---------- matches & tournaments ---------- */
await step('matches: underline tabs, the lime "Start a match", the live match, W/L list with filters, statistics', async () => {
  await go(m, 'matches');
  await m.getByTestId(`player-tab-${AYLIN}`).click();
  const tabs = m.getByTestId('tab-matches');
  await m.locator('[data-testid="tab-matches"][aria-current="page"]').waitFor();
  assert.equal(await tabs.innerText().then((x) => x.replace(/\s+/g, ' ')), 'Matches 3');
  const cta = m.getByTestId('new-match');
  await cta.getByText('Start a match').waitFor();
  const bg = await cta.evaluate((e) => getComputedStyle(e).backgroundColor);
  const tabBg = await m.getByTestId(`player-tab-${AYLIN}`).evaluate((e) => getComputedStyle(e).backgroundColor);
  assert.notEqual(bg, tabBg, 'the action is not the colour of the player pills');
  await m.getByTestId('live-banner').getByText('Deniz vs Ali Yılmaz').waitFor();
  await m.getByTestId('live-banner').getByText('Continue charting', { exact: false }).waitFor();
  const list = m.getByTestId('match-list');
  assert.equal(await list.locator('li').count(), 2);
  await list.getByText('Ankara Winter Cup · Round of 16', { exact: false }).waitFor();
  await list.getByLabel('Lost').waitFor();
  await m.getByTestId('filter-tour').click();
  assert.equal(await list.locator('li').count(), 1);
  await m.getByTestId('filter-practice').click();
  await list.getByText('vs Bora').waitFor();
  await m.getByTestId('filter-all').click();
  await m.getByTestId('record').getByText('Record 1–1').waitFor();
  await noOverflow(m, 'matches');
  await shot(m, 'page-matches');
  await cta.click();
  await m.waitForFunction(() => location.hash === '#newmatch');
});
await step('tournaments tab: "Add a tournament", coming up and past, with the record', async () => {
  await go(m, 'matches');
  await m.getByTestId('tab-tournaments').click();
  await m.locator('[data-testid="tab-tournaments"][aria-current="page"]').waitFor();
  await m.getByTestId('open-new-tournament').getByText('Add a tournament').waitFor();
  await m.getByTestId('upcoming-tournaments').getByText('U14 Ankara Open').waitFor();
  await m.getByTestId('upcoming-tournaments').getByText('On now').waitFor();
  const past = m.getByTestId('past-tournaments');
  await past.getByText('Ankara Winter Cup').waitFor();
  await past.getByText('0 won · 1 lost').waitFor();
  await noOverflow(m, 'tournaments');
  await shot(m, 'page-tournaments');
  await m.getByTestId('open-new-tournament').click();
  await m.getByTestId('new-tournament').waitFor();
  await noOverflow(m, 'new tournament');
});
await step('parent: the matches page without the coach’s actions, and a 320px phone', async () => {
  await go(a, 'matches');
  await a.getByTestId(`player-tab-${AYLIN}`).click();
  await a.getByTestId('match-list').waitFor();
  await a.setViewportSize({ width: 320, height: 640 });
  await noOverflow(a, 'parent matches 320');
  await a.setViewportSize({ width: 390, height: 844 });
  await shot(a, 'page-matches-parent');
});

/* ---------- needs your attention (family) ---------- */
await step('parent: all sessions used asks for more; an old "no" is hidden once the child has a coach', async () => {
  const plan = mock.coachPlans.find((x) => x.player_id === AYLIN);
  for (let i = 0; i < 8; i++) mock.coachSessions.push({ id: 900 + i, plan_id: plan.id, on_date: day(-20 + i), status: 'held', note: null, logged_by: MERT, created_at: now });
  mock.coachRequests.push({
    id: crypto.randomUUID(),
    kind: 'new',
    coach_id: MERT,
    player_id: ELA,
    plan_id: null,
    requested_by: AYLIN,
    sessions: 5,
    minutes: 60,
    start_date: null,
    note: null,
    status: 'declined',
    counter: null,
    reply_note: null,
    created_at: new Date(Date.now() - 4 * 864e5).toISOString(),
    expires_at: new Date(Date.now() + 3 * 864e5).toISOString(),
    responded_at: new Date(Date.now() - 2 * 864e5).toISOString(),
  });
  await reload(a);
  await a.getByTestId(`player-tab-${AYLIN}`).click();
  const row = a.getByTestId(`attention-used-${plan.id}`);
  await row.getByText('Deniz has used all 8 sessions').waitFor();
  await row.getByText('Ask Mert for more').waitFor();
  await shot(a, 'home-parent-attention');
  await a.getByTestId(`player-tab-${ELA}`).click();
  await a.getByTestId('home-set-goal').waitFor();
  assert.equal(await a.locator('[data-testid^="attention-req-"]').count(), 0, 'Ela has Mert now: the old "no" is not shown');
  await a.getByTestId(`player-tab-${AYLIN}`).click();
  await row.click();
  await a.waitForFunction((id) => location.hash === `#coaches-more-${id}`, plan.id);
});

/* ---------- Persian, small phone ---------- */
await step('Persian on a 320px phone: the parent and coach homes fit', async () => {
  for (const [email, path] of [
    ['aylin@example.com', 'dashboard'],
    ['mert@example.com', 'dashboard'],
    ['mert@example.com', 'planner'],
    ['mert@example.com', 'plansession-new'],
    ['mert@example.com', 'progress'],
    ['mert@example.com', 'session-d2'],
    ['aylin@example.com', 'progress'],
  ]) {
    const p = await person({ viewport: { width: 320, height: 640 }, lang: 'fa' });
    await p.getByTestId('have-account').click();
    await p.getByTestId('email').fill(email);
    await p.getByTestId('pw').fill('password123');
    await p.getByTestId('sign-in').click();
    await app(p);
    await go(p, path);
    await p.waitForTimeout(800);
    await noOverflow(p, `${email} ${path} fa 320`);
    if (email.startsWith('mert')) await shot(p, `${path}-coach-fa-320`);
    await p.context().close();
  }
});

await step('no page errors', async () => {
  assert.deepEqual(errors, []);
});

console.log(`${passed} home checks passed`);
await browser.close();
site.close();
mock.server.close();
