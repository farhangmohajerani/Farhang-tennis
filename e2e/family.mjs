/**
 * The family (online version), against e2e/mock-supabase.mjs: add and edit a child, invite a second
 * parent by link (signed out) and by code (signed in), family notifications, leave, hand over the
 * admin role, remove a child and a parent (marked as removed, never deleted), Persian, small phones.
 *   OUT_DIR=e2e/.sb-build SUPABASE_URL=http://localhost:4300 SUPABASE_ANON_KEY=test node scripts/build.mjs
 *   node e2e/family.mjs            (SHOTS=dir to keep a screenshot of every screen)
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
  const style = await page.addStyleTag({ content: 'header, nav[aria-label="Main mobile"] { position: static !important; }' });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await style.evaluate((el) => el.remove());
};
const noOverflow = async (page, where) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(w <= 0, `${where}: page is ${w}px wider than the screen`);
};
const idOf = (email) => mock.users.get(email).id;
const app = (page) => page.locator('nav[aria-label="Main mobile"]').waitFor();
const go = async (page, hash) => {
  await page.evaluate((h) => (window.location.hash = h), hash);
};
const players = (page) => page.locator('#player-select option').allTextContents();

async function signUp(page, { first, last, email, password = 'password123' }) {
  await signUpFlow(page, { kind: typeof kind === 'string' ? kind : 'family', first, last, email, password });
  await app(page);
}

/* ---------- Aylin: the first parent, admin of the family ---------- */
const a = await person();
await signUp(a, { first: 'Deniz', last: 'Kaya', email: 'aylin@example.com' });
const AYLIN = idOf('aylin@example.com');

await step('settings show "Your family" with one child; the family page lists Deniz and Aylin as admin', async () => {
  await go(a, 'dashboard');
  await a.getByTestId('open-settings').click();
  await a.getByTestId('settings-your-family').getByText('1 child').waitFor();
  await a.getByTestId('settings-invite-parent').waitFor();
  await a.getByTestId('settings-your-family').click();
  await a.getByTestId('family-page').waitFor();
  await a.getByTestId('family-children').getByText('Deniz Kaya').waitFor();
  await a.getByTestId('family-parent-you').getByText('Parent · Admin').waitFor();
  // The account carries Deniz's name; Aylin's own was asked at sign-up, so she is not asked again.
  await a.getByTestId('family-parent-you').getByText('Aylin Kaya (you)').waitFor();
  assert.equal(await a.getByTestId('your-name').count(), 0);
  assert.equal(mock.profiles.get(AYLIN).details.parentName, 'Aylin Kaya');
  await a.getByText('Only you can invite or remove parents.').waitFor();
  assert.equal(await a.getByTestId('family-leave').count(), 0, 'the admin has no "Leave" link');
  await noOverflow(a, 'family');
  await shot(a, '01-family-admin');
});

let ELA = '';
await step('add a child: names and year are needed, the last name is suggested, Ela joins the player list', async () => {
  await a.getByTestId('family-add-child').click();
  await a.getByTestId('family-add').waitFor();
  assert.equal(await a.locator('#child-last').inputValue(), 'Kaya', 'a sibling’s last name is filled in');
  assert.equal(await a.getByTestId('child-save').isDisabled(), true);
  await a.fill('#child-first', '  Ela  ');
  assert.equal(await a.getByTestId('child-save').isDisabled(), true, 'the year is needed');
  await a.selectOption('#child-year', String(new Date().getFullYear() - 10));
  await shot(a, '02-add-child');
  await a.getByTestId('child-save').click();
  await a.getByTestId('family-page').waitFor();
  await a.getByTestId('family-children').getByText('Ela Kaya').waitFor();
  const kid = mock.familyChildren.find((c) => !c.removed_at && c.player_id.startsWith('kid-'));
  assert.ok(kid, 'a family_children row');
  ELA = kid.player_id;
  await a.waitForFunction(() => document.querySelectorAll('#player-select option').length === 2, null, { timeout: 8000 });
  assert.deepEqual((await players(a)).sort(), ['Deniz Kaya', 'Ela Kaya']);
});

