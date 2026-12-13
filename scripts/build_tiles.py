#!/usr/bin/env python3
"""Build versioned public map geometry, compact catalog and lazy detail shards."""
import argparse,copy,gzip,hashlib,json,math,os,pathlib,re,shutil,subprocess,tempfile
from canonical import ROOT,SOURCES,SUPPLEMENTS,write as write_canonical,facilities as evidence_facilities
RENDER={'cables':'id name color','landing':'id name','facilities':'id name city country nets','ixps':'id name city country nets','fibre':'id name live'}
INDEX={'cables':'id name owners suppliers countries status rfs_year rfs landing_ids reported_country_codes linked_landing_country_codes landing_country_codes',
       'landing':'id name country_code','facilities':'id name org city country country_code nets status kind confidence precision',
       'ixps':'id name long city country country_code nets facs','fibre':'id name owner_name phase_name country country_code live'}
def dump(path,doc):
    path.parent.mkdir(parents=True,exist_ok=True)
    raw=json.dumps(doc,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
    path.write_bytes(raw)
    if len(raw)>1024:path.with_name(path.name+'.gz').write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
def fc(features):return {'type':'FeatureCollection','features':features}
def bounds(geom):
    """Smallest longitude arc covering each segment, not just vertices."""
    lines=geom['coordinates'] if geom['type']=='MultiLineString' else [geom['coordinates']]
    intervals=[];ys=[]
    def add(a,b):
        start=min(a,b)%360;length=abs(b-a);end=start+length
        intervals.append((start,min(end,360)))
        if end>360:intervals.append((0,end-360))
    for line in lines:
        prev=None
        for p in line:
            x,y=p[:2]
            if not math.isfinite(x) or not math.isfinite(y):raise ValueError('Invalid route coordinate')
            ys.append(y)
            if prev is None:add(x,x)
            else:
                delta=x-prev
                if abs(delta)>180:delta=(delta+180)%360-180
                add(prev,prev+delta)
            prev=x
    if not ys:raise ValueError('Missing geometry')
    merged=[]
    for a,b in sorted(intervals):
        if merged and a<=merged[-1][1]+1e-9:merged[-1][1]=max(merged[-1][1],b)
        else:merged.append([a,b])
    gap=-1;start=0
    for i,(_,b) in enumerate(merged):
        next_start=merged[(i+1)%len(merged)][0]+(360 if i==len(merged)-1 else 0)
        if next_start-b>gap:gap=next_start-b;start=next_start%360
    if gap<=1e-9:return [[-180,min(ys)],[180,max(ys)]]
    west=(start+180)%360-180
    return [[west,min(ys)],[west+360-gap,max(ys)]]
def compact(feature,kind,shard):
    p=feature['properties'];q={k:p[k] for k in (INDEX[kind]+' entity_id').split() if k in p};q['_detail']=shard
    g=feature['geometry']
    if g['type']!='Point':
        q['_bounds']=bounds(g)
        # Keep compact GeoJSON coordinates within their conventional range.
        g={'type':'LineString','coordinates':[[((x+180)%360)-180 if x>180 else x,y] for x,y in q['_bounds']]}
    return {'type':'Feature','properties':q,'geometry':g}
def rendered(feature,kind):
    p=feature['properties']
    return {'type':'Feature','geometry':feature['geometry'],'properties':{k:p[k] for k in RENDER[kind].split() if k in p}}
def verify_archive(path):
    with path.open('rb') as f:h=f.read(127)
    if len(h)!=127 or h[:8]!=b'PMTiles\x03' or h[99]!=1:raise ValueError('Invalid PMTiles v3 MVT archive '+str(path))
    if int.from_bytes(h[72:80],'little')==0:raise ValueError('Empty tile archive')
def build(root,tippecanoe):
    data=root/'data';target=data/'tiled';target.mkdir(exist_ok=True)
    inputs=[data/x for x in SOURCES.values()]
    docs=write_canonical(root)
    inputs=[data/'canonical'/x for x in SOURCES.values()]
    builder_version=subprocess.check_output([tippecanoe,'--version'],stderr=subprocess.STDOUT).strip()
    sha=hashlib.sha256(pathlib.Path(__file__).read_bytes())
    sha.update(builder_version)
    sha.update((pathlib.Path(__file__).parent/'canonical.py').read_bytes())
    sha.update((pathlib.Path(__file__).parent/'entity_identity.py').read_bytes())
    sha.update((pathlib.Path(__file__).parent/'country_codes.py').read_bytes())
    for p in inputs:sha.update(p.name.encode());sha.update(p.read_bytes())
    revision=sha.hexdigest()[:20];dest=target/revision
    manifest={'schema':1,'revision':revision,'layers':{},'catalog':f'/data/tiled/{revision}/catalog.json'}
    for name in SOURCES:manifest['layers'][name]=f'/data/tiled/{revision}/{name}.pmtiles'
    if not dest.is_dir():
        with tempfile.TemporaryDirectory(dir=target,prefix='.build-') as tmp:
            out=pathlib.Path(tmp)/'release';out.mkdir();catalog={}
            for kind,filename in SOURCES.items():
                features=docs[kind]['features']
                if not features:raise ValueError('Empty layer '+kind)
                compacted=[]
                for start in range(0,len(features),128):
                    group=features[start:start+128];shard=start//128
                    compacted.extend(compact(f,kind,shard) for f in group)
                    dump(out/'details'/kind/f'{shard}.json',{str(f['properties']['id']):f['properties'] for f in group})
                catalog[kind]=fc(compacted)
                geometry=features
                src=pathlib.Path(tmp)/(kind+'.geojson')
                src.write_text(json.dumps(fc([rendered(f,kind) for f in geometry]),separators=(',',':')))
                archive=out/(kind+'.pmtiles')
                z=12 if kind in ('facilities','ixps','landing') else 8
                flags=['-l',kind,'-Z0','-z'+str(z),'-r1','--no-feature-limit','--no-tile-size-limit','--detect-longitude-wraparound']
                key=hashlib.sha256(builder_version+b'\0'+json.dumps(flags).encode()+b'\0'+src.read_bytes()).hexdigest()
                cache=data/'tile-cache';cache.mkdir(exist_ok=True)
                cached=cache/(kind+'-'+key+'.pmtiles')
                if cached.is_file():
                    try:verify_archive(cached)
                    except ValueError:cached.unlink()
                if not cached.is_file():
                    subprocess.run([tippecanoe,'-q','-o',str(archive),*flags,str(src)],check=True)
                    verify_archive(archive)
                    tmp_cache=cache/(cached.name+'.tmp');shutil.copy2(archive,tmp_cache);tmp_cache.replace(cached)
                else:
                    shutil.copy2(cached,archive)
                    print('Reused unchanged rendered layer',kind)
                verify_archive(archive)
                # Keep the latest three geometry inputs for each layer.
                os.utime(cached,None)
                older=sorted(cache.glob(kind+'-*.pmtiles'),key=lambda p:p.stat().st_mtime,reverse=True)
                for p in older[3:]:p.unlink()
            dump(out/'catalog.json',catalog)
            out.rename(dest)
    for k in SOURCES:verify_archive(dest/(k+'.pmtiles'))
    if not (dest/'catalog.json').is_file():raise ValueError('Missing compact catalog')
    p=data/'tile-manifest.json';tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(manifest,separators=(',',':')));tmp.replace(p)
    # Keep the current release and the two newest others; older ones are never served.
    old=sorted((d for d in target.iterdir() if d.is_dir() and re.fullmatch('[a-f0-9]{20}',d.name) and d!=dest),key=lambda d:d.stat().st_mtime,reverse=True)
    for d in old[2:]:shutil.rmtree(d)
    print('Tile revision',revision,'catalog bytes',(dest/'catalog.json').stat().st_size)
    return manifest
def main():
    p=argparse.ArgumentParser();p.add_argument('--tippecanoe',default='tippecanoe');args=p.parse_args();build(ROOT,args.tippecanoe)
if __name__=='__main__':main()
