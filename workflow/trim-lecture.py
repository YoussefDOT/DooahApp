# Remove leading silence from a lecture: re-encode out/<id>.m4a without the first N seconds and shift all times in
# work/<id>.draft.json and work/<id>.content.json by −N. Then: node upload-audio.mjs <id> --force && node publish.mjs <id> work/<id>.content.json
# Usage: tools/.venv-mlx/bin/python trim-lecture.py <id>          (N = first non-silent moment − 1 s, detected automatically)
import json, os, sys, subprocess, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); lid = sys.argv[1]
m4a = os.path.join(here, 'out', f'{lid}.m4a'); tmp = os.path.join(here, 'tmp'); os.makedirs(tmp, exist_ok=True)
wav = os.path.join(tmp, f'{lid}.trim.wav')
subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@44100', '-c', '1', m4a, wav], check=True)
b = open(wav, 'rb').read(); i = b.find(b'data'); hdr, pcm = b[:i + 8], np.frombuffer(b[i + 8:], dtype=np.int16)
loud = np.flatnonzero(np.abs(pcm) > 200)
n = max(0, int(loud[0] / 44100) - 1) if len(loud) else 0
if n < 10: print('no leading silence worth trimming'); sys.exit(0)
cut = pcm[n * 44100:]
import wave
with wave.open(wav, 'wb') as o: o.setnchannels(1); o.setsampwidth(2); o.setframerate(44100); o.writeframes(cut.tobytes())
meta_p = os.path.join(here, 'out', f'{lid}.meta.json'); meta = json.load(open(meta_p))
os.replace(m4a, m4a.replace('.m4a', '.untrimmed.m4a'))
subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(meta.get('bitrate', 48000)), '-c', '1', wav, m4a], check=True); os.remove(wav)
sh = lambda t: round(max(0.0, t - n), 2)
def shift(o):
    if isinstance(o, dict):
        for k in ('start', 'end'):
            if isinstance(o.get(k), (int, float)): o[k] = sh(o[k])
        for v in o.values(): shift(v)
    elif isinstance(o, list):
        for v in o: shift(v)
for name in (f'{lid}.draft.json', f'{lid}.content.json'):
    p = os.path.join(here, 'work', name)
    if os.path.exists(p): d = json.load(open(p)); shift(d); json.dump(d, open(p, 'w'), ensure_ascii=False, indent=1)
meta['duration'] = round(len(cut) / 44100); meta['trimmed'] = n; meta['m4aBytes'] = os.path.getsize(m4a); json.dump(meta, open(meta_p, 'w'), ensure_ascii=False, indent=1)
print(f'✓ {lid}: trimmed {n} s of leading silence → {meta["duration"] // 60} min, {meta["m4aBytes"] // 1_000_000} MB')
