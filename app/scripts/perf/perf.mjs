// Responsiveness benchmark: drives the built app in headless Chrome with real touch taps (CDP), with the CPU slowed
// down to approximate a budget phone, and prints tap→paint time / handler time / dropped frames per interaction.
//
//   npm run build && npm run preview -- --port 4173 --strictPort     (in another terminal)
//   npm run perf                       → table of medians (3 rounds, CPU 6× slower)
//   npm run perf -- after --rate=10 --rounds=5 --only='^tab' --trace --styles --shots=/tmp/shots
//
// Flags: [label] --rate=N (CPU slowdown) --rounds=N --url=… --only=<regex on step names> --shots=<dir> (screenshots)
//        --trace (totals of style/layout/paint work) --styles (every style/layout/paint pass) --profile (JS hot spots;
//        build with `vite build --minify false` for readable names) --css='…' (inject CSS to test a hypothesis)
// Needs Google Chrome (set CHROME=/path/to/chrome if it is not in the default macOS location).
// 'anim lost ms' (page pushes) = how much of the slide had already played when it first reached the screen; must stay
// around one frame (≤ ~35 ms at 6×) — if it grows, the animation is being started before the page is drawn.
// Budget to hold (CPU 6×): tab switch ≤ ~80 ms tap→paint, page push ≤ ~130 ms, ~0 janky frames, blocked ≈ 0.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) ?? 'run';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
const RATE = Number(opt('rate', 6));
const URL_ = opt('url', 'http://localhost:4173');
const TRACE = args.includes('--trace');
const SHOTS = opt('shots', '');
const ROUNDS = Number(opt('rounds', 3));
const ONLY = opt('only', '');
const PROFILE = args.includes('--profile');
const CSS = opt('css', '');
const RASTER = args.includes('--raster');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-first-run', '--no-default-browser-check', '--window-size=375,812', '--hide-scrollbars', process.env.CPU_RASTER ? '--disable-gpu-rasterization' : '--enable-gpu-rasterization'],
});
const page = await browser.newPage();
const cdp = await page.createCDPSession();
await page.setViewport({ width: 375, height: 812, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await cdp.send('Network.enable');
await cdp.send('Network.setBypassServiceWorker', { bypass: true });
await page.evaluateOnNewDocument(() => {
  try {
    localStorage.setItem('demo', '1');
    localStorage.setItem('install:skipped', 'true');
    if (!localStorage.getItem('auth:user')) localStorage.setItem('auth:user', JSON.stringify({ uid: 'demo', name: 'طالب علم', email: 'demo@doah.app', photo: '/art/avatar-6.svg', role: 'user', createdAt: 1 }));
  } catch {}
  const m = (window.__m = { ev: [], loaf: [], gaps: [], rec: false });
  const start = () => {
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (e.interactionId) m.ev.push({ n: e.name, start: e.startTime, dur: e.duration, delay: e.processingStart - e.startTime, proc: e.processingEnd - e.processingStart });
      }).observe({ type: 'event', durationThreshold: 16 });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) m.loaf.push({ start: e.startTime, dur: e.duration, block: e.blockingDuration });
      }).observe({ type: 'long-animation-frame' });
    } catch {}
    let last = 0;
    const tick = (t) => {
      if (m.rec && last) m.gaps.push(t - last);
      // how far into its entrance animation a pushed page already is on the 2nd frame it exists as "running":
      // ≈ one frame (16 ms) when the animation starts after the page was drawn; ≈ the whole heavy first frame otherwise
      if (m.rec && m.animAt === undefined) {
        const el = [...document.querySelectorAll('.stack-scr.is-pushed')].pop();
        const a = el && el.getAnimations().find((x) => x.playState === 'running' && x.effect && x.effect.getTiming().duration > 300);
        if (a) { if (m.animSeen) m.animAt = a.currentTime; else m.animSeen = true; }
      }
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  start();
});
const layerNames = new Map();
if (RASTER) {
  await cdp.send('DOM.enable');
  await cdp.send('LayerTree.enable');
  cdp.on('LayerTree.layerTreeDidChange', async (e) => {
    for (const l of e.layers ?? []) {
      if (layerNames.has(l.layerId) || !l.backendNodeId) continue;
      layerNames.set(l.layerId, `${l.width}×${l.height}`);
      try {
        const d = await cdp.send('DOM.describeNode', { backendNodeId: l.backendNodeId });
        const a = d.node.attributes ?? [];
        const i = a.indexOf('class');
        layerNames.set(l.layerId, `${d.node.nodeName.toLowerCase()}${i >= 0 ? '.' + a[i + 1].trim().split(/\s+/).slice(0, 3).join('.') : ''} ${l.width}×${l.height}`);
      } catch {}
    }
  });
}
page.on('pageerror', (e) => console.error('PAGE ERROR:', e.message));
page.on('console', (msg) => msg.type() === 'error' && console.error('console.error:', msg.text().slice(0, 300)));

