import datetime as dt
import gzip
import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from observation_delivery import validate,prefer,retain_observations,check_freshness
from sync_data import prepare,publish,code_signature,CORE_REQUIRED
from canonical import SOURCES
from data_release import encoded
from test_publish_release import stage

UTC=dt.timezone.utc
OLD='2026-01-01T00:00:00+00:00'
NEW='2026-01-01T02:00:00+00:00'


def observation(stamp,group='legacy',n=1,other=0):
    rows=[]
    for i in range(n+other):
        rows.append({'type':'Feature','geometry':{'type':'Point','coordinates':[1,2]},
                     'properties':{'event_id':str(i+1),'name':('STARLINK-' if i<n else 'ONEWEB-')+str(i),'altitude_km':500}})
    return encoded({'generated_at':stamp,'catalog_group':group,'data':{'type':'FeatureCollection','features':rows}})


def file(root,name,raw):
    p=root/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw);return p


class ObservationTests(unittest.TestCase):
    def test_broad_catalog_protected(self):
        name='world-satellites.json'
        active=validate(name,observation(OLD,'active',100,100))
        partial=validate(name,observation(NEW))
        self.assertFalse(prefer(name,partial,active))
        with self.assertRaisesRegex(ValueError,'broad coverage'):
            validate(name,observation(NEW,'active',100,0))
    def test_full_deployment_keeps_newer_snapshot_and_gzip(self):
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);a=top/'old';b=top/'new'
            rel='data/world-satellites.json'
            raw=observation(NEW,'active',100,100)
            file(a,rel,raw);file(b,rel,observation(OLD))
            retain_observations(a,b)
            self.assertEqual((b/rel).read_bytes(),raw)
            self.assertEqual(gzip.decompress((b/(rel+'.gz')).read_bytes()),raw)
    def test_future_and_bad_coordinates(self):
        with self.assertRaisesRegex(ValueError,'Future'):
            validate('world-satellites.json',observation('2099-01-01T00:00:00Z'))
        doc=json.loads(observation(OLD));doc['data']['features'][0]['geometry']['coordinates']=[181,0]
        with self.assertRaisesRegex(ValueError,'geometry'):
            validate('world-satellites.json',encoded(doc))


