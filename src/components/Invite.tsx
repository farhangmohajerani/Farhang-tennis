/**
 * A family invite link (#join-<token>) opened before signing in, as on the design canvas:
 * who invited you → create your account (your own names) → into the family.
 * Only first names are shown, and only for the long link token (a 6-character code needs an account).
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { SupabaseAuth } from '../lib/storage';
import { CONSENT_VERSION, type CoachInviteInfo, type InviteInfo } from '../lib/social';
import { coachText } from '../lib/coachText';
import { T, fa, friendly } from '../lib/authText';
import { familyText, nameList } from '../lib/familyText';
import { AuthPage, I, Svg, Title, cleanName, namesOk, primaryCls, secondaryCls } from './Auth';
import { PrivacyNoticeOverlay } from './PrivacyNotice';
import { Screen, Top, Title as KTitle, Grow, Footer, Primary, Lime, ErrorLine, Avatar, S } from '../screens/kit';
import { AgreeLine, FieldErr, NewPassword, ProblemBox, bad, col8, formStyle, inputStyle, type Errs } from '../screens/Signup';
import { ST } from '../screens/signupText';
import { BandFrame, InviteInvalidScreen, InviteLandingBody, bandNote } from '../screens/FamilyScreens';

/** The invite to open after signing in (kept on this device until then). */
export const PENDING_JOIN = 'tennis-progress:join';

/** The token of an invite link in the address (#join-<64 hex>). */
export function inviteTokenFromHash(): string | null {
  const m = /^#join-([0-9a-f]{40,128})$/i.exec(window.location.hash);
  return m ? m[1] : null;
}

const lang = fa ? 'fa' : 'en';
const f = familyText(lang);

