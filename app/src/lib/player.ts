// One global <audio> element + Media Session → lock screen / Control Center / headphones / car controls.
import type { Catalog, Chapter, Lecture } from '../types';
import { num } from './format';
import { lsGet, lsSet } from './kv';
import { createStore, useStore } from './store';

type PlayerState = {
  lecture: Lecture | null;
  playing: boolean;
  loading: boolean;
  time: number;
  duration: number;
  rate: number;
  error: string | null;
};

/** Telegram-style presets shown in the speed menu (slider allows any 0.5–2 step of 0.1). */
export const RATES = [
  { v: 0.5, label: 'بطيء' },
  { v: 1, label: 'عادي' },
  { v: 1.2, label: 'متوسط' },
  { v: 1.5, label: 'سريع' },
  { v: 1.7, label: 'سريع جدًا' },
  { v: 2, label: 'فائق السرعة' },
];
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;

export const playerStore = createStore<PlayerState>({
  lecture: null,
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  rate: lsGet('player:rate', 1),
  error: null,
});
export const usePlayer = <S,>(sel: (s: PlayerState) => S) => useStore(playerStore, sel);

const audio = typeof Audio !== 'undefined' ? new Audio() : (null as unknown as HTMLAudioElement);
if (audio) {
  audio.preload = 'metadata';
  // load() resets playbackRate to defaultPlaybackRate — keep both on the chosen speed so a new lecture plays at it
  audio.defaultPlaybackRate = audio.playbackRate = playerStore.get().rate;
  (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
}

if (import.meta.env.DEV && audio) (window as unknown as { __audio: HTMLAudioElement; __player: unknown }).__audio = audio;

let chapters: Chapter[] = [];
let meta: { sheikh: string; topic: string; artwork: string } = { sheikh: '', topic: '', artwork: '' };

// ——— progress persistence ———
export type Progress = Record<string, { t: number; d: number; at: number }>;
export const progressStore = createStore<{ map: Progress }>({ map: lsGet<Progress>('player:progress', {}) });
export const useProgress = (id: string) => useStore(progressStore, (s) => s.map[id]);
let lastSave = 0;
let lastShown = 0;
function saveProgress(force = false) {
  const { lecture, time, duration } = playerStore.get();
  if (!lecture || !duration) return;
  if (!force && Date.now() - lastSave < 4000) return;
  lastSave = Date.now();
  const map = { ...progressStore.get().map, [lecture.id]: { t: time, d: duration, at: Date.now() } };
  lsSet('player:progress', map); // the position on disk is never more than 4 s old
  // perf: the UI (rings, «تابع الاستماع», course progress — on every kept-alive tab) only needs a fresh copy now and
  // then, not a re-render of half the app every 4 s for the whole length of a lecture
  if (force || lastSave - lastShown >= 15000) {
    lastShown = lastSave;
    progressStore.set({ map });
  }
}

// ——— audio events ———
if (audio) {
  const sync = () => {
    playerStore.set({ time: audio.currentTime, duration: isFinite(audio.duration) ? audio.duration : playerStore.get().duration });
    saveProgress();
    positionState();
  };
  audio.addEventListener('timeupdate', sync);
  audio.addEventListener('loadedmetadata', sync);
  audio.addEventListener('play', () => {
    // re-assert the chosen speed (some browsers drop it on a new source), then let the label mirror what plays
    if (audio.playbackRate !== playerStore.get().rate) audio.playbackRate = playerStore.get().rate;
    playerStore.set({ playing: true });
  });
  // the label always shows the speed the audio really has
  audio.addEventListener('ratechange', () => {
    const r = Math.round(audio.playbackRate * 10) / 10;
    if (r > 0 && r !== playerStore.get().rate) playerStore.set({ rate: r });
  });
  audio.addEventListener('pause', () => {
    playerStore.set({ playing: false });
    saveProgress(true);
  });
  audio.addEventListener('waiting', () => playerStore.set({ loading: true }));
  audio.addEventListener('playing', () => playerStore.set({ loading: false, error: null }));
  audio.addEventListener('canplay', () => playerStore.set({ loading: false }));
  audio.addEventListener('ended', () => {
    playerStore.set({ playing: false });
    saveProgress(true);
  });
  audio.addEventListener('error', () => {
    playerStore.set({ loading: false, playing: false, error: 'تعذّر تشغيل الملف الصوتي.' });
    healOnce();
  });
  addEventListener('pagehide', () => saveProgress(true));
}

function positionState() {
  const ms = navigator.mediaSession;
  if (!ms?.setPositionState || !isFinite(audio.duration) || !audio.duration) return;
  try {
    ms.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate });
  } catch {
    /* ignore */
  }
}

