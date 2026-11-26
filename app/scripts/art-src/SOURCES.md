# Calligraphy motif

Source: `../../../Pattern.png` — calligraphy extracted from the Zad Academy website (zad-academy.com) by the project owner.
⚠️ Third-party artwork: get Zad Academy's permission (or replace the file) before public launch.

`node scripts/trace-pattern.mjs` (env `BLUR=6 TH=0.5` used) cleans it (fills dithered/faded areas, smooths edges,
drops specks and the torn faded fragments), traces it with potrace, and writes:
- `public/art/motif.svg` — the clean motif with feathered edges (used for corner backdrops)
- `public/art/calligraphy-{wide,tall}.svg` — full-bleed compositions (motif + rotated echo)
- `public/art/avatar-{1..6}.svg` — placeholder sheikh avatars (gold motif crops)
