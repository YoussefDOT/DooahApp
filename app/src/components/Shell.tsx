import { spring } from 'motion';
import { ChevronLeft, Home as HomeIcon, Library as LibIcon, Loader2, Pause, Play, RotateCcw, RotateCw, Shield, UserRound, X } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { ScreenActive, afterPaint, reducedMotion, useExit, useGlide } from '../lib/anim';
import { isAdmin, useAuth } from '../lib/auth';
import { sheikhOf, useCatalog } from '../lib/data';
import { haptic, useDesktop } from '../lib/hooks';
import { afterMotion, holdMotion, whenIdle } from '../lib/lazy';
import { close, seekBy, toggle, usePlayer } from '../lib/player';
import { SpeedMenu } from './SpeedMenu';
import { back, push, switchTab, useRouter, type Route } from '../lib/router';
import { Avatar, Logo } from './ui';
import { Scrubber } from './Scrubber';
import { PrayerPanel } from './PrayerCard';
import './shell.css';

const NAV = [
  { name: 'home', label: 'الرئيسية', icon: HomeIcon },
  { name: 'library', label: 'المكتبة', icon: LibIcon },
  { name: 'account', label: 'حسابي', icon: UserRound },
  { name: 'admin', label: 'الإدارة', icon: Shield, admin: true },
] as const;

function useRootTab() {
  return useRouter((s) => s.stack[0].route.name);
}

