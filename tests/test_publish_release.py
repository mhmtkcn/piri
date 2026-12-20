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
    (root / 'data/meta.json').write_text('{}')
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
    # publish_exchange uses Linux renameat2, which does not exist on macOS; CI runs Linux.
    @unittest.skipUnless(sys.platform == 'linux', 'publish needs Linux renameat2')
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

    @unittest.skipUnless(sys.platform == 'linux', 'publish needs Linux renameat2')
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

    def test_special_mode_bits_rejected(self):
        for mode in (0o4755, 0o2755, 0o1755):
            with self.subTest(oct(mode)), tempfile.TemporaryDirectory() as d:
                top = pathlib.Path(d)
                new = stage(top / 'stage')
                (new / 'index.html').chmod(mode)
                with self.assertRaisesRegex(ValueError, 'index.html'):
                    publish(new, top / 'live', 'https://example.test', verify=lambda *args: None)
                self.assertEqual([p.name for p in top.iterdir() if p.is_dir()], ['stage'])

    def test_staged_modes_are_not_kept(self):
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            new = stage(top / 'stage')
            (new / 'index.html').chmod(0o777)
            (new / 'data').chmod(0o777)
            publish(new, top / 'live', 'https://example.test', verify=lambda *args: None)
            self.assertEqual((top / 'live/index.html').stat().st_mode & 0o7777, 0o644)
            self.assertEqual((top / 'live/data').stat().st_mode & 0o7777, 0o755)

    def test_stage_changed_after_the_checks_is_not_published(self):
        from unittest.mock import patch
        import publish_release
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            new = stage(top / 'stage')
            secret = top / 'secret'
            secret.write_text('secret')
            real = publish_release.revision
            def swap(root):
                (new / 'index.html').unlink()
                (new / 'index.html').symlink_to(secret)
                return real(root)
            with patch('publish_release.revision', side_effect=swap):
                publish(new, top / 'live', 'https://example.test', verify=lambda *args: None)
            self.assertEqual((top / 'live/index.html').read_text(), 'new')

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


class LiveVerificationTests(unittest.TestCase):
    def test_expected_build_and_tile_revision_are_checked(self):
        from unittest.mock import patch
        from publish_release import live_check
        expected = {'version': 'new', 'built_at': 'now'}
        with patch('publish_release.request', side_effect=[(200, {}, json.dumps(expected).encode()), (200, {}, b'html')]) as request, patch('publish_release.check', return_value=[]) as check:
            live_check('https://example.test', expected, 'a' * 20)
            self.assertEqual(request.call_count, 2)
            check.assert_called_once_with('https://example.test/', 'a' * 20)

    def test_wrong_build_fails_even_with_tile_fallback(self):
        from unittest.mock import patch
        from publish_release import live_check
        with patch('publish_release.request', return_value=(200, {}, b'{}')), patch('publish_release.check') as check:
            with self.assertRaisesRegex(RuntimeError, 'does not match'):
                live_check('https://example.test', {'version': 'new'}, 'a' * 20, strict=False)
            check.assert_not_called()

    def test_bad_tile_check_fails_in_strict_mode(self):
        from unittest.mock import patch
        from publish_release import live_check
        expected = {'version': 'new'}
        with patch('publish_release.request', side_effect=[(200, {}, json.dumps(expected).encode()), (200, {}, b'html')]), patch('publish_release.check', return_value=['bad range']):
            with self.assertRaisesRegex(RuntimeError, 'bad range'):
                live_check('https://example.test', expected, 'a' * 20)
