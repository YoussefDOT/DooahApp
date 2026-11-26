// Full-screen photo editor (profile picture / sheikh photo): drag to move, pinch or wheel to zoom, two-finger twist or
// the dial to straighten, ↺ for quarter turns. «تم» renders exactly what is inside the circle into a square canvas.
// Lazy chunk (lib/photo.ts) — no Motion: transforms are set straight from pointer events, CSS does the entrance.
import { RotateCcw, RotateCcwSquare, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic, num } from '../lib/hooks';
import './photo-editor.css';

type V = { tx: number; ty: number; s: number; q: number; f: number }; // translate px, zoom, quarter turns, fine degrees
const MAX_ZOOM = 6;
const PX_PER_DEG = 7;
const rad = (v: V) => ((v.q * 90 + v.f) * Math.PI) / 180;

/** keep the circle (its bounding square) fully covered by the photo, whatever the rotation */
function fit(v: V, w: number, h: number, S: number): V {
  const r = rad(v);
  const cr = Math.cos(r), sr = Math.sin(r);
  const B = S * (Math.abs(cr) + Math.abs(sr));
  const minS = Math.max(B / w, B / h);
  const s = Math.min(Math.max(v.s, minS), Math.max(minS, MAX_ZOOM));
  // crop centre expressed in the (scaled) photo's own axes
  let ux = -(cr * v.tx + sr * v.ty);
  let uy = sr * v.tx - cr * v.ty;
  const lx = Math.max(0, (w * s - B) / 2), ly = Math.max(0, (h * s - B) / 2);
  ux = Math.min(lx, Math.max(-lx, ux));
  uy = Math.min(ly, Math.max(-ly, uy));
  return { ...v, s, tx: -(cr * ux - sr * uy), ty: -(sr * ux + cr * uy) };
}

