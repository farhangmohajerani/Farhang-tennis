/**
 * Settings and Your profile, copied from the design canvas (row "Admin parent": AdminSettings,
 * AdminProfile; row "Child access / remove": ChangeAdmin). Online version only.
 *
 * Routes: #settings, #settings-profile, #settings-password, #settings-admin (choose a new admin
 * before deleting the account).
 */
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { getSocial, type FamilyInfo } from '../lib/social';
import { getTeam } from '../lib/team';
import { getMyPlan, planActive } from '../lib/access';
import { disablePush, enablePush, isIOS } from '../lib/push';
import { familyError, familyText, firstName, nameList } from '../lib/familyText';
import { useMe } from '../components/Social';
import { usePushState, InstallGuide } from '../components/Settings';
import { PrivacyNoticeOverlay } from '../components/PrivacyNotice';
import { reloadFamily, useFamily } from '../pages/Family';
import { shrink } from './Welcome';
import { FieldErr, NewPassword, col8, formStyle, inputStyle } from './Signup';
import { S, Screen, Top, Title, Grow, Footer, Primary, Outline, Icon, P, ErrorLine, Avatar, Sheet, BottomNav, isFa } from './kit';

const lang = () => (isFa() ? 'fa' : 'en');
const L = (en: string, fa: string) => (isFa() ? fa : en);
const f = (k: Parameters<ReturnType<typeof familyText>>[0], v?: Record<string, string | number>) => familyText(lang())(k, v);
const clean = (v: string) => v.replace(/\s+/g, ' ').trim();

const EXTERNAL = (
  <>
    <path d="M14 4h6v6" />
    <path d="M20 4l-9 9" />
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </>
);
const groupHead: CSSProperties = { margin: '24px 24px 8px', fontSize: 14, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--tp-muted)' };
const card: CSSProperties = { listStyle: 'none', margin: '0 24px', padding: 0, border: '2px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)', overflow: 'hidden' };
const rowBase: CSSProperties = { width: '100%', minHeight: 56, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', border: 0, background: 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' };

