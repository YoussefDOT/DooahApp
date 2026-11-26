// Visual check of a transition: captures screenshots every ~50 ms while a page slides in and back out.
//   node scripts/perf/frames.mjs <outDir> [sheikh|lecture]      (needs the preview server on :4173)
// Look for: content missing/popping in mid-slide, the old page flashing, anything that is not one smooth move.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const OUT = process.argv[2] ?? 'frames';
const WHAT = process.argv[3] ?? 'lecture';
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--window-size=375,812'] });
const page = await browser.newPage();
const cdp = await page.createCDPSession();
await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await cdp.send('Network.enable'); await cdp.send('Network.setBypassServiceWorker', { bypass: true });
await page.evaluateOnNewDocument(() => {
  localStorage.setItem('demo', '1'); localStorage.setItem('install:skipped', 'true');
  localStorage.setItem('auth:user', JSON.stringify({ uid: 'demo', name: 'طالب علم', email: 'demo@doah.app', photo: '/art/avatar-6.svg', role: 'user', createdAt: 1 }));
});
await page.goto('http://localhost:4173/?demo=1', { waitUntil: 'networkidle0' });
await page.waitForSelector('.tabbar .tab');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
const TOP = `[...document.querySelectorAll('.stage > .stack-scr:not([data-off])')].pop()`;
async function tap(js) {
  const p = await page.evaluate(`(() => { const el = (${js}); el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await sleep(200);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await sleep(20);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function burst(name, n = 12) {
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
    fs.writeFileSync(`${OUT}/${name}-${String(i).padStart(2, '0')}-${String(Date.now() - t0).padStart(4, '0')}ms.jpg`, Buffer.from(data, 'base64'));
  }
}
if (WHAT === 'lecture') {
  await page.evaluate(`document.querySelectorAll('.tabbar .tab')[1].click()`); await sleep(1200);
  await tap(`[...${TOP}.querySelectorAll('.lr')].find((x) => x.querySelector('.lr-play')).querySelector('.lr-main')`);
} else await tap(`${TOP}.querySelector('.sr-item')`);
await burst('in');
await sleep(1200);
await tap(`${TOP}.querySelector('.topbar .icon-btn[aria-label="رجوع"]')`);
await burst('back');
await browser.close();
console.log(fs.readdirSync(OUT).join('\n'));