function setupMediaSession(l: Lecture) {
  const ms = navigator.mediaSession;
  if (!ms) return;
  const abs = (u: string) => new URL(u, location.href).href;
  ms.metadata = new MediaMetadata({
    title: l.title,
    artist: `الشيخ ${meta.sheikh}`,
    album: meta.topic || 'جمعية الدعاة',
    artwork: [96, 192, 256, 512].map((s) => ({ src: abs(meta.artwork), sizes: `${s}x${s}`, type: meta.artwork.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg' })),
  });
  const h = (a: MediaSessionAction, f: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, f);
    } catch {
      /* unsupported action */
    }
  };
  h('play', () => play());
  h('pause', () => pause());
  h('seekbackward', (d) => seekBy(-(d.seekOffset || 15)));
  h('seekforward', (d) => seekBy(d.seekOffset || 30));
  h('seekto', (d) => d.seekTime != null && seek(d.seekTime));
  // track buttons jump between chapters (great on headphones / car)
  h('previoustrack', () => prevChapter());
  h('nexttrack', () => nextChapter());
}

// Self-heal: if the audio URL is stale (file moved/renamed), force-refresh the catalog once and retry with the new URL.
let healedFor = '';
async function healOnce() {
  const l = playerStore.get().lecture;
  if (!l || healedFor === l.id) return;
  healedFor = l.id;
  const { refreshCatalog, catalogStore } = await import('./data');
  await refreshCatalog(true);
  const c = catalogStore.get().catalog;
  const fresh = c.lectures.find((x) => x.id === l.id);
  if (fresh?.audio && fresh.audio !== l.audio) load(fresh, c, { autoplay: true });
}

// ——— public API ———
export function load(l: Lecture, c: Catalog, opts: { autoplay?: boolean; at?: number } = {}) {
  if (!l.audio) return;
  const cur = playerStore.get().lecture;
  const sheikh = c.sheikhs.find((s) => s.id === l.sheikhId);
  meta = { sheikh: sheikh?.name ?? '', topic: c.topics.find((t) => t.id === l.topicId)?.title ?? '', artwork: sheikh?.photo ?? `${import.meta.env.BASE_URL}icons/icon-512.png` };
  const sameSrc = cur?.id === l.id && !!l.audio && audio.src === new URL(l.audio, location.href).href;
  if (!sameSrc) {
    saveProgress(true);
    chapters = [];
    audio.src = l.audio;
    audio.defaultPlaybackRate = playerStore.get().rate;
    audio.playbackRate = playerStore.get().rate;
    const resume = opts.at ?? progressStore.get().map[l.id]?.t ?? 0;
    const d = progressStore.get().map[l.id]?.d ?? l.duration;
    playerStore.set({ lecture: l, time: resume, duration: d || l.duration, error: null, loading: true });
    const apply = () => {
      if (resume && resume < (audio.duration || Infinity) - 5) audio.currentTime = resume;
    audio.playbackRate = playerStore.get().rate;
      audio.removeEventListener('loadedmetadata', apply);
    };
    audio.addEventListener('loadedmetadata', apply);
    audio.load();
    lsSet('player:last', l.id);
  } else if (opts.at != null) seek(opts.at);
  setupMediaSession(l);
  if (opts.autoplay) play();
}

export function setChapters(c: Chapter[]) {
  chapters = [...c].sort((a, b) => a.start - b.start);
}

export function play() {
  audio.play().catch((e) => {
    if ((e as DOMException).name !== 'AbortError') playerStore.set({ error: 'اضغط تشغيل للمتابعة.' });
  });
}
/** Dismiss the player (mini player ✕): pause, remember position, clear lock-screen controls. */
export function close() {
  saveProgress(true);
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  lsSet('player:last', '');
  playerStore.set({ lecture: null, playing: false, loading: false, time: 0, duration: 0, error: null });
  if (navigator.mediaSession) {
    navigator.mediaSession.metadata = null;
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch {
      /* ignore */
    }
  }
}

export function pause() {
  audio.pause();
}
export function toggle() {
  if (audio.paused) play();
  else pause();
}
export function seek(t: number) {
  const d = isFinite(audio.duration) ? audio.duration : playerStore.get().duration;
  audio.currentTime = Math.max(0, Math.min(t, d || t));
  playerStore.set({ time: audio.currentTime });
  positionState();
}
export function seekBy(dt: number) {
  seek(audio.currentTime + dt);
}
export function seekAndPlay(t: number) {
  seek(t);
  play();
}
export function setRate(r: number) {
  const next = Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, r)) * 10) / 10;
  if (next === playerStore.get().rate && audio.playbackRate === next) return;
  audio.defaultPlaybackRate = next;
  audio.playbackRate = next;
  lsSet('player:rate', next);
  playerStore.set({ rate: next });
  positionState();
}
export function currentChapterIndex(t: number) {
  let i = -1;
  for (let k = 0; k < chapters.length; k++) if (chapters[k].start <= t + 0.5) i = k;
  return i;
}
function nextChapter() {
  const i = currentChapterIndex(audio.currentTime);
  if (chapters[i + 1]) seek(chapters[i + 1].start);
  else seekBy(30);
}
function prevChapter() {
  const i = currentChapterIndex(audio.currentTime);
  const c = chapters[i];
  if (c && audio.currentTime - c.start > 4) seek(c.start);
  else if (chapters[i - 1]) seek(chapters[i - 1].start);
  else seek(0);
}

export const fmt = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(x)}` : `${m}:${p(x)}`;
};
export const fmtLong = (s: number) => {
  const m = Math.round(s / 60);
  if (m < 60) return `${num(m)} دقيقة`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${num(h)} س${r ? ` ${num(r)} د` : ''}`;
};
