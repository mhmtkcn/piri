#!/usr/bin/env python3
"""Install low-zoom historical NASA Blue Marble tiles, served from the local origin."""
import json,pathlib,urllib.request,concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data';BASE='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8'
def tile(job):
    z,x,y=job;p=OUT/'earth'/str(z)/str(x)/(str(y)+'.jpeg')
    if p.exists() and p.stat().st_size>100:return
    with urllib.request.urlopen(f'{BASE}/{z}/{y}/{x}.jpeg',timeout=45) as r:b=r.read(2_000_001)
    if not b.startswith(b'\xff\xd8') or len(b)>2_000_000:raise ValueError('Invalid imagery tile')
    p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_suffix('.tmp');tmp.write_bytes(b);tmp.replace(p)
def main():
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:list(pool.map(tile,[(z,x,y) for z in range(4) for x in range(2**z) for y in range(2**z)]))
    p=OUT/'world-config.json';c=json.loads(p.read_text()) if p.exists() else {};c['imagery']={'tiles':'/data/earth/{z}/{x}/{y}.jpeg','maxzoom':3};p.write_text(json.dumps(c))
if __name__=='__main__':main()
