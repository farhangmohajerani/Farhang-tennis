/**
 * The screens before the app opens (online version), against e2e/mock-supabase.mjs:
 * language, welcome, who's joining, create your account, your privacy, sign in, forgot password,
 * check your email, new password from the email link, Persian, phone back gesture, no overflow.
 *   OUT_DIR=e2e/.sb-build SUPABASE_URL=http://localhost:4300 SUPABASE_ANON_KEY=test node scripts/build.mjs
 *   node e2e/auth.mjs            (SHOTS=dir to keep a screenshot of every screen)
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from '../scripts/serve.mjs';
import { startMockSupabase } from './mock-supabase.mjs';

const OWNER = 'owner@example.com';
const mock = await startMockSupabase(4300, OWNER);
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
async function person(viewport = { width: 390, height: 844 }) {
  // Screenshots for people are sharp (2×); plain test runs stay at 1×.
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.route(/fonts\./, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_);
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

/** From the welcome screen: who's joining → account → privacy → create. */
async function signUp(page, { kind, first, last, email, password = 'password123' }) {
  await page.getByTestId('start').click();
  await page.getByTestId(`kind-${kind}`).click();
  await page.getByTestId('persona-continue').click();
  await page.fill('#sb-first', first);
  await page.fill('#sb-last', last);
  await page.fill('#sb-email', email);
  await page.fill('#sb-password', password);
  await page.getByTestId('account-continue').click();
  await page.getByTestId('consent-privacy').check();
  if (kind === 'family') await page.getByTestId('consent-guardian').check();
  if (kind === 'player') await page.getByTestId('consent-age').check();
  await page.getByTestId('sign-up').click();
  await page.locator('nav[aria-label="Main mobile"]').waitFor();
}

/* ---------- first launch ---------- */
const p = await person();
await step('first launch asks the language; Turkish is shown as coming soon', async () => {
  await p.getByTestId('auth-language').waitFor();
  assert.equal(await p.locator('input[value="en"]').isChecked(), true);
  assert.equal(await p.locator('input[value="tr"]').isDisabled(), true);
  await p.getByTestId('lang-tr').getByText('Coming soon').waitFor();
  await noOverflow(p, 'language');
  await shot(p, '01-language');
  await p.getByTestId('lang-continue').click();
  await p.getByTestId('auth-welcome').getByText('Track. Train. Grow.').waitFor();
  await shot(p, '02-welcome');
});
await step('the language is remembered: the next visit opens on the welcome screen', async () => {
  await p.reload();
  await p.getByTestId('auth-welcome').waitFor();
  assert.equal(await p.getByTestId('auth-language').count(), 0);
});

