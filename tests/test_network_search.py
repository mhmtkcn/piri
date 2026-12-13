import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from network_search import build
class NetworkSearchTests(unittest.TestCase):
    def test_minimal_index(self):
        out=build({'schema':1,'observed_at':'2026-12-13','networks':[[7195,'EdgeUno',1,'',None,[1,2],[3]]],'organizations':{'1':{'name':'EdgeUno'}}})
        self.assertEqual(out['rows'][0],['asn','7195','AS7195 · EdgeUno','edgeuno','edgeuno'])
        self.assertEqual(out['rows'][1][0],'org')
        self.assertNotIn('facilities',out)
