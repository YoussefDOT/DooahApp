# الدعاة — منصة المحاضرات

PWA for جمعية الدعاة الخيرية: prayer times, sheikhs, lectures with synced transcript, chapters, mind map, Quran/hadith references, quiz, personal notes, offline listening, lock-screen controls.

## Run locally
```bash
npm --prefix app install
npm --prefix app run dev
```
Open http://localhost:5173 — add `?demo=1` to use local demo data and a fake sign-in (no Firebase). `?demo=0` turns it off.

## Firebase (project `dooahapp`)
One-time console setup:
1. **Authentication → Sign-in method → Google → Enable.**
2. **Firestore** (Standard edition, production mode).
3. **Storage** bucket in a *no-cost* US region (`US-CENTRAL1`) — required for the free tier.
4. Google Cloud Console → APIs & Services → Credentials → OAuth client “Web client (auto created by Google Service)” → Authorized redirect URIs → add `https://dooahapp.web.app/__/auth/handler`.
5. Billing → Budgets → alert at $1.

Deploy (site + security rules):
```bash
cd app && npm run build && firebase deploy --only hosting,firestore,storage
```
Live at https://dooahapp.web.app. First time: sign in with the super-admin Google account → الإدارة → «نشر» to publish the initial catalog.

## Cost design (stays in free tier)
- Entire catalog = one Firestore doc → 1 read per app open (max every 10 min).
- Lecture content = one doc, cached forever on device (versioned).
- No realtime listeners, no Cloud Functions.
- Audio served from Storage with `immutable` cache headers + service-worker cache.
- Avatars stored inline (~20 KB) in the user doc.

## Lecture workflow
Admins upload audio in the app (status «بانتظار التفريغ»). Then in Claude Code: “run the workflow” — see `.claude/skills/lecture-workflow/SKILL.md`. Needs `workflow/service-account.json` (Project settings → Service accounts → Generate new private key; never commit it).

## Art
Background calligraphy: `Pattern.png` (extracted from Zad Academy's site) cleaned and vectorised by `app/scripts/trace-pattern.mjs`. Third-party artwork — get permission or replace before public launch.