/* ---------- sign-up ---------- */
await step('who’s joining: Continue waits for a choice, with a hint', async () => {
  await p.getByTestId('start').click();
  await p.getByTestId('auth-persona').waitFor();
  assert.equal(await p.getByTestId('persona-continue').isDisabled(), true);
  await p.getByTestId('persona-hint').getByText('Choose who’s joining to continue.').waitFor();
  await shot(p, '03-persona-empty');
  await p.getByTestId('kind-family').click();
  assert.equal(await p.locator('input[value="family"]').isChecked(), true);
  await p.getByTestId('persona-hint').waitFor({ state: 'detached' });
  await shot(p, '04-persona-family');
  await p.getByTestId('persona-continue').click();
});
await step('create your account: names, a valid email and 8+ characters before Continue', async () => {
  await p.getByTestId('signup-family').waitFor();
  await p.getByText('Child’s first name').waitFor();
  const cont = p.getByTestId('account-continue');
  assert.equal(await cont.isDisabled(), true);
  await p.fill('#sb-first', 'Aylin');
  await p.fill('#sb-last', 'Kaya');
  await p.fill('#sb-email', 'not-an-email');
  await p.fill('#sb-password', 'short');
  assert.equal(await p.getByTestId('rule-len').getAttribute('data-ok'), 'false');
  assert.equal(await cont.isDisabled(), true, 'bad email and short password');
  await p.fill('#sb-email', 'aylin@example.com');
  assert.equal(await cont.isDisabled(), true, 'short password');
  await p.fill('#sb-password', 'tennis2026');
  assert.equal(await p.getByTestId('rule-len').getAttribute('data-ok'), 'true');
  assert.equal(await p.locator('#sb-password').getAttribute('type'), 'password');
  await p.getByTestId('sb-password-show').click();
  assert.equal(await p.locator('#sb-password').getAttribute('type'), 'text', 'Show reveals the password');
  await p.getByTestId('sb-password-show').click();
  await noOverflow(p, 'account');
  await shot(p, '05-account');
  await cont.click();
});
await step('your privacy: nothing is made until the notice and the guardian line are ticked', async () => {
  await p.getByTestId('auth-consent').waitFor();
  const create = p.getByTestId('sign-up');
  assert.equal(await create.isDisabled(), true);
  assert.equal(await p.getByTestId('consent-age').count(), 0, 'the age line is for players');
  await p.getByTestId('open-privacy').click();
  await p.getByTestId('privacy-notice').waitFor();
  await p.getByTestId('privacy-close').click();
  assert.equal(await p.getByTestId('consent-privacy').isChecked(), false, 'reading the notice does not tick the box');
  await p.getByTestId('consent-privacy').check();
  assert.equal(await create.isDisabled(), true, 'guardian line not ticked');
  await p.getByTestId('consent-guardian').check();
  await shot(p, '06-consent');
  assert.equal(mock.users.size, 0, 'no account yet');
});
await step('back goes one screen back and keeps what was typed', async () => {
  await p.goBack();
  await p.getByTestId('signup-family').waitFor();
  assert.equal(await p.locator('#sb-email').inputValue(), 'aylin@example.com');
  await p.getByTestId('account-continue').click();
  await p.getByTestId('auth-consent').waitFor();
  assert.equal(await p.getByTestId('consent-guardian').isChecked(), true);
});
await step('a family account is made with the player’s name, consent and the guardian line', async () => {
  await p.getByTestId('sign-up').click();
  await p.locator('nav[aria-label="Main mobile"]').waitFor();
  const id = idOf('aylin@example.com');
  const prof = mock.profiles.get(id);
  assert.equal(prof.kind, 'family');
  assert.equal(prof.first_name, 'Aylin');
  assert.equal(prof.guardian, true);
  assert.ok(prof.consent_at, 'consent recorded');
  assert.equal(mock.docs.get(`academy/data/players/${id}`).data.name, 'Aylin Kaya');
});
await step('the bottom bar: icons, the open page marked in lime', async () => {
  const nav = p.locator('nav[aria-label="Main mobile"]');
  assert.equal(await nav.locator('svg').count(), await nav.locator('a').count(), 'an icon per tab');
  await p.goto(URL_ + '#matches');
  const on = nav.locator('a[aria-current="page"]');
  assert.equal(await on.getAttribute('data-testid'), 'tab-nav-matches');
  const bg = await on.locator('span').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(bg, 'rgb(217, 242, 75)', 'lime pill');
  await noOverflow(p, 'app');
  await shot(p, '07-app-bottom-bar');
});

/* ---------- sign in ---------- */
await step('sign out, then sign in: a wrong password says so, the right one opens the app', async () => {
  await p.getByTestId('sign-out').click();
  await p.getByTestId('auth-welcome').waitFor();
  await p.getByTestId('have-account').click();
  await p.getByTestId('auth-signin').waitFor();
  assert.equal(await p.getByTestId('sign-in').isDisabled(), true);
  await p.fill('#sb-email', 'aylin@example.com');
  await p.fill('#sb-password', 'wrong-password');
  await p.getByTestId('sign-in').click();
  await p.getByTestId('auth-message').getByText(/Wrong email or password/).waitFor();
  await shot(p, '08-signin-error');
  await p.fill('#sb-password', 'tennis2026');
  await p.getByTestId('sign-in').click();
  await p.locator('nav[aria-label="Main mobile"]').waitFor();
});

