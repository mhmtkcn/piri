import json, pathlib, tempfile, unittest, sys
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import extend

class Layers(unittest.TestCase):
    def test_coordinates(self):
        self.assertTrue(extend.validpoint([180,-90])); self.assertFalse(extend.validpoint([181,0])); self.assertFalse(extend.validpoint([float('nan'),0])); self.assertFalse(extend.validpoint(None))
    def test_geojson(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/'roots.json'; p.write_text(json.dumps(extend.fc([extend.point('r','Test point',[1,2],source='fixture',observed_at='2026-01-01')]))); self.assertEqual(len(extend.imported(p,'roots')),1)
            p.write_text(json.dumps(extend.fc([extend.point('r','Bad',[181,2],source='fixture',observed_at='2026-01-01')]))); self.assertRaises(ValueError,extend.imported,p,'roots')
    def test_latency(self):
        ps=[extend.point(1,'Probe',[1,2])]
        with patch.object(extend,'fetch',return_value={'1':[{'prb_id':1,'avg':25,'timestamp':10}], '2':[{'prb_id':2,'avg':50}]}):
            self.assertEqual(extend.latency(100,ps)[0]['properties']['rtt_ms'],25)
    def test_bgp(self):
        with patch.object(extend,'stat',return_value={'neighbours':[{'asn':456},{'asn':456},{'asn':789}]}), patch.object(extend,'presence',return_value=[({'asn':456,'name':'Test ASN'},{'id':1,'name':'Test facility'},[1,2])]):
            fs,m=extend.bgp(123); self.assertEqual(m['observed_neighbors'],2); self.assertEqual(fs[0]['properties']['relationship'],'Observed neighboring ASN')
    def test_rpki(self):
        with patch.object(extend,'stat',return_value={'status':'valid'}),patch.object(extend,'presence',return_value=[]):
            fs,m=extend.rpki(123,'192.0.2.0/24'); self.assertEqual(m['validation'],'valid'); self.assertEqual(fs,[])
    def test_probes(self):
        with patch.object(extend,'fetch',return_value={'results':[{'id':1,'is_public':True,'geometry':{'coordinates':[1,2]}},{'id':2,'is_public':False,'geometry':{'coordinates':[2,3]}}],'next':None}): self.assertEqual(len(extend.probes()),1)
    def test_outages(self):
        with patch.object(extend,'fetch',return_value={'data':[{'entity':{'code':'US'},'score':7}]}):
            fs,m=extend.outages({'US':('United States',[1,2])}); self.assertEqual(m['mapped_events'],1); self.assertEqual(fs[0]['properties']['score'],7)
    def test_lines(self):
        self.assertTrue(extend.lines({'type':'MultiLineString','coordinates':[[[1,2],[2,3]]]})); self.assertFalse(extend.lines({'type':'LineString','coordinates':[[1,2]]}))
if __name__=='__main__': unittest.main()
