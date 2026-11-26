// Per-device student data: saved lectures, timestamped notes, offline downloads. (No server cost.)
import { lsGet, lsSet } from './kv';
import { createStore, useStore } from './store';

export type Note = { id: string; lectureId: string; t: number; text: string; at: number };

export const libStore = createStore<{ saved: string[]; notes: Note[]; downloaded: string[] }>({
  saved: lsGet('lib:saved', []),
  notes: lsGet('lib:notes', []),
  downloaded: lsGet('lib:downloaded', []),
});
export const useLib = <S,>(sel: (s: ReturnType<typeof libStore.get>) => S) => useStore(libStore, sel);

export function toggleSaved(id: string) {
  const s = libStore.get().saved;
  const saved = s.includes(id) ? s.filter((x) => x !== id) : [id, ...s];
  lsSet('lib:saved', saved);
  libStore.set({ saved });
}

export function addNote(lectureId: string, t: number, text: string) {
  const notes = [{ id: crypto.randomUUID(), lectureId, t, text, at: Date.now() }, ...libStore.get().notes];
  lsSet('lib:notes', notes);
  libStore.set({ notes });
}
export function removeNote(id: string) {
  const notes = libStore.get().notes.filter((n) => n.id !== id);
  lsSet('lib:notes', notes);
  libStore.set({ notes });
}

/** Download audio into the same cache the service worker serves from → plays offline. */
export async function download(id: string, url: string, onProgress?: (p: number) => void) {
  const cache = await caches.open('audio');
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error('download failed');
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total) onProgress?.(got / total);
  }
  const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || 'audio/mp4' });
  await cache.put(url, new Response(blob, { headers: { 'content-type': blob.type, 'content-length': String(blob.size) } }));
  navigator.serviceWorker?.controller?.postMessage({ type: 'audio-cached', url: new URL(url, location.href).href });
  const downloaded = [...new Set([id, ...libStore.get().downloaded])];
  lsSet('lib:downloaded', downloaded);
  libStore.set({ downloaded });
}

export async function removeDownload(id: string, url: string) {
  const cache = await caches.open('audio');
  await cache.delete(url);
  navigator.serviceWorker?.controller?.postMessage({ type: 'audio-removed', url: new URL(url, location.href).href });
  const downloaded = libStore.get().downloaded.filter((x) => x !== id);
  lsSet('lib:downloaded', downloaded);
  libStore.set({ downloaded });
}
