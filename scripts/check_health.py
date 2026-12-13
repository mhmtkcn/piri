#!/usr/bin/env python3
"""External HTTP application-health probe; re-evaluate freshness at request time."""
import argparse
import datetime as dt
import json
from check_tiles_live import request, check
from health import source_state
from world_health import probe_world


def probe(base,require_world=False):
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
    world=probe_world(base,now)
    world_problems=[name+': '+state['status'] for name,state in world.items() if state['status']!='ok']
    # World layers are optional. Explicitly opt into failing on their status.
    if require_world:problems.extend(world_problems)
    print(json.dumps({'counts':doc['counts'],'tile_revision':rev,'problems':problems,'world':world,'world_warnings':world_problems},indent=2))
    if problems:
        raise SystemExit(1)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--url',default='https://piri.akcin.net/')
    p.add_argument('--require-world',action='store_true',help='Also fail for missing, stale or partial optional world snapshots')
    args=p.parse_args()
    probe(args.url,args.require_world)
