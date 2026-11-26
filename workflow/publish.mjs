// Step 4 — validate the reviewed content JSON and publish it.
//  • writes content/{id} (Firestore, read once per device then cached)
//  • marks the lecture ready + bumps contentVersion in catalog/main
//  • --upload-audio <file>: fast-start remux + upload into Storage (free-tier bucket, immutable cache headers)
//  • --bundle: also copies JSON to app/public/content/ (offline fallback shipped with the app)
// Usage: node publish.mjs <lectureId> <content.json> [--upload-audio path] [--bundle]
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { admin, here, mutateCatalog } from './lib.mjs';
import { faststart } from './faststart.mjs';

const [, , id, file, ...rest] = process.argv;
if (!id || !file) {
  console.error('usage: node publish.mjs <lectureId> <content.json> [--upload-audio path] [--bundle]');
  process.exit(1);
}
const flag = (f) => rest.includes(f);
const val = (f) => rest[rest.indexOf(f) + 1];
const c = JSON.parse(fs.readFileSync(file, 'utf8'));

// ——— schema check (fail loudly before touching the DB) ———
const errs = [];
const need = (cond, msg) => cond || errs.push(msg);
need(c.id === id, 'content.id must equal lectureId');
need(typeof c.summary === 'string' && c.summary.length > 40, 'summary missing/short');
need(Array.isArray(c.keyPoints), 'keyPoints[]');
need(Array.isArray(c.chapters) && c.chapters.every((x) => typeof x.start === 'number' && x.title), 'chapters[{start,title}]');
need(Array.isArray(c.transcript) && c.transcript.length > 0 && c.transcript.every((s) => typeof s.start === 'number' && typeof s.text === 'string'), 'transcript[{start,end,text}]');
need(c.transcript.every((s) => !s.kind || (s.ref && s.url)), 'quran/hadith segments need ref + url');
need(Array.isArray(c.references), 'references[]');
need(Array.isArray(c.glossary), 'glossary[]');
need(Array.isArray(c.quiz) && c.quiz.every((q) => q.options?.[q.answer] != null), 'quiz[{q,options,answer}]');
const bytes = Buffer.byteLength(JSON.stringify(c));
need(bytes < 900_000, `content too big for one Firestore doc (${bytes} bytes)`);
if (errs.length) {
  console.error('✗ invalid content:\n  - ' + errs.join('\n  - '));
  process.exit(1);
}

const { db, bucket } = await admin();

let audioUrl;
if (flag('--upload-audio')) {
  const src = val('--upload-audio');
  const ext = path.extname(src).slice(1) || 'm4a';
  const dest = `audio/${id}.${ext}`;
  const token = randomUUID();
  // lossless fast-start remux (moov before mdat) → instant playback on Safari/iOS
  const fixed = path.join(here, "work", `${id}.faststart.${ext}`);
  const raw = fs.readFileSync(src);
  let buf = raw;
  try {
    buf = faststart(raw); // mp4/m4a only
  } catch {
    /* mp3/wav/ogg: no moov index → upload as is */
  }
  fs.writeFileSync(fixed, buf);
  await bucket.upload(fixed, {
    destination: dest,
    metadata: { contentType: { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac' }[ext] || 'audio/mp4', cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } },
  });
  audioUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;
  console.log('✓ audio uploaded →', dest);
}

const duration = Math.round(Math.max(...c.transcript.map((s) => s.end || s.start)));
let version = 1;
await mutateCatalog(db, (cat) => {
  const l = cat.lectures.find((x) => x.id === id);
  if (!l) throw new Error(`lecture ${id} not in catalog`);
  version = (l.contentVersion || 0) + 1;
  l.contentVersion = version;
  l.status = 'ready';
  if (!l.duration) l.duration = duration;
  if (audioUrl) l.audio = audioUrl;
});
c.version = version;
await db.doc(`content/${id}`).set(c);
console.log(`✓ content/${id} published (v${version}, ${(bytes / 1024).toFixed(0)} KB)`);

if (flag('--bundle')) {
  const out = path.join(here, '..', 'app', 'public', 'content', `${id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(c));
  console.log('✓ bundled →', out);
}
