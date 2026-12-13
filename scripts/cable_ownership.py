#!/usr/bin/env python3
"""Export authorized ownership metadata separately from route geometry; no network requests."""
import argparse,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
def names(value):
    if isinstance(value,list):raw=value
    elif isinstance(value,str):raw=value.split(',') if ';' not in value else value.split(';')
    else:return []
    return list(dict.fromkeys(x.strip() for x in raw if isinstance(x,str) and x.strip()))
def collect(features,stamp):
    result={}
    for f in features:
        p=f['properties'];owners=names(p.get('owners'))
        if owners:
            result[p['id']]={'owners':owners,'suppliers':names(p.get('suppliers')),'observed_at':stamp}
    return result
def main():
    a=argparse.ArgumentParser();a.add_argument('--authorized-use',action='store_true');args=a.parse_args()
    if not args.authorized_use:a.error('Confirm permission to redistribute the source ownership metadata.')
    meta=json.loads((OUT/'meta.json').read_text());stamp=meta.get('last_success',{}).get('TeleGeography')
    if not stamp or 'TeleGeography' in meta.get('stale',[]):print('Cable source stale: retaining existing ownership snapshot');return
    records=collect(json.loads((OUT/'cables.geojson').read_text())['features'],stamp)
    p=OUT/'cable-ownership.json'
    if not records:raise ValueError('No ownership records; retaining previous snapshot')
    previous=json.loads(p.read_text()).get('records',{}) if p.exists() else {}
    if previous and len(records)<len(previous)*.7:raise ValueError('Ownership coverage dropped more than 30%; retaining previous snapshot')
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps({'schema':1,'observed_at':stamp,'records':records},ensure_ascii=False,separators=(',',':')));tmp.replace(p)
    print(len(records),'cable ownership records saved')
if __name__=='__main__':main()
