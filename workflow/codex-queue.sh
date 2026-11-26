#!/bin/zsh
# Run the Codex queue (work/codex-queue.tsv: id<TAB>context), 3 at a time.
cd "$(dirname "$0")"
python3 -c "
import sys
for l in open('work/codex-queue.tsv'):
    l=l.rstrip('\n')
    if l: i,c=l.split('\t',1); sys.stdout.write(i+'\0'+c+'\0')
" | xargs -0 -P ${PAR:-3} -n 2 ./codex-review.sh
echo "QUEUE FINISHED"
