# Step A of the review: raw Whisper segments → numbered draft lines (≈ sentences, 6–25 s) for a human/Claude reviewer.
# Usage: python3 review-prep.py <id>      → work/<id>.draft.json + work/<id>.draft.txt  ("i<TAB>mm:ss<TAB>text")
import json, sys, os, re
here = os.path.dirname(os.path.abspath(__file__))
lid = sys.argv[1]
raw = json.load(open(os.path.join(here, 'out', f'{lid}.raw.json')))
segs = [s for s in raw['segments'] if s['text'].strip()]
lines, cur = [], None
def flush():
    global cur
    if cur: lines.append(cur); cur = None
for s in segs:
    t = re.sub(r'[\u064B-\u0652]{4,}', ' ', s['text']).strip()  # Whisper garbage runs of harakat (usually over recitation)
    t = re.sub(r'\s+', ' ', t)
    if not t: continue
    if cur and (s['start'] - cur['end'] > 1.2 or (cur['end'] - cur['start'] > 6 and re.search(r'[.؟?!]$', cur['text'])) or cur['end'] - cur['start'] > 25):
        flush()
    if not cur: cur = {'start': s['start'], 'end': s['end'], 'text': t}
    else: cur['end'] = s['end']; cur['text'] += ' ' + t
flush()
# collapse Whisper loops (same short phrase repeated 3+ times in a row)
for l in lines: l['text'] = re.sub(r'(\b[^ ]+(?: [^ ]+){0,4}\b)(?: \1){2,}', r'\1', l['text'])
for i, l in enumerate(lines): l['i'] = i
work = os.path.join(here, 'work'); os.makedirs(work, exist_ok=True)
json.dump({'id': lid, 'duration': raw['duration'], 'lines': lines}, open(os.path.join(work, f'{lid}.draft.json'), 'w'), ensure_ascii=False)
mmss = lambda x: f'{int(x // 3600)}:{int(x % 3600 // 60):02d}:{int(x % 60):02d}' if x >= 3600 else f'{int(x // 60):02d}:{int(x % 60):02d}'
with open(os.path.join(work, f'{lid}.draft.txt'), 'w') as f:
    for l in lines: f.write(f"{l['i']}\t{mmss(l['start'])}\t{l['text']}\n")
print(f'{lid}: {len(segs)} segments → {len(lines)} lines, {sum(len(l["text"]) for l in lines)} chars → work/{lid}.draft.txt')
