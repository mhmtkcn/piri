#!/usr/bin/env python3
"""Resolve authorized infrastructure observations once, before static delivery."""
import json
import math
import pathlib
import os
import tempfile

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
                    'mw','mw_basis','source','source_url','observed_at') if r.get(k) is not None}
        for k,v in {'status':'unknown','kind':'unknown','precision':'unknown','confidence':'single'}.items():
            metadata.setdefault(k,v)
        source_id = ident.removeprefix('peeringdb:')
        if r.get('source') == 'peeringdb' and source_id in base:
            base[source_id]['properties'].update(metadata)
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
        for k in fields:
            if p.get(k) in (None, '', 'unknown', []) and extra.get(k) is not None:
                p[k] = extra[k]
        if items(current.get('owners')):
            p.update(owners=current['owners'], ownership_date=current.get('observed_at'),
                     ownership_kind='Reported in weekly catalog')
        elif items(p.get('owners')):
            p['ownership_kind'] = 'Reported in stored metadata'
        elif items(manual.get('owners')):
            p.update(owners=manual['owners'], ownership_date=manual.get('evidence_date'),
                     ownership_kind=manual.get('evidence_type'),
                     ownership_note=manual.get('ownership_note') or 'Reported at disclosure; current legal ownership not independently verified.')
        elif items(community.get('owners')):
            p.update(owners=community['owners'], ownership_date=community.get('observed_at'),
                     ownership_kind='Wikidata reported ownership',
                     ownership_note='Community-maintained ownership assertions; may be incomplete or historical. Date is retrieval, not legal verification.')
        for record in (manual, current):
            if not items(p.get('suppliers')) and record.get('suppliers'):
                p['suppliers'] = record['suppliers']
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
