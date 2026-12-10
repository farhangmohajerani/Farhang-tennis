/**
 * The family (online version, supabase/family.sql): its children and its parents and guardians.
 * Any parent adds and edits children; only the admin parent invites and removes parents, removes
 * children and hands the admin role on. Removing marks someone as removed; nothing is deleted.
 * Routes: #family, #family-add, #family-child-<id>, #family-removechild-<id>, #family-parent-<uid>,
 * #family-removeparent-<uid>, #family-makeadmin-<uid>, #family-leave, #family-invite, #family-join,
 * #family-joined, #family-notices, and #join-<token> (an invite link opened while signed in).
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import {
  familyEventsChanged,
  getFamilyEvents,
  getSocial,
  loadFamilyEvents,
  onFamilyEvents,
  type FamilyEvent,
  type FamilyInfo,
  type InviteInfo,
  type PlayerPatch,
} from '../lib/social';
import { familyError, familyText, firstName, nameList, type FamilyKey } from '../lib/familyText';
import { formatDate, type Lang } from '../lib/i18n';
import { Choice } from './Profile';
import { cx, inputCls } from '../components/ui';
import { InviteCard, InviteInvalidBody } from '../components/Invite';

/* ───────── data ───────── */
let cached: FamilyInfo | null | undefined;
const listeners = new Set<() => void>();
export async function reloadFamily(): Promise<FamilyInfo | null> {
  const s = getSocial();
  cached = s ? await s.family().catch(() => cached ?? null) : null;
  listeners.forEach((f) => f());
  return cached ?? null;
}
/** The family (undefined while loading; null when this person has none). */
export function useFamily(screen = ''): FamilyInfo | null | undefined {
  const [, setN] = useState(0);
  useEffect(() => {
    const on = () => setN((n) => n + 1);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
  // Fresh on every family screen: another parent may have changed something.
  useEffect(() => {
    void reloadFamily();
  }, [screen]);
  return cached;
}

function useF() {
  const { lang } = useStore();
  return { f: familyText(lang), lang };
}

/* ───────── pieces ───────── */
export const btnPrimary = 'flex min-h-12 w-full items-center justify-center rounded-[14px] bg-accent px-4 text-[17px] font-bold text-accent-ink disabled:opacity-40';
export const btnSecondary = 'flex min-h-12 w-full items-center justify-center rounded-[14px] border-2 border-ink px-4 text-[17px] font-bold text-ink disabled:opacity-40';
export const btnDanger = 'flex min-h-12 w-full items-center justify-center rounded-[14px] bg-bad px-4 text-[17px] font-bold text-white disabled:opacity-40';
export const linkDanger = 'min-h-12 px-3 text-[16px] font-bold text-bad underline underline-offset-[3px]';
export const fieldCls = cx(inputCls, 'h-12 border-2 text-[17px]');

export function Back({ to }: { to: string }) {
  const { lang } = useStore();
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="-ms-2 mt-3 grid h-12 w-12 place-items-center rounded-full hover:bg-sunken"
      aria-label={lang === 'fa' ? 'بازگشت' : 'Back'}
      data-testid="family-back"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="rtl:rotate-180" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

export function Head({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: ReactNode }) {
  return (
    <div className="pb-2 pt-3">
      {eyebrow && <p className="mb-2 text-[15px] font-bold text-muted">{eyebrow}</p>}
      <h1 className="m-0 font-display text-[32px] leading-[1.1] md:text-[38px]">{title}</h1>
      {sub && <p className="mt-2.5 text-[17px] leading-normal text-muted">{sub}</p>}
    </div>
  );
}

export function Avatar({ name, child }: { name: string; child?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-full font-display text-[19px]', child ? 'bg-lime text-lime-ink' : 'bg-sunken text-ink')}
    >
      {(name.trim().charAt(0) || '?').toUpperCase()}
    </span>
  );
}

export function Row({ name, sub, child, onClick, testId, aside }: { name: string; sub?: string; child?: boolean; onClick?: () => void; testId: string; aside?: ReactNode }) {
  const inner = (
    <>
      <Avatar name={name} child={child} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-bold">{name}</span>
        {sub && <span className="block text-[15px] text-muted">{sub}</span>}
      </span>
      {aside}
      {onClick && (
        <span className="text-[20px] text-muted rtl:rotate-180" aria-hidden="true">
          ›
        </span>
      )}
    </>
  );
  const cls = 'flex w-full items-center gap-3 rounded-[14px] border-2 border-line bg-surface px-4 py-3 text-start';
  return (
    <li>
      {onClick ? (
        <button type="button" className={cx(cls, 'hover:border-accent')} onClick={onClick} data-testid={testId}>
          {inner}
        </button>
      ) : (
        <div className={cls} data-testid={testId}>
          {inner}
        </div>
      )}
    </li>
  );
}

export function Alert({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-4 rounded-xl border-s-4 border-bad bg-bad-soft px-3.5 py-3 text-[15px] font-bold text-bad" data-testid="family-error">
      {text}
    </p>
  );
}

export function Page({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col pb-6" data-testid={testId}>
      {children}
    </div>
  );
}

/** Runs one family change: busy flag, error message, then what to do next. */
function useRun() {
  const { lang } = useF();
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
      } else setError(familyError(lang, r?.error, context));
    } catch {
      setError(familyError(lang, 'failed'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/** A parent whose account carries their child's name has no name of their own yet: ask for it. */
function YourName({ fam }: { fam: FamilyInfo }) {
  const { f } = useF();
  const social = getSocial()!;
  const [name, setName] = useState('');
  const { busy, error, run } = useRun();
  if (fam.parents.find((p) => p.you)?.name) return null;
  const ok = clean(name).length >= 2 && clean(name).length <= 80;
  return (
    <form
      className="mt-5 flex flex-col gap-3 rounded-2xl border-2 border-accent bg-surface p-4"
      data-testid="your-name"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) void run(() => social.updateProfile({ details: { ...social.me.details, parentName: clean(name) } }), () => undefined);
      }}
    >
      <p className="m-0 text-[17px] font-bold">{f('yourNameTitle')}</p>
      <p className="m-0 text-[15px] text-muted">{f('yourNameText')}</p>
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-bold">{f('yourNameLabel')}</span>
        <input id="parent-name" className={fieldCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
      </label>
      {error && <Alert text={error} />}
      <button type="submit" className={btnPrimary} disabled={!ok || busy} data-testid="your-name-save">
        {busy ? '…' : f('yourNameSave')}
      </button>
    </form>
  );
}

const kidNames = (lang: string, fam: FamilyInfo) => nameList(lang, fam.children.map((c) => firstName(c.name)));

/* ───────── screens ───────── */
function Overview({ fam }: { fam: FamilyInfo }) {
  const { f } = useF();
  const admin = fam.parents.find((p) => p.role === 'admin');
  return (
    <Page testId="family-page">
      <Head eyebrow={f('family')} title={f('title')} sub={fam.admin ? f('subAdmin') : f('subMember', { admin: firstName(admin?.name) || f('someone') })} />
      <YourName fam={fam} />
      <h2 className="mb-2.5 mt-5 text-[16px] font-bold">{f('children')}</h2>
      {fam.children.length === 0 && <p className="mb-2 text-[16px] text-muted">{f('noChildren')}</p>}
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0" data-testid="family-children">
        {fam.children.map((c) => (
          <Row
            key={c.id}
            name={c.name}
            sub={c.birthYear ? f('born', { year: c.birthYear }) : undefined}
            child
            onClick={() => navigate(`family-child-${c.id}`)}
            testId={`family-child-${c.id}`}
          />
        ))}
      </ul>
      <button type="button" className={cx(btnSecondary, 'mt-3')} onClick={() => navigate('family-add')} data-testid="family-add-child">
        + {f('addChild')}
      </button>

      <h2 className="mb-2.5 mt-7 text-[16px] font-bold">{f('parents')}</h2>
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0" data-testid="family-parents">
        {fam.parents.map((p) => (
          <Row
            key={p.userId}
            name={`${p.name ?? f('someone')}${p.you ? ` ${f('you')}` : ''}`}
            sub={p.role === 'admin' ? f('roleAdmin') : f('roleParent')}
            onClick={fam.admin && !p.you ? () => navigate(`family-parent-${p.userId}`) : undefined}
            testId={`family-parent-${p.you ? 'you' : p.userId}`}
          />
        ))}
      </ul>
      {fam.admin && (
        <button type="button" className={cx(btnSecondary, 'mt-3')} onClick={() => navigate('family-invite')} data-testid="family-invite">
          + {f('invite')}
        </button>
      )}
      {!fam.admin && (
        <div className="mt-8 text-center">
          <button type="button" className={linkDanger} onClick={() => navigate('family-leave')} data-testid="family-leave">
            {f('leave')}
          </button>
        </div>
      )}
    </Page>
  );
}

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 23 }, (_, i) => thisYear - 3 - i);

function YearSelect({ value, onChange }: { value: number | null; onChange: (y: number | null) => void }) {
  const { f } = useF();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[15px] font-bold">{f('birthYear')}</span>
      <select id="child-year" className={fieldCls} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{f('chooseYear')}</option>
        {YEARS.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
      <span className="text-[14px] leading-snug text-muted">{f('yearWhy')}</span>
    </label>
  );
}

function NameInputs({ first, setFirst, last, setLast }: { first: string; setFirst: (v: string) => void; last: string; setLast: (v: string) => void }) {
  const { f } = useF();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-bold">{f('childFirst')}</span>
        <input id="child-first" className={fieldCls} value={first} onChange={(e) => setFirst(e.target.value)} maxLength={40} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-bold">{f('childLast')}</span>
        <input id="child-last" className={fieldCls} value={last} onChange={(e) => setLast(e.target.value)} maxLength={40} autoComplete="off" />
      </label>
    </div>
  );
}

