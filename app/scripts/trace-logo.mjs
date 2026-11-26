// Rebuilds a clean logo from the low-res bevelled source (art-src/logo-src.png = "../شعار جمعية الدعاة.png"):
//  1. colour-key the white letters and the gold marks, drop the white frame (largest component), drop specks
//  2. upsample + blur + threshold → smooth shapes; potrace → public/icons/logo.svg (flat, crisp)
//  3. rasterise the same smooth fields into PNG icons (app icons full-bleed, maskable with safe zone)
// Run: node scripts/trace-logo.mjs   (DEBUG=1 also writes the masks to art-src/png/)
import potrace from 'potrace';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const img = PNG.sync.read(fs.readFileSync(path.join(dir, 'art-src', 'logo-src.png')));
const { width: W, height: H } = img;
const OUT = path.join(dir, '..', 'public', 'icons');
const S = 3; // upsample factor for smooth curves
const w = W * S, h = H * S;

// ——— 1. colour keys at source resolution ———
const white = new Uint8Array(W * H), gold = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
  const isGold = r > 95 && r - b > 38 && g > 75 && g - b > 20;
  gold[i] = isGold ? 1 : 0;
  white[i] = !isGold && r > 118 && b > 130 ? 1 : 0;
}

function components(m) {
  const lab = new Int32Array(W * H).fill(-1), out = [];
  const st = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i] >= 0) continue;
    const c = { px: [], x0: W, y0: H, x1: 0, y1: 0 };
    lab[i] = out.length;
    st.push(i);
    while (st.length) {
      const k = st.pop(), x = k % W, y = (k / W) | 0;
      c.px.push(k);
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (const n of [k - 1, k + 1, k - W, k + W]) {
        if (n < 0 || n >= W * H || !m[n] || lab[n] >= 0) continue;
        if ((n === k - 1 && x === 0) || (n === k + 1 && x === W - 1)) continue;
        lab[n] = out.length;
        st.push(n);
      }
    }
    out.push(c);
  }
  return out;
}
function keep(m, pred) {
  const o = new Uint8Array(W * H);
  for (const c of components(m)) if (pred(c)) for (const k of c.px) o[k] = 1;
  return o;
}
// frame = anything spanning most of the image; specks = tiny
const letters = keep(white, (c) => c.x1 - c.x0 < W * 0.7 && c.y1 - c.y0 < H * 0.7 && c.px.length > 120);
const marks = keep(gold, (c) => c.px.length > 25);

// ——— 2. smooth fields ———
function upsample(m) {
  const a = new Float32Array(w * h);
  const A = (x, y) => m[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const fx = x / S - 0.5, fy = y / S - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      a[y * w + x] = A(x0, y0) * (1 - tx) * (1 - ty) + A(x0 + 1, y0) * tx * (1 - ty) + A(x0, y0 + 1) * (1 - tx) * ty + A(x0 + 1, y0 + 1) * tx * ty;
    }
  return a;
}
function blur(src, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      t[y * w + x] = s / (2 * r + 1);
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s / (2 * r + 1);
      s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
    }
  }
  return o;
}
const smooth = (m, r) => {
  let a = upsample(m);
  for (let k = 0; k < 3; k++) a = blur(a, r);
  return a;
};
const fL = smooth(letters, +(process.env.BLUR_L ?? 4));
const fG = smooth(marks, +(process.env.BLUR_G ?? 2));
for (let i = 0; i < fG.length; i++) fG[i] *= 1.2; // gold marks are hairline in the source → embolden slightly
const TH = +(process.env.TH ?? 0.5);

// bbox of the artwork (letters ∪ marks) in upsampled px
let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++)
    if (fL[y * w + x] > TH || fG[y * w + x] > TH) {
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;

function toPng(field, file) {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    const v = field[i] > TH ? 0 : 255;
    p.data[i * 4] = p.data[i * 4 + 1] = p.data[i * 4 + 2] = v;
    p.data[i * 4 + 3] = 255;
  }
  fs.writeFileSync(file, PNG.sync.write(p));
}
const tmp = path.join(dir, 'art-src', 'png');
fs.mkdirSync(tmp, { recursive: true });
toPng(fL, path.join(tmp, 'logo-letters.png'));
toPng(fG, path.join(tmp, 'logo-marks.png'));

