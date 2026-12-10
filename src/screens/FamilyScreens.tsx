/**
 * The family screens, copied from the design canvas (rows "Invite", "Other parent", "Admin parent",
 * "Child access / remove" and "Notifications"): your family, a child's profile and its sections, a
 * parent's details and the children they follow, inviting a parent, notifications, joining.
 * Data: supabase/family.sql and family-2.sql through lib/social. Nothing is ever deleted.
 *
 * Routes: #family, #family-add, #family-child-<id>, #family-edit-<about|game|rank|pro>-<id>,
 * #family-parent-<uid>, #family-invite, #family-join, #family-joined, #family-notices, #join-<token>.
 */
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import {
  familyEventsChanged,
  getFamilyEvents,
  getSocial,
  loadFamilyEvents,
  type CoachPlan,
  type CoachRequest,
  type FamilyEvent,
  type FamilyInfo,
  type InviteInfo,
  type PlayerPatch,
} from '../lib/social';
import { familyError, familyText, firstName, nameList, type FamilyKey } from '../lib/familyText';
import { formatDate } from '../lib/i18n';
import { reloadFamily, useFamily } from '../pages/Family';
import { emptyPlayer, fromPlayer, handPatch, pendingFiles, sectionPatch, toDetails, birthDate, type PlayerAnswers } from '../lib/signupDraft';
import { Signup, type EditMode } from './Signup';
import { S, Screen, Top, Title, Grow, Footer, Primary, Lime, Outline, Icon, P, ErrorLine, Avatar, Sheet, Dots, Brand, BottomNav, isFa } from './kit';

const lang = () => (isFa() ? 'fa' : 'en');
const L = (en: string, fa: string) => (isFa() ? fa : en);

/* ───────── words not in familyText ───────── */
const W = {
  profile: () => L('Profile', 'پروفایل'),
  familyLead: () => L('Your children, and the people who can see their training, matches and progress.', 'فرزندانتان، و کسانی که تمرین، مسابقه‌ها و پیشرفتشان را می‌بینند.'),
  editProfileOf: (n: string) => L(`Edit ${n}'s profile`, `ویرایش پروفایل ${n}`),
  editParent: (n: string) => L(`Edit ${n}`, `ویرایش ${n}`),
  basics: () => L('Basics', 'اطلاعات پایه'),
  basicsSub: () => L('Name and date of birth', 'نام و تاریخ تولد'),
  game: () => L('Game', 'بازی'),
  gameSub: () => L('Height, weight, hand, backhand', 'قد، وزن، دست، بک‌هند'),
  rankings: () => L('Rankings', 'رنکینگ'),
  rankingsSub: () => L('UTR, ITF, Tennis Europe, parents’ height', 'UTR، ITF، تنیس اروپا، قد والدین'),
  pro: () => L('Pro', 'حرفه‌ای'),
  proSub: () => L('ATP/WTA, VO2 max, sports test', 'ATP/WTA، VO2 max، تست ورزشی'),
  coaches: () => L('Coaches', 'مربی‌ها'),
  pending: () => L('Pending', 'در انتظار'),
  noCoach: () => L('No coach yet. Find one', 'هنوز مربی ندارد. پیدا کنید'),
  sections: () => L('Profile sections', 'بخش‌های پروفایل'),
  removeFromFamily: (n: string) => L(`Remove ${n} from your family`, `حذف ${n} از خانواده`),
  removeChildLead: (n: string) => L(`You’ll stop seeing ${n}’s training, matches and progress.`, `دیگر تمرین، مسابقه‌ها و پیشرفت ${n} را نمی‌بینید.`),
  removeChildKeep: (n: string) => L(`${n}’s records stay with the coach. Nothing is deleted.`, `سوابق ${n} نزد مربی می‌ماند. چیزی پاک نمی‌شود.`),
  removeChildOthers: () => L('Every parent and guardian in your family stops seeing them too.', 'همهٔ والدین و سرپرستان خانواده هم دیگر او را نمی‌بینند.'),
  details: () => L('Details', 'جزئیات'),
  email: () => L('Email', 'ایمیل'),
  role: () => L('Role', 'نقش'),
  joined: () => L('Joined', 'تاریخ پیوستن'),
  invitedBy: () => L('Invited by', 'دعوت‌کننده'),
  parent: () => L('Parent', 'والد'),
  admin: () => L('Parent · Admin', 'والد · مدیر'),
  canFollow: () => L('Children they can follow', 'فرزندانی که می‌توانند دنبال کنند'),
  pickOne: () => L('Choose at least one child.', 'دست‌کم یک فرزند را انتخاب کنید.'),
  onlyYouRemove: () => L('You set up this family, so only you can remove a parent.', 'شما این خانواده را ساخته‌اید، پس فقط شما می‌توانید والدی را حذف کنید.'),
  onlyAdminRemove: () => L('You’re the family admin, so only you can remove a parent.', 'شما مدیر خانواده هستید، پس فقط شما می‌توانید والدی را حذف کنید.'),
  removeParentLead: (n: string, kids: string) => L(`${n} will lose access to ${kids} straight away. We’ll let them know.`, `${n} بی‌درنگ دسترسی به ${kids} را از دست می‌دهد. به او خبر می‌دهیم.`),
  yourFamily: () => L('Your family', 'خانوادهٔ شما'),
  chooseLead: () => L('Choose which children they can follow. You can change this or remove them at any time.', 'انتخاب کنید کدام فرزندان را دنبال کنند. هر زمان می‌توانید این را تغییر دهید یا آن‌ها را حذف کنید.'),
  expires7: () => L('Works once. Expires in 7 days.', 'یک‌بار کار می‌کند. پس از ۷ روز منقضی می‌شود.'),
  expiresOn: (d: string) => L(`Works once. Expires ${d}.`, `یک‌بار کار می‌کند. تا ${d} معتبر است.`),
  trustAll: () => L('Only send this to a parent or guardian you trust with your children’s information.', 'این را فقط برای والد یا سرپرستی بفرستید که به او در مورد اطلاعات فرزندانتان اعتماد دارید.'),
  copyMsg: () => L('Copy message', 'کپی پیام'),
  copied: () => L('Copied', 'کپی شد'),
  notifEmpty: () => L('Nothing new yet. You’ll see here when someone joins your family, a child is added, or a coach answers.', 'هنوز خبری نیست. وقتی کسی به خانواده بپیوندد، فرزندی اضافه شود یا مربی پاسخ دهد، اینجا می‌بینید.'),
  unread: () => L('Unread', 'خوانده نشده'),
  review: () => L('Review', 'بررسی'),
  notKnown: () => L('Not someone you know? Review', 'او را نمی‌شناسید؟ بررسی'),
  inviteCode: () => L('Invite code', 'کد دعوت'),
  codeGone: () => L('This invite was already used, or it expired.', 'این دعوت قبلاً استفاده شده یا منقضی شده است.'),
  codeGoneNote: () => L('Codes work once and only for 7 days.', 'کدها یک‌بار و فقط تا ۷ روز کار می‌کنند.'),
  askNew: () => L('Ask the person who invited you to send a new one. They can do it in {path}.', 'از کسی که شما را دعوت کرده بخواهید یک دعوت تازه بفرستد. او می‌تواند این کار را در {path} انجام دهد.'),
  askPath: () => L('Profile → Family → Invite a parent', 'پروفایل ← خانواده ← دعوت از والد'),
  enterNew: () => L('Enter a new code', 'وارد کردن کد تازه'),
  someoneAdded: (n: string) => L(`${n} added you as a parent or guardian. Follow both children’s tennis in one place.`, `${n} شما را به‌عنوان والد یا سرپرست اضافه کرده است. تنیس هر دو فرزند را یک‌جا دنبال کنید.`),
  b1Many: () => L('See their training plans', 'برنامهٔ تمرینی آن‌ها را ببینید'),
  b3Many: () => L('Get updates from their coaches', 'از مربی‌هایشان خبر بگیرید'),
  joinedText: (admin: string, kids: string) => L(`${admin} will see that you joined. You can now follow ${kids}’s training and matches.`, `${admin} می‌بیند که شما پیوستید. اکنون می‌توانید تمرین و مسابقه‌های ${kids} را دنبال کنید.`),
  savedChild: (n: string) => L(`${n}’s profile is saved.`, `پروفایل ${n} ذخیره شد.`),
  fileFailed: () => L('The test results file didn’t upload. Try again from Pro.', 'فایل نتیجهٔ تست بارگذاری نشد. از بخش حرفه‌ای دوباره امتحان کنید.'),
  addChildMore: () => L('Add another child', 'افزودن فرزند دیگر'),
};