/* ---------- forgot password ---------- */
const f = await person();
await step('forgot password → check your email → send again → back to sign in', async () => {
  let resets = 0;
  f.on('request', (r) => r.url().includes('/auth/v1/recover') && resets++);
  await f.getByTestId('lang-continue').click();
  await f.getByTestId('have-account').click();
  await f.fill('#sb-email', 'aylin@example.com');
  await f.getByTestId('forgot').click();
  await f.getByTestId('auth-forgot').waitFor();
  await f.waitForTimeout(300);
  assert.equal(resets, 0, 'opening “Forgot password?” sends nothing by itself');
  assert.equal(await f.locator('#sb-email').inputValue(), 'aylin@example.com', 'the email typed on sign-in is kept');
  await f.fill('#sb-email', 'aylin@');
  assert.equal(await f.getByTestId('send-link').isDisabled(), true);
  await f.fill('#sb-email', 'aylin@example.com');
  await shot(f, '09-forgot');
  await f.getByTestId('send-link').click();
  await f.getByTestId('auth-sent').getByText('aylin@example.com').waitFor();
  assert.equal(resets, 1);
  await f.getByTestId('send-again').click();
  await f.getByTestId('auth-message').getByText('We sent the link again.').waitFor();
  await shot(f, '10-check-email');
  await f.getByTestId('back-to-signin').click();
  await f.getByTestId('auth-signin').waitFor();
});
await step('the link in the email opens “Set a new password”; both rules before saving', async () => {
  const tok = await (await fetch('http://localhost:4300/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: 'aylin@example.com', password: 'tennis2026' }) })).json();
  await f.goto('about:blank');
  await f.goto(`${URL_}#access_token=${tok.access_token}&refresh_token=${tok.refresh_token}&expires_in=3600&type=recovery`);
  await f.getByTestId('auth-recovery').waitFor();
  const save = f.getByTestId('save-new-password');
  await f.fill('#sb-newpass', 'abcdefgh');
  assert.equal(await f.getByTestId('rule-len').getAttribute('data-ok'), 'true');
  assert.equal(await f.getByTestId('rule-num').getAttribute('data-ok'), 'false');
  assert.equal(await save.isDisabled(), true, 'needs a number');
  await f.fill('#sb-newpass', 'clay-court-7');
  await shot(f, '11-new-password');
  await save.click();
  await f.locator('nav[aria-label="Main mobile"]').waitFor();
  assert.equal(mock.users.get('aylin@example.com').password, 'clay-court-7');
});

/* ---------- other kinds ---------- */
await step('a player confirms they are 16 or older; a coach is asked only the privacy notice', async () => {
  const pl = await person();
  await pl.getByTestId('lang-continue').click();
  await pl.getByTestId('start').click();
  await pl.getByTestId('kind-player').click();
  await pl.getByTestId('persona-continue').click();
  await pl.fill('#sb-first', 'Deniz');
  await pl.fill('#sb-last', 'Ak');
  await pl.fill('#sb-email', 'deniz@example.com');
  await pl.fill('#sb-password', 'password123');
  await pl.getByTestId('account-continue').click();
  await pl.getByTestId('consent-privacy').check();
  assert.equal(await pl.getByTestId('sign-up').isDisabled(), true, 'age line not ticked');
  await pl.getByTestId('consent-age').check();
  await pl.getByTestId('sign-up').click();
  await pl.locator('nav[aria-label="Main mobile"]').waitFor();
  assert.equal(mock.profiles.get(idOf('deniz@example.com')).holder, 'player');

  const co = await person();
  await co.getByTestId('lang-continue').click();
  await co.getByTestId('start').click();
  await co.getByTestId('kind-coach').click();
  await co.getByTestId('persona-continue').click();
  await co.fill('#sb-first', 'Hamed');
  await co.fill('#sb-last', 'Karimi');
  await co.fill('#sb-email', 'hamed@example.com');
  await co.fill('#sb-password', 'password123');
  await co.getByTestId('account-continue').click();
  assert.equal(await co.getByTestId('consent-guardian').count() + (await co.getByTestId('consent-age').count()), 0);
  await co.getByTestId('consent-privacy').check();
  await co.getByTestId('sign-up').click();
  await co.locator('nav[aria-label="Main mobile"]').waitFor();
  assert.equal(mock.profiles.get(idOf('hamed@example.com')).kind, 'coach');
});
await step('the owner’s sign-up makes the admin', async () => {
  const ow = await person();
  await ow.getByTestId('lang-continue').click();
  await signUp(ow, { kind: 'coach', first: 'Farhang', last: 'M', email: OWNER });
  assert.equal(mock.staff.get(idOf(OWNER))?.role, 'admin');
});

/* ---------- Persian and small screens ---------- */
await step('Persian: chosen on the first screen, right to left, Persian words', async () => {
  const fa = await person();
  await fa.locator('input[value="fa"]').check();
  await fa.getByTestId('lang-continue').click();
  await fa.getByTestId('auth-welcome').waitFor();
  assert.equal(await fa.getByTestId('auth-welcome').evaluate((el) => getComputedStyle(el).direction), 'rtl');
  await fa.getByText('ثبت کن. تمرین کن. رشد کن.').waitFor();
  await shot(fa, '12-welcome-fa');
  await fa.getByTestId('start').click();
  await fa.getByRole('heading', { name: 'چه کسی می‌پیوندد؟' }).waitFor();
  await noOverflow(fa, 'persona fa');
  await shot(fa, '13-persona-fa');
  await fa.getByTestId('auth-back').click();
  await fa.getByTestId('lang-toggle').click();
  await fa.getByText('Track. Train. Grow.').waitFor();
});
await step('no horizontal overflow on a 320 px phone', async () => {
  const small = await person({ width: 320, height: 640 });
  await noOverflow(small, 'language 320');
  await small.getByTestId('lang-continue').click();
  await noOverflow(small, 'welcome 320');
  await small.getByTestId('start').click();
  await small.getByTestId('kind-family').click();
  await small.getByTestId('persona-continue').click();
  await noOverflow(small, 'account 320');
  await shot(small, '14-account-320');
});
await step('no uncaught page errors', async () => {
  assert.deepEqual(errors, []);
});

console.log(`\n${passed} passed, 0 failed`);
await browser.close();
site.close();
mock.server.close();
