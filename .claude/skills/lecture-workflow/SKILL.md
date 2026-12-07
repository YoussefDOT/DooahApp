---
name: lecture-workflow
description: Process new lectures for the الدعاة app ("run the workflow"): pull lectures uploaded from the app (or Telegram / a WhatsApp file), transcribe them locally, have Sonnet reviewers correct the transcript and write summary/chapters/quiz with verified Quran and hadith, then publish them to Firestore, refresh the seed catalog, deploy and push. Also covers renumbering lessons, moving a misfiled upload, and fixing a published lecture.
---

# Lecture workflow ("run the workflow")

Everything runs from `workflow/` on this Mac with the Firebase **Admin** SDK (`workflow/service-account.json` — never print, copy or commit it). Working files (`work/`, `out/`, `tmp/`) are git-ignored. The owner is not a developer: report in plain words, check results yourself.

## 0. See what is waiting
```bash
cd workflow && node pull-pending.mjs --list
```
Lists catalog lectures with `status: pending|processing` and an audio URL (uploaded from the app's «رفع محاضرة»). Their titles are usually just «المحاضرة N» — the real title comes from the review.

Before anything, dump the live catalog grouped by topic (id, order, status, title, date) so you know the neighbours of each new lecture. A throwaway script is fine (`import { admin } from './lib.mjs'` → `db.doc('catalog/main').get()`); delete it afterwards.

## 1. Download + transcribe (background, ~8–20 min per lecture on MLX)
```bash
cd workflow && node pull-pending.mjs          # → work/<id>.audio + .wav + .meta.json
cd .. && for id in <ids…>; do tools/.venv-mlx/bin/python -u workflow/prep-local.py $id workflow/work/$id.audio >> workflow/out/prep-local.log 2>&1; done
```
- Run this with `run_in_background`; one `prep-local.py` at a time (it uses the GPU).
- `prep-local.py <id> <file1> [file2…]` also joins a lecture uploaded in parts, or a WhatsApp file (`~/Downloads/…`), into `out/<id>.m4a`. Output: `out/<id>.raw.json`, then `work/<id>.draft.txt` (`index<TAB>mm:ss<TAB>text`) and `.draft.json`.
- Progress: `grep -E "DONE|min, m4a" workflow/out/prep-local.log`. Wait for a draft with a background `until [ -f work/<id>.draft.txt ]; do sleep 15; done` — don't poll by hand.
- As soon as a lecture's `out/<id>.m4a` exists, make it playable (status stays «جارٍ التفريغ»): `node upload-audio.mjs <id> --force` (re-encoded copy, fast-start, new URL).

## 2. Check WHAT each recording is (always — uploads get misfiled)
Read the first ~5 draft lines and every 40th line, and compare with the previous lesson of that topic (`work/<prev>.content.json` → chapters, or the end of `<prev>.fixed.txt`):
- Is it the book/topic it was uploaded under? (e.g. a «الأصول الثلاثة» lesson — «مازلنا مع أركان الإيمان في الأصل الثاني» — was uploaded under «البحر الرائق».) If not, move it: set `topicId`, `order`, `orderLocked: true` with `mutateCatalog`, and fix `work/<id>.meta.json`.
- Is it a duplicate of a lesson we already have (same opening, same chapters)? Then ask the owner before deleting.
- Does it continue where the previous lesson stopped? That decides its lesson number. The admin's «المحاضرة N» is often off by one.
- Names: الشيخ حسن كلش is «الشيخ حسن» in written parts.

## 3. Review with Sonnet subagents (one per lecture, in parallel, background)
Use the `Agent` tool with **`model: "sonnet"`** (the owner wants Sonnet for reviews) and `run_in_background: true`. Start each one as soon as its draft exists. Prompt template (fill the `<…>`):

```
You are reviewing ONE Arabic lecture transcript for the «الدعاة» lecture app. Work only inside `/Volumes/Sigma Drive/Vibe Coding/DooahApp/workflow/` (cd there for every command).

First read, completely: `REVIEW_BRIEF.md` (the formats, rules, build step — follow it exactly) and the "Writing style" section of `CODEX_BRIEF.md` (style rules + forbidden phrases apply to you too). For a finished example of the expected quality, look at `work/<prev-id>.fixed.txt` and `work/<prev-id>.review.json` (the previous lesson of the same course — do not copy content, but keep terminology consistent).

Differences from REVIEW_BRIEF for you:
- The quran MCP tools are NOT available. Get Quran text ONLY with `./quran.sh <surah>:<ayah>[-<ayah>]` (quran.com API, Uthmani Hafs) and copy its output exactly (or exactly the part he quotes). Never type an ayah from memory.
- Hadith: verify on sunnah.com with the built-in browser tools (`mcp__Claude_Browser__*`, load with ToolSearch if deferred). Other reviewers are using the same browser right now: create your OWN tab with `tabs_create` first, pass its tabId on every call, never touch other tabs, close it when done. If you cannot verify a hadith with confidence, keep it as speech, add a `references` entry with source «لم يُعثر على تخريجه» and a `notes` line.
- Do not publish, upload, or edit any file except your two outputs.

Lecture id: `<id>`. Context: <course / book>, <sheikh>, الدرس <ordinal>, recorded <date>, uploaded as «<admin title>». The previous lesson (<n>) was «<its title>». This one seems to cover <what you saw in the draft>. <Any doubt you want answered, e.g. "tell me if anything suggests it is NOT the lesson right after <n>".>

Input: `work/<id>.draft.txt` (<N> lines; read ALL of it before writing). Outputs: `work/<id>.fixed.txt` and `work/<id>.review.json`. Build with `python3 review-build.py <id>` until it prints ✓, then read back 3–4 random stretches of `work/<id>.content.json`.

Final message: the ✓ line, the title (≤7 words, no «الدرس» prefix), <your question>, counts of ayat and verified ahadith, and every `notes` item.
```
Examples to point at: the previous lesson of the same topic if it has `.fixed.txt` + `.review.json`; for a standalone lecture `work/mwb47sylydg7.content.json` / `ehab-alsharif-01`.

## 4. Check each review, then publish
When a reviewer reports back:
```bash
python3 codex-check.py <id>          # banned phrases, «» book quotes, colloquial kept, sample
```
- Read the summary, chapter titles, a quiz question and a stretch of transcript from `work/<id>.content.json`. «القيم» flagged inside «ابن القيم» is a false positive.
- Read any note that sounds sensitive (crude wording, political names) in context before publishing.
- Publish:
```bash
node set-title.mjs <id> "<title from the review>"     # → «الدرس <ordinal of order>: <title>», titleLocked
node publish.mjs <id> work/<id>.content.json          # validates, writes content/<id>, status ready, contentVersion+1
```
`set-title.mjs` builds «الدرس …» from `order`; for a book that uses another style (e.g. «البحر الرائق — المجلس الثاني: …») set the title with `mutateCatalog` instead.
- Lectures uploaded from the app have no `section`; in «الفقه الميسر» copy the previous lesson's (`كتاب الصلاة`…).
- `node pull-pending.mjs --list` must end with «✓ No pending lectures.»

## 5. Finish: notes, seed, build, deploy, push
1. `workflow/review-notes.py`: add each new app-uploaded id to `EXTRA` with a label like «السيرة النبوية — الدرس 14», then `python3 review-notes.py` → `REVIEW_NOTES.md` (the admin's list of things to listen to).
2. Refresh the app's built-in catalog from the live one (same rule as `catalog-sync.mjs --seed`: drop `audio` from every lecture except `bahr-raiq-01`) → `app/src/data/catalog.seed.json`.
   **Do not run `catalog-sync.mjs` itself** unless the Telegram plan changed: it rewrites Telegram lectures from `telegram/plan.json` (it respects `orderLocked` / `titleLocked`).
3. `npm --prefix app run build`, look at the topic pages in the dev server (`?demo=1`; clear `localStorage` keys starting with `catalog` first or you see an old copy).
4. Deploy: `cd app && firebase deploy --only hosting,firestore,storage`. Tell the owner the build number (`رقم البناء`, e.g. `grep -rhoE "[0-9]{6}\.[0-9]{4}" app/dist/assets/*.js | sort -u | tail -1`) and that phones get it on the second open.
5. Commit only what you changed (not `exports/`, never secrets) and push to `origin main`.

## Fixing lessons that are already published
- **Renumbering** (a double-counted or missing lesson): with `mutateCatalog`, for every lecture of the topic from the bad number on: `order -= 1`, rewrite the «الدرس <ordinal>:» prefix of the title, set `orderLocked: true` and `titleLocked: true` (so `catalog-sync` never undoes it). Back up the catalog first (`workflow/tmp/catalog-v<N>-before-….json`). Grep the content docs (everything except `transcript`) for lesson ordinals — the transcript is the sheikh's words and is never edited. Ids stay the same (progress/notes on phones are keyed by id).
- **Deleting a lecture**: confirm with the owner first; remove it from `catalog/main`, delete `content/<id>` and its `audio/<id>*` files in Storage.
- **Leading silence**: `tools/.venv-mlx/bin/python trim-lecture.py <id>`, then `upload-audio.mjs <id> --force` and `publish.mjs`.
- **Edit a published lecture's text**: edit `work/<id>.fixed.txt` / `review.json`, rebuild, `publish.mjs` again (bumps `contentVersion`, phones re-download).

## Other sources
- **Telegram course groups** (the original summer-course import): `tg-login.py` (owner runs it once, types the code), `tg-list.py`, `tg-scan.py` → `telegram/manifest.json`, `tg-download.py`, `pipeline.py` (merge parts → m4a + raw transcript; ran on the Mac mini via `run-mini.sh`, pulled by `watch.sh`), `review-prep.py <id>`, then steps 3–5. `catalog-sync.mjs` turns `telegram/plan.json` into catalog lectures; `out/duplicates.json` lists files uploaded twice.
- **Codex reviews** (older path, cheaper, no browser): `CODEX_BRIEF.md`, `codex-review.sh` / `codex-queue.sh` write `@hadith?` lines; resolve them with `HADITH_BRIEF.md` or `hadith-urls.py` → `sunnah-fetch.js` (run in the built-in browser on sunnah.com, downloads `sunnah-cache.json`) → `hadith-match.py`. Build with `ALLOW_PENDING=1` only while hadith are unresolved.

## Rules that never bend
- Quran text only from `./quran.sh` (quran.com); hadith only from sunnah.com pages actually opened. Nothing from memory.
- The transcript keeps the sheikh's own words; differences with the sources go in `notes`, not in his speech.
- Free tier: no per-lecture reads in the app; all catalog changes go through `mutateCatalog` (one doc, version bump).
