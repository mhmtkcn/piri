#!/usr/bin/env python3
"""Fill absent metadata using pinned research CSV; do not replace newer geometry or known values."""
import argparse,csv,io,json,os,pathlib,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
REV='57a8349893671d2258d30c27ba1a006acba75ba5'
URL=f'https://raw.githubusercontent.com/Tristan-Hotham/submarine-cables/{REV}/data/cables.csv'
def records(raw,known):
    out={}
    for r in csv.DictReader(io.StringIO(raw)):
        cid=r.get('id')
        if cid not in known:continue
        row={k:[x.strip() for x in r[k].split(';') if x.strip()] for k in ('owners','suppliers','countries') if r.get(k)}
        row.update({k:r[k] for k in ('rfs','rfs_year','url') if r.get(k)})
        if r.get('length_stated_km'):row['length']=r['length_stated_km']+' km'
        status={'in service':'in_service','planned':'planned'}.get(r.get('status','').lower())
        # Historic status is not proof of current status; retain as an evidence note only.
        if status:row['notes']='Research snapshot 2026-11-01 reported '+r['status']+'. Current status requires confirmation.'
        if row:out[cid]=row
    return out
def main():
    a=argparse.ArgumentParser();a.add_argument('--authorized-use',action='store_true');args=a.parse_args()
    if not args.authorized_use:a.error('Confirm noncommercial/share-alike and other applicable permissions before publication.')
    known={f['properties']['id'] for f in json.loads((OUT/'cables.geojson').read_text())['features']}
    with urllib.request.urlopen(URL,timeout=60) as r:raw=r.read(3_000_000).decode('utf-8-sig')
    data=records(raw,known)
    if not data:raise ValueError('No matching cable IDs')
    p=OUT/'cable-enrichment.json';tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps({'revision':REV,'as_of':'2026-11-01','records':data},ensure_ascii=False));tmp.replace(p);print(len(data),'matched cable IDs')
if __name__=='__main__':main()