const clean = (v: string) => v.replace(/\s+/g, ' ').trim();
const nameOk = (v: string) => clean(v).length >= 1 && clean(v).length <= 40;

function AddChild({ fam }: { fam: FamilyInfo }) {
  const { f } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  // A child added before is usually a sibling: start with their last name.
  const [first, setFirst] = useState('');
  const [last, setLast] = useState(() => fam.children[0]?.name.split(' ').slice(1).join(' ') ?? '');
  const [year, setYear] = useState<number | null>(null);
  const { busy, error, run } = useRun();
  const ok = nameOk(first) && nameOk(last) && year !== null;
  return (
    <Page testId="family-add">
      <Back to="family" />
      <Head eyebrow={f('childEyebrow')} title={f('aboutTitle')} sub={f('aboutSub')} />
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          void run(
            () => social.addChild(clean(first), clean(last), year),
            () => {
              toast(f('added', { name: clean(first) }));
              navigate('family');
            },
            'child',
          );
        }}
      >
        <NameInputs first={first} setFirst={setFirst} last={last} setLast={setLast} />
        <YearSelect value={year} onChange={setYear} />
        {error && <Alert text={error} />}
        <button type="submit" className={cx(btnPrimary, 'mt-2')} disabled={!ok || busy} data-testid="child-save">
          {busy ? '…' : f('addChildBtn')}
        </button>
      </form>
    </Page>
  );
}

