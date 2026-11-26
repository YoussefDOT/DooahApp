#!/bin/zsh
# Runs on the Mac mini: download everything from Telegram, then compress + transcribe. Log: run.log
cd "$(dirname "$0")"
caffeinate -dimsu -w $$ &
.venv-tg/bin/python -u tg-download.py $(python3 -c "import json;print(json.load(open('telegram/plan.json'))['chat'])") || exit 1
.venv-mlx/bin/python -u pipeline.py
