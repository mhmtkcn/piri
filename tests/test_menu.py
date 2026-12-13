import pathlib,unittest,re
from html.parser import HTMLParser
ROOT=pathlib.Path(__file__).resolve().parents[1]
class IDs(HTMLParser):
    def __init__(self):super().__init__();self.ids=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
class MenuTests(unittest.TestCase):
    def test_unique_ids_and_sections(self):
        html=(ROOT/'index.html').read_text();p=IDs();p.feed(html)
        self.assertEqual(len(p.ids),len(set(p.ids)))
        for name in ('views','infrastructure','hazards','satellites','traffic','status','cables','facilities'):
            self.assertIn('section-'+name,p.ids)
        self.assertLess(html.index('id="q"'),html.index('id="section-views"'))
        self.assertLess(html.index('id="detail"'),html.index('id="section-cables"'))
    def test_optional_layers_off(self):
        html=(ROOT/'index.html').read_text()
        self.assertFalse(re.search(r'(?:data-hazard="[^"]+"|id="(?:satellites|air-traffic|ship-traffic)")\s+checked',html))
    def test_menu_assets(self):
        for script in ('public_assets.py','performance.py'):
            self.assertIn("'js/menu.js'",(ROOT/'scripts'/script).read_text())
