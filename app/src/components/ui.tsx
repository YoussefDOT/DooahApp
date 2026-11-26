import { Loader2 } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { useEdgeFade } from '../lib/hooks';

const B = import.meta.env.BASE_URL;

/** Calligraphy backdrop. tall/wide = full-bleed compositions; corner = motif anchored to the inline-end corner (left in RTL), bleeding off-edge;
 * loop = the motif tiled sideways and scrolling forever (seamless: it moves exactly one tile per cycle). */
export function Calligraphy({ variant = 'tall', color = 'var(--blue)', opacity = 0.06, size = '170%', style }: { variant?: 'tall' | 'wide' | 'corner' | 'loop'; color?: string; opacity?: number; size?: string; style?: CSSProperties }) {
  // the motif is a pre-rendered bitmap (scripts/raster-art.mjs): much cheaper to draw as a mask than the traced SVG
  const src = variant === 'corner' || variant === 'loop' ? 'motif.webp' : `calligraphy-${variant}.svg`;
  const corner: CSSProperties = variant === 'corner' ? { WebkitMaskSize: `auto ${size}`, maskSize: `auto ${size}`, WebkitMaskPosition: 'left top', maskPosition: 'left top' } : {};
  // the fade/scale-in is a CSS animation (global.css) → compositor only, and it replays when a kept-alive tab is shown
  if (variant === 'loop')
    return (
      <div aria-hidden className="calli-loop-wrap" style={{ color, opacity, ['--calli-src' as string]: `url(${B}art/${src})`, ...style }}>
        <i className="calli-loop" />
        <i className="calli-loop calli-loop-b" />
      </div>
    );
  return <div aria-hidden className="calli calli-in" style={{ color, opacity, ['--calli-src' as string]: `url(${B}art/${src})`, ...corner, ...style }} />;
}

/** Small loading spinner that only runs while it is actually on screen. perf: the library has one per lecture still
 *  being transcribed (50+), and they all used to spin all the time — off screen, under other pages, during slides.
 *  One shared observer PAUSES the ones out of view (`.is-off`, lists.css). Pausing, not removing the animation: an
 *  element that starts or stops being animated changes how the browser splits the page into layers, and that redraws
 *  the list around it — which would happen constantly while scrolling. */
const spinIO = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('is-off', !e.isIntersecting)));
export function Spinner({ size = 14 }: { size?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !spinIO) return;
    spinIO.observe(el);
    return () => spinIO.unobserve(el);
  }, []);
  return <Loader2 ref={ref} size={size} className={spinIO ? 'spin is-off' : 'spin'} />;
}

/** `hero`: a big avatar at the top of a pushed page — loaded and decoded with the page's first frame (it is already
 *  in the cache from the list) instead of popping in, and being drawn, in the middle of the slide. */
export function Avatar({ src, size = 44, alt = '', ring = false, hero = false, style }: { src?: string; size?: number; alt?: string; ring?: boolean; hero?: boolean; style?: CSSProperties }) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        flex: 'none',
        display: 'block',
        background: 'linear-gradient(135deg,#2e55e6,#14307e)',
        boxShadow: ring ? '0 0 0 2px var(--surface), 0 0 0 4px var(--gold)' : 'inset 0 0 0 1px var(--line)',
        ...style,
      }}
    >
      {src ? <img src={src} alt={alt} width={size} height={size} loading={hero ? 'eager' : 'lazy'} decoding={hero ? 'sync' : 'async'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} referrerPolicy="no-referrer" /> : null}
    </span>
  );
}

export function Logo({ size = 44 }: { size?: number }) {
  return <img src={`${B}icons/logo.svg`} alt="جمعية الدعاة الخيرية" width={size} height={size} style={{ width: size, height: size, filter: `drop-shadow(0 ${size * 0.1}px ${size * 0.2}px rgba(31,63,244,.28))` }} />;
}

export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function Pill({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'gold' | 'gray' | 'ok' }) {
  const map = {
    blue: ['var(--blue-50)', 'var(--blue)'],
    gold: ['var(--gold-50)', 'var(--gold-ink)'],
    gray: ['var(--bg-2)', 'var(--ink-3)'],
    ok: ['rgba(18,154,106,.12)', 'var(--ok)'],
  }[tone];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 24, padding: '0 10px', borderRadius: 999, background: map[0], color: map[1], fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

/** circular progress (listening progress on lecture rows) */
export function Ring({ value, size = 22, stroke = 2.5 }: { value: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line-2)" strokeWidth={stroke} fill="none" />
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--gold)" strokeWidth={stroke} fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} strokeLinecap="round" />
    </svg>
  );
}

export const spring = { type: 'spring' as const, duration: 0.5, bounce: 0 };
export const springBouncy = { type: 'spring' as const, duration: 0.55, bounce: 0.25 };

/** Horizontal pill/chip scroller whose ends fade out (mobile) only while more content is hidden there. */
export function FadeScroll({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useEdgeFade<HTMLDivElement>();
  return (
    <div ref={ref} className={`${className} edge-fade`} {...rest}>
      {children}
    </div>
  );
}
