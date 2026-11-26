# Hadith verification pass (one lecture reviewed by Codex)

The transcript `work/<id>.fixed.txt` was corrected by another model, which could not open sunnah.com. Every hadith it found is an UNVERIFIED line:
`<i>[-<j>]<TAB>@hadith?<TAB><guess ref><TAB><guess url or -><TAB><the sheikh's words>`

Your only job: resolve **every** `@hadith?` line, then build. Do not change anything else in the file (no style edits).

For each `@hadith?` line:
1. Find the hadith on **sunnah.com** in the built-in browser (`mcp__Claude_Browser__*`). Create your own tab first (`tabs_create`), pass its `tabId` on every call, close it at the end. sunnah.com blocks WebFetch/curl. Try the guessed URL first; otherwise search `https://sunnah.com/search?q=<words>`.
2. **Found, and it is what he is quoting** → replace the line with a verified entry, keeping the same `<i>[-<j>]`:
   `<i>[-<j>]<TAB>@hadith<TAB><ref, e.g. صحيح مسلم ٣٦٠><TAB><exact sunnah.com url><TAB><exact Arabic matn from the page — the relevant part only>`
   and, directly before it, a normal speech line with the sheikh's own words (`<i>[-<j>]<TAB><his words>`), unless his words are already in the line before.
3. **Not found / not sure** → turn it into a normal speech line with his words (`<i>[-<j>]<TAB><his words>`), and add to `work/<id>.review.json` → `references` an entry `{"kind": "hadith", "text": "<his words>", "source": "لم يُعثر على تخريجه"}` plus a `notes` line with the time.
4. Never invent a ref or URL; never copy matn from memory.

Then run `python3 review-build.py <id>` (without ALLOW_PENDING) until it prints ✓.
Final message: the ✓ line, how many hadith were verified, and how many were left unverified (with their times).
