#!/usr/bin/env python3
"""Subsea cable faults and repairs for the map, from Submarine Cable Status.

Source: https://submarinecablestatus.com, incident records CC BY 4.0 (credit with a link).
A person checks every record there before it is published. This script copies the facts the
map needs, checks each value, and never replaces a good snapshot with a failed or empty one.
"""
import argparse,datetime as dt,json,math,pathlib,re,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'/'cable-incidents.json'
SITE='https://submarinecablestatus.com';API=SITE+'/api/v1/incidents'
FIXED_DAYS=60      # how long a repaired cable stays in the "fixed recently" list
RECHECK_HOURS=12   # with no news, still record a successful check this often
OPEN={'CONFIRMED_FAULT':'damaged','DAMAGED':'damaged','REPAIR_PLANNED':'planned','REPAIRING':'repairing','REPAIR_IN_PROGRESS':'repairing',
      'REPAIR_UNDERWAY':'repairing','SHIP_ASSIGNED':'repairing','SHIP_EN_ROUTE':'repairing','SHIP_ON_SITE':'repairing',
      'TESTING':'testing','LIKELY_RESTORED':'likely_fixed'}
SLUG=re.compile(r'[a-z0-9][a-z0-9-]{0,150}')
def now():return dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
def fetch(url):
    req=urllib.request.Request(url,headers={'User-Agent':'PIRI/1.4.2 (+https://piri.akcin.net)','Accept':'application/json'})
    with urllib.request.urlopen(req,timeout=60) as r:
        body=r.read(8_000_001)
        if len(body)>8_000_000:raise ValueError('Incident feed too large')
        return json.loads(body)
def records():
    """Every incident; the feed is paged with a cursor."""
    out=[];cursor=None
    for _ in range(50):
        doc=fetch(API+('?cursor='+urllib.parse.quote(cursor,safe='') if cursor else ''))
        out+=doc['data'];cursor=(doc.get('meta') or {}).get('nextCursor')
        if not cursor:return out
    raise ValueError('Incident feed has too many pages')
def text(v,limit):
    v=re.sub(r'\s+',' ',v).strip() if isinstance(v,str) else ''
    return v if len(v)<=limit else v[:limit-1].rstrip()+'…'
def when(v):
    if not isinstance(v,str):return None
    try:t=dt.datetime.fromisoformat(v.replace('Z','+00:00'))
    except ValueError:return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
def iso(t):return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ') if t else None
def point(v):
    ok=isinstance(v,list) and len(v)==2 and all(isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x) for x in v) and abs(v[0])<=180 and abs(v[1])<=90
    return [round(v[0],4),round(v[1],4)] if ok else None
def state(r):
    """What the map shows. Anything nobody in authority confirmed is only ever "reported"."""
    status,level=r.get('status'),r.get('verification')
    if status=='CLOSED' or level not in ('CONFIRMED','SUSPECTED'):return None
    if status=='RESTORED':return 'fixed'
    if level=='SUSPECTED':return 'reported'
    return OPEN.get(status,'damaged')
def route_anchor(geometry):
    """A point on the drawn route for faults whose position nobody published: the middle of the longest line."""
    lines=geometry['coordinates'] if geometry['type']=='MultiLineString' else [geometry['coordinates']]
    step=lambda a,b:math.hypot((b[0]-a[0])*math.cos(math.radians((a[1]+b[1])/2)),b[1]-a[1])
    length=lambda l:sum(step(a,b) for a,b in zip(l,l[1:]))
    line=max(lines,key=length);left=length(line)/2
    for a,b in zip(line,line[1:]):
        d=step(a,b)
        if d and left<=d:return [round(a[i]+(b[i]-a[i])*left/d,4) for i in (0,1)]
        left-=d
    return [round(x,4) for x in line[0][:2]]
