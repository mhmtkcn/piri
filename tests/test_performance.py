import gzip,pathlib,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import performance as p

class PerformanceTests(unittest.TestCase):
    def test_gzip_roundtrip_deterministic(self):
        raw=b'{"coordinate":[1,2]}'*500
        self.assertEqual(gzip.decompress(p.compressed(raw)),raw)
        self.assertEqual(p.compressed(raw),p.compressed(raw))
    def test_budget(self):
        self.assertTrue(p.within_budget({'raw':1,'gzip':1,'raw_limit':2,'gzip_limit':2}))
        self.assertFalse(p.within_budget({'raw':3,'gzip':1,'raw_limit':2,'gzip_limit':2}))
    def test_allowlist_and_stale_sidecar(self):
        with tempfile.TemporaryDirectory() as d:
            root=pathlib.Path(d);(root/'data').mkdir();(root/'js').mkdir()
            (root/'index.html').write_text('a'*5000)
            (root/'js/app.js').write_text('b'*5000)
            (root/'data/private.json').write_text('secret'*1000)
            self.assertEqual(p.sidecars(root),1)
            self.assertFalse((root/'index.html.gz').exists())
            self.assertFalse((root/'data/private.json.gz').exists())
            self.assertEqual(gzip.decompress((root/'js/app.js.gz').read_bytes()),b'b'*5000)
            (root/'js/app.js').unlink()
            p.sidecars(root)
            self.assertFalse((root/'js/app.js.gz').exists())
    def test_current_startup_inventory(self):
        result=p.inventory(ROOT)
        self.assertGreater(result['raw'],0)
        self.assertLess(result['gzip'],result['raw'])
