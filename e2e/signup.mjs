/**
 * Going through the sign-up screens (src/screens/Signup.tsx) in the browser suites: the shortest way
 * through, the optional screens skipped. Ends on the app's home.
 */
export async function signUpFlow(page, { kind = 'family', first, last, email, password = 'password123', parentFirst = 'Aylin', parentLast = last, born = '2012', fromPersona = false }) {
  const t = (id) => page.getByTestId(id);
  // fromPersona: the flow already opened on "Who is this for?" (Accept on a coach's invite).
  if (!fromPersona) await t('start').click();
  await t(`kind-${kind}`).click();
  await t('persona-continue').click();
  if (kind === 'family') {
    await t('pfirst').fill(parentFirst);
    await t('plast').fill(parentLast);
    await t('parent-about-continue').click();
    await t('how-create').click();
    await t('how-continue').click();
  }
  await t('first-name').fill(first);
  await t('last-name').fill(last);
  if (kind !== 'coach') {
    await t('dob-day').fill('15');
    await t('dob-month').fill('6');
    await t('dob-year').fill(kind === 'player' ? '1995' : born);
  }
  await t('about-continue').click();
  if (kind !== 'coach') {
    await t('game-continue').click();
    await t('rank-skip').click();
    if (kind === 'family') await t('family-continue').click();
  }
  await t('email').fill(email);
  await t('password').fill(password);
  if (kind === 'family') await t('consent-guardian').check();
  await t('account-continue').click();
  await t('consent-privacy').check();
  if (kind === 'family') await t('consent-children').check();
  await t('sign-up').click();
  // "You're all set" (or the coach's profile set-up), unless an invite link opened first.
  const next = t('go-home').or(t('setup-later')).or(t('cinvite-landing')).or(t('join-landing'));
  await next.first().waitFor({ timeout: 20000 });
  if (await t('go-home').count()) await t('go-home').click();
  else if (await t('setup-later').count()) await t('setup-later').click();
}

export async function signInFlow(page, email, password = 'password123') {
  await page.getByTestId('have-account').click();
  await page.getByTestId('email').fill(email);
  await page.getByTestId('pw').fill(password);
  await page.getByTestId('sign-in').click();
}
