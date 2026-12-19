#!/usr/bin/env python3
"""Publish a complete static release with a Linux atomic directory exchange.

Run as the web-root owner. No web-server config changes are necessary. The old
root stays intact until live checks pass. Unsupported filesystems fail closed.
"""
import argparse
import ctypes
import errno
import fcntl
import json
import os
import pathlib
import re
import shutil
import signal
import sys
import tempfile
import time

from check_tiles_live import check, request
from public_assets import safe, snapshot, REQUIRED
from observation_delivery import retain_observations, check_freshness

REV = re.compile(r'[a-f0-9]{20}')
LAYERS = ('cables', 'landing', 'facilities', 'ixps', 'fibre')
TILE_FILE = re.compile(r'(?:catalog\.json(?:\.gz)?|(?:cables|landing|facilities|ixps|fibre)\.pmtiles|details/(?:cables|landing|facilities|ixps|fibre)/[0-9]+\.json(?:\.gz)?)')
GRACE_SECONDS = 48 * 3600


def revision(root):
    path = root / 'data/tile-manifest.json'
    if not path.exists():
        return None
    if not safe(root, 'data/tile-manifest.json'):
        raise ValueError('Unsafe tile manifest')
    doc = json.loads(path.read_text())
    rev = doc.get('revision')
    if not isinstance(rev, str) or not REV.fullmatch(rev):
        raise ValueError('Invalid tile revision')
    prefix = '/data/tiled/' + rev + '/'
    if (doc.get('schema') != 1 or doc.get('catalog') != prefix + 'catalog.json'
            or doc.get('layers') != {k: prefix + k + '.pmtiles' for k in LAYERS}):
        raise ValueError('Invalid tile manifest paths')
    return rev


def retain_tiles(old, new, now=None):
    """Keep the previous two revisions and all revisions superseded in 48h.

    Copy only public archive/catalog/detail paths, never arbitrary old assets.
    The directory mtime records when a current revision was superseded.
    """
    now = time.time() if now is None else now
    old_root = old / 'data/tiled'
    if not old_root.is_dir() or old_root.is_symlink() or (old / 'data').is_symlink():
        return
    current, previous = revision(new), revision(old)
    candidates = [p for p in old_root.iterdir()
                  if REV.fullmatch(p.name) and p.is_dir() and not p.is_symlink()
                  and p.name != current]
    def stamp(p):
        return now if p.name == previous else p.stat().st_mtime
    candidates.sort(key=stamp, reverse=True)
    for i, src in enumerate(candidates):
        if i >= 2 and now - stamp(src) > GRACE_SECONDS:
            continue
        prefix = 'data/tiled/' + src.name + '/'
        required = ['catalog.json', *[k + '.pmtiles' for k in LAYERS]]
        if not all(safe(old, prefix + name) for name in required):
            continue
        dest = new / prefix
        dest.mkdir(parents=True, exist_ok=False)
        for p in src.rglob('*'):
            rel = p.relative_to(src).as_posix()
            if TILE_FILE.fullmatch(rel) and safe(old, prefix + rel):
                target = dest / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(p, target)
        os.utime(dest, (stamp(src), stamp(src)))


def exchange(a, b):
    """Linux renameat2(RENAME_EXCHANGE): both paths stay visible atomically."""
    libc = ctypes.CDLL(None, use_errno=True)
    rename = getattr(libc, 'renameat2', None)
    if rename is None:
        raise OSError(errno.ENOSYS, 'renameat2 unavailable; live root unchanged')
    rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    if rename(-100, os.fsencode(a), -100, os.fsencode(b), 2) != 0:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def live_check(url, expected, rev, strict=True):
    base = url.rstrip('/') + '/'
    status, _, body = request(base + 'build.json', {'Cache-Control': 'no-cache'}, limit=65536)
    if status != 200 or json.loads(body) != expected:
        raise RuntimeError('Live build.json does not match the staged release')
    status, _, _ = request(base, {'Cache-Control': 'no-cache'}, limit=65536)
    if status != 200:
        raise RuntimeError('Live atlas returned HTTP ' + str(status))
    if rev:
        try:
            problems = check(base, rev)
        except OSError as exc:
            problems = [str(exc)]
        if problems:
            message = 'Live tile check failed: ' + '; '.join(problems)
            if strict:
                raise RuntimeError(message)
            print('Warning: ' + message, file=sys.stderr)


def publish(stage, live, url, strict=True, verify=live_check):
    stage, live = pathlib.Path(stage).resolve(), pathlib.Path(live).absolute()
    if stage == live or stage.is_relative_to(live) or live.is_relative_to(stage):
        raise ValueError('Stage and live root must be separate')
    live.parent.mkdir(parents=True, exist_ok=True)
    lock = live.parent / ('.' + live.name + '-publish.lock')
    with lock.open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        if live.is_symlink() or (live.exists() and not live.is_dir()):
            raise ValueError('Live root must be a real directory or absent')
        candidate = pathlib.Path(tempfile.mkdtemp(prefix='.' + live.name + '-release-', dir=live.parent))
        had_live = live.exists()
        old_identity = (live.stat().st_dev, live.stat().st_ino) if had_live else None
        verified = False
        preserve = False
        try:
            # The stage belongs to an unprivileged user who can still change it, so
            # every check below reads the private copy that gets published.
            snapshot(stage, candidate)
            if not all(safe(candidate, rel) for rel in (*REQUIRED, 'build.json')):
                raise ValueError('Incomplete staged release')
            expected = json.loads((candidate / 'build.json').read_text())
            if not isinstance(expected, dict) or not expected.get('built_at') or not expected.get('version'):
                raise ValueError('Invalid build metadata')
            rev = revision(candidate)
            candidate.chmod(0o755)
            if had_live:
                # Do not replace independently published newer infrastructure or topology.
                check_freshness('core',candidate,live)
                check_freshness('network',candidate,live)
                retain_tiles(live, candidate)
                retain_observations(live, candidate)
                exchange(candidate, live)
            else:
                candidate.rename(live)
            verify(url, expected, rev, strict)
            verified = True
            print('Published verified release to ' + str(live))
        finally:
            # Determine whether activation happened using directory identities,
            # even if an interrupt arrived immediately after the exchange.
            if not verified:
                try:
                    if had_live and candidate.exists():
                        info = candidate.stat()
                        if (info.st_dev, info.st_ino) == old_identity:
                            exchange(candidate, live)
                            print('Live verification failed; previous state restored', file=sys.stderr)
                    elif not had_live and not candidate.exists() and live.exists():
                        live.rename(candidate)
                        print('Live verification failed; previous state restored', file=sys.stderr)
                except BaseException:
                    preserve = True
                    print('ROLLBACK FAILED; inspect release directories at ' + str(live.parent), file=sys.stderr)
                    raise
            if candidate.exists() and not preserve:
                shutil.rmtree(candidate)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', type=pathlib.Path)
    parser.add_argument('--live', type=pathlib.Path, default=pathlib.Path('/var/www/piri'))
    parser.add_argument('--url', default='https://piri.akcin.net/')
    parser.add_argument('--allow-tile-fallback', action='store_true')
    args = parser.parse_args()
    def terminate(signum, frame):
        raise KeyboardInterrupt('Deployment interrupted')
    signal.signal(signal.SIGTERM, terminate)
    publish(args.stage, args.live, args.url, not args.allow_tile_fallback)


if __name__ == '__main__':
    main()
