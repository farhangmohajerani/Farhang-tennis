/**
 * The 21GRAM design kit: the pieces every design-canvas screen is built from, with the canvas's
 * exact sizes, spacing and colours (colours as theme variables, so dark mode follows the design's
 * dark screen). Screens in src/screens copy the rest of their markup from their design screen.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { href, navigate } from '../lib/router';
import { fa } from '../lib/authText';

/** The app's language is chosen before it starts (saved preference), so it never changes while open. */
export const isFa = () => !!fa;
const L = (en: string, fa: string) => (isFa() ? fa : en);

/* ───────── shared styles, copied from the design screens ───────── */
const display = "'Bricolage Grotesque', 'Vazirmatn', system-ui, sans-serif";
export const S = {
  display,
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px 0' },
  back: { width: 48, height: 48, display: 'grid', placeItems: 'center', borderRadius: 12, border: 0, padding: 0, background: 'transparent', color: 'inherit', cursor: 'pointer' },
  help: { minWidth: 48, height: 48, display: 'grid', placeItems: 'center', padding: '0 8px', fontSize: 16, fontWeight: 700, border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', textDecoration: 'underline' },
  titleWrap: { padding: '20px 24px 4px' },
  eyebrow: { margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--tp-muted)' },
  h1: { margin: 0, fontFamily: display, fontSize: 34, lineHeight: 1.1, fontWeight: 800, letterSpacing: '-0.01em' },
  lead: { margin: '10px 0 0', fontSize: 17, lineHeight: 1.5, color: 'var(--tp-muted)' },
  h2: { margin: 0, fontSize: 18, fontWeight: 700 },
  footer: { display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 24px 28px', borderTop: '1px solid var(--tp-line)', background: 'var(--tp-bg)' },
  primary: { height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, background: 'var(--tp-accent)', color: 'var(--tp-accent-ink)', fontWeight: 700, fontSize: 18, textDecoration: 'none', border: 0, width: '100%', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit', padding: 0 },
  lime: { height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 14, background: 'var(--tp-lime)', color: 'var(--tp-lime-ink)', fontWeight: 700, fontSize: 18, textDecoration: 'none', border: 0, width: '100%', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit', padding: 0 },
  outline: { height: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--tp-ink)', borderRadius: 14, background: 'var(--tp-surface)', color: 'var(--tp-ink)', fontWeight: 700, fontSize: 17, width: '100%', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit', padding: 0, textDecoration: 'none' },
  danger: { height: 56, border: 0, borderRadius: 14, background: 'var(--tp-bad)', color: '#FFFFFF', fontFamily: 'inherit', fontWeight: 700, fontSize: 18, cursor: 'pointer', width: '100%', boxSizing: 'border-box', padding: 0 },
  label16: { display: 'block', marginBottom: 6, fontSize: 16, fontWeight: 700 },
  label: { fontSize: 16, fontWeight: 700 },
  input56: { width: '100%', height: 56, boxSizing: 'border-box', padding: '0 16px', border: '2px solid var(--tp-field)', borderRadius: 12, background: 'var(--tp-surface)', color: 'var(--tp-ink)', fontFamily: 'inherit', fontSize: 17 },
  input52: { boxSizing: 'border-box', width: '100%', height: 52, padding: '0 14px', border: '2px solid var(--tp-field)', borderRadius: 12, background: 'var(--tp-surface)', fontFamily: 'inherit', fontSize: 17, color: 'var(--tp-ink)' },
  why: { margin: '10px 0 0', fontSize: 14, lineHeight: 1.45, color: 'var(--tp-muted)' },
  muted15: { fontSize: 15, color: 'var(--tp-muted)' },
  textLink: { display: 'inline-block', padding: '12px 4px', fontWeight: 700, border: 0, background: 'transparent', color: 'var(--tp-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' },
  card: { boxSizing: 'border-box', border: '2px solid var(--tp-card-line)', borderRadius: 14, background: 'var(--tp-surface)' },
  sectionHead: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '24px 24px 10px' },
  chip: { display: 'inline-flex', alignItems: 'center', padding: '6px 12px', borderRadius: 999, background: 'var(--tp-chip)', fontSize: 15, fontWeight: 700 },
  error: { margin: '16px 24px 0', display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: 'var(--tp-bad)' },
} satisfies Record<string, CSSProperties | string>;

/* ───────── icons ───────── */
export function Icon({ d, size = 24, sw = 2, style, color }: { d: ReactNode; size?: number; sw?: number; style?: CSSProperties; color?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={style}>
      {d}
    </svg>
  );
}
export const P = {
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  check: <path d="M5 12l5 5 9-10" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  bell: <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" />,
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M5 5.5c3 2 3 11 0 13M19 5.5c-3 2-3 11 0 13" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  players: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5M16 4.5a3.5 3.5 0 0 1 0 7M18 13.7c2.1.8 3.5 3 3.5 6.3" /></>,
  drills: <path d="M4 6h16M4 12h16M4 18h10" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
};

/* ───────── page frame ───────── */
/** One phone screen. `band` = the dark navy screens (welcome, "you're all set"). */
export function Screen({ children, band, testId, style }: { children: ReactNode; band?: boolean; testId?: string; style?: CSSProperties }) {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className="dk" dir={isFa() ? 'rtl' : 'ltr'} style={{ minHeight: '100dvh', display: 'flex', justifyContent: 'center', background: band ? 'var(--tp-band)' : 'var(--tp-bg)' }}>
      <main
        data-testid={testId}
        style={{
          width: '100%',
          maxWidth: 480,
          minHeight: '100dvh',
          boxSizing: 'border-box',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          background: band ? 'var(--tp-band)' : 'var(--tp-bg)',
          color: band ? 'var(--tp-band-ink)' : 'var(--tp-ink)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          ...style,
        }}
      >
        {children}
      </main>
    </div>
  );
}

/** Back arrow and "Help", as at the top of every inner screen. */
export function Top({ onBack, color, help = true }: { onBack?: () => void; color?: string; help?: boolean }) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <header style={S.header}>
      {onBack ? (
        <button type="button" aria-label={L('Back', 'بازگشت')} onClick={onBack} style={{ ...S.back, color: color ?? 'inherit' }} data-testid="back">
          <Icon d={P.back} sw={2.4} style={{ transform: isFa() ? 'scaleX(-1)' : undefined }} />
        </button>
      ) : (
        <span />
      )}
      {help && (
        <button type="button" onClick={() => setHelpOpen(true)} style={{ ...S.help, color: color ?? 'inherit' }} data-testid="help">
          {L('Help', 'راهنما')}
        </button>
      )}
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}
    </header>
  );
}

function HelpSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title={L('Help', 'راهنما')} onClose={onClose} testId="help-sheet">
      <p style={{ margin: '10px 0 0', fontSize: 17, lineHeight: 1.5, color: 'var(--tp-muted)' }}>
        {L('Questions about the app? Ask your coach or club, or write to us from Settings → Contact us.', 'سؤالی دربارهٔ برنامه دارید؟ از مربی یا باشگاه خود بپرسید، یا از تنظیمات ← تماس با ما برای ما بنویسید.')}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
        <button type="button" style={S.outline} onClick={onClose}>
          {L('Close', 'بستن')}
        </button>
      </div>
    </Sheet>
  );
}

export function Title({ eyebrow, title, lead, wrap, id }: { eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; wrap?: CSSProperties; id?: string }) {
  return (
    <div style={{ ...S.titleWrap, ...wrap }}>
      {eyebrow && <p style={S.eyebrow}>{eyebrow}</p>}
      <h1 id={id} style={S.h1}>
        {title}
      </h1>
      {lead && <p style={S.lead}>{lead}</p>}
    </div>
  );
}

export const Grow = () => <div style={{ flexGrow: 1 }} />;

/** The bar pinned under the content: the main button(s). */
export function Footer({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div data-dock="" style={{ ...S.footer, position: 'sticky', bottom: 0, paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))', ...style }}>{children}</div>;
}

type BtnProps = { children: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; style?: CSSProperties; type?: 'button' | 'submit' };
export const Primary = ({ children, onClick, disabled, testId, style, type = 'button' }: BtnProps) => (
  <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} style={{ ...S.primary, ...(disabled ? { opacity: 0.5, cursor: 'default' } : null), ...style }}>
    {children}
  </button>
);
export const Lime = ({ children, onClick, disabled, testId, style, type = 'button' }: BtnProps) => (
  <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} style={{ ...S.lime, ...(disabled ? { opacity: 0.5 } : null), ...style }}>
    {children}
  </button>
);
export const Outline = ({ children, onClick, disabled, testId, style, type = 'button' }: BtnProps) => (
  <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} style={{ ...S.outline, ...(disabled ? { opacity: 0.5 } : null), ...style }}>
    {children}
  </button>
);
export const TextLink = ({ children, onClick, testId, style }: { children: ReactNode; onClick: () => void; testId?: string; style?: CSSProperties }) => (
  <button type="button" onClick={onClick} data-testid={testId} style={{ ...S.textLink, ...style }}>
    {children}
  </button>
);