function EditChild({ fam, id }: { fam: FamilyInfo; id: string }) {
  const { f } = useF();
  const { state, t, toast } = useStore();
  const social = getSocial()!;
  const child = fam.children.find((c) => c.id === id);
  const doc = state.players.find((p) => p.id === id);
  const [first, setFirst] = useState(() => child?.name.split(' ')[0] ?? '');
  const [last, setLast] = useState(() => child?.name.split(' ').slice(1).join(' ') ?? '');
  const [year, setYear] = useState<number | null>(child?.birthYear ?? null);
  const [hand, setHand] = useState<'right' | 'left' | null>(doc?.hand ?? null);
  const [backhand, setBackhand] = useState<'one' | 'two' | null>(doc?.backhand ?? null);
  const { busy, error, run } = useRun();
  if (!child) return <Gone />;
  const ok = nameOk(first) && nameOk(last);
  return (
    <Page testId="family-child">
      <Back to="family" />
      <Head eyebrow={f('editEyebrow')} title={child.name} />
      <form
        className="mt-4 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          const patch: PlayerPatch = {};
          const name = `${clean(first)} ${clean(last)}`;
          if (name !== child.name) patch.name = name;
          if (year && year !== child.birthYear) patch.birthYear = year;
          if (hand && hand !== doc?.hand) patch.hand = hand;
          if (backhand && backhand !== doc?.backhand) patch.backhand = backhand;
          if (Object.keys(patch).length === 0) return navigate('family');
          void run(
            () => social.updateChild(id, patch),
            () => {
              toast(f('saved'));
              navigate('family');
            },
          );
        }}
      >
        <NameInputs first={first} setFirst={setFirst} last={last} setLast={setLast} />
        <YearSelect value={year} onChange={setYear} />
        <Choice
          label={t('handQ')}
          value={hand}
          options={[
            { v: 'right', label: t('rightHanded') },
            { v: 'left', label: t('leftHanded') },
          ]}
          onPick={setHand}
          testId="child-hand"
        />
        <Choice
          label={t('backhandQ')}
          value={backhand}
          options={[
            { v: 'two', label: t('twoHanded') },
            { v: 'one', label: t('oneHanded') },
          ]}
          onPick={setBackhand}
          testId="child-backhand"
        />
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={!ok || busy} data-testid="child-save">
          {busy ? '…' : f('saveChanges')}
        </button>
      </form>
      {fam.admin && (
        <div className="mt-8 text-center">
          <button type="button" className={linkDanger} onClick={() => navigate(`family-removechild-${id}`)} data-testid="child-remove">
            {f('removeChildLink', { name: firstName(child.name) })}
          </button>
        </div>
      )}
    </Page>
  );
}