export function TabBar() {
  const root = useRootTab();
  const depth = useRouter((s) => s.stack.length - 1);
  const admin = useAuth(isAdmin);
  return (
    <nav className="tabbar" aria-label="التنقل">
      {NAV.filter((n) => !('admin' in n) || admin).map((n) => {
        const on = root === n.name;
        return (
          <button
            key={n.name}
            className={`tab ${on ? 'on' : ''}`}
            aria-current={on ? 'page' : undefined}
            onClick={() => {
              haptic();
              // tapping the tab you are already on → back to the top (iOS tab-bar convention)
              if (on && depth === 0) document.querySelector('.stage > .stack-scr:not(.is-pushed):not([data-off]) .scr')?.scrollTo({ top: 0, behavior: 'smooth' });
              else switchTab({ name: n.name } as Route);
            }}
          >
            <span className="tab-ic">
              <n.icon size={23} strokeWidth={on ? 2.4 : 2} />
            </span>
            <span>{n.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function Sidebar() {
  const root = useRootTab();
  const admin = useAuth(isAdmin);
  const user = useAuth((s) => s.user);
  const pill = useGlide<HTMLSpanElement>(root);
  return (
    <aside className="side">
      <div className="side-brand">
        <Logo size={40} />
        <div>
          <b>الدعاة</b>
          <span>مجالس العلم</span>
        </div>
      </div>
      <nav className="side-nav">
        {NAV.filter((n) => !('admin' in n) || admin).map((n) => {
          const on = root === n.name;
          return (
            <button key={n.name} className={`side-item ${on ? 'on' : ''}`} onClick={() => switchTab({ name: n.name } as Route)}>
              {on && <span ref={pill} className="side-on" />}
              <n.icon size={20} />
              <span>{n.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="side-sep" />
      <PrayerPanel />
      {user && (
        <button className="side-user" onClick={() => switchTab({ name: 'account' })}>
          <Avatar src={user.photo} size={36} />
          <span className="side-user-t">
            <b>{user.name}</b>
            <small>حسابي</small>
          </span>
          <ChevronLeft size={16} className="side-user-chev" />
        </button>
      )}
    </aside>
  );
}

/** Mobile floating mini player above the tab bar (drag-free, tap opens full lecture page). */
export function MiniPlayer() {
  const cur = usePlayer((s) => s.lecture);
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading && s.playing);
  const c = useCatalog();
  const top = useRouter((s) => s.stack[s.stack.length - 1].route);
  const hidden = !cur || (top.name === 'lecture' && top.id === cur.id);
  // perf: the bar is frosted glass — animating it while a page slides underneath means two blurred things moving at
  // once. It leaves quickly (before the incoming page starts to move) and comes back once the slide has landed.
  const [show, setShow] = useState(!hidden);
  useEffect(() => {
    if (hidden) return setShow(false);
    return afterMotion(() => setShow(true));
  }, [hidden]);
  const { mounted, leaving } = useExit(show && !hidden, 220);
  // keep showing the lecture that is on its way out while the bar slides away
  const last = useRef(cur);
  if (cur) last.current = cur;
  const l = cur ?? last.current;
  if (!mounted || !l) return null;
  const sh = sheikhOf(c, l.sheikhId);
  return (
    <div className={`mini ${leaving ? 'is-leaving' : ''}`}>
      <button className="mini-main" onClick={() => push({ name: 'lecture', id: l.id })}>
        <Avatar src={sh?.photo} size={42} />
        <span className="mini-text">
          <b>{l.title}</b>
          <span>الشيخ {sh?.name}</span>
        </span>
      </button>
      <button className="mini-btn" onClick={() => { haptic(); seekBy(-15); }} aria-label="رجوع ١٥ ثانية"><RotateCw size={20} /></button>
      <button className="mini-play" onClick={() => { haptic(); toggle(); }} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
        {loading ? <Loader2 size={20} className="spin" /> : playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
      </button>
      <button className="mini-close" onClick={() => { haptic(); close(); }} aria-label="إغلاق المشغّل"><X size={16} /></button>
      <MiniProgress />
    </div>
  );
}

/** perf: the only part that follows the audio clock (4 updates/s) — the rest of the mini player doesn't re-render */
function MiniProgress() {
  const pct = usePlayer((s) => (s.duration ? s.time / s.duration : 0));
  return <span className="mini-prog" style={{ transform: `scaleX(${pct})` }} />;
}

/** Desktop bottom player bar (Apple Music / Spotify desktop pattern). */
export function PlayerBar() {
  const cur = usePlayer((s) => s.lecture);
  const playing = usePlayer((s) => s.playing);
  const c = useCatalog();
  const { mounted, leaving } = useExit(!!cur, 500);
  const last = useRef(cur);
  if (cur) last.current = cur;
  const l = cur ?? last.current;
  if (!mounted || !l) return null;
  const sh = sheikhOf(c, l.sheikhId);
  return (
    <div className={`pbar ${leaving ? 'is-leaving' : ''}`}>
      <button className="pbar-info" onClick={() => push({ name: 'lecture', id: l.id })}>
        <Avatar src={sh?.photo} size={48} />
        <span className="mini-text">
          <b>{l.title}</b>
          <span>الشيخ {sh?.name}</span>
        </span>
      </button>
      <div className="pbar-mid">
        <div className="pbar-btns">
          <button className="mini-btn" onClick={() => seekBy(-15)} aria-label="رجوع ١٥ ثانية"><RotateCw size={20} /></button>
          <button className="mini-play big" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
            {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" style={{ transform: 'scaleX(-1)' }} />}
          </button>
          <button className="mini-btn" onClick={() => seekBy(30)} aria-label="تقديم ٣٠ ثانية"><RotateCcw size={20} /></button>
        </div>
        <Scrubber />
      </div>
      <div className="pbar-end">
        <SpeedMenu />
        <button className="mini-close" onClick={close} aria-label="إغلاق المشغّل"><X size={16} /></button>
      </div>
    </div>
  );
}

// ——— stack transitions on the compositor ———
// Screen pushes/pops are driven by WAAPI with Motion's own spring curves (sampled into CSS linear()), so they run on
// the browser's compositor thread and keep gliding at full frame rate while React mounts the incoming page. Motion's
// own acceleration is skipped whenever a page holds layout-animated children, which pushed the slide back onto the
// main thread — that is what made page transitions stutter, even on fast machines.
const easeCache = new Map<string, { duration: number; easing: string }>();
function springTiming(duration: number, bounce: number, velocity = 0) {
  const key = `${duration}|${bounce}|${velocity}`;
  let t = easeCache.get(key);
  if (!t) {
    const [ms, easing] = spring({ keyframes: [0, 1], duration: duration * 1000, bounce, velocity }).toString().split(/ms /);
    t = { duration: +ms, easing };
    if (!velocity) easeCache.set(key, t);
  }
  return t;
}
const tween = (seconds: number) => ({ duration: seconds * 1000, easing: 'ease-in-out' });

type Pose = { x?: string; y?: number; s?: number; o?: number };
const frame = (p: Pose) => ({
  // at rest → 'none', exactly what Motion wrote before
  transform: (p.x ?? '0px') === '0px' && !p.y && (p.s ?? 1) === 1 ? 'none' : `translateX(${p.x ?? '0px'}) translateY(${p.y ?? 0}px) scale(${p.s ?? 1})`,
  opacity: String(p.o ?? 1),
});

const poses = new WeakMap<HTMLElement, Pose>();
/** Move `el` to `to` — from `from`, from its resting pose, or (only when interrupted mid-flight) from wherever it is now.
 *  The resting case never reads computed style, so starting a transition doesn't force an extra style/layout pass. */
function moveTo(el: HTMLElement, prev: Animation | undefined, to: Pose, timing: { duration: number; easing: string }, from?: Pose) {
  let start: { transform: string; opacity: string };
  if (from) start = frame(from);
  else if (prev && prev.playState === 'running') {
    const cs = getComputedStyle(el);
    start = { transform: cs.transform, opacity: cs.opacity };
  } else start = frame(poses.get(el) ?? {});
  prev?.cancel();
  poses.set(el, to);
  const end = frame(to);
  el.style.transform = end.transform;
  el.style.opacity = end.opacity;
  return el.animate?.([start, end], timing);
}

/** Animate the CSS `translate` property (swipe-back release) with a Motion spring, on the compositor. */
function springTranslate(el: HTMLElement, from: number, to: number, opts: { duration: number; bounce: number; velocity: number }) {
  const t = springTiming(opts.duration, opts.bounce, from === to ? 0 : opts.velocity / (to - from));
  el.style.translate = `${to}px 0`;
  return el.animate?.([{ translate: `${from}px 0` }, { translate: `${to}px 0` }], t);
}

const REST = { duration: 0, easing: 'linear' };
/** the page a pushed screen sits on: the pushed page before it, else the visible tab root */
const under = (el: HTMLElement) => {
  const p = el.previousElementSibling;
  return p?.classList.contains('is-pushed') ? p : el.parentElement?.querySelector(':scope > .stack-scr:not(.is-pushed):not([data-off])') ?? null;
};

/** A tab's root page. Tabs are KEPT ALIVE: once mounted (on first visit, or pre-rendered on idle by App.tsx) a tab
 *  is never unmounted — switching tabs only flips `data-off` (painting on/off) and plays a compositor fade, so there is
 *  no React mount and no JS animation on the tap. Showing a tab also replays its CSS entrance animations
 *  (`data-replay`, styles/anim.css) and it was scrolled back to the top when it was hidden, so a switch looks exactly
 *  like a fresh open.
 *  While a pushed page covers it the root parallaxes (18%) under a dim layer. */
export const TabRoot = memo(function TabRoot({ children, active, covered, dir }: { children: ReactNode; active: boolean; covered: boolean; dir: 1 | -1 }) {
  const desktop = useDesktop();
  const ref = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation>();
  const reduce = reducedMotion();
  const fade = desktop || reduce;
  // Under a pushed page the tab parallaxes 18% (phones). It is NOT scaled there: a layer that ends an animation at a
  // new scale gets its whole content re-rasterised at that resolution — once when the push lands and again when you
  // come back — which showed up as stutter at the end of the back slide. (Desktop fades instead, and keeps the 0.98.)
  const target: Pose = { x: !covered || fade ? '0px' : '18%', s: covered && fade ? 0.98 : 1 };
  const targetKey = `${target.x}|${target.s}`;
  const timing = springTiming(0.4, 0);
  const mounted = useRef(false);
  const wasActive = useRef(active);
  const lastKey = useRef(targetKey);
  // what the page's timers see (ScreenActive): off the moment it is covered/hidden, back on only after the page on
  // top has finished sliding away — a clock ticking under a slide is a re-render + an animation in the middle of it
  const [live, setLive] = useState(active && !covered);
  useEffect(() => {
    if (!active || covered) return setLive(false);
    return afterMotion(() => setLive(true));
  }, [active, covered]);

  useLayoutEffect(() => {
    const el = ref.current!;
    if (!mounted.current) {
      // first mount: the tab the app opened on is simply there; pre-rendered tabs start hidden
      mounted.current = true;
      poses.set(el, active ? target : {});
      if (active) Object.assign(el.style, frame(target));
      else {
        el.setAttribute('data-off', '');
        // pre-rendered in the background: its painting is off, so the browser would leave its style + layout (Arabic
        // text shaping is the slow part) for the first tap. Do it now instead, on idle, a few times over — the page's
        // lists arrive in batches (useGrow), so each pass only lays out what was added since the last one.
        let passes = 12;
        const warm = () => {
          if (!el.isConnected || !el.hasAttribute('data-off')) return;
          void el.querySelector('.scr')?.scrollHeight;
          if (--passes > 0) whenIdle(warm, 500);
        };
        whenIdle(warm, 800);
      }
      return;
    }
    if (active !== wasActive.current) {
      wasActive.current = active;
      lastKey.current = targetKey;
      el.removeAttribute('data-dim');
      if (active) {
        el.removeAttribute('data-off');
        el.removeAttribute('data-covered');
        // replay the page's entrance animations: switch them off, flush styles once, switch them back on
        // (a CSS animation only restarts when its name leaves and re-enters the computed style)
        el.setAttribute('data-replay', '');
        void el.offsetWidth;
        el.removeAttribute('data-replay');
        if (dir === 1) anim.current = moveTo(el, anim.current, target, timing, { o: 0, y: reduce ? 0 : 8 });
        else {
          anim.current?.cancel();
          poses.set(el, target);
          Object.assign(el.style, frame(target));
        }
      } else {
        const a = (anim.current = moveTo(el, anim.current, { ...(poses.get(el) ?? {}), o: 0 }, tween(0.1)));
        let done = false;
        const hide = () => {
          if (done || anim.current !== a) return;
          done = true;
          // next time it opens like a fresh page: back to the top, carousels back to their start. Done now, while
          // nobody is waiting, so the tap that shows this tab again has no layout to read.
          el.querySelectorAll<HTMLElement>('.scr, .no-scrollbar').forEach((x) => {
            if (x.scrollTop) x.scrollTop = 0;
            if (x.scrollLeft) x.scrollLeft = 0;
          });
          el.setAttribute('data-off', '');
          a?.cancel();
          poses.set(el, {});
          Object.assign(el.style, frame({}));
        };
        if (a) a.finished.then(hide, () => {});
        setTimeout(hide, 350); // backgrounded pages don't tick animations — never leave a faded-out tab on top
      }
      return;
    }
    if (!active || lastKey.current === targetKey) return;
    // a page was pushed on top / popped off: parallax + dim under it
    lastKey.current = targetKey;
    const go = () => {
      if (lastKey.current !== targetKey) return; // changed again while waiting
      el.toggleAttribute('data-dim', covered);
      // `data-covered` freezes the page's decorative loops (global.css). It goes on as the cover starts and comes off
      // only once the page on top has slid away, so this page is a single still picture for the whole ride — every
      // loop left running under a slide is one more layer the GPU has to animate at the same time.
      if (covered) el.setAttribute('data-covered', '');
      else afterMotion(() => lastKey.current === targetKey && el.removeAttribute('data-covered'));
      // same clock as the page on top (0.5 s in, 0.42 s out), so both layers come to rest on the same frame
      anim.current = moveTo(el, anim.current, target, reduce ? REST : springTiming(covered ? 0.5 : 0.42, 0));
    };
    // move together with the page on top, which starts one frame later (see StackScreen: push and pop both wait
    // until what is about to be shown has been drawn)
    afterPaint(go);
  }, [active, targetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className="stack-scr">
      <ScreenActive.Provider value={live && active && !covered}>{children}</ScreenActive.Provider>
      <div className="stack-dim" />
    </div>
  );
});

export type StackItem<E> = { e: E; present: boolean; appear: boolean };
/** Presence for the pushed pages: entries that left the stack stay rendered (`present: false`) until their exit
 *  animation calls `remove(key)`. Entries that were already there on the very first render don't animate in. */
export function useStackPresence<E extends { key: string }>(entries: E[]) {
  const list = useRef<StackItem<E>[] | null>(null);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const prev = list.current;
  const next: StackItem<E>[] = [];
  for (const it of prev ?? []) {
    const live = entries.find((e) => e.key === it.e.key);
    next.push(live ? { e: live, present: true, appear: it.appear } : it.present ? { ...it, present: false } : it);
  }
  for (const e of entries) if (!next.some((it) => it.e.key === e.key)) next.push({ e, present: true, appear: prev !== null });
  list.current = next;
  const remove = useRef((key: string) => {
    list.current = (list.current ?? []).filter((it) => it.present || it.e.key !== key);
    bump();
  }).current;
  return [next, remove] as const;
}

/** Pushed-screen wrapper: slides in from the left (RTL), the page under it parallaxes; drag from right edge to go back.
 *  The swipe gesture writes the separate CSS `translate` property directly (no React re-render per move),
 *  which composes with the transition's `transform`. */
export const StackScreen = memo(function StackScreen({ children, id, isTop, present, appear, onExited }: { children: ReactNode; id: string; isTop: boolean; present: boolean; appear: boolean; onExited: (key: string) => void }) {
  const desktop = useDesktop();
  const ref = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation>();
  const reduce = reducedMotion();
  const fade = desktop || reduce;

  // same poses + springs as before (spring 0.5; exit spring 0.42 / fade 0.18s)
  const target: Pose = fade ? {} : { x: isTop ? '0px' : '18%' };
  const targetKey = `${target.x}|${target.s}`;
  const timing = springTiming(0.5, 0);

  // Entrance in two beats. (1) On mount the page sits in place but invisible (opacity 0.01), so the browser lays it
  // out, paints and rasterises it — the slow part — while nothing is moving. (2) One frame later (afterPaint) the slide
  // starts, on the compositor, with every frame of it visible. Starting the slide in the mount task instead lets the
  // heavy first frame eat the beginning of the animation (it looked like "a few frames, then it's there").
  // `data-moving` (shell.css) switches the page's glass blurs off while it travels.
  const started = useRef(!appear);
  useLayoutEffect(() => {
    const el = ref.current!;
    poses.set(el, target);
    if (!appear) {
      Object.assign(el.style, frame(target));
      return;
    }
    // reduced motion: transforms jump and only opacity animates
    const initial: Pose = fade ? { o: 0, y: reduce ? 0 : 12 } : { x: '-100%' };
    Object.assign(el.style, { transform: 'none', opacity: '0.01' });
    el.setAttribute('data-moving', '');
    holdMotion(1200); // nothing else renders until this page has landed (refined below once the slide starts)
    afterPaint(() => {
      if (started.current || !el.isConnected) return;
      started.current = true;
      holdMotion(timing.duration);
      const a = (anim.current = moveTo(el, anim.current, poses.get(el) ?? target, timing, initial));
      (a ? a.finished : Promise.resolve()).then(() => anim.current === a && el.removeAttribute('data-moving'), () => {});
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lastKey = useRef(targetKey);
  useLayoutEffect(() => {
    if (lastKey.current === targetKey || !present) return;
    lastKey.current = targetKey;
    const el = ref.current!;
    const go = () => {
      if (lastKey.current !== targetKey) return;
      if (!started.current) return void poses.set(el, target); // still waiting to enter: it will slide to this pose
      // loops frozen while covered and during both rides (same as TabRoot)
      if (!isTop) el.setAttribute('data-covered', '');
      else afterMotion(() => lastKey.current === targetKey && el.removeAttribute('data-covered'));
      anim.current = moveTo(el, anim.current, target, reduce ? REST : timing);
    };
    afterPaint(go);
  }, [targetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (present) return;
    const el = ref.current;
    if (!el || !started.current) {
      started.current = true; // popped before it ever appeared
      return onExited(id);
    }
    // Going back in two beats too. While this page covered the one underneath, the browser was free to drop that
    // page's pixels (it could not be seen). (1) Make this page a hair see-through for one frame, which forces the page
    // underneath to be drawn again; (2) then slide away. Sliding first made the GPU draw the old page mid-animation.
    el.setAttribute('data-moving', '');
    el.style.opacity = '0.99';
    holdMotion(800);
    let done = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const remove = () => !done && ((done = true), onExited(id));
    afterPaint(() => {
      if (done) return;
      holdMotion(fade ? 180 : 420);
      const a = fade ? moveTo(el, anim.current, { o: 0, y: reduce ? 0 : 12 }, tween(0.18)) : moveTo(el, anim.current, { x: '-100%' }, springTiming(0.42, 0));
      anim.current = a;
      if (!a) return remove();
      a.finished.then(remove, () => {});
      // backgrounded tabs don't tick animation timelines — never leave a dead screen mounted
      t = setTimeout(remove, Number(a.effect?.getTiming().duration ?? 0) + 250);
    });
    return () => clearTimeout(t);
  }, [present]); // eslint-disable-line react-hooks/exhaustive-deps

  // RTL edge-swipe back (from the right edge, like Arabic iOS)
  useEffect(() => {
    const el = ref.current;
    if (!el || desktop) return;
    let start: { x: number; y: number; t: number } | null = null;
    let tracking = false;
    let cur = 0;
    let settle: Animation | undefined;
    let last: { x: number; t: number }[] = [];
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      const w = window.innerWidth;
      if (e.clientX < w - 28) return;
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      last = [{ x: e.clientX, t: e.timeStamp }];
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = start.x - e.clientX; // positive = dragging leftward (back in RTL)
      if (!tracking && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - start.y)) {
        tracking = true;
        el.setPointerCapture(e.pointerId);
        settle?.cancel();
        under(el)?.removeAttribute('data-covered'); // the page underneath is about to be revealed
      }
      if (tracking) {
        cur = Math.max(0, dx) * -1;
        el.style.translate = `${cur}px 0`;
        last.push({ x: e.clientX, t: e.timeStamp });
        if (last.length > 5) last.shift();
      }
    };
    const up = () => {
      if (tracking) {
        const a = last[0], b = last[last.length - 1];
        const v = b && a && b.t !== a.t ? ((a.x - b.x) / (b.t - a.t)) * 1000 : 0; // px/s leftward
        const projected = -cur + (v / 1000) * 0.998 / (1 - 0.998);
        if (projected > window.innerWidth * 0.45) {
          settle = springTranslate(el, cur, -window.innerWidth, { duration: 0.35, bounce: 0, velocity: -v });
          cur = -window.innerWidth;
          setTimeout(back, 120);
        } else {
          const s = (settle = springTranslate(el, cur, 0, { duration: 0.4, bounce: 0.15, velocity: -v }));
          s?.finished.then(() => settle === s && under(el)?.setAttribute('data-covered', ''), () => {});
          cur = 0;
        }
      }
      start = null;
      tracking = false;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [desktop]);

  return (
    <div ref={ref} className="stack-scr is-pushed">
      <ScreenActive.Provider value={isTop && present}>{children}</ScreenActive.Provider>
    </div>
  );
});

export { back };
