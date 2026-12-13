#!/usr/bin/env python3
"""Build versioned public map geometry, compact catalog and lazy detail shards."""
import argparse,copy,gzip,hashlib,json,math,pathlib,re,shutil,subprocess,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
SOURCES={'cables':'cables.geojson','landing':'landing-points.geojson','facilities':'facilities.geojson','ixps':'ixps.geojson','fibre':'fibre.geojson'}
RENDER={'cables':'id name color','landing':'id name','facilities':'id name city country nets','ixps':'id name city country nets','fibre':'id name live'}
INDEX={'cables':'id name owners suppliers countries status rfs_year rfs landing_ids',
       'landing':'id name','facilities':'id name org city country nets status kind confidence precision',
       'ixps':'id name long city country nets facs','fibre':'id name owner_name phase_name country live'}
def dump(path,doc):
    path.parent.mkdir(parents=True,exist_ok=True)
    raw=json.dumps(doc,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
    path.write_bytes(raw)
    if len(raw)>1024:path.with_name(path.name+'.gz').write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
def fc(features):return {'type':'FeatureCollection','features':features}
def bounds(geom):
    pts=[]
    def walk(c):
        if isinstance(c,(list,tuple)) and len(c)>=2 and isinstance(c[0],(int,float)):
            if all(math.isfinite(x) for x in c[:2]):pts.append(c[:2])
        else:
            for child in c:walk(child)
    walk(geom['coordinates'])
    if not pts:raise ValueError('Missing geometry')
    return [[min(p[0] for p in pts),min(p[1] for p in pts)],[max(p[0] for p in pts),max(p[1] for p in pts)]]
def compact(feature,kind,shard):
    p=feature['properties'];q={k:p[k] for k in INDEX[kind].split() if k in p};q['_detail']=shard
    g=feature['geometry']
    if g['type']!='Point':g={'type':'LineString','coordinates':bounds(g)}
    return {'type':'Feature','properties':q,'geometry':g}
def rendered(feature,kind):
    p=feature['properties']
    return {'type':'Feature','geometry':feature['geometry'],'properties':{k:p[k] for k in RENDER[kind].split() if k in p}}
def evidence_facilities(features,doc):
    result=list(features)
    for r in doc.get('records',[]):
        if not r or not r.get('id') or not r.get('name'):continue
        if r.get('source')=='peeringdb' and any(str(f['properties']['id'])==str(r['id']).split(':')[-1] for f in features):continue
        c=r.get('coordinates')
        if not isinstance(c,list) or len(c)!=2 or not all(isinstance(v,(float,int)) and math.isfinite(v) for v in c) or abs(c[0])>180 or abs(c[1])>90 or r.get('precision') in ('city','region'):continue
        result.append({'type':'Feature','geometry':{'type':'Point','coordinates':c},'properties':{'id':str(r['id']),'name':str(r['name']),'city':r.get('city') or '', 'country':r.get('country') or '', 'nets':0}})
    return result
def verify_archive(path):
    with path.open('rb') as f:h=f.read(127)
    if len(h)!=127 or h[:8]!=b'PMTiles\x03' or h[99]!=1:raise ValueError('Invalid PMTiles v3 MVT archive '+str(path))
    if int.from_bytes(h[72:80],'little')==0:raise ValueError('Empty tile archive')
def build(root,tippecanoe):
    data=root/'data';target=data/'tiled';target.mkdir(exist_ok=True)
    inputs=[data/x for x in SOURCES.values()]
    evidence=data/'facility-evidence.json'
    if evidence.exists():inputs.append(evidence)
    sha=hashlib.sha256(pathlib.Path(__file__).read_bytes())
    for p in inputs:sha.update(p.name.encode());sha.update(p.read_bytes())
    revision=sha.hexdigest()[:20];dest=target/revision
    manifest={'schema':1,'revision':revision,'layers':{},'catalog':f'/data/tiled/{revision}/catalog.json'}
    for name in SOURCES:manifest['layers'][name]=f'/data/tiled/{revision}/{name}.pmtiles'
    if not dest.is_dir():
        with tempfile.TemporaryDirectory(dir=target,prefix='.build-') as tmp:
            out=pathlib.Path(tmp)/'release';out.mkdir();catalog={}
            for kind,filename in SOURCES.items():
                features=json.loads((data/filename).read_text())['features']
                if not features:raise ValueError('Empty layer '+kind)
                compacted=[]
                for start in range(0,len(features),128):
                    group=features[start:start+128];shard=start//128
                    compacted.extend(compact(f,kind,shard) for f in group)
                    dump(out/'details'/kind/f'{shard}.json',{str(f['properties']['id']):f['properties'] for f in group})
                catalog[kind]=fc(compacted)
                geometry=features
                if kind=='facilities' and evidence.exists():geometry=evidence_facilities(features,json.loads(evidence.read_text()))
                src=pathlib.Path(tmp)/(kind+'.geojson')
                src.write_text(json.dumps(fc([rendered(f,kind) for f in geometry]),separators=(',',':')))
                archive=out/(kind+'.pmtiles')
                z=12 if kind in ('facilities','ixps','landing') else 8
                subprocess.run([tippecanoe,'-q','-o',str(archive),'-l',kind,'-Z0','-z'+str(z),'-r1','--no-feature-limit','--no-tile-size-limit','--detect-longitude-wraparound',str(src)],check=True)
                verify_archive(archive)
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
