#!/usr/bin/env python3
"""One compressed CelesTrak GP CSV fetch per update; derived orbital snapshots only."""
import argparse,csv,datetime as dt,gzip,io,json,math,os,pathlib,urllib.request
from world_data import write
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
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
            row.setdefault('CLASSIFICATION_TYPE','U');row.setdefault('OBJECT_ID','');row.setdefault('EPHEMERIS_TYPE','0')
            epoch=dt.datetime.fromisoformat(row['EPOCH'].replace('Z','+00:00'))
            if epoch.tzinfo is None:epoch=epoch.replace(tzinfo=dt.timezone.utc)
            if abs((stamp-epoch).total_seconds())>7*86400:continue
            sat=Satrec();omm.initialize(sat,row);err,pos,_=sat.sgp4(jd,fr)
            if err:continue
            x,y,z=pos;lon=(math.degrees(math.atan2(y,x)-theta)+180)%360-180;lat=math.degrees(math.atan2(z,math.hypot(x,y)));alt=math.sqrt(x*x+y*y+z*z)-6371
            if not all(map(math.isfinite,(lon,lat,alt))) or alt<0:continue
            seen.add(sid)
            out.append({'type':'Feature','geometry':{'type':'Point','coordinates':[round(lon,3),round(lat,3)]},'properties':{'event_id':sid,'name':name,'category':'starlink' if name.upper().startswith('STARLINK') else 'satellite','altitude_km':round(alt),'observed_at':stamp.isoformat(),'epoch':row['EPOCH']}})
        except (ValueError,KeyError,TypeError,OverflowError):continue
    if not out:raise ValueError('No valid current orbital estimates')
    return out
def main():
    a=argparse.ArgumentParser();a.add_argument('--group',choices=['active','starlink'],default='starlink');a.add_argument('--authorized-use',action='store_true');args=a.parse_args()
    if not args.authorized_use:a.error('Confirm publication permission and provider policy')
    stamp=dt.datetime.now(dt.timezone.utc);p=OUT/'world-satellites.json'
    if p.exists():
        old=json.loads(p.read_text());age=(stamp-dt.datetime.fromisoformat(old['generated_at'])).total_seconds()
        if age<7200:print('Recent snapshot retained; no upstream request');return
    url=f'https://celestrak.org/NORAD/elements/gp.php?GROUP={args.group}&FORMAT=CSV'
    req=urllib.request.Request(url,headers={'User-Agent':'PIRI/0.6 (+https://piri.akcin.net)','Accept-Encoding':'gzip'})
    with urllib.request.urlopen(req,timeout=90) as r:
        raw=r.read(20_000_001)
        if len(raw)>20_000_000:raise ValueError('Feed too large')
        if r.headers.get('Content-Encoding')=='gzip':raw=gzip.decompress(raw)
    fs=parse(raw,stamp);write('satellites',fs,stamp);print(len(fs),'orbital subpoints')
if __name__=='__main__':main()
