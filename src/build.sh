#!/bin/sh
cd "$(dirname "$0")"
python3 - <<'PY'
s=open('shell.html').read()
js='\n'.join(open(f).read() for f in ('sim.js','ai.js','ui.js'))
open('index.html','w').write(s.replace('/*SCRIPT*/',js))
PY
