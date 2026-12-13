#!/usr/bin/env python3
"""Prepare and atomically publish data-only releases. Never build or change application code."""
import argparse
import datetime as dt
import fcntl
import gzip
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile

from canonical import ROOT,SOURCES,SUPPLEMENTS,write as canonical_write
from data_release import encoded,inventory,release_id,verify as verify_bundle
from observation_delivery import FILES,read,validate,prefer,put,atomic_bytes,timestamp,MAX_BYTES
from public_assets import safe,REQUIRED
from publish_release import exchange,retain_tiles,revision,live_check
from check_tiles_live import request
from dataset_manifest import generate as dataset_manifest
from health import generate as health
from network_search import build as network_search

CORE_REQUIRED={'data/'+n for n in SOURCES.values()}|{'data/meta.json','data/cable-owners-curated.json'}
CORE_OPTIONAL={'data/'+n for n in SUPPLEMENTS}-CORE_REQUIRED
NETWORK={'data/network-catalog.json'}
WORLD={'data/'+n for n in FILES}
GROUPS={'world':WORLD,'network':NETWORK,'core':CORE_REQUIRED|CORE_OPTIONAL}
CODE={p for p in REQUIRED if p.startswith('js/')}
CANONICAL={'data/canonical/'+n for n in SOURCES.values()}
TILE_PATH=re.compile(r'data/tiled/[a-f0-9]{20}/(?:catalog\.json|(?:cables|landing|facilities|ixps|fibre)\.pmtiles|details/(?:cables|landing|facilities|ixps|fibre)/[0-9]+\.json)')


def hashes(root,paths):
    return inventory(root,{p for p in paths if safe(root,p)})


def signature(root,paths):
    return release_id(hashes(root,paths))


def code_signature(root):
    if not all(safe(root,p) for p in CODE):
        raise ValueError('Application scripts missing; deploy compatible software first')
    return signature(root,CODE)


def source_bytes(root,ref,source,rel):
    if source is not None:
        return (source/rel).read_bytes() if safe(source,rel) else None
    # Read data at a single pinned commit; never execute code from the incoming ref.
    p=subprocess.run(['git','-C',str(root),'show',ref+':'+rel],capture_output=True)
    if p.returncode:
        return None
    if len(p.stdout)>MAX_BYTES:
        raise ValueError('Source snapshot too large: '+rel)
    return p.stdout


def check_freshness(group,new,old):
    def get(root,rel):
        return json.loads((root/rel).read_text()) if safe(root,rel) else {}
    def not_older(label,a,b):
        if b and (not a or timestamp(a)<timestamp(b)):
            raise ValueError('Refusing older or unknown '+label+'; refresh input first')
    if group=='core':
        a,b=get(new,'data/meta.json'),get(old,'data/meta.json')
        for key in ('PeeringDB','TeleGeography','AfTerFibre'):
            def last(d):
                if key in d.get('last_success',{}):
                    return d['last_success'][key]
                return None if key in d.get('stale',[]) else d.get('updated')
            not_older(key,last(a),last(b))
    elif group=='network':
        a,b=get(new,'data/network-catalog.json'),get(old,'data/network-catalog.json')
        not_older('network catalog',a.get('observed_at'),b.get('observed_at'))


