# Lecture review brief (for one lecture)

You are reviewing ONE recorded Arabic lecture for the «الدعاة» study app of جمعية الدعاة الخيرية. Students read the transcript while listening, so it must be faithful, readable and religiously accurate. Work only inside `workflow/` of the project. Do **not** publish anything, upload anything, or edit any file except the two you create.

## Inputs
- `work/<id>.draft.txt` — the Whisper transcript split into numbered lines: `index<TAB>mm:ss<TAB>text`. Read **all** of it before writing. It is mostly Egyptian colloquial (عامية مصرية) mixed with فصحى, and full of mis-heard words.
- `work/<id>.draft.json` — same lines with exact times (you do not need to edit it).
- Context (course, sheikh, lesson number) is given in your task message.

## Output 1 — `work/<id>.fixed.txt` (the corrected transcript)
One entry per line, in time order:
```
<i>[-<j>]<TAB><corrected text>
<i>[-<j>]<TAB>@quran<TAB><surah>:<ayah>[-<ayah>]<TAB><exact Uthmani text>
<i>[-<j>]<TAB>@hadith<TAB><ref, e.g. صحيح البخاري ٦٤١٢><TAB><https://sunnah.com/...><TAB><exact Arabic matn as on sunnah.com>
```
- `i-j` = the draft line(s) this entry covers. You may merge consecutive draft lines into one sentence (`12-14`) or put several entries on the same draft line (e.g. speech, then the ayah he recites, then speech again — all `12`). Keep time order.
- **Keep the sheikh's own words**, including colloquial phrasing («يبقى إذن»، «إيه»، «تمام؟»). Do NOT paraphrase, summarise or convert to فصحى. Fix only what Whisper mis-heard, using context and the subject's terminology (e.g. «الوصول التلاتة» → «الأصول الثلاثة», «مزلم» → «مظلم», «الصرع» → «الشرع», scholar and book names). Add light punctuation (، . ؟ : «») so it reads naturally. Correct **every** line, including common colloquial mis-spellings from Whisper (e.g. «إيزا» → «إذًا», «ازاي» → «إزاي»). Use correct hamzas/taa marbuta where obvious.
- **Delete** (by not covering the draft line) only real noise: Whisper hallucinations («ترجمة نانسي قنقر», «اشتركوا في القناة»), loops of a repeated phrase, text over silence. Never drop real speech. The build fails if you drop more than ~8% of lines or shorten the speech below 60%.
- **Quran**: whenever the sheikh recites or quotes an ayah (even partly, even mis-heard), put it on its own `@quran` entry. Identify it with `search_quran` if needed, then take the text **only** from `fetch_quran` (edition ar-uthmani-hafs) — never from the transcript or memory. Call `fetch_grounding_rules` first and pass its nonce. If he quotes only part of an ayah, copy exactly that part from the fetched text. If he recites several ayat, use a range `18:1-3` and the fetched text of all of them. Load the Quran tools with ToolSearch (query `quran`) if they are deferred.
- Only attach an ayah when you are confident which ayah he is reciting/quoting. If unsure, keep his words as speech and add a `notes` line.
- Never "correct" what the sheikh himself said (numbers, wording, attributions) to match a source — keep his words in the speech line and mention the difference in `notes`. (A `@hadith`/`@quran` entry always carries the verified source text; his own paraphrase around it stays as speech.)
- **Names of people, parties, groups, places in current events/politics**: write a name only when the audio clearly supports it (or the context makes it unambiguous). Never turn a garbled word into a specific political name by guessing — write «…» and add a `notes` line instead.
- **Hadith**: when he quotes a hadith, find it on **sunnah.com** (search the site or the web for its wording, then fetch the hadith page) and use the exact matn from that page plus the page URL (e.g. `https://sunnah.com/bukhari:6412`) and a ref like «صحيح البخاري ٦٤١٢» / «صحيح مسلم ٢٦٩٩» / «سنن الترمذي ٢٦٤٦». The matn may be the relevant part only. If you cannot find it on sunnah.com with confidence, **keep it as normal speech** and add a `references` entry with `"source": "لم يُعثر على تخريجه"` and a `notes` line. Never invent a reference or URL.
  sunnah.com blocks WebFetch/curl (403): read it in the **built-in browser** (`mcp__Claude_Browser__*` tools). Other reviewers use the same browser at the same time, so first create **your own tab** (`tabs_create`) and pass that `tabId` on every browser call; never touch other tabs; close your tab when done. Use sunnah.com's search page `https://sunnah.com/search?q=<words>` then open the hadith page and read its Arabic text with `get_page_text`/`find`. Sayings of scholars/companions that are not hadith stay normal speech (you may cite them as `book` references).

## Output 2 — `work/<id>.review.json`
```json
{
  "title": "short real title of THIS lesson, ≤ 7 words, no «الدرس» prefix",
  "summary": "one paragraph, 80–150 words, فصحى",
  "keyPoints": ["6–12 فوائد, one sentence each"],
  "chapters": [{"at": <draft line index where it starts>, "title": "≤ 6 words", "summary": "one sentence"}],
  "mindmap": {"label": "<lesson title>", "children": [{"label": "≤ 6 words", "at": <line>, "children": [{"label": "...", "at": <line>}]}]},
  "glossary": [{"term": "مصطلح", "meaning": "شرح موجز"}],
  "references": [{"kind": "book", "text": "what is quoted/mentioned", "source": "الكتاب/العالم", "at": <line>}],
  "quiz": [{"q": "...", "options": ["...", "...", "...", "..."], "answer": <index>, "explain": "..."}],
  "notes": ["anything uncertain for the admin: unclear words, unverified hadith, audio problems"]
}
```
- chapters: 6–14 topical sections in time order; the first usually starts at line 0.
- mindmap: root = lesson title; 3–6 branches; at most 3 levels; `at` when a node maps to a moment.
- quiz: 4–6 MCQs answerable from this lesson, 4 options, `explain` cites what the sheikh said. **Make them genuinely challenging**: every wrong option must be plausible and written with the same length, detail and tone as the right one (the right answer must never be the longest or most "complete-sounding" option), and spread the correct answer over different positions (0–3). The build rejects quizzes that break this.
- glossary: the technical terms the lesson uses (عقيدة/فقه/حديث/سيرة).
- Quran and hadith references are added automatically from the transcript — list only books/scholar quotes and unverified narrations in `references`.
- Everything Arabic. Do not add rulings or opinions the sheikh did not state.

## Build & check (required)
Run `python3 review-build.py <id>` from `workflow/`. It writes `work/<id>.content.json` and prints `✓ …` or a list of problems. Fix and re-run until it prints `✓`. Then read back 3–4 random stretches of `work/<id>.content.json` to make sure the text is right (required — say in your report that you did).

## Final report (your last message)
Exactly: the `✓` line from the build, the title, counts of ayat and verified ahadith, and every item from `notes` (uncertain words with their mm:ss, unverified narrations). Keep it short.
