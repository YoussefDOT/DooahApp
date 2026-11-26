// Shared-element "fly" transition (FLIP): remember where a thumbnail was, then animate the new element from there.
import { afterPaint } from './anim';
import { SP } from './springs';
import { useLayoutEffect, type RefObject } from 'react';

const rects = new Map<string, { r: DOMRect; at: number }>();

export function captureRect(key: string, el: Element | null) {
  if (el) rects.set(key, { r: el.getBoundingClientRect(), at: Date.now() });
}

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animate `ref` from the rect captured under `key` into its natural place — transform only, so the whole flight runs
 *  on the compositor. It is created paused on its first frame and released with `afterPaint`, in the same frame as the
 *  page slide it belongs to (see StackScreen): the page is drawn first, then everything moves.
 *  (The corner radius used to be animated too. That repainted the whole card — big soft shadow, calligraphy mask,
 *  photo — over and over during the flight and was the main reason opening a lecture dropped frames.) */
export function useFlipFrom(key: string, ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    const hit = rects.get(key);
    const from = hit && Date.now() - hit.at < 1500 ? hit.r : null;
    if (!el || !from || reduce() || !el.animate) return;
    const to = el.getBoundingClientRect();
    if (!to.width) return;
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    el.style.transformOrigin = '50% 50%';
    el.style.zIndex = '20';
    const fly = el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'translate(0px, 0px) scale(1)' }], SP['s62-b18']);
    fly.pause();
    afterPaint(() => fly.playState === 'paused' && fly.play());
    fly.finished.then(
      () => {
        rects.delete(key);
        el.style.zIndex = '';
      },
      () => {},
    );
    // StrictMode / fast unmount: never leave the element frozen mid-flight
    return () => {
      fly.cancel();
      el.style.zIndex = '';
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
