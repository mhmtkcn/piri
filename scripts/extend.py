#!/usr/bin/env python3
"""Build independent, provenance-bearing layers. Data files are never committed."""
import argparse, datetime as dt, ipaddress, json, math, os, pathlib, time, urllib.parse, urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1]; OUT=ROOT/'web'/'data'
SOURCES={
 'roots':('DNS root instances','https://root-servers.org/','Reported instance location'),
 'cloud':('Cloud regions','https://learn.microsoft.com/en-us/azure/reliability/regions-list','Approximate metro/region, not facility'),
 'fiber':('Terrestrial fiber','https://www.openstreetmap.org/','Authorized reported routes; coverage incomplete'),
 'probes':('RIPE Atlas probes','https://atlas.ripe.net/','Public approximate probe locations'),
 'latency':('RIPE Atlas latency','https://atlas.ripe.net/','Observed RTT to selected measurement target'),
 'bgp':('BGP observed networks','https://stat.ripe.net/','Observed AS adjacency; declared facility presence only'),
 'rpki':('RPKI origin validation','https://stat.ripe.net/','Selected ASN/prefix validation; declared facility presence only'),
 'outages':('Internet outage signals','https://ioda.inetintel.cc.gatech.edu/','Country representative location, not outage footprint'),
 'traffic':('HTTP traffic trends','https://radar.cloudflare.com/','Country representative location; normalized HTTP requests, not total internet traffic'),
 'satellites':('Communications satellites','https://celestrak.org/','Estimated sub-satellite point at snapshot time, not coverage')}

def now(): return dt.datetime.now(dt.timezone.utc).isoformat()
def read(path): return json.loads(pathlib.Path(path).read_text())
def fetch(url,params=None,headers=None):
    if params: url+='?'+urllib.parse.urlencode(params)
    req=urllib.request.Request(url,headers={'Accept':'application/json','User-Agent':'PiriAtlas/2.0 (research)',**(headers or {})})
    with urllib.request.urlopen(req,timeout=120) as r: return json.load(r)
def point(id,name,c,**props): return {'type':'Feature','geometry':{'type':'Point','coordinates':c},'properties':{'id':str(id),'name':str(name),**props}}
def validpoint(c): return isinstance(c,(list,tuple)) and len(c)>=2 and all(isinstance(x,(int,float)) and math.isfinite(x) for x in c[:2]) and -180<=c[0]<=180 and -90<=c[1]<=90
def lines(g):
    t=g.get('type'); c=g.get('coordinates',[])
    return (t=='LineString' and len(c)>=2 and all(map(validpoint,c))) or (t=='MultiLineString' and bool(c) and all(len(l)>=2 and all(map(validpoint,l)) for l in c))
def fc(fs): return {'type':'FeatureCollection','features':fs}
def imported(path,key):
    data=read(path)
    if data.get('type')!='FeatureCollection': raise ValueError('Expected GeoJSON FeatureCollection')
    fs=[]
    for f in data['features']:
        g=f.get('geometry') or {}; p=f.get('properties') or {}
        if not (lines(g) if key=='fiber' else g.get('type')=='Point' and validpoint(g.get('coordinates'))): raise ValueError(f'Invalid {key} geometry')
        if not p.get('name') or not p.get('source') or not p.get('observed_at'): raise ValueError('Every imported feature requires name, source, observed_at')
        fs.append({'type':'Feature','geometry':g,'properties':p})
    return fs

def probes():
    url='https://atlas.ripe.net/api/v2/probes/?page_size=500&is_public=true'; fs=[]; seen=set()
    while url:
        u=urllib.parse.urlsplit(url)
        if u.scheme!='https' or u.hostname!='atlas.ripe.net' or url in seen: raise ValueError('Unsafe or repeated pagination URL')
        seen.add(url); b=fetch(url)
        for p in b['results']:
            g=p.get('geometry') or {}; c=g.get('coordinates')
            if p.get('is_public') is not True or not validpoint(c): continue
            fs.append(point(p['id'],f"Atlas probe {p['id']}",c[:2],country=p.get('country_code'),asn_v4=p.get('asn_v4'),asn_v6=p.get('asn_v6'),status=(p.get('status') or {}).get('name'),anchor=p.get('is_anchor',False)))
        url=b.get('next'); time.sleep(.25)
    return fs

