# Step C of the review: draft + reviewer files → work/<id>.content.json (LectureContent), with strict validation.
# Inputs:  work/<id>.draft.json   (from review-prep.py)
#          work/<id>.fixed.txt    corrected transcript, one entry per line, in time order:
#              <i>[-<j>]<TAB><corrected text>                                   ← normal speech covering draft lines i..j
#              <i>[-<j>]<TAB>@quran<TAB><s>:<a>[-<b>]<TAB><exact Uthmani text from fetch_quran>
#              <i>[-<j>]<TAB>@hadith<TAB><ref e.g. صحيح البخاري ٦٤١٢><TAB><https://sunnah.com/...><TAB><exact Arabic matn from sunnah.com>
#            Several entries may share a draft line (time is split by text length). Draft lines not covered = dropped (noise/hallucination).
#          work/<id>.review.json  {title, summary, keyPoints[], chapters[{at,title,summary}], mindmap{label,children[{label,at?,note?,children?}]},
#                                  glossary[{term,meaning}], references[{kind:'book'|'hadith', text, source, url?, at?}], quiz[{q,options,answer,explain}],
#                                  notes[] (anything uncertain for the admin)}   — `at` = draft line index
# Usage: python3 review-build.py <id>
import json, sys, os, re
here = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(here, 'work')
lid = sys.argv[1]
draft = json.load(open(os.path.join(W, f'{lid}.draft.json'))); L = draft['lines']
rv = json.load(open(os.path.join(W, f'{lid}.review.json')))
SURA = ['الفاتحة','البقرة','آل عمران','النساء','المائدة','الأنعام','الأعراف','الأنفال','التوبة','يونس','هود','يوسف','الرعد','إبراهيم','الحجر','النحل','الإسراء','الكهف','مريم','طه','الأنبياء','الحج','المؤمنون','النور','الفرقان','الشعراء','النمل','القصص','العنكبوت','الروم','لقمان','السجدة','الأحزاب','سبأ','فاطر','يس','الصافات','ص','الزمر','غافر','فصلت','الشورى','الزخرف','الدخان','الجاثية','الأحقاف','محمد','الفتح','الحجرات','ق','الذاريات','الطور','النجم','القمر','الرحمن','الواقعة','الحديد','المجادلة','الحشر','الممتحنة','الصف','الجمعة','المنافقون','التغابن','الطلاق','التحريم','الملك','القلم','الحاقة','المعارج','نوح','الجن','المزمل','المدثر','القيامة','الإنسان','المرسلات','النبأ','النازعات','عبس','التكوير','الانفطار','المطففين','الانشقاق','البروج','الطارق','الأعلى','الغاشية','الفجر','البلد','الشمس','الليل','الضحى','الشرح','التين','العلق','القدر','البينة','الزلزلة','العاديات','القارعة','التكاثر','العصر','الهمزة','الفيل','قريش','الماعون','الكوثر','الكافرون','النصر','المسد','الإخلاص','الفلق','الناس']
assert len(SURA) == 114
ar = lambda n: str(n).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
errs = []
def span(tok):
    m = re.fullmatch(r'(\d+)(?:-(\d+))?', tok.strip())
    if not m: raise ValueError(f'bad line ref {tok!r}')
    a, b = int(m[1]), int(m[2] or m[1])
    if not (0 <= a <= b < len(L)): raise ValueError(f'line ref out of range {tok!r}')
    return a, b
entries = []
for n, raw in enumerate(open(os.path.join(W, f'{lid}.fixed.txt')).read().splitlines(), 1):
    if not raw.strip(): continue
    parts = raw.split('\t')
    try:
        a, b = span(parts[0])
        if len(parts) >= 2 and parts[1] == '@quran':
            ref, text = parts[2].strip(), parts[3].strip()
            m = re.fullmatch(r'(\d+):(\d+)(?:-(\d+))?', ref); assert m, f'bad ayah ref {ref}'
            s, x, y = int(m[1]), int(m[2]), int(m[3] or m[2]); assert 1 <= s <= 114
            entries.append(dict(a=a, b=b, kind='quran', text=text, ref=f'{SURA[s-1]}: {ar(x)}' + (f'–{ar(y)}' if y != x else ''), url=f'https://quran.com/{s}/{x}' + (f'-{y}' if y != x else '')))
            assert re.search(r'[ً-ْٰ]', text), f'quran text has no diacritics (not copied from fetch_quran?): {ref}'
        elif len(parts) >= 2 and parts[1] == '@hadith?':
            # unverified hadith (Codex pass): <guess ref><TAB><guess sunnah.com url or -><TAB><the sheikh's wording>. Must be verified before publishing.
            if os.environ.get('ALLOW_PENDING'): entries.append(dict(a=a, b=b, text=parts[4].strip()))
            else: errs.append(f'fixed.txt line {n}: unverified hadith left (@hadith?) — verify on sunnah.com: {parts[2].strip()}')
        elif len(parts) >= 2 and parts[1] == '@hadith':
            ref, url, text = parts[2].strip(), parts[3].strip(), parts[4].strip()
            assert url.startswith('https://sunnah.com/'), f'hadith url must be sunnah.com: {url}'
            entries.append(dict(a=a, b=b, kind='hadith', text=text, ref=ref, url=url))
        else:
            text = '\t'.join(parts[1:]).strip(); assert text, 'empty text'
            entries.append(dict(a=a, b=b, text=text))
    except Exception as e:
        errs.append(f'fixed.txt line {n}: {e}')
# order + timing
for k in range(1, len(entries)):
    if entries[k]['a'] < entries[k-1]['a']: errs.append(f'entries out of order near draft line {entries[k]["a"]}')
