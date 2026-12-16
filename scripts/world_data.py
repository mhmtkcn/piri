#!/usr/bin/env python3
"""Build public observation snapshots; never replace a successful feed on failure."""
import argparse,datetime as dt,json,math,os,pathlib,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
def now():return dt.datetime.now(dt.timezone.utc)
def fetch(url):
    req=urllib.request.Request(url,headers={'User-Agent':'PIRI/0.5 (+https://piri.akcin.net)'})
    with urllib.request.urlopen(req,timeout=90) as r:return json.load(r)
def feat(kind,c,**p):return {'type':'Feature','geometry':{'type':kind,'coordinates':c},'properties':p}
def valid(c):return isinstance(c,list) and len(c)>=2 and all(isinstance(v,(int,float)) and math.isfinite(v) for v in c[:2]) and abs(c[0])<=180 and abs(c[1])<=90
def quakes(doc):
    out=[]
    for f in doc['features']:
        p=f['properties'];c=f['geometry']['coordinates'];mag=p.get('mag')
        if not valid(c) or not isinstance(mag,(int,float)) or not p.get('time'):continue
        out.append(feat('Point',c[:2],event_id=str(f['id']),name=p.get('title') or 'Earthquake',category='earthquake',magnitude=mag,depth_km=c[2] if len(c)>2 else None,observed_at=dt.datetime.fromtimestamp(p['time']/1000,dt.timezone.utc).isoformat()))
    return out
def split_track(points):
    result=[];line=[]
    for p in points:
        if line and abs(p[0]-line[-1][0])>180:
            a=line[-1];edge=180 if a[0]>0 else -180;b=p[0]+(360 if edge==180 else -360)
            y=a[1]+(edge-a[0])/(b-a[0])*(p[1]-a[1]) if b!=a[0] else p[1]
            line.append([edge,y]);result.append(line);line=[[-edge,y]]
        line.append(p)
    if len(line)>1:result.append(line)
    return result
def events(doc):
    out=[];known={'severeStorms','wildfires','floods','volcanoes','landslides'}
    for e in doc['events']:
        gs=sorted([g for g in e.get('geometry',[]) if g.get('date')],key=lambda g:g['date'])
        if not gs:continue
        cat=next((x['id'] for x in e.get('categories',[]) if x.get('id') in known),'other')
        g=gs[-1];c=g.get('coordinates');p=dict(event_id=str(e['id']),name=e.get('title') or cat,category=cat,observed_at=g['date'])
        if g['type']=='Point' and valid(c):out.append(feat('Point',c[:2],**p))
        elif g['type']=='Polygon' and isinstance(c,list) and c and all(isinstance(r,list) and len(r)>=4 and all(valid(v) for v in r) for r in c):out.append(feat('Polygon',c,**p))
        if cat=='severeStorms':
            points=[x['coordinates'][:2] for x in gs if x['type']=='Point' and valid(x.get('coordinates'))]
            for line in split_track(points):out.append(feat('LineString',line,**p))
    return out
def starlink(stamp):
    from extend import satellites
    out=[]
    for f in satellites(['starlink']):
        p=f['properties'];p.update(category='starlink',event_id=str(p.get('id',f.get('id',''))),observed_at=stamp.isoformat())
        out.append(f)
    if not out:raise ValueError('No orbital estimates')
    return out
def write(key,data,t):
    OUT.mkdir(parents=True,exist_ok=True);p=OUT/('world-'+key+'.json');tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps({'generated_at':t.isoformat(),'data':{'type':'FeatureCollection','features':data}},allow_nan=False,separators=(',',':')));tmp.replace(p)
def main():
    global OUT
    a=argparse.ArgumentParser();a.add_argument('--hazards',action='store_true');a.add_argument('--starlink',action='store_true');a.add_argument('--output',type=pathlib.Path,help='write snapshots here instead of the checkout');args=a.parse_args();tasks={};failed=False
    if args.output:OUT=args.output
    if args.hazards:tasks.update(quakes=lambda t:quakes(fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson')),events=lambda t:events(fetch('https://eonet.gsfc.nasa.gov/api/v3/events?status=all&days=7')))
    if args.starlink and os.getenv('PIRI_APPROVED_STARLINK')=='1':tasks['starlink']=starlink
    for key,fn in tasks.items():
        try:t=now();write(key,fn(t),t)
        except Exception as e:print(key,'failed; previous snapshot retained:',e);failed=True
    if failed:raise SystemExit(1)
if __name__=='__main__':main()
