import { lazy, memo, startTransition, Suspense, useCallback, useEffect, useState } from 'react';
import { MiniPlayer, PlayerBar, Sidebar, StackScreen, TabBar, TabRoot, useStackPresence } from './components/Shell';
import { authStore, initAuth, isAdmin, useAuth } from './lib/auth';
import { catalogStore, lectureOf, playable, refreshCatalog, warmContent } from './lib/data';
import { load, progressStore } from './lib/player';
import { useDesktop } from './lib/hooks';
import { lsGet, lsSet } from './lib/kv';
import { isStandalone, installMode, usePWA } from './lib/pwa';
import { TABS, useRouter, type Route } from './lib/router';
import { Account } from './screens/Account';
import { Home } from './screens/Home';
import { Library } from './screens/Library';
import { LectureScreen } from './screens/Lecture';
import { SheikhScreen } from './screens/Sheikh';
import { TopicScreen } from './screens/Topic';
import type { FlowStage } from './screens/OnboardingFlow';
import { preloadable, whenIdle } from './lib/lazy';
import { makeBlur } from './lib/blur';
import './components/shell.css';

// perf: code that most launches never need lives in its own chunks → less JS to download + parse on every open.
//  • Admin (admins only): preloaded on idle for admins, renders synchronously once loaded, so it never flashes in.
//  • the onboarding flow (install / sign-in / profile / welcome) + Motion: only fetched when there is no session.
const [Admin, preloadAdmin] = preloadable(() => import('./screens/Admin').then((m) => m.Admin));
const loadFlow = () => import('./screens/OnboardingFlow');
const Flow = lazy(loadFlow);
if (!authStore.get().user) loadFlow().catch(() => {}); // no cached session → we will need it right away

function screenFor(r: Route) {
  switch (r.name) {
    case 'home':
      return <Home />;
    case 'library':
      return <Library />;
    case 'account':
      return <Account />;
    case 'admin':
      return (
        <Suspense fallback={null}>
          <Admin />
        </Suspense>
      );
    case 'sheikh':
      return <SheikhScreen id={r.id} />;
    case 'topic':
      return <TopicScreen id={r.id} />;
    case 'lecture':
      return <LectureScreen id={r.id} t={r.t} />;
  }
}

/** One host per page; `route` is a stable object, so pushing/popping/switching tabs never re-renders the pages that
 *  are already mounted — only the incoming one does work while the transition runs. */
const ScreenHost = memo(function ScreenHost({ route }: { route: Route }) {
  return screenFor(route);
});

type Tab = (typeof TABS)[number];
const TAB_ROUTE = Object.fromEntries(TABS.map((t) => [t, { name: t }])) as Record<Tab, Route>;
/** tabs worth building ahead of time (Admin is rare and code-split → built on first visit) */
const PRERENDER: Tab[] = ['home', 'library', 'account'];

function Main() {
  const stack = useRouter((s) => s.stack);
  const dir = useRouter((s) => s.dir);
  const desktop = useDesktop();
  const tab = stack[0].route.name as Tab;
  // Keep-alive tabs: a tab is mounted on its first visit and then stays mounted (hidden) forever, so coming back to it
  // costs nothing. The other main tabs are pre-rendered one at a time while the app is idle (as a low-priority
  // transition, so they never block a tap) → even the FIRST press on «المكتبة» has nothing left to build.
  const [alive, setAlive] = useState<Tab[]>([tab]);
  if (!alive.includes(tab)) setAlive([...alive, tab]);
  useEffect(() => {
    const next = PRERENDER.find((t) => !alive.includes(t));
    if (!next) return;
    return whenIdle(() => startTransition(() => setAlive((a) => (a.includes(next) ? a : [...a, next]))), 3000);
  }, [alive]);
  // pushed pages: keep at most the top two mounted (memory); the ones underneath are covered anyway
  const [pushed, removePushed] = useStackPresence(stack.slice(1).slice(-2));
  const topKey = stack[stack.length - 1].key;
  const stage = (
    <div className="stage">
      {TABS.filter((t) => alive.includes(t)).map((t) => (
        <TabRoot key={t} active={t === tab} covered={stack.length > 1} dir={dir}>
          <ScreenHost route={TAB_ROUTE[t]} />
        </TabRoot>
      ))}
      {pushed.map(({ e, present, appear }) => (
        <StackScreen key={e.key} id={e.key} isTop={e.key === topKey} present={present} appear={appear} onExited={removePushed}>
          <ScreenHost route={e.route} />
        </StackScreen>
      ))}
    </div>
  );
  if (desktop)
    return (
      <div className="desk">
        <Sidebar />
        {stage}
        <PlayerBar />
      </div>
    );
  return (
    <div className="app">
      {stage}
      <MiniPlayer />
      <TabBar />
    </div>
  );
}

