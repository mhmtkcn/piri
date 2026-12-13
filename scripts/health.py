#!/usr/bin/env python3
"""Generate public-safe application health; no server or secret telemetry."""
import argparse
import datetime as dt
import json
import pathlib

UTC = dt.timezone.utc


def stamp(value):
    try:
        t = dt.datetime.fromisoformat(str(value).replace('Z','+00:00'))
        return t if t.tzinfo else None
    except ValueError:
        return None


def source_state(value, hours, now, retained=False):
    t = stamp(value)
    if t is None:
        return {'last_success':None,'max_age_hours':hours,'status':'unknown'}
    age = (now-t).total_seconds()/3600
    status = 'stale' if retained or age>hours or age < -1 else 'ok'
    return {'last_success':t.isoformat(),'max_age_hours':hours,'status':status}


def generate(root, now=None):
    now = now or dt.datetime.now(UTC)
    def read(rel):
        p = root / rel
        return json.loads(p.read_text()) if p.is_file() else {}
    build = read('build.json')
    meta = read('data/meta.json')
    manifest = read('data/tile-manifest.json')
    from canonical import SOURCES
    counts = {}
    for k,name in SOURCES.items():
        p = root / 'data/canonical' / name
        if not p.is_file():
            raise ValueError('Missing canonical layer: '+name)
        doc = json.loads(p.read_text())
        counts[k] = len(doc['features'])
    # Legacy metadata has a common refresh date, but a stale source has no
    # known successful timestamp. Do not silently count an attempted refresh.
    def last(k):
        return meta.get('last_success',{}).get(k,None if k in meta.get('stale',[]) else meta.get('updated'))
    sources = {k:source_state(last(k), 9*24, now, k in meta.get('stale',[]))
               for k in ('PeeringDB','TeleGeography','AfTerFibre')}
    net = read('data/network-catalog.json')
    if net:
        sources['network_catalog'] = source_state(net.get('observed_at'),9*24,now)
    return {'schema':1,'generated_at':now.isoformat(),'build':build,
            'tile_revision':manifest.get('revision'),'counts':counts,'sources':sources}


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('stage',type=pathlib.Path)
    args=p.parse_args()
    doc=generate(args.stage)
    (args.stage/'health.json').write_text(json.dumps(doc,indent=2)+'\n')