/** Red line with a circle-i, as under a question nobody answered. */
export function ErrorLine({ children, style, testId }: { children: ReactNode; style?: CSSProperties; testId?: string }) {
  return (
    <p role="alert" style={{ ...S.error, ...style }} data-testid={testId ?? 'error'}>
      <Icon d={P.alert} size={20} style={{ flexShrink: 0 }} />
      {children}
    </p>
  );
}

/** "Why we ask: …" under a question. */
export const Why = ({ label, children, id, style }: { label?: string; children: ReactNode; id?: string; style?: CSSProperties }) => (
  <p id={id} style={{ ...S.why, ...style }}>
    <strong style={{ color: 'var(--tp-ink)' }}>{label ?? L('Why we ask:', 'چرا می‌پرسیم:')}</strong> {children}
  </p>
);

/** First letter in a circle. */
export function Avatar({ name, size = 44, bg = 'var(--tp-lime)', fontSize = 19, color = 'var(--tp-lime-ink)' }: { name: string; size?: number; bg?: string; fontSize?: number; color?: string }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: 999, background: bg, color, fontFamily: display, fontSize, fontWeight: 800 }}>
      {(name.trim()[0] ?? '?').toLocaleUpperCase()}
    </span>
  );
}

/* ───────── bottom sheet (confirmations) ───────── */
export function Sheet({ title, children, onClose, testId }: { title: ReactNode; children: ReactNode; onClose: () => void; testId?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = o;
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="dk" dir={isFa() ? 'rtl' : 'ltr'} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'transparent' }}>
      <div aria-hidden="true" onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(11,27,46,0.55)' }} />
      <section
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-h"
        data-testid={testId}
        style={{ position: 'absolute', insetInline: 0, bottom: 0, maxWidth: 480, margin: '0 auto', boxSizing: 'border-box', maxHeight: '92dvh', overflowY: 'auto', padding: '12px 24px 28px', paddingBottom: 'max(28px, env(safe-area-inset-bottom, 0px))', borderRadius: '24px 24px 0 0', background: 'var(--tp-surface)', color: 'var(--tp-ink)', outline: 'none' }}
      >
        <div aria-hidden="true" style={{ width: 44, height: 5, margin: '0 auto 18px', borderRadius: 999, background: 'var(--tp-card-line)' }} />
        <h2 id="sheet-h" style={{ margin: 0, fontFamily: display, fontSize: 28, lineHeight: 1.15, fontWeight: 800 }}>
          {title}
        </h2>
        {children}
      </section>
    </div>
  );
}
/** Bulleted lines inside a sheet. */
export function Dots({ items }: { items: ReactNode[] }) {
  return (
    <ul style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 16, lineHeight: 1.45 }}>
      {items.map((x, i) => (
        <li key={i} style={{ display: 'flex', gap: 10 }}>
          <span aria-hidden="true" style={{ flexShrink: 0, width: 6, height: 6, marginTop: 9, borderRadius: 999, background: 'var(--tp-ink)' }} />
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );
}

/* ───────── the app's top and bottom bars (home screens) ───────── */
export function Brand({ size = 20, lime }: { size?: number; lime?: boolean }) {
  return (
    <p dir="ltr" style={{ margin: 0, fontFamily: display, fontWeight: 800, fontSize: size, letterSpacing: '0.04em' }}>
      21GRAM <span style={{ fontWeight: 600, color: lime ? 'var(--tp-lime)' : undefined }}>TENNIS</span>
    </p>
  );
}

/** Brand, the bell and your first letter (opens Settings), as on the home screens. */
export function AppTop({ initial, unread, onBell, onMe }: { initial: string; unread: number; onBell?: () => void; onMe: () => void }) {
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px 0' }} data-testid="app-top">
      <Brand size={19} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {onBell && (
        <button
          type="button"
          onClick={onBell}
          aria-label={unread ? L(`Notifications, ${unread} new`, `اعلان‌ها، ${unread} تازه`) : L('Notifications', 'اعلان‌ها')}
          style={{ position: 'relative', width: 48, height: 48, display: 'grid', placeItems: 'center', borderRadius: 12, border: 0, padding: 0, background: 'transparent', color: 'inherit', cursor: 'pointer' }}
          data-testid="bell"
        >
          <Icon d={P.bell} />
          {unread > 0 && <span aria-hidden="true" data-testid="bell-dot" style={{ position: 'absolute', top: 9, insetInlineEnd: 9, width: 10, height: 10, borderRadius: 999, background: 'var(--tp-bad)', border: '2px solid var(--tp-bg)' }} />}
        </button>
        )}
        <button type="button" onClick={onMe} aria-label={L('Settings', 'تنظیمات')} style={{ width: 48, height: 48, display: 'grid', placeItems: 'center', border: 0, padding: 0, background: 'transparent', cursor: 'pointer' }} data-testid="open-settings">
          <Avatar name={initial} size={36} fontSize={16} bg="var(--tp-avatar)" color="var(--tp-ink)" />
        </button>
      </div>
    </header>
  );
}

