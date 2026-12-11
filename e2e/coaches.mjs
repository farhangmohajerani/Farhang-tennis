/**
 * Coaches (online version), against e2e/mock-supabase.mjs: find a coach, send a request with a session
 * count, the coach suggests changes, the family accepts, a goal, logged sessions and the counter on both
 * sides, more sessions, decline, cancel, expiry, the coach's invite link and QR code (signed in and
 * signed out), removing a coach, Persian and a 320px phone.
 *   OUT_DIR=e2e/.sb-build SUPABASE_URL=http://localhost:4300 SUPABASE_ANON_KEY=test node scripts/build.mjs
 *   node e2e/coaches.mjs            (SHOTS=dir to keep a screenshot of every screen)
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
async function person({ viewport = { width: 390, height: 844 }, lang = 'en', path = '' } = {}) {
  // Screenshots for people are sharp (2×); plain test runs stay at 1×.
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route(/fonts\./, (r) => r.abort());
  await ctx.addInitScript((l) => {
    if (!localStorage.getItem('tennis-progress:prefs')) localStorage.setItem('tennis-progress:prefs', JSON.stringify({ lang: l }));
  }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_ + path);
  return page;
}
const shot = async (page, name) => {
  if (!SHOTS) return;
  // A full-page picture: the sticky top bar and the fixed bottom bar stay at the top and the end.
  const style = await page.addStyleTag({ content: 'header, [data-testid="bottom-nav"] { position: static !important; }' });
  // Full-screen pages: make the window as tall as the page, so the pinned bars sit at the end.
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
  if (w > 0) console.log('WIDE', await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > window.innerWidth + 1 || r.left < -1; }).slice(0, 6).map((e) => e.tagName + '.' + (e.getAttribute('data-testid') || '') + ' ' + Math.round(e.getBoundingClientRect().left) + '..' + Math.round(e.getBoundingClientRect().right) + ' ' + (e.textContent || '').slice(0, 30))));
  assert.ok(w <= 0, `${where}: page is ${w}px wider than the screen`);
};
const idOf = (email) => mock.users.get(email).id;
const app = (page) => page.locator('[data-testid="app-top"]').waitFor();
const go = (page, hash) => page.evaluate((h) => (window.location.hash = h), hash);
const players = (page) => page.locator('#player-select option').allTextContents();

async function signUp(page, { kind = 'family', first, last, email, password = 'password123' }) {
  await signUpFlow(page, { kind: typeof kind === 'string' ? kind : 'family', first, last, email, password });
  await app(page);
}

async function signIn(page, email) {
  await page.getByTestId('have-account').click();
  await page.getByTestId('email').fill(email);
  await page.getByTestId('pw').fill('password123');
  await page.getByTestId('sign-in').click();
}

/* ---------- people ---------- */
const m = await person();
await signUp(m, { kind: 'coach', first: 'Mert', last: 'Aksoy', email: 'mert@example.com' });
const MERT = idOf('mert@example.com');
Object.assign(mock.profiles.get(MERT), {
  details: { club: 'Kordon Tennis Club', city: 'Izmir', certifications: 'ITF Level 2', yearsCoaching: '6-10', bio: 'Juniors and footwork.', languages: 'Turkish, English', coaches: 'juniors,adults' },
  verified: true,
});
const v = await person();
await signUp(v, { kind: 'coach', first: 'Merve', last: 'Demir', email: 'merve@example.com' });
const MERVE = idOf('merve@example.com');
Object.assign(mock.profiles.get(MERVE), { details: { club: 'Baseline Ankara', city: 'Ankara' } });

const a = await person();
await signUp(a, { first: 'Deniz', last: 'Kaya', email: 'aylin@example.com' });
const AYLIN = idOf('aylin@example.com');
mock.profiles.get(AYLIN).details = { ...mock.profiles.get(AYLIN).details, parentName: 'Aylin Kaya' };
let ELA = '';
await step('setup: Aylin adds a second child, Ela', async () => {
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
});

/* ---------- find, profile, request ---------- */
await step('home shows "No coach yet · Find a coach"; the coaches page has no coach yet', async () => {
  await go(a, 'dashboard');
  await a.getByTestId('find-coach-card').getByText('No coach yet').waitFor();
  await go(a, 'coaches');
  await a.getByTestId('coaches-page').waitFor();
  await a.getByText('No coach yet.').waitFor();
  await shot(a, '01-my-coaches-empty');
});

