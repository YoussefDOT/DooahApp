// Local Arabic transcription with Whisper large-v3-turbo (ONNX, runs on this Mac — no cloud).
// Usage: node transcribe.mjs <input.wav 16kHz mono> <out.json>
// Convert any audio first:  afconvert -f WAVE -d LEI16@16000 -c 1 in.m4a out.wav
import { pipeline, env } from '@huggingface/transformers';
import wavefile from 'wavefile';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
env.cacheDir = path.join(here, '..', 'tools', 'models'); // model cached in project, downloaded once

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error('usage: node transcribe.mjs in.wav out.json');
  process.exit(1);
}

const MODEL = process.env.WHISPER_MODEL || 'onnx-community/whisper-large-v3-turbo';

const wav = new wavefile.WaveFile(fs.readFileSync(input));
wav.toBitDepth('32f');
wav.toSampleRate(16000);
let samples = wav.getSamples();
if (Array.isArray(samples)) samples = samples[0];
const audio = Float32Array.from(samples);
const total = audio.length / 16000;
console.log(`audio ${total.toFixed(0)}s, model ${MODEL}`);

const t0 = Date.now();
const asr = await pipeline('automatic-speech-recognition', MODEL, {
  dtype: { encoder_model: process.env.ENC_DTYPE || 'q8', decoder_model_merged: 'q4' },
  device: 'cpu',
  progress_callback: (p) => {
    if (p.status === 'progress' && Math.round(p.progress) % 10 === 0) process.stdout.write(`\rdl ${p.file} ${p.progress.toFixed(0)}%   `);
  },
});
console.log(`\nmodel ready in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

// Process in 30s windows ourselves so we can checkpoint + report progress.
const WIN = 30, STEP = 30;
const segments = [];
const partial = output + '.partial.json';
let startAt = 0;
if (fs.existsSync(partial)) {
  const prev = JSON.parse(fs.readFileSync(partial, 'utf8'));
  segments.push(...prev.segments);
  startAt = prev.next;
  console.log(`resuming at ${startAt}s`);
}

for (let off = startAt; off < total; off += STEP) {
  const chunk = audio.subarray(off * 16000, Math.min(audio.length, (off + WIN) * 16000));
  const t = Date.now();
  const res = await asr(chunk, { language: 'arabic', task: 'transcribe', return_timestamps: true });
  for (const c of res.chunks || [{ timestamp: [0, chunk.length / 16000], text: res.text }]) {
    const [a, b] = c.timestamp;
    const text = c.text.trim();
    if (!text) continue;
    segments.push({ start: +(off + (a ?? 0)).toFixed(2), end: +(off + (b ?? WIN)).toFixed(2), text });
  }
  fs.writeFileSync(partial, JSON.stringify({ next: off + STEP, segments }));
  console.log(`${Math.min(off + WIN, total).toFixed(0)}/${total.toFixed(0)}s  (${((Date.now() - t) / 1000).toFixed(1)}s)  ${segments.at(-1)?.text.slice(0, 60) ?? ''}`);
}

fs.writeFileSync(output, JSON.stringify({ model: MODEL, duration: total, segments }, null, 1));
fs.rmSync(partial, { force: true });
console.log(`done in ${((Date.now() - t0) / 60000).toFixed(1)} min → ${output}`);
