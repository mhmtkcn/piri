#!/usr/bin/env python3
"""Validate generated archives and compact/detail coverage before deployment."""
import json,pathlib
from build_tiles import SOURCES,verify_archive,ROOT
def verify(root=ROOT):
    data=root/'data';m=json.loads((data/'tile-manifest.json').read_text());base=root/m['catalog'].lstrip('/')
    catalog=json.loads(base.read_text());total=0
    for k,filename in SOURCES.items():
        verify_archive(root/m['layers'][k].lstrip('/'))
        original=json.loads((data/'canonical'/filename).read_text())['features']
        compact=catalog[k]['features'];assert len(original)==len(compact),k
        assert [f['properties']['id'] for f in original]==[f['properties']['id'] for f in compact],k
        # Since v1.0.14 the stable entity ID lives only in the detail shards, not the compact catalog.
        assert all(f['properties'].get('entity_id') for f in original),(k,'canonical record without entity_id')
        assert not any('entity_id' in f['properties'] for f in compact),(k,'entity_id back in the compact catalog')
        shards={}
        originals={f['properties']['id']:f['properties'] for f in original}
        for f in compact:
            p=f['properties'];n=p['_detail']
            if n not in shards:shards[n]=json.loads((base.parent/'details'/k/f'{n}.json').read_text())
            assert str(p['id']) in shards[n],(k,p['id'])
            assert shards[n][str(p['id'])] == originals[p['id']], (k,p['id'])
        total+=len(original)
    print('Validated',total,'catalog records and five PMTiles headers')

    import gzip
    raw=sum((data/name).stat().st_size for name in SOURCES.values())
    packed=len(gzip.compress(base.read_bytes(),compresslevel=6,mtime=0))
    print('Canonical geometry bytes:',raw,'compact catalog bytes:',base.stat().st_size,'gzip catalog bytes:',packed)
    print('Combined archive bytes (not initial transfer):',sum((root/v.lstrip('/')).stat().st_size for v in m['layers'].values()))


if __name__=='__main__':
    verify()