/** A yes-or-no question before a change. */
function Confirm({
  back,
  title,
  lines,
  confirm,
  danger = true,
  onConfirm,
  testId,
}: {
  back: string;
  title: string;
  lines: string[];
  confirm: string;
  danger?: boolean;
  onConfirm: (run: ReturnType<typeof useRun>['run']) => void;
  testId: string;
}) {
  const { f } = useF();
  const { busy, error, run } = useRun();
  return (
    <Page testId={testId}>
      <Back to={back} />
      <Head title={title} />
      <ul className="m-0 mt-3 flex list-disc flex-col gap-2 ps-5 text-[17px] leading-normal">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {error && <Alert text={error} />}
      <div className="mt-8 flex flex-col gap-2.5">
        <button type="button" className={danger ? btnDanger : btnPrimary} disabled={busy} onClick={() => onConfirm(run)} data-testid="confirm-yes">
          {busy ? '…' : confirm}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate(back)} data-testid="confirm-no">
          {f('cancel')}
        </button>
      </div>
    </Page>
  );
}

function RemoveChild({ fam, id }: { fam: FamilyInfo; id: string }) {
  const { f } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  const child = fam.children.find((c) => c.id === id);
  if (!child || !fam.admin) return <Gone />;
  const name = firstName(child.name);
  return (
    <Confirm
      testId="family-remove-child"
      back={`family-child-${id}`}
      title={f('removeChildTitle', { name })}
      lines={[f('removeChildText', { name }), f('removeChildKeep')]}
      confirm={f('removeChildBtn', { name })}
      onConfirm={(run) =>
        void run(
          () => social.removeChild(id),
          () => {
            toast(f('removedChild', { name }));
            navigate('family');
          },
        )
      }
    />
  );
}

