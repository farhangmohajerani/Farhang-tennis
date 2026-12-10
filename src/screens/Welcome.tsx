/**
 * Right after sign-up, as on the design canvas: "You're all set" (players and parents) and, for a
 * coach, the three profile screens (photo, club, city, about → certifications and details → live).
 */
import { useRef, useState } from 'react';
import { navigate } from '../lib/router';
import { getSocial, type ProfileDetails } from '../lib/social';
import { ST } from './signupText';
import { S, Screen, Top, Title, Grow, Primary, Lime, ErrorLine, Avatar } from './kit';

const footer = { ...S.footer, position: 'sticky' as const, bottom: 0, paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))' };
const plainLink = { display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 48, fontWeight: 700, fontSize: 17, border: 0, background: 'transparent', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', width: '100%' } as const;

const Tick = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--tp-lime-ink)" strokeWidth={size > 50 ? 2.8 : 2.6} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** "You're all set" (the Done screen). */
export function AllSet() {
  return (
    <Screen band testId="welcome" style={{ overflow: 'hidden' }}>
      <Grow />
      <section role="status" style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 18, padding: '0 24px' }}>
        <span aria-hidden="true" style={{ width: 112, height: 112, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)' }}>
          <Tick size={56} />
        </span>
        <h1 style={{ margin: '8px 0 0', fontFamily: S.display, fontSize: 48, lineHeight: 1, fontWeight: 800, letterSpacing: '-0.02em' }}>{ST.allSet}</h1>
        <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{ST.allSetText}</p>
      </section>
      <Grow />
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, padding: '0 24px 36px', paddingBottom: 'max(36px, env(safe-area-inset-bottom, 0px))' }}>
        <Lime testId="go-home" onClick={() => navigate('dashboard')}>
          {ST.goHome}
        </Lime>
        <button type="button" data-testid="review-answers" onClick={() => navigate(getSocial()?.me.kind === 'family' && !getSocial()?.me.holder ? 'family' : 'profile')} style={{ ...plainLink, height: 52, color: 'var(--tp-band-ink)' }}>
          {ST.review}
        </button>
      </div>
    </Screen>
  );
}

/** A picture made small (256 px wide at most) so it fits in the profile. */
export function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 256 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

const CERTS = ['GPTCA', 'WTA', 'ITF Level 1', 'ITF Level 2', 'ITF Level 3', 'PTR', 'USPTA', 'TTF'];
const LANGS = ['Turkish', 'English', 'Persian', 'German', 'Russian'];
const WHO = ['juniors', 'adults', 'pros'] as const;
const split = (s?: string) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

function PhotoOrInitial({ photo, name, size, fontSize }: { photo?: string; name: string; size: number; fontSize: number }) {
  return photo ? (
    <img src={photo} alt="" style={{ width: size, height: size, flexShrink: 0, borderRadius: 999, objectFit: 'cover' }} />
  ) : (
    <Avatar name={name} size={size} fontSize={fontSize} bg="var(--tp-avatar)" color="var(--tp-ink)" />
  );
}

