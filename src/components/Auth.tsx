/**
 * The screens before the app opens (online version), as on the 21GRAM design canvas:
 * language → welcome → sign in / forgot password → check your email → new password,
 * and sign-up: who's joining → create your account → your privacy.
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { SupabaseAuth } from '../lib/storage';
import { CONSENT_VERSION, type SignupKind } from '../lib/social';
import { PrivacyNoticeOverlay } from './PrivacyNotice';
import { T, fa, friendly } from '../lib/authText';

const PREFS = 'tennis-progress:prefs';
const savedLang = (): string | null => {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS) ?? '{}').lang ?? null;
  } catch {
    return null;
  }
};
const saveLang = (lang: string) => {
  try {
    const p = JSON.parse(window.localStorage.getItem(PREFS) ?? '{}');
    window.localStorage.setItem(PREFS, JSON.stringify({ ...p, lang }));
  } catch {
    /* ignore */
  }
};

export const cleanName = (v: string) => v.replace(/\s+/g, ' ').trim();
export const namesOk = (first: string, last: string) =>
  cleanName(first).length >= 1 && cleanName(first).length <= 40 && cleanName(last).length >= 1 && cleanName(last).length <= 40;

export const fieldCls =
  'h-14 w-full rounded-xl border-2 border-muted/60 bg-surface px-4 text-[17px] text-ink placeholder:text-muted/70 focus:border-ink';
export const primaryCls =
  'flex h-14 w-full items-center justify-center rounded-[14px] bg-accent px-4 text-[18px] font-bold text-accent-ink disabled:opacity-40';
export const secondaryCls =
  'flex h-14 w-full items-center justify-center rounded-[14px] border-2 border-ink bg-transparent px-4 text-[18px] font-bold text-ink disabled:opacity-40';
export const linkCls = 'font-bold text-link underline underline-offset-2';

/* ───────── icons (24-unit strokes) ───────── */
export const I = {
  back: <path d="M15 18l-6-6 6-6" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  check: <path d="M5 12l5 5 9-10" />,
  dot: <circle cx="12" cy="12" r="3" />,
  family: <><circle cx="8" cy="7" r="3" /><circle cx="17" cy="9" r="2.4" /><path d="M2.5 20c.6-3.6 2.8-5.6 5.5-5.6s4.9 2 5.5 5.6M13.5 20c.4-2.6 1.7-4.2 3.5-4.2s3.1 1.6 3.5 4.2" /></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 11h6M9 15h4" /></>,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8" /></>,
  party: <><path d="M4 20l5-14 9 9z" /><path d="M14 4l1-2M19 9l2-1M17 5l2-2" /></>,
};
export function Svg({ d, size = 24, className }: { d: ReactNode; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {d}
    </svg>
  );
}

/* ───────── page shell ───────── */
export function Brand() {
  return (
    <p className="m-0 font-display text-[20px] tracking-[0.04em]" dir="ltr">
      {T.brandA} <span className="font-semibold">{T.brandB}</span>
    </p>
  );
}

/** Full-height phone page: header (back or brand), content, actions pinned to the bottom. */
export function AuthPage({ onBack, top, children, actions, testId }: { onBack?: () => void; top?: ReactNode; children: ReactNode; actions?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-[100dvh] justify-center bg-bg text-ink" dir={fa ? 'rtl' : 'ltr'}>
      <main className="flex min-h-[100dvh] w-full max-w-[430px] flex-col" data-testid={testId}>
        <header className="flex min-h-[60px] items-center justify-between gap-3 px-4 pt-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}>
          {onBack ? (
            <button type="button" onClick={onBack} className="-ms-1 grid h-12 w-12 place-items-center rounded-full hover:bg-sunken" aria-label={T.back} data-testid="auth-back">
              <Svg d={I.back} className="rtl:rotate-180" />
            </button>
          ) : (
            <div className="ps-2">
              <Brand />
            </div>
          )}
          {top}
        </header>
        <div className="flex flex-1 flex-col px-6 pb-6">{children}</div>
        {actions && (
          <div className="sticky bottom-0 flex flex-col gap-2.5 border-t border-line bg-bg px-6 pt-4" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom, 0px))' }}>
            {actions}
          </div>
        )}
      </main>
    </div>
  );
}

