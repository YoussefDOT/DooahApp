// Scroll check: flings the library list and counts how much gets repainted / re-rasterised while it scrolls.
//   node scripts/perf/scroll.mjs ['extra css']      (needs the preview server on :4173; CPU 4× slower)
// Use it to compare a change against the current build: tiles/paints should not go up.
import puppeteer from 'puppeteer-core';
const CSS = process.argv[2] ?? '';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--window-size=375,812', '--disable-gpu-rasterization'] });
const page = await browser.newPage();
const cdp = await page.createCDPSession();
await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await cdp.send('Network.enable'); await cdp.send('Network.setBypassServiceWorker', { bypass: true });
await page.evaluateOnNewDocument(() => {
  localStorage.setItem('demo', '1'); localStorage.setItem('install:skipped', 'true');
  localStorage.setItem('auth:user', JSON.stringify({ uid: 'demo', name: 'طالب علم', email: 'demo@doah.app', photo: '/art/avatar-6.svg', role: 'user', createdAt: 1 }));
});
await page.goto('http://localhost:4173/?demo=1', { waitUntil: 'networkidle0' });
await page.waitForSelector('.tabbar .tab');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (CSS) await page.addStyleTag({ content: CSS });
await sleep(2500);
await page.evaluate(`document.querySelectorAll('.tabbar .tab')[1].click()`);
await sleep(2500);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.evaluate(() => { window.__g = []; let l = 0; const t = (n) => { if (l) window.__g.push(n - l); l = n; requestAnimationFrame(t); }; requestAnimationFrame(t); });
await page.tracing.start({ categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'cc'] });
for (const d of [-1800, -1800, 1500]) {
  await cdp.send('Input.synthesizeScrollGesture', { x: 187, y: 500, yDistance: d, speed: 2400, gestureSourceType: 'touch' });
  await sleep(300);
}
const evs = JSON.parse(Buffer.from(await page.tracing.stop()).toString('utf8')).traceEvents;
const n = (name) => evs.filter((e) => e.ph === 'X' && e.name === name);
const sum = (name) => Math.round(n(name).reduce((a, e) => a + e.dur, 0) / 1000);
const gaps = await page.evaluate(() => window.__g);
console.log(`${CSS ? 'with css' : 'as built '}: raster tiles ${n('RasterTask').length} (${sum('RasterTask')} ms) · paints ${n('Paint').length} (${sum('Paint')} ms) · style ${sum('UpdateLayoutTree')} ms · main frames >34ms: ${gaps.filter((g) => g > 34).length}/${gaps.length}`);
await browser.close();
