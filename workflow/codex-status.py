#!/usr/bin/python3
# Live view of the Codex review queue.  Run: ./codex-status.py   (Ctrl-C to quit)
import os, time, subprocess, json, re
here = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(here, 'work')
queue = [l.split('\t')[0] for l in open(os.path.join(W, 'codex-queue.tsv')) if l.strip()]
NAMES = {'fiqh-muyassar': 'الفقه الميسر', 'arbaeen': 'الأربعون النووية', 'seerah': 'السيرة النبوية'}
G, Y, R, D, B, X = '\033[32m', '\033[33m', '\033[31m', '\033[2m', '\033[1m', '\033[0m'
def running():
    try: out = subprocess.run(['pgrep', '-fl', 'codex exec'], capture_output=True, text=True).stdout
    except Exception: return set()
    return {m for m in re.findall(r'Lecture id: ([a-z\-]+-\d\d)', out)}
def fmt(s): s = int(s); return f'{s // 60}:{s % 60:02d}'
while True:
    run = running(); rows = []; done = fail = 0; pend_h = 0
    for lid in queue:
        topic, n = lid.rsplit('-', 1)
        log = os.path.join(W, f'{lid}.codex.log'); build = os.path.join(W, f'{lid}.build.txt'); fx = os.path.join(W, f'{lid}.fixed.txt')
        hq = open(fx).read().count('@hadith?') if os.path.exists(fx) else 0
        label = f'{NAMES[topic]} {int(n)}'
        if lid in run:
            st = os.stat(log) if os.path.exists(log) else None; age = time.time() - st.st_birthtime if st else 0
            stage = "writing transcript" if os.path.exists(fx) and st and os.path.getmtime(fx) > st.st_birthtime else "reading draft"
            if os.path.exists(os.path.join(W, f'{lid}.review.json')): stage = 'writing summary/quiz'
            rows.append(f'  {Y}● running{X}  {label:<20} {fmt(age):>6}  {D}{stage}{X}')
        elif os.path.exists(build) and open(build).read().startswith('✓'):
            done += 1; pend_h += hq
            title = next((l[6:] for l in open(build) if l.startswith('TITLE ')), '').strip()
            rows.append(f'  {G}✓ done{X}     {label:<20}        {title}  {D}({hq} hadith to verify){X}')
        elif os.path.exists(build):
            fail += 1; rows.append(f'  {R}✗ failed{X}   {label:<20}        {D}{open(build).read().splitlines()[0][:70]}{X}')
        else:
            rows.append(f'  {D}○ waiting  {label}{X}')
    os.system('clear')
    print(f'{B}  Codex reviews — الدعاة{X}   {time.strftime("%H:%M:%S")}\n')
    total = len(queue); bar = int(30 * done / total)
    print(f'  [{G}{"█" * bar}{X}{"░" * (30 - bar)}]  {done}/{total} done · {len(run)} running · {fail} failed · {pend_h} hadith waiting for Claude\n')
    print('\n'.join(rows))
    tail = open(os.path.join(W, 'codex-queue.log')).read().strip().splitlines()[-1:] if os.path.exists(os.path.join(W, 'codex-queue.log')) else []
    if tail and 'QUEUE FINISHED' in tail[0]: print(f'\n  {G}{B}Queue finished.{X}')
    print(f'\n  {D}refreshes every 10 s · Ctrl-C to quit · log: workflow/work/codex-queue.log{X}')
    import sys; sys.stdout.flush(); time.sleep(10)
