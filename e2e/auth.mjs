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
import { signUpFlow } from './signup.mjs';
const window_draft = (v) => v;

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
  const style = await page.addStyleTag({ content: 'header, [data-testid="bottom-nav"] { position: static !important; }' });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await style.evaluate((el) => el.remove());
};
const noOverflow = async (page, where) => {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(w <= 0, `${where}: page is ${w}px wider than the screen`);
};
const idOf = (email) => mock.users.get(email).id;

const t = (page, id) => page.getByTestId(id);

/* ---------- first launch ---------- */
const p = await person();
await step('first launch asks the language; Turkish is shown as coming soon', async () => {
  await t(p, 'auth-language').waitFor();
  assert.equal(await p.locator('input[value="en"]').isChecked(), true);
  assert.equal(await p.locator('input[value="tr"]').isDisabled(), true);
  await t(p, 'lang-tr').getByText('Coming soon').waitFor();
  await noOverflow(p, 'language');
  await shot(p, '01-language');
  await t(p, 'lang-continue').click();
  await t(p, 'auth-welcome').getByText('Grow.').waitFor();
  await shot(p, '02-welcome');
});
await step('the language is remembered: the next visit opens on the welcome screen', async () => {
  await p.reload();
  await t(p, 'auth-welcome').waitFor();
  assert.equal(await t(p, 'auth-language').count(), 0);
});

