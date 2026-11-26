import { Check, Gauge } from 'lucide-react';
import { useLayoutEffect, useRef, useState, useEffect, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useExit } from '../lib/anim';
import { haptic } from '../lib/hooks';
import { RATES, RATE_MAX, RATE_MIN, setRate, usePlayer } from '../lib/player';
import './speed.css';

const ar = (n: number) => n.toLocaleString('ar-EG', { minimumFractionDigits: n % 1 ? 1 : 0, maximumFractionDigits: 1 });
const W = 248;

/** Telegram-style speed control: the pill opens a popover with a live slider and named presets. */
export function SpeedMenu({ className = 'lc-small t-num', icon = false }: { className?: string; icon?: boolean }) {
  const rate = usePlayer((s) => s.rate);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const { mounted, leaving } = useExit(open, 120);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const h = 360;
      const up = r.top > h + 12 || r.top > innerHeight - r.bottom;
      const x = Math.min(innerWidth - W - 12, Math.max(12, r.left + r.width / 2 - W / 2));
      setPos({ x, y: up ? innerHeight - r.top + 8 : r.bottom + 8, up });
    };
    place();
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => {
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const down = (e: globalThis.PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        className={`${className} ${open ? 'is-open' : ''}`}
        aria-label="سرعة التشغيل"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          haptic();
          setOpen((o) => !o);
        }}
      >
        {icon && <Gauge size={16} />} {ar(rate)}×
      </button>
      {createPortal(
        mounted && pos && (
            <div
              ref={pop}
              role="dialog"
              aria-label="سرعة التشغيل"
              className={`spd ${pos.up ? 'is-up' : ''} ${leaving ? 'is-leaving' : ''}`}
              style={{ left: pos.x, width: W, ...(pos.up ? { bottom: pos.y } : { top: pos.y }), transformOrigin: pos.up ? 'bottom center' : 'top center' }}
            >
              <div className="spd-head">
                <b className="t-num">{ar(rate)}×</b>
                <SpeedSlider rate={rate} />
              </div>
              <ul className="spd-list" role="listbox" aria-label="سرعات جاهزة">
                {RATES.map((r) => {
                  const on = Math.abs(rate - r.v) < 0.001;
                  return (
                    <li key={r.v}>
                      <button
                        role="option"
                        aria-selected={on}
                        className={`spd-item ${on ? 'on' : ''}`}
                        onClick={() => {
                          haptic();
                          setRate(r.v);
                          setOpen(false);
                        }}
                      >
                        <span className="spd-v t-num">{ar(r.v)}×</span>
                        <span className="spd-l">{r.label}</span>
                        {on && <Check size={18} className="spd-ck" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
        document.body,
      )}
    </>
  );
}

/** Fill-only bar (no thumb), drag anywhere; fills from the right in RTL. Steps of 0.1×. */
function SpeedSlider({ rate }: { rate: number }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const pct = (rate - RATE_MIN) / (RATE_MAX - RATE_MIN);
  const fromX = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    const rtl = getComputedStyle(track.current!).direction === 'rtl';
    const p = Math.min(1, Math.max(0, rtl ? (r.right - x) / r.width : (x - r.left) / r.width));
    setRate(RATE_MIN + p * (RATE_MAX - RATE_MIN));
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    fromX(e.clientX);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => dragging.current && fromX(e.clientX);
  const up = () => {
    dragging.current = false;
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'; // bar fills leftward in RTL
    const step = { ArrowUp: 0.1, ArrowDown: -0.1, ArrowLeft: rtl ? 0.1 : -0.1, ArrowRight: rtl ? -0.1 : 0.1 }[e.key];
    if (e.key === 'Home') setRate(RATE_MIN);
    else if (e.key === 'End') setRate(RATE_MAX);
    else if (step) setRate(rate + step);
    else return;
    e.preventDefault();
  };
  return (
    <div
      ref={track}
      className="spd-track"
      role="slider"
      tabIndex={0}
      aria-label="سرعة مخصّصة"
      aria-valuemin={RATE_MIN}
      aria-valuemax={RATE_MAX}
      aria-valuenow={rate}
      aria-valuetext={`${ar(rate)}×`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <span className="spd-fill" style={{ width: `${Math.max(4, pct * 100)}%` }} />
    </div>
  );
}
