# List the unique sunnah.com paths guessed in @hadith? lines that are not yet in work/sunnah-cache.json → prints a JS array for sunnah-fetch.js
import glob, json, os
W = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')
have = {x['u'] for x in json.load(open(os.path.join(W, 'sunnah-cache.json')))} if os.path.exists(os.path.join(W, 'sunnah-cache.json')) else set()
need = sorted({p[3].strip().replace('https://sunnah.com', '') for f in glob.glob(os.path.join(W, '*.fixed.txt')) for p in (l.rstrip('\n').split('\t') for l in open(f))
               if len(p) >= 5 and p[1] == '@hadith?' and p[3].strip().startswith('https://sunnah.com/')} - have)
print(json.dumps(need))
