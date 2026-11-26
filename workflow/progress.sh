#!/bin/zsh
# Live progress view for the lecture job (runs on the Mac mini).
cd ~/dooah
while true; do
  clear
  print -P "%B  الدعاة — تحميل وتفريغ محاضرات الدورة الصيفية%b\n"
  if pgrep -f tg-download.py >/dev/null; then
    print "  ⬇︎  Downloading from Telegram:"; grep -E '^\[' run.log | tail -1 | sed 's/^/     /'
  elif ! grep -q '^\[' run.log 2>/dev/null; then print "  …  starting"
  else print "  ✓  Download complete"; fi
  total=$(python3 -c "import json;print(sum(len(t['lectures']) for t in json.load(open('telegram/plan.json'))['topics']))")
  done=$(ls out/*.raw.json 2>/dev/null | wc -l | tr -d ' ')
  print "\n  🎙  Transcribed: $done / $total lectures\n"
  grep -E '✓|✗|DUPLICATE|MISSING|Traceback|Error' run.log | tail -12 | sed 's/^/     /'
  if grep -q 'PIPELINE DONE' run.log; then print "\n  ✅  ALL DONE — you can bring the MacBook back."; fi
  if ! pgrep -f 'tg-download.py|pipeline.py' >/dev/null && ! grep -q 'PIPELINE DONE' run.log; then print "\n  ⚠️  Job stopped — last lines:"; tail -5 run.log | sed 's/^/     /'; fi
  print "\n  (keep this Mac mini on; you can close this window, the job keeps running)"
  sleep 15
done
