// Tiny animation helpers that replace Motion in the main app. Everything here ends up as a CSS animation or a
// WAAPI animation on transform/opacity → runs on the compositor thread, no JS per frame. (CSS side: styles/anim.css)
import { createContext, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode, type RefObject } from 'react';
import { afterMotion } from './lazy';
import { SP, type SpringName } from './springs';

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** false while a screen is hidden (kept-alive tab in the background) or covered by a pushed page → pause timers there */
export const ScreenActive = createContext(true);
export const useScreenActive = () => useContext(ScreenActive);

/** Run `fn` right after the frame that is being built now has been drawn. Page pushes use it to START their
 *  animations: a WAAPI animation's clock starts when it is created, so starting it in the same task as the React
 *  mount (which then spends 100–300 ms on a slow phone laying out and drawing the new page) throws away the first
 *  part of the motion — you only see its last few frames. Everything queued during one frame starts together. */
let queue: (() => void)[] | null = null;
export function afterPaint(fn: () => void) {
  if (!queue) {
    const q: (() => void)[] = (queue = []);
    let ran = false;
    const run = () => {
      if (ran) return;
      ran = true;
      if (queue === q) queue = null;
      q.forEach((f) => f());
    };
    requestAnimationFrame(() => requestAnimationFrame(run));
    setTimeout(run, 400); // hidden page: rAF may never fire
  }
  queue.push(fn);
}

/** Press feedback for `.tap` elements: scale down the instant the finger lands (CSS transition on the compositor),
 *  instead of waiting for `:active` (which mobile browsers delay) or running a JS spring. Call once at boot. */
export function initPress() {
  let el: Element | null = null;
  const up = () => {
    el?.classList.remove('is-down');
    el = null;
  };
  addEventListener(
    'pointerdown',
    (e) => {
      up();
      if (e.button) return;
      el = (e.target as Element | null)?.closest?.('.tap') ?? null;
      el?.classList.add('is-down');
    },
    { passive: true, capture: true },
  );
  for (const t of ['pointerup', 'pointercancel', 'blur'] as const) addEventListener(t, up, { passive: true, capture: true });
}

/** Mount/unmount with an exit animation: stays mounted (`leaving`) for `ms` after `show` turns false. */
export function useExit(show: boolean, ms: number) {
  const [state, setState] = useState<'in' | 'out' | 'gone'>(show ? 'in' : 'gone');
  if (show && state !== 'in') setState('in');
  if (!show && state === 'in') setState('out');
  useEffect(() => {
    if (state !== 'out') return;
    // removed from the page only once no page transition is running: taking an element out mid-slide makes the
    // browser re-sort its layers and redraw things that are moving (it rests invisible in its `.is-leaving` end state)
    let cancel = () => {};
    const id = setTimeout(() => (cancel = afterMotion(() => setState('gone'))), ms);
    return () => {
      clearTimeout(id);
      cancel();
    };
  }, [state, ms]);
  return { mounted: state !== 'gone', leaving: state === 'out' };
}

/** Keyed content swap: the old content plays its `.is-leaving` animation for `exitMs`, then the new one mounts and
 *  plays its entrance (what AnimatePresence mode="wait" did). `k == null` renders nothing. */
