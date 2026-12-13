import pathlib,sys,unittest,json
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from cable_ownership import collect,names
class OwnershipTests(unittest.TestCase):
    def test_normalize(self):
        self.assertEqual(names('A, B, A'),['A','B'])
        self.assertEqual(names(['A','B']),['A','B'])
        self.assertEqual(names(None),[])
    def test_collect(self):
        f=[{'properties':{'id':'x','owners':'A, B','suppliers':'C'}},{'properties':{'id':'y'}}]
        self.assertEqual(collect(f,'2026-01-01'),{'x':{'owners':['A','B'],'suppliers':['C'],'observed_at':'2026-01-01'}})
    def test_seed_ids(self):
        base={f['properties']['id'] for f in json.loads((ROOT/'data/cables.geojson').read_text())['features']}
        seed=json.loads((ROOT/'data/cable-owners-curated.json').read_text())['records']
        self.assertTrue(set(seed)<=base)
        self.assertTrue(all(r['owners'] and r['reference'].startswith('https://') for r in seed.values()))
