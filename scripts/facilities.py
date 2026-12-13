#!/usr/bin/env python3
"""Reconcile permissioned facility observations without discarding conflicting records."""
import argparse, csv, datetime as dt, json, math, pathlib, re, unicodedata
ROOT=pathlib.Path(__file__).resolve().parents[1]
STATUS={'operational','construction','planned','retired','unknown'}
TYPES={'colocation','cloud_region','hyperscale','ai','enterprise','edge','telecom','unknown'}
PRECISION={'building','site','address','city','region','unknown'}
# Derived catalogs sharing a parent source must use the same evidence family.
FAMILIES={'peeringdb':'peeringdb','osm':'osm','pnnl':'osm','wikidata':'wikidata','epoch':'epoch','operator':'operator','permits':'permits','datacentermap':'directory','baxtel':'directory','cloudscene':'directory','other':'other'}
def norm(v):
    return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(v or '')).encode('ascii','ignore').decode().lower()).strip()
def number(v):
    try:
        n=float(v); return n if math.isfinite(n) else None
    except (ValueError,TypeError): return None
def coords(r):
    x,y=number(r.get('longitude',r.get('lon'))),number(r.get('latitude',r.get('lat')))
    return [x,y] if x is not None and y is not None and abs(x)<=180 and abs(y)<=90 and (x,y)!=(0,0) else None
def distance(a,b):
    x,y,u,v=map(math.radians,(*a,*b)); h=math.sin((v-y)/2)**2+math.cos(y)*math.cos(v)*math.sin((u-x)/2)**2
    return 12742*math.asin(math.sqrt(min(1,max(0,h))))
def canonical(r,source):
    if not r.get('id') or not r.get('name'): raise ValueError(f'{source}: id and name required')
    out={k:str(r.get(k) or '').strip() for k in ('id','name','operator','address','city','country','observed_at','source_url')}
    out['id']=source+':'+out['id']; out['country']=out['country'].upper(); out['source']=source
    out['family']=FAMILIES[source]; out['coordinates']=coords(r)
    for field,allowed in [('status',STATUS),('kind',TYPES),('precision',PRECISION)]:
        v=norm(r.get(field)).replace(' ','_'); out[field]=v if v in allowed else 'unknown'
    mw=number(r.get('mw')); out['mw']=mw if mw is not None and mw>=0 else None
    out['mw_basis']=str(r.get('mw_basis') or 'unknown') # IT vs utility, current vs announced; do not aggregate.
    return out
def read(path):
    p=pathlib.Path(path)
    if p.suffix.lower()=='.csv':
        with p.open(encoding='utf-8-sig',newline='') as f: return list(csv.DictReader(f))
    return json.loads(p.read_text())
def pdb_rows(doc):
    org={r['id']:r.get('name','') for r in doc['tables'].get('org',[])}
    return [dict(r,operator=org.get(r.get('org_id'),''),address=' '.join(str(r.get(k) or '') for k in ('address1','address2','zipcode')).strip(),precision='unknown',kind='unknown',observed_at=doc.get('generated','')) for r in doc['tables']['fac']]
def osm_rows(doc):
    for r in doc.get('elements',[]):
        t=r.get('tags',{}); c=r.get('center',r); name=t.get('name') or t.get('operator')
        if not name: continue
        status='construction' if any(k.startswith('construction:') for k in t) or t.get('building')=='construction' else 'planned' if any(k.startswith('proposed:') for k in t) else 'retired' if any(k.startswith(('disused:','abandoned:','demolished:')) for k in t) else 'unknown'
        yield dict(id=f"{r['type']}/{r['id']}",name=name,operator=t.get('operator',''),city=t.get('addr:city',''),country=t.get('addr:country',''),address=' '.join(t.get(k,'') for k in ('addr:housenumber','addr:street','addr:postcode')).strip(),latitude=c.get('lat'),longitude=c.get('lon'),precision='site' if r['type']=='node' else 'unknown',status=status,observed_at=r.get('timestamp',''),source_url='https://www.openstreetmap.org/'+r['type']+'/'+str(r['id']))
def reconcile(records):
    # Candidate links only. Same family is not independent corroboration. No automatic merge.
    byname={}; byaddr={}; output=[]
    for r in records:
        if norm(r['name']): byname.setdefault(norm(r['name']),[]).append(r)
        if norm(r['address']): byaddr.setdefault((norm(r['address']),norm(r['city']),r['country']),[]).append(r)
    for r in records:
        candidates={x['id']:x for x in byname.get(norm(r['name']),[])+byaddr.get((norm(r['address']),norm(r['city']),r['country']),[]) if x['id']!=r['id'] and x['source']!=r['source']}
        links=[]; conflicts=[]; families={r['family']}
        for x in candidates.values():
            if r['country'] and x['country'] and r['country']!=x['country']: continue
            same_name=norm(r['name'])==norm(x['name']); same_address=bool(norm(r['address']) and norm(r['address'])==norm(x['address']) and norm(r['city']) and norm(r['city'])==norm(x['city']))
            km=distance(r['coordinates'],x['coordinates']) if r['coordinates'] and x['coordinates'] else None
            precise=r['precision'] in {'building','site','address'} and x['precision'] in {'building','site','address'}
            if not (same_address or (same_name and km is not None and km<=.5 and precise)): continue
            issue=[]
            if km is not None and km>1 and precise: issue.append('coordinate disagreement')
            if r['status']!='unknown' and x['status']!='unknown' and r['status']!=x['status']: issue.append('status disagreement')
            if r['operator'] and x['operator'] and norm(r['operator'])!=norm(x['operator']): issue.append('operator disagreement')
            if issue: conflicts.extend(issue)
            elif x['family']!='other': families.add(x['family'])
            links.append({'id':x['id'],'name':x['name'],'distance_km':round(km,3) if km is not None else None,'issues':issue})
        confidence='review' if conflicts else 'corroborated' if len(families)>1 else 'single'
        output.append(dict(r,confidence=confidence,candidate_links=links,issues=sorted(set(conflicts))))
    return output
def main():
    p=argparse.ArgumentParser();p.add_argument('--input',action='append',default=[],metavar='SOURCE=PATH');p.add_argument('--pdb');p.add_argument('--osm');p.add_argument('--approved-use',action='store_true');a=p.parse_args()
    if not a.approved_use: p.error('Confirm license and intended use for all input records before processing.')
    records=[]
    if a.pdb: records.extend(canonical(r,'peeringdb') for r in pdb_rows(read(a.pdb)))
    if a.osm: records.extend(canonical(r,'osm') for r in osm_rows(read(a.osm)))
    for item in a.input:
        source,path=item.split('=',1)
        if source not in FAMILIES: p.error('Unknown source '+source)
        records.extend(canonical(r,source) for r in read(path))
    if len({r['id'] for r in records})!=len(records): raise ValueError('Duplicate source IDs: resolve before importing')
    out=reconcile(records); target=ROOT/'web/data/facilities.json';target.parent.mkdir(parents=True,exist_ok=True);tmp=target.with_suffix('.tmp');tmp.write_text(json.dumps({'generated':dt.datetime.now(dt.timezone.utc).isoformat(),'records':out},ensure_ascii=False,separators=(',',':')));tmp.replace(target);print(f'{len(out)} observations, {sum(r["confidence"]=="review" for r in out)} conflicts; not a count of unique sites')
if __name__=='__main__': main()
