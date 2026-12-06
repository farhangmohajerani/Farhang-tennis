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
import { AuthPage, Check, EmailInput, Field, I, Message, PasswordInput, Rule, Svg, Title, cleanName, fieldCls, linkCls, namesOk, primaryCls, secondaryCls } from './Auth';
import { PrivacyNoticeOverlay } from './PrivacyNotice';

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
  const [agree, setAgree] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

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

  const kids = nameList(lang, info.children ?? []) || info.inviter || '';
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const pwLong = password.length >= 8;
  const ready = namesOk(first, last) && emailOk && pwLong && guardian && agree;

  let page: ReactNode;
  if (step === 'loading') {
    page = (
      <AuthPage testId="invite-loading">
        <p className="mt-10 text-center text-muted">{f('loading')}</p>
      </AuthPage>
    );
  } else if (step === 'invalid') {
    page = (
      <AuthPage
        testId="invite-gate-invalid"
        actions={
          <button type="button" className={secondaryCls} onClick={onLeave} data-testid="invite-go-back">
            {f('goBack')}
          </button>
        }
      >
        <div className="mt-6">
          <InviteInvalidBody />
        </div>
      </AuthPage>
    );
  } else if (step === 'landing') {
    page = (
      <AuthPage
        testId="invite-landing"
        actions={
          <>
            <button type="button" className={primaryCls} onClick={() => setStep('account')} data-testid="invite-accept">
              {f('accept')}
            </button>
            <button type="button" className={secondaryCls} onClick={onLeave} data-testid="invite-not-me">
              {f('notMe')}
            </button>
            <p className="m-0 text-center text-[14px] text-muted">{f('once')}</p>
          </>
        }
      >
        <div className="mt-6">
          <InviteCard info={info} />
        </div>
      </AuthPage>
    );
  } else {
    page = (
      <AuthPage testId="invite-account" onBack={() => setStep('landing')}>
        <p className="mt-2 text-[14px] font-bold text-muted">{f('lastStep')}</p>
        <Title title={f('acctTitle')} sub={f('joining', { children: kids })} />
        <form
          className="mt-6 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready || busy) return;
            setBusy(true);
            setMsg(null);
            const profile = { firstName: cleanName(first), lastName: cleanName(last), kind: 'family' as const, consent: CONSENT_VERSION, invite: token };
            auth
              .signUp(email.trim(), password, 'parent', profile)
              .catch(async (err) => {
                // Accounts are confirmed automatically on the server; sign straight in.
                if (/confirm/i.test(err instanceof Error ? err.message : String(err))) await auth.signIn(email.trim(), password);
                else throw err;
              })
              .then(onDone)
              .catch((err) => {
                const text = friendly(err instanceof Error ? err.message : String(err));
                setMsg({ text, bad: text !== T.checkEmail });
              })
              .finally(() => setBusy(false));
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={f('firstName')}>
              <input id="inv-first" className={fieldCls} value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={40} />
            </Field>
            <Field label={f('lastName')}>
              <input id="inv-last" className={fieldCls} value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={40} />
            </Field>
          </div>
          <Field label={T.email} hint={T.emailWhy}>
            <EmailInput value={email} onChange={setEmail} />
          </Field>
          <Field label={T.passwordLabel}>
            <PasswordInput id="sb-password" value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <ul className="-mt-1 m-0 list-none p-0">
            <Rule ok={pwLong} text={T.ruleLen} testId="rule-len" />
          </ul>
          <Check checked={guardian} onChange={setGuardian} testId="invite-guardian">
            <span className="font-bold">{f('guardian', { children: kids })}</span> <span className="text-muted">{T.cRequired}</span>
          </Check>
          <Check checked={agree} onChange={setAgree} testId="invite-privacy">
            <span className="font-bold">{T.cAgree}</span> <span className="text-muted">{T.cRequired}</span>
            <button type="button" className={`${linkCls} mt-1 block text-[15px]`} onClick={(e) => { e.preventDefault(); setReading(true); }}>
              {T.cReadNotice}
            </button>
          </Check>
          <Message msg={msg} />
          <button type="submit" disabled={!ready || busy} className={`${primaryCls} mt-2`} data-testid="invite-create">
            {busy ? '…' : f('createAccount')}
          </button>
          <p className="text-center text-[16px]">
            {T.alreadyHave}{' '}
            <button type="button" className={linkCls} onClick={onSignIn} data-testid="invite-sign-in">
              {f('signInAccept')}
            </button>
          </p>
        </form>
        {reading && <PrivacyNoticeOverlay lang={lang} onClose={() => setReading(false)} closeLabel={T.close} />}
      </AuthPage>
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
