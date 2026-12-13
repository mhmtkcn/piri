#!/usr/bin/env python3
"""Stamp a deployment artifact with the actual UTC build date and Git revision."""
import datetime as dt, json, os, pathlib, re, subprocess
ROOT=pathlib.Path(__file__).resolve().parents[1]
version=(ROOT/'VERSION').read_text().strip()
if not re.fullmatch(r'\d+\.\d+\.\d+(?:[-+][\w.\-]+)?',version): raise ValueError('Invalid version')
commit=os.getenv('GITHUB_SHA','')
if not commit:
    try: commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,stderr=subprocess.DEVNULL,text=True).strip()
    except (OSError,subprocess.CalledProcessError): pass
out={'version':version,'built_at':dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),'commit':commit or None}
(ROOT/'web'/'build.json').write_text(json.dumps(out,indent=2)+'\n')
(ROOT/'build.json').write_text(json.dumps(out,indent=2)+'\n')
print(out)