function ParentPage({ fam, userId }: { fam: FamilyInfo; userId: string }) {
  const { f } = useF();
  const p = fam.parents.find((x) => x.userId === userId);
  if (!p || p.you || !fam.admin) return <Gone />;
  const name = firstName(p.name) || f('someone');
  return (
    <Page testId="family-parent">
      <Back to="family" />
      <Head eyebrow={f('parentEyebrow')} title={p.name ?? f('someone')} sub={p.role === 'admin' ? f('roleAdmin') : f('roleParent')} />
      <div className="mt-6 flex flex-col gap-2.5">
        <button type="button" className={btnSecondary} onClick={() => navigate(`family-makeadmin-${userId}`)} data-testid="parent-make-admin">
          {f('makeAdmin', { name })}
        </button>
        <button type="button" className={cx(btnSecondary, 'border-bad text-bad')} onClick={() => navigate(`family-removeparent-${userId}`)} data-testid="parent-remove">
          {f('removeParent', { name })}
        </button>
      </div>
    </Page>
  );
}

function RemoveParent({ fam, userId }: { fam: FamilyInfo; userId: string }) {
  const { f, lang } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  const p = fam.parents.find((x) => x.userId === userId);
  if (!p || p.you || !fam.admin) return <Gone />;
  const name = firstName(p.name) || f('someone');
  return (
    <Confirm
      testId="family-remove-parent"
      back={`family-parent-${userId}`}
      title={f('removeParentTitle', { name })}
      lines={[f('removeParentText', { name, children: kidNames(lang, fam) || f('children').toLowerCase() })]}
      confirm={f('removeParent', { name })}
      onConfirm={(run) =>
        void run(
          () => social.removeParent(userId),
          () => {
            toast(f('removedParent', { name }));
            navigate('family');
          },
        )
      }
    />
  );
}

function MakeAdmin({ fam, userId }: { fam: FamilyInfo; userId: string }) {
  const { f } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  const p = fam.parents.find((x) => x.userId === userId);
  if (!p || p.you || !fam.admin) return <Gone />;
  const name = firstName(p.name) || f('someone');
  return (
    <Confirm
      testId="family-make-admin"
      back={`family-parent-${userId}`}
      title={f('makeAdminTitle', { name })}
      lines={[f('makeAdminText')]}
      confirm={f('makeAdmin', { name })}
      danger={false}
      onConfirm={(run) =>
        void run(
          () => social.makeAdmin(userId),
          () => {
            toast(f('madeAdmin', { name }));
            navigate('family');
          },
        )
      }
    />
  );
}

function Leave({ fam }: { fam: FamilyInfo }) {
  const { f, lang } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  if (fam.admin)
    return (
      <Page testId="family-leave-admin">
        <Back to="family" />
        <Head title={f('leaveTitle')} sub={f('adminCantLeave')} />
      </Page>
    );
  return (
    <Confirm
      testId="family-leave-confirm"
      back="family"
      title={f('leaveTitle')}
      lines={[f('leaveText', { children: kidNames(lang, fam) || f('children').toLowerCase() })]}
      confirm={f('leaveBtn')}
      onConfirm={(run) =>
        void run(
          () => social.leave(),
          () => {
            toast(f('left'));
            navigate('dashboard');
          },
        )
      }
    />
  );
}

