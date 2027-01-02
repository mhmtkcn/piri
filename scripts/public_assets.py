#!/usr/bin/env python3
"""Stage only intentional public assets; never copy arbitrary files from data/."""
import argparse
import json
import os
import pathlib
import re
import shutil
import stat

ROOT=pathlib.Path(__file__).resolve().parents[1]
REQUIRED=(
    'index.html','css/style.css','js/app.js','js/runtime-policy.js','js/search-engine.js','js/world.js','js/city.js','js/markers.js','js/satellite-filters.js','js/menu.js','js/tiles.js','js/population.js','js/account.js','js/network-intelligence.js',
    'vendor/maplibre-gl/maplibre-gl.js','vendor/maplibre-gl/maplibre-gl.css',
    'vendor/maplibre-gl/LICENSE.txt','data/cables.geojson','data/facilities.geojson',
    'data/ixps.geojson','data/fibre.geojson','data/landing-points.geojson',
    'data/meta.json','data/cable-owners-curated.json','web/credits.html','web/page.css',
)
OPTIONAL=(
    'favicon.ico','icon.svg','apple-touch-icon.png','icon-192.png','icon-512.png','og.png','robots.txt','sitemap.xml',
    'llms.txt','site.webmanifest','404.html','build.json','vendor/maplibre-gl/VERSION','vendor/pmtiles/pmtiles.js','vendor/pmtiles/LICENSE','vendor/pmtiles/VERSION',
    'data/cable-enrichment.json','data/cable-ownership.json','data/cable-owners-wikidata.json','data/facility-evidence.json',
    'js/incidents.js','data/cable-incidents.json',
    'data/world-config.json','data/world-quakes.json','data/world-events.json',
    'data/world-starlink.json','data/world-satellites.json','data/satellite-metadata.json','data/network-catalog.json','data/network-search.json',
)
TILES=re.compile(r'data/(earth/([0-4])/([0-9]+)/([0-9]+)\.jpeg|terrain/([0-4])/([0-9]+)/([0-9]+)\.webp)')
def safe(root,rel):
    p=root/rel
    return p.is_file() and not any((root/q).is_symlink() for q in pathlib.Path(rel).parents if str(q)!='.') and not p.is_symlink() and p.resolve().is_relative_to(root.resolve())
def snapshot(src,dest):
    """Copy a tree that its owner may still be changing into dest, an empty private directory.

    The publishers run as root on files an unprivileged user prepared, so they check and
    publish this copy, never the original. Each entry is opened once without following links,
    only plain files and directories are accepted, and modes are fixed instead of copied.
    """
    flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK
    def copy(fd,target,prefix):
        for name in sorted(os.listdir(fd)):
            rel=prefix+name
            try:child=os.open(name,flags,dir_fd=fd)
            except OSError as exc:raise ValueError('Not a readable plain file or directory: '+rel) from exc
            try:
                info=os.fstat(child)
                if info.st_mode&(stat.S_ISUID|stat.S_ISGID|stat.S_ISVTX) and not stat.S_ISDIR(info.st_mode):raise ValueError('Special mode bits: '+rel)
                if stat.S_ISDIR(info.st_mode):
                    (target/name).mkdir();(target/name).chmod(0o755)
                    copy(child,target/name,rel+'/')
                elif stat.S_ISREG(info.st_mode) and info.st_nlink==1:
                    with open(child,'rb',closefd=False) as source,(target/name).open('xb') as out:
                        shutil.copyfileobj(source,out,1<<20)
                    (target/name).chmod(0o644)
                    os.utime(target/name,ns=(info.st_atime_ns,info.st_mtime_ns))
                else:raise ValueError('Not a plain file or directory: '+rel)
            finally:os.close(child)
    top=os.open(src,flags|os.O_DIRECTORY)
    try:copy(top,pathlib.Path(dest),'')
    finally:os.close(top)
def tile_path(rel):
    m=TILES.fullmatch(rel)
    if not m:return False
    z,x,y=map(int,m.groups()[1:4] if m[2] is not None else m.groups()[4:7])
    return x<2**z and y<2**z
