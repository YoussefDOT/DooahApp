// Data layer, optimised for Firebase free tier:
//  • whole catalog = ONE Firestore doc (catalog/main) → 1 read per refresh, refreshed at most every 10 min
//  • lecture content = one doc per lecture, cached forever on device (IndexedDB), keyed by contentVersion
//  • no realtime listeners
import { CATALOG_TTL_MS, DEMO } from '../config';
import { SEED } from '../data/seed';
import type { Progress } from './player';
import type { Catalog, Lecture, LectureContent, Sheikh, Topic } from '../types';
import { firebase } from './firebase';
import { idbGet, idbSet, lsGet, lsSet } from './kv';
import { createStore, useStore } from './store';

const LS_CATALOG = 'catalog:v1';
const LS_FETCHED = 'catalog:fetchedAt';

const cachedCatalog = lsGet<Catalog | null>(LS_CATALOG, null); // parse the (large) cached catalog once on boot, not twice
export const catalogStore = createStore<{ catalog: Catalog; source: 'seed' | 'cache' | 'server'; missingRemote: boolean }>({
  catalog: cachedCatalog ?? SEED,
  source: cachedCatalog ? 'cache' : 'seed',
  missingRemote: false,
});

export const useCatalog = () => useStore(catalogStore, (s) => s.catalog);

function save(c: Catalog) {
  lsSet(LS_CATALOG, c);
  catalogStore.set({ catalog: c });
}

export async function refreshCatalog(force = false) {
  if (DEMO) return;
  const last = lsGet<number>(LS_FETCHED, 0);
  if (!force && Date.now() - last < CATALOG_TTL_MS) return;
  try {
    const { db } = await firebase();
    const { doc, getDoc } = await import('firebase/firestore/lite');
    const snap = await getDoc(doc(db, 'catalog', 'main'));
    lsSet(LS_FETCHED, Date.now());
    if (!snap.exists()) {
      catalogStore.set({ missingRemote: true });
      return;
    }
    const c = snap.data() as Catalog;
    catalogStore.set({ source: 'server', missingRemote: false });
    if (c.version !== catalogStore.get().catalog.version || catalogStore.get().source !== 'server') save(c);
  } catch (e) {
    console.warn('catalog refresh failed (using cache)', e);
  }
}

/** Admin mutation: read-modify-write in a transaction (version bump → every device picks it up on next refresh). */
export async function mutateCatalog(fn: (c: Catalog) => Catalog | void) {
  if (DEMO) {
    const c = structuredClone(catalogStore.get().catalog);
    const next = fn(c) ?? c;
    next.version++;
    next.updatedAt = Date.now();
    save(next);
    return;
  }
  const { db } = await firebase();
  const { doc, runTransaction } = await import('firebase/firestore/lite');
  const ref = doc(db, 'catalog', 'main');
  const next = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists() ? (snap.data() as Catalog) : structuredClone(SEED);
    const c = structuredClone(cur);
    const out = fn(c) ?? c;
    out.version = (snap.exists() ? cur.version : 0) + 1;
    out.updatedAt = Date.now();
    tx.set(ref, out);
    return out;
  });
  lsSet(LS_FETCHED, Date.now());
  catalogStore.set({ missingRemote: false, source: 'server' });
  save(next);
}

// ——— content ———
const memo = new Map<string, LectureContent>();

const contentKey = (l: Lecture) => `content:${l.id}:${l.contentVersion ?? 0}`;
/** already in memory? (lets a lecture page render its content on the very first frame) */
export const peekContent = (l: Lecture): LectureContent | undefined => memo.get(contentKey(l));
/** device cache → memory, never the network (keeps Firestore reads at zero; used to pre-warm likely lectures on idle) */
export async function warmContent(l: Lecture) {
  const key = contentKey(l);
  if (!l.contentVersion || memo.has(key)) return;
  const cached = await idbGet<LectureContent>(key);
  if (cached && !memo.has(key)) memo.set(key, cached);
}

export async function loadContent(l: Lecture): Promise<LectureContent | null> {
  const v = l.contentVersion ?? 0;
  if (!v) return null;
  const key = `content:${l.id}:${v}`;
  if (memo.has(key)) return memo.get(key)!;
  const cached = await idbGet<LectureContent>(key);
  if (cached) {
    memo.set(key, cached);
    return cached;
  }
  let c: LectureContent | null = null;
  if (!DEMO) {
    try {
      const { db } = await firebase();
      const { doc, getDoc } = await import('firebase/firestore/lite');
      const snap = await getDoc(doc(db, 'content', l.id));
      if (snap.exists()) c = snap.data() as LectureContent;
    } catch (e) {
      console.warn('content fetch failed', e);
    }
  }
  if (!c) {
    // bundled fallback (shipped with the app for seeded lectures)
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}content/${l.id}.json`);
      if (r.ok) c = await r.json();
    } catch {
      /* offline */
    }
  }
  if (c) {
    memo.set(key, c);
    idbSet(key, c);
  }
  return c;
}

// ——— selectors ———
export const sheikhOf = (c: Catalog, id: string): Sheikh | undefined => c.sheikhs.find((s) => s.id === id);
export const topicOf = (c: Catalog, id: string): Topic | undefined => c.topics.find((t) => t.id === id);
export const lectureOf = (c: Catalog, id: string): Lecture | undefined => c.lectures.find((l) => l.id === id);
export const byDateDesc = (a: Lecture, b: Lecture) => b.date.localeCompare(a.date) || (b.order ?? 0) - (a.order ?? 0);
export const playable = (l: Lecture) => !!l.audio && l.status !== 'placeholder';
/** «جديد»: uploaded in the last 7 days */
export const NEW_DAYS = 7;
export const isNew = (l: Lecture) => playable(l) && Date.now() - (l.addedAt ?? Date.parse(l.date)) < NEW_DAYS * 86400000;
export const featured = (c: Catalog) => c.lectures.filter((l) => l.featured && playable(l)).sort((a, b) => (b.featuredAt ?? 0) - (a.featuredAt ?? 0));

/** «محاضرات مميزة»: pinned first, then newest */
export const specials = (c: Catalog) => c.lectures.filter((l) => (l.special || l.pinned) && playable(l)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byDateDesc(a, b));

// ——— study progress (courses) ———
/** a lesson counts as heard once ~90% listened */
export const heard = (p?: { t: number; d: number }) => !!p && !!p.d && p.t / p.d >= 0.9;
export const lessonsOf = (c: Catalog, topicId: string) => c.lectures.filter((l) => l.topicId === topicId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.date.localeCompare(b.date));
/** heard count + the lesson to continue with (first started-but-unfinished, else first unheard playable) */
export function topicProgress(c: Catalog, topicId: string, map: Progress) {
  const ls = lessonsOf(c, topicId);
  const done = ls.filter((l) => heard(map[l.id])).length;
  const started = ls.some((l) => map[l.id]);
  const next = ls.find((l) => playable(l) && map[l.id] && !heard(map[l.id])) ?? ls.find((l) => playable(l) && !heard(map[l.id]));
  return { total: ls.length, done, started, next };
}
/** topics grouped by course, in course order */
export function courses(c: Catalog) {
  const m = new Map<string, Topic[]>();
  for (const t of c.topics) if (t.course) m.set(t.course, [...(m.get(t.course) ?? []), t]);
  return [...m].map(([title, ts]) => ({ title, topics: ts.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) }));
}
