import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from network_catalog import assemble
class NetworkTests(unittest.TestCase):
    def test_id_joins_and_deduplication(self):
        d=assemble([{'id':5,'asn':7195,'name':'Example','org_id':9}],[{'id':9,'name':'Org'}],[{'id':10,'name':'Facility','org_id':9,'country':'BR'}],[{'id':20,'name':'IX','org_id':8,'country':'BR'}],[{'id':30,'ix_id':20}],[{'net_id':5,'fac_id':10},{'net_id':5,'fac_id':10},{'net_id':5,'fac_id':999}],[{'net_id':5,'ixlan_id':30},{'net_id':5,'ixlan_id':30},{'net_id':5,'ixlan_id':20}])
        self.assertEqual(d['networks'][0],[7195,'Example',9,'','',[10],[20]])
        self.assertEqual(d['counts']['network_exchange'],1)
        self.assertEqual(d['counts']['network_facility'],1)
        self.assertEqual(d['facilities'][10][1],9)
