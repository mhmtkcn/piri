#!/usr/bin/env python3
"""Content-addressed core infrastructure release bundles; no external dependencies.

Only explicitly public snapshot inputs and derived canonical files are included.
A release can be installed in a disposable deployment checkout independently of
the application commit. SHA-256 checks detect corruption, not malicious authors.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import re
import shutil
import tempfile
import os

from canonical import ROOT, SOURCES, SUPPLEMENTS, load
from public_assets import safe

SCHEMA = 1
REQUIRED = {'data/'+n for n in SOURCES.values()} | {'data/meta.json','data/cable-owners-curated.json'}
OPTIONAL = {'data/'+n for n in SUPPLEMENTS if n!='cable-owners-curated.json'}
CANONICAL = {'data/canonical/'+n for n in SOURCES.values()}
REPORTS = {'coverage.json','changes.json'}
MAX_HISTORY = 52


def encoded(doc):
    return (json.dumps(doc,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n').encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def write(path,raw):
    path.parent.mkdir(parents=True,exist_ok=True)
    if path.is_file() and path.read_bytes()==raw:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(raw)
        tmp=pathlib.Path(f.name)
    tmp.chmod(0o644)
    tmp.replace(path)


def read(path):
    return json.loads(path.read_text())


def inventory(root, paths):
    return {name:{'sha256':digest((root/name).read_bytes()),'bytes':(root/name).stat().st_size}
            for name in sorted(paths)}


def release_id(files):
    return digest(encoded(files))


def verify(bundle):
    bundle=pathlib.Path(bundle)
    if not safe(bundle,'manifest.json'):
        raise ValueError('Missing or unsafe release manifest')
    doc=read(bundle/'manifest.json')
    files=doc.get('files')
    if doc.get('schema')!=SCHEMA or not isinstance(files,dict):
        raise ValueError('Unsupported release schema')
    paths=set(files)
    if not (REQUIRED|CANONICAL|REPORTS) <= paths or paths-(REQUIRED|OPTIONAL|CANONICAL|REPORTS):
        raise ValueError('Unexpected or missing release paths')
    if doc.get('revision')!=release_id(files):
        raise ValueError('Invalid release identity')
    content={k:v for k,v in files.items() if k!='changes.json'}
    if doc.get('snapshot_revision')!=release_id(content):
        raise ValueError('Invalid snapshot identity')
    if not all(safe(bundle,p) for p in paths):
        raise ValueError('Missing or unsafe release payload')
    if inventory(bundle,paths)!=files:
        raise ValueError('Release payload integrity check failed')
    return doc


from country_codes import country_code, normalized_country, landing_index, cable_country_evidence, values


def geography(docs):
    rows=collections.defaultdict(collections.Counter)
    unknown=collections.Counter()
    unrecognized=collections.defaultdict(collections.Counter)
    totals={}
    index=landing_index(docs)
    for kind,doc in docs.items():
        features=doc['features']
        totals[kind]=len(features)
        for f in features:
            p=f['properties']
            raw=values(p.get('countries')) if kind=='cables' else [p.get('country')]
            if kind=='cables':
                reported,linked=cable_country_evidence(p,index)
                codes=set(reported)|set(linked)
            else:
                code=normalized_country(kind,p)
                codes={code} if code else set()
            for v in raw:
                if isinstance(v,str) and v.strip() and country_code(v) is None:
                    unrecognized[kind][v]+=1
            if kind=='landing' and not codes and p.get('name'):
                unrecognized[kind][str(p['name']).split(',')[-1].strip()]+=1
            if not codes:
                unknown[kind]+=1
            for code in codes:
                rows[code][kind]+=1
                if kind=='facilities':
                    if p.get('precision') in ('building','site','address'):
                        rows[code]['facility_reported_precise']+=1
                    if p.get('identity_status')=='review':
                        rows[code]['facility_identity_review']+=1
    return {'schema':1,'semantics':'Mapped source observations; not exhaustive national inventory or market penetration. Explicit codes and reviewed country names are normalized; landing country suffixes are matched exactly. Unknowns remain unknown. Cable coverage includes explicit country labels and exact linked landing records, not inferred routes. A cable may count in multiple countries.',
            'totals':totals,'unknown_country':{k:unknown[k] for k in totals},
            'unrecognized_labels':{k:dict(sorted(v.items())) for k,v in sorted(unrecognized.items())},
            'countries':{k:dict(v) for k,v in sorted(rows.items())}}


TRACKED=('name','org','status','kind','owners','suppliers','mw','mw_basis','precision','live','country','countries')


def index(docs):
    result={}
    for kind,doc in docs.items():
        for f in doc['features']:
            p=f['properties']; ident=p['entity_id']
            if ident in result:
                raise ValueError('Duplicate stable ID in change history')
            result[ident]={'layer':kind,'fields':{k:p[k] for k in TRACKED if k in p},
                           'geometry_sha256':digest(encoded(f['geometry']))}
    return result


def compare(previous,current):
    before,after=index(previous),index(current)
    events=[]
    for ident in sorted(before.keys()|after.keys()):
        a,b=before.get(ident),after.get(ident)
        if a is None:
            events.append({'entity_id':ident,'layer':b['layer'],'event':'first_seen'})
        elif b is None:
            events.append({'entity_id':ident,'layer':a['layer'],'event':'no_longer_observed'})
        else:
            fields={k:{'before':a['fields'].get(k),'after':b['fields'].get(k)}
                    for k in sorted(a['fields'].keys()|b['fields'].keys())
                    if a['fields'].get(k)!=b['fields'].get(k)}
            geometry_changed=a['geometry_sha256']!=b['geometry_sha256']
            if fields or geometry_changed:
                events.append({'entity_id':ident,'layer':b['layer'],'event':'observation_changed',
                               'fields':fields,'geometry_changed':geometry_changed})
    return events


def build(root,dest,previous=None):
    root,dest=pathlib.Path(root),pathlib.Path(dest)
    if dest.exists() and any(dest.iterdir()):
        raise ValueError('Release destination must be empty')
    if not all(safe(root,p) for p in REQUIRED):
        raise ValueError('Missing or unsafe source snapshot')
    paths=REQUIRED|{p for p in OPTIONAL if safe(root,p)}
    docs=load(root)
    dest.mkdir(parents=True,exist_ok=True)
    for p in sorted(paths):
        write(dest/p,(root/p).read_bytes())
    for kind,filename in SOURCES.items():
        write(dest/'data/canonical'/filename,encoded(docs[kind]))
    write(dest/'coverage.json',encoded(geography(docs)))
    content=inventory(dest,paths|CANONICAL|{'coverage.json'})
    snapshot=release_id(content)
    history=[]
    if previous is not None:
        previous=pathlib.Path(previous)
        old=verify(previous)
        history=read(previous/'changes.json').get('history',[])
        previous_docs={k:read(previous/'data/canonical'/n) for k,n in SOURCES.items()}
        if old['snapshot_revision']!=snapshot:
            history.append({'from':old['snapshot_revision'],'to':snapshot,
                            'events':compare(previous_docs,docs)})
    changes={'schema':1,'semantics':'Observed catalog differences, not confirmed openings, closures, ownership transfers or real-world change dates. Retrieval-only changes are omitted.',
             'history':history[-MAX_HISTORY:]}
    write(dest/'changes.json',encoded(changes))
    files=inventory(dest,paths|CANONICAL|REPORTS)
    manifest={'schema':SCHEMA,'snapshot_revision':snapshot,'revision':release_id(files),'files':files}
    write(dest/'manifest.json',encoded(manifest))
    verify(dest)
    return manifest


def install(bundle,root):
    """Use only in a disposable deployment checkout, never the live web root."""
    root,bundle=pathlib.Path(root),pathlib.Path(bundle)
    if not (root/'scripts/canonical.py').is_file():
        raise ValueError('Installation requires a PIRI source checkout')
    manifest=verify(bundle)
    # Confirm this version of the normalizer understands the released raw inputs.
    load(bundle)
    for p in sorted(REQUIRED|OPTIONAL):
        if p in manifest['files']:
            write(root/p,(bundle/p).read_bytes())
        elif (root/p).exists():
            (root/p).unlink()
    print('Installed independently versioned input snapshot',manifest['snapshot_revision'])


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='command',required=True)
    b=sub.add_parser('build');b.add_argument('dest',type=pathlib.Path);b.add_argument('--root',type=pathlib.Path,default=ROOT);b.add_argument('--previous',type=pathlib.Path)
    v=sub.add_parser('verify');v.add_argument('bundle',type=pathlib.Path)
    i=sub.add_parser('install');i.add_argument('bundle',type=pathlib.Path);i.add_argument('--root',type=pathlib.Path,required=True)
    a=p.parse_args()
    if a.command=='build':
        print(build(a.root,a.dest,a.previous)['revision'])
    elif a.command=='verify':
        print(verify(a.bundle)['revision'])
    else:
        install(a.bundle,a.root)


if __name__=='__main__':
    main()
