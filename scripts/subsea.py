#!/usr/bin/env python3
"""Join authorized cable metadata and geometry; do not commit source or derived data."""
import argparse, datetime as dt, json, pathlib, re, time, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE='https://www.submarinecablemap.com/api/v3/'
STATUS={'in_service','planned','construction','retired','unknown'}
def read(path): return json.loads(pathlib.Path(path).read_text())
def names(v):
    if isinstance(v,list): return list(dict.fromkeys(str(x).strip() for x in v if str(x).strip()))
    return list(dict.fromkeys(x.strip() for x in str(v or '').split(',') if x.strip() and x.strip().lower() not in {'unknown','n/a','tbd'}))
def normalize(r,override=None):
    flag=r.get('is_planned'); status='planned' if flag is True else 'in_service' if flag is False else 'unknown'
    if override:
        if override.get('status') not in STATUS or not override.get('source') or not override.get('observed_at'): raise ValueError('Status override needs valid status, source and observation date')
        status=override['status']
    points=[{k:p[k] for k in ('id','name','country','is_tbd') if k in p} for p in (r.get('landing_points') or []) if isinstance(p,dict) and p.get('id')]
    return {**{k:r.get(k) for k in ('id','name','length','rfs','rfs_year','url','notes','is_planned')},'owners':names(r.get('owners')),'suppliers':names(r.get('suppliers')),'landing_points':points,'countries':sorted({p['country'] for p in points if p.get('country')}),'status':status,'status_source':override['source'] if override else 'TeleGeography is_planned flag (not real-time operational telemetry)','status_observed_at':override.get('observed_at') if override else None}
def collection(doc,types):
    if doc.get('type')!='FeatureCollection': raise ValueError('Expected GeoJSON FeatureCollection')
    for f in doc['features']:
        if (f.get('geometry') or {}).get('type') not in types: raise ValueError('Unexpected geometry')
        yield f
def build(routes,landings,records,overrides=None):
    meta={str(r['id']):normalize(r,(overrides or {}).get(str(r['id']))) for r in records}
    rev={}
    for k,r in meta.items():
        for p in r['landing_points']: rev.setdefault(str(p['id']),set()).add(k)
    out=[]; missing=set()
    for f in collection(routes,{'LineString','MultiLineString'}):
        p=f.get('properties') or {}; k=str(p.get('id') or f.get('id') or '')
        if not k: raise ValueError('Route has no cable ID')
        if k not in meta: missing.add(k); meta[k]=normalize({'id':k,'name':p.get('name') or k})
        out.append({'type':'Feature','geometry':f['geometry'],'properties':{'id':k,'name':meta[k]['name'] or k,'status':meta[k]['status']}})
    points=[]
    for f in collection(landings,{'Point'}):
        p=f.get('properties') or {}; k=str(p.get('id') or f.get('id') or '')
        if not k: raise ValueError('Landing point has no ID')
        points.append({'type':'Feature','geometry':f['geometry'],'properties':{'id':k,'name':p.get('name') or p.get('label') or k,'cable_ids':sorted(rev.get(k,set()))}})
    return {'schema':1,'generated':dt.datetime.now(dt.timezone.utc).isoformat(),'source':'TeleGeography / authorized data','records':list(meta.values()),'cables':{'type':'FeatureCollection','features':out},'landings':{'type':'FeatureCollection','features':points},'unmatched_route_ids':sorted(missing)}
def fetch(path,cache,refresh=False):
    dest=cache/path; dest.parent.mkdir(parents=True,exist_ok=True)
    if dest.exists() and not refresh: return read(dest)
    for attempt in range(5):
        try:
            req=urllib.request.Request(BASE+path,headers={'Accept':'application/json','User-Agent':'PiriAtlas/0.4 authorized import'})
            with urllib.request.urlopen(req,timeout=90) as r: data=json.load(r)
            tmp=dest.with_suffix('.tmp'); tmp.write_text(json.dumps(data)); tmp.replace(dest); time.sleep(1); return data
        except urllib.error.HTTPError as e:
            if e.code not in (429,500,502,503,504) or attempt==4: raise
            delay=e.headers.get('Retry-After',''); time.sleep(min(300,int(delay)) if delay.isdigit() else 2**(attempt+1))
def main():
    p=argparse.ArgumentParser(); p.add_argument('--approved-cables',action='store_true'); p.add_argument('--fetch',action='store_true'); p.add_argument('--refresh',action='store_true'); p.add_argument('--routes'); p.add_argument('--landings'); p.add_argument('--metadata',help='JSON list of complete cable detail records'); p.add_argument('--status-overrides'); a=p.parse_args()
    if not a.approved_cables: p.error('Confirm authorization for retrieval, storage and intended display first.')
    if a.fetch:
        cache=ROOT/'private-data'/'subsea'; routes=fetch('cable/cable-geo.json',cache,a.refresh); landings=fetch('landing-point/landing-point-geo.json',cache,a.refresh); catalog=fetch('cable/all.json',cache,a.refresh); records=[]
        if not isinstance(catalog,list) or not catalog: raise ValueError('Empty cable catalog')
        for i,item in enumerate(catalog,1):
            slug=item['id']
            if not re.fullmatch(r'[a-zA-Z0-9_-]+',slug): raise ValueError('Unexpected cable slug')
            r=fetch('cable/'+slug+'.json',cache,a.refresh)
            if r.get('id')!=slug: raise ValueError('Mismatched cable ID')
            records.append(r); print(f'{i}/{len(catalog)} {slug}',flush=True)
    else:
        if not all([a.routes,a.landings,a.metadata]): p.error('Provide all three input files or --fetch.')
        routes,landings,records=map(read,(a.routes,a.landings,a.metadata))
    result=build(routes,landings,records,read(a.status_overrides) if a.status_overrides else None)
    target=ROOT/'web'/'data'/'subsea.json'; target.parent.mkdir(parents=True,exist_ok=True); tmp=target.with_suffix('.tmp'); tmp.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))); tmp.replace(target)
    print(f'{len(result["records"])} cable records; {len(result["unmatched_route_ids"])} routes without metadata; {target}')
if __name__=='__main__': main()
