import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from wikidata_owners import records
class TestWikidata(unittest.TestCase):
    def test_exact_id(self):
        def row(i,q,o,label):
            return {k:{'value':v} for k,v in dict(id=i,c='http://www.wikidata.org/entity/'+q,owner='http://www.wikidata.org/entity/'+o,ownerLabel=label).items()}
        doc={'results':{'bindings':[row('exact','Q1','Q2','Owner'),row('exact','Q1','Q2','Owner'),row('other','Q3','Q4','Wrong')]}}
        self.assertEqual(records(doc,{'exact'},'stamp')['exact']['owners'],['Owner'])
        self.assertNotIn('other',records(doc,{'exact'},'stamp'))
