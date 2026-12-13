#!/usr/bin/env python3
"""Generate name/ASN-only lookup independently of the full topology graph."""
import argparse,json,pathlib,unicodedata
from canonical import ROOT
from data_release import write,encoded


def norm(v):
    return ''.join(c for c in unicodedata.normalize('NFKD',str(v or '')) if not unicodedata.combining(c)).lower().strip()


def build(doc):
    if doc.get('schema')!=1:
        raise ValueError('Invalid network catalog schema')
    # Each name is stored once; the browser derives labels and normalized search
    # text (js/search-engine.js expand), keeping this far smaller than the catalog.
    asn=[[a,name,aka] if aka else [a,name] for a,name,org,aka,kind,fac,ix in doc['networks']]
    org=[[str(key),o['name']] for key,o in doc['organizations'].items()]
    return {'schema':2,'observed_at':doc.get('observed_at'),'asn':asn,'org':org}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=pathlib.Path,default=ROOT)
    root=p.parse_args().root;src=root/'data/network-catalog.json';dest=root/'data/network-search.json'
    if not src.is_file():
        dest.unlink(missing_ok=True);return
    write(dest,encoded(build(json.loads(src.read_text()))))


if __name__=='__main__':
    main()
