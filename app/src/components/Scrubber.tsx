import { useEffect, useMemo, useRef, useState } from 'react';
import { useExit } from '../lib/anim';
import { haptic } from '../lib/hooks';
import { fmt, seek, usePlayer } from '../lib/player';
import type { Chapter } from '../types';

/** RTL scrubber: fills right→left, 1:1 pointer tracking with capture, chapter ticks, enlarged on press.
 *  While held, a bubble follows the finger showing the chapter under it + the target time.
 *  Touch is guarded against accidental seeks while scrolling: drag starts only from the dot; anywhere else the
 *  finger must be held still for LONG_MS, then the dot jumps under it and follows. A plain tap or swipe does nothing
 *  (the bar is `touch-action: pan-y`, so vertical swipes scroll the page). A mouse can still click anywhere. */
const LONG_MS = 380;
const SLOP = 8;
export function Scrubber({ chapters = [], active = true, total }: { chapters?: Chapter[]; active?: boolean; total?: number }) {
  const time = usePlayer((s) => (active ? s.time : 0));
  const dur = usePlayer((s) => (active ? s.duration : 0)) || total || 0;
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [barW, setBarW] = useState(0);
  const lastChapter = useRef(-1);
  const press = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const dragging = useRef(false);
  dragging.current = drag != null;
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancelPress, []);
  // once a drag is on, the page must not scroll under the finger (pan-y would otherwise take vertical moves)
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const tm = (e: TouchEvent) => {
      if (dragging.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', tm, { passive: false });
    return () => el.removeEventListener('touchmove', tm);
  }, []);
  const t = drag ?? time;
  const pct = dur ? Math.min(1, t / dur) : 0;
  const sorted = useMemo(() => [...chapters].sort((a, b) => a.start - b.start), [chapters]);

  const chapterAt = (sec: number) => {
    let k = -1;
    for (let i = 0; i < sorted.length; i++) if (sorted[i].start <= sec + 0.5) k = i;
    return k;
  };

  const at = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (r.right - x) / r.width)) * dur;
  };

  const update = (x: number) => {
    const sec = at(x);
    const k = chapterAt(sec);
    // light tick each time the finger crosses into another chapter
    if (k !== lastChapter.current) {
      if (lastChapter.current !== -1) haptic(6);
      lastChapter.current = k;
    }
    setDrag(sec);
  };

  const ci = drag != null ? chapterAt(drag) : -1;
  const ch = ci >= 0 ? sorted[ci] : null;
  // the bubble stays for its short exit animation after the finger lifts, showing the last position
  const bubble = useExit(drag != null, 120);
  const held = useRef({ sec: 0, right: 0, ci: -1 });
  // keep the bubble inside the bar: clamp its centre 90px from either edge
  const BUBBLE_HALF = 90;
  const knobFromRight = pct * barW;
  const bubbleRight = barW ? Math.max(BUBBLE_HALF, Math.min(barW - BUBBLE_HALF, knobFromRight)) : 0;
  if (drag != null) held.current = { sec: drag, right: bubbleRight, ci };
  const hch = held.current.ci >= 0 ? sorted[held.current.ci] : null;

  return (
    <div className={`scrub ${drag != null ? 'is-drag' : ''} ${!active ? 'is-idle' : ''}`}>
      <div
        ref={bar}
        className="scrub-hit"
        role="slider"
        aria-label="موضع التشغيل"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(t)}
        aria-valuetext={ch ? `${fmt(t)} — ${ch.title}` : fmt(t)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') seek(time + 10);
          if (e.key === 'ArrowRight') seek(time - 10);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!active || !dur) return;
          const el = e.currentTarget as HTMLElement;
          const start = (x: number) => {
            try {
              el.setPointerCapture(e.pointerId);
            } catch {
              /* pointer already gone — tracking still works via move events */
            }
            setBarW(bar.current!.getBoundingClientRect().width);
            lastChapter.current = -1;
            update(x);
          };
          const onKnob = !!(e.target as HTMLElement).closest('.scrub-knob');
          if (e.pointerType === 'mouse' || onKnob) return start(e.clientX);
          // elsewhere on the bar: arm a long-press; moving or lifting first cancels it
          cancelPress();
          const { pointerId: id, clientX: x, clientY: y } = e;
          press.current = {
            id,
            x,
            y,
            timer: window.setTimeout(() => {
              if (press.current?.id !== id) return;
              const px = press.current.x;
              press.current = null;
              haptic(10);
              start(px);
            }, LONG_MS),
          };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && p.id === e.pointerId) {
            if (Math.abs(e.clientX - p.x) > SLOP || Math.abs(e.clientY - p.y) > SLOP) cancelPress();
            else p.x = e.clientX;
            return;
          }
          if (drag != null) update(e.clientX);
        }}
        onPointerUp={(e) => {
          cancelPress();
          if (drag == null) return;
          seek(at(e.clientX));
          setDrag(null);
        }}
        onPointerCancel={() => {
          cancelPress();
          setDrag(null);
        }}
      >
        {bubble.mounted && (
          <div className={`scrub-bubble ${bubble.leaving ? 'is-leaving' : ''}`} style={{ right: held.current.right }} aria-hidden>
            {hch && (
              <span key={held.current.ci} className="scrub-bubble-ch">
                {hch.title}
              </span>
            )}
            <bdi dir="ltr" className="scrub-bubble-t t-num">{fmt(held.current.sec)}</bdi>
          </div>
        )}
        <div className="scrub-track">
          <div className="scrub-fill" style={{ transform: `scaleX(${pct})` }} />
          {dur > 0 &&
            sorted.map((c, i) =>
              c.start > 1 ? <span key={i} className={`scrub-tick ${i === ci ? 'is-on' : ''}`} style={{ right: `${(c.start / dur) * 100}%` }} /> : null,
            )}
        </div>
        <div className="scrub-knob" style={{ right: `${pct * 100}%` }} />
      </div>
      <div className="scrub-times t-num">
        <bdi dir="ltr">{fmt(t)}</bdi>
        <bdi dir="ltr">-{fmt(Math.max(0, dur - t))}</bdi>
      </div>
    </div>
  );
}