await step('edit a child: hand and name are saved to Ela’s profile', async () => {
  await a.getByTestId(`family-child-${ELA}`).click();
  await a.getByTestId('family-child').waitFor();
  await a.getByTestId('child-hand-left').click();
  await a.fill('#child-first', 'Elanur');
  await shot(a, '03-edit-child');
  await a.getByTestId('child-save').click();
  await a.getByTestId('family-children').getByText('Elanur Kaya').waitFor();
  const doc = mock.docs.get(`academy/data/players/${ELA}`).data;
  assert.equal(doc.hand, 'left');
  assert.equal(doc.name, 'Elanur Kaya');
});

let link = '';
let code = '';
await step('invite a parent: a 6-character code, a 7-day link and the message to send', async () => {
  await go(a, 'family-invite');
  await a.getByTestId('invite-make').click();
  await a.getByTestId('invite-code').waitFor();
  code = (await a.getByTestId('invite-code').textContent()).trim();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  const msg = await a.getByTestId('invite-message').textContent();
  assert.match(msg, /Aylin invited you to follow Deniz and Elanur’s tennis/);
  link = /(http\S+#join-[0-9a-f]{64})/.exec(msg)[1];
  assert.ok(msg.includes(code));
  await noOverflow(a, 'invite');
  await shot(a, '04-invite');
  await a.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await a.getByTestId('invite-copy').click();
  await a.getByTestId('invite-copy').getByText('Copied').waitFor();
  assert.equal(await a.evaluate(() => navigator.clipboard.readText()), msg);
});

/* ---------- Reza: invited by link, no account yet ---------- */
const r = await person({ path: link.slice(link.indexOf('#')) });
await step('the invite link, signed out: who invited them and the children’s first names only', async () => {
  await r.getByTestId('invite-landing').waitFor();
  await r.getByText('Invite from Aylin').waitFor();
  await r.getByRole('heading', { name: 'Join Deniz and Elanur’s family' }).waitFor();
  assert.equal(await r.getByText('Kaya').count(), 0, 'last names are not shown before signing in');
  await noOverflow(r, 'invite landing');
  await shot(r, '05-invite-landing');
});
await step('create the account with their own names: they join as a parent, with no player of their own', async () => {
  await r.getByTestId('invite-accept').click();
  await r.getByTestId('invite-account').waitFor();
  await r.getByText('You’re joining Deniz and Elanur’s family.').waitFor();
  await r.fill('#inv-first', 'Reza');
  await r.fill('#inv-last', 'Kaya');
  await r.fill('#sb-email', 'reza@example.com');
  await r.fill('#sb-password', 'password123');
  assert.equal(await r.getByTestId('invite-create').isDisabled(), true, 'guardian and privacy are needed');
  await r.getByTestId('invite-guardian').check();
  await r.getByTestId('invite-privacy').check();
  await shot(r, '06-invite-account');
  await r.getByTestId('invite-create').click();
  await r.getByTestId('family-joined').waitFor();
  await r.getByRole('heading', { name: 'You’re in Deniz and Elanur’s family' }).waitFor();
  await shot(r, '07-invite-done');
  const REZA = idOf('reza@example.com');
  const row = mock.familyParents.find((x) => x.user_id === REZA && !x.removed_at);
  assert.equal(row?.role, 'parent');
  assert.equal(mock.docs.has(`academy/data/players/${REZA}`), false, 'no player is made for the second parent');
  assert.equal(mock.profiles.get(REZA).holder, 'parent');
  await r.getByTestId('joined-home').click();
  await r.waitForFunction(() => document.querySelectorAll('#player-select option').length === 2, null, { timeout: 8000 });
  assert.deepEqual((await players(r)).sort(), ['Deniz Kaya', 'Elanur Kaya']);
});
await step('the second parent sees the family but cannot invite or remove; they can leave', async () => {
  await go(r, 'family');
  await r.getByTestId('family-page').waitFor();
  await r.getByText('Aylin set up this family. Only they can invite or remove parents.').waitFor();
  await r.getByTestId('family-parent-you').getByText('Reza Kaya (you)').waitFor();
  assert.equal(await r.getByTestId('family-invite').count(), 0);
  await r.getByTestId('family-leave').waitFor();
  // Rows of other parents are not buttons for a non-admin.
  assert.equal(await r.locator(`button[data-testid="family-parent-${AYLIN}"]`).count(), 0);
  await shot(r, '08-family-member');
});

await step('the used link stops working', async () => {
  const c = await person({ path: link.slice(link.indexOf('#')) });
  await c.getByTestId('invite-gate-invalid').waitFor();
  await c.getByText('This invite doesn’t work anymore').waitFor();
  await shot(c, '09-invite-invalid');
  await c.getByTestId('invite-go-back').click();
  await c.getByTestId('auth-welcome').waitFor();
  await c.context().close();
});

await step('Aylin gets a notification: "Reza joined your family", and the count goes away once seen', async () => {
  await a.reload();
  await app(a);
  await a.getByTestId('notices-count').getByText('1').waitFor();
  await a.getByTestId('open-notices').click();
  await a.getByTestId('family-notices').getByText('Reza Kaya joined your family.').waitFor();
  await a.getByText('New', { exact: true }).waitFor();
  await shot(a, '10-notifications');
  await a.getByTestId('notices-count').waitFor({ state: 'detached' });
  await a.reload();
  await app(a);
  assert.equal(await a.getByTestId('notices-count').count(), 0);
});

/* ---------- leave, then join again with a code ---------- */
await step('Reza leaves the family: no more access to the children', async () => {
  await go(r, 'family');
  await r.getByTestId('family-leave').click();
  await r.getByTestId('family-leave-confirm').waitFor();
  await r.getByText('You’ll stop seeing Deniz and Elanur’s training, matches and progress.').waitFor();
  await r.getByTestId('confirm-yes').click();
  await r.waitForFunction(() => document.querySelectorAll('#player-select option').length === 0, null, { timeout: 8000 });
  const row = mock.familyParents.find((x) => x.user_id === idOf('reza@example.com'));
  assert.ok(row.removed_at, 'marked as left, not deleted');
  await go(r, 'family');
  await r.getByTestId('family-none').waitFor();
});
await step('a wrong code is refused; the new code from Aylin works (signed in)', async () => {
  await go(a, 'family-invite');
  // The used invite is gone: Aylin makes a new one.
  await a.getByTestId('invite-make').click();
  await a.getByTestId('invite-code').waitFor();
  const old = code;
  code = (await a.getByTestId('invite-code').textContent()).trim();
  assert.notEqual(code, old);
  await r.getByTestId('family-have-code').click();
  await r.getByTestId('family-join').waitFor();
  await r.fill('#join-code', 'ZZZZZZ');
  await r.getByTestId('join-submit').click();
  await r.getByTestId('family-error').getByText('This code doesn’t work.').waitFor();
  await r.fill('#join-code', code.toLowerCase());
  await shot(r, '11-join-code');
  await r.getByTestId('join-submit').click();
  await r.getByTestId('family-joined').waitFor();
  await r.waitForFunction(() => document.querySelectorAll('#player-select option').length === 2, null, { timeout: 8000 });
});

/* ---------- admin hand-over, removing a child and a parent ---------- */
await step('Aylin makes Reza admin; Reza can now invite, Aylin cannot', async () => {
  await go(a, 'family');
  await a.getByTestId(`family-parent-${idOf('reza@example.com')}`).click();
  await a.getByTestId('family-parent').waitFor();
  await shot(a, '12-parent');
  await a.getByTestId('parent-make-admin').click();
  await a.getByTestId('family-make-admin').waitFor();
  await a.getByTestId('confirm-yes').click();
  await a.getByTestId('family-page').waitFor();
  await a.getByTestId('family-leave').waitFor();
  assert.equal(await a.getByTestId('family-invite').count(), 0);
  await go(r, 'dashboard');
  await go(r, 'family');
  await r.getByTestId('family-invite').waitFor();
  await r.getByTestId('family-parent-you').getByText('Parent · Admin').waitFor();
});
await step('the admin removes a child: marked as removed, gone for both parents', async () => {
  await r.getByTestId(`family-child-${ELA}`).click();
  await r.getByTestId('child-remove').click();
  await r.getByTestId('family-remove-child').waitFor();
  await r.getByRole('heading', { name: 'Remove Elanur from your family?' }).waitFor();
  await shot(r, '13-remove-child');
  await r.getByTestId('confirm-yes').click();
  await r.getByTestId('family-page').waitFor();
  assert.equal(await r.getByTestId(`family-child-${ELA}`).count(), 0);
  const row = mock.familyChildren.find((c) => c.player_id === ELA);
  assert.ok(row.removed_at, 'stamped, not deleted');
  assert.ok(mock.docs.has(`academy/data/players/${ELA}`), 'the player’s data is kept');
  await a.reload();
  await app(a);
  await go(a, 'family');
  await a.getByTestId('family-page').waitFor();
  assert.equal(await a.getByTestId(`family-child-${ELA}`).count(), 0);
  await a.getByTestId('notices-count').waitFor();
});
await step('the admin removes the other parent: Aylin loses access straight away', async () => {
  await r.getByTestId(`family-parent-${AYLIN}`).click();
  await r.getByTestId('parent-remove').click();
  await r.getByTestId('family-remove-parent').waitFor();
  await r.getByText('Aylin will lose access to Deniz straight away.').waitFor();
  await shot(r, '14-remove-parent');
  await r.getByTestId('confirm-yes').click();
  await r.getByTestId('family-page').waitFor();
  assert.equal(await r.getByTestId(`family-parent-${AYLIN}`).count(), 0);
  assert.ok(mock.familyParents.find((x) => x.user_id === AYLIN).removed_at);
  await a.reload();
  await app(a);
  await go(a, 'family');
  await a.getByTestId('family-none').waitFor();
});

/* ---------- an invite link for someone who already has an account ---------- */
await step('“Sign in to accept”: an existing account signs in and accepts the invite', async () => {
  await go(r, 'family-invite');
  await r.getByTestId('invite-make').click();
  const msg = await r.getByTestId('invite-message').textContent();
  const l2 = /(#join-[0-9a-f]{64})/.exec(msg)[1];
  const b = await person({ path: l2 });
  await b.getByTestId('invite-accept').click();
  await b.getByTestId('invite-sign-in').click();
  await b.getByTestId('auth-signin').waitFor();
  await b.getByTestId('email').fill('aylin@example.com');
  await b.getByTestId('pw').fill('password123');
  await b.getByTestId('sign-in').click();
  await b.getByTestId('join-landing').waitFor();
  await b.getByTestId('invite-accept').click();
  await b.getByTestId('family-joined').waitFor();
  await b.getByRole('heading', { name: 'You’re in Deniz’s family' }).waitFor();
  assert.equal(mock.familyParents.filter((x) => x.user_id === AYLIN && !x.removed_at).length, 1);
  await b.context().close();
});

await step('Persian: the family page reads right to left and fits a 320px phone', async () => {
  const s = await person({ lang: 'fa', viewport: { width: 320, height: 700 } });
  await s.getByTestId('auth-signin').or(s.getByTestId('auth-welcome')).waitFor();
  if (await s.getByTestId('have-account').count()) await s.getByTestId('have-account').click();
  await s.getByTestId('email').fill('reza@example.com');
  await s.getByTestId('pw').fill('password123');
  await s.getByTestId('sign-in').click();
  await app(s);
  await go(s, 'family');
  await s.getByRole('heading', { name: 'خانوادهٔ شما' }).waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.dir), 'rtl');
  await noOverflow(s, 'family fa 320');
  await shot(s, '15-family-fa');
  await go(s, 'family-invite');
  await s.getByTestId('invite-make').click();
  await s.getByTestId('invite-code').waitFor();
  await noOverflow(s, 'invite fa 320');
  await shot(s, '16-invite-fa');
  await s.context().close();
});