def latency(msm,ps):
    raw=fetch(f'https://atlas.ripe.net/api/v2/measurements/{msm}/latest/',{'versions':1})
    index={int(f['properties']['id']):f for f in ps}; fs=[]
    if isinstance(raw,dict): raw=[r for values in raw.values() if isinstance(values,list) for r in values]
    if not isinstance(raw,list): raise ValueError('Unexpected measurement result format')
    for r in raw:
        pr=index.get(r.get('prb_id')); val=r.get('avg')
        if not pr or not isinstance(val,(float,int)) or not math.isfinite(val) or val<0: continue
        fs.append(point(pr['properties']['id'],pr['properties']['name'],pr['geometry']['coordinates'],rtt_ms=val,measurement=msm,target=r.get('dst_name') or r.get('dst_addr'),timestamp=r.get('timestamp')))
    return fs

def stat(endpoint,**params):
    b=fetch(f'https://stat.ripe.net/data/{endpoint}/data.json',params)
    if b.get('status')!='ok' or not isinstance(b.get('data'),dict): raise ValueError(f'RIPEstat {endpoint} failed')
    return b['data']
def presence(asns):
    t=read(OUT/'atlas.json')['tables']; nets={r['id']:r for r in t.get('net',[]) if r.get('asn') in asns}; fac={r['id']:r for r in t.get('fac',[])}; result=[]
    for r in t.get('netfac',[]):
        n=nets.get(r['net_id']); f=fac.get(r['fac_id'])
        if not n or not f: continue
        try: c=[float(f['longitude']),float(f['latitude'])]
        except (ValueError,TypeError,KeyError): continue
        if validpoint(c): result.append((n,f,c))
    return result
def bgp(asn):
    data=stat('asn-neighbours',resource=f'AS{asn}'); neighbors={int(n['asn']):n for n in data['neighbours'] if str(n.get('asn','')).isdigit()}; neighbors.pop(asn,None)
    fs=[point(f"{n['asn']}-{f['id']}",n['name'],c,asn=n['asn'],facility=f['name'],selected_asn=asn,relationship='Observed neighboring ASN' if n['asn']!=asn else 'Selected ASN',query_time=data.get('query_endtime')) for n,f,c in presence(set(neighbors)|{asn})]
    return fs,{'selected_asn':asn,'observed_neighbors':len(neighbors),'neighbor_asns':sorted(neighbors),'mapped_facility_points':len(fs)}
def rpki(asn,prefix):
    prefix=str(ipaddress.ip_network(prefix,strict=False)); d=stat('rpki-validation',resource=asn,prefix=prefix)
    status=d.get('status'); fs=[point(f"{asn}-{f['id']}",n['name'],c,asn=asn,facility=f['name'],prefix=prefix,validation=status,description=d.get('description')) for n,f,c in presence({asn})]
    return fs,{'asn':asn,'prefix':prefix,'validation':status,'description':d.get('description')}
def countries(path):
    result={}
    for f in read(path)['features']:
        p=f['properties']; c=f['geometry']['coordinates']; code=str(p['iso2']).upper()
        if len(code)!=2 or not validpoint(c): raise ValueError('Country points need ISO alpha-2 and valid Point')
        result[code]=(p.get('name',code),c[:2])
    return result

def outages(cs):
    end=int(time.time()); b=fetch('https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events',{'from':end-86400,'until':end,'entityType':'country','limit':1000}); events=b['data']
    if not isinstance(events,list): raise ValueError('Unexpected IODA event format')
    fs=[]
    for i,e in enumerate(events):
        entity=e.get('entity') or {}; code=str(entity.get('code') or e.get('entityCode') or '').upper()
        if code not in cs: continue
        name,c=cs[code]; fs.append(point(f'{code}-{i}',name,c,country=code,signal=e.get('datasource'),score=e.get('score'),start=e.get('start'),duration=e.get('duration')))
    return fs,{'window_hours':24,'returned_events':len(events),'mapped_events':len(fs),'request_limit':1000}
def traffic(cs,codes):
    token=os.environ['CLOUDFLARE_API_TOKEN']; fs=[]
    for code in codes:
        code=code.upper(); name,c=cs[code]; b=fetch('https://api.cloudflare.com/client/v4/radar/http/timeseries',{'location':code,'dateRange':'7d','aggInterval':'1d'}, {'Authorization':'Bearer '+token})
        if not b.get('success'): raise ValueError(f'Radar failed for {code}')
        series=b['result']['serie_0']; vals=[float(v) for v in series['values'] if v is not None]
        if vals: fs.append(point(code,name,c,country=code,latest_normalized_http=vals[-1],series=vals,timestamps=series.get('timestamps',[]),window='7 days; independently normalized by location'))
        time.sleep(.4)
    return fs

