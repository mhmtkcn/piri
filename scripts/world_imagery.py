#!/usr/bin/env python3
"""Provision two bounded same-origin global imagery/elevation caches independently."""
import concurrent.futures,json,os,pathlib,urllib.error,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
SETS={
 'imagery':('earth','jpeg','https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',256,'NASA Earth Observatory / NASA GIBS'),
 'terrain':('terrain','webp','https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',512,'© Mapterhorn contributors — https://mapterhorn.com/attribution/')}
def good(b,ext):return len(b)>100 and (b.startswith(b'\xff\xd8') if ext=='jpeg' else b.startswith(b'RIFF') and b[8:12]==b'WEBP')
def tile(kind,z,x,y):
    folder,ext,url,_,_=SETS[kind];p=OUT/folder/str(z)/str(x)/f'{y}.{ext}'
    if p.exists() and good(p.read_bytes(),ext):return
    req=urllib.request.Request(url.format(z=z,x=x,y=y),headers={'User-Agent':'PIRI/0.6 (+https://piri.akcin.net)'})
    try:
        with urllib.request.urlopen(req,timeout=30) as r:b=r.read(2_000_001)
    except urllib.error.HTTPError as e:
        # Providers return 404 where they have no data (e.g. Mapterhorn over the
        # poles and open ocean at z3). MapLibre treats a missing tile as empty.
        if e.code==404:return
        raise
    if len(b)>2_000_000 or not good(b,ext):raise ValueError('Invalid '+kind+' tile')
    p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_suffix('.tmp');tmp.write_bytes(b);tmp.replace(p)
def main():
    OUT.mkdir(exist_ok=True);p=OUT/'world-config.json';c=json.loads(p.read_text()) if p.exists() else {};failed=[]
    for k in SETS:
        zmax=int(os.getenv('PIRI_EARTH_MAXZOOM','3'))
        if not 0<=zmax<=4:raise ValueError('Global cache zoom must be 0..4; use regional extracts for higher zooms')
        jobs=[(k,z,x,y) for z in range(zmax+1) for x in range(2**z) for y in range(2**z)]
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(lambda job:tile(*job),jobs))
            folder,ext,_,size,credit=SETS[k];c[k]={'tiles':f'/data/{folder}/{{z}}/{{x}}/{{y}}.{ext}','maxzoom':zmax,'tileSize':size,'attribution':credit}
            if k=='terrain':c[k]['encoding']='terrarium'
        except Exception as e:
            failed.append(k);print(k,'unavailable; retaining previous configuration:',e)
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(c));tmp.replace(p)
    if failed:raise SystemExit(1)
if __name__=='__main__':main()
