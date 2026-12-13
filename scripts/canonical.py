#!/usr/bin/env python3
"""Resolve authorized infrastructure observations once, before static delivery."""
import json
import math
import pathlib
import os
import tempfile
from entity_identity import assign, match_facilities, evidence, km, PRECISION

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCES = {'cables':'cables.geojson','landing':'landing-points.geojson',
           'facilities':'facilities.geojson','ixps':'ixps.geojson','fibre':'fibre.geojson'}
SUPPLEMENTS = ('facility-evidence.json','cable-enrichment.json','cable-owners-curated.json',
               'cable-ownership.json','cable-owners-wikidata.json')


def items(value):
    if not value:
        return []
    if isinstance(value, list):
        return [str(x) for x in value]
    if isinstance(value, str):
        try:
            decoded = json.loads(value)
            if isinstance(decoded, list):
                return [str(x) for x in decoded]
        except ValueError:
            pass
        return [x.strip() for x in value.split(',') if x.strip()]
    return [str(value)]


def position(p):
    return (isinstance(p, list) and len(p) >= 2
            and all(type(x) in (int, float) and math.isfinite(x) for x in p)
            and abs(p[0]) <= 180 and abs(p[1]) <= 90)


def facilities(features, doc):
    base = {str(f['properties']['id']): f for f in features}
    for r in doc.get('records', []):
        if not isinstance(r, dict) or not r.get('id') or not r.get('name'):
            continue
        ident = str(r['id'])
        metadata = {k:r[k] for k in ('status','kind','precision','confidence','issues',
                    'mw','mw_basis','source','source_url','observed_at','address') if r.get(k) is not None}
        metadata['reported_confidence'] = metadata.pop('confidence', 'single')
        metadata['confidence'] = 'review' if metadata['reported_confidence'] in ('review','corroborated') else 'single'
        if metadata.get('precision') not in PRECISION:
            metadata['precision'] = 'unknown'
        source = r.get('source') or ident.split(':',1)[0]
        metadata['facility_evidence'] = evidence(source, ident, reference=r.get('source_url'), observed_at=r.get('observed_at'))
        for k,v in {'status':'unknown','kind':'unknown','precision':'unknown','confidence':'single'}.items():
            metadata.setdefault(k,v)
        source_id = ident.removeprefix('peeringdb:')
        if r.get('source') == 'peeringdb' and source_id in base:
            target=base[source_id]
            coords=r.get('coordinates')
            # Precision describes the geometry actually published, not a different observation.
            if metadata.get('precision') in ('building','site','address') and (not position(coords) or km(coords,target['geometry']['coordinates'])>.025):
                metadata['precision']='unknown'
                metadata['confidence']='review'
                metadata['issues']=list(metadata.get('issues') or [])+['coordinate precision not transferable']
            target['properties'].update(metadata)
            continue
        coords = r.get('coordinates')
        if not position(coords) or len(coords) != 2 or r.get('precision') in ('city','region'):
            continue
        if ident in base:
            raise ValueError('Duplicate facility evidence ID: ' + ident)
        feature = {'type':'Feature','geometry':{'type':'Point','coordinates':coords},
                   'properties':{'id':ident,'name':str(r['name']),'org':r.get('operator') or '',
                    'city':r.get('city') or '', 'country':r.get('country') or '',
                    'nets':0,'ixs':0,'carriers':0,**metadata}}
        base[ident] = feature
        features.append(feature)
    return features


