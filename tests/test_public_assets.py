import pathlib,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from public_assets import candidates,tile_path,stage,REQUIRED
class PublicAssetTests(unittest.TestCase):
    def test_tiles(self):
        self.assertTrue(tile_path('data/terrain/3/4/7.webp'))
        self.assertTrue(tile_path('data/earth/0/0/0.jpeg'))
        self.assertFalse(tile_path('data/earth/1/9/0.jpeg'))
        self.assertFalse(tile_path('data/terrain/3/4/private.json'))
    def test_reject_private(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            (root/'data').mkdir()
            for n in ('world-events.json','secret.json','cables.geojson.gz'):
                (root/'data'/n).write_text('test')
            (root/'data'/'facility-evidence.json').symlink_to(root/'data'/'secret.json')
            self.assertEqual(candidates(root),['data/cables.geojson.gz','data/world-events.json'])
    def test_stage_only_known_assets(self):
        with tempfile.TemporaryDirectory() as tmp:
            top=pathlib.Path(tmp);root=top/'source';dest=top/'stage';root.mkdir()
            for rel in REQUIRED:
                p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('public')
            (root/'data'/'raw-dump.json').write_text('private')
            stage(root,dest)
            self.assertFalse((dest/'data'/'raw-dump.json').exists())
            self.assertTrue((dest/'data'/'cables.geojson').exists())
