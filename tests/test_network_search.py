import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from network_search import build
class NetworkSearchTests(unittest.TestCase):
    def test_minimal_index(self):
        out=build({'schema':1,'observed_at':'2026-12-13','networks':[[7195,'EdgeUno',1,'',None,[1,2],[3]]],'organizations':{'1':{'name':'EdgeUno'}}})
        self.assertEqual(out['schema'],2)
        self.assertEqual(out['asn'],[[7195,'EdgeUno']])
        self.assertEqual(out['org'],[['1','EdgeUno']])
        withaka=build({'schema':1,'networks':[[3,'Massachusetts Institute of Technology',1,'MIT','',[],[]]],'organizations':{}})
        self.assertEqual(withaka['asn'],[[3,'Massachusetts Institute of Technology','MIT']])
        self.assertNotIn('facilities',out)