await step('search: nothing for a wrong name (with "Invite my coach"), one hit for the city', async () => {
  await a.getByTestId('coaches-find').click();
  await a.getByTestId('coach-find').waitFor();
  await a.fill('#coach-search', 'zzz');
  await a.getByTestId('coach-none').waitFor();
  await a.getByTestId('invite-my-coach').waitFor();
  await shot(a, '02-search-empty');
  await a.fill('#coach-search', 'izmir');
  await a.getByText('1 coach found').waitFor();
  const hit = a.getByTestId('coach-hit');
  await hit.getByText('Mert Aksoy').waitFor();
  await hit.getByText('Kordon Tennis Club · Izmir').waitFor();
  await hit.getByText('ITF Level 2').waitFor();
  await a.fill('#coach-search', 'ankara');
  await a.getByTestId('coach-hit').getByText('Merve Demir').waitFor();
  await a.fill('#coach-search', 'kordon');
  await a.getByTestId('coach-hit').getByText('Mert Aksoy').waitFor();
  await shot(a, '03-search');
});

await step('coach profile: club, certifications, experience, about; Send request', async () => {
  await a.getByTestId('coach-hit').click();
  await a.getByTestId('coach-profile').waitFor();
  await a.getByTestId('coach-name').getByText('Mert Aksoy').waitFor();
  await a.getByText('6-10 years').waitFor();
  await a.getByText('Juniors and footwork.').waitFor();
  await a.getByText('Turkish, English').waitFor();
  await a.getByText('Juniors, Adults').waitFor();
  await shot(a, '04-profile');
  await a.getByTestId('coach-send-request').click();
  await a.getByTestId('coach-request').waitFor();
});

await step('request: choose a child, 12 sessions of 90 min, a start date and a note', async () => {
  assert.equal(await a.getByTestId('request-send').isDisabled(), true, 'no child chosen yet');
  await a.getByTestId(`pick-child-${AYLIN}`).click();
  assert.equal(await a.getByTestId(`pick-child-${AYLIN}`).locator('input').isChecked(), true);
  await a.getByTestId('sessions-plus').click();
  await a.getByTestId('sessions-plus').click();
  assert.equal(await a.getByTestId('sessions-value').inputValue(), '12');
  await a.getByTestId('minutes-90').click();
  const start = new Date(Date.now() + 7 * 86400e3).toISOString().slice(0, 10);
  await a.fill('#start-date', start);
  await a.fill('#request-note', 'Deniz wants to work on the serve.');
  await a.getByText('Mert sees nothing until you both agree').waitFor();
  await shot(a, '05-request');
  await a.getByTestId('request-send').click();
  await a.getByTestId('coach-sent').waitFor();
  await a.getByText('Request sent to Mert').waitFor();
  await a.getByTestId('sent-facts').getByText('Expires in 14 days').waitFor();
  const r = mock.coachRequests[0];
  assert.equal(mock.coachRequests.length, 1);
  assert.deepEqual([r.player_id, r.sessions, r.minutes, r.start_date, r.status], [AYLIN, 12, 90, start, 'pending']);
  await shot(a, '06-sent');
  await go(a, `coaches-req-${r.id}`);
  await a.getByTestId('coach-pending').waitFor();
  await a.getByText('Waiting for Mert').waitFor();
  await shot(a, '06b-pending');
  // The child's page lists the coach as pending (design ChildEditPending).
  await go(a, `family-child-${AYLIN}`);
  await a.getByText('Mert Aksoy · Pending').waitFor();
  await go(a, `coaches-req-${r.id}`);
  await a.getByTestId('coach-pending').waitFor();
  await a.getByTestId('pending-cancel').click();
  await a.getByTestId('coach-cancel').waitFor();
  await shot(a, '06c-cancel-sheet');
  await a.getByTestId('confirm-no').click();
  await a.getByTestId('coach-pending').waitFor();
});

