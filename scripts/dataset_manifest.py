#!/usr/bin/env python3
"""Integrity inventory of a staged deployment's authorized static data assets."""
import argparse
import json
import pathlib
from data_release import encoded,inventory,release_id,write
from canonical import SOURCES
from public_assets import safe


def generate(stage):
    stage=pathlib.Path(stage)
    names={'data/canonical/'+n for n in SOURCES.values()}|{'data/meta.json'}
    if not all(safe(stage,n) for n in names):
        raise ValueError('Incomplete canonical deployment')
    for n in ('data/network-catalog.json','data/network-search.json','data/tile-manifest.json'):
        if safe(stage,n):
            names.add(n)
    if 'data/tile-manifest.json' in names:
        doc=json.loads((stage/'data/tile-manifest.json').read_text())
        from publish_release import revision
        rev=revision(stage)
        prefix='data/tiled/'+rev+'/'
        for p in (stage/prefix).rglob('*'):
            rel=p.relative_to(stage).as_posix()
            if not rel.endswith('.gz') and safe(stage,rel):
                names.add(rel)
    from data_release import geography
    docs={k:json.loads((stage/'data/canonical'/n).read_text()) for k,n in SOURCES.items()}
    write(stage/'data/coverage.json',encoded(geography(docs)))
    names.add('data/coverage.json')
    files=inventory(stage,names)
    result={'schema':1,'revision':release_id(files),'files':files,
            'semantics':'SHA-256 of uncompressed public asset bytes; not a signature or a claim of source accuracy.'}
    write(stage/'data/dataset-manifest.json',encoded(result))
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('stage',type=pathlib.Path)
    print(generate(p.parse_args().stage)['revision'])
