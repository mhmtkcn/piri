#!/usr/bin/env python3
"""Check actual HTTP caching and byte ranges; does not change the server."""
import argparse
import json
import re
import urllib.request
from check_tiles_live import request


def directives(value):
    out={}
    for part in (value or '').lower().split(','):
        name,_,v=part.strip().partition('=')
        if name:
            out[name]=v.strip('"') if v else True
    return out


def cache_issues(kind,header):
    d=directives(header)
    if kind=='immutable':
        if d.get('immutable') is not True or 'public' not in d or 'private' in d or 'no-store' in d or 'no-cache' in d:
            return ['Expected public immutable caching']
        try:
            if int(d.get('max-age',0))<86400:
                return ['Immutable max-age below one day']
        except (ValueError,TypeError):
            return ['Invalid immutable max-age']
    else:
        if 'immutable' in d:
            return ['Mutable resource is marked immutable']
        if 'no-cache' not in d and 'no-store' not in d:
            try:
                if 'must-revalidate' not in d or int(d.get('max-age',999999))>60:
                    return ['Expected revalidation or a short bounded TTL']
            except (ValueError,TypeError):
                return ['Invalid mutable max-age']
    return []


def probe(base):
    base=base.rstrip('/')+'/'
    failures=[]
    for rel in ('','data/tile-manifest.json','data/dataset-manifest.json'):
        status,h,body=request(base+rel,{'Cache-Control':'no-cache'},limit=2_000_000)
        if status!=200:
            failures.append(rel+': HTTP '+str(status))
            continue
        failures.extend(rel+': '+x for x in cache_issues('mutable',h.get('Cache-Control')))
        if rel=='data/tile-manifest.json':
            manifest=json.loads(body)
    if 'manifest' not in locals():
        return failures
    revision=manifest.get('revision','')
    if not re.fullmatch('[a-f0-9]{20}',revision):
        return failures+['Invalid tile revision']
    for layer in ('cables','landing','facilities','ixps','fibre'):
        rel='data/tiled/'+revision+'/'+layer+'.pmtiles'
        status,h,body=request(base+rel,{'Range':'bytes=0-126','Accept-Encoding':'identity'},limit=127)
        if status!=206 or not re.fullmatch(r'bytes 0-126/\d+',h.get('Content-Range','')) or h.get('Content-Encoding','identity')!='identity' or len(body)!=127 or body[:8]!=b'PMTiles\x03':
            failures.append(rel+': broken identity range')
        failures.extend(rel+': '+x for x in cache_issues('immutable',h.get('Cache-Control')))
    return failures


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--url',default='https://piri.akcin.net/')
    problems=probe(p.parse_args().url)
    print(json.dumps({'problems':problems},indent=2))
    raise SystemExit(bool(problems))