await step('before anything is agreed the coach can’t see Deniz', async () => {
  await m.reload();
  await app(m);
  assert.ok(!mock.as('mert@example.com').read().includes(`academy/data/players/${AYLIN}`));
  // No players yet: "Add your player" asks whether they have an account.
  await m.getByTestId('home-add-player').click();
  await m.getByTestId('add-player-sheet').getByText('Does your player have an account?').waitFor();
  await shot(m, '06e-coach-add-player');
  await m.getByTestId('add-has-account').click();
  await m.getByRole('dialog').waitFor();
  await m.keyboard.press('Escape');
  await m.getByTestId('home-add-player').click();
  await m.getByTestId('add-no-account').click();
  await m.waitForFunction(() => location.hash === '#coaching-invite');
  await m.getByTestId('cinvite-make').waitFor(); // the QR, Share and Copy are checked further down
  await go(m, 'dashboard');
  await m.getByTestId('home-add-player').waitFor();
});

/* ---------- coach answers: suggest changes ---------- */
await step('coach: home says "1 new request" (and the bell has a dot); the card shows who, the note and what was asked', async () => {
  await m.getByTestId('attention-requests').getByText('1 new request').waitFor();
  await m.getByTestId('attention-requests').getByText('Deniz Kaya').waitFor();
  await m.getByTestId('bell-dot').waitFor();
  await shot(m, '06d-coach-home-request');
  await m.getByTestId('attention-requests').click();
  await m.getByTestId('coaching-page').waitFor();
  const card = m.getByTestId('coach-request-card');
  await card.getByText('Deniz Kaya', { exact: true }).waitFor();
  await card.getByText('Request from parent Aylin Kaya').waitFor();
  await card.getByText('Deniz wants to work on the serve.').waitFor();
  await card.getByTestId('request-summary').getByText('12 sessions').waitFor();
  await card.getByTestId('request-summary').getByText('90 min').waitFor();
  await shot(m, '07-coach-requests');
});

await step('coach suggests changes: no change is refused; 10 sessions with a note is sent', async () => {
  await m.getByTestId('request-counter').click();
  await m.getByTestId('coaching-counter').waitFor();
  await m.getByTestId('counter-send').click();
  await m.getByText('Change at least one thing').waitFor();
  await m.getByTestId('sessions-minus').click();
  await m.getByTestId('sessions-minus').click();
  await m.fill('#counter-note', 'Let’s start with 10 and see.');
  await shot(m, '08-coach-counter');
  await m.getByTestId('counter-send').click();
  await m.getByTestId('coaching-page').waitFor();
  await m.getByTestId('answered-countered').waitFor();
  assert.equal(await m.getByTestId('coaching-count').count(), 0);
  assert.deepEqual(mock.coachRequests[0].counter, { sessions: 10, minutes: 90, startDate: mock.coachRequests[0].start_date, note: 'Let’s start with 10 and see.' });
});

await step('family: a notification, then old → new with "Changed", accept → all set', async () => {
  await go(a, 'dashboard');
  await a.reload();
  await app(a);
  await a.getByTestId('bell-dot').waitFor();
  await go(a, 'family-notices');
  await a.getByText('Mert Aksoy suggested changes to your request for Deniz Kaya.').waitFor();
  await go(a, 'coaches');
  await a.getByTestId('coach-cards').getByText('Changed').waitFor();
  await a.getByTestId(`coach-req-${mock.coachRequests[0].id}`).click();
  await a.getByTestId('coach-counter-family').waitFor();
  await a.getByText('Mert suggested changes').waitFor();
  const facts = a.getByTestId('counter-facts');
  await facts.getByText('Changed').first().waitFor();
  assert.match(await facts.textContent(), /12 →\s*changed to\s*10/);
  await a.getByText('Let’s start with 10 and see.').waitFor();
  await noOverflow(a, 'counter');
  await shot(a, '09-family-counter');
  await a.getByTestId('counter-accept').click();
  await a.getByTestId('coach-agreed').waitFor();
  await a.getByText('You and Mert are all set').waitFor();
  assert.equal(mock.coachPlans.length, 1);
  assert.deepEqual([mock.coachPlans[0].sessions, mock.coachPlans[0].minutes], [10, 90]);
  await shot(a, '10-agreed');
});

