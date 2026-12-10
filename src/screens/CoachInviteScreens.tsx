/**
 * A coach's invite link: the dark landing ("Train with Mert Aydın") and the "doesn't work anymore"
 * screen, from design rows CoachInviteLanding and CoachInviteInvalid. Used before signing in
 * (components/Invite.tsx) and after (pages/Coaches.tsx).
 */
import type { ReactNode } from 'react';
import type { CoachCard } from '../lib/social';
import { coachText } from '../lib/coachText';
import { ST } from './signupText';
import { S, Screen, Top, Title, Grow, Footer, Primary, Lime, Icon, P, isFa } from './kit';

export const ct = () => coachText(isFa() ? 'fa' : 'en');

/** "GPTCA certified, WTA certified" → one chip each. */
export function certList(c: string | null | undefined): string[] {
  return (c ?? '')
    .split(/[,;·\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function CertChips({ text, style }: { text: string | null | undefined; style?: React.CSSProperties }) {
  const list = certList(text);
  if (!list.length) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, ...style }}>
      {list.map((c) => (
        <span
          key={c}
          style={{ display: 'inline-flex', alignItems: 'center', padding: '3px 10px', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)', fontSize: 14, fontWeight: 700 }}
        >
          {c}
        </span>
      ))}
    </div>
  );
}

/** Languages, whom they coach and years coaching, as label and value rows. */
export function coachFacts(c: Omit<CoachCard, 'username'>): { label: string; value: string }[] {
  const f = ct();
  const list = (v: string | null | undefined) =>
    (v ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  const langs = list(c.languages).map((x) => ST.langNames[x] ?? x);
  const who = list(c.coaches).map((x) => (['juniors', 'adults', 'pros'].includes(x) ? f(`w_${x}` as 'w_juniors') : x));
  const sep = isFa() ? '، ' : ', ';
  return [
    ...(langs.length ? [{ label: f('languagesL'), value: langs.join(sep) }] : []),
    ...(who.length ? [{ label: f('coachingL'), value: who.join(sep) }] : []),
    ...(c.yearsCoaching ? [{ label: f('experience'), value: f('years', { n: c.yearsCoaching }) }] : []),
  ];
}

export const textBtnBand = {
  height: 48,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 0,
  background: 'transparent',
  color: 'var(--tp-band-ink)',
  fontFamily: 'inherit',
  fontSize: 17,
  fontWeight: 700,
  textDecoration: 'underline',
  cursor: 'pointer',
  width: '100%',
} as const;

/** Who the invite is from, on the dark band. */
export function CoachLanding({
  coach,
  testId,
  onAccept,
  onLater,
  onSignIn,
  accept,
  busy,
  extra,
  onBack,
}: {
  coach: Omit<CoachCard, 'username'>;
  testId: string;
  onAccept: () => void;
  onLater: () => void;
  onSignIn?: () => void;
  accept?: string;
  busy?: boolean;
  extra?: ReactNode;
  onBack?: () => void;
}) {
  const f = ct();
  const where = [coach.club, coach.city].filter(Boolean).join(' · ');
  return (
    <Screen band testId={testId}>
      <Top onBack={onBack} color="var(--tp-band-ink)" />
      <Grow />
      <section style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="cinvite-card">
        <span
          aria-hidden="true"
          style={{
            width: 76,
            height: 76,
            display: 'grid',
            placeItems: 'center',
            borderRadius: 999,
            background: 'var(--tp-lime)',
            color: 'var(--tp-lime-ink)',
            fontFamily: S.display,
            fontSize: 36,
            fontWeight: 800,
          }}
        >
          {(coach.name.trim()[0] ?? '?').toLocaleUpperCase()}
        </span>
        <p style={{ margin: '6px 0 0', fontSize: 16, fontWeight: 700, color: 'var(--tp-band-soft)' }}>{f('inviteFromCoach')}</p>
        <h1 style={{ margin: 0, fontFamily: S.display, fontSize: 44, lineHeight: 1.05, fontWeight: 800, letterSpacing: '-0.01em' }}>{f('trainWith', { coach: coach.name })}</h1>
        {where && <p style={{ margin: 0, fontSize: 18, color: 'var(--tp-band-soft)' }}>{where}</p>}
        <CertChips text={coach.certifications} />
        {coach.bio && <p style={{ margin: '6px 0 0', fontSize: 17, lineHeight: 1.5 }}>{coach.bio}</p>}
        {coachFacts(coach).length > 0 && (
          <dl style={{ margin: '4px 0 0', display: 'flex', flexWrap: 'wrap', gap: '12px 32px' }}>
            {coachFacts(coach).map((r) => (
              <div key={r.label}>
                <dt style={{ fontSize: 14, color: 'var(--tp-band-soft)' }}>{r.label}</dt>
                <dd style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700 }}>{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {extra}
      </section>
      <Grow />
      <div style={{ padding: '24px 24px 28px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Lime onClick={onAccept} disabled={busy} testId={testId === 'cinvite-gate' ? 'cinvite-gate-accept' : 'cinvite-accept'}>
          {busy ? '…' : (accept ?? f('acceptInvite'))}
        </Lime>
        <button type="button" style={textBtnBand} onClick={onLater} data-testid={testId === 'cinvite-gate' ? 'cinvite-gate-later' : 'cinvite-not-now'}>
          {f('notNow')}
        </button>
        {onSignIn && (
          <p style={{ margin: 0, textAlign: 'center', fontSize: 15, color: 'var(--tp-band-soft)' }}>
            {f('haveAccount')}{' '}
            <button type="button" onClick={onSignIn} style={{ border: 0, background: 'transparent', padding: '12px 2px', color: 'var(--tp-band-ink)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }} data-testid="cinvite-gate-signin">
              {f('signIn')}
            </button>
          </p>
        )}
      </div>
    </Screen>
  );
}

/** The link expired or the coach made a new one. */
export function CoachInviteInvalid({ testId, onFind, onBack }: { testId: string; onFind?: () => void; onBack: () => void }) {
  const f = ct();
  return (
    <Screen testId={testId}>
      <Top onBack={onBack} />
      <Title eyebrow={f('inviteFromA')} title={f('inviteBadT')} />
      <div role="alert" style={{ margin: '20px 24px 0', padding: 16, border: '2px solid var(--tp-bad)', borderRadius: 14, background: 'var(--tp-surface)' }}>
        <p style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 17, fontWeight: 700, color: 'var(--tp-bad)' }}>
          <Icon d={P.alert} size={22} style={{ flexShrink: 0 }} />
          {f('inviteBadWhy')}
        </p>
        <p style={{ margin: '6px 0 0', fontSize: 16 }}>{f('inviteBad14')}</p>
      </div>
      <p style={{ margin: '20px 24px 0', fontSize: 17, lineHeight: 1.5 }}>{f('inviteBadAsk')}</p>
      <Grow />
      <Footer>
        {onFind && (
          <Primary onClick={onFind} testId="cinvite-find">
            {f('findCoach')}
          </Primary>
        )}
        <button type="button" style={{ ...S.textLink, textAlign: 'center', fontSize: 17 }} onClick={onBack} data-testid="cinvite-go-back">
          {f('goBack')}
        </button>
      </Footer>
    </Screen>
  );
}
