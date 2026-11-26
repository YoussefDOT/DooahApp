// Step 1 — find lectures uploaded by admins that have no transcript yet, download + convert to 16k WAV.
// Usage: node pull-pending.mjs            (lists + downloads all pending)
//        node pull-pending.mjs --list     (list only)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { admin, work } from './lib.mjs';

const listOnly = process.argv.includes('--list');
const { db } = await admin();
const snap = await db.doc('catalog/main').get();
if (!snap.exists) {
  console.log('No catalog in Firestore yet.');
  process.exit(0);
}
const c = snap.data();
const pending = c.lectures.filter((l) => (l.status === 'pending' || l.status === 'processing') && l.audio);
if (!pending.length) {
  console.log('✓ No pending lectures.');
  process.exit(0);
}
for (const l of pending) {
  const sheikh = c.sheikhs.find((s) => s.id === l.sheikhId)?.name;
  const topic = c.topics.find((t) => t.id === l.topicId)?.title;
  console.log(`• ${l.id}  «${l.title}»  — الشيخ ${sheikh} / ${topic}`);
  if (listOnly) continue;
  const src = path.join(work, `${l.id}.audio`);
  const wav = path.join(work, `${l.id}.wav`);
  if (!fs.existsSync(wav)) {
    const r = await fetch(l.audio);
    if (!r.ok) throw new Error(`download failed ${r.status} for ${l.id}`);
    fs.writeFileSync(src, Buffer.from(await r.arrayBuffer()));
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', src, wav]);
    // keep the original: publish.mjs --upload-audio re-uploads it fast-started
  }
  fs.writeFileSync(path.join(work, `${l.id}.meta.json`), JSON.stringify({ lecture: l, sheikh, topic }, null, 1));
  console.log(`  → ${wav}`);
}
