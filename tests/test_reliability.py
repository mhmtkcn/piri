import datetime as dt
import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from canonical import facilities,cable_metadata
from snapshot_validation import validate_snapshot,validate_links
from health import source_state


def feature(id, country='US'):
    return {'type':'Feature','geometry':{'type':'Point','coordinates':[1,2]},
            'properties':{'id':id,'name':'Test','country':country}}


class ReliabilityTests(unittest.TestCase):
    def test_duplicate_and_invalid_geometry(self):
        with self.assertRaisesRegex(ValueError,'Duplicate'):
            validate_snapshot([feature(1),feature('1')],[])
        f=feature(1);f['geometry']['coordinates']=[181,0]
        with self.assertRaisesRegex(ValueError,'coordinate'):
            validate_snapshot([f],[])

    def test_region_and_broken_link(self):
        old=[feature(i) for i in range(12)]
        with self.assertRaisesRegex(ValueError,'Regional'):
            validate_snapshot([feature(i,'BR') for i in range(12)],old)
        f=feature(1);f['properties']['facs']='2'
        with self.assertRaisesRegex(ValueError,'Broken'):
            validate_links([f],[feature(1)],'facs')

    def test_enrichment_exact_match_and_new_facility(self):
        rows=facilities([feature(1)],{'records':[
            {'id':'peeringdb:1','name':'Test','source':'peeringdb','kind':'cloud'},
            {'id':'operator:a','name':'AI campus','kind':'ai','coordinates':[5,6]},
            {'id':'operator:b','name':'City only','precision':'city','coordinates':[7,8]}]})
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]['properties']['kind'],'cloud')
        self.assertEqual(rows[1]['properties']['kind'],'ai')

    def test_cable_precedence(self):
        rows=[feature('a')]
        cable_metadata(rows,{}, {'records':{'a':{'owners':['operator']}}},
                       {'records':{'a':{'owners':['current']}}}, {})
        self.assertEqual(rows[0]['properties']['owners'],['current'])

    def test_freshness(self):
        now=dt.datetime(2026,12,13,tzinfo=dt.timezone.utc)
        self.assertEqual(source_state(None,24,now)['status'],'unknown')
        self.assertEqual(source_state('2026-12-10T00:00:00Z',24,now)['status'],'stale')
        self.assertEqual(source_state('2026-12-13T00:00:00Z',24,now)['status'],'ok')
