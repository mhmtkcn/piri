import os
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from public_assets import snapshot


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.top = pathlib.Path(tmp.name)
        self.src, self.dest = self.top / 'src', self.top / 'dest'
        (self.src / 'data').mkdir(parents=True)
        self.dest.mkdir()
        (self.src / 'data/a.json').write_text('a')
        self.outside = self.top / 'outside'
        self.outside.mkdir()
        (self.outside / 'secret').write_text('secret')

    def rejected(self):
        with self.assertRaisesRegex(ValueError, 'data/x'):
            snapshot(self.src, self.dest)

    def test_copies_content_and_mtime(self):
        os.utime(self.src / 'data/a.json', (1000, 1000))
        snapshot(self.src, self.dest)
        self.assertEqual((self.dest / 'data/a.json').read_text(), 'a')
        self.assertEqual((self.dest / 'data/a.json').stat().st_mtime, 1000)

    def test_symlinked_file(self):
        (self.src / 'data/x').symlink_to(self.outside / 'secret')
        self.rejected()

    def test_symlinked_directory(self):
        (self.src / 'data/x').symlink_to(self.outside, target_is_directory=True)
        self.rejected()

    def test_hard_link(self):
        os.link(self.outside / 'secret', self.src / 'data/x')
        self.rejected()

    def test_fifo(self):
        os.mkfifo(self.src / 'data/x')
        self.rejected()


if __name__ == '__main__':
    unittest.main()
