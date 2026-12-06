/** Words of the screens before the app opens (sign-up, sign-in, consent), English and Persian. */
export const fa = (() => {
  try {
    const p = JSON.parse(window.localStorage.getItem('tennis-progress:prefs') ?? '{}');
    if (p.lang) return p.lang === 'fa';
  } catch {
    /* ignore */
  }
  return navigator.language?.toLowerCase().startsWith('fa');
})();
export const T = fa
  ? {
      title: '21GRAM Tennis', sub: 'تمرین، بازی و پیشرفت — برای بازیکن، خانواده و مربی', email: 'ایمیل', pass: 'رمز عبور (حداقل ۸ کاراکتر)',
      signIn: 'ورود', signUp: 'ساخت حساب', forgot: 'رمز را فراموش کرده‌ام', show: 'نمایش رمز', hide: 'پنهان کردن رمز',
      sent: 'ایمیل بازیابی رمز فرستاده شد. روی لینک داخل ایمیل بزنید تا رمز جدید بگذارید.', newPass: 'رمز جدید (حداقل ۸ کاراکتر)',
      newPassTitle: 'رمز جدید بگذارید', save: 'ذخیرهٔ رمز و ورود', toggle: 'English',
      checkEmail: 'حساب ساخته شد. یک ایمیل تأیید برایتان فرستادیم؛ روی لینکش بزنید تا وارد شوید.',
      welcomeTitle: 'تبریک! 🎾', welcomeText: 'ایمیل شما تأیید شد و حسابتان آماده است.', enter: 'ورود به اپ',
      badLogin: 'ایمیل یا رمز اشتباه است. اگر رمز را فراموش کرده‌اید، «رمز را فراموش کرده‌ام» را بزنید.',
      exists: 'با این ایمیل قبلاً حساب ساخته شده. «ورود» را بزنید.', notConfirmed: 'ایمیل هنوز تأیید نشده. روی لینک ایمیل تأیید بزنید.',
      expired: 'این لینک منقضی شده یا قبلاً استفاده شده. دوباره «رمز را فراموش کرده‌ام» را بزنید یا وارد شوید.',
      tooMany: 'تعداد درخواست‌ها زیاد بود. چند دقیقه صبر کنید و دوباره امتحان کنید.', passwordSaved: 'رمز ذخیره شد.',
      tabSignIn: 'ورود', tabSignUp: 'ساخت حساب', whoAreYou: 'با کدام حساب شروع می‌کنید؟',
      kind_player: 'بازیکن', kind_player_text: 'خودم تنیس بازی می‌کنم و تمرین‌ها و بازی‌هایم را دنبال می‌کنم.',
      kind_family: 'خانواده', kind_family_text: 'پدر یا مادر هستم و برای فرزندم حساب می‌سازم.',
      kind_coach: 'مربی', kind_coach_text: 'مربی هستم؛ برای بازیکن‌هایم برنامه می‌سازم و بازی‌هایشان را ثبت می‌کنم.',
      form_player: 'حساب بازیکن', form_family: 'حساب خانواده', form_coach: 'حساب مربی', change: 'تغییر',
      firstName: 'نام', lastName: 'نام خانوادگی', childFirst: 'نام فرزند', childLast: 'نام خانوادگی فرزند',
      familyNameHint: 'مربی‌ها بازیکن را با همین نام پیدا می‌کنند. بقیهٔ اطلاعات را بعداً در پروفایل وارد می‌کنید.',
      laterHint: 'بقیهٔ اطلاعات را بعد از ساخت حساب در پروفایل وارد می‌کنید.',
      legal_player: 'با ساخت حساب، {privacy} را می‌پذیرید و تأیید می‌کنید که ۱۶ سال یا بیشتر دارید (بازیکنان کوچک‌تر با حساب خانواده وارد می‌شوند).',
      legal_family: 'با ساخت حساب، {privacy} را می‌پذیرید و تأیید می‌کنید که پدر، مادر یا سرپرست قانونی این بازیکن هستید.',
      legal_coach: 'با ساخت حساب، {privacy} را می‌پذیرید.',
      privacyLink: 'متن حریم خصوصی', pickType: 'اول انتخاب کنید بازیکن، خانواده یا مربی هستید.', needName: 'نام و نام خانوادگی را بنویسید.',
      pwHint: 'رمز عبور حداقل ۸ کاراکتر',
      setupTitle: 'حسابتان را کامل کنید', setupText: 'فقط نوع حساب و نام لازم است؛ بقیه را بعداً در پروفایل جواب می‌دهید.',
      setupSave: 'ذخیره و ادامه', setupFailed: 'ذخیره نشد. اینترنت را چک کنید و دوباره امتحان کنید.', adminCoach: 'حساب مدیر به‌عنوان مربی هم کار می‌کند.',
      signOut: 'خروج', deleted: 'حساب شما حذف شد.',
      agree: 'متن حریم خصوصی را خواندم و قبول دارم.', readNotice: 'خواندن متن',
      guardian: 'من پدر، مادر یا سرپرست قانونی بازیکن هستم (یا خودم بازیکنم و ۱۶ سال یا بیشتر دارم).',
      needConsent: 'برای ادامه، متن حریم خصوصی را قبول کنید.', needGuardian: 'حساب بازیکن زیر ۱۶ سال را باید پدر، مادر یا سرپرستش بسازد.',
      close: 'بستن', consentTitle: 'قبل از ادامه', consentText: 'از این نسخه، اپ قبل از هر کاری از شما اجازه می‌گیرد. لطفاً نحوهٔ استفاده از اطلاعاتتان را بخوانید و تأیید کنید.',
      accept: 'قبول و ادامه', blockedTitle: 'این حساب متوقف شده است',
      blockedText: 'آکادمی این حساب را موقتاً متوقف کرده است. اگر فکر می‌کنید اشتباهی شده، با مربی‌تان یا آکادمی تماس بگیرید.',
      // Sign-up and sign-in screens (21GRAM design)
      brandA: '21GRAM', brandB: 'TENNIS', back: 'بازگشت', passwordLabel: 'رمز عبور', newPassLabel: 'رمز جدید',
      welcomeEyebrow: 'خوش آمدید', langTitle: 'زبان را انتخاب کنید', langSub: 'بعداً در تنظیمات هم می‌توانید عوضش کنید.', langLegend: 'زبان', soon: 'به‌زودی', continue: 'ادامه',
      heroTitle: 'ثبت کن. تمرین کن. رشد کن.', heroText: 'آمار بازی‌ها را ثبت کنید، برنامهٔ تمرین را دنبال کنید و به مربی‌تان نزدیک بمانید؛ همه در یک جا.',
      getStarted: 'شروع کنید', haveAccount: 'حساب دارم',
      signInEyebrow: 'خوش برگشتید', showShort: 'نمایش', hideShort: 'پنهان', forgotQ: 'رمز را فراموش کرده‌اید؟', newHere: 'تازه آمده‌اید؟', createOne: 'ساخت حساب',
      resetTitle: 'بازیابی رمز عبور', resetText: 'ایمیلتان را بنویسید. لینکی می‌فرستیم تا رمز جدید بگذارید.', sendLink: 'فرستادن لینک',
      checkTitle: 'ایمیلتان را ببینید', checkText: 'لینکی به {email} فرستادیم. این لینک یک ساعت کار می‌کند.', spamTip: 'پیدایش نمی‌کنید؟ پوشهٔ اسپم را هم نگاه کنید.',
      sendAgain: 'دوباره بفرست', sentAgain: 'لینک دوباره فرستاده شد.', backToSignIn: 'بازگشت به ورود',
      resetEyebrow: 'بازیابی رمز', setNewTitle: 'رمز جدید بگذارید', ruleLen: 'حداقل ۸ کاراکتر', ruleNum: 'حداقل یک عدد', saveSignIn: 'ذخیره و ورود',
      personaTitle: 'چه کسی می‌پیوندد؟', personaSub: 'یکی را انتخاب کنید. فقط چیزهایی را می‌پرسیم که به کارتان می‌آید.', personaHint: 'برای ادامه انتخاب کنید چه کسی می‌پیوندد.',
      p_player: 'بازیکن', p_player_text: '۱۶ سال یا بیشتر دارم و تنیس بازی می‌کنم.',
      p_family: 'پدر، مادر یا سرپرست', p_family_text: 'از تنیس فرزندم حمایت می‌کنم.',
      p_coach: 'مربی', p_coach_text: 'بازیکن‌ها را تمرین می‌دهم و جلسه‌هایشان را برنامه‌ریزی می‌کنم.',
      accountTitle: 'حسابتان را بسازید', accountSub: 'با این‌ها وارد می‌شوید.', accountSubFamily: 'یک حساب برای شما و بازیکنتان. مربی‌ها بازیکن را با همین نام پیدا می‌کنند.',
      emailWhy: 'چرا می‌پرسیم: برای ورود و بازیابی حساب. مربی‌ها ایمیل شما را نمی‌بینند.', alreadyHave: 'حساب دارید؟',
      consentEyebrow: 'قبل از شروع', privacyTitle: 'حریم خصوصی شما', privacySub: 'از اطلاعاتتان محافظت می‌کنیم و فقط با کسانی که خودتان انتخاب کنید به اشتراک می‌گذاریم.',
      cAgree: 'متن حریم خصوصی را می‌پذیرم', cRequired: '(لازم)', cReadNotice: 'خواندن متن حریم خصوصی',
      cGuardian: 'پدر، مادر یا سرپرست قانونی این بازیکن هستم و با پردازش اطلاعات او در 21GRAM Tennis موافقم', cGuardianNote: 'برای ساخت پروفایل بازیکن لازم است.',
      cAge: '۱۶ سال یا بیشتر دارم', cAgeNote: 'بازیکنان کوچک‌تر با حساب پدر یا مادرشان می‌پیوندند.',
      cDelete: 'هر وقت بخواهید می‌توانید حساب و اطلاعاتتان را در تنظیمات حذف کنید.', agreeCreate: 'موافقم، حساب را بساز',
      doneTitle: 'همه‌چیز آماده است', goHome: 'رفتن به خانه', stepOf: 'مرحلهٔ {n} از ۳',
      inviteGone: 'دعوت‌نامه دیگر کار نمی‌کند (استفاده شده یا منقضی شده). نوع حساب را انتخاب کنید یا از کسی که دعوتتان کرده دعوت‌نامهٔ تازه بخواهید.',
    }
  : {
      title: '21GRAM Tennis', sub: 'Training, matches and progress — for players, families and coaches', email: 'Email', pass: 'Password (8+ characters)',
      signIn: 'Sign in', signUp: 'Create account', forgot: 'Forgot password', show: 'Show password', hide: 'Hide password',
      sent: 'Password reset email sent. Open the link in it to choose a new password.', newPass: 'New password (8+ characters)',
      newPassTitle: 'Choose a new password', save: 'Save password and continue', toggle: 'فارسی',
      checkEmail: 'Account created. We sent you a confirmation email — open its link to sign in.',
      welcomeTitle: 'Congratulations! 🎾', welcomeText: 'Your email is confirmed and your account is ready.', enter: 'Open the app',
      badLogin: 'Wrong email or password. If you forgot your password, tap “Forgot password”.',
      exists: 'An account with this email already exists. Tap “Sign in”.', notConfirmed: 'Your email is not confirmed yet. Open the link in the confirmation email.',
      expired: 'This link has expired or was already used. Tap “Forgot password” again, or sign in.',
      tooMany: 'Too many attempts. Wait a few minutes and try again.', passwordSaved: 'Password saved.',
      tabSignIn: 'Sign in', tabSignUp: 'Create account', whoAreYou: 'Which account do you need?',
      kind_player: 'Player', kind_player_text: 'I play tennis and follow my own training and matches.',
      kind_family: 'Family', kind_family_text: 'I’m a parent making an account for my child.',
      kind_coach: 'Coach', kind_coach_text: 'I coach: I plan for my players and chart their matches.',
      form_player: 'Player account', form_family: 'Family account', form_coach: 'Coach account', change: 'Change',
      firstName: 'First name', lastName: 'Last name', childFirst: 'Child’s first name', childLast: 'Child’s last name',
      familyNameHint: 'Coaches find the player by this name. You add everything else later in the profile.',
      laterHint: 'You add everything else later in your profile.',
      legal_player: 'By creating the account you accept the {privacy} and confirm you are 16 or older (younger players join through a Family account).',
      legal_family: 'By creating the account you accept the {privacy} and confirm you are this player’s parent or legal guardian.',
      legal_coach: 'By creating the account you accept the {privacy}.',
      privacyLink: 'privacy notice', pickType: 'First choose: player, family or coach.', needName: 'Write the first and last name.',
      pwHint: 'Password: at least 8 characters',
      setupTitle: 'Finish your account', setupText: 'Only the kind of account and the name are needed; you answer the rest later in your profile.',
      setupSave: 'Save and continue', setupFailed: 'Could not save. Check the internet and try again.', adminCoach: 'The admin account also works as a coach.',
      signOut: 'Sign out', deleted: 'Your account has been deleted.',
      agree: 'I have read and accept the privacy notice.', readNotice: 'Read it',
      guardian: 'I am the player’s parent or legal guardian (or I am the player and 16 or older).',
      needConsent: 'Accept the privacy notice to continue.', needGuardian: 'A parent or guardian must make the account of a player under 16.',
      close: 'Close', consentTitle: 'Before you continue', consentText: 'From this version the app asks before anything is shared. Please read how your information is used and confirm.',
      accept: 'Accept and continue', blockedTitle: 'This account is paused',
      blockedText: 'The academy has paused this account for now. If you think this is a mistake, contact your coach or the academy.',
      // Sign-up and sign-in screens (21GRAM design)
      brandA: '21GRAM', brandB: 'TENNIS', back: 'Back', passwordLabel: 'Password', newPassLabel: 'New password',
      welcomeEyebrow: 'Welcome', langTitle: 'Choose your language', langSub: 'You can change it later in Settings.', langLegend: 'Language', soon: 'Coming soon', continue: 'Continue',
      heroTitle: 'Track. Train. Grow.', heroText: 'Record your match stats, follow your training plan and stay close to your coach, all in one place.',
      getStarted: 'Get started', haveAccount: 'I already have an account',
      signInEyebrow: 'Welcome back', showShort: 'Show', hideShort: 'Hide', forgotQ: 'Forgot password?', newHere: 'New here?', createOne: 'Create an account',
      resetTitle: 'Reset your password', resetText: 'Enter your email. We’ll send you a link to set a new password.', sendLink: 'Send link',
      checkTitle: 'Check your email', checkText: 'We sent a link to {email}. It works for 1 hour.', spamTip: 'Can’t find it? Check your spam folder.',
      sendAgain: 'Send the link again', sentAgain: 'We sent the link again.', backToSignIn: 'Back to sign in',
      resetEyebrow: 'Reset password', setNewTitle: 'Set a new password', ruleLen: 'At least 8 characters', ruleNum: 'At least one number', saveSignIn: 'Save and sign in',
      personaTitle: 'Who’s joining?', personaSub: 'Choose one. We’ll only ask what matters for you.', personaHint: 'Choose who’s joining to continue.',
      p_player: 'Player', p_player_text: 'I’m 16 or older and I play tennis.',
      p_family: 'Parent or guardian', p_family_text: 'I support my child’s tennis.',
      p_coach: 'Coach', p_coach_text: 'I train players and plan their sessions.',
      accountTitle: 'Create your account', accountSub: 'You’ll use these to sign in.', accountSubFamily: 'One account for you and your player. Coaches find your player by this name.',
      emailWhy: 'Why we ask: to sign in and to recover your account. Coaches never see your email.', alreadyHave: 'Already have an account?',
      consentEyebrow: 'Before you start', privacyTitle: 'Your privacy', privacySub: 'We keep your data safe and only share it with people you choose.',
      cAgree: 'I agree to the Privacy notice', cRequired: '(required)', cReadNotice: 'Read the Privacy notice',
      cGuardian: 'I’m this player’s parent or legal guardian and I consent to 21GRAM Tennis processing their data', cGuardianNote: 'Needed to create their profile.',
      cAge: 'I’m 16 or older', cAgeNote: 'Younger players join through a parent’s account.',
      cDelete: 'You can delete your account and its data any time in Settings.', agreeCreate: 'Agree and create account',
      doneTitle: 'You’re all set', goHome: 'Go to home', stepOf: 'Step {n} of 3',
      inviteGone: 'That invite doesn’t work anymore (it was used or it expired). Choose who you are, or ask the person who invited you for a new one.',
    };

export function friendly(raw: string): string {
  if (/invalid login credentials/i.test(raw)) return T.badLogin;
  if (/already registered|already exists/i.test(raw)) return T.exists;
  if (/not confirmed/i.test(raw)) return T.notConfirmed;
  if (/rate limit|too many|429/i.test(raw)) return T.tooMany;
  if (/confirm/i.test(raw)) return T.checkEmail;
  return raw;
}