export function PhotoEditor({ file, size = 512, title = 'ضبط الصورة', onCancel, onDone }: { file: File; size?: number; title?: string; onCancel: () => void; onDone: (c: HTMLCanvasElement) => void | Promise<void> }) {
  const [url, setUrl] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [S, setS] = useState(0); // crop circle diameter (px)
  const [base, setBase] = useState<{ w: number; h: number } | null>(null); // photo size at zoom 1 (short side = S)
  const [v, setV] = useState<V>({ tx: 0, ty: 0, s: 1, q: 0, f: 0 });
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const vr = useRef(v);
  vr.current = v;

  // created in the effect (not in state init) so a re-mount never ends up with an already revoked URL
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  // measure once on mount (nothing else is laid out at this point)
  useLayoutEffect(() => {
    const el = stage.current!;
    setS(Math.round(Math.min(el.clientWidth - 48, el.clientHeight - 40, 340)));
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onCancel]);

  const set = useCallback(
    (fn: (v: V) => V) => {
      if (!base) return;
      setV((p) => fit(fn(p), base.w, base.h, S));
    },
    [base, S],
  );

  // ——— gestures ———
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const centre = () => {
    const b = stage.current!.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  };
  const origin = useRef({ x: 0, y: 0 });
  const onDown = (e: React.PointerEvent) => {
    if (!base) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (!pts.current.size) origin.current = centre(); // one layout read per gesture
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setActive(true);
  };
  const onMove = (e: React.PointerEvent) => {
    const p = pts.current;
    const prev = p.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    if (p.size === 1) {
      p.set(e.pointerId, next);
      set((v) => ({ ...v, tx: v.tx + next.x - prev.x, ty: v.ty + next.y - prev.y }));
      return;
    }
    const [a, b] = [...p.entries()].filter(([id]) => id !== e.pointerId).slice(0, 1).map(([, q]) => q).concat([prev]);
    p.set(e.pointerId, next);
    const o = origin.current;
    const m0 = { x: (a.x + b.x) / 2 - o.x, y: (a.y + b.y) / 2 - o.y };
    const m1 = { x: (a.x + next.x) / 2 - o.x, y: (a.y + next.y) / 2 - o.y };
    const d0 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const d1 = Math.hypot(next.x - a.x, next.y - a.y) || 1;
    const da = Math.atan2(next.y - a.y, next.x - a.x) - Math.atan2(b.y - a.y, b.x - a.x);
    const k = d1 / d0;
    set((v) => {
      const f = Math.max(-45, Math.min(45, v.f + (da * 180) / Math.PI));
      const dr = ((f - v.f) * Math.PI) / 180;
      // zoom + turn about the first midpoint, then follow the midpoint
      const x = v.tx - m0.x, y = v.ty - m0.y;
      const c = Math.cos(dr) * k, s = Math.sin(dr) * k;
      return { ...v, f, s: v.s * k, tx: m1.x + c * x - s * y, ty: m1.y + s * x + c * y };
    });
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (!pts.current.size) setActive(false);
  };
  const zoomBy = (k: number, at = { x: 0, y: 0 }) => set((v) => ({ ...v, s: v.s * k, tx: at.x + (v.tx - at.x) * k, ty: at.y + (v.ty - at.y) * k }));
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const w = (e: WheelEvent) => {
      e.preventDefault();
      const o = centre();
      zoomBy(Math.exp(-e.deltaY * 0.0022), { x: e.clientX - o.x, y: e.clientY - o.y });
    };
    el.addEventListener('wheel', w, { passive: false });
    return () => el.removeEventListener('wheel', w);
  });

  // ——— straighten dial ———
  const dial = useRef<{ x: number; f: number } | null>(null);
  const lastTick = useRef(0);
  const onDial = (e: React.PointerEvent) => {
    if (!dial.current) return;
    const f = Math.max(-45, Math.min(45, dial.current.f + (dial.current.x - e.clientX) / PX_PER_DEG));
    if (Math.round(f) !== lastTick.current && Math.round(f) % 15 === 0) haptic(4);
    lastTick.current = Math.round(f);
    set((v) => ({ ...v, f: Math.abs(f) < 0.6 ? 0 : f }));
  };

  const minZoom = base ? fit({ ...v, s: 0 }, base.w, base.h, S).s : 1;
  const zoomPct = base ? (Math.log(v.s / minZoom) / Math.log(Math.max(minZoom, MAX_ZOOM) / minZoom || 1)) || 0 : 0;
  const changed = v.tx !== 0 || v.ty !== 0 || v.q !== 0 || v.f !== 0 || Math.abs(v.s - minZoom) > 0.001;

  const done = async () => {
    if (!base || !img.current) return;
    setBusy(true);
    try {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#14307e';
      ctx.fillRect(0, 0, size, size);
      const k = size / S;
      ctx.translate(size / 2, size / 2);
      ctx.scale(k, k);
      ctx.translate(v.tx, v.ty);
      ctx.rotate(rad(v));
      ctx.scale(v.s, v.s);
      ctx.drawImage(img.current, -base.w / 2, -base.h / 2, base.w, base.h);
      haptic(12);
      await onDone(c);
    } catch (e) {
      console.error(e);
      setErr('تعذّر حفظ الصورة. حاول مرة أخرى.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="pe" dir="rtl" role="dialog" aria-modal="true" aria-label={title}>
      <header className="pe-bar">
        <button className="pe-btn" onClick={onCancel} disabled={busy}>إلغاء</button>
        <b>{title}</b>
        <button className="pe-btn pe-done" onClick={done} disabled={!base || busy}>{busy ? <span className="ob-spin" /> : 'تم'}</button>
      </header>

      <div
        ref={stage}
        className={`pe-stage ${active ? 'is-active' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => zoomBy(1.6)}
      >
        {S > 0 && url && (
          <img
            ref={img}
            src={url}
            alt=""
            draggable={false}
            className={`pe-img ${base ? 'is-ready' : ''}`}
            style={base ? { width: base.w, height: base.h, transform: `translate(-50%,-50%) translate(${v.tx}px,${v.ty}px) rotate(${v.q * 90 + v.f}deg) scale(${v.s})` } : undefined}
            onLoad={(e) => {
              const im = e.currentTarget;
              const b = S / Math.min(im.naturalWidth, im.naturalHeight);
              setBase({ w: im.naturalWidth * b, h: im.naturalHeight * b });
            }}
            onError={() => setErr('تعذّر فتح هذه الصورة. جرّب صورة بصيغة JPG أو PNG.')}
          />
        )}
        <div className="pe-crop" style={{ width: S, height: S }} aria-hidden>
          <i className="pe-grid" />
        </div>
        {err && <p className="pe-err">{err}</p>}
      </div>

      <div className="pe-tools">
        <div className="pe-angle">
          <span className="pe-deg t-num" dir="ltr" data-zero={Math.round(v.f) === 0 || undefined}>
            {num(Math.round(v.f))}°
          </span>
          <div
            className="pe-dial"
            role="slider"
            aria-label="تعديل الميل"
            aria-valuemin={-45}
            aria-valuemax={45}
            aria-valuenow={Math.round(v.f)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') set((x) => ({ ...x, f: Math.max(-45, Math.min(45, x.f + (e.key === 'ArrowRight' ? -1 : 1))) }));
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dial.current = { x: e.clientX, f: v.f };
              setActive(true);
            }}
            onPointerMove={onDial}
            onPointerUp={() => { dial.current = null; setActive(false); }}
            onPointerCancel={() => { dial.current = null; setActive(false); }}
          >
            <div className="pe-ticks" style={{ transform: `translateX(${-v.f * PX_PER_DEG}px)` }} />
            <i className="pe-needle" />
          </div>
        </div>

        <div className="pe-row">
          <button className="pe-ic" aria-label="تدوير ٩٠ درجة" onClick={() => { haptic(); set((x) => ({ ...x, q: x.q - 1 })); }} disabled={!base}>
            <RotateCcwSquare size={20} />
          </button>
          <label className="pe-zoom">
            <ZoomOut size={16} aria-hidden />
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={Math.min(1, Math.max(0, zoomPct))}
              aria-label="تكبير"
              disabled={!base}
              onChange={(e) => {
                const t = Number(e.target.value);
                const target = minZoom * Math.pow(Math.max(minZoom, MAX_ZOOM) / minZoom, t);
                zoomBy(target / v.s);
              }}
            />
            <ZoomIn size={16} aria-hidden />
          </label>
          <button className="pe-ic" aria-label="إعادة الضبط" onClick={() => { haptic(); set(() => ({ tx: 0, ty: 0, s: 0, q: 0, f: 0 })); }} disabled={!changed}>
            <RotateCcw size={19} />
          </button>
        </div>
        <p className="pe-hint">اسحب لتحريك الصورة · قرّب بإصبعين للتكبير والتدوير</p>
      </div>
    </div>,
    document.body,
  );
}

/** canvas → small data URL that fits inside the user's Firestore doc (rule: ≤ 100 000 chars) */
export function canvasToDataUrl(c: HTMLCanvasElement, max = 95000) {
  const webp = c.toDataURL('image/webp', 0.9).startsWith('data:image/webp');
  for (const q of [0.88, 0.8, 0.7, 0.6, 0.5, 0.4]) {
    const u = c.toDataURL(webp ? 'image/webp' : 'image/jpeg', q);
    if (u.length <= max) return u;
  }
  return c.toDataURL('image/jpeg', 0.3);
}

export const canvasToBlob = (c: HTMLCanvasElement, type = 'image/jpeg', q = 0.88) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), type, q));
