#!/usr/bin/env python3
"""Public PeeringDB topology: exact IDs, deduplicated relationships, no contacts or IPs."""
import collections,datetime as dt,json,os,pathlib,time,urllib.parse
from fetch_data import get,PDB,OUT

def pages(tag,fields,status='ok'):
    seen=set();offset=0
    for _ in range(400):
        query=urllib.parse.urlencode({'status':status,'depth':0,'fields':fields,'limit':5000,'skip':offset})
        time.sleep(2.2)
        rows=get(f'{PDB}/{tag}?{query}')['data']
        if not isinstance(rows,list):raise ValueError('Invalid '+tag+' response')
        if not rows:return
        for r in rows:
            ident=r.get('id')
            if not isinstance(ident,int) or ident in seen:raise ValueError('Duplicate or invalid ID in '+tag)
            seen.add(ident);yield r
        offset+=len(rows)
    raise ValueError('Pagination safety limit: '+tag)

# Selected labels are withheld by editorial policy; topology and IDs stay intact.
NAME_MASK_ORG_IDS = frozenset({44506})

def mask_catalog_names(doc):
    for ident in NAME_MASK_ORG_IDS:
        item=doc['organizations'].get(ident, doc['organizations'].get(str(ident)))
        if item is not None:item['name']='Name withheld'
    for row in doc['networks']:
        if row[2] in NAME_MASK_ORG_IDS:
            row[1]='AS'+str(row[0]);row[3]=''
    return doc

def assemble(nets,orgs,facs,ixs,ixlans,netfacs,netixlans):
    org={r['id']:{'name':r.get('name') or str(r['id'])} for r in orgs}
    fac={r['id']:[r.get('name') or str(r['id']),r.get('org_id'),r.get('city') or '',r.get('country') or ''] for r in facs}
    ix={r['id']:[r.get('name') or str(r['id']),r.get('org_id'),r.get('city') or '',r.get('country') or ''] for r in ixs}
    lan={r['id']:r['ix_id'] for r in ixlans if r.get('ix_id') in ix}
    networks={r['id']:{'asn':r['asn'],'name':r.get('name') or 'AS'+str(r['asn']),'org':r.get('org_id'),'aka':r.get('aka') or '', 'type':r.get('info_type') or '', 'fac':set(),'ix':set()} for r in nets if isinstance(r.get('asn'),int) and 0<r['asn']<=4294967295}
    for r in netfacs:
        n=networks.get(r.get('net_id'));fid=r.get('fac_id')
        if n is not None and fid in fac:n['fac'].add(fid)
    for r in netixlans:
        n=networks.get(r.get('net_id'));iid=lan.get(r.get('ixlan_id'))
        if n is not None and iid is not None:n['ix'].add(iid)
    if len({n['asn'] for n in networks.values()})!=len(networks):raise ValueError('Duplicate ASN')
    rows=[]
    for n in sorted(networks.values(),key=lambda n:n['asn']):
        rows.append([n['asn'],n['name'],n['org'],n['aka'],n['type'],sorted(n['fac']),sorted(n['ix'])])
    return mask_catalog_names({'schema':1,'organizations':org,'facilities':fac,'exchanges':ix,'networks':rows,
            'counts':{'networks':len(rows),'organizations':len(org),'facilities':len(fac),'exchanges':len(ix),
            'network_facility':sum(len(r[5]) for r in rows),'network_exchange':sum(len(r[6]) for r in rows)}})
def validate(doc,previous=None):
    for k,minimum in {'networks':1000,'organizations':1000,'facilities':1000,'exchanges':100,'network_facility':1000,'network_exchange':1000}.items():
        n=doc['counts'][k]
        if n<minimum or previous and n<previous['counts'].get(k,0)*.7:raise ValueError('Suspicious coverage loss: '+k)
    return doc
def main():
    # Use provider-recommended bulk, paced queries; only explicitly public fields.
    # No points of contact, email addresses, connection IPs or credentials.
    doc=assemble(pages('net','id,asn,name,org_id,aka,info_type'),pages('org','id,name'),
                 pages('fac','id,name,org_id,city,country'),pages('ix','id,name,org_id,city,country'),
                 pages('ixlan','id,ix_id'),pages('netfac','id,net_id,fac_id'),
                 pages('netixlan','id,net_id,ixlan_id'))
    p=OUT/'network-catalog.json'
    validate(doc,json.loads(p.read_text()) if p.exists() else None)
    doc.update(source='PeeringDB',observed_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
               semantics='Reported public network presence and listed operational exchange connections; not traffic paths, contracts or verified ownership. Selected network and organization names are withheld.')
    tmp=p.with_suffix('.tmp');tmp.write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'),allow_nan=False));tmp.replace(p)
    print('Published network catalog:',doc['counts'])
if __name__=='__main__':main()
