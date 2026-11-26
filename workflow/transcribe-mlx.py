# Fast local transcription on Apple Silicon GPU (MLX Whisper large-v3-turbo).
# Usage: tools/.venv-mlx/bin/python workflow/transcribe-mlx.py in.wav out.raw.json
# Output matches transcribe.mjs: {model, duration, segments:[{start,end,text}]}
import sys, json, time, wave, numpy as np
import mlx_whisper
inp, out = sys.argv[1], sys.argv[2]
MODEL = 'mlx-community/whisper-large-v3-turbo'
with wave.open(inp) as w:
    assert w.getframerate() == 16000 and w.getnchannels() == 1, 'need 16k mono wav'
    a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
dur = len(a) / 16000
t0 = time.time()
r = mlx_whisper.transcribe(a, path_or_hf_repo=MODEL, language='ar', task='transcribe',
    condition_on_previous_text=False, no_speech_threshold=0.6, compression_ratio_threshold=2.4,
    hallucination_silence_threshold=2.0, word_timestamps=True, verbose=False)
segs = [{'start': round(s['start'], 2), 'end': round(s['end'], 2), 'text': s['text'].strip()} for s in r['segments'] if s['text'].strip()]
json.dump({'model': MODEL, 'duration': dur, 'segments': segs}, open(out, 'w'), ensure_ascii=False, indent=1)
print(f'done {dur/60:.0f} min audio in {(time.time()-t0)/60:.1f} min ({len(segs)} segments) → {out}')
