// Lossless "fast start" for MP4/M4A: moves the `moov` index box in front of `mdat` and patches
// chunk offsets (stco/co64), so browsers (esp. Safari/iOS) can start playback without seeking to the end.
// Usage: node faststart.mjs in.m4a out.m4a     (also exported as faststart(buffer) → buffer)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

function boxes(buf, start, end) {
  const out = [];
  let o = start;
  while (o + 8 <= end) {
    let size = buf.readUInt32BE(o);
    const type = buf.toString('latin1', o + 4, o + 8);
    let hdr = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(o + 8));
      hdr = 16;
    } else if (size === 0) size = end - o;
    if (size < hdr || o + size > end) throw new Error(`bad box ${type} at ${o}`);
    out.push({ type, start: o, size, hdr });
    o += size;
  }
  return out;
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'udta', 'dinf']);

function patchOffsets(moov, delta) {
  const walk = (start, end) => {
    for (const b of boxes(moov, start, end)) {
      if (CONTAINERS.has(b.type)) walk(b.start + b.hdr, b.start + b.size);
      else if (b.type === 'stco') {
        const n = moov.readUInt32BE(b.start + 12);
        for (let i = 0; i < n; i++) {
          const p = b.start + 16 + i * 4;
          const v = moov.readUInt32BE(p) + delta;
          if (v > 0xffffffff) throw new Error('offset overflow (needs co64)');
          moov.writeUInt32BE(v, p);
        }
      } else if (b.type === 'co64') {
        const n = moov.readUInt32BE(b.start + 12);
        for (let i = 0; i < n; i++) {
          const p = b.start + 16 + i * 8;
          moov.writeBigUInt64BE(moov.readBigUInt64BE(p) + BigInt(delta), p);
        }
      }
    }
  };
  walk(0, moov.length);
}

export function faststart(buf) {
  const top = boxes(buf, 0, buf.length);
  const mi = top.findIndex((b) => b.type === 'moov');
  const di = top.findIndex((b) => b.type === 'mdat');
  if (mi < 0 || di < 0) throw new Error('not an mp4 (no moov/mdat)');
  if (mi < di) return buf; // already fast-start
  const moovBox = top[mi];
  const moov = Buffer.from(buf.subarray(moovBox.start, moovBox.start + moovBox.size));
  patchOffsets(moov, moovBox.size); // everything before moov shifts forward by moov's size
  const parts = [];
  for (const [i, b] of top.entries()) {
    if (i === mi) continue;
    if (i === di) parts.push(moov);
    parts.push(buf.subarray(b.start, b.start + b.size));
  }
  return Buffer.concat(parts);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , input, output] = process.argv;
  if (!input || !output) {
    console.error('usage: node faststart.mjs in.m4a out.m4a');
    process.exit(1);
  }
  const src = fs.readFileSync(input);
  const out = faststart(src);
  fs.writeFileSync(output, out);
  console.log(out === src ? 'already fast-start' : `✓ moov moved to front (${out.length} bytes)`);
}
