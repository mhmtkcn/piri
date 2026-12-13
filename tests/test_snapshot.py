import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from fetch_data import validate_snapshot
def feature(i):
    return {"type":"Feature","properties":{"id":i},"geometry":{"type":"Point","coordinates":[0,0]}}
class SnapshotTests(unittest.TestCase):
    def test_empty_rejected(self):
        with self.assertRaises(ValueError):validate_snapshot([], [feature(1)])
    def test_truncation_rejected(self):
        with self.assertRaises(ValueError):validate_snapshot([feature(1)], [feature(i) for i in range(10)])
    def test_valid_kept(self):
        f=[feature(i) for i in range(8)]
        self.assertEqual(validate_snapshot(f,[feature(i) for i in range(10)]),f)
    def test_bad_feature(self):
        with self.assertRaises(ValueError):validate_snapshot([{}],[])