/* ───────── pieces copied from the design ───────── */
const PENCIL = (
  <>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
    <path d="M13.5 6.5l4 4" />
  </>
);
const SHARE = (
  <>
    <path d="M12 15V3M7 8l5-5 5 5" />
    <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </>
);
const CLOCK = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>
);
const h2: CSSProperties = { margin: '24px 24px 10px', fontSize: 16, fontWeight: 700 };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: '0 24px', display: 'flex', flexDirection: 'column', gap: 10 };
const editBtn: CSSProperties = { width: 48, height: 48, flexShrink: 0, boxSizing: 'border-box', display: 'grid', placeItems: 'center', borderRadius: 12, border: '2px solid var(--tp-ink)', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 };
const dashed: CSSProperties = { width: '100%', height: 56, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14, border: '2px dashed var(--tp-ink)', background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 17, fontWeight: 700, cursor: 'pointer' };
const redLink: CSSProperties = { minHeight: 48, padding: '0 12px', border: 0, background: 'transparent', color: 'var(--tp-bad)', fontFamily: 'inherit', fontSize: 16, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' };

/** A family screen: the design's frame with the bottom bar. */
function FamScreen({ testId, children, nav = true }: { testId: string; children: ReactNode; nav?: boolean }) {
  return (
    <Screen testId={testId}>
      {children}
      {nav && <BottomNav kind="family" active="dashboard" />}
    </Screen>
  );
}

/** Avatar and eyebrow beside a name, as at the top of a child's or a parent's profile. */
function NameHead({ name, eyebrow, child }: { name: string; eyebrow: string; child?: boolean }) {
  return (
    <div style={{ padding: '20px 24px 4px', display: 'flex', alignItems: 'center', gap: 14 }}>
      <Avatar name={name} size={56} fontSize={26} bg={child ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={child ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>{eyebrow}</p>
        <h1 style={{ ...S.h1, fontSize: 32 }}>{name}</h1>
      </div>
    </div>
  );
}

function PersonRow({ name, sub, child, onEdit, editLabel, testId }: { name: string; sub?: string; child?: boolean; onEdit?: () => void; editLabel?: string; testId: string }) {
  // A child you can edit has the dark field border; a read-only row (another parent's view) the light one.
  const box: CSSProperties = child && onEdit
    ? { display: 'flex', alignItems: 'center', gap: 12, paddingTop: 12, paddingInlineEnd: 12, paddingBottom: 12, paddingInlineStart: 16, border: '2px solid var(--tp-field)', borderRadius: 16, background: 'var(--tp-surface)' }
    : { display: 'flex', alignItems: 'center', gap: 12, padding: 14, border: '2px solid var(--tp-card-line)', borderRadius: 14, background: 'var(--tp-surface)' };
  return (
    <li style={box} data-testid={testId}>
      <Avatar name={name} size={44} fontSize={20} bg={child ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={child ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: child && onEdit ? 18 : 17, fontWeight: 700 }}>{name}</p>
        {sub && <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--tp-muted)' }}>{sub}</p>}
      </div>
      {onEdit && (
        <button type="button" aria-label={editLabel} onClick={onEdit} style={editBtn} data-testid={`${testId}-edit`}>
          <Icon d={PENCIL} size={22} sw={2.2} />
        </button>
      )}
    </li>
  );
}

function ChildChecks({ fam, value, onChange, legendStyle }: { fam: FamilyInfo; value: string[]; onChange: (ids: string[]) => void; legendStyle?: CSSProperties }) {
  return (
    <fieldset style={{ margin: 0, padding: 0, border: 0 }} data-testid="child-checks">
      <legend style={{ padding: 0, margin: '0 0 10px', fontSize: 16, fontWeight: 700, ...legendStyle }}>{W.canFollow()}</legend>
      <div style={{ clear: 'both', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {fam.children.map((c) => (
          <label key={c.id} style={{ minHeight: 60, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', border: '2px solid var(--tp-field)', borderRadius: 14, background: 'var(--tp-surface)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={value.includes(c.id)}
              onChange={(e) => onChange(e.target.checked ? fam.children.filter((x) => x.id === c.id || value.includes(x.id)).map((x) => x.id) : value.filter((x) => x !== c.id))}
              data-testid={`follow-${c.id}`}
              style={{ width: 24, height: 24, margin: 0, accentColor: 'var(--tp-ink)' }}
            />
            <Avatar name={c.name} size={36} fontSize={17} />
            <span style={{ fontSize: 18, fontWeight: 700 }}>{c.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Runs one family change: busy flag, error message, then what comes next. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<{ ok?: boolean; error?: string } | null>, done: () => void, context?: 'child') => {
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      if (r?.ok) {
        await reloadFamily();
        void loadFamilyEvents();
        done();
      } else setError(familyError(lang(), r?.error, context));
    } catch {
      setError(familyError(lang(), 'failed'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

const f = (k: FamilyKey, v?: Record<string, string | number>) => familyText(lang())(k, v);
const clean = (v: string) => v.replace(/\s+/g, ' ').trim();
const kidNames = (fam: FamilyInfo, ids?: string[] | null) => nameList(lang(), fam.children.filter((c) => !ids || ids.includes(c.id)).map((c) => firstName(c.name)));

/* ───────── your family ───────── */
/** A parent whose account carries their child's name has no name of their own yet: ask for it. */
function YourName({ fam }: { fam: FamilyInfo }) {
  const social = getSocial()!;
  const [name, setName] = useState('');
  const { busy, error, run } = useRun();
  if (fam.parents.find((p) => p.you)?.name) return null;
  const ok = clean(name).length >= 2 && clean(name).length <= 80;
  return (
    <form
      style={{ margin: '20px 24px 0', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, border: '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}
      data-testid="your-name"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) void run(() => social.updateProfile({ details: { ...social.me.details, parentName: clean(name) } }), () => undefined);
      }}
    >
      <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{f('yourNameTitle')}</p>
      <p style={{ margin: 0, fontSize: 15, color: 'var(--tp-muted)' }}>{f('yourNameText')}</p>
      <label htmlFor="parent-name" style={S.label}>
        {f('yourNameLabel')}
      </label>
      <input id="parent-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" style={S.input52} />
      {error && <ErrorLine style={{ margin: 0 }}>{error}</ErrorLine>}
      <Primary type="submit" disabled={!ok || busy} testId="your-name-save">
        {busy ? '…' : f('yourNameSave')}
      </Primary>
    </form>
  );
}

function Overview({ fam }: { fam: FamilyInfo }) {
  const social = getSocial()!;
  const { toast } = useStore();
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useRun();
  const admin = fam.parents.find((p) => p.role === 'admin');
  return (
    <FamScreen testId="family-page">
      <Top onBack={() => navigate('settings')} />
      <Title eyebrow={W.profile()} title={f('title')} lead={fam.admin ? W.familyLead() : f('subMember', { admin: firstName(admin?.name) || f('someone') })} />
      <YourName fam={fam} />
      <h2 style={h2}>{f('children')}</h2>
      {fam.children.length === 0 && <p style={{ margin: '0 24px 10px', fontSize: 16, color: 'var(--tp-muted)' }}>{f('noChildren')}</p>}
      <ul aria-label={f('children')} style={list} data-testid="family-children">
        {fam.children.map((c) => (
          <PersonRow
            key={c.id}
            name={c.name}
            child
            onEdit={fam.admin ? () => navigate(`family-child-${c.id}`) : undefined}
            editLabel={W.editProfileOf(c.name)}
            testId={`family-child-${c.id}`}
          />
        ))}
      </ul>
      {fam.admin && (
        <div style={{ padding: '12px 24px 0' }}>
          <button type="button" style={dashed} onClick={() => navigate('family-add')} data-testid="family-add-child">
            <Icon d={P.plus} size={20} sw={2.6} />
            {f('addChild')}
          </button>
        </div>
      )}
      <h2 style={{ ...h2, marginTop: 28 }}>{f('parents')}</h2>
      <ul aria-label={f('parents')} style={list} data-testid="family-parents">
        {fam.parents.map((p) => (
          <PersonRow
            key={p.userId}
            name={`${p.name ?? f('someone')}${p.you ? ` ${f('you')}` : ''}`}
            sub={p.role === 'admin' ? W.admin() : W.parent()}
            onEdit={fam.admin && !p.you ? () => navigate(`family-parent-${p.userId}`) : undefined}
            editLabel={W.editParent(p.name ?? f('someone'))}
            testId={`family-parent-${p.you ? 'you' : p.userId}`}
          />
        ))}
      </ul>
      {fam.admin && (
        <div style={{ padding: '12px 24px 28px' }}>
          <button type="button" style={dashed} onClick={() => navigate('family-invite')} data-testid="family-invite">
            <Icon d={P.plus} size={20} sw={2.6} />
            {f('invite')}
          </button>
        </div>
      )}
      <Grow />
      {!fam.admin && (
        <div style={{ padding: '16px 24px 28px', textAlign: 'center' }}>
          <button type="button" style={redLink} onClick={() => setLeaving(true)} data-testid="family-leave">
            {f('leave')}
          </button>
        </div>
      )}
      {leaving && (
        <Sheet title={f('leaveTitle')} onClose={() => setLeaving(false)} testId="family-leave-confirm">
          <p style={{ ...S.lead, marginTop: 10 }}>{f('leaveText', { children: kidNames(fam) || f('children').toLowerCase() })}</p>
          {error && <ErrorLine style={{ margin: '14px 0 0' }}>{error}</ErrorLine>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
            <button
              type="button"
              style={S.danger}
              disabled={busy}
              data-testid="confirm-yes"
              onClick={() =>
                void run(() => social.leave(), () => {
                  toast(f('left'));
                  navigate('dashboard');
                })
              }
            >
              {busy ? '…' : f('leaveBtn')}
            </button>
            <Outline onClick={() => setLeaving(false)} testId="confirm-no">
              {f('cancel')}
            </Outline>
          </div>
        </Sheet>
      )}
    </FamScreen>
  );
}

/* ───────── a child's profile ───────── */
function ChildHub({ fam, id }: { fam: FamilyInfo; id: string }) {
  const social = getSocial()!;
  const { toast } = useStore();
  const child = fam.children.find((c) => c.id === id);
  const [plans, setPlans] = useState<CoachPlan[] | null>(null);
  const [pending, setPending] = useState<CoachRequest[]>([]);
  const [removing, setRemoving] = useState(false);
  const { busy, error, run } = useRun();
  useEffect(() => {
    let live = true;
    social
      .coaching()
      .then((o) => {
        if (!live) return;
        setPlans((o?.plans ?? []).filter((p) => p.playerId === id));
        // Requests still waiting for the coach show as "Mert Aydın · Pending" (design ChildEditPending).
        setPending(o?.side === 'family' ? o.requests.filter((r) => r.playerId === id && r.kind === 'new' && (r.status === 'pending' || r.status === 'countered')) : []);
      })
      .catch(() => live && setPlans([]));
    return () => {
      live = false;
    };
  }, [social, id]);
  if (!child) return <Gone />;
  const name = firstName(child.name);
  const rows: { key: string; title: string; sub: string; to: string }[] = [
    { key: 'about', title: W.basics(), sub: W.basicsSub(), to: `family-edit-about-${id}` },
    { key: 'game', title: W.game(), sub: W.gameSub(), to: `family-edit-game-${id}` },
    { key: 'rank', title: W.rankings(), sub: W.rankingsSub(), to: `family-edit-rank-${id}` },
    { key: 'pro', title: W.pro(), sub: W.proSub(), to: `family-edit-pro-${id}` },
    {
      key: 'coaches',
      title: W.coaches(),
      sub: plans === null ? '…' : plans.length || pending.length ? [...plans.map((p) => p.coach.name), ...pending.map((r) => `${r.coach.name} · ${W.pending()}`)].join(', ') : W.noCoach(),
      to: plans?.length === 1 && !pending.length ? `coaches-plan-${plans[0].id}` : !plans?.length && pending.length === 1 ? `coaches-req-${pending[0].id}` : plans?.length || pending.length ? 'coaches' : 'coaches-find',
    },
  ];
  return (
    <FamScreen testId="family-child">
      <Top onBack={() => navigate('family')} />
      <NameHead name={child.name} eyebrow={f('editEyebrow')} child />
      <nav aria-label={W.sections()} style={{ padding: '20px 24px 0' }}>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => navigate(r.to)}
                data-testid={`child-section-${r.key}`}
                style={{ width: '100%', minHeight: 64, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', border: '2px solid var(--tp-field)', borderRadius: 14, background: 'var(--tp-surface)', color: 'inherit', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{r.title}</span>
                  <span style={{ display: 'block', marginTop: 2, fontSize: 15, color: 'var(--tp-muted)' }}>{r.sub}</span>
                </span>
                <Icon d={P.next} size={20} sw={2.4} style={{ transform: isFa() ? 'scaleX(-1)' : undefined }} />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <Grow />
      {fam.admin && (
        <div style={{ padding: '16px 24px 28px', textAlign: 'center' }}>
          <button type="button" style={redLink} onClick={() => setRemoving(true)} data-testid="child-remove">
            {W.removeFromFamily(name)}
          </button>
        </div>
      )}
      {removing && (
        <Sheet title={f('removeChildTitle', { name })} onClose={() => setRemoving(false)} testId="family-remove-child">
          <p style={{ ...S.lead, marginTop: 10 }}>{W.removeChildLead(name)}</p>
          <Dots items={[W.removeChildOthers(), W.removeChildKeep(name)]} />
          {error && <ErrorLine style={{ margin: '14px 0 0' }}>{error}</ErrorLine>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
            <button
              type="button"
              style={S.danger}
              disabled={busy}
              data-testid="confirm-yes"
              onClick={() =>
                void run(() => social.removeChild(id), () => {
                  toast(f('removedChild', { name }));
                  navigate('family');
                })
              }
            >
              {busy ? '…' : f('removeChildBtn', { name })}
            </button>
            <Outline onClick={() => setRemoving(false)} testId="confirm-no">
              {f('cancel')}
            </Outline>
          </div>
        </Sheet>
      )}
    </FamScreen>
  );
}

/** Uploads the test-results file picked on the Pro screen, if any. */
async function uploadPicked(player: string, p: PlayerAnswers): Promise<string | null> {
  const file = pendingFiles.get(0);
  if (!file || !p.fileName || !p.health) return null;
  const ok = await getSocial()!.uploadTestResult(player, file).catch(() => false);
  if (!ok) return W.fileFailed();
  pendingFiles.delete(0);
  return null;
}

/** One section of a child's answers, on the sign-up screen it was first answered on. */
function EditSection({ fam, section, id }: { fam: FamilyInfo; section: EditMode['section']; id: string }) {
  const { state, toast } = useStore();
  const social = getSocial()!;
  const child = fam.children.find((c) => c.id === id);
  const doc = state.players.find((x) => x.id === id);
  if (!child) return <Gone />;
  const start = fromPlayer({ ...(doc ?? {}), name: child.name, birthYear: doc?.birthYear ?? child.birthYear });
  const onSave = async (p: PlayerAnswers): Promise<string | null> => {
    const fail = (r: { ok?: boolean; error?: string } | null) => (r?.ok ? null : familyError(lang(), r?.error));
    if (section === 'about' || section === 'game') {
      const patch: PlayerPatch = section === 'about' ? { name: `${clean(p.first)} ${clean(p.last)}` } : handPatch(p);
      if (section === 'about' && patch.name === child.name) delete patch.name;
      if (Object.keys(patch).length) {
        const e = fail(await social.updateChild(id, patch));
        if (e) return e;
      }
    }
    const e = fail(await social.updatePlayerDetails(id, sectionPatch(p, section)));
    if (e) return e;
    if (section === 'pro') {
      const up = await uploadPicked(id, p);
      if (up) return up;
    }
    await reloadFamily();
    toast(W.savedChild(firstName(child.name)));
    navigate(`family-child-${id}`);
    return null;
  };
  return <Signup key={`${section}-${id}`} edit={{ mode: 'edit', section, child: true, player: start, onSave, onBack: () => navigate(`family-child-${id}`) }} />;
}

/** A new child: the same four screens as at sign-up. */
function AddChild({ fam }: { fam: FamilyInfo }) {
  const { toast } = useStore();
  const social = getSocial()!;
  if (!fam.admin) return <Gone />;
  const start: PlayerAnswers = { ...emptyPlayer(), last: fam.children[0]?.name.split(' ').slice(1).join(' ') ?? '' };
  const onSave = async (p: PlayerAnswers): Promise<string | null> => {
    const bd = birthDate(p);
    const r = await social.addChild(clean(p.first), clean(p.last), bd ? Number(bd.slice(0, 4)) : null);
    if (!r?.ok || !r.id) return familyError(lang(), r?.error, 'child');
    const hp = handPatch(p);
    if (Object.keys(hp).length) await social.updateChild(r.id, hp);
    const det = toDetails(p);
    if (Object.keys(det).length) await social.updatePlayerDetails(r.id, det);
    const up = await uploadPicked(r.id, p);
    await reloadFamily();
    void loadFamilyEvents();
    toast(up ?? f('added', { name: clean(p.first) }), up ? 'error' : undefined);
    navigate('family');
    return null;
  };
  return <Signup key="add" edit={{ mode: 'add', section: 'about', child: true, player: start, onSave, onBack: () => navigate('family') }} />;
}

/* ───────── a parent or guardian (admin) ───────── */
function ParentDetail({ fam, userId }: { fam: FamilyInfo; userId: string }) {
  const social = getSocial()!;
  const { toast } = useStore();
  const p = fam.parents.find((x) => x.userId === userId);
  const [kids, setKids] = useState<string[]>(() => (p?.children ? p.children : fam.children.map((c) => c.id)));
  const [removing, setRemoving] = useState(false);
  const save = useRun();
  const remove = useRun();
  if (!p || p.you || !fam.admin) return <Gone />;
  const name = firstName(p.name) || f('someone');
  const me = fam.parents.find((x) => x.you);
  const all = kids.length === fam.children.length;
  const iSetUp = !!me && fam.parents.every((x) => x.joinedAt >= me.joinedAt);
  const rows: [string, string][] = [
    [W.email(), p.email ?? '—'],
    [W.role(), p.role === 'admin' ? W.admin() : W.parent()],
    [W.joined(), formatDate(lang(), p.joinedAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })],
    ...(p.invitedBy ? ([[W.invitedBy(), p.invitedBy === me?.name ? `${p.invitedBy} ${f('you')}` : p.invitedBy]] as [string, string][]) : []),
  ];
  return (
    <FamScreen testId="family-parent">
      <Top onBack={() => navigate('family')} />
      <NameHead name={p.name ?? f('someone')} eyebrow={f('parentEyebrow')} />
      <section aria-labelledby="info-h" style={{ padding: '20px 24px 0' }}>
        <h2 id="info-h" style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>
          {W.details()}
        </h2>
        <dl style={{ margin: 0, border: '2px solid var(--tp-card-line)', borderRadius: 14, background: 'var(--tp-surface)', overflow: 'hidden' }} data-testid="parent-details">
          {rows.map(([k, v], i) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderTop: i ? '1px solid var(--tp-line)' : 0 }}>
              <dt style={{ fontSize: 15, color: 'var(--tp-muted)' }}>{k}</dt>
              <dd style={{ margin: 0, fontSize: 16, fontWeight: 700, textAlign: 'end', overflowWrap: 'anywhere' }}>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      {fam.children.length > 0 && (
        <div style={{ padding: '24px 24px 0' }}>
          <ChildChecks fam={fam} value={kids} onChange={setKids} />
          {kids.length === 0 && <ErrorLine style={{ margin: '12px 0 0' }}>{W.pickOne()}</ErrorLine>}
          {save.error && <ErrorLine style={{ margin: '12px 0 0' }}>{save.error}</ErrorLine>}
          <div style={{ paddingTop: 16 }}>
            <Primary
              disabled={save.busy || kids.length === 0}
              testId="parent-save"
              onClick={() =>
                void save.run(() => social.setParentChildren(userId, all ? null : kids), () => {
                  toast(f('saved'));
                  navigate('family');
                })
              }
            >
              {save.busy ? '…' : f('saveChanges')}
            </Primary>
          </div>
        </div>
      )}
      <Grow />
      <div style={{ padding: '16px 24px 28px', textAlign: 'center' }}>
        <p style={{ margin: '0 0 4px', fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>{iSetUp ? W.onlyYouRemove() : W.onlyAdminRemove()}</p>
        <button type="button" style={redLink} onClick={() => setRemoving(true)} data-testid="parent-remove">
          {W.removeFromFamily(name)}
        </button>
      </div>
      {removing && (
        <Sheet title={f('removeParentTitle', { name })} onClose={() => setRemoving(false)} testId="family-remove-parent">
          <p style={{ ...S.lead, marginTop: 10 }}>{W.removeParentLead(name, kidNames(fam, p.children) || f('children').toLowerCase())}</p>
          {remove.error && <ErrorLine style={{ margin: '14px 0 0' }}>{remove.error}</ErrorLine>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
            <button
              type="button"
              style={S.danger}
              disabled={remove.busy}
              data-testid="confirm-yes"
              onClick={() =>
                void remove.run(() => social.removeParent(userId), () => {
                  toast(f('removedParent', { name }));
                  navigate('family');
                })
              }
            >
              {remove.busy ? '…' : f('removeParent', { name })}
            </button>
            <Outline onClick={() => setRemoving(false)} testId="confirm-no">
              {f('cancel')}
            </Outline>
          </div>
        </Sheet>
      )}
    </FamScreen>
  );
}

/* ───────── inviting a parent or guardian ───────── */
function Invite({ fam }: { fam: FamilyInfo }) {
  const social = getSocial()!;
  const { toast } = useStore();
  const { busy, error, setError, run } = useRun();
  const [copied, setCopied] = useState(false);
  const inv = fam.invite;
  const many = fam.children.length > 1;
  const kids = inv?.children ?? fam.children.map((c) => c.id);
  // The page always shows a code: one is made when there is none.
  useEffect(() => {
    if (fam.admin && !inv && !busy) void run(() => social.newInvite(null), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fam.admin, inv?.code]);
  if (!fam.admin) return <Gone />;
  const me = fam.parents.find((p) => p.you);
  const names = kidNames(fam, inv?.children);
  const link = inv ? `${window.location.origin}${window.location.pathname}#join-${inv.token}` : '';
  const message = inv ? f('message', { inviter: firstName(me?.name) || f('someone'), children: names || f('children').toLowerCase(), link, code: inv.code }) : '';
  const choose = (ids: string[]) => {
    if (!ids.length) return setError(W.pickOne());
    setCopied(false);
    // A new code for the children chosen; the old one stops working.
    void run(() => social.newInvite(ids.length === fam.children.length ? null : ids), () => undefined);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      toast(familyError(lang(), 'failed'), 'error');
    }
  };
  const days = inv ? Math.round((Date.parse(inv.expiresAt) - Date.now()) / 86400e3) : 7;
  return (
    <FamScreen testId="family-invite-page">
      <Top onBack={() => navigate('family')} />
      <Title
        eyebrow={many ? W.yourFamily() : names ? f('familyOf', { children: names }) : W.yourFamily()}
        title={f('invite')}
        lead={many ? W.chooseLead() : names ? f('inviteSub', { children: names }) : undefined}
      />
      <YourName fam={fam} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '20px 24px 24px' }}>
        {many && <ChildChecks fam={fam} value={kids} onChange={choose} />}
        <section aria-labelledby="code-label" style={{ padding: 18, border: '2px solid var(--tp-ink)', borderRadius: 16, background: 'var(--tp-surface)' }}>
          <p id="code-label" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' }}>
            {f('codeLabel')}
          </p>
          <p dir="ltr" style={{ margin: '6px 0 0', fontSize: 36, fontWeight: 700, letterSpacing: '0.2em', textAlign: isFa() ? 'right' : 'left' }} data-testid="invite-code">
            {inv?.code ?? '······'}
          </p>
          <p style={{ margin: '6px 0 0', display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: 'var(--tp-muted)' }}>
            <Icon d={CLOCK} size={16} sw={2.4} />
            {days >= 7 ? W.expires7() : inv ? W.expiresOn(formatDate(lang(), inv.expiresAt.slice(0, 10), { day: 'numeric', month: 'long' })) : W.expires7()}
          </p>
        </section>
        <section aria-labelledby="msg-label" style={{ padding: 16, borderRadius: 16, background: 'var(--tp-chip)' }}>
          <p id="msg-label" style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700 }}>
            {f('msgLabel')}
          </p>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }} data-testid="invite-message">
            {message || '…'}
          </p>
        </section>
        <p style={{ margin: 0, display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' }}>
          <Icon d={P.lock} size={18} sw={2.2} color="var(--tp-ink)" style={{ flexShrink: 0, marginTop: 1 }} />
          {many || !names ? W.trustAll() : f('trust', { children: names })}
        </p>
        {error && <ErrorLine style={{ margin: 0 }}>{error}</ErrorLine>}
      </div>
      <Grow />
      <Footer style={{ position: 'static', paddingBottom: 20 }}>
        <Primary
          disabled={!inv || busy}
          testId="invite-share"
          onClick={() => {
            // Phones open the share sheet; elsewhere the message is copied.
            if (typeof navigator.share === 'function') void navigator.share({ text: message }).catch(() => undefined);
            else void copy();
          }}
        >
          <Icon d={SHARE} size={20} sw={2.4} style={{ marginInlineEnd: 10 }} />
          {f('share')}
        </Primary>
        <button
          type="button"
          disabled={!inv || busy}
          onClick={() => void copy()}
          data-testid="invite-copy"
          style={{ height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: '2px solid var(--tp-ink)', borderRadius: 14, background: 'transparent', color: 'var(--tp-ink)', fontFamily: 'inherit', fontWeight: 700, fontSize: 17, cursor: 'pointer' }}
        >
          {copied && <Icon d={P.check} size={18} sw={3} color="var(--tp-good)" />}
          <span aria-live="polite">{copied ? W.copied() : W.copyMsg()}</span>
        </button>
        <p style={{ margin: 0, textAlign: 'center', fontSize: 15 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setCopied(false);
              void run(() => social.newInvite(inv?.children ?? null), () => undefined);
            }}
            data-testid="invite-new"
            style={{ display: 'inline-block', padding: '10px 4px', border: 0, background: 'transparent', color: 'inherit', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}
          >
            {f('newCode')}
          </button>{' '}
          <span style={{ color: 'var(--tp-muted)' }}>{f('newCodeNote')}</span>
        </p>
      </Footer>
    </FamScreen>
  );
}

/* ───────── joining ───────── */
function JoinCode() {
  const social = getSocial()!;
  const [code, setCode] = useState('');
  const { busy, error, run } = useRun();
  const ok = /^[A-Za-z0-9]{6}$/.test(code.trim());
  const submit = () => ok && !busy && void run(() => social.join(code.trim().toUpperCase()), () => navigate('family-joined'));
  return (
    <FamScreen testId="family-join" nav={false}>
      <Top onBack={() => navigate('dashboard')} />
      <Title eyebrow={W.inviteCode()} title={f('joinTitle')} lead={f('joinSub')} />
      <form
        style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '20px 24px 0' }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="join-code" style={S.label}>
          {f('codeLabel')}
        </label>
        <input
          id="join-code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s/g, '').slice(0, 6))}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          style={{ ...S.input56, height: 64, fontSize: 28, fontWeight: 700, letterSpacing: '0.3em', textTransform: 'uppercase' }}
        />
        {error && <ErrorLine style={{ margin: '6px 0 0' }} testId="family-error">{error}</ErrorLine>}
      </form>
      <Grow />
      <Footer>
        <Primary disabled={!ok || busy} onClick={submit} testId="join-submit">
          {busy ? '…' : f('joinBtn')}
        </Primary>
      </Footer>
    </FamScreen>
  );
}

/** The court lines behind the dark welcome screens. */
function Court({ bottom }: { bottom?: boolean }) {
  return bottom ? (
    <svg aria-hidden="true" width="390" height="330" viewBox="0 0 390 330" fill="none" stroke="var(--tp-court)" strokeWidth="2" style={{ position: 'absolute', bottom: 0, insetInlineStart: 0, width: '100%' }}>
      <rect x="-20" y="0" width="430" height="400" />
      <line x1="36" y1="0" x2="36" y2="330" />
      <line x1="354" y1="0" x2="354" y2="330" />
      <line x1="195" y1="0" x2="195" y2="330" />
    </svg>
  ) : (
    <svg aria-hidden="true" width="390" height="420" viewBox="0 0 390 420" fill="none" stroke="var(--tp-court)" strokeWidth="2" style={{ position: 'absolute', top: 0, insetInlineStart: 0 }}>
      <rect x="36" y="-80" width="318" height="440" />
      <line x1="76" y1="-80" x2="76" y2="360" />
      <line x1="314" y1="-80" x2="314" y2="360" />
      <line x1="76" y1="180" x2="314" y2="180" />
      <line x1="195" y1="-80" x2="195" y2="180" />
    </svg>
  );
}

/** "Join Deniz's family": the invite, for whoever opens the link (signed in or not). */
export function InviteLandingBody({ info }: { info: InviteInfo }) {
  const kids = info.children ?? [];
  const names = nameList(lang(), kids);
  const inviter = info.inviter || f('someone');
  const many = kids.length > 1;
  const check = <path d="M5 12.5l4.5 4.5L19 7.5" />;
  return (
    <section style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 14, padding: '0 24px' }} data-testid="invite-card">
      <div aria-hidden="true" style={{ display: 'flex' }}>
        {(kids.length ? kids.slice(0, 2) : [inviter]).map((k, i) => (
          <span
            key={i}
            style={{
              width: 76,
              height: 76,
              boxSizing: 'border-box',
              display: 'grid',
              placeItems: 'center',
              borderRadius: 999,
              marginInlineStart: i ? -16 : 0,
              border: i ? '4px solid var(--tp-ink)' : 0,
              background: i ? 'var(--tp-band-ink)' : 'var(--tp-lime)',
              color: i ? 'var(--tp-ink)' : 'var(--tp-lime-ink)',
              fontFamily: S.display,
              fontSize: 36,
              fontWeight: 800,
            }}
          >
            {(k.trim()[0] ?? '?').toLocaleUpperCase()}
          </span>
        ))}
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 16, fontWeight: 700, color: 'var(--tp-band-soft)' }}>{f('inviteFrom', { name: inviter })}</p>
      <h1 style={{ margin: 0, fontFamily: S.display, fontSize: 44, lineHeight: 1.02, fontWeight: 800, letterSpacing: '-0.02em' }}>
        {kids.length ? f('joinFamily', { children: names }) : f('joinFamilyOf', { name: inviter })}
      </h1>
      {kids.length > 0 && (
        <>
          <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{many ? W.someoneAdded(inviter) : f('joinPitch', { children: names })}</p>
          <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 17 }}>
            {[many ? W.b1Many() : f('b1', { children: names }), f('b2'), many ? W.b3Many() : f('b3')].map((b) => (
              <li key={b} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon d={check} size={22} sw={3} color="var(--tp-lime)" />
                {b}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function BandFrame({ children, testId, actions, bottomCourt }: { children: ReactNode; testId: string; actions: ReactNode; bottomCourt?: boolean }) {
  return (
    <Screen band testId={testId} style={{ overflow: 'hidden' }}>
      <Court bottom={bottomCourt} />
      {!bottomCourt && (
        <header style={{ position: 'relative', padding: '16px 24px 0' }}>
          <Brand lime />
        </header>
      )}
      <Grow />
      {children}
      <Grow />
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10, padding: '0 24px 28px', paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))' }}>{actions}</div>
    </Screen>
  );
}

const bandLink: CSSProperties = { height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, background: 'transparent', color: 'var(--tp-band-ink)', fontFamily: 'inherit', fontWeight: 700, fontSize: 17, textDecoration: 'underline', cursor: 'pointer' };
export const bandNote: CSSProperties = { margin: 0, textAlign: 'center', fontSize: 14, color: 'var(--tp-band-soft)' };

/** "This code doesn't work anymore". */
export function InviteInvalidScreen({ code, onNew, onBack }: { code?: string; onNew?: () => void; onBack: () => void }) {
  return (
    <Screen testId="invite-invalid">
      <Top onBack={onBack} />
      <Title eyebrow={W.inviteCode()} title={L('This code doesn’t work anymore', 'این کد دیگر کار نمی‌کند')} />
      <div role="alert" style={{ margin: '20px 24px 0', padding: '14px 16px', border: '2px solid var(--tp-bad)', borderRadius: 14, background: 'var(--tp-surface)' }}>
        <p style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--tp-bad)' }}>{code ? L(`${code} was already used, or it expired.`, `${code} قبلاً استفاده شده یا منقضی شده است.`) : W.codeGone()}</p>
        <p style={{ margin: '6px 0 0', fontSize: 15 }}>{W.codeGoneNote()}</p>
      </div>
      <p style={{ margin: '20px 24px 0', fontSize: 17, lineHeight: 1.5 }}>
        {W.askNew().split('{path}')[0]}
        <strong>{W.askPath()}</strong>
        {W.askNew().split('{path}')[1]}
      </p>
      <Grow />
      <Footer>
        {onNew && (
          <Primary onClick={onNew} testId="join-enter-code">
            {W.enterNew()}
          </Primary>
        )}
        <p style={{ margin: 0, textAlign: 'center' }}>
          <button type="button" onClick={onBack} style={{ ...S.textLink, fontSize: 17 }} data-testid="invite-go-back">
            {f('goBack')}
          </button>
        </p>
      </Footer>
    </Screen>
  );
}

/** "You're in Deniz's family". */
function Joined({ fam }: { fam: FamilyInfo }) {
  const kids = kidNames(fam);
  const admin = firstName(fam.parents.find((p) => p.role === 'admin')?.name) || f('someone');
  return (
    <BandFrame
      testId="family-joined"
      bottomCourt
      actions={
        <Lime onClick={() => navigate('dashboard')} testId="joined-home">
          {f('goHome')}
        </Lime>
      }
    >
      <section style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 16, padding: '0 24px' }}>
        <span aria-hidden="true" style={{ width: 104, height: 104, display: 'grid', placeItems: 'center', borderRadius: 999, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)' }}>
          <Icon d={P.check} size={52} sw={3.2} />
        </span>
        <h1 style={{ margin: '12px 0 0', fontFamily: S.display, fontSize: 44, lineHeight: 1.05, fontWeight: 800, letterSpacing: '-0.02em' }}>{kids ? f('doneTitle', { children: kids }) : f('title')}</h1>
        <p style={{ margin: 0, fontSize: 18, lineHeight: 1.5, color: 'var(--tp-band-soft)' }}>{kids ? W.joinedText(admin, kids) : f('doneTextNoKids', { admin })}</p>
      </section>
    </BandFrame>
  );
}

/* ───────── notifications ───────── */
function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return f('justNow');
  if (min < 60) return f('minAgo', { n: min });
  if (min < 24 * 60) return f('hAgo', { n: Math.round(min / 60) });
  if (min < 48 * 60) return f('yesterday');
  return formatDate(lang(), iso.slice(0, 10), { day: 'numeric', month: 'long' });
}

/** The sentence with the person's name in bold, as on the design. */
function eventLine(e: FamilyEvent): { who: string; rest: string } {
  const actor = e.actorName || f('someone');
  const subject = e.subjectName || f('someone');
  const key = (e.kind === 'admin_changed' && e.aboutYou ? 'ev_admin_you' : `ev_${e.kind}`) as FamilyKey;
  const tpl = familyText(lang())(key, { actor: '\u0000', subject });
  if (e.kind === 'parent_left') return { who: subject, rest: familyText(lang())(key, { actor, subject: '' }).trim() };
  const [a, b] = tpl.split('\u0000');
  return a === '' ? { who: actor, rest: b.trim() } : { who: '', rest: tpl.replace('\u0000', actor) };
}

function Notices() {
  const social = getSocial()!;
  const [rows, setRows] = useState<FamilyEvent[] | null>(getFamilyEvents());
  useEffect(() => {
    let live = true;
    void loadFamilyEvents().then((r) => {
      if (!live) return;
      setRows(r);
      // Seen now: the dot on the bell goes away (they stay "New" on this visit).
      if (r.some((e) => e.unseen)) void social.markFamilySeen().then(() => familyEventsChanged(r.map((e) => ({ ...e, unseen: false }))));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fresh = (rows ?? []).filter((e) => e.unseen);
  const old = (rows ?? []).filter((e) => !e.unseen);
  const target = (e: FamilyEvent): { to: string; label?: string } =>
    e.kind === 'parent_joined'
      ? { to: 'family', label: W.notKnown() }
      : e.kind.startsWith('coach_') || e.kind === 'session_logged'
        ? { to: 'coaches' }
        : { to: 'family' };
  const items = (list2: FamilyEvent[], unread: boolean) => (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {list2.map((e) => {
        const { who, rest } = eventLine(e);
        const t = target(e);
        const child = e.kind.startsWith('child');
        return (
          <li key={e.id} data-testid="notice">
            <button
              type="button"
              onClick={() => navigate(t.to)}
              style={{ width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px', border: 0, borderTop: '1px solid var(--tp-line)', background: unread ? 'var(--tp-surface)' : 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'start', cursor: 'pointer' }}
            >
              <Avatar name={(child ? e.subjectName : who || e.actorName) ?? '?'} size={44} fontSize={19} bg={child ? 'var(--tp-lime)' : 'var(--tp-avatar)'} color={child ? 'var(--tp-lime-ink)' : 'var(--tp-ink)'} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, lineHeight: 1.4 }}>
                  {who && <strong>{who}</strong>} {rest}
                </span>
                <span style={{ display: 'block', marginTop: 2, fontSize: 14, color: 'var(--tp-muted)' }}>{ago(e.createdAt)}</span>
                {t.label && unread && <span style={{ display: 'inline-block', marginTop: 8, fontSize: 15, fontWeight: 700, textDecoration: 'underline' }}>{t.label}</span>}
              </span>
              {unread && <span role="img" aria-label={W.unread()} style={{ width: 10, height: 10, flexShrink: 0, borderRadius: 999, background: 'var(--tp-link)' }} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
  const me = getSocial()?.me;
  const myName = firstName(me?.details?.parentName || me?.firstName || '');
  const head: CSSProperties = { margin: '20px 24px 0', paddingBottom: 8, fontSize: 14, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--tp-muted)' };
  return (
    <FamScreen testId="family-notices">
      <Top onBack={() => navigate('dashboard')} />
      <Title eyebrow={myName || undefined} title={f('notifications')} />
      {rows === null && <p style={{ margin: '16px 24px', color: 'var(--tp-muted)' }}>{f('loading')}</p>}
      {rows && rows.length === 0 && <p style={{ margin: '16px 24px', fontSize: 16, color: 'var(--tp-muted)' }}>{W.notifEmpty()}</p>}
      {fresh.length > 0 && (
        <>
          <h2 style={head}>{f('isNew')}</h2>
          {items(fresh, true)}
        </>
      )}
      {old.length > 0 && (
        <>
          <h2 style={{ ...head, marginTop: 24 }}>{f('earlier')}</h2>
          {items(old, false)}
        </>
      )}
      <Grow />
    </FamScreen>
  );
}

function Gone() {
  return (
    <FamScreen testId="family-gone">
      <Top onBack={() => navigate('family')} />
      <p style={{ margin: '16px 24px', fontSize: 17, color: 'var(--tp-muted)' }}>{f('notInFamily')}</p>
    </FamScreen>
  );
}

/* ───────── routes ───────── */
export function FamilyPage({ param }: { param: string }) {
  const fam = useFamily(param);
  if (param === 'notices') return <Notices />;
  if (param === 'join') return <JoinCode />;
  if (fam === undefined) return <FamScreen testId="family-loading"><p style={{ margin: '32px 24px', color: 'var(--tp-muted)' }}>{f('loading')}</p></FamScreen>;
  if (fam === null)
    return (
      <FamScreen testId="family-none">
        <Top onBack={() => navigate('dashboard')} />
        <Title title={f('title')} lead={f('notInFamily')} />
        <div style={{ padding: '20px 24px 0' }}>
          <Outline onClick={() => navigate('family-join')} testId="family-have-code">
            {f('joinWithCode')}
          </Outline>
        </div>
      </FamScreen>
    );
  const [, kind, rest] = /^([a-z]+)(?:-(.+))?$/.exec(param) ?? [];
  let page: ReactNode;
  switch (kind) {
    case 'add':
      page = <AddChild fam={fam} />;
      break;
    case 'child':
      page = <ChildHub fam={fam} id={rest ?? ''} />;
      break;
    case 'edit': {
      const [, section, id] = /^(about|game|rank|pro)-(.+)$/.exec(rest ?? '') ?? [];
      page = section ? <EditSection fam={fam} section={section as EditMode['section']} id={id} /> : <Gone />;
      break;
    }
    case 'parent':
      page = <ParentDetail fam={fam} userId={rest ?? ''} />;
      break;
    case 'invite':
      page = <Invite fam={fam} />;
      break;
    case 'joined':
      page = <Joined fam={fam} />;
      break;
    default:
      page = <Overview fam={fam} />;
  }
  // Each screen is its own tree (a button is never reused as the next screen's submit button).
  return <Fragment key={param}>{page}</Fragment>;
}

/** An invite link opened while signed in: accept it here. */
export function JoinPage({ token }: { token: string }) {
  const social = getSocial();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const { busy, error, run } = useRun();
  useEffect(() => {
    let live = true;
    social
      ?.inviteInfo(token)
      .then((r) => live && setInfo(r))
      .catch(() => live && setInfo({ error: 'failed' }));
    return () => {
      live = false;
    };
  }, [social, token]);
  if (!social) return null;
  if (!info) return <Screen band testId="join-loading"><p style={{ margin: '40% 24px', textAlign: 'center' }}>{f('loading')}</p></Screen>;
  if (!info.ok) return <InviteInvalidScreen onNew={() => navigate('family-join')} onBack={() => navigate('dashboard')} />;
  return (
    <BandFrame
      testId="join-landing"
      actions={
        <>
          {error && <ErrorLine style={{ margin: 0, color: 'var(--tp-lime)' }}>{error}</ErrorLine>}
          <Lime disabled={busy} onClick={() => void run(() => social.join(token), () => navigate('family-joined'))} testId="invite-accept">
            {busy ? '…' : f('accept')}
          </Lime>
          <button type="button" style={bandLink} onClick={() => navigate('dashboard')} data-testid="invite-not-me">
            {f('notMe')}
          </button>
          <p style={bandNote}>{f('once')}</p>
        </>
      }
    >
      <InviteLandingBody info={info} />
    </BandFrame>
  );
}
