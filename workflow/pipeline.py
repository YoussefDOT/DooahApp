# Mac-mini pipeline: Telegram media (telegram/dl) → per-lecture merged audio → compressed m4a + 16k wav → MLX Whisper raw transcript.
# Outputs in out/<lectureId>.{m4a,raw.json,meta.json}. Resumable: skips lectures whose raw.json exists.
import json, os, subprocess, wave, time, hashlib, glob, sys
here = os.path.dirname(os.path.abspath(__file__))
plan = json.load(open(os.path.join(here, 'telegram/plan.json')))
man = {x['id']: x for x in json.load(open(os.path.join(here, 'telegram/manifest.json')))}
dl = os.path.join(here, 'telegram/dl'); out = os.path.join(here, 'out'); tmp = os.path.join(here, 'tmp')
os.makedirs(out, exist_ok=True); os.makedirs(tmp, exist_ok=True)
BITRATE = int(os.environ.get('BITRATE', '64000'))  # AAC-LC mono 64 kbps: transparent for speech, ~2-5x smaller than most sources
def read_pcm(path):
    """→ (raw little-endian int16 mono bytes, sample rate); accepts PCM and WAVE_FORMAT_EXTENSIBLE."""
    b = open(path, 'rb').read(); i = 12; rate = None
    while i + 8 <= len(b):
        cid, sz = b[i:i+4], int.from_bytes(b[i+4:i+8], 'little')
        if cid == b'fmt ':
            ch, rate, bits = int.from_bytes(b[i+10:i+12], 'little'), int.from_bytes(b[i+12:i+16], 'little'), int.from_bytes(b[i+22:i+24], 'little')
            assert ch == 1 and bits == 16, f'{path}: expected 16-bit mono, got {ch}ch {bits}bit'
        if cid == b'data': return b[i+8:i+8+sz], rate
        i += 8 + sz + (sz & 1)
    raise ValueError(f'{path}: no data chunk')

HOST = os.uname().nodename.split('.')[0]
REMOTE = os.environ.get('CLAIM_HOST')  # set on the helper Mac: claims are made on the Mac mini so the two never do the same lecture
def claim(lid):
    if REMOTE:
        return subprocess.run(['ssh', REMOTE, f'mkdir dooah/claims/{lid} && echo {HOST} > dooah/claims/{lid}/by'], capture_output=True).returncode == 0
    try: os.makedirs(os.path.join(here, 'claims'), exist_ok=True); os.mkdir(os.path.join(here, 'claims', lid)); open(os.path.join(here, 'claims', lid, 'by'), 'w').write(HOST); return True
    except FileExistsError: return False
def unclaim(lid):
    if REMOTE: subprocess.run(['ssh', REMOTE, f'rm -rf dooah/claims/{lid}'])
    else: subprocess.run(['rm', '-rf', os.path.join(here, 'claims', lid)])

def src(mid): return next(p for p in glob.glob(os.path.join(dl, f'{mid}.*')) if not p.endswith('.part'))
def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

jobs = []
for t in plan['topics']:
    for i, parts in enumerate(t['lectures']):
        jobs.append((f"{t['id']}-{i+1:02d}", t, i + 1, parts))

# duplicate check (same file uploaded twice under two lesson numbers)
hashes = {}
for lid, t, n, parts in jobs:
    try: hashes[lid] = [md5(src(p)) for p in parts]
    except StopIteration: print('MISSING download for', lid, parts, flush=True); hashes[lid] = [lid]
dups = {}
for a in hashes:
    for b in hashes:
        if a < b and hashes[a] == hashes[b]: dups[b] = a
json.dump(dups, open(os.path.join(out, 'duplicates.json'), 'w'), ensure_ascii=False, indent=1)
if dups: print('DUPLICATES (same audio file):', dups, flush=True)

