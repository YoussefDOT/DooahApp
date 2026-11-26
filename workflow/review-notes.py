# Collect the reviewers' notes (unclear words, unverified narrations, audio problems) → REVIEW_NOTES.md for the admin.
import json, os, glob
here = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(here, 'work')
plan = json.load(open(os.path.join(here, 'telegram/plan.json')))
out = ['# ملاحظات المراجعة — للاستماع والتدقيق', '', 'كل سطر: الوقت داخل المحاضرة ثم الملاحظة. ما كُتب «يُرجى التحقق» يحتاج إلى الاستماع للتسجيل.', '',
       '## تسجيلات ناقصة على تيليجرام', '- الأصول الثلاثة — الدرس الخامس: ناقص. ملف «الخامسة» على تيليجرام هو في الحقيقة الدرس السادس (ومعرّفه في الكود usul-thalatha-05)، والجزءان المرفوعان من التطبيق في ٢٤/١١ باسم «المحاضرة الخامسة» كانا تسجيل الدرس الرابع نفسه فحُذفا.', '- الأصول الثلاثة — الدرس الحادي عشر: الملف المرفوع صامت بعد أول ثوانٍ.', '- الأربعون النووية — الدرس السادس: الملف المرفوع نسخة من الدرس الخامس.', '']
for t in plan['topics']:
    rows = []
    for i, _ in enumerate(t['lectures']):
        lid = f"{t['id']}-{i+1:02d}"; p = os.path.join(W, f'{lid}.review.json')
        if not os.path.exists(p): continue
        rv = json.load(open(p))
        rows.append(f"\n### الدرس {i+1}: {rv.get('title','')}")
        rows += [f'- {n}' for n in rv.get('notes', [])]
    if rows: out += [f'## {t["title"]}'] + rows + ['']
# lectures uploaded from the app (ids not from the Telegram plan): label them here
EXTRA = {'mww2j4wereuo': 'الأصول الثلاثة — الدرس 14', 'mww2lyhs5jbp': 'الأربعون النووية — المحاضرة 15', 'ehab-alsharif-01': 'محاضرة مستقلة — الشيخ إيهاب الشريف'}
rows = []
for lid, label in EXTRA.items():
    p = os.path.join(W, f'{lid}.review.json')
    if not os.path.exists(p): continue
    rv = json.load(open(p))
    rows.append(f"\n### {label}: {rv.get('title','')}")
    rows += [f'- {n}' for n in rv.get('notes', [])]
if rows: out += ['## محاضرات رُفعت من التطبيق'] + rows + ['']
open(os.path.join(here, 'REVIEW_NOTES.md'), 'w').write('\n'.join(out))
print('✓ REVIEW_NOTES.md', sum(1 for l in out if l.startswith('- ')), 'notes')
