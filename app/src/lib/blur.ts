// Pre-blurred backdrops: the soft, blurred sheikh photo behind the lecture art.
// perf: a live CSS `filter: blur()` on the photo is expensive to draw, and a <canvas> in the page becomes its own GPU
// layer inside the flying card. So the photo is blurred ONCE into a 64px JPEG data URL (≈2 kB) and shown as a plain
// <img> that the browser just stretches — it rasterises into the card like any picture. Results are kept in memory
// and warmed on idle for every sheikh (App.tsx), so the backdrop is normally there on the page's first frame.
// 'live' = this photo can't be read back (cross-origin without CORS, or no canvas filters) → the page falls back to
// the CSS blur for it.
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const canFilter = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

export const peekBlur = (src?: string) => (src ? cache.get(src) : undefined);

export function makeBlur(src: string): Promise<string> {
  const hit = cache.get(src);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(src);
  if (!p) {
    p = new Promise<string>((res) => {
      if (!canFilter) return res('live');
      const img = new Image();
      if (new URL(src, location.href).origin !== location.origin) img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onerror = () => res('live');
      img.onload = () => {
        try {
          const S = 64;
          const c = Object.assign(document.createElement('canvas'), { width: S, height: S });
          const ctx = c.getContext('2d')!;
          // object-fit: cover into the square; 18px blur on a ~430px box ≈ 2.7px at 64px
          const k = Math.max(S / img.naturalWidth, S / img.naturalHeight);
          const w = img.naturalWidth * k, h = img.naturalHeight * k;
          ctx.filter = 'blur(2.7px) saturate(140%)';
          ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
          res(c.toDataURL('image/jpeg', 0.82));
        } catch {
          res('live'); // tainted canvas
        }
      };
      img.src = src;
    }).then((v) => {
      cache.set(src, v);
      pending.delete(src);
      return v;
    });
    pending.set(src, p);
  }
  return p;
}
