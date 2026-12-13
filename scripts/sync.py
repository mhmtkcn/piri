#!/usr/bin/env python3
"""Build a local, permissioned atlas snapshot. Never commit downloaded data."""
import argparse, datetime, json, os, pathlib, time, urllib.request, urllib.error
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'web' / 'data'
TAGS = ('org','fac','ix','net','ixfac','netfac','ixlan','netixlan','ixpfx','carrier','carrierfac','campus')
FIELDS = {
 'org':'id name website country city', 'fac':'id org_id name address1 address2 city state zipcode country latitude longitude website net_count ix_count carrier_count campus_id',
 'ix':'id org_id name name_long city country region_continent website net_count fac_count', 'net':'id org_id name aka asn website info_type info_types info_scope info_traffic policy_general policy_url',
 'ixfac':'id ix_id fac_id', 'netfac':'id net_id fac_id local_asn', 'ixlan':'id ix_id name', 'netixlan':'id net_id ixlan_id asn speed is_rs_peer operational', 'ixpfx':'id ixlan_id protocol prefix', 'carrier':'id org_id name website', 'carrierfac':'id carrier_id fac_id', 'campus':'id org_id name city country latitude longitude'}
def request(tag):
    url=f'https://www.peeringdb.com/api/{tag}?depth=0'
    key=os.getenv('PEERINGDB_API_KEY')
    headers={'Accept':'application/json','User-Agent':'PiriAtlas/0.1 (permissioned research import)'}
    if key: headers['Authorization']='Api-Key '+key
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=180) as r:
                body=json.load(r)
            if not isinstance(body.get('data'),list): raise ValueError(f'{tag}: invalid response')
            return body['data']
        except urllib.error.HTTPError as e:
            if e.code not in (429,500,502,503,504) or attempt==4: raise
            delay=e.headers.get('Retry-After','')
            time.sleep(min(300,int(delay)) if delay.isdigit() else 2**(attempt+1))
    raise RuntimeError('retry exhausted')
def clean(tag, rows):
    keys=FIELDS[tag].split()
    return [{k:r[k] for k in keys if k in r} for r in rows if r.get('status','ok')=='ok']
def geo(path, allowed):
    data=json.loads(pathlib.Path(path).read_text())
    if data.get('type')!='FeatureCollection': raise ValueError(f'{path}: expected FeatureCollection')
    features=[]
    for f in data['features']:
        g=f.get('geometry') or {}; p=f.get('properties') or {}
        if g.get('type') not in allowed: raise ValueError(f'{path}: unexpected geometry {g.get("type")}')
        features.append({'type':'Feature','geometry':g,'properties':{k:v for k,v in p.items() if k in ('id','name','label','color','rfs','length','owners','country','url')}})
    return {'type':'FeatureCollection','features':features}
def main():
    p=argparse.ArgumentParser(); p.add_argument('--approved-pdb',action='store_true',help='Confirm approved PeeringDB storage/use'); p.add_argument('--cables'); p.add_argument('--landings'); p.add_argument('--approved-cables',action='store_true'); a=p.parse_args()
    if not a.approved_pdb: p.error('Confirm PeeringDB authorization for intended use first.')
    if (a.cables or a.landings) and not a.approved_cables: p.error('Confirm rights to cable data first.')
    result={'schema':1,'generated':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sources':{'peeringdb':'https://www.peeringdb.com/'},'tables':{}}
    for tag in TAGS:
        rows=clean(tag,request(tag)); result['tables'][tag]=rows; print(tag,len(rows),flush=True); time.sleep(1)
    for key,path,types in [('cables',a.cables,('LineString','MultiLineString')),('landings',a.landings,('Point',))]:
        if path: result[key]=geo(path,types); result['sources'][key]='TeleGeography / operator-supplied licensed data'
    OUT.mkdir(parents=True,exist_ok=True); tmp=OUT/'atlas.tmp'; tmp.write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False)); tmp.replace(OUT/'atlas.json'); print('Snapshot written:',OUT/'atlas.json')
if __name__=='__main__': main()
