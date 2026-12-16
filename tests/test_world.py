import sys,pathlib,unittest,json,tempfile
from unittest import mock
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import world_data as w
import cable_enrichment as c
class WorldTests(unittest.TestCase):
    def test_quake(self):
        r=w.quakes({'features':[{'id':'q','geometry':{'coordinates':[20,30,12]},'properties':{'mag':5.1,'time':1700000000000}}]})
        self.assertEqual(r[0]['properties']['depth_km'],12)
    def test_output_folder_keeps_the_feed_that_worked(self):
        quake={'features':[{'id':'q','geometry':{'coordinates':[20,30,12]},'properties':{'mag':5.1,'time':1700000000000}}]}
        def fetch(url):
            if 'eonet' in url:raise OSError('down')
            return quake
        with tempfile.TemporaryDirectory() as d,mock.patch.object(w,'fetch',fetch),mock.patch.object(w,'OUT',w.OUT),mock.patch.object(sys,'argv',['world_data.py','--hazards','--output',d+'/a/data']):
            with self.assertRaises(SystemExit):w.main()
            files=[p.name for p in pathlib.Path(d,'a/data').iterdir()]
            self.assertEqual(files,['world-quakes.json'])
            self.assertEqual(len(json.loads(pathlib.Path(d,'a/data/world-quakes.json').read_text())['data']['features']),1)
    def test_dateline(self):
        self.assertEqual(w.split_track([[179,0],[-179,2]]),[[[179,0],[180,1]],[[-180,1],[-179,2]]])
    def test_metadata(self):
        r=c.records('id,owners,status,length_stated_km\na,One; Two,in service,12\nb,Other,planned,20\n',{'a'})
        self.assertEqual(r['a']['owners'],['One','Two']);self.assertNotIn('status',r['a']);self.assertNotIn('b',r)
