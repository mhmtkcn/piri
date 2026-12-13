#!/usr/bin/env python3
"""Manual production smoke test for static HTTP delivery; not a browser benchmark."""
import argparse,gzip,json,time,urllib.parse,urllib.request
from html.parser import HTMLParser

class Assets(HTMLParser):
    def __init__(self):
        super().__init__();self.paths=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=='script' and attrs.get('src'):self.paths.append(attrs['src'])
        if tag=='link' and attrs.get('rel')=='stylesheet' and attrs.get('href'):self.paths.append(attrs['href'])

def fetch(url):
    req=urllib.request.Request(url,headers={'Accept-Encoding':'gzip','User-Agent':'PIRI-delivery-check/1'})
    start=time.monotonic()
    with urllib.request.urlopen(req,timeout=30) as res:
        first=time.monotonic();body=res.read(20_000_001)
        if len(body)>20_000_000:raise ValueError('Response exceeds smoke-test limit')
        headers=res.headers
        enc=headers.get('Content-Encoding','identity')
        decoded=gzip.decompress(body) if enc=='gzip' else body
        return {'url':res.url,'status':res.status,'bytes':len(body),'decoded_bytes':len(decoded),
                'header_ms':round((first-start)*1000),'total_ms':round((time.monotonic()-start)*1000),
                'encoding':enc,'cache_control':headers.get('Cache-Control'),'etag':headers.get('ETag'),
                'content_type':headers.get('Content-Type')},decoded

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',default='https://piri.akcin.net/')
    parser.add_argument('--require-gzip',action='store_true')
    args=parser.parse_args()
    base=args.url.rstrip('/')+'/'
    home,body=fetch(base)
    parsed=Assets();parsed.feed(body.decode('utf-8'))
    origin=urllib.parse.urlsplit(base)
    assets=[urllib.parse.urljoin(base,p) for p in parsed.paths]
    assets=[u for u in assets if urllib.parse.urlsplit(u)[:2]==origin[:2]]
    assets += [urllib.parse.urljoin(base,'data/'+p) for p in ('facilities.geojson','cables.geojson','fibre.geojson','ixps.geojson','landing-points.geojson')]
    results=[home];failed=[]
    for url in dict.fromkeys(assets):
        result,raw=fetch(url);results.append(result)
        if result['status']!=200:failed.append(url+' status')
        if url.endswith('.geojson'):
            if json.loads(raw).get('type')!='FeatureCollection':failed.append(url+' invalid data')
        if args.require_gzip and result['decoded_bytes']>=1024 and result['encoding']!='gzip':
            failed.append(url+' no gzip')
    print(json.dumps({'assets':results,'transferred_bytes':sum(x['bytes'] for x in results),
                      'note':'One probe location, sequential requests. Not LCP, FPS or real-user metrics.'},indent=2))
    if failed:raise SystemExit('; '.join(failed))
if __name__=='__main__':main()
