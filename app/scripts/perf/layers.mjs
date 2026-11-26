// GPU-side check: how many compositor layers exist (and why) in the middle of a page transition.
// Every layer is a texture the phone's GPU must blend on each frame of the slide; big or numerous ones = dropped frames.
//   npm run build && npm run preview -- --port 4173 --strictPort ;  node scripts/perf/layers.mjs [stepRegex] [msAfterTap]
// Steps: library→lecture, lecture→back, home→sheikh, sheikh→back, rest (library at rest)
import puppeteer from 'puppeteer-core';
const ONLY = new RegExp(process.argv[2] ?? '.');
const AT = Number(process.argv[3] ?? 180);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--window-size=375,812', '--enable-gpu-rasterization'] });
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
await sleep(3000);
let layers = [];
cdp.on('LayerTree.layerTreeDidChange', (e) => e.layers && (layers = e.layers));
await cdp.send('DOM.enable'); await cdp.send('LayerTree.enable');
const TOP = `[...document.querySelectorAll('.stage > .stack-scr:not([data-off])')].pop()`;
async function tap(js) {
  const p = await page.evaluate(`(() => { const el = (${js}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (!p) throw new Error('missing ' + js);
  await sleep(150);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await sleep(30);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function report(name) {
  if (!ONLY.test(name)) return;
  await sleep(AT);
  const ls = layers.filter((l) => l.drawsContent);
  const why = {};
  let px = 0;
  const rows = [];
  for (const l of ls) {
    px += l.width * l.height;
    let r = [];
    try { r = (await cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })).compositingReasonIds ?? []; } catch {}
    let node = '';
    try { if (l.backendNodeId) { const d = await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId }); const a = d.node.attributes ?? []; const i = a.indexOf('class'); node = `${d.node.nodeName.toLowerCase()}${i >= 0 ? '.' + a[i + 1].trim().split(/\s+/).slice(0, 3).join('.') : ''}`; } } catch {}
    const key = `${node} [${r.join(',')}]`;
    why[key] = (why[key] ?? 0) + 1;
    rows.push([l.width * l.height, `${l.width}×${l.height}`, key]);
  }
  console.log(`\n=== ${name} @${AT}ms: ${ls.length} drawing layers, ${(px * 9 * 4 / 1048576).toFixed(0)} MB of texture at 3× ===`);
  for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 28)) console.log(String(n).padStart(4), k);
}
await page.evaluate(`document.querySelectorAll('.tabbar .tab')[1].click()`); await sleep(1200);
await report('rest (library)');
await tap(`[...${TOP}.querySelectorAll('.lr')].find((x) => x.querySelector('.lr-play')).querySelector('.lr-main')`); await report('library→lecture'); await sleep(1500);
await tap(`${TOP}.querySelector('.topbar .icon-btn[aria-label="رجوع"]')`); await report('lecture→back'); await sleep(1200);
await page.evaluate(`document.querySelectorAll('.tabbar .tab')[0].click()`); await sleep(1200);
await tap(`${TOP}.querySelector('.sr-item')`); await report('home→sheikh'); await sleep(1500);
await tap(`${TOP}.querySelector('.topbar .icon-btn[aria-label="رجوع"]')`); await report('sheikh→back');
await browser.close();
