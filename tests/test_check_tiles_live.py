import http.server, json, pathlib, sys, threading, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import check_tiles_live  # noqa: E402

REV = 'a' * 20
KEYS = check_tiles_live.KEYS
HEADER = b'PMTiles\x03' + bytes(119) + b'rest-of-archive'


class Site(http.server.BaseHTTPRequestHandler):
    """A tiny stand-in for the deployed site; class attributes switch on failure modes."""
    files = {}
    honour_ranges = True
    archive_encoding = None

    def log_message(self, *args):
        pass

    def do_GET(self):
        body = self.files.get(self.path.split('?')[0])
        if body is None:
            self.send_response(404); self.send_header('Content-Length', '0'); self.end_headers(); return
        rng = self.headers.get('Range')
        if self.path.endswith('.pmtiles') and rng and self.honour_ranges:
            start, end = map(int, rng.split('=')[1].split('-'))
            chunk = body[start:end + 1]
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {start}-{end}/{len(body)}')
        else:
            chunk = body
            self.send_response(200)
        if self.path.endswith('.pmtiles') and self.archive_encoding:
            self.send_header('Content-Encoding', self.archive_encoding)
        self.send_header('Content-Length', str(len(chunk)))
        self.end_headers()
        self.wfile.write(chunk)


def site_files():
    prefix = f'/data/tiled/{REV}/'
    manifest = {'schema': 1, 'revision': REV, 'catalog': prefix + 'catalog.json',
                'layers': {k: prefix + k + '.pmtiles' for k in KEYS}}
    files = {'/data/tile-manifest.json': json.dumps(manifest).encode(),
             prefix + 'catalog.json': json.dumps({k: {'type': 'FeatureCollection', 'features': []} for k in KEYS}).encode(),
             '/vendor/pmtiles/pmtiles.js': b'// pmtiles'}
    for k in KEYS:
        files[prefix + k + '.pmtiles'] = HEADER
    return files


class CheckTilesLive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f'http://127.0.0.1:{cls.server.server_address[1]}/'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        Site.files = site_files(); Site.honour_ranges = True; Site.archive_encoding = None

    def test_healthy_site_passes(self):
        self.assertEqual(check_tiles_live.check(self.base), [])
        self.assertEqual(check_tiles_live.check(self.base, expect=REV), [])

    def test_missing_manifest_is_reported(self):
        del Site.files['/data/tile-manifest.json']
        self.assertEqual(check_tiles_live.check(self.base), ['tile-manifest.json returned HTTP 404'])

    def test_missing_library_is_reported(self):
        del Site.files['/vendor/pmtiles/pmtiles.js']
        self.assertIn('vendor/pmtiles/pmtiles.js returned HTTP 404', check_tiles_live.check(self.base))

    def test_server_ignoring_ranges_is_reported(self):
        Site.honour_ranges = False
        problems = check_tiles_live.check(self.base)
        self.assertEqual(len(problems), len(KEYS))
        self.assertTrue(all('expected HTTP 206' in p for p in problems))

    def test_compressed_archives_are_reported(self):
        Site.archive_encoding = 'gzip'
        self.assertTrue(any('must not be compressed' in p for p in check_tiles_live.check(self.base)))

    def test_stale_revision_is_reported(self):
        problems = check_tiles_live.check(self.base, expect='b' * 20)
        self.assertTrue(any('differs from this checkout' in p for p in problems))


class Unreachable(unittest.TestCase):
    def test_unreachable_site_fails_with_a_message(self):
        import subprocess
        out = subprocess.run([sys.executable, str(ROOT / 'scripts' / 'check_tiles_live.py'), '--url', 'http://127.0.0.1:9/'],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(out.returncode, 1)
        self.assertIn('could not reach the site', out.stderr)
        self.assertNotIn('Traceback', out.stderr)


class DeployScript(unittest.TestCase):
    def test_deploy_runs_the_live_check(self):
        script = (ROOT / 'scripts' / 'deploy.sh').read_text()
        self.assertIn('scripts/publish_release.py', script)
        self.assertIn('scripts/verify_tiles.py', script)
        self.assertIn('PIRI_TILES_STRICT', script)
        self.assertLess(script.index('scripts/verify_tiles.py'), script.index('scripts/publish_release.py'))


class MenuShowsNoDeliveryJargon(unittest.TestCase):
    def test_no_delivery_mode_text_in_menu(self):
        self.assertNotIn('delivery-mode', (ROOT / 'index.html').read_text())
        self.assertNotIn('GeoJSON compatibility mode', (ROOT / 'js' / 'app.js').read_text())


if __name__ == '__main__':
    unittest.main()