function Group({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <section data-testid={testId}>
      <h2 style={groupHead}>{title}</h2>
      <ul style={card}>
        {items.map((c, i) => (
          <li key={i} style={{ borderTop: i ? '1px solid var(--tp-line)' : 0 }}>
            {c}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RowText({ title, sub }: { title: string; sub?: string }) {
  return (
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{title}</span>
      {sub && <span style={{ display: 'block', marginTop: 2, fontSize: 14, lineHeight: 1.35, color: 'var(--tp-muted)' }}>{sub}</span>}
    </span>
  );
}

/** A row that opens something: title, optional hint and value, then › (or ↗ for a page outside). */
function Row({ title, sub, value, onClick, testId, external, danger }: { title: string; sub?: string; value?: string; onClick: () => void; testId: string; external?: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} style={{ ...rowBase, color: danger ? 'var(--tp-bad)' : 'inherit' }}>
      <RowText title={title} sub={sub} />
      {value && <span style={{ fontSize: 16, color: 'var(--tp-muted)', flexShrink: 0 }}>{value}</span>}
      <Icon d={external ? EXTERNAL : P.next} size={external ? 18 : 20} sw={2.2} style={{ flexShrink: 0, transform: isFa() && !external ? 'scaleX(-1)' : undefined }} />
    </button>
  );
}

function SwitchRow({ title, sub, checked, onChange, disabled, testId, note }: { title: string; sub?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; testId: string; note?: ReactNode }) {
  // The switch moves at once; it follows the saved value when that arrives (or goes back if saving failed).
  const [on, setOn] = useState(checked);
  useEffect(() => setOn(checked), [checked]);
  return (
    <div style={{ padding: '10px 16px' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 36, cursor: disabled ? 'default' : 'pointer' }}>
        <RowText title={title} sub={sub} />
        <input
          type="checkbox"
          role="switch"
          className="sw"
          checked={on}
          disabled={disabled}
          onChange={(e) => {
            setOn(e.target.checked);
            onChange(e.target.checked);
          }}
          data-testid={testId}
        />
      </label>
      {note && <div style={{ marginTop: 8 }}>{note}</div>}
    </div>
  );
}

const soon = () => L('Coming soon.', 'به‌زودی.');

/* ───────── Settings ───────── */
function SettingsHome() {
  const { state, t, toast, adapter, dispatch } = useStore();
  const social = getSocial()!;
  const me = useMe();
  const team = getTeam();
  const fam = useFamily();
  const [push, setPush] = usePushState();
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState<'' | 'language' | 'delete' | 'privacy' | 'deletion'>('');
  if (!me) return null;
  const family = me.kind === 'family';
  const self = me.holder === 'player';
  const own = state.players.find((p) => p.id === adapter.myId);
  const name = clean(me.details.parentName || `${me.firstName} ${me.lastName}`) || me.displayName;
  const plan = getMyPlan();

  const save = async (key: string, fn: () => Promise<{ ok?: boolean; error?: string } | null>, done: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (r?.error) toast(t('socialErr'), 'error');
      else toast(done);
    } catch {
      toast(t('socialErr'), 'error');
    } finally {
      setBusy('');
    }
  };
  const setDetails = (patch: Partial<typeof me.details>, done: string, key: string) => {
    const details = { ...me.details, ...patch };
    for (const k of Object.keys(patch) as (keyof typeof details)[]) if (patch[k] === undefined) delete details[k];
    return save(key, () => social.updateProfile({ details }), done);
  };
  const pushOn = me.notifyLive && push === 'on';
  const togglePush = async (v: boolean) => {
    setBusy('push');
    try {
      if (v) {
        const r = await enablePush(social.savePush, state.settings.lang);
        setPush(r);
        if (r === 'on') {
          if (!me.notifyLive) await social.updateProfile({ notifyLive: true });
          toast(t('pushOnToast'));
        } else if (r === 'off') toast(t('pushDismissed'), 'warn');
      } else {
        await disablePush(social.disablePush);
        setPush('off');
        await social.updateProfile({ notifyLive: false });
        toast(t('notifyOffToast'));
      }
    } catch {
      toast(t('pushFailed'), 'error');
    } finally {
      setBusy('');
    }
  };
  const pushNote =
    push === 'install' ? <InstallGuide /> : push === 'unsupported' ? <p style={{ margin: 0, fontSize: 14, color: 'var(--tp-muted)' }} data-testid="push-unsupported">{t('pushUnsupported')}</p> : push === 'denied' ? <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--tp-warn, var(--tp-bad))' }} data-testid="push-denied">{t(isIOS() ? 'pushDeniedIos' : 'pushDenied')}</p> : null;
  const kids = fam?.children.length ?? 0;
  const setLang = (l: 'en' | 'fa') => {
    dispatch({ type: 'setLang', lang: l });
    try {
      const p = JSON.parse(localStorage.getItem('tennis-progress:prefs') ?? '{}');
      localStorage.setItem('tennis-progress:prefs', JSON.stringify({ ...p, lang: l }));
    } catch {
      /* private mode */
    }
    // The screens read the language when they load.
    setTimeout(() => window.location.reload(), 50);
  };
  const startDelete = () => {
    // The admin of a family with other parents chooses who looks after it first.
    if (fam?.admin && fam.parents.some((p) => !p.you)) navigate('settings-admin');
    else setSheet('delete');
  };

  return (
    <Screen testId="settings">
      <Top onBack={() => navigate('dashboard')} />
      <Title title={t('settingsTitle')} wrap={{ paddingTop: 16 }} />
      <div style={{ padding: '16px 24px 0' }}>
        <button
          type="button"
          onClick={() => navigate('settings-profile')}
          data-testid="settings-profile"
          style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 14, padding: 16, border: '2px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)', color: 'inherit', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' }}
        >
          {me.details.photo ? (
            <img src={me.details.photo} alt="" style={{ width: 64, height: 64, borderRadius: 999, objectFit: 'cover', flexShrink: 0 }} />
          ) : (
            <Avatar name={name} size={64} fontSize={28} bg="var(--tp-avatar)" color="var(--tp-ink)" />
          )}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontFamily: S.display, fontSize: 22, fontWeight: 800 }}>{name}</span>
            <span style={{ display: 'block', marginTop: 2, fontSize: 15, lineHeight: 1.35, color: 'var(--tp-muted)' }}>{L('Photo, name, email, password and more', 'عکس، نام، ایمیل، رمز و بیشتر')}</span>
          </span>
          <Icon d={P.next} size={20} sw={2.2} style={{ transform: isFa() ? 'scaleX(-1)' : undefined }} />
        </button>
      </div>

      {family && !self && fam && (
        <Group title={L('Family', 'خانواده')} testId="settings-family">
          <Row title={f('title')} sub={L('Children, parents and guardians', 'فرزندان، والدین و سرپرستان')} value={kids === 1 ? f('kids1') : f('kidsN', { n: kids })} onClick={() => navigate('family')} testId="settings-your-family" />
          {fam.admin && <Row title={f('invite')} onClick={() => navigate('family-invite')} testId="settings-invite-parent" />}
        </Group>
      )}
      {family && !self && fam === null && (
        <Group title={L('Family', 'خانواده')} testId="settings-family">
          <Row title={f('joinWithCode')} onClick={() => navigate('family-join')} testId="settings-join-family" />
        </Group>
      )}

      <Group title={L('Plan and billing', 'اشتراک و پرداخت')} testId="settings-plan">
        <Row title={L('Your plan', 'اشتراک شما')} value={planActive(plan) ? (plan!.plan === 'coach' ? L('Coach', 'مربی') : L('Family', 'خانواده')) : L('Free', 'رایگان')} onClick={() => toast(soon())} testId="settings-your-plan" />
        <Row title={L('Payment method', 'روش پرداخت')} onClick={() => toast(soon())} testId="settings-payment" />
        <Row title={L('Billing history', 'سوابق پرداخت')} onClick={() => toast(soon())} testId="settings-billing" />
      </Group>

      <Group title={t('settingsNotifications')} testId="settings-notifications">
        {!self && (
          <SwitchRow
            title={L('Push notifications', 'اعلان‌ها')}
            sub={family ? L('Coach updates, training plans and match results', 'خبرهای مربی، برنامهٔ تمرین و نتیجهٔ مسابقه') : L('Requests, sessions and match results', 'درخواست‌ها، جلسه‌ها و نتیجهٔ مسابقه')}
            checked={pushOn}
            disabled={busy !== '' || push === null || push === 'unsupported' || push === 'install' || push === 'denied'}
            onChange={(v) => void togglePush(v)}
            testId="settings-notify"
            note={pushNote}
          />
        )}
        {family && !self && (
          <SwitchRow
            title={f('familyActivity')}
            sub={L('When a parent joins or a profile changes', 'وقتی والدی می‌پیوندد یا پروفایلی تغییر می‌کند')}
            checked={me.details.familyActivity !== 'off'}
            disabled={busy !== ''}
            onChange={(v) => void setDetails({ familyActivity: v ? undefined : 'off' }, t('savedToast'), 'activity')}
            testId="settings-family-activity"
          />
        )}
        <SwitchRow
          title={L('Email updates', 'ایمیل‌های خبری')}
          sub={L('News and tips from 21GRAM Tennis', 'خبرها و نکته‌ها از 21GRAM Tennis')}
          checked={me.details.tips === 'yes'}
          disabled={busy !== ''}
          onChange={(v) => void setDetails({ tips: v ? 'yes' : undefined }, t('savedToast'), 'tips')}
          testId="settings-tips"
        />
      </Group>

      {family && (
        <Group title={t('settingsPrivacy')} testId="settings-privacy">
          <SwitchRow title={t(self ? 'discoverLabelSelf' : 'discoverLabel')} sub={t('discoverHint')} checked={me.discoverable} disabled={busy !== ''} onChange={(v) => void save('discover', () => social.updateProfile({ discoverable: v }), t('savedToast'))} testId="settings-discoverable" />
          {own && (
            <SwitchRow title={t('allowAi')} sub={t('allowAiHint')} checked={own.aiConsent === true} disabled={busy !== ''} onChange={(v) => void save('ai', () => social.updatePlayer({ aiConsent: v }), t(v ? 'aiAllowedToast' : 'aiStoppedToast'))} testId="settings-ai" />
          )}
        </Group>
      )}

      <Group title={L('Language', 'زبان')}>
        <Row title={L('App language', 'زبان برنامه')} value={isFa() ? 'فارسی' : 'English'} onClick={() => setSheet('language')} testId="settings-language" />
      </Group>

      <Group title={L('Help and legal', 'راهنما و قوانین')}>
        <Row title={L('Contact us', 'تماس با ما')} onClick={() => toast(soon())} testId="settings-contact" />
        <Row title={t('privacyTitle')} external onClick={() => setSheet('privacy')} testId="settings-privacy-notice" />
        <Row title={L('Terms of service', 'شرایط استفاده')} external onClick={() => toast(soon())} testId="settings-terms" />
        <Row title={L('Data deletion', 'حذف داده‌ها')} external onClick={() => setSheet('deletion')} testId="settings-data-deletion" />
      </Group>

      <Grow />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '40px 24px 28px' }}>
        {team && (
          <Outline onClick={() => team.signOut()} testId="settings-sign-out">
            {t('signOutBtn')}
          </Outline>
        )}
        {team && (
          <button type="button" onClick={startDelete} data-testid="settings-delete" style={{ minHeight: 48, padding: '0 12px', border: 0, background: 'transparent', color: 'var(--tp-bad)', fontFamily: 'inherit', fontSize: 16, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}>
            {L('Delete my account', 'حذف حساب من')}
          </button>
        )}
      </div>
      <BottomNav kind={family ? 'family' : 'coach'} active="dashboard" />

      {sheet === 'language' && (
        <Sheet title={L('App language', 'زبان برنامه')} onClose={() => setSheet('')} testId="language-sheet">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            {(
              [
                ['en', 'English', true],
                ['fa', 'فارسی', true],
                ['tr', 'Türkçe', false],
              ] as const
            ).map(([code, label, ready]) => (
              <button
                key={code}
                type="button"
                disabled={!ready}
                onClick={() => (code === lang() ? setSheet('') : setLang(code as 'en' | 'fa'))}
                data-testid={`lang-${code}`}
                style={{ ...rowBase, border: `2px solid ${code === lang() ? 'var(--tp-ink)' : 'var(--tp-field)'}`, borderRadius: 14, background: 'var(--tp-surface)', opacity: ready ? 1 : 0.6, cursor: ready ? 'pointer' : 'default' }}
              >
                <RowText title={label} sub={ready ? undefined : L('Coming soon', 'به‌زودی')} />
                {code === lang() && <Icon d={P.check} size={20} sw={3} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'privacy' && <PrivacyNoticeOverlay lang={lang()} onClose={() => setSheet('')} closeLabel={L('Close', 'بستن')} />}
      {sheet === 'deletion' && (
        <Sheet title={L('Data deletion', 'حذف داده‌ها')} onClose={() => setSheet('')} testId="deletion-sheet">
          <p style={{ ...S.lead, marginTop: 10 }}>
            {L(
              'You can delete your account and your data at any time, here in the app. Records your coach keeps about training together stay with the coach.',
              'هر زمان می‌توانید حساب و داده‌هایتان را همین‌جا در برنامه حذف کنید. سوابقی که مربی از تمرین‌های مشترک نگه می‌دارد نزد مربی می‌ماند.',
            )}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
            <button type="button" style={S.danger} onClick={() => (setSheet(''), startDelete())} data-testid="deletion-start">
              {L('Delete my account', 'حذف حساب من')}
            </button>
            <Outline onClick={() => setSheet('')}>{L('Close', 'بستن')}</Outline>
          </div>
        </Sheet>
      )}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet('')} />}
    </Screen>
  );
}

/** Deleting the account for good: type the word to confirm. */
function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { t } = useStore();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const word = t('deleteWord');
  const ok = typed.trim().toUpperCase() === word.toUpperCase();
  return (
    <Sheet title={t('deleteAccountTitle')} onClose={onClose} testId="delete-sheet">
      <p style={{ ...S.lead, marginTop: 10 }}>{t('deleteAccountText')}</p>
      <label htmlFor="delete-word" style={{ ...S.label, display: 'block', marginTop: 16 }}>
        {t('deleteAccountType', { word })}
      </label>
      <input id="delete-word" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" data-testid="delete-confirm-input" style={{ ...S.input52, marginTop: 8 }} />
      {err && <ErrorLine style={{ margin: '12px 0 0' }}>{err}</ErrorLine>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
        <button
          type="button"
          style={{ ...S.danger, opacity: ok && !busy ? 1 : 0.5 }}
          disabled={!ok || busy}
          data-testid="delete-account-confirm"
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await getTeam()!.deleteAccount();
              window.location.replace(`${window.location.pathname}#account-deleted`);
              window.location.reload();
            } catch (e) {
              const msg = e instanceof Error ? e.message : String(e);
              setErr(/last_admin/.test(msg) ? t('lastAdmin') : msg.slice(0, 200));
              setBusy(false);
            }
          }}
        >
          {busy ? '…' : t('deleteAccountBtn')}
        </button>
        <Outline onClick={onClose} testId="delete-cancel">
          {t('cancel')}
        </Outline>
      </div>
    </Sheet>
  );
}