def prepare(group,out,live,root=ROOT,ref=None,source=None,tippecanoe=None):
    out,live,root=map(pathlib.Path,(out,live,root))
    if out.exists() and any(out.iterdir()):
        raise ValueError('Preparation destination must be empty')
    if source is None:
        if not ref or not re.fullmatch('[a-f0-9]{40}',ref):
            raise ValueError('A pinned Git commit or explicit snapshot directory is required')
    else:
        source=pathlib.Path(source)
        if (source/'manifest.json').is_file():
            verify_bundle(source)
    baseline=signature(live,GROUPS[group])
    for rel in sorted(GROUPS[group]):
        raw=source_bytes(root,ref,source,rel)
        # Preserve already-authorized local facility observations absent from Git.
        if raw is None and group=='core' and rel=='data/facility-evidence.json' and source is None:
            if safe(root,rel):raw=(root/rel).read_bytes()
            elif safe(live,rel):raw=(live/rel).read_bytes()
        if raw is None:
            if rel in CORE_REQUIRED and group=='core' or rel in NETWORK and group=='network':
                raise ValueError('Required source missing: '+rel)
            continue
        if len(raw)>MAX_BYTES:
            raise ValueError('Oversized source: '+rel)
        if group=='world':
            name=pathlib.Path(rel).name
            validate(name,raw)
        atomic_bytes(out/rel,raw)
    inputs=hashes(out,GROUPS[group])
    if baseline==release_id(inputs):
        print(group+': unchanged, no build or publication')
        return False
    if group=='world' and not inputs:
        print('No new public observations available')
        return False
    if group!='world':
        if code_signature(root)!=code_signature(live):
            raise ValueError('Installed app differs from data builder; deploy compatible software first')
        check_freshness(group,out,live)
    if group=='network':
        from network_catalog import validate as validate_network
        doc=json.loads((out/'data/network-catalog.json').read_text())
        old=json.loads((live/'data/network-catalog.json').read_text()) if safe(live,'data/network-catalog.json') else None
        validate_network(doc,old)
        atomic_bytes(out/'data/network-search.json',encoded(network_search(doc)))
    if group=='core':
        from snapshot_validation import validate_snapshot
        for filename in SOURCES.values():
            rel='data/'+filename
            if safe(live,rel):
                a=json.loads((out/rel).read_text())['features']
                b=json.loads((live/rel).read_text())['features']
                validate_snapshot(a,b)
        if revision(live):
            if not tippecanoe:
                raise ValueError('Existing tiled deployment requires installed tippecanoe')
            # The private per-layer build cache is reused, never published.
            cache=root/'data/tile-cache';cache.mkdir(parents=True,exist_ok=True)
            (out/'data/tile-cache').symlink_to(cache.resolve(),target_is_directory=True)
            try:
                from build_tiles import build
                from verify_tiles import verify
                build(out,tippecanoe)
                verify(out)
            finally:
                (out/'data/tile-cache').unlink(missing_ok=True)
        else:
            canonical_write(out)
    files=set(inputs)
    if group=='network':
        files.add('data/network-search.json')
    elif group=='core':
        files|=CANONICAL
        if revision(out):
            files.add('data/tile-manifest.json')
            for p in (out/'data/tiled').rglob('*'):
                rel=p.relative_to(out).as_posix()
                if TILE_PATH.fullmatch(rel) and safe(out,rel):
                    files.add(rel)
    plan={'schema':1,'group':group,'baseline':baseline,
          'code':code_signature(root) if group!='world' else None,
          'files':hashes(out,files),'source_commit':ref}
    atomic_bytes(out/'plan.json',encoded(plan))
    print('Prepared '+group+' data-only release')
    return True


def allowed(group,rel):
    if group=='world':
        return rel in WORLD
    if group=='network':
        return rel in NETWORK|{'data/network-search.json'}
    return rel in CORE_REQUIRED|CORE_OPTIONAL|CANONICAL|{'data/tile-manifest.json'} or bool(TILE_PATH.fullmatch(rel))


def copy_payload(root,rel,raw):
    p=root/rel
    atomic_bytes(p,raw)
    gz=p.with_name(p.name+'.gz')
    if rel.endswith(('.json','.geojson')) and len(raw)>=1024:
        packed=gzip.compress(raw,compresslevel=6,mtime=0)
        if len(packed)<len(raw):
            atomic_bytes(gz,packed);return
    gz.unlink(missing_ok=True)


def verify_http(candidate,url,changed,group):
    base=url.rstrip('/')+'/'
    checks=changed if group=='world' else ['data/dataset-manifest.json','health.json']
    for rel in checks:
        status,_,raw=request(base+rel,{'Cache-Control':'no-cache','Accept-Encoding':'identity'},limit=MAX_BYTES)
        if status!=200 or raw!=(candidate/rel).read_bytes():
            raise RuntimeError('Live data verification failed: '+rel)
    if group=='core' and revision(candidate):
        live_check(base,json.loads((candidate/'build.json').read_text()),revision(candidate))