function Invite({ fam }: { fam: FamilyInfo }) {
  const { f, lang } = useF();
  const { toast } = useStore();
  const social = getSocial()!;
  const { busy, error, run } = useRun();
  const [copied, setCopied] = useState(false);
  if (!fam.admin) return <Gone />;
  const kids = kidNames(lang, fam);
  const me = fam.parents.find((p) => p.you);
  const inv = fam.invite;
  const link = inv ? `${window.location.origin}${window.location.pathname}#join-${inv.token}` : '';
  const message = inv ? f('message', { inviter: firstName(me?.name) || f('someone'), children: kids, link, code: inv.code }) : '';
  const make = () => void run(() => social.newInvite(), () => setCopied(false));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast(f('copied'));
    } catch {
      toast(familyError(lang, 'failed'), 'error');
    }
  };
  return (
    <Page testId="family-invite-page">
      <Back to="family" />
      <Head eyebrow={kids ? f('familyOf', { children: kids }) : f('title')} title={f('invite')} sub={kids ? f('inviteSub', { children: kids }) : undefined} />
      <YourName fam={fam} />
      {!inv ? (
        <>
          <p className="mt-4 text-[16px] text-muted">{f('noInvite')}</p>
          {error && <Alert text={error} />}
          <button type="button" className={cx(btnPrimary, 'mt-5')} disabled={busy} onClick={make} data-testid="invite-make">
            {busy ? '…' : f('makeInvite')}
          </button>
        </>
      ) : (
        <>
          <div className="mt-5 rounded-2xl border-2 border-line bg-surface p-4 text-center">
            <p className="m-0 text-[15px] font-bold text-muted">{f('codeLabel')}</p>
            <p className="my-1 font-display text-[40px] tracking-[0.18em]" dir="ltr" data-testid="invite-code">
              {inv.code}
            </p>
            <p className="m-0 text-[15px] text-muted">{f('codeNote', { date: formatDate(lang, inv.expiresAt.slice(0, 10), { day: 'numeric', month: 'long' }) })}</p>
          </div>
          <p className="mb-1.5 mt-5 text-[15px] font-bold">{f('msgLabel')}</p>
          <p className="m-0 rounded-xl bg-sunken p-3.5 text-[16px] leading-normal [overflow-wrap:anywhere]" data-testid="invite-message">
            {message}
          </p>
          <p className="mt-3 text-[15px] text-muted">{f('trust', { children: kids || f('children').toLowerCase() })}</p>
          {error && <Alert text={error} />}
          <div className="mt-5 flex flex-col gap-2.5">
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => void navigator.share({ text: message }).catch(() => undefined)}
                data-testid="invite-share"
              >
                {f('share')}
              </button>
            )}
            <button type="button" className={btnSecondary} onClick={() => void copy()} data-testid="invite-copy">
              {copied ? f('copied') : f('copy')}
            </button>
            <button type="button" className="mt-2 min-h-12 text-[16px] font-bold text-link underline underline-offset-2" disabled={busy} onClick={make} data-testid="invite-new">
              {f('newCode')} <span className="font-normal text-muted no-underline">{f('newCodeNote')}</span>
            </button>
          </div>
        </>
      )}
    </Page>
  );
}

function JoinCode() {
  const { f } = useF();
  const social = getSocial()!;
  const [code, setCode] = useState('');
  const { busy, error, run } = useRun();
  const ok = /^[A-Za-z0-9]{6}$/.test(code.trim());
  return (
    <Page testId="family-join">
      <Back to="family" />
      <Head title={f('joinTitle')} sub={f('joinSub')} />
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || busy) return;
          void run(() => social.join(code.trim().toUpperCase()), () => navigate('family-joined'));
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-[15px] font-bold">{f('codeLabel')}</span>
          <input
            id="join-code"
            className={cx(fieldCls, 'font-display text-[24px] uppercase tracking-[0.2em]')}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\s/g, '').slice(0, 6))}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
          />
        </label>
        {error && <Alert text={error} />}
        <button type="submit" className={btnPrimary} disabled={!ok || busy} data-testid="join-submit">
          {busy ? '…' : f('joinBtn')}
        </button>
      </form>
    </Page>
  );
}

