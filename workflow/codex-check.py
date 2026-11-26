# Style check for a Codex review: banned phrases, book quotes, colloquial kept, pending hadith, and a sample.
import json, sys, re
lid = sys.argv[1]; W = 'work'
rv = json.load(open(f'{W}/{lid}.review.json')); fx = open(f'{W}/{lid}.fixed.txt').read()
bad = ['يسلط الضوء','يستعرض','رحلة','نستكشف','الماتع','القيم','بشكل عام','بشكل مفصل','تجدر الإشارة','من المهم','لا شك','يُعدّ','يعد من','في الختام','وختامًا','الجدير بالذكر','محوري','جوهري','إثراء','يتناول','يأخذنا','يغوص','شيق']
txt = json.dumps(rv, ensure_ascii=False)
speech = [l.split('\t', 1)[1] for l in fx.splitlines() if '\t' in l and not l.split('\t')[1].startswith('@')]
print(f'{lid}: banned={[w for w in bad if w in txt]}  «»={fx.count("«")}  إيه={fx.count("إيه")}  @hadith?={fx.count("@hadith?")}  speech_chars={sum(map(len, speech))}')
print('  SUMMARY:', rv['summary'][:330]); print('  CHAPTERS:', ' | '.join(c['title'] for c in rv['chapters']))
print('  SAMPLE:', speech[len(speech) // 2][:220])
