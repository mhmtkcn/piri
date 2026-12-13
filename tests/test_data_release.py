import json,pathlib,sys,tempfile,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from data_release import compare,geography,build,verify,install,encoded
from canonical import SOURCES


def feature(i,kind,**props):
    return {'type':'Feature','geometry':{'type':'Point','coordinates':[1,2]},
            'properties':{'id':i,'name':'Test','entity_id':kind+str(i),**props}}


def docs(*rows):
    return {'facilities':{'features':list(rows)}}


def fixture(root):
    data=root/'data';data.mkdir(parents=True)
    for kind,name in SOURCES.items():
        f=feature(1,kind,country='US')
        if kind in ('cables','fibre'):
            f['geometry']={'type':'LineString','coordinates':[[1,2],[2,3]]}
        (data/name).write_bytes(encoded({'type':'FeatureCollection','features':[f]}))
    (data/'meta.json').write_text('{}')
    (data/'cable-owners-curated.json').write_text('{}')


class DataReleaseTests(unittest.TestCase):
    def test_history_observations_not_openings(self):
        before=docs(feature(1,'fac',status='planned'),feature(2,'fac'))
        after=docs(feature(1,'fac',status='operational'),feature(3,'fac'))
        events=compare(before,after)
        self.assertEqual([x['event'] for x in events],['observation_changed','no_longer_observed','first_seen'])
        self.assertEqual(events[0]['fields']['status']['after'],'operational')
    def test_no_retrieval_only_change(self):
        self.assertEqual(compare(docs(feature(1,'fac',observed_at='a')),docs(feature(1,'fac',observed_at='b'))),[])
    def test_unknown_country_not_guessed(self):
        report=geography(docs(feature(1,'fac',country='US'),feature(2,'fac',country='United States')))
        self.assertEqual(report['countries']['US']['facilities'],1)
        self.assertEqual(report['unknown_country']['facilities'],1)
    def test_manifest_deterministic_and_tamper_detection(self):
        with tempfile.TemporaryDirectory() as tmp:
            top=pathlib.Path(tmp);root=top/'root';fixture(root)
            a=build(root,top/'one')
            b=build(root,top/'two',top/'one')
            self.assertEqual(a,b)
            (top/'one'/'data/meta.json').write_text('{"changed":true}')
            with self.assertRaisesRegex(ValueError,'integrity'):
                verify(top/'one')
    def test_install_only_allowlisted_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            top=pathlib.Path(tmp);root=top/'root';fixture(root)
            target=top/'target';fixture(target)
            (target/'scripts').mkdir();(target/'scripts/canonical.py').touch()
            (root/'data/secret.json').write_text('private')
            build(root,top/'release')
            self.assertFalse((top/'release/data/secret.json').exists())
            install(top/'release',target)
            self.assertEqual((target/'data/meta.json').read_text(),'{}')
