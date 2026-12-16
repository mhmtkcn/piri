#!/usr/bin/env python3
"""One compressed CelesTrak GP CSV fetch per update; derived orbital snapshots only."""
import argparse,csv,datetime as dt,gzip,io,json,math,os,pathlib,urllib.request
from world_data import write
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
def constellation(name):
    n=name.upper()
    for prefix,category in [('STARLINK','starlink'),('ONEWEB','oneweb'),('KUIPER','kuiper'),('AMAZON LEO','kuiper'),('IRIDIUM','iridium'),('GLOBALSTAR','globalstar')]:
        if n.startswith(prefix):return category
    return 'other'

def parse(raw,stamp):
    from sgp4.api import Satrec,jday
    from sgp4 import omm
    from sgp4.propagation import gstime
    jd,fr=jday(stamp.year,stamp.month,stamp.day,stamp.hour,stamp.minute,stamp.second+stamp.microsecond/1e6);theta=gstime(jd+fr)
    out=[];seen=set()
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
        try:
            sid=str(row['NORAD_CAT_ID']);name=row['OBJECT_NAME']
            if sid in seen:continue
            row['CLASSIFICATION_TYPE']=row.get('CLASSIFICATION_TYPE') or 'U';row['OBJECT_ID']=row.get('OBJECT_ID') or '0000-000A';row['EPHEMERIS_TYPE']=row.get('EPHEMERIS_TYPE') or '0'
            epoch=dt.datetime.fromisoformat(row['EPOCH'].replace('Z','+00:00'))
            if epoch.tzinfo is None:epoch=epoch.replace(tzinfo=dt.timezone.utc)
            if abs((stamp-epoch).total_seconds())>7*86400:continue
            sat=Satrec();omm.initialize(sat,row);err,pos,_=sat.sgp4(jd,fr)
            if err:continue
            x,y,z=pos;lon=(math.degrees(math.atan2(y,x)-theta)+180)%360-180;lat=math.degrees(math.atan2(z,math.hypot(x,y)));alt=math.sqrt(x*x+y*y+z*z)-6371
            if not all(map(math.isfinite,(lon,lat,alt))) or alt<0:continue
            # Mean elements, so the browser can work out the position at viewing time:
            # rev/day, eccentricity, then inclination, node, perigee and anomaly in degrees.
            gp=[round(float(row[k]),d) for k,d in (('MEAN_MOTION',8),('ECCENTRICITY',7),('INCLINATION',4),('RA_OF_ASC_NODE',4),('ARG_OF_PERICENTER',4),('MEAN_ANOMALY',4))]
            if not all(map(math.isfinite,gp)):continue
            seen.add(sid)
            out.append({'type':'Feature','geometry':{'type':'Point','coordinates':[round(lon,3),round(lat,3)]},'properties':{'event_id':sid,'name':name,'category':'starlink' if name.upper().startswith('STARLINK') else 'satellite','constellation':constellation(name),'altitude_km':round(alt),'observed_at':stamp.isoformat(),'epoch':row['EPOCH'],'gp':gp}})
        except (ValueError,KeyError,TypeError,OverflowError):continue
    if not out:raise ValueError('No valid current orbital estimates')
    return out
def main():
    a=argparse.ArgumentParser();a.add_argument('--group',choices=['active','starlink'],default='active');a.add_argument('--authorized-use',action='store_true');args=a.parse_args()
    if not args.authorized_use:a.error('Confirm publication permission and provider policy')
    stamp=dt.datetime.now(dt.timezone.utc);p=OUT/'world-satellites.json'
    if p.exists():
        old=json.loads(p.read_text());age=(stamp-dt.datetime.fromisoformat(old['generated_at'])).total_seconds()
        if age<7200:print('Recent '+str(old.get('catalog_group','legacy'))+' snapshot retained; requested '+args.group+'; no upstream request');return
    attempt=OUT/'space-attempt.json'
    if attempt.exists():
        last=json.loads(attempt.read_text())
        if (stamp-dt.datetime.fromisoformat(last['attempted_at'])).total_seconds()<7200:
            print('Provider request cooldown; no upstream request');return
    OUT.mkdir(exist_ok=True)
    tmp=attempt.with_suffix('.tmp');tmp.write_text(json.dumps({'attempted_at':stamp.isoformat(),'group':args.group}));tmp.replace(attempt)
    url=f'https://celestrak.org/NORAD/elements/gp.php?GROUP={args.group}&FORMAT=CSV'
    req=urllib.request.Request(url,headers={'User-Agent':'PIRI/0.6 (+https://piri.akcin.net)','Accept-Encoding':'gzip'})
    with urllib.request.urlopen(req,timeout=90) as r:
        raw=r.read(20_000_001)
        if len(raw)>20_000_000:raise ValueError('Feed too large')
        if r.headers.get('Content-Encoding')=='gzip':raw=gzip.decompress(raw)
    fs=parse(raw,stamp)
    counts={}
    for f in fs:
        c=f['properties']['category'];counts[c]=counts.get(c,0)+1
    if args.group=='active' and (counts.get('satellite',0)<100 or counts.get('starlink',0)<100):
        raise ValueError('Active feed unexpectedly lacks broad coverage: '+str(counts))
    if p.exists() and old.get('catalog_group')=='active' and args.group=='active' and len(fs)<len(old['data']['features'])*.7:
        raise ValueError('Suspicious active catalogue coverage loss')
    tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps({'generated_at':stamp.isoformat(),'catalog_group':args.group,'counts':counts,'data':{'type':'FeatureCollection','features':fs}},allow_nan=False,separators=(',',':')))
    tmp.replace(p)
    print(len(fs),'orbital subpoints',args.group)
if __name__=='__main__':main()
