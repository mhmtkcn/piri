#!/usr/bin/env python3
"""Validate generated archives and compact/detail coverage before deployment."""
import json,pathlib
from build_tiles import SOURCES,verify_archive,ROOT
data=ROOT/'data';m=json.loads((data/'tile-manifest.json').read_text());base=ROOT/m['catalog'].lstrip('/')
catalog=json.loads(base.read_text());total=0
for k,filename in SOURCES.items():
    verify_archive(ROOT/m['layers'][k].lstrip('/'))
    original=json.loads((data/filename).read_text())['features']
    compact=catalog[k]['features'];assert len(original)==len(compact),k
    assert [f['properties']['id'] for f in original]==[f['properties']['id'] for f in compact],k
    shards={}
    for f in compact:
        p=f['properties'];n=p['_detail']
        if n not in shards:shards[n]=json.loads((base.parent/'details'/k/f'{n}.json').read_text())
        assert str(p['id']) in shards[n],(k,p['id'])
    total+=len(original)
print('Validated',total,'catalog records and five PMTiles headers')