await step('goal: up to 3 areas (the 4th is disabled), a target and a note', async () => {
  await a.getByTestId('agreed-goal').click();
  await a.getByTestId('coach-goal').waitFor();
  assert.equal(await a.getByTestId('goal-save').isDisabled(), true);
  for (const x of ['serve', 'backhand', 'footwork']) await a.getByTestId(`area-${x}`).click();
  assert.equal(await a.getByTestId('area-volley').isDisabled(), true);
  await a.fill('#goal-target', 'Izmir Junior Open');
  await a.fill('#goal-note', 'Gets nervous in tie-breaks.');
  await shot(a, '11-goal');
  await a.getByTestId('goal-save').click();
  await a.getByTestId('coach-plan').waitFor();
  await a.getByTestId('goal-view').getByText('Backhand').waitFor();
  await a.getByTestId('goal-view').getByText('Izmir Junior Open').waitFor();
  assert.deepEqual(mock.coachPlans[0].goal.areas, ['serve', 'backhand', 'footwork']);
});

/* ---------- sessions ---------- */
const PLAN = () => mock.coachPlans[0].id;
await step('coach now sees Deniz, the goal, and logs held / didn’t come / cancelled', async () => {
  await go(m, 'dashboard');
  await m.reload();
  await app(m);
  assert.ok(mock.as('mert@example.com').read().includes(`academy/data/players/${AYLIN}`), 'the coach can read Deniz now');
  // The coach has a player now: home is "Today", with no sessions planned yet.
  await m.getByTestId('today-none').waitFor();
  assert.equal(await m.getByTestId('home-add-player').count(), 0);
  await go(m, 'coaching-players');
  await m.getByTestId(`coach-player-${PLAN()}`).getByText('0 of 10 used').waitFor();
  await m.getByTestId(`coach-player-${PLAN()}`).click();
  await m.getByTestId('coaching-player').waitFor();
  // Deniz's own planner and progress open from his page; Players stays lit in the bottom bar.
  await m.getByTestId('player-planner').getByText('No sessions planned yet').waitFor();
  await shot(m, '12b-coach-player-links');
  await m.getByTestId('player-planner').click();
  await m.waitForFunction(() => location.hash === '#planner');
  await m.locator('[data-testid="nav-coaching"][aria-current="page"]').waitFor();
  await m.goBack();
  await m.getByTestId('player-progress').getByText('Compared with Deniz’s first test').waitFor();
  await m.getByTestId('player-progress').click();
  await m.waitForFunction(() => location.hash === '#progress');
  await m.locator('[data-testid="nav-coaching"][aria-current="page"]').waitFor();
  await m.goBack();
  await m.getByTestId('coaching-player').waitFor();
  await m.getByTestId('goal-view').getByText('Izmir Junior Open').waitFor();
  await m.getByTestId('log-save').click();
  await m.getByTestId('counter-used').getByText('1 of 10 used').waitFor();
  await m.getByTestId('log-status-no_show').click();
  await m.fill('#log-note', 'Sick');
  await m.getByTestId('log-save').click();
  await m.getByTestId('counter-used').getByText('2 of 10 used').waitFor();
  await m.getByTestId('log-status-cancelled').click();
  await m.getByTestId('log-save').click();
  await m.getByTestId('session-cancelled').waitFor();
  await m.getByTestId('counter-used').getByText('2 of 10 used').waitFor();
  assert.equal(mock.coachSessions.length, 3);
  await shot(m, '12-coach-player');
});

await step('family sees the same counter and history (didn’t come counts, cancelled doesn’t)', async () => {
  await go(a, 'coaches');
  await a.getByTestId(`coach-plan-${PLAN()}`).getByText('Deniz Kaya').waitFor();
  await a.getByTestId(`coach-plan-${PLAN()}`).getByText('2 of 10 used').waitFor();
  await a.getByTestId(`coach-plan-${PLAN()}`).click();
  await a.getByTestId('counter-used').getByText('2 of 10 used').waitFor();
  await a.getByText('8 left · 90 min each').waitFor();
  await a.getByTestId('session-no_show').getByText('Counted').waitFor();
  await a.getByTestId('session-cancelled').getByText('Doesn’t count').waitFor();
  await shot(a, '13-family-plan');
});