await page.goto(`${URL_}/?demo=1`, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tabbar .tab', { timeout: 15000 });
await new Promise((r) => setTimeout(r, 2500)); // idle preloads settle
if (CSS) await page.addStyleTag({ content: CSS });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function center(js) {
  const r = await page.evaluate(`(() => { const el = (${js}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  return r;
}
async function tap(js, settle = 1100) {
  const p = await center(js);
  if (!p) return null;
  await sleep(120);
  await page.evaluate(() => { const m = window.__m; m.ev = []; m.loaf = []; m.gaps = []; m.animAt = undefined; m.animSeen = false; m.rec = true; m.t0 = performance.now(); });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await sleep(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(settle);
  return page.evaluate(() => {
    const m = window.__m;
    m.rec = false;
    const ev = m.ev.filter((e) => e.start >= m.t0 - 5);
    const inp = ev.reduce((a, e) => Math.max(a, e.dur), 0);
    const proc = ev.reduce((a, e) => Math.max(a, e.proc), 0);
    const g = m.gaps;
    const loaf = m.loaf.filter((e) => e.start >= m.t0 - 5);
    return { inp, proc, worst: g.length ? Math.max(...g) : 0, jank: g.filter((x) => x > 34).length, frames: g.length, blocked: loaf.reduce((a, e) => a + e.block, 0), longFrames: loaf.length, lost: m.animAt, hash: location.hash };
  });
}

const TAB = (i) => `document.querySelectorAll('.tabbar .tab')[${i}]`;
// the page the user is looking at: last non-hidden page in the stage (works for the old build too)
const TOP = `[...document.querySelectorAll('.stage > .stack-scr:not([data-off])')].pop()`;
const Q = (sel, i = 0) => `${TOP}.querySelectorAll(${JSON.stringify(sel)})[${i}]`;
const BACK = Q('.topbar .icon-btn[aria-label="رجوع"]');
// name, element, [settle]
const STEPS = [
  ['tab home→library', TAB(1)],
  ['tab library→account', TAB(2)],
  ['tab account→home', TAB(0)],
  ['tab home→library (again)', TAB(1)],
  ['library: view by sheikh', Q('.ob-seg-b', 1)],
  ['library: view by book', Q('.ob-seg-b', 2)],
  ['library: view list', Q('.ob-seg-b', 0)],
  ['library → lecture', `[...${TOP}.querySelectorAll('.lr')].find((x) => x.querySelector('.lr-play'))?.querySelector('.lr-main')`],
  ['lecture: tab transcript', Q('.lc-tab', 2)],
  ['lecture: tab chapters', Q('.lc-tab', 1)],
  ['lecture: play', Q('.lc-play')],
  ['lecture: pause', Q('.lc-play')],
  ['lecture → back', BACK],
  ['tab library→home', TAB(0)],
  ['home → sheikh', Q('.sr-item')],
  ['sheikh: filter chip', Q('.sh-chips .chip', 1)],
  ['sheikh: filter all', Q('.sh-chips .chip', 0)],
  ['sheikh → back', BACK],
  ['home → topic', Q('.cc-main')],
  ['topic → back', BACK],
  ['home → lecture', Q('.lr-main')],
  ['lecture(2) → back', BACK],
];

const RUN = ONLY ? STEPS.filter(([n]) => new RegExp(ONLY).test(n)) : STEPS;
if (PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
if (TRACE) await page.tracing.start({ categories: args.includes('--inval') ? ['devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking'] : RASTER ? ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'cc'] : ['devtools.timeline'] });
const acc = new Map();
for (let r = 0; r < ROUNDS; r++) {
  for (const [name, js, settle] of RUN) {
    const res = await tap(js, settle);
    if (!res) { if (!acc.has(name)) acc.set(name, []); continue; }
    if (!acc.has(name)) acc.set(name, []);
    acc.get(name).push(res);
    if (SHOTS && r === 0) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${String(acc.size).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '_')}.png` }); }
  }
}
let traceSummary = null;
if (PROFILE) {
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map();
  const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000); });
  const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 45);
  console.log('\n--- CPU profile: top self time (ms, unthrottled-equivalent × rate) ---');
  for (const [k, v] of top) console.log(String(Math.round(v)).padStart(6), k);
}
if (TRACE) {
  const buf = await page.tracing.stop();
  const tr = JSON.parse(Buffer.from(buf).toString('utf8'));
  const evs = tr.traceEvents ?? tr;
  const sum = {};
  const add = (k, d) => (sum[k] = (sum[k] ?? 0) + d / 1000);
  const map = { EvaluateScript: 'script', FunctionCall: 'script', EventDispatch: 'event', UpdateLayoutTree: 'style', Layout: 'layout', PrePaint: 'prepaint', Paint: 'paint', Layerize: 'layerize', Commit: 'commit', RasterTask: 'raster', 'Decode Image': 'imgdecode', ImageDecodeTask: 'imgdecode', 'Decode LazyPixelRef': 'imgdecode', CompositeLayers: 'composite', GPUTask: 'gpu', ParseHTML: 'parse', MinorGC: 'gc', MajorGC: 'gc', 'V8.GC_SCAVENGER': 'gc' };
  for (const e of evs) if (e.ph === 'X' && map[e.name] && e.dur) add(map[e.name], e.dur);
  const rast = {}; for (const e of evs) if (e.ph === 'X' && e.dur && /Raster|Decode|ImageDecode|GpuRaster|PlaybackToMemory|TileManager|DrawFrame|Paint$/.test(e.name)) rast[e.name] = (rast[e.name] ?? 0) + e.dur / 1000;
  console.log('raster/decode totals (ms):', Object.fromEntries(Object.entries(rast).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => [k, Math.round(v)])));
  if (args.includes('--inval')) {
    // what got repainted, and when, relative to each tap (click) — anything listed between ~100 and ~600 ms after a
    // tap that opens/closes a page is being redrawn in the middle of the slide
    const clicks = evs.filter((e) => e.name === 'EventDispatch' && e.args?.data?.type === 'click').map((e) => e.ts);
    const rows = {};
    for (const e of evs) {
      if (e.name !== 'PaintInvalidationTracking') continue;
      const c = clicks.filter((t) => t <= e.ts).pop();
      if (c === undefined) continue;
      const k = `tap${clicks.indexOf(c) + 1} +${String(Math.floor((e.ts - c) / 50000) * 50).padStart(4)}ms  ${(e.args?.data?.nodeName ?? '?').slice(0, 60)}  (${e.args?.data?.reason ?? ''})`;
      rows[k] = (rows[k] ?? 0) + 1;
    }
    for (const [k, n] of Object.entries(rows)) console.log(k, '×' + n);
  }
  if (RASTER && args.includes('--tiles')) {
    // which layers had tiles redrawn, in 100 ms buckets after each tap
    const clicks = evs.filter((e) => e.name === 'EventDispatch' && e.args?.data?.type === 'click').map((e) => e.ts);
    const rows = {};
    for (const e of evs) {
      if (e.name !== 'RasterTask' || e.ph !== 'X') continue;
      const c = clicks.filter((t) => t <= e.ts).pop();
      if (c === undefined) continue;
      const id = String(e.args?.tileData?.layerId ?? '?');
      const k = `tap${clicks.indexOf(c) + 1} +${String(Math.floor((e.ts - c) / 100000) * 100).padStart(4)}ms  ${layerNames.get(id) ?? 'layer ' + id}`;
      rows[k] = (rows[k] ?? 0) + 1;
    }
    for (const [k, n] of Object.entries(rows)) console.log(k, '×' + n);
  }
  if (args.includes('--styles')) {
    const t0 = evs.reduce((m, e) => (e.ts && e.ts < m ? e.ts : m), Infinity);
    const list = evs.filter((e) => e.ph === 'X' && (['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'EventDispatch'].includes(e.name) ? e.dur > (e.name === 'Paint' ? 200 : 1500) || e.args?.data?.type === 'click' : e.name === 'RasterTask' && e.dur > 300)).sort((a, b) => a.ts - b.ts);
    for (const e of list) console.log(String(Math.round((e.ts - t0) / 1000)).padStart(7), e.name.padEnd(18), String(Math.round(e.dur / 1000)).padStart(4) + 'ms', e.name === 'EventDispatch' ? e.args?.data?.type : e.name === 'Paint' ? JSON.stringify({ n: e.args?.data?.nodeName, clip: (e.args?.data?.clip ?? []).slice(0, 6).map(Math.round) }) : e.name === 'Layout' ? JSON.stringify(e.args?.beginData ?? {}).slice(0, 160) : e.args?.elementCount != null ? 'elements=' + e.args.elementCount : '');
  }
  const names = {}; for (const e of evs) if (e.ph === 'X' && e.dur > 2000) names[e.name] = (names[e.name] ?? 0) + e.dur / 1000;
  console.log('trace events >2ms by name (ms):', Object.fromEntries(Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, Math.round(v)])));
  traceSummary = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, Math.round(v)]));
}

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const rows = [];
for (const [name, list] of acc) {
  if (!list.length) { rows.push({ step: name, note: 'element missing' }); continue; }
  rows.push({ step: name, 'tap→paint ms': Math.round(med(list.map((x) => x.inp))), 'handler ms': Math.round(med(list.map((x) => x.proc))), 'worst frame ms': Math.round(med(list.map((x) => x.worst))), 'janky frames': med(list.map((x) => x.jank)), 'blocked ms': Math.round(med(list.map((x) => x.blocked))), 'anim lost ms': list.some((x) => x.lost != null) ? Math.round(med(list.filter((x) => x.lost != null).map((x) => x.lost))) : '' });
}
console.log(`\n=== ${label} — CPU ${RATE}× slower, ${ROUNDS} rounds (medians) ===`);
console.table(rows);
const tot = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
console.log(`TOTAL tap→paint ${tot('tap→paint ms')} ms · handler ${tot('handler ms')} ms · blocked ${tot('blocked ms')} ms · janky frames ${tot('janky frames')}`);
if (traceSummary) console.log('trace totals (ms):', traceSummary);
await browser.close();
