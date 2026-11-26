// Upload finished lectures' compressed audio (out/<id>.m4a) → Storage, set lecture.audio + duration in catalog/main.
// Status stays as is (pending → «جارٍ التفريغ» but playable). Skips lectures that already have an audio url.
// Usage: node upload-audio.mjs [ids…]   (no ids = every out/*.m4a)
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { admin, here, mutateCatalog } from './lib.mjs';
import { faststart } from './faststart.mjs';

const out = path.join(here, 'out');
const force = process.argv.includes('--force');
let ids = process.argv.slice(2).filter((a) => a !== '--force');
if (!ids.length) ids = fs.readdirSync(out).filter((f) => /\.m4a$/.test(f) && !f.includes('.faststart')).map((f) => f.replace(/\.m4a$/, ''));
const { db, bucket } = await admin();
const cat = (await db.doc('catalog/main').get()).data();
const done = {};
for (const id of ids) {
  const l = cat.lectures.find((x) => x.id === id);
  if (!l) { console.log(`– ${id}: not in catalog (duplicate?) — skipped`); continue; }
  if (l.audio && !force) { console.log(`– ${id}: already has audio`); continue; }
  const meta = JSON.parse(fs.readFileSync(path.join(out, `${id}.meta.json`), 'utf8'));
  const fixed = path.join(out, `${id}.faststart.m4a`);
  fs.writeFileSync(fixed, faststart(fs.readFileSync(path.join(out, `${id}.m4a`))));
  const dest = force ? `audio/${id}.v${Date.now().toString(36)}.m4a` : `audio/${id}.m4a`, token = randomUUID();
  await bucket.upload(fixed, { destination: dest, metadata: { contentType: 'audio/mp4', cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } } });
  fs.rmSync(fixed);
  done[id] = { audio: `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`, duration: meta.duration };
  console.log(`✓ ${id}  ${(fs.statSync(path.join(out, `${id}.m4a`)).size / 1e6).toFixed(0)} MB  ${Math.round(meta.duration / 60)} min`);
}
if (Object.keys(done).length) {
  const c = await mutateCatalog(db, (c) => { for (const l of c.lectures) if (done[l.id]) Object.assign(l, done[l.id], { addedAt: Date.now() }); });
  console.log(`✓ catalog v${c.version} — ${Object.keys(done).length} lectures now playable`);
}
process.exit(0);
