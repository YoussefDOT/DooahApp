# Local (non-Telegram) lecture prep: one or more audio files → out/<id>.m4a (AAC mono, joined in order) + meta.json,
# then MLX Whisper → out/<id>.raw.json and review-prep → work/<id>.draft.txt. Same settings as pipeline.py.
# Usage: tools/.venv-mlx/bin/python workflow/prep-local.py <id> <file1> [file2 …]
import json, os, sys, subprocess, wave, time
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, 'out'); tmp = os.path.join(here, 'tmp')
os.makedirs(out, exist_ok=True); os.makedirs(tmp, exist_ok=True)
lid, files = sys.argv[1], sys.argv[2:]
def pcm(path):
    w = os.path.join(tmp, f'{lid}.part.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', w], check=True)
    with wave.open(w) as r: b = r.readframes(r.getnframes())
    os.remove(w); return b
t0 = time.time(); frames = [pcm(f) for f in files]
offsets = [round(sum(len(x) for x in frames[:i]) / 2 / 44100, 2) for i in range(len(frames))]
full = os.path.join(tmp, f'{lid}.wav')
with wave.open(full, 'wb') as o:
    o.setnchannels(1); o.setsampwidth(2); o.setframerate(44100)
    for f in frames: o.writeframes(f)
dur = sum(len(x) for x in frames) / 2 / 44100; del frames
src_kbps = sum(os.path.getsize(f) for f in files) * 8 / max(dur, 1)
br = 64000 if src_kbps > 80000 else max(40000, int(src_kbps * 0.8 / 8000) * 8000)
m4a = os.path.join(out, f'{lid}.m4a')
codec = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', files[0]], capture_output=True, text=True).stdout.strip()
if len(files) == 1 and codec == 'aac' and src_kbps <= 64000:
    # already small AAC (e.g. WhatsApp voice): re-encoding would only grow it and lose quality → copy the stream as is
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', files[0], '-vn', '-c:a', 'copy', '-f', 'mp4', m4a + '.tmp.m4a'], check=True); br = int(src_kbps)
else:
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(br), '-c', '1', full, m4a + '.tmp.m4a'], check=True)
os.replace(m4a + '.tmp.m4a', m4a)
w16 = os.path.join(tmp, f'{lid}.16k.wav')
subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', full, w16], check=True); os.remove(full)
meta = {'id': lid, 'parts': [{'file': os.path.basename(f), 'offset': offsets[i]} for i, f in enumerate(files)], 'duration': round(dur),
        'srcBytes': sum(os.path.getsize(f) for f in files), 'm4aBytes': os.path.getsize(m4a), 'bitrate': br}
json.dump(meta, open(os.path.join(out, f'{lid}.meta.json'), 'w'), ensure_ascii=False, indent=1)
print(f'{lid}: {dur/60:.0f} min, m4a {meta["m4aBytes"]/1e6:.0f} MB @ {br//1000} kbps (parts at {offsets})', flush=True)
raw = os.path.join(out, f'{lid}.raw.json')
subprocess.run([sys.executable, os.path.join(here, 'transcribe-mlx.py'), w16, raw], check=True); os.remove(w16)
subprocess.run(['python3', os.path.join(here, 'review-prep.py'), lid], check=True)
print(f'{lid}: DONE in {(time.time()-t0)/60:.1f} min', flush=True)
