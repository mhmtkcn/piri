import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from entity_identity import assign,match_facilities,evidence,entity_id
from canonical import facilities,cable_metadata
from build_tiles import compact


def fac(i,name='DC One',xy=None,**props):
    return {'type':'Feature','geometry':{'type':'Point','coordinates':xy or [1,2]},
            'properties':{'id':i,'name':name,'country':'US',**props}}


def docs(*fs):
    return {'facilities':{'features':list(fs)}}


class EntityTests(unittest.TestCase):
    def test_stable_identity_despite_changes(self):
        a,b=fac(1),fac(1,'New name',[2,3],status='planned')
        assign(docs(a),{});assign(docs(b),{})
        self.assertEqual(a['properties']['entity_id'],b['properties']['entity_id'])
        self.assertEqual(a['properties']['entity_id'],entity_id('peeringdb:facility:1'))
        # The compact catalog leaves the ID out (the browser never reads it); detail records and canonical files keep it.
        self.assertNotIn('entity_id',compact(a,'facilities',0)['properties'])

    def test_namespace_and_native_ids(self):
        a,b=fac(1),fac('operator:1')
        assign(docs(a,b),{})
        self.assertNotEqual(a['properties']['entity_id'],b['properties']['entity_id'])
        self.assertEqual(a['properties']['id'],1)
        self.assertEqual(b['properties']['id'],'operator:1')
        with self.assertRaisesRegex(ValueError,'Duplicate'):
            assign(docs(fac(1),fac('1')),{})

    def test_candidate_only_no_silent_merge(self):
        a,b,c=fac(1),fac('osm:node/1','DC-One',[1.001,2]),fac(2,'Other DC',[1.001,2])
        assign(docs(a,b,c),{})
        rows=match_facilities([a,b,c])
        self.assertEqual(len(rows),3)
        self.assertEqual(a['properties']['duplicate_candidate_count'],1)
        self.assertEqual(a['properties']['confidence'],'review')
        self.assertNotIn('duplicate_candidates',c['properties'])

    def test_address_conflict_and_far_same_name(self):
        a,b,c=fac(1,address='12 Main St',city='Miami'),fac(2,'Different',[2,3],address='12 Main St',city='Miami'),fac(3,'DC One',[5,5])
        assign(docs(a,b,c),{})
        match_facilities([a,b,c])
        self.assertEqual(a['properties']['duplicate_candidate_count'],1)
        self.assertIn('coordinate disagreement',a['properties']['issues'])
        self.assertNotIn('duplicate_candidates',c['properties'])

    def test_stale_source_date_unknown_and_coordinates_unverified(self):
        a=fac(1)
        assign(docs(a),{'updated':'2026-12-13','stale':['PeeringDB']})
        p=a['properties']
        self.assertIsNone(p['provenance']['base']['retrieved_at'])
        self.assertEqual(p['precision'],'unknown')
        self.assertIsNone(p['provenance']['base']['observed_at'])

    def test_evidence_precision_not_transferred_across_locations(self):
        a=fac(1)
        facilities([a],{'records':[{'id':'peeringdb:1','source':'peeringdb','name':'DC One',
                                    'precision':'building','coordinates':[10,20]}]})
        self.assertEqual(a['properties']['precision'],'unknown')
        self.assertIn('coordinate precision not transferable',a['properties']['issues'])

    def test_cable_evidence_preserves_retrieval_vs_observation(self):
        a=fac('a')
        cable_metadata([a],{}, {}, {}, {'records':{'a':{'owners':['X'],'observed_at':'2026-12-13T00:00:00Z','entities':['Q1']}}})
        origin=a['properties']['field_provenance']['owners']
        self.assertEqual(origin['source'],'wikidata')
        self.assertIsNone(origin['observed_at'])
        self.assertIsNotNone(origin['retrieved_at'])
        self.assertEqual(evidence('osm','1')['family'],evidence('pnnl','2')['family'])
