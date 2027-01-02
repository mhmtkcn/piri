#!/usr/bin/env python3
"""Deterministic static asset compression and transitional startup-payload budgets."""
import argparse
import gzip
import json
import pathlib

ROOT=pathlib.Path(__file__).resolve().parents[1]
MIB=1024*1024
# These are the assets fetched eagerly by the root application, not every file
# in the repository. Optional snapshots count only when actually present.
REQUIRED=(
    'index.html','css/style.css','js/app.js','js/runtime-policy.js','js/search-engine.js','js/world.js','js/city.js','js/markers.js','js/satellite-filters.js','js/menu.js','js/tiles.js','js/network-intelligence.js',
    'vendor/maplibre-gl/maplibre-gl.js','vendor/maplibre-gl/maplibre-gl.css',
    'data/cables.geojson','data/landing-points.geojson','data/facilities.geojson',
    'data/ixps.geojson','data/fibre.geojson','data/meta.json',
    'data/cable-owners-curated.json',
)
OPTIONAL_STARTUP=(
    'js/incidents.js','data/cable-incidents.json','build.json','data/facility-evidence.json','data/cable-enrichment.json',
    'data/cable-ownership.json','data/cable-owners-wikidata.json','data/world-config.json',
)
ON_DEMAND=(
    'data/canonical/cables.geojson','data/canonical/landing-points.geojson','data/canonical/facilities.geojson','data/canonical/ixps.geojson','data/canonical/fibre.geojson',
    'data/world-quakes.json','data/world-events.json','data/world-starlink.json',
    'data/world-satellites.json','data/satellite-metadata.json','data/network-catalog.json','data/network-search.json',
)
# Initial conservative ceilings, not claims of measured browser transfer.
# Reduce them after vector tiling, rather than silently expanding them.
RAW_LIMIT=5*MIB
GZIP_LIMIT=int(1.5*MIB)

def compressed(raw):
    return gzip.compress(raw,compresslevel=6,mtime=0)

def inventory(root):
    root=pathlib.Path(root)
    missing=[x for x in REQUIRED if not (root/x).is_file()]
    if missing:raise ValueError('Missing required assets: '+', '.join(missing))
    entries=[]
    for name in REQUIRED+OPTIONAL_STARTUP:
        p=root/name
        if not p.is_file():continue
        raw=p.read_bytes()
        entries.append({'path':name,'raw':len(raw),'gzip':len(compressed(raw))})
    return {'assets':entries,'raw':sum(x['raw'] for x in entries),
            'gzip':sum(x['gzip'] for x in entries),
            'raw_limit':RAW_LIMIT,'gzip_limit':GZIP_LIMIT}

def within_budget(report):
    return report['raw']<=report['raw_limit'] and report['gzip']<=report['gzip_limit']

def sidecars(root):
    root=pathlib.Path(root);count=0
    for name in REQUIRED+OPTIONAL_STARTUP+ON_DEMAND:
        # index.html is rewritten by deploy.sh after rsync. Do not create a
        # stale precompressed copy. Build metadata is tiny and changes often.
        if name in ('index.html','build.json'):continue
        p=root/name;gz=p.with_name(p.name+'.gz')
        if not p.is_file():
            gz.unlink(missing_ok=True);continue
        raw=p.read_bytes()
        if len(raw)<1024:
            gz.unlink(missing_ok=True);continue
        data=compressed(raw)
        if len(data)>=len(raw):
            gz.unlink(missing_ok=True);continue
        if not gz.is_file() or gz.read_bytes()!=data:
            tmp=gz.with_name(gz.name+'.tmp')
            tmp.write_bytes(data);tmp.replace(gz)
        count+=1
    return count

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--compress',action='store_true')
    parser.add_argument('--json',action='store_true')
    args=parser.parse_args()
    if args.compress:print('Prepared gzip sidecars:',sidecars(ROOT))
    report=inventory(ROOT)
    if args.json:print(json.dumps(report,indent=2))
    else:
        for row in sorted(report['assets'],key=lambda x:-x['raw']):
            print(f"{row['raw']:>10,} raw  {row['gzip']:>10,} gzip  {row['path']}")
        print(f"Total raw: {report['raw']:,} / {report['raw_limit']:,} bytes")
        print(f"Estimated gzip total: {report['gzip']:,} / {report['gzip_limit']:,} bytes")
        print('Excludes basemap, raster tiles, HTTP overhead and optional on-demand layers.')
    if args.check and not within_budget(report):
        raise SystemExit('Startup payload exceeds the transitional performance budget')
if __name__=='__main__':main()
