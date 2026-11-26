import { startTransition, useEffect, useRef, useState } from 'react';
import { afterMotion, whenIdle } from './lazy';

export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return m;
}

export const useDesktop = () => useMedia('(min-width: 1024px)');

/** live clock; `active = false` stops the timer (hidden tab / covered page) and catches up when it turns true again */
export function useNow(ms = 1000, active = true) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms, active]);
  return now;
}

/** the current minute (epoch minutes) — checks every second but only re-renders when the minute actually changes */
export function useMinute(active = true) {
  const [m, setM] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    if (!active) return;
    const upd = () => setM(Math.floor(Date.now() / 60000));
    upd();
    const id = setInterval(upd, 1000);
    return () => clearInterval(id);
  }, [active]);
  return m;
}

/** false while the page that mounted this is still sliding in, true once it has landed (true right away when there
 *  was no slide). Lets a pushed page stay a still picture during its entrance and animate only what changes later. */
export function useLanded() {
  const [v, set] = useState(false);
  useEffect(() => afterMotion(() => set(true)), []);
  return v;
}

/** Long lists: render the first screenful right away (so the page can start sliding in on the same frame as the tap)
 *  and the rest in small batches while the main thread is idle, each as an interruptible low-priority update — no
 *  batch (render + layout of its rows) is long enough to delay a tap. Returns how many items to render. */
export function useGrow(total: number, first = 10, step = 12) {
  const [n, setN] = useState(first);
  useEffect(() => {
    if (n >= total) return;
    return whenIdle(() => startTransition(() => setN((x) => x + step)), 150);
  }, [n, total, step]);
  return Math.min(n, total);
}

/** light haptic tick where supported (Android); silent elsewhere */
export const haptic = (ms = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* noop */
  }
};

export { num, dateAr } from './format';

/** Horizontal scroller edge fades: flags which ends still hide content (RTL-safe: scrollLeft is ≤ 0 in RTL). */
export function useEdgeFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const upd = () => {
      const x = Math.abs(el.scrollLeft);
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute('data-fade-s', x > 2);
      el.toggleAttribute('data-fade-e', max - x > 2);
      // the first state just appears; later changes (while scrolling) fade — see .edge-fade[data-live] in global.css
      if (!live) live = requestAnimationFrame(() => el.setAttribute('data-live', ''));
    };
    let live = 0;
    // perf: no synchronous first upd() — reading scrollWidth here forced a full layout of the freshly mounted page in
    // the middle of the tap. ResizeObserver always reports once after the browser's own layout, before first paint,
    // so the attributes are still in place for the very first frame.
    el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    const mo = new MutationObserver(upd);
    mo.observe(el, { childList: true });
    return () => {
      el.removeEventListener('scroll', upd);
      cancelAnimationFrame(live);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);
  return ref;
}
