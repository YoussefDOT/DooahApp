// Code-split screens that never flash: preload them on idle, and once loaded they render synchronously
// (React.lazy alone would suspend for a tick on every first mount, even when the chunk is already cached).
import { createElement, lazy, useState, type ComponentType } from 'react';

// ——— "a page transition is running" gate ———
// While a page slides in/out nothing else should touch the page: rendering more rows, committing freshly loaded
// content or attaching audio during the slide makes the browser re-draw a layer that is being animated, and on phones
// that work shares the GPU with the animation itself → dropped frames. So transitions call holdMotion(), and all
// deferred work (whenIdle, afterMotion) waits for it to land.
let busyUntil = 0;
/** a transition will be running for the next `ms` (replaces the previous estimate) */
export const holdMotion = (ms: number) => {
  busyUntil = performance.now() + ms;
};
const motionLeft = () => Math.max(0, busyUntil - performance.now());

/** run `fn` now, or as soon as the running page transition has landed; returns a cancel fn */
export function afterMotion(fn: () => void) {
  let id: ReturnType<typeof setTimeout> | undefined;
  const tryRun = () => {
    const left = motionLeft();
    if (left > 0) id = setTimeout(tryRun, left + 16);
    else fn();
  };
  tryRun();
  return () => clearTimeout(id);
}

/** run when the main thread is free and no page transition is running (falls back to a short timeout on Safari);
 *  returns a cancel fn */
export function whenIdle(fn: () => void, timeout = 1500) {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  let cancel = () => {};
  let dead = false;
  const run = () => {
    if (dead) return;
    if (motionLeft() > 0) cancel = afterMotion(schedule);
    else fn();
  };
  const schedule = () => {
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout });
      cancel = () => w.cancelIdleCallback?.(id);
    } else {
      const id = setTimeout(run, 200);
      cancel = () => clearTimeout(id);
    }
  };
  schedule();
  return () => {
    dead = true;
    cancel();
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function preloadable<P extends Record<string, any>>(load: () => Promise<ComponentType<P>>) {
  let Loaded: ComponentType<P> | null = null;
  let p: Promise<ComponentType<P>> | null = null;
  const preload = () =>
    (p ??= load().then(
      (m) => (Loaded = m),
      (e) => {
        p = null; // let a later attempt retry (e.g. came back online)
        throw e;
      },
    ));
  const Lazy = lazy(() => preload().then((m) => ({ default: m })));
  function Screen(props: P) {
    // pick once per mount: switching Lazy → Loaded later would remount the subtree and drop its state
    const [C] = useState(() => Loaded ?? Lazy);
    return createElement(C as ComponentType<P>, props);
  }
  return [Screen, preload] as const;
}