function Joined({ fam }: { fam: FamilyInfo }) {
  const { f, lang } = useF();
  const kids = kidNames(lang, fam);
  const admin = firstName(fam.parents.find((p) => p.role === 'admin')?.name) || f('someone');
  return (
    <Page testId="family-joined">
      <div className="mt-10 flex flex-col gap-4">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-lime font-display text-[34px] text-lime-ink" aria-hidden="true">
          ✓
        </span>
        <Head title={kids ? f('doneTitle', { children: kids }) : f('title')} sub={kids ? f('doneText', { admin, children: kids }) : f('doneTextNoKids', { admin })} />
        <button type="button" className={cx(btnPrimary, 'mt-4')} onClick={() => navigate('dashboard')} data-testid="joined-home">
          {f('goHome')}
        </button>
      </div>
    </Page>
  );
}

function ago(lang: Lang, iso: string): string {
  const f = familyText(lang);
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return f('justNow');
  if (min < 60) return f('minAgo', { n: min });
  if (min < 24 * 60) return f('hAgo', { n: Math.round(min / 60) });
  if (min < 48 * 60) return f('yesterday');
  return formatDate(lang, iso.slice(0, 10), { day: 'numeric', month: 'long' });
}

function eventText(lang: string, e: FamilyEvent): string {
  const f = familyText(lang);
  const actor = e.actorName || f('someone');
  const subject = e.subjectName || f('someone');
  if (e.kind === 'admin_changed' && e.aboutYou) return f('ev_admin_you', { actor });
  return f(`ev_${e.kind}` as FamilyKey, { actor, subject });
}

