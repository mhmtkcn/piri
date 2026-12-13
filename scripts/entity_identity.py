"""Deterministic source-anchored identity, conservative facility matching and provenance.

Identity is stable across changes to a name, coordinates, status or snapshot date.
It is not a certification that two records identify the same physical building.
"""
import collections
import datetime as dt
import math
import re
import unicodedata
import uuid

# Fixed namespace. Never change after publication.
NAMESPACE = uuid.UUID('07c9707d-93b7-5db6-9ef6-d2f17bd6a94a')
BASE = {'facilities':('peeringdb','facility'), 'ixps':('peeringdb','exchange'),
        'cables':('telegeography','cable'), 'landing':('telegeography','landing'),
        'fibre':('afterfibre','route')}
REGISTRY = {
    'peeringdb': ('PeeringDB', 'https://www.peeringdb.com/aup', 'PeeringDB AUP', 'peeringdb'),
    'telegeography': ('TeleGeography', 'https://www.submarinecablemap.com/', 'CC BY-NC-SA 3.0', 'telegeography'),
    'afterfibre': ('AfTerFibre', 'https://afterfibre.opentelecomdata.org/', 'CC BY 4.0', 'afterfibre'),
    'osm': ('OpenStreetMap', 'https://www.openstreetmap.org/copyright', 'ODbL 1.0', 'osm'),
    'pnnl': ('PNNL IM3', 'https://www.osti.gov/biblio/2550666', 'See authorized source terms', 'osm'),
    'epoch': ('Epoch AI', 'https://epoch.ai/data/data-centers-documentation', 'CC BY 4.0', 'epoch'),
    'wikidata': ('Wikidata', 'https://www.wikidata.org/', 'CC0', 'wikidata'),
    'operator': ('Operator disclosure', None, 'See original disclosure and authorized-use terms', 'operator'),
    'permits': ('Public permit records', None, 'See original record and authorized-use terms', 'permits'),
    'datacentermap': ('Data Center Map', None, 'Authorized export only', 'directory'),
    'baxtel': ('Baxtel', None, 'Authorized export only', 'directory'),
    'cloudscene': ('Cloudscene', None, 'Authorized export only', 'directory'),
    'other': ('Other authorized source', None, 'See source terms', 'other'),
    'cable_research': ('The Internet’s Seabed', 'https://github.com/Tristan-Hotham/submarine-cables', 'CC BY-NC-SA 4.0', 'telegeography'),
}
PRECISION = {'building','site','address','city','region','unknown'}


def text(value):
    return re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKD',str(value or '')).encode('ascii','ignore').decode().lower()).strip()


def date(value):
    if not isinstance(value,str) or not value.strip():
        return None
    try:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}',value):
            return dt.date.fromisoformat(value).isoformat()
        t=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        return t.isoformat() if t.tzinfo else None
    except ValueError:
        return None


def http_ref(value):
    from urllib.parse import urlsplit
    if not isinstance(value,str):
        return None
    try:
        u=urlsplit(value)
        return value if u.scheme in ('https','http') and u.hostname and not u.username and not u.password else None
    except ValueError:
        return None


def retrieved(meta, source):
    name=REGISTRY[source][0]
    if name in meta.get('last_success',{}):
        return date(meta['last_success'][name])
    # Older manifests have only a shared refresh date. Do not assign it to a stale source.
    if name in meta.get('stale',[]):
        return None
    return date(meta.get('updated'))


def evidence(source, key, *, reference=None, observed_at=None, retrieved_at=None):
    label, link, terms, family=REGISTRY.get(source,REGISTRY['other'])
    return {'source':source,'label':label,'source_id':str(key),'family':family,
            'reference':http_ref(reference) or link,'terms':terms,
            'observed_at':date(observed_at),'retrieved_at':date(retrieved_at)}


def anchor(kind, p):
    source, entity_type = BASE[kind]
    ident = str(p['id'])
    # Supplementary facilities have namespaced source IDs. A base PeeringDB
    # facility keeps its original provider identity even if enriched elsewhere.
    if kind=='facilities' and ':' in ident:
        prefix, ident = ident.split(':',1)
        if prefix not in REGISTRY:
            raise ValueError('Unrecognized facility source namespace: '+prefix)
        source=prefix
    if not ident:
        raise ValueError('Empty source identity')
    return source, entity_type, ident