import mlx_whisper
import numpy as np
MODEL = 'mlx-community/whisper-large-v3-turbo'
def process(lid, t, n, parts):
    raw = os.path.join(out, f'{lid}.raw.json')
    if os.path.exists(raw): return
    t0 = time.time()
    # decode each part → 44.1k mono wav, concatenate
    full = os.path.join(tmp, f'{lid}.wav'); offsets = []
    frames = []
    for p in parts:
        w = os.path.join(tmp, f'{p}.wav')
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@44100', '-c', '1', src(p), w], check=True)
        pcm, rate = read_pcm(w); assert rate == 44100, rate
        frames.append(pcm); os.remove(w)
    with wave.open(full, 'wb') as o:
        o.setnchannels(1); o.setsampwidth(2); o.setframerate(44100)
        for i, f in enumerate(frames): offsets.append(round(sum(len(x) for x in frames[:i]) / 2 / 44100, 2)); o.writeframes(f)
    dur = sum(len(x) for x in frames) / 2 / 44100; del frames
    m4a = os.path.join(out, f'{lid}.m4a')
    src_kbps = sum(os.path.getsize(src(p)) for p in parts) * 8 / max(dur, 1)
    # "compress a bit, not noticeably": cap at 64 kbps; already-small files shrink ~20% (never below 40 kbps)
    br = BITRATE if src_kbps > BITRATE * 1.25 else max(40000, int(src_kbps * 0.8 / 8000) * 8000)
    if not os.path.exists(m4a):
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(br), '-c', '1', full, m4a + '.tmp.m4a'], check=True)
        os.replace(m4a + '.tmp.m4a', m4a)
    w16 = os.path.join(tmp, f'{lid}.16k.wav')
    subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', full, w16], check=True)
    os.remove(full)
    meta = {'id': lid, 'topicId': t['id'], 'sheikhId': t['sheikhId'], 'order': n, 'parts': [{'msg': p, 'file': man[p].get('file'), 'date': man[p]['date'], 'offset': offsets[i]} for i, p in enumerate(parts)],
            'date': man[parts[0]]['date'][:10], 'duration': round(dur), 'srcBytes': sum(os.path.getsize(src(p)) for p in parts), 'm4aBytes': os.path.getsize(m4a), 'bitrate': br, 'duplicateOf': dups.get(lid)}
    json.dump(meta, open(os.path.join(out, f'{lid}.meta.json'), 'w'), ensure_ascii=False, indent=1)
    if dups.get(lid):
        os.remove(w16); print(f'{lid}: duplicate of {dups[lid]} — not transcribed', flush=True)
        json.dump({'duplicateOf': dups[lid]}, open(raw, 'w')); return
    pcm, rate = read_pcm(w16); assert rate == 16000, rate
    a = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0; del pcm
    res = mlx_whisper.transcribe(a, path_or_hf_repo=MODEL, language='ar', task='transcribe', condition_on_previous_text=False,
        no_speech_threshold=0.6, compression_ratio_threshold=2.4, hallucination_silence_threshold=2.0, word_timestamps=True, verbose=False)
    segs = [{'start': round(s['start'], 2), 'end': round(s['end'], 2), 'text': s['text'].strip()} for s in res['segments'] if s['text'].strip()]
    json.dump({'model': MODEL, 'duration': dur, 'segments': segs}, open(raw + '.tmp', 'w'), ensure_ascii=False, indent=1); os.replace(raw + '.tmp', raw)
    os.remove(w16)
    print(f'{time.strftime("%H:%M")} ✓ {lid}  {dur/60:.0f} min audio in {(time.time()-t0)/60:.1f} min  ({len(segs)} segs, m4a {meta["m4aBytes"]/1e6:.0f} MB from {meta["srcBytes"]/1e6:.0f} MB)', flush=True)
# a restart means our own earlier claims are stale (power cut / killed) → release them
if REMOTE: subprocess.run(['ssh', REMOTE, f'cd dooah/claims 2>/dev/null && for d in *; do [ -f "$d/by" ] && [ "$(cat $d/by)" = "{HOST}" ] && rm -rf "$d"; done; true'])
else:
    cd = os.path.join(here, 'claims')
    for d in (os.listdir(cd) if os.path.isdir(cd) else []):
        try:
            if open(os.path.join(cd, d, 'by')).read().strip() == HOST and not os.path.exists(os.path.join(out, f'{d}.raw.json')): subprocess.run(['rm', '-rf', os.path.join(cd, d)])
        except OSError: pass
ONLY = sys.argv[1:]  # optional: lecture ids to run
order = list(reversed(jobs)) if os.environ.get('REVERSE') else jobs  # helper Mac works from the end
for job in order:
    if ONLY and job[0] not in ONLY: continue
    if os.path.exists(os.path.join(out, f'{job[0]}.raw.json')): continue
    if not claim(job[0]): continue  # the other Mac has it
    try: process(*job)
    except Exception as e:
        print(f'✗ {job[0]} FAILED: {e!r}', flush=True); unclaim(job[0])
print('PIPELINE DONE', flush=True)