def candidates(root):
    names=set(REQUIRED+OPTIONAL)
    for filename in ('cables.geojson','landing-points.geojson','facilities.geojson','ixps.geojson','fibre.geojson'):
        names.add('data/canonical/'+filename)
    for name in tuple(names):
        if name.endswith(('.js','.css','.json','.geojson')) and name!='build.json':names.add(name+'.gz')
    for folder in ('data/earth','data/terrain'):
        base=root/folder
        if base.is_dir() and not base.is_symlink():
            for p in base.rglob('*'):
                rel=p.relative_to(root).as_posix()
                if tile_path(rel):names.add(rel)
    manifest=root/'data/tile-manifest.json'
    if safe(root,'data/tile-manifest.json'):
        doc=json.loads(manifest.read_text());rev=doc.get('revision','')
        if not re.fullmatch('[a-f0-9]{20}',rev):raise ValueError('Invalid tile revision')
        prefix=f'data/tiled/{rev}/'
        expected={'cables','landing','facilities','ixps','fibre'}
        if doc.get('schema')!=1 or doc.get('catalog')!='/'+prefix+'catalog.json' or doc.get('layers')!={k:'/'+prefix+k+'.pmtiles' for k in expected}:raise ValueError('Invalid tile manifest')
        required=[prefix+'catalog.json',*[prefix+k+'.pmtiles' for k in expected],'vendor/pmtiles/pmtiles.js','vendor/pmtiles/LICENSE']
        if not all(safe(root,p) for p in required):raise ValueError('Incomplete tile release')
        names.update(required);names.add('data/tile-manifest.json')
        names.add(prefix+'catalog.json.gz')
        for p in (root/prefix/'details').rglob('*'):
            rel=p.relative_to(root).as_posix()
            if re.fullmatch(re.escape(prefix)+r'details/(cables|landing|facilities|ixps|fibre)/[0-9]+\.json(?:\.gz)?',rel):names.add(rel)
    if safe(root,'data/population.json'):
        names.update(population_release(root))
    return sorted(name for name in names if safe(root,name))
def population_release(root):
    """Files of the population layer, after checking its manifest points at one versioned archive."""
    doc=json.loads((root/'data/population.json').read_text())
    url=doc.get('url','');m=re.fullmatch(r'/data/population/([a-f0-9]{20})/population\.pmtiles',url if isinstance(url,str) else '')
    enc=doc.get('encoding') or {}
    if doc.get('schema')!=1 or not m or doc.get('revision')!=m[1] or enc.get('redFactor')!=256 or enc.get('greenFactor')!=1 or enc.get('blueFactor')!=1/256:raise ValueError('Invalid population manifest')
    required=[url.lstrip('/'),'vendor/pmtiles/pmtiles.js','vendor/pmtiles/LICENSE']
    if not all(safe(root,p) for p in required):raise ValueError('Incomplete population release')
    return {'data/population.json',*required}
def stage(root,dest):
    root=pathlib.Path(root);dest=pathlib.Path(dest)
    if dest.resolve().is_relative_to(root.resolve()):raise ValueError('Stage outside source checkout')
    names=candidates(root)
    missing=set(REQUIRED)-set(names)
    if missing:raise ValueError('Missing required public assets: '+', '.join(sorted(missing)))
    if dest.exists() and any(dest.iterdir()):raise ValueError('Stage destination must be empty')
    dest.mkdir(parents=True,exist_ok=True)
    for name in names:
        target=dest/name;target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(root/name,target)
    return names
def main():
    a=argparse.ArgumentParser();a.add_argument('destination');args=a.parse_args()
    names=stage(ROOT,args.destination);print('Staged',len(names),'explicitly allowed files')
    for key in ('quakes','events','satellites'):
        p=pathlib.Path(args.destination)/'data'/('world-'+key+'.json')
        if not p.is_file():print(key+': not installed');continue
        try:
            d=json.loads(p.read_text());print(key+':',len(d['data']['features']),'features,',d['generated_at'])
        except (ValueError,KeyError,TypeError):print(key+': invalid snapshot')
if __name__=='__main__':main()
