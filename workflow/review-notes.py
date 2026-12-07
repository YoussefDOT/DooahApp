# Collect the reviewers' notes (unclear words, unverified narrations, audio problems) → REVIEW_NOTES.md for the admin.
import json, os, glob
here = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(here, 'work')
plan = json.load(open(os.path.join(here, 'telegram/plan.json')))
# lesson numbers as students see them (catalog order; ids keep the original Telegram numbering)
seed = json.load(open(os.path.join(here, '..', 'app', 'src', 'data', 'catalog.seed.json')))
ORDER = {l['id']: l.get('order') for l in seed['lectures']}
out = ['# ملاحظات المراجعة — للاستماع والتدقيق', '', 'كل سطر: الوقت داخل المحاضرة ثم الملاحظة. ما كُتب «يُرجى التحقق» يحتاج إلى الاستماع للتسجيل.', '',
       '## تسجيلات ناقصة أو مكررة', '- أُعيد ترقيم الأصول الثلاثة والأربعين النووية في ٧/١٢ (كان فيهما ترقيم مزدوج): ملف «السادسة» في الأصول الثلاثة هو الدرس الخامس، ونُقل كل ما بعده رقمًا إلى الوراء؛ وحُذف «السادس» المكرر من الأربعين ونُقل ما بعده رقمًا إلى الوراء.', '- الأصول الثلاثة — الدرس العاشر (usul-thalatha-11): الملف المرفوع صامت بعد أول ثوانٍ.', '- الأربعون النووية — الدرس الثالث عشر: لا يوجد تسجيل له بعد إعادة الترقيم (الدرس الرابع عشر رُفع من التطبيق باسم «المحاضرة 15»).', '']
for t in plan['topics']:
    rows = []
    for i, _ in enumerate(t['lectures']):
        lid = f"{t['id']}-{i+1:02d}"; p = os.path.join(W, f'{lid}.review.json')
        if not os.path.exists(p) or lid not in ORDER: continue  # not in the app (e.g. a removed duplicate)
        rv = json.load(open(p))
        rows.append(f"\n### الدرس {ORDER.get(lid) or i+1}: {rv.get('title','')}")
        rows += [f'- {n}' for n in rv.get('notes', [])]
    if rows: out += [f'## {t["title"]}'] + rows + ['']
# lectures uploaded from the app (ids not from the Telegram plan): label them here
EXTRA = {'mww2j4wereuo': 'الأصول الثلاثة — الدرس 13', 'mxd1xjilkb51': 'الأصول الثلاثة — الدرس 14 (رُفع خطأً تحت «البحر الرائق» فنُقل)', 'mx310nnjdtji': 'الفقه الميسر — الدرس 14 (رُفع باسم «المحاضرة 13»)', 'mww2lyhs5jbp': 'الأربعون النووية — الدرس 14', 'mx34e0lrocsv': 'السيرة النبوية — الدرس 13', 'mxd1vjk32ooe': 'السيرة النبوية — الدرس 14', 'ehab-alsharif-01': 'محاضرة مستقلة — الشيخ إيهاب الشريف'}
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
