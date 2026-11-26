// Hash router with an in-memory stack → native-feeling push/pop transitions, browser back works.
import { holdMotion } from './lazy';
import { createStore, useStore } from './store';

export type Route =
  | { name: 'home' }
  | { name: 'library' }
  | { name: 'account' }
  | { name: 'admin' }
  | { name: 'sheikh'; id: string }
  | { name: 'topic'; id: string }
  | { name: 'lecture'; id: string; t?: number };

export const TABS = ['home', 'library', 'account', 'admin'] as const;

export function parse(hash: string): Route {
  const [path, q] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const t = q ? Number(new URLSearchParams(q).get('t')) || undefined : undefined;
  if (parts[0] === 'sheikh' && parts[1]) return { name: 'sheikh', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'topic' && parts[1]) return { name: 'topic', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'lecture' && parts[1]) return { name: 'lecture', id: decodeURIComponent(parts[1]), t };
  if (parts[0] === 'library') return { name: 'library' };
  if (parts[0] === 'account') return { name: 'account' };
  if (parts[0] === 'admin') return { name: 'admin' };
  return { name: 'home' };
}

export function href(r: Route): string {
  switch (r.name) {
    case 'sheikh':
      return `#/sheikh/${encodeURIComponent(r.id)}`;
    case 'topic':
      return `#/topic/${encodeURIComponent(r.id)}`;
    case 'lecture':
      return `#/lecture/${encodeURIComponent(r.id)}${r.t ? `?t=${Math.floor(r.t)}` : ''}`;
    case 'home':
      return '#/';
    default:
      return `#/${r.name}`;
  }
}

const isTab = (r: Route) => (TABS as readonly string[]).includes(r.name);
const keyOf = (r: Route) => href(r).split('?')[0];

type Entry = { route: Route; key: string; idx: number };
type RouterState = { stack: Entry[]; dir: 1 | -1 };

let counter = 0;
const initial = parse(location.hash);
const base: Entry = { route: isTab(initial) ? initial : { name: 'home' }, key: 'root:' + (isTab(initial) ? initial.name : 'home'), idx: 0 };
const initStack = isTab(initial) ? [base] : [base, { route: initial, key: keyOf(initial) + ++counter, idx: 1 }];

export const routerStore = createStore<RouterState>({ stack: initStack, dir: 1 });
export const useRouter = <S,>(sel: (s: RouterState) => S) => useStore(routerStore, sel);
export const useTop = () => useRouter((s) => s.stack[s.stack.length - 1]);

// keep history in sync: every stack level has its own history entry
history.replaceState({ idx: initStack.length - 1 }, '', initStack.length > 1 ? href(initial) : location.hash || '#/');

addEventListener('popstate', (e) => {
  const idx = (e.state?.idx as number) ?? 0;
  const { stack } = routerStore.get();
  const r = parse(location.hash);
  // a page is about to slide: deferred work waits from this instant (the transition refines the estimate, lib/lazy.ts)
  if (idx !== stack.length - 1) holdMotion(900);
  if (idx < stack.length - 1) {
    routerStore.set({ stack: stack.slice(0, idx + 1), dir: -1 });
  } else if (idx > stack.length - 1) {
    routerStore.set({ stack: [...stack, { route: r, key: keyOf(r) + ++counter, idx }], dir: 1 });
  } else if (keyOf(r) !== keyOf(stack[stack.length - 1].route)) {
    routerStore.set({ stack: [...stack.slice(0, -1), { route: r, key: keyOf(r) + ++counter, idx }], dir: 1 });
  }
});

export function push(r: Route) {
  const { stack } = routerStore.get();
  if (isTab(r)) return switchTab(r);
  const top = stack[stack.length - 1];
  if (keyOf(top.route) === keyOf(r)) return;
  const idx = stack.length;
  holdMotion(900);
  history.pushState({ idx }, '', href(r));
  routerStore.set({ stack: [...stack, { route: r, key: keyOf(r) + ++counter, idx }], dir: 1 });
}

export function back() {
  const { stack } = routerStore.get();
  if (stack.length > 1) history.back();
}

/** Tabs reset the stack (like iOS tab bar re-tap). */
export function switchTab(r: Route) {
  const { stack } = routerStore.get();
  const depth = stack.length - 1;
  const go = () => {
    history.replaceState({ idx: 0 }, '', href(r));
    routerStore.set({ stack: [{ route: r, key: 'root:' + r.name, idx: 0 }], dir: depth ? -1 : 1 });
  };
  if (depth > 0) {
    const once = () => {
      removeEventListener('popstate', once);
      go();
    };
    // popstate handler above runs first, then we replace root
    addEventListener('popstate', once);
    history.go(-depth);
  } else go();
}
