// Paste into the built-in browser on a https://sunnah.com page (javascript_tool), replacing PATHS with the output of
// `python3 hadith-urls.py`. Reads every page slowly (sunnah.com rate-limits), then downloads ~/Downloads/sunnah-cache.json.
// Long lists outlive one javascript_tool call: re-run the last two lines later to re-download when it is done.
const PATHS = [];
async function grab(u){ try { const r = await fetch(u); if(!r.ok) return {u, status:r.status, hs:[]}; const d = new DOMParser().parseFromString(await r.text(),'text/html');
  const hs=[...d.querySelectorAll('.actualHadithContainer')].map(h=>({ref:(h.querySelector('.hadith_reference')?.innerText||'').split('In-book')[0].replace('Reference :','').trim(),
    grade:(h.querySelector('.gradetable')?.innerText||'').replace(/\s+/g,' ').trim().slice(0,160), matn:(h.querySelector('.arabic_text_details')?.innerText||h.querySelector('.arabic_hadith_full')?.innerText||'').trim()}));
  return {u, status:200, hs} } catch(e){ return {u, status:'err', hs:[]} } }
window.__sunnah = window.__sunnah || [];
(async () => { for (const u of PATHS) { let g; for (let k=0;k<5;k++){ g = await grab(u); if (g.status!==429) break; await new Promise(r=>setTimeout(r,5000)); } window.__sunnah.push(g); await new Promise(r=>setTimeout(r,1200)); } window.__sunnahDone = true; })();
// later: if (window.__sunnahDone) { const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(window.__sunnah)])); a.download='sunnah-cache.json'; a.click(); }