export function Swap({ k, children, className = '', exitMs = 180, as: Tag = 'div' }: { k: string | number | null; children: ReactNode; className?: string; exitMs?: number; as?: 'div' | 'p' | 'span' }) {
  const shown = useRef<{ k: string | number | null; node: ReactNode }>({ k, node: children });
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const leaving = shown.current.k !== k;
  if (!leaving) shown.current.node = children; // same key → keep the content live
  useEffect(() => {
    if (!leaving) return;
    const swap = () => {
      shown.current = { k, node: children };
      bump();
    };
    if (shown.current.k == null) return swap(); // nothing to animate out
    const id = setTimeout(swap, exitMs);
    return () => clearTimeout(id);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = shown.current;
  if (cur.k == null) return null;
  return (
    <Tag key={cur.k} className={`${className} ${leaving ? 'is-leaving' : ''}`}>
      {cur.node}
    </Tag>
  );
}

/** Keyed swap in place (what AnimatePresence mode="popLayout" did): the new child gets `.is-entering`, the previous
 *  one stays as an `.is-leaving` sibling whose CSS must end (and rest) invisible + `position: absolute`. */
export function Pop({ k, children, className = '' }: { k: string | number; children: ReactNode; className?: string }) {
  const st = useRef({ k, node: children, old: null as ReactNode, gen: 0 });
  if (st.current.k !== k) st.current = { k, node: children, old: st.current.node, gen: st.current.gen + 1 };
  else st.current.node = children;
  const { old, gen } = st.current;
  return (
    <>
      {gen > 0 && (
        <span key={`o${gen}`} className={`${className} is-leaving`} aria-hidden>
          {old}
        </span>
      )}
      <span key={`n${gen}`} className={`${className} ${gen ? 'is-entering' : ''}`}>
        {children}
      </span>
    </>
  );
}

/** Shared-layout pill (segmented controls, tab strips): render the pill inside the active button with this ref;
 *  when `key` changes it glides from the previous button to the new one (FLIP on the compositor). */
export function useGlide<T extends HTMLElement>(key: unknown, spring: SpringName = 's40-b15') {
  const ref = useRef<T>(null);
  const lastHost = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement ?? null;
    const prev = lastHost.current;
    lastHost.current = host;
    if (!el || !host || !prev || prev === host || !prev.isConnected || reducedMotion()) return;
    const from = prev.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    if (!to.width || !to.height || !from.width) return;
    el.animate?.([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], SP[spring]);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

/** Animated list reflow without a layout engine: children marked `data-fid` slide to their new place when `dep`
 *  changes, and removed ones fade out where they were (re-attached as `.is-ghost` for the length of the fade).
 *  Only rows on (or near) screen are animated. The container must be `position: relative`.
 *  perf: nothing is measured on mount. The "before" positions are read during the render that carries the new `dep`
 *  (the DOM is still the old one and its layout is clean, so the read is free); the "after" read happens once. */
export function useFlipList(ref: RefObject<HTMLElement | null>, dep: unknown, spring: SpringName = 's45-b0') {
  type Box = { el: HTMLElement; top: number; left: number; w: number; h: number };
  const lastDep = useRef(dep);
  const before = useRef<Map<string, Box> | null>(null);
  const measure = (box: HTMLElement) => {
    const base = box.getBoundingClientRect();
    const m = new Map<string, Box>();
    box.querySelectorAll<HTMLElement>('[data-fid]:not(.is-ghost)').forEach((el) => {
      const r = el.getBoundingClientRect();
      m.set(el.dataset.fid!, { el, top: r.top - base.top, left: r.left - base.left, w: r.width, h: r.height });
    });
    return m;
  };
  if (lastDep.current !== dep) {
    lastDep.current = dep;
    before.current = ref.current && !reducedMotion() ? measure(ref.current) : null;
  }
  useLayoutEffect(() => {
    const box = ref.current;
    const was = before.current;
    before.current = null;
    if (!box || !was) return;
    const now = measure(box);
    const baseTop = box.getBoundingClientRect().top;
    const vh = window.innerHeight;
    const near = (top: number, h: number) => baseTop + top < vh + 200 && baseTop + top + h > -200;
    now.forEach((n, id) => {
      const w = was.get(id);
      if (!w) return;
      const dy = w.top - n.top, dx = w.left - n.left;
      if ((!dy && !dx) || (!near(n.top, n.h) && !near(w.top, w.h))) return;
      n.el.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], SP[spring]);
    });
    was.forEach((w, id) => {
      if (now.has(id) || w.el.isConnected || !near(w.top, w.h)) return;
      const g = w.el;
      g.className = g.className.replace(/\ba-[\w-]+/g, '') + ' is-ghost'; // drop its entrance animation, play the exit
      Object.assign(g.style, { top: `${w.top}px`, left: `${w.left}px`, width: `${w.w}px`, height: `${w.h}px` });
      box.appendChild(g);
      setTimeout(() => g.remove(), SP[spring].duration);
    });
  }, [dep]); // eslint-disable-line react-hooks/exhaustive-deps
}
