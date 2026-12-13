#!/usr/bin/env python3
"""External HTTP application-health probe; re-evaluate freshness at request time."""
import argparse
import datetime as dt
import json
from check_tiles_live import request, check
from health import source_state


def probe(base):
    base=base.rstrip('/')+'/'
    status,_,body=request(base+'health.json',{'Cache-Control':'no-cache'},limit=65536)
    if status!=200:
        raise RuntimeError('health.json HTTP '+str(status))
    doc=json.loads(body)
    if doc.get('schema')!=1 or not doc.get('counts') or not doc.get('sources'):
        raise RuntimeError('Invalid health schema')
    status,_,body=request(base+'build.json',{'Cache-Control':'no-cache'},limit=65536)
    if status!=200 or json.loads(body)!=doc.get('build'):
        raise RuntimeError('Inconsistent build identity')
    status,_,_=request(base,limit=65536)
    problems=[] if status==200 else ['Atlas HTTP '+str(status)]
    rev=doc.get('tile_revision')
    if rev:
        problems.extend(check(base,rev))
    else:
        problems.append('Vector tiles not active')
    now=dt.datetime.now(dt.timezone.utc)
    for name,s in doc['sources'].items():
        state=source_state(s.get('last_success'),s['max_age_hours'],now,s.get('status')=='stale')
        if state['status']!='ok':
            problems.append(name+': '+state['status'])
    print(json.dumps({'counts':doc['counts'],'tile_revision':rev,'problems':problems},indent=2))
    if problems:
        raise SystemExit(1)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--url',default='https://piri.akcin.net/')
    probe(p.parse_args().url)
