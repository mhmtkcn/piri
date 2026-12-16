"""Independently inspect optional world snapshots; no upstream provider calls."""
import datetime as dt
import json
import urllib.error
from observation_delivery import validate,MAX_BYTES
from health import source_state
from check_tiles_live import request

LIMITS={'world-quakes.json':4,'world-events.json':4,'world-satellites.json':72,'satellite-metadata.json':9*24}


def inspect(name,raw,now):
    d=validate(name,raw,now)
    result=source_state(d['stamp'].isoformat(),LIMITS[name],now)
    if name=='world-satellites.json':
        counts={k:d['counts'].get(k,0) for k in ('starlink','non_starlink')}
        result.update(catalog_group=d['group'],counts=counts,total=sum(counts.values()))
        result['coverage']='active' if d['group']=='active' and min(counts.values())>=100 else 'partial'
        if result['status']=='ok' and result['coverage']!='active':
            result['status']='partial'
    return result


def probe_world(base,now=None,fetch=request):
    now=now or dt.datetime.now(dt.timezone.utc)
    base=base.rstrip('/')+'/'
    result={}
    for name in LIMITS:
        try:
            status,_,raw=fetch(base+'data/'+name,{'Cache-Control':'no-cache','Accept-Encoding':'identity'},limit=MAX_BYTES)
            if status==404:
                result[name]={'status':'not_installed'}
            elif status!=200:
                result[name]={'status':'unavailable','http_status':status}
            else:
                result[name]=inspect(name,raw,now)
        except (ValueError,TypeError,KeyError,AttributeError,OverflowError):
            result[name]={'status':'invalid'}
        except (OSError,urllib.error.URLError):
            result[name]={'status':'unavailable'}
    return result