await step('nothing was deleted, and no page errors', async () => {
  // Leaving and rejoining reuses the same row; removed rows stay, stamped.
  assert.equal(mock.familyParents.length, 2);
  assert.ok(mock.familyChildren.find((c) => c.player_id === ELA).removed_at);
  assert.ok(mock.docs.has(`academy/data/players/${ELA}`));
  assert.deepEqual(errors, []);
});

await step('signing up with a family code: the code shows the family, the parent joins it and adds a child', async () => {
  // Reza is the family's admin by now.
  const z = await person();
  if (await z.getByTestId('have-account').count()) await z.getByTestId('have-account').click();
  await z.getByTestId('email').fill('reza@example.com');
  await z.getByTestId('pw').fill('password123');
  await z.getByTestId('sign-in').click();
  await app(z);
  await go(z, 'family-invite');
  await z.getByTestId('invite-make').or(z.getByTestId('invite-code')).first().waitFor();
  if (await z.getByTestId('invite-make').count()) await z.getByTestId('invite-make').click();
  await z.getByTestId('invite-code').waitFor();
  const c = (await z.getByTestId('invite-code').textContent()).trim();
  await z.context().close();
  const n = await person();
  const t = (id) => n.getByTestId(id);
  await t('start').click();
  await t('kind-family').click();
  await t('persona-continue').click();
  await t('pfirst').fill('Sara');
  await t('plast').fill('Kaya');
  await t('parent-about-continue').click();
  await t('how-connect').click();
  await t('how-continue').click();
  await t('family-code').fill(c.toLowerCase());
  await t('code-found').getByText(/Code found: Deniz\b(?! Kaya)/).waitFor();
  await t('code-found').getByText('Invite from Reza', { exact: true }).waitFor();
  await shot(n, '17-code-found');
  await t('connect-continue').click();
  await t('auth-family').waitFor();
  assert.equal(await t('family-child').first().getByText('Connected with a family code').count(), 1);
  await t('add-another').click();
  await t('how-connect').click();
  await t('how-continue').click();
  await t('how-error').getByText(/one family code/).waitFor();
  await t('how-create').click();
  await t('how-continue').click();
  await t('first-name').fill('Arda');
  await t('last-name').fill('Kaya');
  await t('dob-day').fill('2');
  await t('dob-month').fill('4');
  await t('dob-year').fill('2015');
  await t('about-continue').click();
  await t('game-continue').click();
  await t('rank-skip').click();
  await t('family-continue').click();
  await t('email').fill('sara@example.com');
  await t('password').fill('password123');
  await t('consent-guardian').check();
  await t('account-continue').click();
  await t('consent-privacy').check();
  await t('consent-children').check();
  await t('sign-up').click();
  await t('welcome').waitFor();
  const sara = idOf('sara@example.com');
  const fam = mock.familyParents.find((x) => x.user_id === sara && !x.removed_at);
  assert.ok(fam, 'Sara is a parent of the family');
  assert.equal(fam.family_id, mock.familyParents.find((x) => x.user_id === idOf('reza@example.com') && !x.removed_at).family_id);
  const arda = [...mock.docs.values()].find((d) => d.data?.name === 'Arda Kaya');
  assert.ok(arda && arda.data.birthDate === '2015-04-02', 'Arda was added with his date of birth');
  assert.ok(!mock.docs.has(`academy/data/players/${sara}`), 'no player of her own');
  assert.equal(mock.profiles.get(sara).details.parentName, 'Sara Kaya');
  assert.deepEqual(errors, []);
  await n.context().close();
});

console.log(`\n${passed} family checks passed`);
await browser.close();
site.close();
mock.server.close();
