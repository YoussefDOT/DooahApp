#!/bin/zsh
# Every minute: pull finished lectures from the Mac mini, upload new audio, prepare review drafts. Prints one line per event.
cd "$(dirname "$0")"
while true; do
  rsync -a --include='*.raw.json' --include='*.meta.json' --include='*.m4a' --include='duplicates.json' --exclude='*' macmini:dooah/out/ out/ 2>/dev/null || echo "WARN rsync from macmini failed"
  for r in out/*.raw.json(N); do
    id=$(basename $r .raw.json)
    [ -f work/$id.draft.txt ] && continue
    if grep -q duplicateOf $r; then mkdir -p work; touch work/$id.draft.txt; echo "DUPLICATE $id (skipped)"; continue; fi
    up=$(node upload-audio.mjs $id 2>&1 | grep -E '✓|✗|Error' | head -2 | tr '\n' ' ')
    prep=$(python3 review-prep.py $id 2>&1 | tail -1)
    echo "READY $id — $up — $prep"
  done
  st=$( { ssh -o ConnectTimeout=5 macmini 'grep -E "✗|Traceback|PIPELINE DONE" ~/dooah/run.log' 2>/dev/null; grep -E "✗|Traceback|PIPELINE DONE" out/run-macbook.log; } | sort -u)
  comm -13 <(print -r -- "$prev") <(print -r -- "$st") | grep . | sed 's/^/PIPELINE /'
  prev=$st
  sleep 60
done