export type NavKind = 'family' | 'coach';
export const NAVS: Record<NavKind, { route: string; en: string; fa: string; icon: ReactNode }[]> = {
  family: [
    { route: 'dashboard', en: 'Home', fa: 'خانه', icon: P.home },
    { route: 'parent', en: 'Sessions', fa: 'جلسه‌ها', icon: P.calendar },
    { route: 'matches', en: 'Matches', fa: 'مسابقه‌ها', icon: P.ball },
    { route: 'progress', en: 'Progress', fa: 'پیشرفت', icon: P.chart },
  ],
  coach: [
    { route: 'dashboard', en: 'Today', fa: 'امروز', icon: P.calendar },
    { route: 'coaching', en: 'Players', fa: 'بازیکنان', icon: P.players },
    { route: 'library', en: 'Drills', fa: 'تمرین‌ها', icon: P.drills },
    { route: 'matches', en: 'Matches', fa: 'مسابقه‌ها', icon: P.ball },
  ],
};

/** The bottom bar, pinned to the bottom of the phone. */
export function BottomNav({ kind, active }: { kind: NavKind; active: string }) {
  return (
    <nav
      aria-label={L('Main', 'اصلی')}
      className="dk"
      dir={isFa() ? 'rtl' : 'ltr'}
      data-testid="bottom-nav"
      data-dock=""
      style={{ position: 'sticky', bottom: 0, zIndex: 30, borderTop: '1px solid var(--tp-line)', background: 'var(--tp-surface)', padding: '4px 8px 16px', paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
    >
      <ul style={{ listStyle: 'none', margin: '0 auto', padding: 0, display: 'flex', maxWidth: 464 }}>
        {NAVS[kind].map((n) => {
          const on = n.route === active;
          return (
            <li key={n.route} style={{ flex: 1 }}>
              <a
                href={href(n.route)}
                aria-current={on ? 'page' : undefined}
                data-testid={`nav-${n.route}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(n.route);
                }}
                style={{ minHeight: 56, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, color: on ? 'var(--tp-ink)' : 'var(--tp-muted)', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
              >
                <span aria-hidden="true" style={{ width: 48, height: 28, display: 'grid', placeItems: 'center', borderRadius: 999, background: on ? 'var(--tp-lime)' : 'transparent', color: on ? 'var(--tp-lime-ink)' : undefined }}>
                  <Icon d={n.icon} size={22} />
                </span>
                {isFa() ? n.fa : n.en}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
