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
        report=geography(docs(feature(1,'fac',country='US'),feature(2,'fac',country='United States'),feature(3,'fac',country='Unknown place')))
        self.assertEqual(report['countries']['US']['facilities'],2)
        self.assertEqual(report['unknown_country']['facilities'],1)
        self.assertEqual(report['unrecognized_labels']['facilities']['Unknown place'],1)
    def test_explicit_fibre_and_landing_names(self):
        report=geography({'fibre':{'features':[feature(1,'fibre',country='Ghana'),feature(2,'fibre',country='Ivory Coast')]},'landing':{'features':[feature(1,'landing',name='Muanda, Congo, Dem. Rep.'),feature(2,'landing',name='North Salina, Bonaire, Sint Eustatius and Saba'),feature(3,'landing',name='Unmapped city'),feature(4,'landing',name='Town, CA, United States')]}})
        for code,kind in [('GH','fibre'),('CI','fibre'),('CD','landing'),('BQ','landing'),('US','landing')]:self.assertEqual(report['countries'][code][kind],1)
        self.assertEqual(report['unknown_country']['landing'],1)
    def test_cable_country_joins_exact_landing_ids(self):
        from country_codes import annotate_countries
        rows={'landing':{'features':[feature('a','landing',name='Muanda, Congo, Dem. Rep.'),feature('b','landing',name='Accra, Ghana')]},'cables':{'features':[feature(1,'cable',countries=['Brazil'],landing_ids='a,b,a,missing'),feature(2,'cable',name='Ghana cable without evidence')]}}
        annotate_countries(rows)
        p=rows['cables']['features'][0]['properties']
        self.assertEqual(p['countries'],['Brazil'])
        self.assertEqual(p['reported_country_codes'],['BR'])
        self.assertEqual(p['linked_landing_country_codes'],['CD','GH'])
        self.assertEqual(p['landing_country_codes'],['BR','CD','GH'])
        report=geography(rows)
        for code in ('BR','CD','GH'):self.assertEqual(report['countries'][code]['cables'],1)
        self.assertEqual(report['unknown_country']['cables'],1)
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


    def test_snapshot_identity_and_path_allowlist(self):
        with tempfile.TemporaryDirectory() as tmp:
            top=pathlib.Path(tmp);root=top/'root';fixture(root)
            bundle=top/'release';build(root,bundle)
            manifest=json.loads((bundle/'manifest.json').read_text())
            manifest['snapshot_revision']='0'*64
            (bundle/'manifest.json').write_bytes(encoded(manifest))
            with self.assertRaisesRegex(ValueError,'snapshot identity'):
                verify(bundle)

    def test_selected_source_preserves_unselected_stale_flags(self):
        from unittest.mock import patch
        import fetch_data
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp);fixture(root)
            (root/'data/meta.json').write_text(json.dumps({'last_success':{'PeeringDB':'2026-01-01','TeleGeography':'2026-01-02','AfTerFibre':'2026-01-03'},'stale':['TeleGeography']}))
            row=feature(1,'fac',country='US')
            with patch.object(fetch_data,'OUT',root/'data'),patch.object(sys,'argv',['fetch_data.py','--source','PeeringDB']),patch.object(fetch_data,'peeringdb',return_value=([row],[row])),patch.object(fetch_data,'telegeography') as cable,patch.object(fetch_data,'afterfibre') as fibre:
                fetch_data.main()
                cable.assert_not_called();fibre.assert_not_called()
            meta=json.loads((root/'data/meta.json').read_text())
            self.assertEqual(meta['last_success']['TeleGeography'],'2026-01-02')
            self.assertIn('TeleGeography',meta['stale'])
            self.assertEqual(meta['attempted_sources'],['PeeringDB'])


class CacheTests(unittest.TestCase):
    def test_policy(self):
        from check_cache_policy import cache_issues
        self.assertEqual(cache_issues('immutable','public, max-age=31536000, immutable'),[])
        self.assertTrue(cache_issues('immutable','public, max-age=60'))
        self.assertTrue(cache_issues('mutable','public, max-age=31536000, immutable'))
        self.assertEqual(cache_issues('mutable','no-cache'),[])
        self.assertEqual(cache_issues('mutable','max-age=60, must-revalidate'),[])