def entity_id(key):
    return 'piri-'+str(uuid.uuid5(NAMESPACE,key))


def assign(docs, meta):
    """Assign stable IDs and base provenance, preserving native lookup IDs."""
    used=set()
    for kind, doc in docs.items():
        for feature in doc['features']:
            p=feature['properties']
            source, entity_type, native=anchor(kind,p)
            key=source+':'+entity_type+':'+native
            ident=entity_id(key)
            if ident in used:
                raise ValueError('Duplicate canonical identity: '+key)
            used.add(ident)
            p['entity_id']=ident
            p['entity_key']=key
            p['entity_type']=entity_type
            p['identity_status']='source_record'
            if source=='afterfibre' and not p.get('source_route_id'):
                p['identity_status']='legacy_source_key_unverified'
            p['provenance']={'base':evidence(source,native,retrieved_at=retrieved(meta,source) if source in ('peeringdb','telegeography','afterfibre') else None)}
            if kind=='facilities':
                p.setdefault('precision','unknown')
                p.setdefault('confidence','single')
                p['geometry_basis']='reported coordinates; building identity not verified'
            elif kind=='ixps':
                p['precision']='city' if p.get('approx') else 'unknown'
                p['geometry_basis']='city proxy; not an exchange site' if p.get('approx') else 'representative listed facility; not the exchange footprint'
            elif kind=='landing':
                p['precision']='unknown'
                p['geometry_basis']='reported landing location; not necessarily a landing-station building'
            else:
                p['precision']='unknown'
                p['geometry_basis']='schematic published route; not surveyed cable alignment'
    return docs


def km(a,b):
    x,y,u,v=map(math.radians,(*a[:2],*b[:2]))
    h=math.sin((v-y)/2)**2+math.cos(y)*math.cos(v)*math.sin((u-x)/2)**2
    return 12742*math.asin(math.sqrt(min(1,max(0,h))))


def match_facilities(features):
    """Flag plausible duplicates without deleting, merging or certifying sites.

    Indexed by exact normalized name or nonempty street address/city/country,
    then require geographic or address corroboration. Nearby different names
    alone do not establish a duplicate; campus and building may differ.
    """
    names=collections.defaultdict(list)
    addresses=collections.defaultdict(list)
    for f in features:
        p=f['properties']
        n=text(p.get('name'))
        address=(text(p.get('address')),text(p.get('city')),text(p.get('country')))
        if n:
            names[n].append(f)
        if all(address):
            addresses[address].append(f)
    for f in features:
        p=f['properties']; ident=p['entity_id']; n=text(p.get('name'))
        address=(text(p.get('address')),text(p.get('city')),text(p.get('country')))
        candidates={x['properties']['entity_id']:x for x in names.get(n,[])+addresses.get(address,[]) if x['properties']['entity_id']!=ident}
        hits=[]
        for other in candidates.values():
            q=other['properties']
            if p.get('country') and q.get('country') and text(p['country'])!=text(q['country']):
                continue
            distance=km(f['geometry']['coordinates'],other['geometry']['coordinates'])
            same_name=bool(n and n==text(q.get('name')))
            same_address=all(address) and address==(text(q.get('address')),text(q.get('city')),text(q.get('country')))
            if not (same_address or (same_name and distance<=.5)):
                continue
            issues=[]
            if same_address and distance>1:
                issues.append('coordinate disagreement')
            if p.get('org') and q.get('org') and text(p['org'])!=text(q['org']):
                issues.append('operator disagreement')
            if p.get('status') not in (None,'unknown') and q.get('status') not in (None,'unknown',p['status']):
                issues.append('status disagreement')
            hits.append({'entity_id':q['entity_id'],'source_key':q['entity_key'],
                         'distance_m':round(distance*1000),'reason':'same reported address' if same_address else 'same normalized name within 500 m',
                         'issues':issues})
        if hits:
            hits.sort(key=lambda x:(x['distance_m'],x['entity_id']))
            p['duplicate_candidate_count']=len(hits)
            p['duplicate_candidates']=hits[:10]
            p['identity_status']='review'
            p['confidence']='review'
            prior=p.get('issues') or []
            if not isinstance(prior,list):prior=[str(prior)]
            p['issues']=sorted(set(str(i) for i in prior+['possible duplicate; not merged']+[i for h in hits for i in h['issues']]))
    return features
