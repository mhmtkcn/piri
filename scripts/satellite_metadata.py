#!/usr/bin/env python3
"""Join public GCAT owner and bus metadata to the local orbital snapshot by NORAD ID."""
import argparse,csv,datetime as dt,io,json,pathlib,re,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
BASE='https://planet4589.org/space/gcat/tsv/'
CATALOGS=('cat/satcat.tsv','cat/satcat070k.tsv','cat/satcat100k.tsv','cat/satcat700M.tsv')
def rows(raw,required):
    lines=raw.decode('utf-8-sig').splitlines()
    header=next((i for i,l in enumerate(lines) if required<=set(x.strip().lstrip('#').strip() for x in l.split('\t'))),None)
    if header is None:raise ValueError('Unexpected GCAT column layout')
    keys=[x.strip().lstrip('#').strip() for x in lines[header].split('\t')]
    for r in csv.reader((l for l in lines[header+1:] if l and not l.startswith('#')),delimiter='\t'):
        if len(r)==len(keys):yield dict(zip(keys,(x.strip() for x in r)))
def clean(x):
    return x if x and x not in ('-','?','N/A') else ''
def norm(x):return re.sub(r'[^A-Z0-9]','',x.upper())
def model(bus):
    b=norm(bus)
    return {'STARLINKV09':'V0.9','STARLINKV10':'V1.0','STARLINKV1':'V1.0','STARLINKV15':'V1.5','STARLINKV2M':'V2 Mini','STARLINKV2MD':'V2 Mini Direct-to-Cell','STARLINKV2MO':'V2 Mini Optical / Optimized','STARLINKV3':'V3','STARLINKV2':'V2'}.get(b,'')
def collect(cats,orgs,known):
    owners={r['Code']:clean(r.get('ShortEName')) or clean(r.get('ShortName')) or r['Code'] for r in orgs}
    out={}
    for r in cats:
        n=r['Satcat']
        if not n.isdigit():continue
        sid=str(int(n))
        if sid not in known or not r.get('Type','').startswith('P'):continue
        name=clean(r.get('Name'));expected=known[sid]
        # Exact ID is primary; reject mismatched Starlink names in either direction
        # rather than assigning a bus to a different payload.
        if norm(expected).startswith('STARLINK') or norm(name).startswith('STARLINK'):
            if norm(expected)!=norm(name):continue
        bus=clean(r.get('Bus'));code=clean(r.get('Owner'));date=clean(r.get('LDate'))
        rec={'catalog_name':name,'operator':owners.get(code,code),'owner_code':code,'country':clean(r.get('State')),
             'bus':bus,'launch_year':date[:4] if re.match(r'^\d{4}',date) else '',
             'model':model(bus) if norm(expected).startswith('STARLINK') else bus}
        if sid not in out:out[sid]={k:v for k,v in rec.items() if v}
    return out
def fetch(path):
    req=urllib.request.Request(BASE+path,headers={'User-Agent':'PIRI/0.6 (https://piri.akcin.net)'})
    with urllib.request.urlopen(req,timeout=120) as r:
        raw=r.read(32_000_001)
        if len(raw)>32_000_000:raise ValueError('GCAT table too large')
        return raw
def needs_refresh():
    snap=OUT/'world-satellites.json';p=OUT/'satellite-metadata.json'
    if not snap.exists():return False
    if not p.exists():return True
    old=json.loads(p.read_text());catalog=json.loads(snap.read_text())
    ids={str(f['properties']['event_id']) for f in catalog['data']['features']}
    matched=len(ids&set(old.get('records',{})))
    age=(dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(old['retrieved_at'])).total_seconds()
    # Refresh upon full-catalog transition or weekly; avoid repeated upstream loads.
    return age>=7*86400 or (catalog.get('catalog_group')=='active' and old.get('catalog_group')!='active')

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--needs-refresh',action='store_true');args=parser.parse_args()
    if args.needs_refresh:raise SystemExit(0 if needs_refresh() else 1)
    snap=OUT/'world-satellites.json'
    if not snap.exists():raise ValueError('Orbital snapshot must exist first')
    catalog=json.loads(snap.read_text());known={str(f['properties']['event_id']):f['properties']['name'] for f in catalog['data']['features']}
    orgs=list(rows(fetch('tables/orgs.tsv'),{'Code','ShortName'}))
    def cats():
        for path in CATALOGS:yield from rows(fetch(path),{'Satcat','Type','Name','Bus','Owner','State','LDate'})
    rec=collect(cats(),orgs,known)
    if not rec:raise ValueError('No exact matched metadata')
    p=OUT/'satellite-metadata.json'
    if p.exists():
        previous=json.loads(p.read_text()).get('records',{})
        overlap=set(previous)&set(known)
        if overlap and len(overlap&set(rec))<len(overlap)*.7:raise ValueError('Suspicious metadata coverage loss')
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps({'source':'GCAT, Jonathan McDowell','license':'CC-BY-4.0','retrieved_at':dt.datetime.now(dt.timezone.utc).isoformat(),'catalog_group':catalog.get('catalog_group','legacy'),'records':rec},ensure_ascii=False,separators=(',',':')));tmp.replace(p)
    print(len(rec),'of',len(known),'satellites matched; hardware models:',sum(bool(r.get('model')) for r in rec.values()))
if __name__=='__main__':main()
