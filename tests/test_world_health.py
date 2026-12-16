import datetime as dt
import json
import pathlib
import sys
import unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from world_health import inspect,probe_world
from test_sync_data import observation
UTC=dt.timezone.utc

class WorldHealthTests(unittest.TestCase):
    def test_fresh_active_and_partial(self):
        t='2026-12-13T10:00:00Z'
        now=dt.datetime(2026,12,13,11,tzinfo=UTC)
        active=inspect('world-satellites.json',observation(t,'active',100,100),now)
        self.assertEqual(active['status'],'ok')
        self.assertEqual(active['counts'],{'starlink':100,'non_starlink':100})
        self.assertEqual(inspect('world-satellites.json',observation(t),now)['status'],'partial')
        self.assertEqual(inspect('world-satellites.json',observation(t,'active',100,100),now+dt.timedelta(hours=3))['status'],'ok')
        self.assertEqual(inspect('world-satellites.json',observation(t,'active',100,100),now+dt.timedelta(hours=73))['status'],'stale')
    def test_optional_missing_and_invalid(self):
        def fetch(url,headers,limit):
            return (200,{},b'{}') if url.endswith('world-satellites.json') else (404,{},b'')
        out=probe_world('https://example.test',fetch=fetch)
        self.assertEqual(out['world-satellites.json']['status'],'invalid')
        self.assertEqual(out['world-quakes.json']['status'],'not_installed')
