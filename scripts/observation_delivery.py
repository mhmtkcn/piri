"""Validate public observations and prevent publication of older snapshots."""
import datetime as dt
import gzip
import json
import math
import pathlib
import re
import tempfile
import os

FILES=('world-quakes.json','world-events.json','world-satellites.json','satellite-metadata.json','cable-incidents.json')
STAMPS={'satellite-metadata.json':'retrieved_at','cable-incidents.json':'checked_at'}
INCIDENT_STATES={'damaged','reported','repairing','planned','testing','likely_fixed','fixed'}
MAX_BYTES=32_000_000
UTC=dt.timezone.utc


def timestamp(value):
    if not isinstance(value,str):
        raise ValueError('Missing snapshot timestamp')
    t=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
    if not t.tzinfo:
        raise ValueError('Snapshot timestamp must be timezone-aware')
    return t.astimezone(UTC)


def position(c):
    return (isinstance(c,list) and len(c)>=2
            and all(type(x) in (int,float) and math.isfinite(x) for x in c[:2])
            and abs(c[0])<=180 and abs(c[1])<=90)


def valid_geometry(g):
    if not isinstance(g,dict):
        return False
    c=g.get('coordinates')
    if g.get('type')=='Point':
        return position(c)
    if g.get('type')=='LineString':
        return isinstance(c,list) and len(c)>=2 and all(position(p) for p in c)
    if g.get('type')=='Polygon':
        return isinstance(c,list) and bool(c) and all(isinstance(r,list) and len(r)>=4 and all(position(p) for p in r) for r in c)
    return False


def validate_incidents(d):
    rows=d.get('incidents')
    if d.get('schema')!=1 or d.get('license')!='CC BY 4.0' or not isinstance(rows,list) or len(rows)>1000:
        raise ValueError('Invalid cable incidents')
    seen=set()
    for x in rows:
        if not isinstance(x,dict):
            raise ValueError('Invalid cable incident')
        ident=x.get('id');cables=x.get('cables')
        if (not isinstance(ident,str) or not re.fullmatch('[a-z0-9][a-z0-9-]{0,150}',ident) or ident in seen
            or x.get('url')!='https://submarinecablestatus.com/incidents/'+ident
            or x.get('state') not in INCIDENT_STATES or not position(x.get('at')) or len(x['at'])!=2
            or not isinstance(cables,list) or not cables or not all(isinstance(c,str) and c for c in cables)
            or not all(isinstance(x.get(k),str) and len(x[k])<=1000 for k in ('title','summary','place'))):
            raise ValueError('Invalid cable incident')
        timestamp(x.get('since'));timestamp(x.get('updated'))
        seen.add(ident)


def validate(name,raw,now=None):
    if name not in FILES or len(raw)>MAX_BYTES:
        raise ValueError('Unapproved or oversized observation')
    now=now or dt.datetime.now(UTC)
    def reject_constant(x):
        raise ValueError('Nonfinite JSON value')
    d=json.loads(raw,parse_constant=reject_constant)
    if not isinstance(d,dict):
        raise ValueError('Expected observation object')
    stamp=timestamp(d.get(STAMPS.get(name,'generated_at')))
    if stamp>now+dt.timedelta(minutes=5):
        raise ValueError('Future snapshot timestamp')
    counts={}
    if name=='satellite-metadata.json':
        records=d.get('records')
        if not isinstance(records,dict) or not records or any(not k.isdigit() or not isinstance(v,dict) for k,v in records.items()):
            raise ValueError('Invalid satellite metadata')
    elif name=='cable-incidents.json':
        validate_incidents(d)
    else:
        fc=d.get('data')
        if not isinstance(fc,dict) or fc.get('type')!='FeatureCollection' or not isinstance(fc.get('features'),list):
            raise ValueError('Invalid FeatureCollection')
        seen=set()
        for f in fc['features']:
            if not isinstance(f,dict) or f.get('type')!='Feature' or not isinstance(f.get('properties'),dict) or not valid_geometry(f.get('geometry')):
                raise ValueError('Invalid observation geometry or properties')
            if name=='world-satellites.json':
                p=f['properties'];ident=str(p.get('event_id',''));n=p.get('name');alt=p.get('altitude_km')
                if (not ident.isdigit() or ident in seen or not isinstance(n,str) or not n.strip()
                    or f['geometry']['type']!='Point' or type(alt) not in (int,float) or not math.isfinite(alt) or alt<0):
                    raise ValueError('Invalid satellite estimate')
                seen.add(ident)
                key='starlink' if n.upper().startswith('STARLINK') else 'non_starlink'
                counts[key]=counts.get(key,0)+1
        if name=='world-satellites.json':
            if not seen:
                raise ValueError('Empty satellite catalog')
            if d.get('catalog_group')=='active' and min(counts.get('starlink',0),counts.get('non_starlink',0))<100:
                raise ValueError('Active catalog lacks broad coverage')
    return {'stamp':stamp,'group':d.get('catalog_group','legacy'),'counts':counts}