groups = {}
for e in entries: groups.setdefault((e['a'], e['b']), []).append(e)
transcript = []
for (a, b), es in groups.items():
    t0, t1 = L[a]['start'], L[b]['end']; tot = sum(len(e['text']) for e in es) or 1; t = t0
    for e in es:
        d = (t1 - t0) * len(e['text']) / tot
        seg = {'start': round(t, 2), 'end': round(t + d, 2), 'text': e['text']}
        if e.get('kind'): seg.update(kind=e['kind'], ref=e['ref'], url=e['url'])
        transcript.append(seg); t += d
transcript.sort(key=lambda s: s['start'])
covered = {i for e in entries for i in range(e['a'], e['b'] + 1)}
dropped = [i for i in range(len(L)) if i not in covered]
at = lambda i: round(L[int(i)]['start'], 2)
# references: every quran/hadith segment + reviewer extras (books, unverified)
refs = []
for s in transcript:
    if s.get('kind'): refs.append({'kind': s['kind'], 'text': s['text'], 'source': s['ref'], 'url': s['url'], 'start': s['start']})
for r in rv.get('references', []):
    x = {'kind': r['kind'], 'text': r['text'], 'source': r['source']}
    if r.get('url'): x['url'] = r['url']
    if r.get('at') is not None: x['start'] = at(r['at'])
    refs.append(x)
nid = [0]
def node(n, depth=0):
    nid[0] += 1
    o = {'id': f'n{nid[0]}', 'label': n['label']}
    if n.get('at') is not None: o['start'] = at(n['at'])
    if n.get('note'): o['note'] = n['note']
    if n.get('children'):
        if depth >= 2: errs.append(f'mindmap deeper than 3 levels at {n["label"]}')
        o['children'] = [node(c, depth + 1) for c in n['children']]
    return o
content = {
    'id': lid, 'version': 0, 'summary': rv['summary'], 'keyPoints': rv['keyPoints'],
    'chapters': [{'start': at(c['at']), 'title': c['title'], **({'summary': c['summary']} if c.get('summary') else {})} for c in rv['chapters']],
    'transcript': transcript, 'mindmap': node(rv['mindmap']), 'references': refs, 'glossary': rv.get('glossary', []), 'quiz': rv['quiz'],
}
# checks
need = lambda c, m: c or errs.append(m)
need(rv.get('title') and len(rv['title']) <= 60, 'title missing/too long (≤60 chars, no «الدرس …» prefix)')
need(not re.match(r'^الدرس', rv.get('title', '')), 'title must not start with «الدرس» (prefix is added automatically)')
need(80 <= len(rv['summary'].split()) <= 170, f'summary should be 80–150 words (got {len(rv["summary"].split())})')
need(6 <= len(rv['keyPoints']) <= 12, 'keyPoints 6–12')
need(6 <= len(rv['chapters']) <= 14, 'chapters 6–14')
need(all(x['start'] <= y['start'] for x, y in zip(content['chapters'], content['chapters'][1:])), 'chapters not in time order')
need(4 <= len(rv['quiz']) <= 6 and all(0 <= q['answer'] < len(q['options']) and len(q['options']) >= 3 for q in rv['quiz']), 'quiz 4–6 items with valid answer index')
# fair MCQs: the right answer must not be the give-away longest option, and its position must vary
for k, q in enumerate(rv['quiz'], 1):
    right = len(q['options'][q['answer']]); wrong = [len(o) for j, o in enumerate(q['options']) if j != q['answer']]
    need(right <= max(wrong) * 1.1 + 2, f'quiz {k}: correct option is clearly the longest ({right} vs ≤{max(wrong)} chars) — make the wrong options as long and specific')
    need(right >= min(wrong) * 0.6, f'quiz {k}: correct option is much shorter than the others')
pos = [q['answer'] for q in rv['quiz']]
need(max(pos.count(i) for i in set(pos)) <= (len(pos) + 1) // 2 and len(set(pos)) >= 3, f'quiz answer positions too uniform {pos} — spread the correct answer over at least 3 positions')
need(3 <= len(rv['mindmap'].get('children', [])) <= 6, 'mindmap root needs 3–6 branches')
need(len(dropped) <= max(8, len(L) * 0.08), f'too many draft lines dropped ({len(dropped)}): {dropped[:20]} — keep all real speech')
kept = sum(len(s['text']) for s in transcript if not s.get('kind')); orig = sum(len(l['text']) for l in L)
need(kept >= orig * 0.6, f'corrected transcript is much shorter than the speech ({kept} vs {orig} chars) — do not summarise, keep the sheikh\'s wording')
bad = [w for w in ['ترجمة نانسي', 'اشتركوا في القناة', 'نانسي قنقر'] if any(w in s['text'] for s in transcript)]
need(not bad, f'hallucination left in transcript: {bad}')
n_bytes = len(json.dumps(content, ensure_ascii=False).encode())
need(n_bytes < 900_000, f'content too big {n_bytes}')
if errs:
    print('✗ ' + lid + '\n  - ' + '\n  - '.join(errs)); sys.exit(1)
json.dump(content, open(os.path.join(W, f'{lid}.content.json'), 'w'), ensure_ascii=False, indent=1)
q = sum(1 for s in transcript if s.get('kind') == 'quran'); h = sum(1 for s in transcript if s.get('kind') == 'hadith')
print(f'✓ {lid}: {len(transcript)} segments ({q} quran, {h} hadith), {len(content["chapters"])} chapters, {len(refs)} refs, {len(rv["quiz"])} quiz, dropped {len(dropped)} lines, {n_bytes//1024} KB')
print('TITLE', rv['title'])
for n in rv.get('notes', []): print('NOTE', n)