def satellites(groups):
    from sgp4.api import Satrec,jday
    from sgp4 import omm
    from sgp4.propagation import gstime
    stamp=dt.datetime.now(dt.timezone.utc); jd,fr=jday(stamp.year,stamp.month,stamp.day,stamp.hour,stamp.minute,stamp.second+stamp.microsecond/1e6); theta=gstime(jd+fr); fs=[]; seen=set()
    for group in groups:
        if group not in {'starlink','oneweb','iridium-NEXT','globalstar','orbcomm','intelsat','ses','telesat','eutelsat','geo','kuiper'}: raise ValueError('Unsupported communications group')
        for r in fetch('https://celestrak.org/NORAD/elements/gp.php',{'GROUP':group,'FORMAT':'JSON'}):
            sid=r['NORAD_CAT_ID']
            if sid in seen: continue
            # CelesTrak omits constant/blank OMM fields in JSON.
            fields={k:str(v) for k,v in r.items()}; fields.setdefault('CLASSIFICATION_TYPE','U'); fields.setdefault('OBJECT_ID',''); fields.setdefault('EPHEMERIS_TYPE','0')
            sat=Satrec(); omm.initialize(sat,fields); err,pos,_=sat.sgp4(jd,fr)
            if err: continue
            x,y,z=pos; lon=(math.degrees(math.atan2(y,x)-theta)+180)%360-180; lat=math.degrees(math.atan2(z,math.hypot(x,y)))
            seen.add(sid); fs.append(point(sid,r['OBJECT_NAME'],[lon,lat],group=group,epoch=r.get('EPOCH'),altitude_km=round(math.sqrt(x*x+y*y+z*z)-6371),position_time=stamp.isoformat()))
    return fs

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('--authorized-use',action='store_true'); p.add_argument('--roots'); p.add_argument('--cloud'); p.add_argument('--fiber'); p.add_argument('--probes',action='store_true'); p.add_argument('--measurement',type=int); p.add_argument('--bgp',type=int); p.add_argument('--rpki',nargs=2,metavar=('ASN','PREFIX')); p.add_argument('--country-points'); p.add_argument('--outages',action='store_true'); p.add_argument('--traffic',nargs='+',metavar='ISO2'); p.add_argument('--satellites',nargs='+',metavar='GROUP'); a=p.parse_args()
    if not a.authorized_use: p.error('Confirm source terms and intended access first.')
    if (a.outages or a.traffic) and not a.country_points: p.error('--country-points required')
    OUT.mkdir(parents=True,exist_ok=True); path=OUT/'extended.json'; doc=read(path) if path.exists() else {'schema':2,'layers':{}}
    failures=[]
    def run(key,fn):
        try:
            v=fn(); fs,summary=v if isinstance(v,tuple) else (v,{})
            label,url,meaning=SOURCES[key]; doc['layers'][key]={'label':label,'source':url,'meaning':meaning,'observed_at':now(),'data':fc(fs),'summary':summary}; print(key,len(fs),flush=True)
        except Exception as e:
            failures.append(key); print(f'{key}: {type(e).__name__}: {e}',flush=True)
    for k in ('roots','cloud','fiber'):
        if getattr(a,k): run(k,lambda k=k: imported(getattr(a,k),k))
    if a.probes or a.measurement: run('probes',probes)
    if a.measurement and 'probes' not in failures: run('latency',lambda:latency(a.measurement,doc['layers']['probes']['data']['features']))
    if a.bgp: run('bgp',lambda:bgp(a.bgp))
    if a.rpki: run('rpki',lambda:rpki(int(a.rpki[0]),a.rpki[1]))
    if a.outages: run('outages',lambda:outages(countries(a.country_points)))
    if a.traffic: run('traffic',lambda:traffic(countries(a.country_points),a.traffic))
    if a.satellites: run('satellites',lambda:satellites(a.satellites))
    doc['generated']=now(); tmp=path.with_suffix('.tmp'); tmp.write_text(json.dumps(doc,ensure_ascii=False,allow_nan=False,separators=(',',':'))); tmp.replace(path)
    if failures: raise SystemExit('Failed (previous successful layers retained): '+', '.join(failures))
if __name__=='__main__': main()
