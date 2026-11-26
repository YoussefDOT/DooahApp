// Pre-renders public/art/motif.svg (one huge traced path + gradient fade) to public/art/motif.webp (alpha).
// perf: the motif is used as a CSS mask on cards, hero bands and the lecture art. As an SVG the browser has to
// re-trace the whole path every time one of those is drawn; as a bitmap it is decoded once and just sampled.
// Run after changing motif.svg:  node scripts/raster-art.mjs   (needs Google Chrome; CHROME=/path to override)
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (f) => fileURLToPath(new URL(f, import.meta.url));
const svg = readFileSync(path('../public/art/motif.svg'), 'utf8');
const [, , , w, h] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(svg).map(Number);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
const page = await browser.newPage();
const data = await page.evaluate(
  async (svg, w, h) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/webp', 0.9);
  },
  svg, w, h,
);
await browser.close();
const buf = Buffer.from(data.split(',')[1], 'base64');
writeFileSync(path('../public/art/motif.webp'), buf);
console.log(`wrote public/art/motif.webp ${w}×${h}, ${(buf.length / 1024).toFixed(1)} kB (svg: ${(svg.length / 1024).toFixed(1)} kB)`);
