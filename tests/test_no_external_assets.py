"""Pages load scripts and styles only from this site.

The production Content Security Policy allows script-src and style-src 'self',
and the vendored libraries are audited by .github/workflows/security.yml.
A CDN link would bypass both, so no page may load code from another host.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXTERNAL = re.compile(r'<(?:script[^>]*\ssrc|link[^>]*rel=["\']?stylesheet[^>]*\shref)=["\']?(?:https?:)?//', re.I)


class NoExternalAssets(unittest.TestCase):
    def test_pages_use_local_scripts_and_styles(self):
        pages = [p for p in ROOT.rglob('*.html') if not any(part in {'node_modules', 'data', '.git'} for part in p.parts)]
        self.assertTrue(pages)
        offenders = [str(p.relative_to(ROOT)) for p in pages if EXTERNAL.search(p.read_text(errors='ignore'))]
        self.assertEqual(offenders, [], 'pages loading scripts or styles from another host')

    def test_vendored_maplibre_matches_version_file(self):
        declared = (ROOT / 'vendor/maplibre-gl/VERSION').read_text().strip()
        bundle = (ROOT / 'vendor/maplibre-gl/maplibre-gl.js').read_text(errors='ignore')
        found = re.search(r'var i="(\d+\.\d+\.\d+)"', bundle)
        self.assertIsNotNone(found)
        self.assertEqual(found.group(1), declared)


if __name__ == '__main__':
    unittest.main()