ALIASES={'tanshui':('tamsui',)}  # the same place spelled another way in the reports
def named_landing(props,landings,*texts):
    """The cable's own landing station that the report names first, if any."""
    ids=props.get('landing_ids') or [];ids=ids.split(',') if isinstance(ids,str) else ids
    for t in texts:
        hits=[]
        for i in ids:
            f=landings.get(str(i).strip())
            if not f:continue
            place=f['properties']['name'].split(',')[0].strip()
            for word in (place,*ALIASES.get(place.lower(),())):
                m=re.search(r'\b'+re.escape(word)+r'\b',t or '',re.I)
                if m:hits.append((m.start(),f))
        if hits:
            f=min(hits,key=lambda h:h[0])[1];return [round(x,4) for x in f['geometry']['coordinates'][:2]],f['properties']['name']
    return None,None
def convert(r,cables,today,landings={}):
    kind=state(r)
    if not kind:return None
    slug,updated=r.get('slug'),when(r.get('lastUpdatedAt'));since=when(r.get('detectedAt')) or when(r.get('confirmedAt'))
    if not isinstance(slug,str) or not SLUG.fullmatch(slug) or not since:raise ValueError('Invalid incident record')
    fixed=when(r.get('restoredAt'))
    if kind=='fixed' and (not fixed or (today-fixed).days>FIXED_DAYS):return None
    ids=[c['slug'] for c in r.get('cables') or [] if c.get('slug') in cables]
    if not ids:return None
    loc=r.get('location') or {};at=point(loc.get('coordinates'));radius=loc.get('accuracyMeters');etr=r.get('currentEtr') or {}
    near=None
    if not at:at_near,near=named_landing(cables[ids[0]]['properties'],landings,r.get('title'),r.get('publicSummary'))
    out={'id':slug,'state':kind,'title':text(r.get('title'),160),'cables':ids,'since':iso(since),'updated':iso(updated or since),
         'summary':text(r.get('publicSummary'),900),'at':at or (near and at_near) or route_anchor(cables[ids[0]]['geometry']),
         'located':bool(at),'place':text(loc.get('label'),300),'sources':r['citationCount'] if isinstance(r.get('citationCount'),int) else 0,
         'url':SITE+'/incidents/'+slug}
    if near:out['near']=text(near,80)
    if at and isinstance(radius,(int,float)) and 0<radius<=2_000_000:out['radius_m']=round(radius)
    if kind=='fixed':out['fixed']=iso(fixed)
    else:
        for key,name in (('etrStart','etr_from'),('etrEnd','etr_to')):
            t=when(etr.get(key))
            if t:out[name]=iso(t)[:10]
        if etr.get('precision') not in (None,'DAY','RANGE'):out['etr_note']=text(etr.get('sourcePhrase'),200)
    return out
def build(rows,cables,t,landings={}):
    if not rows:raise ValueError('Incident feed is empty')
    order={'damaged':0,'reported':1,'repairing':2,'planned':3,'testing':4,'likely_fixed':5,'fixed':6}
    items=[x for x in (convert(r,cables,t,landings) for r in rows) if x]
    items.sort(key=lambda x:x['since'],reverse=True);items.sort(key=lambda x:order[x['state']])
    return items
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--input',type=pathlib.Path,help='read a saved feed instead of the live one');a.add_argument('--output',type=pathlib.Path,default=OUT);args=a.parse_args()
    t=now();cables={f['properties']['id']:f for f in json.loads((ROOT/'data'/'cables.geojson').read_text())['features']}
    landings={f['properties']['id']:f for f in json.loads((ROOT/'data'/'landing-points.geojson').read_text())['features']}
    items=build(json.loads(args.input.read_text())['data'] if args.input else records(),cables,t,landings)
    try:old=json.loads(args.output.read_text())
    except (OSError,ValueError):old={}
    checked=when(old.get('checked_at'))
    if old.get('incidents')==items and checked and (t-checked).total_seconds()<RECHECK_HOURS*3600:print('No changes');return
    doc={'schema':1,'checked_at':iso(t),'credit':'Submarine Cable Status','credit_url':SITE,'license':'CC BY 4.0','incidents':items}
    args.output.parent.mkdir(parents=True,exist_ok=True);tmp=args.output.with_suffix('.tmp');tmp.write_text(json.dumps(doc,ensure_ascii=False,allow_nan=False,indent=1)+'\n');tmp.replace(args.output)
    print('Wrote',len(items),'incidents,',sum(x['state']!='fixed' for x in items),'open')
if __name__=='__main__':main()