export function Title({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: ReactNode }) {
  return (
    <div className="pt-3 pb-1">
      {eyebrow && <p className="mb-2 text-[15px] font-bold text-muted">{eyebrow}</p>}
      <h1 className="m-0 font-display text-[32px] leading-[1.1] sm:text-[34px]">{title}</h1>
      {sub && <p className="mt-2.5 text-[17px] leading-normal text-muted">{sub}</p>}
    </div>
  );
}

export function Message({ msg }: { msg: { text: string; bad: boolean } | null }) {
  if (!msg) return null;
  return (
    <p
      role="alert"
      data-testid="auth-message"
      className={`rounded-xl border-s-4 px-3.5 py-3 text-[15px] font-bold ${msg.bad ? 'border-bad bg-bad-soft text-bad' : 'border-good bg-good-soft text-good'}`}
    >
      {msg.text}
    </p>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[15px] font-bold">{label}</span>
      {children}
      {hint && <span className="text-[14px] leading-snug text-muted">{hint}</span>}
    </label>
  );
}

export function EmailInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      id="sb-email"
      className={fieldCls}
      type="email"
      inputMode="email"
      autoComplete="email"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      dir="ltr"
    />
  );
}

/** Password with a Show / Hide button inside the field. */
export function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative" dir="ltr">
      <input
        id={id}
        className={`${fieldCls} pe-[76px]`}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-pressed={show}
        aria-label={show ? T.hide : T.show}
        data-testid={`${id}-show`}
        className="absolute inset-y-1 end-1 rounded-lg px-3 text-[15px] font-bold text-link"
      >
        {show ? T.hideShort : T.showShort}
      </button>
    </div>
  );
}

export function Rule({ ok, text, testId }: { ok: boolean; text: string; testId?: string }) {
  return (
    <li className={`flex items-center gap-2 text-[15px] ${ok ? 'font-bold text-good' : 'text-muted'}`} data-testid={testId} data-ok={ok}>
      <Svg d={ok ? I.check : I.dot} size={18} />
      {text}
    </li>
  );
}

/* ───────── sign-up pieces (also used when an account still needs its profile) ───────── */
const KINDS: { k: SignupKind; icon: ReactNode }[] = [
  { k: 'player', icon: I.ball },
  { k: 'family', icon: I.family },
  { k: 'coach', icon: I.clipboard },
];

