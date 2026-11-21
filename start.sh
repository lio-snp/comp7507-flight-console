#!/usr/bin/env sh
set -eu
cd "$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
python_bin=.venv/bin/python
if [ ! -x "$python_bin" ]; then python3 -m venv .venv; fi
if ! "$python_bin" -c 'import dash,plotly' >/dev/null 2>&1; then
  "$python_bin" -m pip install -r requirements.txt
fi
exec "$python_bin" app.py --port "${PORT:-8067}"
