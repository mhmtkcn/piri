import json, pathlib, re, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class VersionsInStep(unittest.TestCase):
    """Search engines and LLMs read the version from these files; keep them current."""

    def setUp(self):
        self.version = (ROOT / 'VERSION').read_text().strip()

    def test_footer(self):
        self.assertIn(f'id="version">v{self.version}<', (ROOT / 'index.html').read_text())

    def test_structured_data(self):
        html = (ROOT / 'index.html').read_text()
        graph = json.loads(re.search(r'application/ld\+json">(.*?)</script>', html, re.S).group(1))['@graph']
        app = next(x for x in graph if x['@type'] == 'WebApplication')
        self.assertEqual(app['softwareVersion'], self.version)

    def test_llms_txt(self):
        self.assertIn(f'Current version: {self.version}.', (ROOT / 'llms.txt').read_text())

    def test_changelog(self):
        self.assertRegex((ROOT / 'CHANGELOG.md').read_text(), rf'## v{re.escape(self.version)} \(\d{{4}}-\d{{2}}-\d{{2}}\)')

    def test_changelog_link(self):
        html = (ROOT / 'index.html').read_text()
        url = 'https://github.com/mhmtkcn/piri/blob/main/CHANGELOG.md'
        self.assertIn(f'href="{url}"', html)
        graph = json.loads(re.search(r'application/ld\+json">(.*?)</script>', html, re.S).group(1))['@graph']
        app = next(x for x in graph if x['@type'] == 'WebApplication')
        self.assertEqual(app['releaseNotes'], url)

    def test_vendor_crawlable(self):
        self.assertNotIn('Disallow: /vendor/', (ROOT / 'robots.txt').read_text())


if __name__ == '__main__':
    unittest.main()