/** Who's joining: player, parent or guardian, coach (radio cards). */
export function KindPicker({ value, onPick, testPrefix = 'kind' }: { value: SignupKind | null; onPick: (k: SignupKind) => void; testPrefix?: string }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0" role="radiogroup">
      <legend className="sr-only">{T.personaTitle}</legend>
      {KINDS.map(({ k, icon }) => {
        const on = value === k;
        return (
          <label
            key={k}
            data-testid={`${testPrefix}-${k}`}
            className={`flex min-h-[76px] cursor-pointer items-center gap-3.5 rounded-[14px] border-2 bg-surface p-3.5 transition ${on ? 'border-ink shadow-[inset_0_0_0_1px_var(--tp-ink)]' : 'border-muted/50 hover:border-ink'}`}
          >
            <input type="radio" name="persona" value={k} checked={on} onChange={() => onPick(k)} className="sr-only" />
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${on ? 'bg-lime text-lime-ink' : 'bg-sunken text-ink'}`}>
              <Svg d={icon} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[18px] font-bold">{T[`p_${k}`]}</span>
              <span className="block text-[15px] leading-snug text-muted">{T[`p_${k}_text`]}</span>
            </span>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-ink bg-ink text-bg' : 'border-muted/60'}`} aria-hidden="true">
              {on && <Svg d={I.check} size={14} />}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** First and last name (for a family: the player's, since coaches find the player by it). */
export function NameFields({ kind, first, setFirst, last, setLast }: { kind: SignupKind; first: string; setFirst: (v: string) => void; last: string; setLast: (v: string) => void }) {
  const family = kind === 'family';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-2 items-end gap-2.5">
        <Field label={family ? T.childFirst : T.firstName}>
          <input id="sb-first" className={fieldCls} value={first} maxLength={40} onChange={(e) => setFirst(e.target.value)} autoComplete={family ? 'off' : 'given-name'} dir="auto" />
        </Field>
        <Field label={family ? T.childLast : T.lastName}>
          <input id="sb-last" className={fieldCls} value={last} maxLength={40} onChange={(e) => setLast(e.target.value)} autoComplete={family ? 'off' : 'family-name'} dir="auto" />
        </Field>
      </div>
      <p className="text-[14px] leading-snug text-muted">{family ? T.familyNameHint : T.laterHint}</p>
    </div>
  );
}

/** "By creating the account you accept the privacy notice…" with the notice one tap away. */
export function LegalLine({ kind }: { kind: SignupKind }) {
  const [reading, setReading] = useState(false);
  const [before, after] = T[`legal_${kind}`].split('{privacy}');
  return (
    <p className="text-[14px] leading-relaxed text-muted" data-testid="legal-line">
      {before}
      <button type="button" className={linkCls} onClick={() => setReading(true)} data-testid="open-privacy">
        {T.privacyLink}
      </button>
      {after}
      {reading && <PrivacyNoticeOverlay lang={fa ? 'fa' : 'en'} onClose={() => setReading(false)} closeLabel={T.close} />}
    </p>
  );
}

export function Check({ checked, onChange, testId, children }: { checked: boolean; onChange: (v: boolean) => void; testId: string; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-[14px] border-2 border-muted/40 bg-surface p-3.5 text-[16px] leading-snug">
      <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--tp-ink)]" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

/* ───────── the flow ───────── */
type Step = 'language' | 'welcome' | 'signin' | 'forgot' | 'sent' | 'recovery' | 'persona' | 'account' | 'consent' | 'confirmed';
export type Screen = 'signin' | 'recovery' | 'welcome';

const LANGS = [
  { code: 'en', name: 'English', sub: 'English', ready: true },
  { code: 'fa', name: 'فارسی', sub: 'Persian', ready: true },
  { code: 'tr', name: 'Türkçe', sub: 'Turkish', ready: false },
];

export function SignIn({ auth, onDone, screen, notice }: { auth: SupabaseAuth; onDone: () => void; screen?: Screen; notice?: string }) {
  const first: Step = screen === 'recovery' ? 'recovery' : screen === 'welcome' ? 'confirmed' : notice || screen === 'signin' ? 'signin' : savedLang() ? 'welcome' : 'language';
  const [step, setStepRaw] = useState<Step>(first);
  const [lang, setLang] = useState(fa ? 'fa' : 'en');
  const [kind, setKind] = useState<SignupKind | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState({ agree: false, guardian: false, age: false });
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(notice ? { text: notice, bad: true } : null);
  const [busy, setBusy] = useState(false);

  // Each screen is a browser history entry, so the phone's back gesture goes one screen back.
  useEffect(() => {
    history.replaceState({ ...(history.state ?? {}), authStep: first }, '');
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { authStep?: Step } | null)?.authStep;
      if (s) {
        setStepRaw(s);
        setMsg(null);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (s: Step) => {
    setMsg(null);
    setStepRaw(s);
    history.pushState({ ...(history.state ?? {}), authStep: s }, '');
    window.scrollTo(0, 0);
  };
  const back = (fallback: Step) => () => {
    if ((history.state as { authStep?: Step } | null)?.authStep && history.length > 1 && step !== first) history.back();
    else go(fallback);
  };

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      after?.();
    } catch (e) {
      const text = friendly(e instanceof Error ? e.message : String(e));
      setMsg({ text, bad: text !== T.checkEmail });
    } finally {
      setBusy(false);
    }
  };

  const pwLong = password.length >= 8;
  const pwNumber = /\d/.test(password);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const consentOk = consent.agree && (kind !== 'family' || consent.guardian) && (kind !== 'player' || consent.age);

  const langToggle = (
    <button
      type="button"
      className="min-h-12 rounded-full border-2 border-ink px-4 text-[15px] font-bold"
      onClick={() => {
        saveLang(fa ? 'en' : 'fa');
        window.location.reload();
      }}
      data-testid="lang-toggle"
    >
      <span lang={fa ? 'en' : 'fa'}>{T.toggle}</span>
    </button>
  );

  // Keyed by screen: React must not reuse a button of one screen as a button of the next, or the tap
  // that changes screens would also press (submit) the new one.
  return <Fragment key={step}>{screenFor(step)}</Fragment>;

  function screenFor(step: Step) {
  switch (step) {
    case 'language':
      return (
        <AuthPage
          testId="auth-language"
          actions={
            <button
              type="button"
              className={primaryCls}
              data-testid="lang-continue"
              onClick={() => {
                saveLang(lang);
                if ((lang === 'fa') !== !!fa) window.location.reload();
                else go('welcome');
              }}
            >
              {T.continue}
            </button>
          }
        >
          <Title eyebrow={T.welcomeEyebrow} title={T.langTitle} sub={T.langSub} />
          <fieldset className="m-0 mt-6 flex flex-col gap-2.5 border-0 p-0">
            <legend className="sr-only">{T.langLegend}</legend>
            {LANGS.map((l) => (
              <label
                key={l.code}
                className={`flex min-h-16 items-center gap-3 rounded-[14px] border-2 bg-surface px-4 py-2.5 ${!l.ready ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'} ${lang === l.code ? 'border-ink' : 'border-muted/50'}`}
                data-testid={`lang-${l.code}`}
              >
                <input type="radio" name="lang" value={l.code} checked={lang === l.code} disabled={!l.ready} onChange={() => setLang(l.code)} className="h-6 w-6 accent-[var(--tp-ink)]" />
                <span className="flex-1">
                  <span className="block text-[19px] font-bold" lang={l.code} dir={l.code === 'fa' ? 'rtl' : 'ltr'} style={l.code === 'fa' ? { fontFamily: 'Vazirmatn, system-ui, sans-serif' } : undefined}>
                    {l.name}
                  </span>
                  <span className="block text-[15px] text-muted">{l.ready ? l.sub : `${l.sub} · ${T.soon}`}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </AuthPage>
      );

    case 'welcome':
      return (
        <AuthPage
          testId="auth-welcome"
          top={langToggle}
          actions={
            <>
              <button type="button" className={primaryCls} onClick={() => go('persona')} data-testid="start">
                {T.getStarted}
              </button>
              <button type="button" className={secondaryCls} onClick={() => go('signin')} data-testid="have-account">
                {T.haveAccount}
              </button>
            </>
          }
        >
          <div className="flex flex-1 flex-col justify-center gap-5 py-6">
            <div className="relative h-40 w-40 self-start">
              <div className="absolute inset-0 rounded-full bg-lime" />
              <Svg d={I.ball} size={160} className="relative text-lime-ink/80 [&_*]:[stroke-width:1.2]" />
            </div>
            <h1 className="m-0 font-display text-[44px] leading-[1.02]">{T.heroTitle}</h1>
            <p className="m-0 text-[18px] leading-normal text-muted">{T.heroText}</p>
          </div>
        </AuthPage>
      );

    case 'signin':
      return (
        <AuthPage testId="auth-signin" onBack={back('welcome')}>
          <Title eyebrow={T.signInEyebrow} title={T.signIn} />
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => auth.signIn(email.trim(), password), onDone);
            }}
          >
            <Field label={T.email}>
              <EmailInput value={email} onChange={setEmail} />
            </Field>
            <Field label={T.passwordLabel}>
              <PasswordInput id="sb-password" value={password} onChange={setPassword} autoComplete="current-password" />
            </Field>
            <button type="button" className={`${linkCls} self-start text-[16px]`} onClick={() => go('forgot')} data-testid="forgot">
              {T.forgotQ}
            </button>
            <Message msg={msg} />
            <button type="submit" disabled={busy || !email || !password} className={`${primaryCls} mt-2`} data-testid="sign-in">
              {busy ? '…' : T.signIn}
            </button>
            <p className="text-center text-[16px]">
              {T.newHere}{' '}
              <button type="button" className={linkCls} onClick={() => go('persona')} data-testid="to-signup">
                {T.createOne}
              </button>
            </p>
          </form>
        </AuthPage>
      );

    case 'forgot':
      return (
        <AuthPage testId="auth-forgot" onBack={back('signin')}>
          <Title eyebrow={T.signIn} title={T.resetTitle} sub={T.resetText} />
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => auth.resetPassword(email.trim()), () => go('sent'));
            }}
          >
            <Field label={T.email}>
              <EmailInput value={email} onChange={setEmail} />
            </Field>
            <Message msg={msg} />
            <button type="submit" disabled={busy || !emailOk} className={`${primaryCls} mt-2`} data-testid="send-link">
              {busy ? '…' : T.sendLink}
            </button>
          </form>
        </AuthPage>
      );

    case 'sent':
      return (
        <AuthPage
          testId="auth-sent"
          onBack={back('forgot')}
          actions={
            <>
              <button
                type="button"
                className={secondaryCls}
                disabled={busy}
                data-testid="send-again"
                onClick={() => void run(() => auth.resetPassword(email.trim()), () => setMsg({ text: T.sentAgain, bad: false }))}
              >
                {busy ? '…' : T.sendAgain}
              </button>
              <button type="button" className={primaryCls} onClick={() => go('signin')} data-testid="back-to-signin">
                {T.backToSignIn}
              </button>
            </>
          }
        >
          <span className="mt-4 grid h-16 w-16 place-items-center rounded-full bg-lime text-lime-ink">
            <Svg d={I.mail} size={30} />
          </span>
          <Title title={T.checkTitle} sub={T.checkText.split('{email}').flatMap((part, i) => (i ? [<strong key={i} className="text-ink" dir="ltr">{email.trim()}</strong>, part] : [part]))} />
          <p className="mt-5 flex items-start gap-2.5 rounded-xl bg-sunken p-3.5 text-[15px]">
            <Svg d={I.info} size={20} className="mt-0.5 shrink-0" />
            {T.spamTip}
          </p>
          <div className="mt-4">
            <Message msg={msg} />
          </div>
        </AuthPage>
      );

    case 'recovery':
      return (
        <AuthPage testId="auth-recovery">
          <Title eyebrow={T.resetEyebrow} title={T.setNewTitle} />
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => auth.updatePassword(password), onDone);
            }}
          >
            <Field label={T.newPassLabel}>
              <PasswordInput id="sb-newpass" value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              <Rule ok={pwLong} text={T.ruleLen} testId="rule-len" />
              <Rule ok={pwNumber} text={T.ruleNum} testId="rule-num" />
            </ul>
            <Message msg={msg} />
            <button type="submit" disabled={busy || !pwLong || !pwNumber} className={`${primaryCls} mt-2`} data-testid="save-new-password">
              {busy ? '…' : T.saveSignIn}
            </button>
          </form>
        </AuthPage>
      );

    case 'persona':
      return (
        <AuthPage
          testId="auth-persona"
          onBack={back('welcome')}
          actions={
            <>
              {!kind && (
                <p className="flex items-center gap-2 text-[15px] text-muted" data-testid="persona-hint">
                  <Svg d={I.info} size={18} />
                  {T.personaHint}
                </p>
              )}
              <button type="button" className={primaryCls} disabled={!kind} onClick={() => go('account')} data-testid="persona-continue">
                {T.continue}
              </button>
            </>
          }
        >
          <p className="mt-2 text-[14px] font-bold text-muted">{T.stepOf.replace('{n}', fa ? '۱' : '1')}</p>
          <Title title={T.personaTitle} sub={T.personaSub} />
          <div className="mt-5">
            <KindPicker value={kind} onPick={setKind} />
          </div>
        </AuthPage>
      );

    case 'account':
      if (!kind) return null;
      return (
        <AuthPage testId={`signup-${kind}`} onBack={back('persona')}>
          <p className="mt-2 text-[14px] font-bold text-muted">{T.stepOf.replace('{n}', fa ? '۲' : '2')} · {T[`p_${kind}`]}</p>
          <Title title={T.accountTitle} sub={kind === 'family' ? T.accountSubFamily : T.accountSub} />
          <form
            className="mt-6 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!namesOk(firstName, lastName)) return setMsg({ text: T.needName, bad: true });
              go('consent');
            }}
          >
            <NameFields kind={kind} first={firstName} setFirst={setFirstName} last={lastName} setLast={setLastName} />
            <Field label={T.email} hint={T.emailWhy}>
              <EmailInput value={email} onChange={setEmail} />
            </Field>
            <Field label={T.passwordLabel}>
              <PasswordInput id="sb-password" value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
            <ul className="-mt-1 m-0 list-none p-0" data-testid="pw-hint">
              <Rule ok={pwLong} text={T.ruleLen} testId="rule-len" />
            </ul>
            <Message msg={msg} />
            <button type="submit" disabled={!emailOk || !pwLong || !namesOk(firstName, lastName)} className={`${primaryCls} mt-2`} data-testid="account-continue">
              {T.continue}
            </button>
            <p className="text-center text-[16px]">
              {T.alreadyHave}{' '}
              <button type="button" className={linkCls} onClick={() => go('signin')}>
                {T.signIn}
              </button>
            </p>
          </form>
        </AuthPage>
      );

    case 'consent':
      if (!kind) return null;
      return (
        <AuthPage
          testId="auth-consent"
          onBack={back('account')}
          actions={
            <>
              <Message msg={msg} />
              <button
                type="button"
                className={primaryCls}
                disabled={busy || !consentOk}
                data-testid="sign-up"
                onClick={() =>
                  void run(async () => {
                    const profile = { firstName: cleanName(firstName), lastName: cleanName(lastName), kind, consent: CONSENT_VERSION };
                    try {
                      await auth.signUp(email.trim(), password, kind === 'coach' ? 'coach' : 'parent', profile);
                    } catch (err) {
                      // Accounts are confirmed automatically on the server; sign straight in.
                      if (/confirm/i.test(err instanceof Error ? err.message : String(err))) await auth.signIn(email.trim(), password);
                      else throw err;
                    }
                  }, onDone)
                }
              >
                {busy ? '…' : T.agreeCreate}
              </button>
            </>
          }
        >
          <p className="mt-2 text-[14px] font-bold text-muted">{T.stepOf.replace('{n}', fa ? '۳' : '3')} · {T.consentEyebrow}</p>
          <Title title={T.privacyTitle} sub={T.privacySub} />
          <div className="mt-6 flex flex-col gap-2.5">
            <Check checked={consent.agree} onChange={(v) => setConsent({ ...consent, agree: v })} testId="consent-privacy">
              <span className="font-bold">{T.cAgree}</span> <span className="text-muted">{T.cRequired}</span>
              <button type="button" className={`${linkCls} mt-1 block text-[15px]`} onClick={(e) => { e.preventDefault(); setReading(true); }} data-testid="open-privacy">
                {T.cReadNotice}
              </button>
            </Check>
            {kind === 'family' && (
              <Check checked={consent.guardian} onChange={(v) => setConsent({ ...consent, guardian: v })} testId="consent-guardian">
                <span className="font-bold">{T.cGuardian}</span> <span className="text-muted">{T.cRequired}</span>
                <span className="mt-1 block text-[15px] text-muted">{T.cGuardianNote}</span>
              </Check>
            )}
            {kind === 'player' && (
              <Check checked={consent.age} onChange={(v) => setConsent({ ...consent, age: v })} testId="consent-age">
                <span className="font-bold">{T.cAge}</span> <span className="text-muted">{T.cRequired}</span>
                <span className="mt-1 block text-[15px] text-muted">{T.cAgeNote}</span>
              </Check>
            )}
            <p className="mt-2 flex items-start gap-2.5 rounded-xl bg-sunken p-3.5 text-[15px]">
              <Svg d={I.info} size={20} className="mt-0.5 shrink-0" />
              {T.cDelete}
            </p>
          </div>
          {reading && <PrivacyNoticeOverlay lang={fa ? 'fa' : 'en'} onClose={() => setReading(false)} closeLabel={T.close} />}
        </AuthPage>
      );

    case 'confirmed':
      return (
        <AuthPage
          testId="welcome"
          actions={
            <button type="button" className={primaryCls} onClick={onDone} data-testid="go-home">
              {T.goHome}
            </button>
          }
        >
          <div className="flex flex-1 flex-col justify-center gap-4">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-lime text-lime-ink">
              <Svg d={I.party} size={36} />
            </span>
            <Title title={T.doneTitle} sub={T.welcomeText} />
          </div>
        </AuthPage>
      );
  }
  }
}
