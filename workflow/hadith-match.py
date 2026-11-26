# Resolve Codex's unverified hadith (@hadith?) automatically against pages read from sunnah.com.
#   cache: work/sunnah-cache.json  (made in the browser: see SKILL.md "Hadith check"; merges ~/Downloads/sunnah-cache*.json)
#   For each @hadith? line: if the guessed page's matn really contains what the sheikh said (word overlap), it becomes
#   «his words» + a verified @hadith entry with the matching part of the sunnah.com matn. Otherwise it stays his speech,
#   and is listed in references as «لم يُعثر على تخريجه» + a note.   Usage: python3 hadith-match.py <id> [<id>…]
import json, os, re, sys, glob
here = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(here, 'work')
cache = {}
for f in [os.path.join(W, 'sunnah-cache.json')] + sorted(glob.glob(os.path.expanduser('~/Downloads/sunnah-cache*.json'))):
    if os.path.exists(f):
        for x in json.load(open(f)):
            if x.get('hs'): cache[x['u']] = x
json.dump(list(cache.values()), open(os.path.join(W, 'sunnah-cache.json'), 'w'), ensure_ascii=False)
COLL = {'bukhari': 'صحيح البخاري', 'muslim': 'صحيح مسلم', 'abudawud': 'سنن أبي داود', 'tirmidhi': 'جامع الترمذي', 'nasai': 'سنن النسائي',
        'ibnmajah': 'سنن ابن ماجه', 'nawawi40': 'الأربعون النووية', 'adab': 'الأدب المفرد', 'malik': 'موطأ مالك', 'riyadussalihin': 'رياض الصالحين', 'mishkat': 'مشكاة المصابيح', 'bulugh': 'بلوغ المرام'}
ar = lambda s: s.translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
def norm(s):
    s = re.sub(r'[ً-ٰٟۖ-ۭـ‏‎]', '', s)
    s = re.sub('[إأآٱ]', 'ا', s).replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.findall(r'[ء-ي]{3,}', s)
STOP = set(norm('الله صلي عليه وسلم رسول النبي قال قالت يقول عن من في علي الي ان ما لا هذا ذلك التي الذي كان ثم او ولا فقال'))
def clauses(m): return [c.strip() for c in re.split(r'(?<=[.،؛:؟!])\s+|\s*["“”«»]\s*|‏', m) if c and len(c.strip()) > 1]
def best_span(words, matn):
    sw = [w for w in norm(words) if w not in STOP]
    cs = clauses(matn); best = (0, None)
    if len(sw) < 3:  # short quote («الدين النصيحة»): accept only if every content word is in one clause of the guessed page
        allw = [w for w in norm(words)]
        for c in cs:
            if allw and all(w in set(norm(c)) for w in allw): return 1.0, c
        return 0, None
    for i in range(len(cs)):
        for j in range(i, min(len(cs), i + 8)):
            span = ' '.join(cs[i:j + 1]); st = set(norm(span)); hit = sum(1 for w in sw if w in st) / len(sw)
            if hit > best[0] + 0.05 or (hit >= best[0] - 0.02 and best[1] and len(span) < len(best[1]) and hit >= 0.4): best = (max(hit, best[0]), span)
    return best
for lid in sys.argv[1:]:
    fx = os.path.join(W, f'{lid}.fixed.txt'); rvp = os.path.join(W, f'{lid}.review.json'); rv = json.load(open(rvp))
    L = json.load(open(os.path.join(W, f'{lid}.draft.json')))['lines']; out = []; ok = miss = 0
    mm = lambda i: (lambda t: f'{int(t // 3600)}:{int(t % 3600 // 60):02d}:{int(t % 60):02d}' if t >= 3600 else f'{int(t // 60):02d}:{int(t % 60):02d}')(L[int(i.split("-")[0])]['start'])
    for line in open(fx).read().splitlines():
        p = line.split('\t')
        if len(p) < 5 or p[1] != '@hadith?': out.append(line); continue
        span, guess, url, words = p[0], p[2].strip(), p[3].strip(), p[4].strip()
        page = cache.get(url.replace('https://sunnah.com', '')) if url.startswith('https://sunnah.com/') else None
        score, text = 0, None
        if page:
            for h in page['hs']:
                s, t = best_span(words, h['matn'])
                if s > score: score, text = s, t
        out.append(f'{span}\t{words}')
        if score >= 0.5 and text:
            tail = url.split('sunnah.com/')[-1]
            if ':' in tail: coll, num = tail.split(':', 1); ref = f"{COLL.get(coll, coll)} {ar(re.sub('[a-z]', '', num))}"
            else: coll = tail.split('/')[0]; ref = f"{COLL.get(coll, coll)} {ar(' / '.join(tail.split('/')[1:]))}"
            out.append(f'{span}\t@hadith\t{ref}\t{url}\t' + re.sub(r'\s+', ' ', text).strip(' .،')); ok += 1
        else:
            miss += 1; rv.setdefault('references', []).append({'kind': 'hadith', 'text': words[:300], 'source': 'لم يُعثر على تخريجه'})
            rv.setdefault('notes', []).append(f'{mm(span)}: لم يُتحقق من الحديث على sunnah.com ({guess}) — بقي كلامًا.')
    open(fx, 'w').write('\n'.join(out) + '\n'); json.dump(rv, open(rvp, 'w'), ensure_ascii=False, indent=1)
    print(f'{lid}: verified {ok}, unverified {miss}')
