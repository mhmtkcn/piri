import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from space_catalog import constellation
class SatelliteCategoryTests(unittest.TestCase):
    def test_names(self):
        for name,expected in [('STARLINK-1234','starlink'),('ONEWEB-0001','oneweb'),('KUIPER-1','kuiper'),('AMAZON LEO 1','kuiper'),('IRIDIUM 100','iridium'),('GLOBALSTAR M001','globalstar'),('UNKNOWN','other')]:
            self.assertEqual(constellation(name),expected)
    def test_single_control(self):
        html=(pathlib.Path(__file__).resolve().parents[1]/'index.html').read_text()
        self.assertIn('id="satellite-category"',html)
        self.assertNotIn('id="all-satellites"',html)