export function App() {
  const ready = useAuth((s) => s.ready);
  const user = useAuth((s) => s.user);
  const isNew = useAuth((s) => s.isNew);
  const installed = usePWA((s) => s.installed);
  const installFlow = usePWA((s) => s.flow);
  const [skipInstall, setSkipInstall] = useState(() => lsGet('install:skipped', false) || isStandalone());
  const [welcome, setWelcome] = useState(false);
  const [profileDone, setProfileDone] = useState(false);

  useEffect(() => {
    // cached session → the app is already on screen; start Firebase (auth restore + catalog refresh) once the first
    // frames are out instead of parsing the SDK in the middle of them. No session → we need auth state right away.
    const boot = () => {
      initAuth();
      refreshCatalog();
    };
    if (authStore.get().user) whenIdle(boot, 800);
    else boot();
    whenIdle(() => isAdmin(authStore.get()) && preloadAdmin().catch(() => {}), 4000);
    // restore the last lecture (paused) → mini player / lock screen ready instantly
    const c = catalogStore.get().catalog;
    const last = lectureOf(c, lsGet('player:last', ''));
    if (last && playable(last)) load(last, c);
    // warm the lecture pages the student is most likely to open (cache only — never a network read): the one in the
    // player and the ones they are in the middle of → they open with their content already there, no skeleton
    whenIdle(() => {
      const recent = Object.entries(progressStore.get().map).sort((a, b) => b[1].at - a[1].at).slice(0, 4).map(([id]) => id);
      for (const id of new Set([last?.id, ...recent])) {
        const l = id ? lectureOf(c, id) : undefined;
        if (l) warmContent(l);
      }
      // …and the blurred backdrop of every sheikh's photo (lecture art), so it is there on the first frame
      for (const s of c.sheikhs) if (s.photo) makeBlur(s.photo);
    }, 5000);
    const onVis = () => document.visibilityState === 'visible' && refreshCatalog();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const onSkipInstall = useCallback(() => {
    lsSet('install:skipped', true);
    setSkipInstall(true);
  }, []);
  const onProfile = useCallback(() => {
    setProfileDone(true);
    setWelcome(true);
  }, []);
  const onWelcome = useCallback(() => {
    setWelcome(false);
    authStore.set({ isNew: false });
  }, []);

  let stage: FlowStage = 'app';
  if (installFlow || (!installed && !skipInstall && installMode() !== 'none')) stage = 'install';
  else if (!ready) stage = 'app';
  else if (!user) stage = 'signin';
  else if (isNew && !profileDone) stage = 'profile';
  else if (welcome) stage = 'welcome';

  // the onboarding flow stays mounted until its last screen has played its exit; then the app mounts
  const inApp = stage === 'app';
  const [flowGone, setFlowGone] = useState(inApp);
  if (!inApp && flowGone) setFlowGone(false);
  const onGone = useCallback(() => setFlowGone(true), []);

  // boot splash stays until auth state is known (instant if a cached session exists)
  if (inApp && !ready) return null;

  return (
    <>
      {!flowGone && (
        <Suspense fallback={null}>
          <Flow stage={stage} onSkipInstall={onSkipInstall} onProfile={onProfile} onWelcome={onWelcome} onGone={onGone} />
        </Suspense>
      )}
      {inApp && flowGone && <Main />}
    </>
  );
}