def cable_metadata(features, enrichment, curated, ownership, wiki):
    maps = [x.get('records', {}) for x in (enrichment, curated, ownership, wiki)]
    fields = ('owners','suppliers','countries','rfs','rfs_year','length','notes','url','status','landing_names')
    for f in features:
        p = f['properties']
        extra, manual, current, community = (m.get(str(p['id']), {}) or {} for m in maps)
        sources={}
        base=evidence('telegeography',p['id'])
        extra_e=evidence('cable_research',p['id'],observed_at=enrichment.get('as_of'))
        manual_e=evidence('operator',p['id'],reference=manual.get('reference'),observed_at=manual.get('evidence_date'))
        current_e=evidence('telegeography',p['id'],retrieved_at=current.get('observed_at'))
        wiki_e=evidence('wikidata',p['id'],reference='https://www.wikidata.org/wiki/'+community['entities'][0] if community.get('entities') and isinstance(community['entities'][0],str) and community['entities'][0].startswith('Q') else None,retrieved_at=community.get('observed_at'))
        for k in fields:
            if p.get(k) in (None, '', 'unknown', []) and extra.get(k) is not None:
                p[k] = extra[k]
                sources[k]=extra_e
            elif p.get(k) not in (None,'','unknown',[]):
                sources[k]=base
        if items(current.get('owners')):
            sources['owners']=current_e
            p.update(owners=current['owners'], ownership_date=current.get('observed_at'),
                     ownership_kind='Reported in weekly catalog')
        elif items(p.get('owners')):
            p['ownership_kind'] = 'Reported in stored metadata'
        elif items(manual.get('owners')):
            sources['owners']=manual_e
            p.update(owners=manual['owners'], ownership_date=manual.get('evidence_date'),
                     ownership_kind=manual.get('evidence_type'),
                     ownership_note=manual.get('ownership_note') or 'Reported at disclosure; current legal ownership not independently verified.')
        elif items(community.get('owners')):
            sources['owners']=wiki_e
            p.update(owners=community['owners'], ownership_date=community.get('observed_at'),
                     ownership_kind='Wikidata reported ownership',
                     ownership_note='Community-maintained ownership assertions; may be incomplete or historical. Date is retrieval, not legal verification.')
        for record, origin in ((manual,manual_e),(current,current_e)):
            if not items(p.get('suppliers')) and record.get('suppliers'):
                p['suppliers'] = record['suppliers']
                sources['suppliers']=origin
        p['field_provenance']=sources
    return features


def load(root):
    data = root / 'data'
    def optional(name):
        p = data / name
        if not p.exists():
            return {}
        doc = json.loads(p.read_text())
        if not isinstance(doc, dict):
            raise ValueError('Invalid supplement: ' + name)
        return doc
    docs = {k:json.loads((data / filename).read_text()) for k,filename in SOURCES.items()}
    docs['facilities']['features'] = facilities(docs['facilities']['features'], optional(SUPPLEMENTS[0]))
    docs['cables']['features'] = cable_metadata(docs['cables']['features'],
                                               *(optional(n) for n in SUPPLEMENTS[1:]))
    from snapshot_validation import validate_snapshot, validate_links
    for doc in docs.values():
        if doc.get('type') != 'FeatureCollection':
            raise ValueError('Invalid FeatureCollection')
        validate_snapshot(doc['features'], [])
    validate_links(docs['ixps']['features'], docs['facilities']['features'], 'facs')
    validate_links(docs['cables']['features'], docs['landing']['features'], 'landing_ids')
    assign(docs,optional('meta.json'))
    for f in docs['facilities']['features']:
        p=f['properties']
        if p.get('facility_evidence'):
            p['provenance']['facility_evidence']=p['facility_evidence']
    for f in docs['cables']['features']:
        p=f['properties']
        for field, origin in p.get('field_provenance',{}).items():
            if origin['source']=='telegeography' and not origin['retrieved_at']:
                origin['retrieved_at']=p['provenance']['base']['retrieved_at']
    match_facilities(docs['facilities']['features'])
    return docs


def write(root, docs=None):
    docs = load(root) if docs is None else docs
    dest = root / 'data/canonical'
    dest.mkdir(exist_ok=True)
    for kind, filename in SOURCES.items():
        raw = json.dumps(docs[kind], ensure_ascii=False, separators=(',', ':'), allow_nan=False)
        target = dest / filename
        with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=dest, delete=False) as f:
            f.write(raw)
        os.replace(f.name, target)
        target.chmod(0o644)
    return docs


if __name__ == '__main__':
    write(ROOT)