/* ---------- a parent with two children ---------- */
await step('who’s joining: Continue without a choice says what to do', async () => {
  await t(p, 'start').click();
  await t(p, 'auth-persona').waitFor();
  await t(p, 'persona-continue').click();
  await t(p, 'persona-error').getByText("Choose who's joining to continue.").waitFor();
  await shot(p, '03-persona-error');
  await t(p, 'kind-family').click();
  await t(p, 'persona-error').waitFor({ state: 'detached' });
  assert.equal(await p.locator('input[value="family"]').isChecked(), true);
  await t(p, 'persona-continue').click();
});
await step('the parent’s own names, then how to add the child (a choice is needed)', async () => {
  await t(p, 'auth-parent-about').waitFor();
  await t(p, 'parent-about-continue').click();
  await t(p, 'problem').getByText('Enter your first name').waitFor();
  await t(p, 'pfirst').fill('Aylin');
  await t(p, 'plast').fill('Kaya');
  await t(p, 'parent-about-continue').click();
  await t(p, 'auth-parent-child').waitFor();
  await t(p, 'how-continue').click();
  await t(p, 'how-error').getByText('Choose one to continue.').waitFor();
  await t(p, 'how-create').click();
  await t(p, 'how-continue').click();
});
await step("about your child: “There's a problem” lists each answer to fix, with a link to it", async () => {
  await t(p, 'auth-child-about').waitFor();
  await t(p, 'last-name').fill('Kaya');
  await t(p, 'dob-day').fill('31');
  await t(p, 'dob-month').fill('2');
  await t(p, 'dob-year').fill('2014');
  await t(p, 'about-continue').click();
  const box = t(p, 'problem');
  await box.getByText("There's a problem").waitFor();
  await box.getByText("Enter your child's first name").waitFor();
  await box.getByText('Date of birth must be a real date').waitFor();
  assert.equal(await t(p, 'first-name').getAttribute('aria-invalid'), 'true');
  await box.getByText("Enter your child's first name").click();
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'first', 'the link goes to the answer');
  await shot(p, '04-child-errors');
  await t(p, 'first-name').fill('Deniz');
  await t(p, 'dob-day').fill('27');
  await t(p, 'dob-month').fill('3');
  await t(p, 'about-continue').click();
});
await step('body and game: feet and inches become centimetres; a height out of range is refused', async () => {
  await t(p, 'auth-child-game').waitFor();
  await t(p, 'height').fill('400');
  await t(p, 'game-continue').click();
  await t(p, 'problem').getByText(/Height: enter a number from 50 to 250/).waitFor();
  await t(p, 'hu-ft').click();
  await t(p, 'height-ft').fill('4');
  await t(p, 'height-inch').fill('11');
  await t(p, 'weight').fill('41.5');
  await t(p, 'hand-left').click();
  await t(p, 'bh-two').click();
  assert.equal(await p.locator('input[name="hand"][value="left"]').isChecked(), true);
  await shot(p, '05-child-game');
  await t(p, 'game-continue').click();
});
await step('rankings, then the health box: VO2 max needs the health consent', async () => {
  await t(p, 'auth-child-rank').waitFor();
  await t(p, 'utr').fill('5,40');
  await t(p, 'te12').fill('45');
  await t(p, 'rank-continue').click();
  await t(p, 'auth-child-pro').waitFor();
  await t(p, 'vo2').fill('48');
  // A file that is too big is refused; a PDF is kept for after the account is made.
  await t(p, 'test-file').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await t(p, 'field-error').getByText('Choose a file smaller than 10 MB.').waitFor();
  await t(p, 'test-file').setInputFiles({ name: 'notes.html', mimeType: 'text/html', buffer: Buffer.from('<p>x</p>') });
  await t(p, 'field-error').getByText('Choose a PDF or a picture (JPG, PNG, HEIC).').waitFor();
  await t(p, 'test-file').setInputFiles({ name: 'Blood test (March).pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await t(p, 'file-note').getByText('Picked: Blood test (March).pdf').waitFor();
  assert.equal(await t(p, 'field-error').count(), 0);
  await t(p, 'pro-continue').click();
  await t(p, 'problem').getByText('Tick the health information box, or leave VO2 max and test results empty.').waitFor();
  await t(p, 'health').check();
  await t(p, 'pro-continue').click();
  await t(p, 'auth-family').waitFor();
  assert.deepEqual(await t(p, 'family-child').allTextContents(), ['DDeniz Kaya']);
});
await step('add another child, then a family code that does not exist is refused', async () => {
  await t(p, 'add-another').click();
  await t(p, 'how-connect').click();
  await t(p, 'how-continue').click();
  await t(p, 'auth-connect').waitFor();
  await t(p, 'family-code').fill('zz99zz');
  assert.equal(await t(p, 'family-code').inputValue(), 'ZZ99ZZ', 'capital letters');
  await p.getByText("We couldn't find this code.", { exact: false }).waitFor();
  await t(p, 'create-instead').click();
  await t(p, 'auth-child-about').waitFor();
  await t(p, 'first-name').fill('Ela');
  await t(p, 'last-name').fill('Kaya');
  await t(p, 'dob-day').fill('5');
  await t(p, 'dob-month').fill('9');
  await t(p, 'dob-year').fill('2016');
  await t(p, 'about-continue').click();
  await t(p, 'game-continue').click();
  await t(p, 'rank-skip').click();
  await t(p, 'auth-family').waitFor();
  assert.deepEqual(await t(p, 'family-child').allTextContents(), ['EEla Kaya', 'DDeniz Kaya'], 'the newest first');
  await shot(p, '06-family');
  await t(p, 'family-continue').click();
});
await step('create your account: email, 8+ characters and the guardian line', async () => {
  await t(p, 'auth-account').waitFor();
  await t(p, 'email').fill('not-an-email');
  await t(p, 'password').fill('short');
  assert.equal(await t(p, 'pw-rule').getAttribute('data-ok'), 'false');
  await t(p, 'account-continue').click();
  const box = t(p, 'problem');
  await box.getByText('Enter an email address like name@example.com').waitFor();
  await box.getByText('Use at least 8 characters').waitFor();
  await box.getByText(/parent or legal guardian/).waitFor();
  await t(p, 'email').fill('aylin@example.com');
  await t(p, 'password').fill('tennis2026');
  assert.equal(await t(p, 'pw-rule').getAttribute('data-ok'), 'true');
  assert.equal(await t(p, 'password').getAttribute('type'), 'password');
  await t(p, 'password-show').click();
  assert.equal(await t(p, 'password').getAttribute('type'), 'text', 'Show reveals the password');
  await t(p, 'password-show').click();
  await t(p, 'consent-guardian').check();
  await noOverflow(p, 'account');
  await shot(p, '07-account');
  await t(p, 'account-continue').click();
});
await step('your privacy: nothing is made until both required boxes are ticked', async () => {
  await t(p, 'auth-consent').waitFor();
  await t(p, 'read-privacy').click();
  await t(p, 'privacy-notice').waitFor();
  await t(p, 'privacy-close').click();
  assert.equal(await t(p, 'consent-privacy').isChecked(), false, 'reading the notice does not tick the box');
  await t(p, 'consent-privacy').check();
  await t(p, 'sign-up').click();
  await t(p, 'consent-error').getByText('Tick the required boxes to continue.').waitFor();
  assert.equal(mock.users.size, 0, 'no account yet');
  await t(p, 'consent-children').check();
  await t(p, 'consent-tips').check();
  await shot(p, '08-consent');
});
await step('back goes one screen back and keeps what was typed', async () => {
  await p.goBack();
  await t(p, 'auth-account').waitFor();
  assert.equal(await t(p, 'email').inputValue(), 'aylin@example.com');
  await t(p, 'account-continue').click();
  await t(p, 'auth-consent').waitFor();
  assert.equal(await t(p, 'consent-children').isChecked(), true);
});
await step('the account is made: Deniz is the account’s player, Ela is added, every answer is kept', async () => {
  await t(p, 'sign-up').click();
  await t(p, 'welcome').getByText("You're all set").waitFor();
  await shot(p, '09-all-set');
  const id = idOf('aylin@example.com');
  const prof = mock.profiles.get(id);
  assert.equal(prof.kind, 'family');
  assert.equal(prof.first_name, 'Deniz');
  assert.equal(prof.details.parentName, 'Aylin Kaya');
  assert.equal(prof.details.tips, 'yes');
  assert.ok(prof.consent_at, 'consent recorded');
  const deniz = mock.docs.get(`academy/data/players/${id}`).data;
  assert.equal(deniz.name, 'Deniz Kaya');
  assert.equal(deniz.birthDate, '2014-03-27');
  assert.equal(deniz.heightCm, 150, '4 ft 11 in');
  assert.equal(deniz.weightKg, 41.5);
  assert.equal(deniz.hand, 'left');
  assert.equal(deniz.backhand, 'two');
  assert.equal(deniz.utr, 5.4);
  assert.equal(deniz.te12, 45);
  assert.equal(deniz.vo2max, 48);
  assert.equal(deniz.healthConsent, true);
  const files = [...mock.testFiles.entries()];
  assert.equal(files.length, 1, 'the test results were uploaded');
  assert.match(files[0][0], new RegExp(`^${id}/\\d+-Blood-test-March-\\.pdf$`));
  assert.equal(files[0][1].bytes.toString(), '%PDF-1.4 test');
  assert.equal(files[0][1].type, 'application/pdf');
  const ela = [...mock.docs.values()].find((d) => d.data?.name === 'Ela Kaya');
  assert.ok(ela, 'Ela was added');
  assert.equal(ela.data.birthDate, '2016-09-05');
  assert.equal(window_draft(await p.evaluate(() => localStorage.getItem('tennis-progress:signup-draft'))), null, 'the draft is gone');
  await t(p, 'go-home').click();
  await p.locator('[data-testid="app-top"]').waitFor();
});

/* ---------- sign in ---------- */
await step('sign out, then sign in: a wrong password says so, the right one opens the app', async () => {
  await t(p, 'open-settings').click();
  await t(p, 'settings-sign-out').click();
  await t(p, 'auth-welcome').waitFor();
  await t(p, 'have-account').click();
  await t(p, 'auth-signin').waitFor();
  assert.equal(await t(p, 'sign-in').isDisabled(), true);
  await t(p, 'email').fill('aylin@example.com');
  await t(p, 'pw').fill('wrong-password');
  await t(p, 'sign-in').click();
  await t(p, 'auth-message').getByText(/Wrong email or password/).waitFor();
  await shot(p, '10-signin-error');
  await t(p, 'pw').fill('tennis2026');
  await t(p, 'sign-in').click();
  // Signed out from Settings: signing back in opens Settings again (the page was kept in the address).
  await t(p, 'settings').waitFor();
});

/* ---------- forgot password ---------- */
const f = await person();
await step('forgot password → check your email → send again', async () => {
  let resets = 0;
  f.on('request', (r) => r.url().includes('/auth/v1/recover') && resets++);
  await t(f, 'lang-continue').click();
  await t(f, 'have-account').click();
  await t(f, 'email').fill('aylin@example.com');
  await t(f, 'forgot').click();
  await t(f, 'auth-forgot').waitFor();
  await f.waitForTimeout(300);
  assert.equal(resets, 0, 'opening “Forgot password?” sends nothing by itself');
  assert.equal(await t(f, 'email').inputValue(), 'aylin@example.com', 'the email typed on sign-in is kept');
  await t(f, 'email').fill('aylin@');
  assert.equal(await t(f, 'send-link').isDisabled(), true);
  await t(f, 'email').fill('aylin@example.com');
  await shot(f, '11-forgot');
  await t(f, 'send-link').click();
  await t(f, 'auth-sent').getByText('aylin@example.com').waitFor();
  assert.equal(resets, 1);
  await t(f, 'send-again').click();
  await t(f, 'auth-message').getByText('We sent the link again.').waitFor();
  await shot(f, '12-check-email');
});
await step('the link in the email opens “Set a new password”; both rules before saving', async () => {
  const tok = await (await fetch('http://localhost:4300/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: 'aylin@example.com', password: 'tennis2026' }) })).json();
  await f.goto('about:blank');
  await f.goto(`${URL_}#access_token=${tok.access_token}&refresh_token=${tok.refresh_token}&expires_in=3600&type=recovery`);
  await t(f, 'auth-recovery').waitFor();
  const save = t(f, 'save-new-password');
  await t(f, 'npw').fill('abcdefgh');
  assert.equal(await t(f, 'rule-length').getAttribute('data-ok'), 'true');
  assert.equal(await t(f, 'rule-number').getAttribute('data-ok'), 'false');
  assert.equal(await save.isDisabled(), true, 'needs a number');
  await t(f, 'npw').fill('clay-court-7');
  await shot(f, '13-new-password');
  await save.click();
  await f.locator('[data-testid="app-top"]').waitFor();
  assert.equal(mock.users.get('aylin@example.com').password, 'clay-court-7');
});

/* ---------- other kinds ---------- */
await step('a player must be 16 or older; their answers are kept on their own player', async () => {
  const pl = await person();
  await t(pl, 'lang-continue').click();
  await t(pl, 'start').click();
  await t(pl, 'kind-player').click();
  await t(pl, 'persona-continue').click();
  await t(pl, 'first-name').fill('Can');
  await t(pl, 'last-name').fill('Ak');
  const y = String(new Date().getFullYear() - 12);
  await t(pl, 'dob-day').fill('1');
  await t(pl, 'dob-month').fill('1');
  await t(pl, 'dob-year').fill(y);
  await t(pl, 'about-continue').click();
  await t(pl, 'problem').getByText(/16 or older/).waitFor();
  await t(pl, 'dob-year').fill('1999');
  await t(pl, 'about-continue').click();
  await t(pl, 'hand-right').click();
  await t(pl, 'game-continue').click();
  await t(pl, 'rank-continue').click();
  await t(pl, 'tour-atp').click();
  await t(pl, 'tourSingles').fill('312');
  await t(pl, 'pro-continue').click();
  await t(pl, 'email').fill('can@example.com');
  await t(pl, 'password').fill('password123');
  await t(pl, 'account-continue').click();
  assert.equal(await t(pl, 'consent-children').count(), 0, 'no children line for a player');
  await t(pl, 'consent-privacy').check();
  await t(pl, 'sign-up').click();
  await t(pl, 'go-home').click();
  await pl.locator('[data-testid="app-top"]').waitFor();
  const id = idOf('can@example.com');
  assert.equal(mock.profiles.get(id).holder, 'player');
  const d = mock.docs.get(`academy/data/players/${id}`).data;
  assert.equal(d.birthDate, '1999-01-01');
  assert.equal(d.hand, 'right');
  assert.equal(d.tour, 'atp');
  assert.equal(d.tourSingles, 312);
});
await step('a coach: names, account, privacy, then the coach profile (photo, club, chips) goes live', async () => {
  const co = await person();
  await t(co, 'lang-continue').click();
  await t(co, 'start').click();
  await t(co, 'kind-coach').click();
  await t(co, 'persona-continue').click();
  await t(co, 'auth-coach-about').waitFor();
  await t(co, 'first-name').fill('Hamed');
  await t(co, 'last-name').fill('Karimi');
  await t(co, 'about-continue').click();
  await t(co, 'email').fill('hamed@example.com');
  await t(co, 'password').fill('password123');
  await t(co, 'account-continue').click();
  await t(co, 'consent-privacy').check();
  await t(co, 'sign-up').click();
  await t(co, 'coach-setup').waitFor();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await t(co, 'photo-file').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await co.locator('[data-testid="coach-setup"] img').waitFor();
  await t(co, 'setup-club').fill('Topspin Tennis Academy');
  await t(co, 'setup-city').fill('Ankara');
  await t(co, 'setup-bio').fill('Juniors, ages 8 to 18.');
  await t(co, 'setup-continue').click();
  await t(co, 'coach-setup-details').waitFor();
  await t(co, 'cert-gptca').click();
  await t(co, 'lang-english').click();
  await t(co, 'who-juniors').click();
  await t(co, 'publish').click();
  await t(co, 'coach-setup-done').waitFor();
  await t(co, 'search-card').getByText('Topspin Tennis Academy · Ankara').waitFor();
  const det = mock.profiles.get(idOf('hamed@example.com')).details;
  assert.equal(det.club, 'Topspin Tennis Academy');
  assert.equal(det.certifications, 'GPTCA');
  assert.equal(det.languages, 'English');
  assert.equal(det.coaches, 'juniors');
  assert.match(det.photo, /^data:image\/jpeg;base64,/);
  await t(co, 'invite-players').click();
  await co.waitForURL(/#coaching-invite/);
});
await step('the owner’s sign-up makes the admin', async () => {
  const ow = await person();
  await t(ow, 'lang-continue').click();
  await signUpFlow(ow, { kind: 'coach', first: 'Farhang', last: 'M', email: OWNER });
  assert.equal(mock.staff.get(idOf(OWNER))?.role, 'admin');
});

/* ---------- Persian and small screens ---------- */
await step('Persian: chosen on the first screen, right to left, Persian words', async () => {
  const fa = await person();
  await fa.locator('input[value="fa"]').check();
  await t(fa, 'lang-continue').click();
  await t(fa, 'auth-welcome').waitFor();
  assert.equal(await t(fa, 'auth-welcome').evaluate((el) => getComputedStyle(el).direction), 'rtl');
  await fa.getByText('رشد کن.').waitFor();
  await shot(fa, '14-welcome-fa');
  await t(fa, 'start').click();
  await fa.getByRole('heading', { name: 'چه کسی می‌پیوندد؟' }).waitFor();
  await noOverflow(fa, 'persona fa');
  await shot(fa, '15-persona-fa');
  await t(fa, 'back').click();
  await t(fa, 'lang-toggle').click();
  await fa.getByText('Grow.').waitFor();
});
await step('no horizontal overflow on a 320 px phone', async () => {
  const small = await person({ width: 320, height: 640 });
  await noOverflow(small, 'language 320');
  await t(small, 'lang-continue').click();
  await noOverflow(small, 'welcome 320');
  await t(small, 'start').click();
  await t(small, 'kind-family').click();
  await t(small, 'persona-continue').click();
  await noOverflow(small, 'parent 320');
  await t(small, 'pfirst').fill('A');
  await t(small, 'plast').fill('B');
  await t(small, 'parent-about-continue').click();
  await t(small, 'how-create').click();
  await t(small, 'how-continue').click();
  await noOverflow(small, 'child about 320');
  await shot(small, '16-child-320');
});
await step('no uncaught page errors', async () => {
  assert.deepEqual(errors, []);
});

console.log(`\n${passed} passed, 0 failed`);
await browser.close();
site.close();
mock.server.close();
