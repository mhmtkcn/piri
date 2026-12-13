import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from network_catalog import assemble, mask_catalog_names
class NetworkTests(unittest.TestCase):
    def test_id_joins_and_deduplication(self):
        d=assemble([{'id':5,'asn':7195,'name':'Example','org_id':9}],[{'id':9,'name':'Org'}],[{'id':10,'name':'Facility','org_id':9,'country':'BR'}],[{'id':20,'name':'IX','org_id':8,'country':'BR'}],[{'id':30,'ix_id':20}],[{'net_id':5,'fac_id':10},{'net_id':5,'fac_id':10},{'net_id':5,'fac_id':999}],[{'net_id':5,'ixlan_id':30},{'net_id':5,'ixlan_id':30},{'net_id':5,'ixlan_id':20}])
        self.assertEqual(d['networks'][0],[7195,'Example',9,'','',[10],[20]])
        self.assertEqual(d['counts']['network_exchange'],1)
        self.assertEqual(d['counts']['network_facility'],1)
        self.assertEqual(d['facilities'][10][1],9)

    def test_name_mask_preserves_topology(self):
        d=assemble([{'id':5,'asn':232,'name':'Example','aka':'Alias','org_id':44506}],[{'id':44506,'name':'Example organization'}],[{'id':10,'name':'Facility','org_id':44506}],[],[],[{'net_id':5,'fac_id':10}],[])
        self.assertEqual(d['organizations'][44506]['name'],'Name withheld')
        self.assertEqual(d['networks'][0],[232,'AS232',44506,'','',[10],[]])
        self.assertEqual(d['counts']['network_facility'],1)
        self.assertEqual(mask_catalog_names(d),d)
