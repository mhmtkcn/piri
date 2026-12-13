import pathlib,sys,unittest,tempfile,json
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from build_tiles import compact,rendered,bounds,verify_archive,evidence_facilities
class TileTests(unittest.TestCase):
    def test_compact_line(self):
        f={'geometry':{'type':'MultiLineString','coordinates':[[[1,2],[3,4],[2,3]]]},'properties':{'id':'a','name':'A','notes':'long','owners':['B'],'color':'#abc'}}
        c=compact(f,'cables',2)
        self.assertEqual(c['geometry']['coordinates'],[[1,2],[3,4]])
        self.assertEqual(c['properties']['_detail'],2)
        self.assertNotIn('notes',c['properties'])
        self.assertEqual(rendered(f,'cables')['properties'],{'id':'a','name':'A','color':'#abc'})
    def test_header_rejects_invalid(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/'bad.pmtiles';p.write_bytes(b'bad')
            with self.assertRaises(ValueError):verify_archive(p)
    def test_point_keeps_coordinates(self):
        f={'geometry':{'type':'Point','coordinates':[1,2]},'properties':{'id':12,'name':'A','org':'X','website':'https://example.com'}}
        self.assertEqual(compact(f,'facilities',0)['geometry'],f['geometry'])
        self.assertEqual(compact(f,'facilities',0)['properties']['id'],12)

    def test_antimeridian_and_global_bounds(self):
        g={'type':'MultiLineString','coordinates':[[[170,10],[180,12]],[[-180,12],[-165,14]]]}
        self.assertEqual(bounds(g),[[170,10],[195,14]])
        f={'geometry':g,'properties':{'id':'pacific','name':'Pacific'}}
        self.assertEqual(compact(f,'cables',0)['properties']['_bounds'],[[170,10],[195,14]])
        self.assertEqual(bounds({'type':'LineString','coordinates':[[-180,0],[-90,0],[0,0],[90,0],[180,0]]}),[[-180,0],[180,0]])
        self.assertEqual(bounds({'type':'LineString','coordinates':[[170,0],[-170,0]]}),[[170,0],[190,0]])
