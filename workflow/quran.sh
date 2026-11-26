#!/usr/bin/python3
# Exact Uthmani (Hafs) text from the quran.com API.  Usage: ./quran.sh 2:255   or   ./quran.sh 18:1-3
import sys, json, urllib.request
ref = sys.argv[1]; s, r = ref.split(':'); a, _, b = r.partition('-'); a = int(a); b = int(b or a)
out = []
for i in range(a, b + 1):
    v = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.quran.com/api/v4/quran/verses/uthmani?verse_key={s}:{i}', headers={'User-Agent': 'curl/8.7.1'})))['verses']
    out.append(v[0]['text_uthmani'].strip() if v else 'NOT_FOUND')
print(' '.join(out))