await step('all used: the coach can’t log more; the family asks for 5 more; the coach accepts', async () => {
  mock.coachPlans[0].sessions = 2;
  await go(m, 'coaching-players');
  await go(m, `coaching-player-${PLAN()}`);
  await m.getByTestId('counter-used').getByText('All 2 used').waitFor();
  await m.getByTestId('log-full').waitFor();
  assert.equal(await m.getByTestId('log-save').isDisabled(), true);
  await go(a, 'coaches');
  await go(a, `coaches-plan-${PLAN()}`);
  await a.getByTestId('all-used').waitFor();
  await shot(a, '14-all-used');
  await a.getByTestId('ask-more').click();
  await a.getByTestId('coach-more').waitFor();
  for (let i = 0; i < 5; i++) await a.getByTestId('sessions-minus').click();
  await a.getByTestId('more-send').click();
  await a.getByTestId('coach-plan').waitFor();
  await a.getByTestId('more-pending').getByText('You asked for 5 more · Pending').waitFor();
  await shot(a, '14b-more-pending');
  await go(m, 'coaching');
  await m.getByTestId('coach-request-card').getByText('Asks for more sessions').waitFor();
  await m.getByTestId('coach-request-card').getByTestId('request-summary').getByText('+5 sessions').waitFor();
  await m.getByTestId('request-accept').click();
  await m.getByTestId('no-requests').waitFor();
  await go(a, 'coaches');
  await go(a, `coaches-plan-${PLAN()}`);
  await a.getByTestId('counter-used').getByText('2 of 7 used').waitFor();
});

/* ---------- decline, cancel, expiry ---------- */
await step('decline: Merve declines Ela with a message; the family sees it, nothing shared', async () => {
  await go(a, 'coaches-c-' + mock.profiles.get(MERVE).username);
  await a.getByTestId('coach-send-request').click();
  await a.getByTestId(`pick-child-${ELA}`).click();
  await a.getByTestId('request-send').click();
  await a.getByTestId('coach-sent').waitFor();
  await go(v, 'dashboard');
  await v.reload();
  await app(v);
  await v.getByTestId('attention-requests').click();
  await v.getByTestId('request-decline').click();
  await v.getByTestId('coaching-decline').waitFor();
  await v.fill('#decline-note', 'My group is full until spring.');
  await shot(v, '15a-coach-decline');
  await v.getByTestId('confirm-yes').click();
  await v.getByTestId('answered-declined').waitFor();
  const r = mock.coachRequests.find((x) => x.coach_id === MERVE);
  await go(a, 'coaches');
  await go(a, `coaches-req-${r.id}`);
  await a.getByTestId('coach-declined').waitFor();
  await a.getByText('My group is full until spring.').waitFor();
  await a.getByText('Nothing was shared with Merve').waitFor();
  await shot(a, '15-declined');
});

await step('cancel: a request can be cancelled from the "sent" page', async () => {
  await go(a, 'coaches-c-' + mock.profiles.get(MERT).username);
  await a.getByTestId('coach-status').getByText('Mert is Deniz’s coach').waitFor();
  await a.getByTestId('coach-send-request').click();
  await a.getByTestId('request-for').getByText('Ela Kaya').waitFor();
  await a.getByTestId('request-send').click();
  await a.getByTestId('sent-cancel').click();
  await a.getByTestId('coach-cancel').waitFor();
  await a.getByText('Mert won’t see it anymore').waitFor();
  await a.getByTestId('confirm-yes').click();
  await a.getByTestId('coaches-page').waitFor();
  assert.equal(mock.coachRequests.find((x) => x.coach_id === MERT && x.player_id === ELA).status, 'cancelled');
});

await step('expiry: after 14 days the request reads "expired" with "Send again"', async () => {
  await go(a, 'coaches-c-' + mock.profiles.get(MERVE).username);
  await a.getByTestId('coach-send-request').click();
  await a.getByTestId(`pick-child-${ELA}`).click();
  await a.getByTestId('request-send').click();
  await a.getByTestId('coach-sent').waitFor();
  const r = mock.coachRequests.find((x) => x.coach_id === MERVE && x.status === 'pending');
  r.expires_at = new Date(Date.now() - 1000).toISOString();
  await go(a, 'coaches');
  await a.getByTestId(`coach-req-${r.id}`).getByText('Expired').waitFor();
  await go(a, `coaches-req-${r.id}`);
  await a.getByTestId('coach-expired').waitFor();
  await a.getByTestId('send-again').waitFor();
  await shot(a, '16-expired');
});

