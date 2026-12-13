#!/usr/bin/env python3
"""Fetch CC0 ownership assertions using exact Submarine Cable Map identifiers."""
import datetime as dt,json,pathlib,re,urllib.parse,urllib.request
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'data'
QUERY="""SELECT DISTINCT ?id ?c ?owner ?ownerLabel WHERE {
 ?c wdt:P13628 ?id; wdt:P127 ?owner.
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}"""
def records(doc,known,stamp):
    rows=doc['results']['bindings'];out={}
    for row in rows:
        try:
            cid=row['id']['value'];q=row['c']['value'].rsplit('/',1)[-1];owner=row['owner']['value'].rsplit('/',1)[-1];label=row['ownerLabel']['value'].strip()
        except (KeyError,AttributeError,TypeError):continue
        if cid not in known or not re.fullmatch(r'Q[0-9]+',q) or not re.fullmatch(r'Q[0-9]+',owner) or not label or label==owner:continue
        rec=out.setdefault(cid,{'owners':[],'entities':[],'observed_at':stamp,'ownership_kind':'Wikidata reported ownership (CC0)'})
        if label not in rec['owners']:rec['owners'].append(label)
        if q not in rec['entities']:rec['entities'].append(q)
    for r in out.values():r['owners'].sort();r['entities'].sort()
    return out
def main():
    known={f['properties']['id'] for f in json.loads((OUT/'cables.geojson').read_text())['features']}
    url='https://query.wikidata.org/sparql?'+urllib.parse.urlencode({'query':QUERY,'format':'json'})
    req=urllib.request.Request(url,headers={'User-Agent':'PIRI/0.6 (https://piri.akcin.net; https://github.com/mhmtkcn/piri)','Accept':'application/sparql-results+json'})
    with urllib.request.urlopen(req,timeout=75) as r:
        raw=r.read(5_000_001)
        if len(raw)>5_000_000:raise ValueError('Oversize response')
    stamp=dt.datetime.now(dt.timezone.utc).isoformat();rec=records(json.loads(raw),known,stamp)
    if not rec:raise ValueError('No matched ownership assertions; retaining previous copy')
    p=OUT/'cable-owners-wikidata.json'
    if p.exists() and len(rec)<len(json.loads(p.read_text())['records'])*.7:raise ValueError('Suspicious coverage loss')
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps({'source':'Wikidata','license':'CC0','observed_at':stamp,'records':rec},ensure_ascii=False,separators=(',',':')));tmp.replace(p)
    print(f'{len(rec)} of {len(known)} systems matched by exact identifier')
if __name__=='__main__':main()
