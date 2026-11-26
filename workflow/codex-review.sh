#!/bin/zsh
# Run one Codex review: ./codex-review.sh <id> "<context>"   (logs in work/<id>.codex.log; skips if already built)
cd "$(dirname "$0")"; id=$1; ctx=$2
[ -f work/$id.fixed.txt ] && ALLOW_PENDING=1 python3 review-build.py $id >/dev/null 2>&1 && { echo "SKIP $id (already built)"; exit 0; }
/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex exec --skip-git-repo-check -C "$PWD" -s workspace-write \
  -c sandbox_workspace_write.network_access=true -c model_reasoning_effort=high -o work/$id.codex-last.txt \
  "Read CODEX_BRIEF.md (and REVIEW_BRIEF.md which it points to) in this folder and follow them exactly — especially the writing-style section. Lecture id: $id. $ctx Input: work/$id.draft.txt (read ALL of it before writing). Write work/$id.fixed.txt and work/$id.review.json, then run: ALLOW_PENDING=1 python3 review-build.py $id until it prints ✓. For style you may look at work/codextest-02.fixed.txt and work/codextest-02.review.json (a finished example), but do not copy content." \
  > work/$id.codex.log 2>&1
if ALLOW_PENDING=1 python3 review-build.py $id > work/$id.build.txt 2>&1; then echo "DONE $id — $(head -1 work/$id.build.txt)"; else echo "FAIL $id — $(head -3 work/$id.build.txt | tr '\n' ' ')"; fi