def publish(prepared,live,url,verify=verify_http):
    prepared,live=pathlib.Path(prepared),pathlib.Path(live).absolute()
    if not safe(prepared,'plan.json'):
        raise ValueError('Missing prepared release plan')
    plan=json.loads((prepared/'plan.json').read_text())
    group=plan.get('group');files=plan.get('files')
    if plan.get('schema')!=1 or group not in GROUPS or not isinstance(files,dict) or not files:
        raise ValueError('Invalid release plan')
    if not all(allowed(group,p) and safe(prepared,p) for p in files) or hashes(prepared,files)!=files:
        raise ValueError('Invalid data payload or SHA-256 mismatch')
    if group=='core' and not CORE_REQUIRED|CANONICAL <= set(files):
        raise ValueError('Incomplete core payload')
    if group=='network' and not NETWORK|{'data/network-search.json'} <= set(files):
        raise ValueError('Incomplete network payload')
    lock=live.parent/('.'+live.name+'-publish.lock')
    with lock.open('a') as handle:
        fcntl.flock(handle,fcntl.LOCK_EX)
        if live.is_symlink() or not safe(live,'build.json') or any(p.is_symlink() for p in live.rglob('*')):
            raise ValueError('Expected existing safe application root')
        if group!='world':
            if code_signature(live)!=plan['code']:
                raise ValueError('Application changed during preparation')
            if signature(live,GROUPS[group])!=plan['baseline']:
                raise ValueError('Data changed during preparation; retry from current baseline')
            check_freshness(group,prepared,live)
        changed=list(files)
        if group=='world':
            changed=[]
            for rel in files:
                name=pathlib.Path(rel).name
                raw,new=read(prepared,name)
                try:_,old=read(live,name)
                except (ValueError,TypeError,KeyError):old=None
                if prefer(name,new,old):
                    changed.append(rel)
            if not changed:
                print('World snapshots unchanged or older; no publication')
                return False
        old_identity=(live.stat().st_dev,live.stat().st_ino)
        candidate=pathlib.Path(tempfile.mkdtemp(prefix='.'+live.name+'-data-',dir=live.parent))
        committed=False;preserve=False
        try:
            # Hardlink unchanged data and app assets; all changed files are replaced, not edited.
            shutil.copytree(live,candidate,dirs_exist_ok=True,copy_function=os.link)
            if group=='core':
                for rel in CORE_OPTIONAL-set(files):
                    (candidate/rel).unlink(missing_ok=True)
                    (candidate/(rel+'.gz')).unlink(missing_ok=True)
                if revision(live):
                    if not revision(prepared):
                        raise ValueError('Cannot downgrade tiled deployment')
                    shutil.rmtree(candidate/'data/tiled')
                elif revision(prepared):
                    raise ValueError('Tile mode changed; deploy software first')
            for rel in changed:
                copy_payload(candidate,rel,(prepared/rel).read_bytes())
            if group=='core' and revision(candidate):
                retain_tiles(live,candidate)
            if group!='world':
                dataset_manifest(candidate)
                atomic_bytes(candidate/'health.json',encoded(health(candidate)))
            exchange(candidate,live)
            verify(live,url,changed,group)
            committed=True
            print('Published '+group+' data; application build unchanged')
            return True
        finally:
            if not committed and candidate.exists():
                s=candidate.stat()
                if (s.st_dev,s.st_ino)==old_identity:
                    try:exchange(candidate,live)
                    except BaseException:
                        preserve=True
                        print('ROLLBACK FAILED; old root at',candidate)
                        raise
            if candidate.exists() and not preserve:
                shutil.rmtree(candidate)


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='command',required=True)
    a=sub.add_parser('prepare');a.add_argument('group',choices=GROUPS);a.add_argument('output',type=pathlib.Path);a.add_argument('--live',type=pathlib.Path,default=pathlib.Path('/var/www/piri'));a.add_argument('--ref');a.add_argument('--source',type=pathlib.Path);a.add_argument('--tippecanoe')
    b=sub.add_parser('publish');b.add_argument('prepared',type=pathlib.Path);b.add_argument('--live',type=pathlib.Path,default=pathlib.Path('/var/www/piri'));b.add_argument('--url',default='https://piri.akcin.net/')
    args=p.parse_args()
    if args.command=='prepare':
        prepare(args.group,args.output,args.live,ref=args.ref,source=args.source,tippecanoe=args.tippecanoe)
    else:
        publish(args.prepared,args.live,args.url)


if __name__=='__main__':
    main()
