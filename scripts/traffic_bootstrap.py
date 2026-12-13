#!/usr/bin/env python3
"""Provision compact historical traffic grids. Raw archives stay temporary."""
import argparse,collections,datetime as dt,gzip,hashlib,io,json,math,pathlib,re,shutil,tarfile,tempfile,urllib.request,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
SHIP_URL='https://datacatalogfiles.worldbank.org/ddh-published/0037580/5/DR0045406/shipdensity_global.zip'
SHIP_MD5='e8f98c56fa1306225b81558c0a23da21'
UA='PIRI/0.6 (https://piri.akcin.net)'
def download(url,target,limit):
    n=0
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=120) as r,open(target,'wb') as f:
        while True:
            b=r.read(1024*1024)
            if not b:break
            n+=len(b)
            if n>limit:raise ValueError('Download exceeds limit')
            f.write(b)
    return n
def grid_cell(lon,lat):
    if not all(isinstance(x,(int,float)) and math.isfinite(x) for x in (lon,lat)) or not -180<=lon<180 or not -90<=lat<90:return None
    return (math.floor(lon),math.floor(lat))
def samples(doc,day):
    # readsb trace records: [seconds since timestamp, latitude, longitude, ...].
    start=dt.datetime.combine(day,dt.time(),dt.timezone.utc).timestamp();end=start+86400
    base=doc.get('timestamp')
    if not isinstance(base,(int,float)):return {}
    seen=set();cells=collections.Counter()
    for p in doc.get('trace',[]):
        if not isinstance(p,list) or len(p)<3 or not isinstance(p[0],(int,float)):continue
        t=base+p[0]
        if not math.isfinite(t) or not start<=t<end:continue
        cell=grid_cell(p[2],p[1])
        if cell is None:continue
        minute=int(t//60)
        if minute in seen:continue
        seen.add(minute);cells[cell]+=1
    return cells
def save(kind,counts,period,day,source,license,minimum=1):
    counts={k:v for k,v in counts.items() if math.isfinite(v) and v>=minimum}
    if not counts:raise ValueError('No qualifying density cells')
    maximum=max(counts.values());features=[]
    for (x,y),v in sorted(counts.items()):
        features.append({'type':'Feature','geometry':{'type':'Point','coordinates':[x+.5,y+.5]},'properties':{'name':'Historical '+kind+' traffic','category':kind,'intensity':round(math.log1p(v)/math.log1p(maximum),4),'observed_at':day.isoformat()+'T00:00:00Z'}})
    doc={'period':period,'source':source,'license':license,'generated_at':dt.datetime.now(dt.timezone.utc).isoformat(),'grid_degrees':1,'data':{'type':'FeatureCollection','features':features}}
    OUT.mkdir(exist_ok=True);p=OUT/f'world-{kind}.json';tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(doc,separators=(',',':'),allow_nan=False));tmp.replace(p)
    print(kind,len(features),'cells')
def ship():
    if (OUT/'world-ship.json').exists():print('Historical shipping snapshot already installed');return
    import numpy as np
    import rasterio
    from rasterio.transform import from_origin
    from rasterio.warp import reproject,Resampling
    with tempfile.TemporaryDirectory() as d:
        path=pathlib.Path(d)/'ship.zip';download(SHIP_URL,path,650_000_000)
        with path.open('rb') as stream:
            if hashlib.file_digest(stream,'md5').hexdigest()!=SHIP_MD5:raise ValueError('Shipping archive checksum mismatch')
        with zipfile.ZipFile(path) as z:
            matches=[x for x in z.infolist() if pathlib.PurePosixPath(x.filename).name.lower()=='shipdensity_global.tif']
            if len(matches)!=1 or matches[0].file_size>12_000_000_000:raise ValueError('Unexpected shipping raster')
            tif=pathlib.Path(d)/'ship.tif'
            with z.open(matches[0]) as src,tif.open('wb') as dst:shutil.copyfileobj(src,dst,1024*1024)
        path.unlink()
        with rasterio.open(tif) as src:
            target=np.zeros((180,360),dtype='float64')
            reproject(rasterio.band(src,1),target,src_transform=src.transform,src_crs=src.crs,src_nodata=src.nodata,dst_transform=from_origin(-180,90,1,1),dst_crs='EPSG:4326',dst_nodata=0,resampling=Resampling.sum,warp_mem_limit=128,num_threads=2)
        counts={(x-180,89-y):float(target[y,x]) for y,x in zip(*np.where(np.isfinite(target)&(target>0)))}
        save('ship',counts,'Jan 2015–Feb 2021 · World Bank/IMF AIS density',dt.date(2021,2,28),SHIP_URL,'CC-BY-4.0')
def air(day):
    if (dt.datetime.now(dt.timezone.utc).date()-day).days<2:raise ValueError('Historical day must be at least two days old')
    old=OUT/'world-air.json'
    if old.exists() and day.isoformat() in json.loads(old.read_text()).get('period',''):print('Same day already installed');return
    tag=f'v{day:%Y.%m.%d}-planes-readsb-prod-0'
    repo=f'adsblol/globe_history_{day.year}'
    api=f'https://api.github.com/repos/{repo}/releases/tags/{tag}'
    with urllib.request.urlopen(urllib.request.Request(api,headers={'User-Agent':UA,'Accept':'application/vnd.github+json'}),timeout=60) as r:release=json.load(r)
    assets=sorted([a for a in release['assets'] if re.search(r'\.tar\.[a-z]{2}$',a['name'])],key=lambda a:a['name'])
    if not assets or sum(a['size'] for a in assets)>9_000_000_000:raise ValueError('Missing or oversized daily archive')
    suffixes=[a['name'][-2:] for a in assets]
    if suffixes!=['a'+chr(97+i) for i in range(len(assets))]:raise ValueError('Archive segments incomplete')
    counts=collections.Counter();n=0
    with tempfile.TemporaryDirectory() as d:
        archive=pathlib.Path(d)/'daily.tar'
        with archive.open('wb') as out:
            for i,a in enumerate(assets):
                url=a['browser_download_url']
                if not url.startswith(f'https://github.com/{repo}/releases/download/{tag}/'):raise ValueError('Unexpected asset URL')
                part=pathlib.Path(d)/f'part{i}';size=download(url,part,a['size'])
                if size!=a['size']:raise ValueError('Truncated release asset')
                with part.open('rb') as src:shutil.copyfileobj(src,out,1024*1024)
                part.unlink()
        with tarfile.open(archive,'r|') as tar:
            for member in tar:
                if not member.isfile() or not re.search(r'(^|/)traces/',member.name) or not member.name.endswith('.json') and not member.name.endswith('.json.gz'):continue
                if member.size>16_000_000:continue
                raw=tar.extractfile(member).read()
                if raw.startswith(b'\x1f\x8b'):
                    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:raw=gz.read(32_000_001)
                if len(raw)>32_000_000:continue
                try:counts.update(samples(json.loads(raw),day));n+=1
                except (ValueError,TypeError,AttributeError):continue
        if n<1000:raise ValueError('Too few trace files; archive layout or coverage changed')
    save('air',counts,f'{day.isoformat()} · ADSB.lol sampled aircraft observations',day,f'https://github.com/{repo}/releases/tag/{tag}','ODbL-1.0',minimum=10)
def main():
    a=argparse.ArgumentParser();a.add_argument('kind',choices=['air','ship']);a.add_argument('--date',type=dt.date.fromisoformat,default=dt.datetime.now(dt.timezone.utc).date()-dt.timedelta(days=3));args=a.parse_args()
    if args.kind=='air':air(args.date)
    else:ship()
if __name__=='__main__':main()
