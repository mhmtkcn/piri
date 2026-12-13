import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from world_imagery import good
class V06Tests(unittest.TestCase):
    def test_tiles(self):
        self.assertFalse(good(b'<html>'+b'x'*200,'jpeg'))
        self.assertTrue(good(b'RIFF0000WEBP'+b'x'*200,'webp'))
    def test_default_overlays(self):
        html=(pathlib.Path(__file__).resolve().parents[1]/'index.html').read_text()
        import re
        self.assertFalse(re.search(r'data-hazard="[^"]+"[^>]*checked',html))
        self.assertFalse(re.search(r'id="(?:satellites|all-satellites|air-traffic|ship-traffic)"[^>]*checked',html))
