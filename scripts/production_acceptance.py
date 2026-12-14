"""Read-only release gate for the public PIRI deployment."""
import json
import subprocess
from check_tiles_live import request
BASE='https://piri.akcin.net/'
EXPECTED='3c1814134e2000ff17c7c09311c3cfdf0a465dd4'

def get(rel,limit=64000000):
    status,headers,raw=request(BASE+rel,{'Cache-Control':'no-cache','Accept-Encoding':'identity'},limit)
    print(rel or '/', 'HTTP',status,'bytes',len(raw),flush=True)
    if status!=200 or len(raw)>limit:raise RuntimeError('Unavailable or oversized: '+rel)
    return headers,raw

def main():
    _,raw=get('build.json',65536)
    build=json.loads(raw);print('Live build:',json.dumps(build),flush=True)
    _,raw=get('health.json',65536)
    health=json.loads(raw);print('Live health:',json.dumps(health),flush=True)
    _,raw=get('data/tile-manifest.json',65536)
    m=json.loads(raw);print('Live tile revision:',m.get('revision'),flush=True)
    # Use only the fixed canonical catalog path validated against the revision.
    import re
    rev=m.get('revision')
    if not isinstance(rev,str) or not re.fullmatch('[a-f0-9]{20}',rev):raise ValueError('Invalid live revision')
    _,raw=get('data/tiled/'+rev+'/catalog.json')
    cat=json.loads(raw)
    cables=cat['cables']['features'];landings=cat['landing']['features']
    counts={'cables':len(cables),'cables_with_linked_country_codes':sum(bool(f['properties'].get('linked_landing_country_codes')) for f in cables),'landings':len(landings),'landings_with_country_code':sum(bool(f['properties'].get('country_code')) for f in landings)}
    print('Live country coverage:',json.dumps(counts),flush=True)
    _,raw=get('',1000000)
    html=raw.decode();order=0<=html.find('id="section-infrastructure"')<html.find('id="section-views"')
    print('Infrastructure first:',order,flush=True)
    problems=[]
    commit=build.get('commit') or ''
    if not re.fullmatch('[a-f0-9]{40}',commit) or subprocess.run(['git','merge-base','--is-ancestor',EXPECTED,commit],capture_output=True).returncode:
        problems.append('Expected merged release not verified in deployed build')
    if build!=health.get('build'):problems.append('Health and build identity differ')
    if not order:problems.append('Infrastructure-first menu order not deployed')
    if not cables or counts['cables_with_linked_country_codes']!=len(cables):problems.append('Incomplete cable country coverage')
    if not landings or counts['landings_with_country_code']!=len(landings):problems.append('Incomplete landing country coverage')
    print('Release gate problems:',json.dumps(problems),flush=True)
    if problems:raise SystemExit(1)

if __name__=='__main__':main()