def read(root,name,now=None):
    p=pathlib.Path(root)/'data'/name
    if p.is_symlink() or p.parent.is_symlink():
        raise ValueError('Unsafe observation path')
    if not p.is_file():
        return None,None
    if p.stat().st_size>MAX_BYTES:
        raise ValueError('Oversized snapshot')
    raw=p.read_bytes()
    return raw,validate(name,raw,now)


def prefer(name,new,old):
    if old is None:
        return True
    if new['stamp']<old['stamp']:
        return False
    if name in ('world-satellites.json','satellite-metadata.json') and old['group']=='active' and new['group']!='active':
        return False
    if name=='world-satellites.json' and old['group']=='active' and new['group']=='active':
        for key in ('starlink','non_starlink'):
            if new['counts'].get(key,0)<old['counts'].get(key,0)*.7:
                return False
    return new['stamp']>old['stamp'] or new['group']!=old['group']


def atomic_bytes(path,raw):
    path=pathlib.Path(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write(raw);tmp=pathlib.Path(f.name)
    try:
        tmp.chmod(0o644)
        os.replace(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)


def put(root,name,raw):
    p=pathlib.Path(root)/'data'/name
    atomic_bytes(p,raw)
    side=p.with_name(p.name+'.gz')
    packed=gzip.compress(raw,compresslevel=6,mtime=0)
    if len(raw)>=1024 and len(packed)<len(raw):
        atomic_bytes(side,packed)
    else:
        side.unlink(missing_ok=True)


def retain_observations(old,new,now=None):
    """Preserve newer or broader already-published observations in a full release."""
    for name in FILES:
        try:
            raw,prev=read(old,name,now)
        except (ValueError,TypeError,KeyError):
            continue
        if prev is None:
            continue
        try:
            _,candidate=read(new,name,now)
        except (ValueError,TypeError,KeyError):
            candidate=None
        if candidate is None or not prefer(name,candidate,prev):
            put(new,name,raw)


def check_freshness(group,new,old):
    from public_assets import safe
    def get(root,rel):
        return json.loads((root/rel).read_text()) if safe(root,rel) else {}
    def not_older(label,a,b):
        if b and (not a or timestamp(a)<timestamp(b)):
            raise ValueError('Refusing older or unknown '+label+'; refresh input first')
    if group=='core':
        a,b=get(new,'data/meta.json'),get(old,'data/meta.json')
        for key in ('PeeringDB','TeleGeography','AfTerFibre'):
            def last(d):
                if key in d.get('last_success',{}):
                    return d['last_success'][key]
                return None if key in d.get('stale',[]) else d.get('updated')
            not_older(key,last(a),last(b))
    elif group=='network':
        a,b=get(new,'data/network-catalog.json'),get(old,'data/network-catalog.json')
        not_older('network catalog',a.get('observed_at'),b.get('observed_at'))