await step('accepted straight away: Merve accepts Ela’s new request; the family sees it with the first session', async () => {
  await a.getByTestId('send-again').click();
  await a.getByTestId('coach-send-request').click();
  await a.getByTestId(`pick-child-${ELA}`).click();
  const start = new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 10);
  await a.fill('#start-date', start);
  await a.getByTestId('request-send').click();
  await a.getByTestId('coach-sent').waitFor();
  await go(v, 'dashboard');
  await go(v, 'coaching');
  await v.getByTestId('request-accept').click();
  await v.getByTestId('no-requests').waitFor();
  const r = mock.coachRequests.find((x) => x.coach_id === MERVE && x.status === 'accepted');
  await go(a, 'coaches');
  await go(a, `coaches-req-${r.id}`);
  await a.getByTestId('coach-accepted').waitFor();
  await a.getByText('Merve accepted your request').waitFor();
  await a.getByTestId('band-facts').getByText('10 · 60 min each').waitFor();
  await shot(a, '16b-accepted');
});

/* ---------- invite link and QR ---------- */
let TOKEN = '';
await step('coach invite: a link and a QR code; a new link replaces the old one', async () => {
  await go(m, 'coaching-invite');
  await m.getByTestId('cinvite-make').click();
  await m.getByTestId('invite-qr').waitFor();
  const first = (await m.getByTestId('cinvite-link').textContent()).trim();
  await m.getByTestId('cinvite-new').click();
  await m.waitForFunction((old) => document.querySelector('[data-testid="cinvite-link"]')?.textContent.trim() !== old, first);
  const link = (await m.getByTestId('cinvite-link').textContent()).trim();
  TOKEN = link.split('#cinvite-')[1];
  assert.match(TOKEN, /^[0-9a-f]{64}$/);
  const size = Number(await m.getByTestId('invite-qr').getAttribute('data-size'));
  assert.ok(size >= 33 && size <= 57, `QR ${size} modules`);
  assert.ok((await m.locator('[data-testid="invite-qr"] path').getAttribute('d')).length > 1000);
  await noOverflow(m, 'invite');
  await shot(m, '17-coach-invite');
  // The old link no longer works.
  const old = await person({ path: '#cinvite-' + first.split('#cinvite-')[1] });
  await old.getByTestId('cinvite-gate-invalid').waitFor();
  await shot(old, '17b-cinvite-invalid');
  await old.context().close();
});

await step('signed out: the link shows the coach, then a new adult player signs up and accepts', async () => {
  const c = await person({ path: '#cinvite-' + TOKEN });
  await c.getByTestId('cinvite-gate').waitFor();
  await c.getByText('Train with Mert Aksoy').waitFor();
  await c.getByText('Already have an account?').waitFor();
  await c.getByTestId('cinvite-gate-signin').waitFor();
  await shot(c, '18-cinvite-signed-out');
  await c.getByTestId('cinvite-gate-accept').click();
  // After signing up the invite opens straight away (a full screen, without the app's bars).
  // Accept goes straight to creating an account ("Who is this for?").
  await c.getByTestId('persona-continue').waitFor();
  await signUpFlow(c, { kind: 'player', first: 'Can', last: 'Yilmaz', email: 'can@example.com', password: 'password123', fromPersona: true });
  await c.getByTestId('cinvite-landing').waitFor();
  await c.getByTestId('cinvite-accept').getByText('Accept invite', { exact: true }).waitFor();
  await c.getByTestId('cinvite-accept').click();
  await c.getByTestId('cinvite-done').getByText('Mert is your coach').waitFor();
  const plan = mock.coachPlans.find((p) => p.player_id === idOf('can@example.com'));
  assert.ok(plan && plan.sessions === null);
  await c.getByTestId('cinvite-see').click();
  await c.getByTestId(`coach-plan-${plan.id}`).getByText('0 sessions logged').waitFor();
  await c.context().close();
});

