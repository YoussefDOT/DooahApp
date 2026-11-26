// Startup benchmark: first paint + long main-thread tasks in the first 9 s (boot, idle pre-rendering of the other
// tabs), CPU throttled from the very start.   npm run perf:boot [-- <url> <rate>]
// Budget (CPU 6×): no long task after first paint above ~80 ms.
import puppeteer from 'puppeteer-core';
const URL_ = process.argv[2] ?? 'http://localhost:4173';
const RATE = Number(process.argv[3] ?? 6);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--window-size=375,812'] });
const page = await browser.newPage();
const cdp = await page.createCDPSession();
await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await cdp.send('Network.enable'); await cdp.send('Network.setBypassServiceWorker', { bypass: true });
await page.evaluateOnNewDocument(() => {
  localStorage.setItem('demo', '1'); localStorage.setItem('install:skipped', 'true');
  localStorage.setItem('auth:user', JSON.stringify({ uid: 'demo', name: 'طالب علم', email: 'demo@doah.app', photo: '/art/avatar-6.svg', role: 'user', createdAt: 1 }));
  window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__fcp = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true });
});
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
await page.goto(`${URL_}/?demo=1`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 9000));
const r = await page.evaluate(() => ({ fcp: window.__fcp, appAt: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd), long: window.__lt, roots: [...document.querySelectorAll('.stage > .stack-scr')].length, rows: document.querySelectorAll('.lr').length }));
const after = r.long.filter(([s]) => s > (r.fcp ?? 0) + 300);
console.log(`CPU ${RATE}× · first paint ${r.fcp} ms · long tasks total ${r.long.length} · after first paint: ${after.length}, worst ${Math.max(0, ...after.map((x) => x[1]))} ms, sum ${after.reduce((a, x) => a + x[1], 0)} ms · pages mounted ${r.roots} · rows ${r.rows}`);
console.log('all long tasks [start,dur]:', JSON.stringify(r.long));
await browser.close();