/** The coach's first profile: CoachSetupProfile, CoachSetupDetails, CoachSetupDone. */
export function CoachSetup({ step }: { step: string }) {
  const social = getSocial();
  const me = social?.me;
  const d: ProfileDetails = me?.details ?? {};
  const [club, setClub] = useState(d.club ?? '');
  const [city, setCity] = useState(d.city ?? '');
  const [bio, setBio] = useState(d.bio ?? '');
  const [photo, setPhoto] = useState(d.photo ?? '');
  const [certs, setCerts] = useState(() => split(d.certifications));
  const [langs, setLangs] = useState(() => split(d.languages));
  const [who, setWho] = useState(() => split(d.coaches));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  if (!social || !me) return null;
  const name = `${me.firstName} ${me.lastName}`.trim();

  const save = async (details: ProfileDetails, next: string) => {
    setBusy(true);
    setErr('');
    try {
      const r = await social.updateProfile({ details: { ...me.details, ...details } });
      if (!r?.ok) throw new Error(r?.error ?? 'failed');
      navigate(next);
    } catch {
      setErr(ST.failed);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  if (step === 'done') {
    const where = [me.details.club, me.details.city].filter(Boolean).join(' · ');
    return (
      <Screen band testId="coach-setup-done" style={{ overflow: 'hidden' }}>
        <Grow />
        <section role="status" style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 16, padding: '0 24px' }}>
          <span aria-hidden="true" style={{ width: 96, height: 96, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)' }}>
            <Tick size={48} />
          </span>
          <h1 style={{ margin: '4px 0 0', fontFamily: S.display, fontSize: 40, lineHeight: 1.05, fontWeight: 800, letterSpacing: '-0.02em' }}>{ST.live}</h1>
          <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{ST.liveText}</p>
        </section>
        <div style={{ position: 'relative', margin: '24px 24px 0', padding: '14px 16px', borderRadius: 16, background: 'var(--tp-band-ink)', color: 'var(--tp-ink)', display: 'flex', alignItems: 'center', gap: 12 }} data-testid="search-card">
          <PhotoOrInitial photo={me.details.photo} name={name} size={48} fontSize={21} />
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{name}</p>
            {where && <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--tp-muted)' }}>{where}</p>}
          </div>
        </div>
        <p style={{ position: 'relative', margin: '8px 24px 0', fontSize: 14, color: 'var(--tp-band-soft)' }}>{ST.appear}</p>
        <Grow />
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10, padding: '0 24px 28px', paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))' }}>
          <Lime testId="invite-players" onClick={() => navigate('coaching-invite')}>
            {ST.invitePlayers}
          </Lime>
          <button type="button" data-testid="see-profile" onClick={() => navigate(`coaches-c-${me.username}`)} style={{ ...plainLink, color: 'var(--tp-band-ink)' }}>
            {ST.seeProfile}
          </button>
        </div>
      </Screen>
    );
  }

  if (step === 'details') {
    const chips = (items: readonly string[], list: string[], set: (v: string[]) => void, label: (v: string) => string, test: string) => (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {items.map((v) => (
          <label key={v} className="chip" data-testid={`${test}-${v.replace(/\s+/g, '-').toLowerCase()}`}>
            <input type="checkbox" checked={list.includes(v)} onChange={() => toggle(list, set, v)} />
            {label(v)}
          </label>
        ))}
      </div>
    );
    const legend = { padding: 0, margin: '0 0 8px', fontSize: 16, fontWeight: 700 };
    return (
      <Screen testId="coach-setup-details">
        <Top onBack={() => history.back()} />
        <Title eyebrow={ST.coachProfile} title={ST.certTitle} />
        <fieldset style={{ margin: 0, padding: '24px 24px 0', border: 0, minHeight: 252 }}>
          <legend style={legend}>{ST.certs}</legend>
          <p style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--tp-muted)' }}>{ST.certsHint}</p>
          {chips(CERTS, certs, setCerts, (v) => v, 'cert')}
        </fieldset>
        <fieldset style={{ margin: 0, padding: '24px 24px 0', border: 0, minHeight: 172 }}>
          <legend style={legend}>{ST.languages}</legend>
          {chips(LANGS, langs, setLangs, (v) => ST.langNames[v] ?? v, 'lang')}
        </fieldset>
        <fieldset style={{ margin: 0, padding: '24px 24px 0', border: 0 }}>
          <legend style={legend}>{ST.whoCoach}</legend>
          {chips(WHO, who, setWho, (v) => ({ juniors: ST.juniors, adults: ST.adults, pros: ST.pros })[v as (typeof WHO)[number]], 'who')}
        </fieldset>
        <Grow />
        <div style={footer}>
          {err && <ErrorLine style={{ margin: 0 }}>{err}</ErrorLine>}
          <Primary testId="publish" disabled={busy} onClick={() => void save({ certifications: certs.join(', '), languages: langs.join(', '), coaches: who.join(',') }, 'coach-setup-done')}>
            {busy ? ST.saving : ST.publish}
          </Primary>
        </div>
      </Screen>
    );
  }

  const field = (id: string, label: string, v: string, set: (v: string) => void, ac: string) => (
    <div style={{ padding: '20px 24px 0' }}>
      <label htmlFor={id} style={S.label16}>
        {label}
      </label>
      <input id={id} type="text" value={v} onChange={(e) => set(e.target.value)} autoComplete={ac} maxLength={id === 'club' ? 80 : 60} data-testid={`setup-${id}`} style={S.input56} />
    </div>
  );
  return (
    <Screen testId="coach-setup">
      <Top onBack={() => navigate('dashboard')} />
      <Title eyebrow={ST.coachProfile} title={ST.findYou} lead={ST.findYouSub} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px 24px 0' }}>
        <PhotoOrInitial photo={photo} name={name} size={88} fontSize={39} />
        <button type="button" data-testid="add-photo" onClick={() => file.current?.click()} style={{ minHeight: 48, padding: '0 16px', border: '2px solid var(--tp-ink)', borderRadius: 10, background: 'var(--tp-surface)', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
          {photo ? ST.changePhoto : ST.addPhoto}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          data-testid="photo-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) shrink(f).then(setPhoto, () => setErr(ST.failed));
          }}
        />
      </div>
      {field('club', ST.club, club, setClub, 'organization')}
      {field('city', ST.city, city, setCity, 'address-level2')}
      <div style={{ padding: '20px 24px 0' }}>
        <label htmlFor="about" style={S.label16}>
          {ST.aboutCoach}
        </label>
        <p id="about-h" style={{ margin: '0 0 8px', fontSize: 15, color: 'var(--tp-muted)' }}>
          {ST.aboutCoachHint}
        </p>
        <textarea id="about" rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} aria-describedby="about-h" data-testid="setup-bio" style={{ width: '100%', boxSizing: 'border-box', padding: '14px 16px', border: '2px solid var(--tp-field)', borderRadius: 12, background: 'var(--tp-surface)', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 17, lineHeight: 1.45, resize: 'vertical' }} />
      </div>
      <Grow />
      <div style={footer}>
        {err && <ErrorLine style={{ margin: 0 }}>{err}</ErrorLine>}
        <Primary testId="setup-continue" disabled={busy} onClick={() => void save({ club: club.trim(), city: city.trim(), bio: bio.trim(), photo }, 'coach-setup-details')}>
          {busy ? ST.saving : ST.continue}
        </Primary>
        <button type="button" data-testid="setup-later" onClick={() => navigate('dashboard')} style={{ ...plainLink, color: 'var(--tp-ink)' }}>
          {ST.later}
        </button>
      </div>
    </Screen>
  );
}