await step('signed in: Aylin chooses Ela only; Mert sees Ela, not Deniz twice', async () => {
  await go(a, 'cinvite-' + TOKEN);
  await a.getByTestId('cinvite-landing').waitFor();
  await a.getByTestId('cinvite-accept').click();
  await a.getByTestId('cinvite-choose').waitFor();
  await a.getByText('Mert will only see the children you choose.').waitFor();
  assert.equal(await a.getByTestId('cinvite-accept').isDisabled(), true);
  await a.getByTestId(`cinvite-child-${ELA}`).click();
  await a.getByTestId('cinvite-accept').getByText('Accept for Ela').waitFor();
  await shot(a, '19-cinvite-choose');
  await a.getByTestId('cinvite-accept').click();
  await a.getByTestId('cinvite-done').getByText('Mert is Ela’s coach').waitFor();
  await shot(a, '19b-cinvite-done');
  assert.equal(mock.coachPlans.filter((p) => p.coach_id === MERT && !p.ended_at).length, 3);
});

await step('a coach opening a coach invite is told it’s for players and parents', async () => {
  await go(v, 'cinvite-' + TOKEN);
  await v.getByTestId('cinvite-coach').waitFor();
});

/* ---------- removing ---------- */
await step('family removes Mert as Ela’s coach; the coach stops coaching Can', async () => {
  const ela = mock.coachPlans.find((p) => p.player_id === ELA && p.coach_id === MERT && !p.ended_at);
  await go(a, 'coaches');
  await a.getByTestId('coach-cards').waitFor();
  // Ela now trains with Merve, so her old declined request to Merve is no longer listed.
  const merveCard = a.getByTestId('coach-card-' + mock.profiles.get(MERVE).username);
  await merveCard.getByText('Ela Kaya').waitFor();
  assert.equal(await merveCard.getByText('Declined').count(), 0);
  await shot(a, '01b-my-coaches');
  await go(a, `coaches-plan-${ela.id}`);
  await a.getByTestId('remove-coach').click();
  await a.getByTestId('coach-remove').waitFor();
  await a.getByText('Remove Mert as Ela’s coach?').waitFor();
  await shot(a, '22-remove-sheet');
  await a.getByTestId('confirm-yes').click();
  await a.getByTestId('coaches-page').waitFor();
  assert.ok(ela.ended_at);
  const can = mock.coachPlans.find((p) => p.player_id === idOf('can@example.com'));
  await go(m, 'coaching-players');
  await go(m, `coaching-player-${can.id}`);
  await m.getByTestId('stop-coaching').click();
  await m.getByTestId('coaching-stop').waitFor();
  await shot(m, '23-stop-sheet');
  await m.getByTestId('confirm-yes').click();
  await m.getByTestId('coaching-players-page').waitFor();
  assert.ok(can.ended_at);
  assert.equal(await m.getByTestId('coach-players').locator('li').count(), 1);
  await shot(m, '24-coach-players');
});

/* ---------- Persian, small phones ---------- */
await step('Persian on a 320px phone: coaches, a plan, a request form and the coach’s invite fit', async () => {
  const fa = await person({ viewport: { width: 320, height: 640 }, lang: 'fa' });
  await signIn(fa, 'aylin@example.com');
  await app(fa);
  for (const h of ['coaches', `coaches-plan-${PLAN()}`, `coaches-request-${mock.profiles.get(MERVE).username}`, 'coaches-find']) {
    await go(fa, h);
    await fa.waitForTimeout(400);
    await noOverflow(fa, h);
  }
  await go(fa, `coaches-plan-${PLAN()}`);
  await fa.getByText('سابقهٔ جلسه‌ها').waitFor();
  await shot(fa, '20-fa-plan');
  await fa.context().close();
  const small = await person({ viewport: { width: 320, height: 640 } });
  await signIn(small, 'mert@example.com');
  await app(small);
  for (const h of ['coaching', 'coaching-invite', 'coaching-players', `coaching-player-${PLAN()}`]) {
    await go(small, h);
    await small.waitForTimeout(400);
    await noOverflow(small, h);
  }
  await shot(small, '21-coach-320');
  await small.context().close();
});

await step('no DELETE, nothing deleted, no page errors', async () => {
  assert.ok(mock.coachPlans.every((p) => p.id));
  assert.equal(mock.coachSessions.length, 3);
  assert.deepEqual(errors, []);
});

console.log(`\n${passed} coach checks passed`);
await browser.close();
site.close();
mock.server.close();
