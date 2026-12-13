import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from publish_release import publish, retain_tiles, LAYERS, GRACE_SECONDS
from public_assets import REQUIRED


def stage(root, version='new'):
    root.mkdir()
    for rel in REQUIRED:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(version)
    (root / 'build.json').write_text(json.dumps({'version': version, 'built_at': 'now'}))
    return root


def tiles(root, rev):
    prefix = 'data/tiled/' + rev + '/'
    for name in ['catalog.json', *[k + '.pmtiles' for k in LAYERS], 'details/cables/0.json']:
        p = root / prefix / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(rev)
    (root / 'data/tile-manifest.json').write_text(json.dumps({
        'schema': 1, 'revision': rev, 'catalog': '/' + prefix + 'catalog.json',
        'layers': {k: '/' + prefix + k + '.pmtiles' for k in LAYERS}}))


class PublishTests(unittest.TestCase):
    def test_replace_and_keep_previous_tile_urls(self):
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            old, new = stage(top / 'live', 'old'), stage(top / 'stage')
            tiles(old, 'a' * 20)
            tiles(new, 'b' * 20)
            (old / 'data/tiled' / ('a' * 20) / 'private.json').write_text('private')
            def verify(url, expected, rev, strict):
                self.assertEqual((old / 'index.html').read_text(), 'new')
                self.assertEqual(rev, 'b' * 20)
                self.assertTrue((old / 'data/tiled' / ('a' * 20) / 'cables.pmtiles').is_file())
                self.assertFalse((old / 'data/tiled' / ('a' * 20) / 'private.json').exists())
            publish(new, old, 'https://example.test', verify=verify)
            self.assertEqual((old / 'index.html').read_text(), 'new')

    def test_live_failure_rolls_back(self):
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            old, new = stage(top / 'live', 'old'), stage(top / 'stage')
            def fail(*args):
                self.assertEqual((old / 'index.html').read_text(), 'new')
                raise RuntimeError('probe failed')
            with self.assertRaisesRegex(RuntimeError, 'probe failed'):
                publish(new, old, 'https://example.test', verify=fail)
            self.assertEqual((old / 'index.html').read_text(), 'old')
            self.assertFalse(list(top.glob('.live-release-*')))

    def test_initial_failure_restores_absence(self):
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            new = stage(top / 'stage')
            def fail(*args):
                raise RuntimeError('probe failed')
            with self.assertRaises(RuntimeError):
                publish(new, top / 'live', 'https://example.test', verify=fail)
            self.assertFalse((top / 'live').exists())

    def test_reject_incomplete_stage(self):
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            old, new = stage(top / 'live', 'old'), stage(top / 'stage')
            (new / 'index.html').unlink()
            with self.assertRaisesRegex(ValueError, 'Incomplete'):
                publish(new, old, 'https://example.test', verify=lambda *args: None)
            self.assertEqual((old / 'index.html').read_text(), 'old')

    def test_grace_and_bounded_retention(self):
        import os
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            old, new = stage(top / 'live', 'old'), stage(top / 'stage')
            now = 1_000_000
            for i, age in enumerate([GRACE_SECONDS + 100, GRACE_SECONDS + 200, 30, 60]):
                rev = str(i) * 20
                tiles(old, rev)
                os.utime(old / 'data/tiled' / rev, (now - age, now - age))
            tiles(old, 'a' * 20)
            os.utime(old / 'data/tiled' / ('a' * 20), (0, 0))
            tiles(new, 'b' * 20)
            retain_tiles(old, new, now=now)
            self.assertEqual({p.name for p in (new / 'data/tiled').iterdir()},
                             {c * 20 for c in '23ab'})