/* ───────── Your profile ───────── */
function YourProfile() {
  const { toast } = useStore();
  const social = getSocial()!;
  const me = useMe();
  const team = getTeam();
  const fam = useFamily();
  const parentName = clean(me?.details.parentName ?? '');
  const family = me?.kind === 'family' && me.holder !== 'player';
  // A family account carries the first child's names; the parent's own name is parentName.
  const [first, setFirst] = useState(() => (family ? parentName.split(' ')[0] ?? '' : me?.firstName ?? ''));
  const [last, setLast] = useState(() => (family ? parentName.split(' ').slice(1).join(' ') : me?.lastName ?? ''));
  const [phone, setPhone] = useState(me?.details.phone ?? '');
  const [photo, setPhoto] = useState(me?.details.photo ?? '');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const name = clean(`${first} ${last}`) || me.displayName;
  const kids = fam ? nameList(lang(), fam.children.map((c) => firstName(c.name))) : '';
  const submit = async () => {
    const e: Record<string, string> = {};
    if (clean(first).length < 1 || clean(first).length > 40) e.first = L('Enter your first name.', 'نام خود را بنویسید.');
    if (clean(last).length < 1 || clean(last).length > 40) e.last = L('Enter your last name.', 'نام خانوادگی خود را بنویسید.');
    if (phone.trim() && !/^\+?[0-9 ()-]{6,24}$/.test(phone.trim())) e.phone = L('Enter a phone number with digits only, for example +90 532 000 00 00.', 'شماره را فقط با رقم بنویسید، مثلاً ‎+98 912 000 0000.');
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const details = { ...me.details };
    if (family) details.parentName = clean(`${first} ${last}`);
    if (phone.trim()) details.phone = phone.trim();
    else delete details.phone;
    if (photo) details.photo = photo;
    else delete details.photo;
    try {
      const r = await social.updateProfile(family ? { details } : { firstName: clean(first), lastName: clean(last), details });
      if (r?.ok === false || r?.error) throw new Error(r.error);
      if (family) void reloadFamily();
      toast(f('saved'));
      navigate('settings');
    } catch {
      toast(familyError(lang(), 'failed'), 'error');
    } finally {
      setBusy(false);
    }
  };
  const field = (id: string, label: string, value: string, set: (v: string) => void, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <div style={col8}>
      <label htmlFor={id} style={S.label}>
        {label}
      </label>
      <FieldErr id={`${id}-err`}>{errs[id]}</FieldErr>
      <input id={id} value={value} onChange={(e) => set(e.target.value)} aria-invalid={errs[id] ? true : undefined} data-testid={`profile-${id}`} style={inputStyle(!!errs[id])} {...extra} />
    </div>
  );
  return (
    <Screen testId="your-profile">
      <Top onBack={() => navigate('settings')} />
      <Title eyebrow={L('Settings', 'تنظیمات')} title={L('Your profile', 'پروفایل شما')} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px 24px 0' }}>
        {photo ? <img src={photo} alt="" style={{ width: 88, height: 88, borderRadius: 999, objectFit: 'cover' }} /> : <Avatar name={name} size={88} fontSize={38} bg="var(--tp-avatar)" color="var(--tp-ink)" />}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
          <label style={{ height: 44, display: 'inline-flex', alignItems: 'center', padding: '0 16px', border: '2px solid var(--tp-ink)', borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: 'pointer' }} data-testid="profile-photo">
            {photo ? L('Change photo', 'تغییر عکس') : L('Add photo', 'افزودن عکس')}
            <input
              type="file"
              accept="image/*"
              className="sr"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) shrink(file).then(setPhoto, () => toast(L('That picture could not be read.', 'این عکس خوانده نشد.'), 'error'));
              }}
            />
          </label>
          {fam?.admin && <span style={{ padding: '3px 10px', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)', fontSize: 13, fontWeight: 700 }}>{L('Family admin', 'مدیر خانواده')}</span>}
        </div>
      </div>
      <form
        style={{ ...formStyle, gap: 18 }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {field('first', f('firstName'), first, setFirst, { autoComplete: 'given-name', maxLength: 40 })}
        {field('last', f('lastName'), last, setLast, { autoComplete: 'family-name', maxLength: 40 })}
        <div style={col8}>
          <label htmlFor="profile-email" style={S.label}>
            {L('Email', 'ایمیل')}
          </label>
          <input id="profile-email" value={team?.myEmail ?? ''} readOnly dir="ltr" data-testid="profile-email" style={{ ...inputStyle(), color: 'var(--tp-muted)' }} aria-describedby="email-note" />
          <p id="email-note" style={{ margin: 0, fontSize: 14, color: 'var(--tp-muted)' }}>
            {L('To change your email, contact us.', 'برای تغییر ایمیل با ما تماس بگیرید.')}
          </p>
        </div>
        {field('phone', L('Phone (optional)', 'تلفن (اختیاری)'), phone, setPhone, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', dir: 'ltr', maxLength: 24 })}
        <button type="submit" hidden />
      </form>
      <Group title={L('Sign-in and security', 'ورود و امنیت')}>
        <Row title={L('Change password', 'تغییر رمز')} onClick={() => navigate('settings-password')} testId="settings-password" />
        <Row title={L('Two-step sign-in', 'ورود دومرحله‌ای')} value={L('Off', 'خاموش')} onClick={() => toast(soon())} testId="settings-2fa" />
      </Group>
      {family && fam && (
        <section>
          <h2 style={groupHead}>{L('Your role', 'نقش شما')}</h2>
          <p style={{ margin: '0 24px', padding: 16, border: '2px solid var(--tp-card-line)', borderRadius: 16, background: 'var(--tp-surface)', fontSize: 16, lineHeight: 1.5 }} data-testid="profile-role">
            {fam.admin
              ? L(`You set up ${kids}’s family, so you can invite and remove parents and guardians. `, `شما خانوادهٔ ${kids} را ساخته‌اید، پس می‌توانید والدین و سرپرستان را دعوت یا حذف کنید. `)
              : L(`You follow ${kids}’s tennis as a parent or guardian. `, `شما تنیس ${kids} را به‌عنوان والد یا سرپرست دنبال می‌کنید. `)}
            <a
              href="#family"
              onClick={(e) => {
                e.preventDefault();
                navigate('family');
              }}
              style={{ fontWeight: 700, color: 'inherit' }}
            >
              {L('Go to your family', 'رفتن به خانوادهٔ شما')}
            </a>
          </p>
        </section>
      )}
      <Grow />
      <Footer style={{ marginTop: 24 }}>
        <Primary disabled={busy} onClick={() => void submit()} testId="profile-save">
          {busy ? '…' : f('saveChanges')}
        </Primary>
      </Footer>
      <BottomNav kind={me.kind === 'family' ? 'family' : 'coach'} active="dashboard" />
    </Screen>
  );
}

/* ───────── Change password ───────── */
function ChangePassword() {
  const { t, toast } = useStore();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (pw.length < 8) return setErr(L('Your password needs at least 8 characters.', 'رمز باید دست‌کم ۸ نویسه باشد.'));
    setBusy(true);
    setErr('');
    try {
      await getTeam()!.changePassword(pw);
      toast(t('passwordChanged'));
      navigate('settings-profile');
    } catch (x) {
      setErr(x instanceof Error ? x.message.slice(0, 200) : String(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen testId="change-password">
      <Top onBack={() => navigate('settings-profile')} />
      <Title eyebrow={L('Your profile', 'پروفایل شما')} title={L('Change password', 'تغییر رمز')} lead={L('Choose a new password for signing in.', 'یک رمز تازه برای ورود انتخاب کنید.')} />
      <form
        style={formStyle}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <NewPassword id="new-password" value={pw} onChange={setPw} err={err} />
        <button type="submit" hidden />
      </form>
      <Grow />
      <Footer>
        <Primary disabled={busy} onClick={() => void submit()} testId="save-password">
          {busy ? '…' : L('Save new password', 'ذخیرهٔ رمز تازه')}
        </Primary>
      </Footer>
    </Screen>
  );
}

/* ───────── Choose a new admin first ───────── */
function ChangeAdmin({ fam }: { fam: FamilyInfo }) {
  const social = getSocial()!;
  const others = fam.parents.filter((p) => !p.you);
  const [pick, setPick] = useState(others[0]?.userId ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [deleting, setDeleting] = useState(false);
  const chosen = others.find((p) => p.userId === pick);
  const kids = nameList(lang(), fam.children.map((c) => firstName(c.name)));
  if (!fam.admin || !others.length) {
    return (
      <Screen testId="change-admin">
        <Top onBack={() => navigate('settings')} />
        <Title title={L('Delete my account', 'حذف حساب من')} />
        <DeleteSheet onClose={() => navigate('settings')} />
      </Screen>
    );
  }
  return (
    <Screen testId="change-admin">
      <Top onBack={() => navigate('settings')} />
      <Title
        eyebrow={L('Delete my account', 'حذف حساب من')}
        title={L('Choose a new admin first', 'اول یک مدیر تازه انتخاب کنید')}
        lead={L(`Someone needs to look after ${kids || 'your'}’s family. They’ll be able to invite and remove parents.`, `کسی باید از خانوادهٔ ${kids} مراقبت کند. او می‌تواند والدین را دعوت یا حذف کند.`)}
      />
      <fieldset style={{ margin: 0, padding: '16px 24px 0', border: 0 }}>
        <legend style={{ padding: 0, fontSize: 16, fontWeight: 700 }}>{L('New admin', 'مدیر تازه')}</legend>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
          {others.map((p) => (
            <label key={p.userId} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', border: `2px solid ${pick === p.userId ? 'var(--tp-field)' : 'var(--tp-card-line)'}`, borderRadius: 14, background: 'var(--tp-surface)', cursor: 'pointer' }}>
              <input type="radio" name="new-admin" checked={pick === p.userId} onChange={() => setPick(p.userId)} data-testid={`admin-${p.userId}`} style={{ width: 24, height: 24, margin: 0, accentColor: 'var(--tp-ink)' }} />
              <span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{p.name ?? f('someone')}</span>
                <span style={{ display: 'block', fontSize: 15, color: 'var(--tp-muted)' }}>{L('Parent', 'والد')}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p style={{ margin: '16px 24px 0', display: 'flex', gap: 8, fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
        <Icon d={P.info} size={18} sw={2.2} color="var(--tp-ink)" style={{ flexShrink: 0, marginTop: 1 }} />
        {L('Only parents and guardians in this family can be admin.', 'فقط والدین و سرپرستان این خانواده می‌توانند مدیر باشند.')}
      </p>
      {err && <ErrorLine style={{ margin: '16px 24px 0' }}>{err}</ErrorLine>}
      <Grow />
      <Footer>
        <Primary
          disabled={busy || !chosen}
          testId="admin-continue"
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              const r = await social.makeAdmin(pick);
              if (!r?.ok) throw new Error(r?.error);
              await reloadFamily();
              setDeleting(true);
            } catch (e) {
              setErr(familyError(lang(), e instanceof Error ? e.message : 'failed'));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '…' : L(`Make ${firstName(chosen?.name) || f('someone')} admin and continue`, `${firstName(chosen?.name) || f('someone')} را مدیر کن و ادامه بده`)}
        </Primary>
        <p style={{ margin: 0, textAlign: 'center' }}>
          <button type="button" onClick={() => navigate('settings')} data-testid="admin-cancel" style={{ ...S.textLink, fontSize: 17 }}>
            {f('cancel')}
          </button>
        </p>
      </Footer>
      <BottomNav kind="family" active="dashboard" />
      {deleting && <DeleteSheet onClose={() => navigate('settings')} />}
    </Screen>
  );
}

/* ───────── routes ───────── */
export function SettingsPage({ param }: { param: string }) {
  const fam = useFamily();
  let page: ReactNode;
  if (!getSocial()) page = null;
  else if (param === 'profile') page = <YourProfile />;
  else if (param === 'password') page = <ChangePassword />;
  else if (param === 'admin') page = fam === undefined ? null : fam ? <ChangeAdmin fam={fam} /> : <SettingsHome />;
  else page = <SettingsHome />;
  return <Fragment key={param}>{page}</Fragment>;
}