function Notices() {
  const { f, lang } = useF();
  const social = getSocial()!;
  const [rows, setRows] = useState<FamilyEvent[] | null>(getFamilyEvents());
  useEffect(() => {
    let live = true;
    void loadFamilyEvents().then((r) => {
      if (!live) return;
      setRows(r);
      // Seen now: the dot in the top bar goes away (they stay marked "New" on this visit).
      if (r.some((e) => e.unseen)) void social.markFamilySeen().then(() => familyEventsChanged(r.map((e) => ({ ...e, unseen: false }))));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fresh = (rows ?? []).filter((e) => e.unseen);
  const old = (rows ?? []).filter((e) => !e.unseen);
  const list = (items: FamilyEvent[]) => (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {items.map((e) => (
        <li key={e.id} className="flex items-start gap-3 rounded-[14px] border-2 border-line bg-surface px-4 py-3" data-testid="notice">
          <Avatar name={(e.kind.startsWith('child') ? e.subjectName : e.actorName) ?? '?'} child={e.kind.startsWith('child')} />
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] leading-snug">{eventText(lang, e)}</span>
            <span className="block text-[14px] text-muted">{ago(lang, e.createdAt)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <Page testId="family-notices">
      <Head title={f('notifications')} />
      {rows === null && <p className="text-muted">{f('loading')}</p>}
      {rows && rows.length === 0 && <p className="mt-2 text-[16px] text-muted">{f('nothing')}</p>}
      {fresh.length > 0 && (
        <>
          <h2 className="mb-2.5 mt-4 text-[16px] font-bold">{f('isNew')}</h2>
          {list(fresh)}
        </>
      )}
      {old.length > 0 && (
        <>
          <h2 className="mb-2.5 mt-6 text-[16px] font-bold">{f('earlier')}</h2>
          {list(old)}
        </>
      )}
    </Page>
  );
}

function Gone() {
  const { f } = useF();
  return (
    <Page testId="family-gone">
      <Back to="family" />
      <p className="mt-4 text-muted">{f('notInFamily')}</p>
    </Page>
  );
}

export function FamilyPage({ param }: { param: string }) {
  const { f } = useF();
  const fam = useFamily(param);
  if (param === 'notices') return <Notices />;
  if (param === 'join') return <JoinCode />;
  if (fam === undefined) return <p className="mt-8 text-muted">{f('loading')}</p>;
  if (fam === null)
    return (
      <Page testId="family-none">
        <Head title={f('title')} sub={f('notInFamily')} />
        <button type="button" className={cx(btnSecondary, 'mt-5')} onClick={() => navigate('family-join')} data-testid="family-have-code">
          {f('joinWithCode')}
        </button>
      </Page>
    );
  const [, kind, rest] = /^([a-z]+)(?:-(.+))?$/.exec(param) ?? [];
  let page: ReactNode;
  switch (kind) {
    case 'add':
      page = <AddChild fam={fam} />;
      break;
    case 'child':
      page = <EditChild fam={fam} id={rest ?? ''} />;
      break;
    case 'removechild':
      page = <RemoveChild fam={fam} id={rest ?? ''} />;
      break;
    case 'parent':
      page = <ParentPage fam={fam} userId={rest ?? ''} />;
      break;
    case 'removeparent':
      page = <RemoveParent fam={fam} userId={rest ?? ''} />;
      break;
    case 'makeadmin':
      page = <MakeAdmin fam={fam} userId={rest ?? ''} />;
      break;
    case 'leave':
      page = <Leave fam={fam} />;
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
  const { f } = useF();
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
  if (!info) return <p className="mt-8 text-muted">{f('loading')}</p>;
  if (!info.ok)
    return (
      <Page testId="join-invalid">
        <div className="mt-8">
          <InviteInvalidBody>
            <div className="mt-2 flex flex-col gap-2.5">
              <button type="button" className={btnPrimary} onClick={() => navigate('family-join')} data-testid="join-enter-code">
                {f('enterCode')}
              </button>
              <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')}>
                {f('goBack')}
              </button>
            </div>
          </InviteInvalidBody>
        </div>
      </Page>
    );
  return (
    <Page testId="join-landing">
      <div className="mt-8">
        <InviteCard info={info} />
      </div>
      {error && <Alert text={error} />}
      <div className="mt-8 flex flex-col gap-2.5">
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run(() => social.join(token), () => navigate('family-joined'))} data-testid="invite-accept">
          {busy ? '…' : f('accept')}
        </button>
        <button type="button" className={btnSecondary} onClick={() => navigate('dashboard')} data-testid="invite-not-me">
          {f('notMe')}
        </button>
        <p className="m-0 text-center text-[14px] text-muted">{f('once')}</p>
      </div>
    </Page>
  );
}

/** Family notifications not seen yet (fetched again when the app comes back). */
export function useFamilyUnseen(on = true): number {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const off = onFamilyEvents(() => setN((n) => n + 1));
    void loadFamilyEvents();
    const onVis = () => document.visibilityState === 'visible' && void loadFamilyEvents();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [on]);
  return on ? (getFamilyEvents() ?? []).filter((e) => e.unseen).length : 0;
}

/** Top bar: family notifications, with a count of new ones. */
export function FamilyBell({ label }: { label: string }) {
  const [, setN] = useState(0);
  useEffect(() => {
    const off = onFamilyEvents(() => setN((n) => n + 1));
    void loadFamilyEvents();
    // Coming back to the app: look again.
    const onVis = () => document.visibilityState === 'visible' && void loadFamilyEvents();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  const unseen = (getFamilyEvents() ?? []).filter((e) => e.unseen).length;
  return (
    <button
      type="button"
      onClick={() => navigate('family-notices')}
      className="relative grid h-9 w-9 place-items-center rounded-full border border-band-muted/40"
      aria-label={unseen ? `${label} (${unseen})` : label}
      data-testid="open-notices"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unseen > 0 && (
        <span className="num absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1 text-[11px] font-bold text-white" data-testid="notices-count">
          {unseen}
        </span>
      )}
    </button>
  );
}

/** Settings: the family rows (parents only). */
export function useFamilySummary(): FamilyInfo | null | undefined {
  return useFamily();
}