class DataOnlyTests(unittest.TestCase):
    # Publishing exchanges the live root with Linux renameat2, which macOS lacks; CI runs Linux.
    @unittest.skipUnless(sys.platform == 'linux', 'publish needs Linux renameat2')
    def test_world_preserves_build_and_rolls_back(self):
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);live=stage(top/'live','old')
            source=top/'source';rel='data/world-satellites.json'
            file(live,rel,observation(OLD));file(source,rel,observation(NEW,'active',100,100))
            out=top/'prepared';self.assertTrue(prepare('world',out,live,source=source))
            before=(live/'build.json').read_bytes()
            live.chmod(0o755)
            def fail(candidate,url,changed,group):
                self.assertEqual((candidate/rel).read_bytes(),(source/rel).read_bytes())
                self.assertEqual((candidate/'build.json').read_bytes(),before)
                raise RuntimeError('failed HTTP')
            with self.assertRaisesRegex(RuntimeError,'failed HTTP'):
                publish(out,live,'http://example.test',verify=fail)
            self.assertEqual((live/rel).read_bytes(),observation(OLD))
            self.assertTrue(publish(out,live,'http://example.test',verify=lambda *a:None))
            self.assertEqual((live/rel).read_bytes(),(source/rel).read_bytes())
            self.assertEqual((live/'build.json').read_bytes(),before)
            self.assertEqual(live.stat().st_mode & 0o777,0o755)
            self.assertFalse(publish(out,live,'http://example.test',verify=lambda *a:None))
    def test_tampered_plan_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);live=stage(top/'live');source=top/'source';out=top/'prepared'
            rel='data/world-satellites.json';file(source,rel,observation(NEW))
            prepare('world',out,live,source=source)
            file(out,rel,observation(OLD))
            with self.assertRaisesRegex(ValueError,'SHA-256'):
                publish(out,live,'http://example.test',verify=lambda *a:None)
    @unittest.skipUnless(sys.platform == 'linux', 'publish needs Linux renameat2')
    def test_file_swapped_after_validation_is_not_published(self):
        import sync_data
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);live=stage(top/'live','old');source=top/'source';out=top/'prepared'
            rel='data/world-satellites.json'
            file(live,rel,observation(OLD));file(source,rel,observation(NEW))
            secret=file(top,'secret',b'secret')
            prepare('world',out,live,source=source)
            real=sync_data.prefer
            def swap(*args):
                (out/rel).unlink();(out/rel).symlink_to(secret)
                return real(*args)
            with patch('sync_data.prefer',side_effect=swap):
                publish(out,live,'http://example.test',verify=lambda *a:None)
            self.assertEqual((live/rel).read_bytes(),observation(NEW))
            self.assertFalse(list(top.glob('.live-*-*')))
    def test_older_core_data_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);a=top/'new';b=top/'old'
            file(a,'data/meta.json',encoded({'last_success':{'PeeringDB':OLD}}))
            file(b,'data/meta.json',encoded({'last_success':{'PeeringDB':NEW}}))
            with self.assertRaisesRegex(ValueError,'PeeringDB'):
                check_freshness('core',a,b)
    @unittest.skipUnless(sys.platform == 'linux', 'publish needs Linux renameat2')
    def test_core_data_only_without_tiles(self):
        with tempfile.TemporaryDirectory() as d:
            top=pathlib.Path(d);live=stage(top/'live');source=top/'source';out=top/'prepared'
            for kind,name in SOURCES.items():
                f={'type':'Feature','geometry':{'type':'Point','coordinates':[1,2]},'properties':{'id':1,'name':'Test','country':'US'}}
                doc=encoded({'type':'FeatureCollection','features':[f]})
                file(live,'data/'+name,doc);file(source,'data/'+name,doc)
            for root in (live,source):
                file(root,'data/cable-owners-curated.json',b'{}')
            file(live,'data/meta.json',encoded({'updated':OLD}))
            file(source,'data/meta.json',encoded({'updated':NEW}))
            before=(live/'build.json').read_bytes()
            self.assertTrue(prepare('core',out,live,root=live,source=source))
            self.assertTrue(publish(out,live,'http://example.test',verify=lambda *a:None))
            self.assertEqual((live/'build.json').read_bytes(),before)
            self.assertTrue((live/'data/dataset-manifest.json').is_file())
            self.assertTrue((live/'data/canonical/facilities.geojson').is_file())
            self.assertFalse(prepare('core',top/'again',live,root=live,source=source))


class CableIncidentDelivery(unittest.TestCase):
    NAME='cable-incidents.json'
    def doc(self,stamp='2027-01-02T12:00:00Z',**change):
        row={'id':'a-1','state':'damaged','title':'Cut','cables':['alpha'],'since':'2026-12-01T00:00:00Z','updated':'2026-12-02T00:00:00Z','summary':'','place':'','at':[1,2],'url':'https://submarinecablestatus.com/incidents/a-1'}
        row.update(change)
        return json.dumps({'schema':1,'checked_at':stamp,'license':'CC BY 4.0','incidents':[row]}).encode()
    def check(self,raw):
        import datetime as dt
        return validate(self.NAME,raw,dt.datetime(2027,1,3,tzinfo=dt.timezone.utc))
    def test_newest_check_wins(self):
        old,new=self.check(self.doc()),self.check(self.doc('2027-01-02T12:30:00Z'))
        self.assertTrue(prefer(self.NAME,new,old));self.assertFalse(prefer(self.NAME,old,new));self.assertFalse(prefer(self.NAME,old,old))
    def test_bad_records_are_refused(self):
        for bad in ({'url':'https://evil.example/incidents/a-1'},{'state':'boom'},{'at':[999,0]},{'at':None},{'cables':[]},{'id':'../x'},{'title':None},{'since':'yesterday'}):
            with self.subTest(bad),self.assertRaises((ValueError,TypeError)):self.check(self.doc(**bad))
        with self.assertRaises(ValueError):self.check(self.doc('2027-02-02T12:00:00Z'))
    def test_shipped_file_is_accepted(self):
        import pathlib
        validate(self.NAME,(pathlib.Path(__file__).resolve().parents[1]/'data'/self.NAME).read_bytes())