/** The invite itself: who sent it, what they'll see (signed in or not). */
export function InviteCard({ info }: { info: InviteInfo }) {
  const kids = info.children ?? [];
  const names = nameList(lang, kids);
  const initial = (kids[0] ?? info.inviter ?? '?').charAt(0).toUpperCase();
  return (
    <div className="flex flex-col gap-4" data-testid="invite-card">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
        {initial}
      </span>
      <Title
        eyebrow={f('inviteFrom', { name: info.inviter || f('someone') })}
        title={kids.length ? f('joinFamily', { children: names }) : f('joinFamilyOf', { name: info.inviter || f('someone') })}
        sub={kids.length ? f('joinPitch', { children: names }) : undefined}
      />
      {kids.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {[f('b1', { children: names }), f('b2'), f('b3')].map((b) => (
            <li key={b} className="flex items-center gap-3 text-[17px]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-good-soft text-good">
                <Svg d={I.check} size={18} />
              </span>
              {b}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The invite stopped working (used, replaced or expired). */
export function InviteInvalidBody({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4" data-testid="invite-invalid">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-bad-soft text-bad">
        <Svg d={I.info} size={36} />
      </span>
      <Title title={f('invalidTitle')} sub={f('invalidText')} />
      <p className="m-0 rounded-xl bg-sunken p-3.5 text-[16px]">{f('invalidAsk')}</p>
      {children}
    </div>
  );
}

type Step = 'loading' | 'landing' | 'account' | 'invalid';

/** The invite link opened signed out (design rows "Invite" and "Other parent"): the invite, then your account. */
export function InviteGate({
  token,
  auth,
  info: fetchInfo,
  onDone,
  onSignIn,
  onLeave,
}: {
  token: string;
  auth: SupabaseAuth;
  info: (token: string) => Promise<InviteInfo>;
  onDone: () => void;
  onSignIn: () => void;
  onLeave: () => void;
}) {
  const [step, setStep] = useState<Step>('loading');
  const [info, setInfo] = useState<InviteInfo>({});
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guardian, setGuardian] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let live = true;
    fetchInfo(token)
      .then((r) => {
        if (!live) return;
        setInfo(r);
        setStep(r.ok ? 'landing' : 'invalid');
      })
      .catch(() => live && setStep('invalid'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const kidList = info.children ?? [];
  const kids = nameList(lang, kidList) || info.inviter || '';
  const check = (): Errs => {
    const e: Errs = {};
    if (!namesOk(first, last)) e['inv-first'] = fa ? 'نام و نام خانوادگی خود را بنویسید.' : 'Enter your first and last name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e['sb-email'] = ST.errEmail;
    if (password.length < 8) e['sb-password'] = ST.errPw;
    if (!guardian) e.guardian = fa ? 'برای تأیید اینکه والد یا سرپرست قانونی هستید، کادر را علامت بزنید.' : 'Tick the box to confirm you’re the parent or legal guardian.';
    return e;
  };
  const create = () => {
    const e = check();
    setErrs(e);
    if (Object.keys(e).length || busy) return;
    setBusy(true);
    setMsg('');
    const profile = { firstName: cleanName(first), lastName: cleanName(last), kind: 'family' as const, consent: CONSENT_VERSION, invite: token };
    auth
      .signUp(email.trim(), password, 'parent', profile)
      .catch(async (err) => {
        // Accounts are confirmed automatically on the server; sign straight in.
        if (/confirm/i.test(err instanceof Error ? err.message : String(err))) await auth.signIn(email.trim(), password);
        else throw err;
      })
      .then(onDone)
      .catch((err) => setMsg(friendly(err instanceof Error ? err.message : String(err))))
      .finally(() => setBusy(false));
  };

  let page: ReactNode;
  if (step === 'loading') {
    page = (
      <Screen band testId="invite-loading">
        <p style={{ margin: '40vh 24px 0', textAlign: 'center' }}>{f('loading')}</p>
      </Screen>
    );
  } else if (step === 'invalid') {
    page = (
      <div data-testid="invite-gate-invalid">
        <InviteInvalidScreen onBack={onLeave} />
      </div>
    );
  } else if (step === 'landing') {
    page = (
      <BandFrame
        testId="invite-landing"
        actions={
          <>
            <Lime onClick={() => setStep('account')} testId="invite-accept">
              {f('accept')}
            </Lime>
            <button type="button" onClick={onLeave} data-testid="invite-not-me" style={{ height: 48, border: 0, background: 'transparent', color: 'var(--tp-band-ink)', fontFamily: 'inherit', fontWeight: 700, fontSize: 17, textDecoration: 'underline', cursor: 'pointer' }}>
              {f('notMe')}
            </button>
            <p style={bandNote}>{f('once')}</p>
          </>
        }
      >
        <InviteLandingBody info={info} />
      </BandFrame>
    );
  } else {
    const nameErr = errs['inv-first'];
    page = (
      <Screen testId="invite-account">
        <Top onBack={() => setStep('landing')} />
        <KTitle
          eyebrow={f('lastStep')}
          title={f('acctTitle')}
          lead={
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar name={kidList[0] ?? kids} size={32} fontSize={15} />
              {f('joining', { children: kids })}
            </span>
          }
        />
        <ProblemBox errs={errs} />
        <form
          style={formStyle}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <div style={col8}>
            <FieldErr id="inv-name-err">{nameErr}</FieldErr>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <div style={col8}>
                <label htmlFor="inv-first" style={S.label}>
                  {f('firstName')}
                </label>
                <input id="inv-first" value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={40} aria-invalid={nameErr ? true : undefined} style={inputStyle(!!nameErr)} />
              </div>
              <div style={col8}>
                <label htmlFor="inv-last" style={S.label}>
                  {f('lastName')}
                </label>
                <input id="inv-last" value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={40} aria-invalid={nameErr ? true : undefined} style={inputStyle(!!nameErr)} />
              </div>
            </div>
          </div>
          <div style={col8}>
            <label htmlFor="sb-email" style={S.label}>
              {ST.email}
            </label>
            <FieldErr id="sb-email-err">{errs['sb-email']}</FieldErr>
            <input id="sb-email" type="email" inputMode="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errs['sb-email'] ? true : undefined} style={inputStyle(!!errs['sb-email'])} />
          </div>
          <NewPassword id="sb-password" value={password} onChange={setPassword} err={errs['sb-password']} />
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', border: errs.guardian ? bad : '2px solid var(--tp-ink)', borderRadius: 14, background: 'var(--tp-surface)', fontSize: 16, lineHeight: 1.45, cursor: 'pointer' }}>
            <input id="guardian" type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} data-testid="invite-guardian" style={{ width: 24, height: 24, margin: '1px 0 0', flexShrink: 0, accentColor: 'var(--tp-ink)' }} />
            <span>{f('guardian', { children: kids })}</span>
          </label>
          {msg && <ErrorLine style={{ margin: 0 }} testId="invite-error">{msg}</ErrorLine>}
          <button type="submit" hidden />
        </form>
        <Grow />
        <Footer>
          <AgreeLine onRead={() => setReading(true)} />
          <Primary disabled={busy} onClick={create} testId="invite-create">
            {busy ? '…' : f('createAccount')}
          </Primary>
          <p style={{ margin: 0, textAlign: 'center', fontSize: 15 }}>
            {T.alreadyHave}{' '}
            <button type="button" onClick={onSignIn} data-testid="invite-sign-in" style={{ display: 'inline-block', padding: '12px 4px', fontWeight: 700, border: 0, background: 'transparent', color: 'var(--tp-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>
              {f('signInAccept')}
            </button>
          </p>
        </Footer>
        {reading && <PrivacyNoticeOverlay lang={lang} onClose={() => setReading(false)} closeLabel={T.close} />}
      </Screen>
    );
  }
  // Each screen is its own tree, so a button is never reused as another screen's submit button.
  return <Fragment key={step}>{page}</Fragment>;
}

/* ───────── A coach's invite link (#cinvite-<token>) opened before signing in ───────── */
/** The coach invite to open after signing in (kept on this device until then). */
export const PENDING_CINVITE = 'tennis-progress:cinvite';

export function coachInviteTokenFromHash(): string | null {
  const m = /^#cinvite-([0-9a-f]{64})$/i.exec(window.location.hash);
  return m ? m[1] : null;
}

export function CoachInviteGate({
  token,
  info: fetchInfo,
  onAccept,
  onLeave,
}: {
  token: string;
  info: (token: string) => Promise<CoachInviteInfo>;
  /** Remember the invite, then sign in or create an account. */
  onAccept: () => void;
  onLeave: () => void;
}) {
  const c = coachText(lang);
  const [info, setInfo] = useState<CoachInviteInfo | null>(null);
  useEffect(() => {
    let live = true;
    fetchInfo(token)
      .then((r) => live && setInfo(r))
      .catch(() => live && setInfo({ error: 'failed' }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  if (!info)
    return (
      <AuthPage testId="cinvite-loading">
        <p className="mt-10 text-center text-muted">{c('loading')}</p>
      </AuthPage>
    );
  const coach = info.coach;
  if (!info.ok || !coach)
    return (
      <AuthPage
        testId="cinvite-gate-invalid"
        actions={
          <button type="button" className={secondaryCls} onClick={onLeave} data-testid="cinvite-go-back">
            {f('goBack')}
          </button>
        }
      >
        <div className="mt-6 flex flex-col gap-4">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-bad-soft text-bad">
            <Svg d={I.info} size={36} />
          </span>
          <Title title={c('inviteBad')} sub={c('inviteBadSub')} />
        </div>
      </AuthPage>
    );
  return (
    <AuthPage
      testId="cinvite-gate"
      actions={
        <>
          <button type="button" className={primaryCls} onClick={onAccept} data-testid="cinvite-gate-accept">
            {c('acceptInvite')}
          </button>
          <button type="button" className={secondaryCls} onClick={onLeave} data-testid="cinvite-gate-later">
            {c('notNow')}
          </button>
          <p className="m-0 text-center text-[14px] text-muted">{c('newHere')}</p>
        </>
      }
    >
      <div className="mt-6 flex flex-col gap-4">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
          {coach.name.charAt(0).toUpperCase()}
        </span>
        <Title eyebrow={c('inviteFromCoach')} title={c('trainWith', { coach: coach.name })} sub={[coach.club, coach.city].filter(Boolean).join(' · ') || undefined} />
        {coach.certifications && <p className="m-0 text-[16px]">{coach.certifications}</p>}
      </div>
    </AuthPage>
  );
}
