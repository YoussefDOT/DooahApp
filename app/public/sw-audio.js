/* Offline audio for downloaded lectures — imported by the Workbox service worker.
 * Only intercepts audio the student explicitly downloaded (Cache "audio"); everything else streams
 * straight from the network (Safari/iOS handle media range requests best without a SW in between). */
const AUDIO_CACHE = 'audio';
const downloaded = new Set();
let loaded = false;

const ready = caches
  .open(AUDIO_CACHE)
  .then((c) => c.keys())
  .then((keys) => {
    keys.forEach((r) => downloaded.add(r.url));
    loaded = true;
  })
  .catch(() => {
    loaded = true;
  });

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'audio-cached') downloaded.add(d.url);
  if (d.type === 'audio-removed') downloaded.delete(d.url);
});

function rangeResponse(blob, header, type) {
  const m = /bytes=(\d*)-(\d*)/.exec(header || '');
  if (!m) return new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(blob.size), 'Accept-Ranges': 'bytes' } });
  let start = m[1] ? parseInt(m[1], 10) : blob.size - parseInt(m[2], 10);
  let end = m[1] && m[2] ? parseInt(m[2], 10) : blob.size - 1;
  if (!m[1]) end = blob.size - 1;
  start = Math.max(0, start);
  end = Math.min(blob.size - 1, end);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  const part = blob.slice(start, end + 1);
  return new Response(part, {
    status: 206,
    headers: { 'Content-Type': type, 'Content-Length': String(part.size), 'Content-Range': `bytes ${start}-${end}/${blob.size}`, 'Accept-Ranges': 'bytes' },
  });
}

self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  const isAudio = event.request.destination === 'audio' || /\.(m4a|mp3|mp4|aac|wav|ogg|opus)(\?|$)/i.test(url) || url.includes('firebasestorage');
  if (!isAudio || event.request.method !== 'GET') return;
  // decide synchronously: not downloaded (and online) → don't intercept at all
  if (!downloaded.has(url) && (loaded || self.navigator.onLine)) return;
  event.respondWith(
    (async () => {
      await ready;
      const hit = await (await caches.open(AUDIO_CACHE)).match(url, { ignoreVary: true });
      if (!hit) return fetch(event.request);
      const blob = await hit.blob();
      return rangeResponse(blob, event.request.headers.get('range'), hit.headers.get('content-type') || 'audio/mp4');
    })(),
  );
  event.stopImmediatePropagation(); // Workbox must not handle it too
});
