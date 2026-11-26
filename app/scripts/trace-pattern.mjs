// Cleans + vectorises the extracted calligraphy pattern (../Pattern.png, white strokes on transparent):
//  1. alpha → mask, blur to fill dithered/faded areas and smooth jaggies, threshold
//  2. potrace → smooth single-colour vector (fill="currentColor")
//  3. compose background variants + placeholder avatars
// Run: node scripts/trace-pattern.mjs
import potrace from 'potrace';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(dir, '..', '..', 'Pattern.png');
const out = path.join(dir, '..', 'public', 'art');
const tmp = path.join(dir, 'art-src', 'png');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(tmp, { recursive: true });

const img = PNG.sync.read(fs.readFileSync(SRC));
const { width: W, height: H } = img;
const SCALE = 2; // upsample for smoother curves
const w = W * SCALE, h = H * SCALE;

// alpha channel, upsampled (bilinear)
let a = new Float32Array(w * h);
const A = (x, y) => img.data[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4 + 3] / 255;
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const fx = x / SCALE, fy = y / SCALE, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    a[y * w + x] = A(x0, y0) * (1 - tx) * (1 - ty) + A(x0 + 1, y0) * tx * (1 - ty) + A(x0, y0 + 1) * (1 - tx) * ty + A(x0 + 1, y0 + 1) * tx * ty;
  }

// separable box blur ×3 ≈ gaussian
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
const R = Number(process.env.BLUR || 6);
for (let i = 0; i < 3; i++) a = blur(a, R);

const TH = Number(process.env.TH || 0.5);
const mask = new PNG({ width: w, height: h });
for (let i = 0; i < w * h; i++) {
  const v = a[i] > TH ? 0 : 255; // potrace traces black
  mask.data[i * 4] = mask.data[i * 4 + 1] = mask.data[i * 4 + 2] = v;
  mask.data[i * 4 + 3] = 255;
}
const maskFile = path.join(tmp, 'pattern-mask.png');
fs.writeFileSync(maskFile, PNG.sync.write(mask));

const svg = await new Promise((res, rej) =>
  potrace.trace(maskFile, { threshold: 128, turdSize: Number(process.env.TURD || 900), alphaMax: 1.25, optCurve: true, optTolerance: 1.2, color: '#000', background: 'transparent' }, (e, s) => (e ? rej(e) : res(s))),
);
// scale path back to source pixel space
const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join(' ').replace(/-?\d*\.?\d+/g, (n) => (parseFloat(n) / SCALE).toFixed(1));
// drop ragged leftovers of the faded zone (top-right) + tiny specks; holes go with their (removed) outer
const subs = d.split(/(?=M)/).filter((sp) => {
  const n = sp.match(/-?\d*\.?\d+/g).map(Number);
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  for (let i = 0; i + 1 < n.length; i += 2) { x1 = Math.min(x1, n[i]); x2 = Math.max(x2, n[i]); y1 = Math.min(y1, n[i + 1]); y2 = Math.max(y2, n[i + 1]); }
  const area = (x2 - x1) * (y2 - y1), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  if (area < 500) return false;
  if (cx > 640 && cy < 560 && area < 70000) return false;
  if (cy > 925 && area < 20000) return false; // crumbs along the cut bottom edge
  return true;
});
const dClean = subs.join(' ');
console.log('path', (dClean.length / 1024).toFixed(0) + 'KB', subs.length, 'subpaths');

const art = (viewBox, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice"${extra}>${body}</svg>`;
const P = (t = '') => `<path fill-rule="evenodd"${t ? ` transform="${t}"` : ''} d="${dClean}"/>`;

// the motif itself (clean, cropped to content)
// feather masks in MOTIF coordinates (travel with every placed copy): radial from the anchored corner
// + diagonal fade that dissolves the torn end of the long stroke (top-right of the source crop)
// ONE smooth radial falloff in MOTIF coordinates (travels with every placed copy): fully opaque near the
// anchored corner, eased out to nothing by r≈900 — dissolves the cut crop edges and the torn faded stroke.
const DEFS = `<defs>
<radialGradient id="fr" cx="0" cy="0" r="900" gradientUnits="userSpaceOnUse">
<stop offset="0" stop-color="#fff"/><stop offset=".28" stop-color="#fff"/><stop offset=".5" stop-color="#fff" stop-opacity=".82"/><stop offset=".68" stop-color="#fff" stop-opacity=".5"/><stop offset=".84" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</radialGradient>
<mask id="mr" maskUnits="userSpaceOnUse" x="-50" y="-50" width="1200" height="1150"><rect x="-50" y="-50" width="1200" height="1150" fill="url(#fr)"/></mask>
</defs>`;
const M = (t = '', op = 1) => `<g${t ? ` transform="${t}"` : ''}${op < 1 ? ` opacity="${op}"` : ''}><g mask="url(#mr)">${P()}</g></g>`;

fs.writeFileSync(path.join(out, 'motif.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1032">${DEFS}<g fill="currentColor">${M()}</g></svg>`);
// wide: motif bleeding off the inline-end corner (top-left in RTL) + smaller rotated echo bottom-right
fs.writeFileSync(path.join(out, 'calligraphy-wide.svg'), art('0 0 1600 1000', `${DEFS}<g fill="currentColor">${M('translate(-60 -30) scale(1.05)')}${M('translate(1660 1040) rotate(180) scale(0.6)', 0.55)}</g>`));
// tall (phones): motif top, rotated echo bottom
fs.writeFileSync(path.join(out, 'calligraphy-tall.svg'), art('0 0 900 1600', `${DEFS}<g fill="currentColor">${M('translate(-120 -40) scale(0.95)')}${M('translate(980 1650) rotate(180) scale(0.7)', 0.55)}</g>`));

// placeholder avatars: deep-blue disc, gold motif crop at different offsets
const crops = [
  [40, 30, 560], [180, 120, 520], [0, 360, 600], [300, 20, 560], [100, 220, 480], [60, 120, 520],
];
crops.forEach(([x, y, s], i) => {
  const S = 512, k = S / s;
  fs.writeFileSync(
    path.join(out, `avatar-${i + 1}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2E55E6"/><stop offset="1" stop-color="#14307E"/></linearGradient><linearGradient id="au" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3DC86"/><stop offset="1" stop-color="#C9A83A"/></linearGradient></defs><rect width="${S}" height="${S}" fill="url(#g)"/>${DEFS}<g fill="url(#au)" opacity=".95">${M(`scale(${k.toFixed(3)}) translate(${-x} ${-y})`)}</g></svg>`,
  );
});
console.log('ok');
