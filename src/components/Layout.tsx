import { useState, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { href, navigate } from '../lib/router';
import { ROLES, type Role } from '../types';
import { roleKey, type DictKey } from '../lib/i18n';
import { activePlayer } from '../lib/reducer';
import { Button, cx, Icon, inputCls, Modal, Toasts } from './ui';
import { PlayersModal } from './Players';
import { ConnectCoachModal, ConnectParentModal } from './ParentLink';
import { getPairing } from '../lib/pairing';
import { currentBuild, reloadTo, useNewVersion } from '../lib/update';
import { getTeam } from '../lib/team';
import { getSocial } from '../lib/social';
import { useIncomingCount, useMe } from './Social';
import { SettingsModal } from './Settings';
import { LiveAlert } from './Onboarding';
import { FamilyBell, useFamilyUnseen } from '../pages/Family';
import { useCoachRequestCount } from '../pages/Coaches';
import { coachText } from '../lib/coachText';
import { familyText } from '../lib/familyText';
import { homeText } from '../lib/homeText';
import { AppTop, BottomNav, type NavKind } from '../screens/kit';
import { PlayerTabs } from '../screens/HomeScreens';

/** familyKey: the label a signed-in family sees (their home, their plan). */
export const NAV: { name: string; key: DictKey; roles: Role[]; familyKey?: DictKey }[] = [
  { name: 'dashboard', key: 'nav_dashboard', roles: ['parent', 'coach', 'admin'], familyKey: 'nav_home' },
  { name: 'library', key: 'nav_library', roles: ['parent', 'coach', 'admin'] },
  { name: 'planner', key: 'nav_planner', roles: ['coach', 'admin'] },
  { name: 'session', key: 'nav_session', roles: ['coach', 'admin'] },
  { name: 'parent', key: 'nav_parent', roles: ['parent', 'coach', 'admin'], familyKey: 'nav_plan' },
  { name: 'matches', key: 'nav_matches', roles: ['parent', 'coach', 'admin'] },
  { name: 'progress', key: 'nav_progress', roles: ['parent', 'coach', 'admin'] },
  { name: 'admin', key: 'nav_admin', roles: ['admin'] },
];

/** Bottom-bar icons (24-unit strokes, as in the design). */
function NavIcon({ name }: { name: string }) {
  const d: Record<string, ReactNode> = {
    dashboard: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
    library: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 21a2 2 0 0 1 2-2h13v2H6" /></>,
    planner: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
    session: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 11l2 2 4-4M9 17h6" /></>,
    parent: <><path d="M8 6h12M8 12h12M8 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
    matches: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8" /></>,
    progress: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    admin: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  };
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {d[name] ?? <circle cx="12" cy="12" r="8" />}
    </svg>
  );
}

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const { state, dispatch, t, lang, adapter, saveStatus, saveError } = useStore();
  const role = state.settings.role;
  const player = activePlayer(state);
  const items = NAV.filter((n) => n.roles.includes(role));
  // Phones: at most 7 tabs. Coaches reach the parent preview from the dashboard instead.
  const mobileItems = role === 'parent' ? items : items.filter((n) => n.name !== 'parent');
  const activeName = route === 'drill' ? 'library' : ['tournaments', 'match', 'newmatch', 'tournament'].includes(route) ? 'matches' : route;
  const [playersOpen, setPlayersOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const rank: Record<Role, number> = { parent: 0, coach: 1, admin: 2 };
  const roles = ROLES.filter((r) => !adapter.maxRole || rank[r] <= rank[adapter.maxRole]);
  const canManage = role !== 'parent' && adapter.canWrite !== false;
  const shared = adapter.kind === 'artifact';
  // Usernames mode (Supabase): coaches and families connect by username instead of codes.
  const social = adapter.social ? getSocial() : null;
  const requests = useIncomingCount();
  // A signed-in parent (not a coach previewing the parent view) can add a child with the coach's code.
  const canConnectCoach = shared && !social && adapter.maxRole === 'parent' && !!getPairing()?.redeem;
  const isFamily = !!social && social.me.kind === 'family' && adapter.maxRole === 'parent';
  const me = useMe();
  const label = (n: (typeof NAV)[number]) => t(isFamily && n.familyKey ? n.familyKey : n.key);
  const countBadge = requests > 0 && (
    <span className="num ms-1 inline-flex min-w-5 items-center justify-center rounded-full bg-bad px-1.5 text-[11px] font-bold text-white" data-testid="requests-count">
      {requests}
    </span>
  );
  const newVersion = useNewVersion();
  const build = currentBuild();
  const isCoach = !!social && social.me.kind === 'coach';
  const familyUnseen = useFamilyUnseen(isFamily && !!me && me.holder !== 'player');
  const coachRequests = useCoachRequestCount();

  const updateBanner = newVersion && (
    <div className="fixed inset-x-0 z-40 flex justify-center px-4" style={{ bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))' }}>
      <button
        type="button"
        onClick={() => reloadTo(newVersion)}
        className="inline-flex items-center gap-2 rounded-full bg-band px-4 py-2.5 text-sm font-semibold text-band-ink shadow-lg"
        data-testid="update-banner"
      >
        <span aria-hidden="true">↻</span>
        {t('updateReady')}
        <span className="text-accent">{t('updateNow')}</span>
      </button>
    </div>
  );

  // The online app: the design's top bar (brand, bell, you) and bottom bar on every page.
  if (social && me) {
    const kind: NavKind = isCoach ? 'coach' : 'family';
    // Home and the matches page are phone columns in the design's style.
    const home = route === 'dashboard' || route === 'matches' || route === 'tournaments' || route === 'progress';
    const matchy = ['matches', 'tournaments', 'match', 'newmatch', 'tournament'].includes(route);
    // A coach's planner and progress pages open from a player's page, so Players stays lit.
    const active = matchy ? 'matches' : route === 'drill' ? 'library' : isCoach && ['planner', 'progress', 'progressall', 'session'].includes(route) ? 'coaching' : route;
    // Pages about one player: tabs to switch (a parent's children, a coach's players).
    const perPlayer = ['parent', 'progress', 'matches', 'tournaments', 'planner'].includes(route) && state.players.length > 1;
    const bell = isCoach ? { n: coachRequests + requests, go: () => navigate('coaching') } : me.holder !== 'player' ? { n: familyUnseen, go: () => navigate('family-notices') } : null;
    const width = home ? 480 : 1152;
    return (
      <div className="flex min-h-[100dvh] flex-col" style={{ background: 'var(--tp-bg)' }}>
        <div className="dk" dir={lang === 'fa' ? 'rtl' : 'ltr'} style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <div style={{ maxWidth: width, margin: '0 auto' }}>
            <AppTop initial={((me.kind === 'family' && me.holder !== 'player' ? me.details.parentName || me.firstName : '') || me.displayName).trim().charAt(0).toUpperCase() || '·'} unread={bell?.n ?? 0} onBell={bell?.go} onMe={() => navigate('settings')} />
            {perPlayer && (
              <PlayerTabs players={state.players} active={player?.id ?? ''} onPick={(id) => dispatch({ type: 'setActivePlayer', id })} label={homeText(lang)(isCoach ? 'playerTabs' : 'childTabs')} />
            )}
          </div>
        </div>
        {playersOpen && <PlayersModal open={playersOpen} onClose={() => setPlayersOpen(false)} />}
        <LiveAlert route={route} />
        <main className={home ? 'w-full flex-1' : 'gutter mx-auto w-full max-w-6xl flex-1 pt-4 pb-8'} style={home ? { maxWidth: width, margin: '0 auto' } : undefined}>
          {home ? (
            <div className="dk" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
              {children}
            </div>
          ) : (
            children
          )}
        </main>
        {saveStatus === 'error' && (
          <p className="gutter mx-auto w-full max-w-6xl pb-3 text-sm font-semibold text-bad" role="alert" data-testid="save-status">
            {t('syncError', { msg: saveError === 'not_connected' ? t('changeNotSaved') : saveError ?? '' })}
          </p>
        )}
        <BottomNav kind={kind} active={active} />
        {updateBanner}
        <Toasts />
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="sticky z-30 bg-band text-band-ink" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <div className="gutter mx-auto flex max-w-6xl items-center gap-3 py-2.5">
          <a href={href('dashboard')} className="flex min-w-0 items-center gap-2" aria-label={t('appName')}>
            <Icon.court className="h-7 w-7 shrink-0 text-accent" />
            <span className="truncate font-display text-[22px] leading-none tracking-tight">{t('appName')}</span>
          </a>
          <div className="ms-auto flex items-center gap-2">
            {roles.length > 1 && (
              <>
                <label className="sr-only" htmlFor="role-select">{t('role')}</label>
                <select
                  id="role-select"
                  value={role}
                  onChange={(e) => dispatch({ type: 'setRole', role: e.target.value as Role })}
                  className="h-8 rounded-full border border-band-muted/40 bg-transparent px-2 text-[13px] font-semibold text-band-ink"
                  style={{ fontSize: 13 }}
                >
                  {roles.map((r) => (
                    <option key={r} value={r} className="bg-band">
                      {t(roleKey(r))}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              onClick={() => dispatch({ type: 'setLang', lang: lang === 'en' ? 'fa' : 'en' })}
              className="h-8 rounded-full border border-band-muted/40 px-3 text-[13px] font-semibold"
              aria-label={t('language')}
              data-testid="lang-toggle"
            >
              {lang === 'en' ? 'فا' : 'EN'}
            </button>
            {isFamily && me && me.holder !== 'player' && <FamilyBell label={familyText(lang)('notifications')} />}
            {social && me && (
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="relative grid h-9 w-9 place-items-center rounded-full bg-accent font-display text-[17px] text-accent-ink"
                aria-label={t('settingsTitle')}
                data-testid="open-settings"
              >
                {me.displayName.trim().charAt(0).toUpperCase() || '⚙'}
              </button>
            )}
          </div>
        </div>
        <nav className="hidden border-t border-band-muted/20 md:block" aria-label="Main">
          <ul className="gutter mx-auto flex max-w-6xl gap-1 py-1.5">
            {items.map((n) => (
              <li key={n.name}>
                <a
                  href={href(n.name)}
                  className={cx('block rounded-full px-3.5 py-1.5 text-sm font-semibold', activeName === n.name ? 'bg-lime text-lime-ink' : 'text-band-muted hover:text-band-ink')}
                  aria-current={activeName === n.name ? 'page' : undefined}
                >
                  {label(n)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {(player || canManage) && (
        <div className="border-b border-line bg-surface">
          <div className="gutter mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13px]">
            <span className="eyebrow">{t('player')}</span>
            {state.players.length > 1 ? (
              <select
                id="player-select"
                aria-label={t('player')}
                value={state.settings.activePlayerId}
                onChange={(e) => dispatch({ type: 'setActivePlayer', id: e.target.value })}
                className="h-8 max-w-[50vw] rounded-full border border-line bg-surface px-2 font-semibold"
                style={{ fontSize: 13 }}
              >
                {state.players.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            ) : (
              <strong className="font-semibold">{player?.name ?? '—'}</strong>
            )}
            {player && (player.birthYear || player.hand || player.backhand) && (
              <span className="text-muted">
                {[
                  player.birthYear ? t('age', { n: new Date().getFullYear() - player.birthYear }) : '',
                  player.hand ? t(player.hand === 'right' ? 'handRShort' : 'handLShort') : '',
                  player.backhand ? t(player.backhand === 'two' ? 'bh2Short' : 'bh1Short') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            {canManage && social && (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110"
                onClick={() => setPlayersOpen(true)}
                data-testid="open-people"
              >
                <span aria-hidden="true">👥</span>
                {t('playersBtn')}
                {countBadge}
              </button>
            )}
            {canManage && social && social.me.kind === 'coach' && <CoachRequestsButton label={coachText(lang)('requests')} />}
            {isFamily && (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110"
                onClick={() => navigate('coaches')}
                data-testid="open-coaches"
              >
                <span aria-hidden="true">🎾</span>
                {t('coachesBtn')}
                {countBadge}
              </button>
            )}
            {canManage && !social && (
              <button type="button" className="font-semibold text-accent" onClick={() => setPlayersOpen(true)} data-testid="manage-players">
                {t('managePlayers')}
              </button>
            )}
            {canManage && shared && !social && state.players.length > 0 && (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110"
                onClick={() => setConnectOpen(true)}
                data-testid="open-connect-parent"
              >
                <span aria-hidden="true">🔗</span>
                {t('connectParentBtn')}
              </button>
            )}
            {canConnectCoach && (
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110"
                onClick={() => setCoachOpen(true)}
                data-testid="open-connect-coach"
              >
                <span aria-hidden="true">🔗</span>
                {t('connectCoachBtn')}
              </button>
            )}
            <span className={cx('ms-auto rounded-full px-2 py-0.5 text-[11px] font-bold', shared ? 'bg-good-soft text-good' : 'bg-warn-soft text-warn')} title={adapter.label}>
              {social ? t('onlineBadge') : shared ? t('sharedBadge') : adapter.kind === 'supabase' ? 'Supabase' : t('demoBanner')}
            </span>
          </div>
        </div>
      )}
      {playersOpen && <PlayersModal open={playersOpen} onClose={() => setPlayersOpen(false)} />}
      {connectOpen && <ConnectParentModal onClose={() => setConnectOpen(false)} />}
      {coachOpen && <ConnectCoachModal onClose={() => setCoachOpen(false)} />}
      {deleting && <DeleteAccountModal onClose={() => setDeleting(false)} />}
      {changingPw && <ChangePasswordModal onClose={() => setChangingPw(false)} />}
      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onChangePassword={() => {
            setSettingsOpen(false);
            setChangingPw(true);
          }}
          onDelete={() => {
            setSettingsOpen(false);
            setDeleting(true);
          }}
        />
      )}
      {social && <LiveAlert route={route} />}

      <main className="gutter mx-auto w-full max-w-6xl flex-1 pb-28 md:pb-12">{children}</main>

      <footer className="gutter mx-auto w-full max-w-6xl pb-28 text-[12px] text-muted md:pb-8">
        <div className="court-rule mb-3" />
        <p>
          <strong>{t('storage')}:</strong> {social ? t('storageSocial') : adapter.label}.{' '}
          <span data-testid="save-status">
            {saveStatus === 'saving' && '…'}
            {saveStatus === 'saved' && `✓ ${t('saved')}`}
            {saveStatus === 'error' && <span className="text-bad">{t('syncError', { msg: saveError === 'not_connected' ? t('changeNotSaved') : saveError ?? '' })}</span>}
          </span>
          {getTeam() && (
            <span className="ms-2 inline-flex flex-wrap items-center gap-2">
              · {t('signedInAs', { email: getTeam()!.myEmail })}
              <button type="button" className="font-semibold text-accent" onClick={() => getTeam()!.signOut()} data-testid="sign-out">
                {t('signOutBtn')}
              </button>
              <button type="button" className="font-semibold text-accent" onClick={() => setChangingPw(true)} data-testid="change-password">
                {t('changePassword')}
              </button>
              <button type="button" className="font-semibold text-bad" onClick={() => setDeleting(true)} data-testid="delete-account">
                {t('deleteAccount')}
              </button>
            </span>
          )}
          {build && (
            <span className="ms-2 whitespace-nowrap font-mono" data-testid="build-id" dir="ltr">
              · {t('buildLabel')} {build.slice(0, 6)}
            </span>
          )}
        </p>
      </footer>

      <nav
        data-dock=""
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)' }}
        aria-label="Main mobile"
      >
        <ul className="flex px-1 pt-1 pb-1.5">
          {mobileItems.map((n) => {
            const on = activeName === n.name;
            return (
              <li key={n.name} className="min-w-0 flex-1">
                <a
                  href={href(n.name)}
                  className={cx(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-center font-bold leading-tight',
                    mobileItems.length > 5 ? 'text-[11px]' : 'text-[13px]',
                    on ? 'text-ink' : 'text-muted',
                  )}
                  aria-current={on ? 'page' : undefined}
                  data-testid={`tab-nav-${n.name}`}
                >
                  <span aria-hidden="true" className={cx('grid h-7 place-items-center rounded-full', mobileItems.length > 5 ? 'w-10' : 'w-12', on ? 'bg-lime text-lime-ink' : 'bg-transparent')}>
                    <NavIcon name={n.name} />
                  </span>
                  <span className="max-w-full truncate">{label(n)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      {updateBanner}
      <Toasts />
    </div>
  );
}

/** A strong-enough password: 10+ characters, a letter and a digit, not one repeated or running sequence. */
export function passwordOk(pw: string): boolean {
  if (pw.length < 10 || !/[\p{L}]/u.test(pw) || !/\d/.test(pw)) return false;
  const lower = pw.toLowerCase();
  if (/^(.)\1+$/.test(lower)) return false;
  const runs = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  return !runs.some((r) => r.includes(lower) || (r + r).includes(lower));
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const { t, toast } = useStore();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ok = passwordOk(pw);
  const same = pw === again;
  return (
    <Modal open onClose={onClose} title={t('changePasswordTitle')}>
      <form
        className="flex flex-col gap-3"
        data-testid="change-password-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ok || !same) return;
          setBusy(true);
          setErr('');
          try {
            await getTeam()!.changePassword(pw);
            toast(t('passwordChanged'));
            onClose();
          } catch (x) {
            setErr(x instanceof Error ? x.message : String(x));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t('newPassword')}
          <input type="password" autoComplete="new-password" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} data-testid="new-password" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t('repeatPassword')}
          <input type="password" autoComplete="new-password" className={inputCls} value={again} onChange={(e) => setAgain(e.target.value)} data-testid="new-password-again" />
        </label>
        <p className={cx('text-[12px]', pw && !ok ? 'font-semibold text-bad' : 'text-muted')}>{t('passwordRule')}</p>
        {again && !same && <p className="text-[12px] font-semibold text-bad">{t('passwordsDiffer')}</p>}
        {err && <p className="text-sm text-bad" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" variant="primary" disabled={busy || !ok || !same} data-testid="save-password">
            {t('save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** App Store rule: an account made in the app can be deleted in the app. */
function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const { t } = useStore();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const word = t('deleteWord');
  return (
    <Modal open onClose={onClose} title={t('deleteAccountTitle')}>
      <div className="flex flex-col gap-3">
        <p className="text-sm">{t('deleteAccountText')}</p>
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          {t('deleteAccountType', { word })}
          <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" data-testid="delete-confirm-input" />
        </label>
        {err && <p className="text-sm text-bad" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant="danger"
            disabled={busy || typed.trim().toUpperCase() !== word.toUpperCase()}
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
            {t('deleteAccountBtn')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Coach: requests from families and players, with how many wait for an answer. */
function CoachRequestsButton({ label }: { label: string }) {
  const n = useCoachRequestCount();
  return (
    <button
      type="button"
      className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110"
      onClick={() => navigate('coaching')}
      data-testid="open-coaching"
    >
      <span aria-hidden="true">📥</span>
      {label}
      {n > 0 && (
        <span className="num ms-1 inline-flex min-w-5 items-center justify-center rounded-full bg-bad px-1.5 text-[11px] font-bold text-white" data-testid="coaching-count">
          {n}
        </span>
      )}
    </button>
  );
}