const trace = (file) =>
  new Promise((res, rej) => potrace.trace(file, { threshold: 128, turdSize: 20, optTolerance: 0.3, alphaMax: 1 }, (e, svg) => (e ? rej(e) : res(svg.match(/ d="([^"]+)"/)[1]))));
const dL = await trace(path.join(tmp, 'logo-letters.png'));
const dG = await trace(path.join(tmp, 'logo-marks.png'));
if (!process.env.DEBUG) {
  fs.rmSync(path.join(tmp, 'logo-letters.png'));
  fs.rmSync(path.join(tmp, 'logo-marks.png'));
}

// ——— brand colours ———
const C = { top: [46, 85, 246], mid: [24, 52, 196], bot: [11, 30, 92], white: [255, 255, 255], gold: [232, 196, 72] };
const css = (c) => `rgb(${c.join(',')})`;

// ——— 3a. SVG: rounded square with the logo's leaf corners (big radius top-left/bottom-right, as in the source), crisp marks ———
const pad = 0.13; // artwork padding inside the tile
const side = Math.max(bw, bh) / (1 - 2 * pad);
const ox = bx0 - (side - bw) / 2, oy = by0 - (side - bh) / 2;
const R = side * 0.32, r = side * 0.1;
const tile = `M${R},0 H${side - r} A${r},${r} 0 0 1 ${side},${r} V${side - R} A${R},${R} 0 0 1 ${side - R},${side} H${r} A${r},${r} 0 0 1 0,${side - r} V${R} A${R},${R} 0 0 1 ${R},0 Z`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side.toFixed(1)} ${side.toFixed(1)}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${css(C.top)}"/><stop offset=".55" stop-color="${css(C.mid)}"/><stop offset="1" stop-color="${css(C.bot)}"/></linearGradient>
<filter id="s" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx="0" dy="${(side * 0.006).toFixed(1)}" stdDeviation="${(side * 0.006).toFixed(1)}" flood-color="#051346" flood-opacity=".45"/></filter></defs>
<path d="${tile}" fill="url(#g)"/>
<g transform="translate(${(-ox).toFixed(1)} ${(-oy).toFixed(1)})" filter="url(#s)"><path d="${dL}" fill="#fff"/><path d="${dG}" fill="${css(C.gold)}"/></g>
</svg>`;
fs.writeFileSync(path.join(OUT, 'logo.svg'), svg);

// ——— 3b. raster icons: sample the smooth fields directly (anti-aliased via smoothstep around the threshold) ———
const sampleF = (f, x, y) => {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 0;
  const x0 = x | 0, y0 = y | 0, tx = x - x0, ty = y - y0, k = y0 * w + x0;
  return f[k] * (1 - tx) * (1 - ty) + f[k + 1] * tx * (1 - ty) + f[k + w] * (1 - tx) * ty + f[k + w + 1] * tx * ty;
};
const ss = (e0, e1, v) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function render(size, { content, shape }) {
  // content = fraction of the icon the artwork's longer side occupies; shape = 'full' (OS masks it) | 'tile' (our rounded tile on transparent)
  const SS = 4; // supersampling
  const scale = Math.max(bw, bh) / (size * content); // field px per icon px
  const cx = bx0 + bw / 2, cy = by0 + bh / 2;
  const aa = (scale / SS) * 0.08; // edge softness in field units
  const sh = size * 0.012 * scale; // shadow offset in field px
  const png = new PNG({ width: size, height: size });
  const Rr = size * 0.32, rr = size * 0.1;
  const inTile = (x, y) => {
    if (shape === 'full') return 1;
    const corner = (cxx, cyy, rad) => Math.hypot(x - cxx, y - cyy) <= rad;
    if (x < Rr && y < Rr) return corner(Rr, Rr, Rr);
    if (x > size - Rr && y > size - Rr) return corner(size - Rr, size - Rr, Rr);
    if (x > size - rr && y < rr) return corner(size - rr, rr, rr);
    if (x < rr && y > size - rr) return corner(rr, size - rr, rr);
    return x >= 0 && y >= 0 && x <= size && y <= size;
  };
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let acc = [0, 0, 0], alpha = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS, y = py + (sy + 0.5) / SS;
          if (!inTile(x, y)) continue;
          const t = Math.min(1, Math.max(0, (y / size) * 0.85 + (x / size) * 0.15));
          let c = t < 0.55 ? mix(C.top, C.mid, t / 0.55) : mix(C.mid, C.bot, (t - 0.55) / 0.45);
          const fx = cx + (x - size / 2) * scale, fy = cy + (y - size / 2) * scale;
          const shadow = ss(TH - 0.35, TH + 0.2, Math.max(sampleF(fL, fx, fy - sh), sampleF(fG, fx, fy - sh)));
          c = mix(c, [5, 19, 70], shadow * 0.45);
          const l = ss(TH - aa - 0.02, TH + aa + 0.02, sampleF(fL, fx, fy));
          c = mix(c, C.white, l);
          const g = ss(TH - aa - 0.02, TH + aa + 0.02, sampleF(fG, fx, fy));
          c = mix(c, C.gold, g);
          acc = acc.map((v, i) => v + c[i]);
          alpha++;
        }
      const k = (py * size + px) * 4;
      if (alpha) for (let i = 0; i < 3; i++) png.data[k + i] = Math.round(acc[i] / alpha);
      png.data[k + 3] = Math.round((alpha / (SS * SS)) * 255);
    }
  return PNG.sync.write(png);
}
const icons = [
  ['icon-512.png', 512, { content: 0.7, shape: 'full' }],
  ['icon-192.png', 192, { content: 0.7, shape: 'full' }],
  ['icon-180.png', 180, { content: 0.7, shape: 'full' }],
  ['maskable-512.png', 512, { content: 0.56, shape: 'full' }],
  ['logo-256.png', 256, { content: 0.74, shape: 'tile' }],
  ['favicon-64.png', 64, { content: 0.8, shape: 'tile' }],
];
for (const [f, s, o] of icons) {
  fs.writeFileSync(path.join(OUT, f), render(s, o));
  console.log('wrote', f);
}
console.log('wrote logo.svg', (svg.length / 1024).toFixed(1) + 'KB');
