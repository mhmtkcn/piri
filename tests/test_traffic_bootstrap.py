import datetime as dt,pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from traffic_bootstrap import samples,grid_cell
class TrafficTests(unittest.TestCase):
    def test_grid(self):
        self.assertEqual(grid_cell(-80.2,25.5),(-81,25))
        self.assertIsNone(grid_cell(180,0))
        self.assertIsNone(grid_cell(None,1))
    def test_one_minute_observations_and_day_bounds(self):
        day=dt.date(2026,1,1);base=dt.datetime(2026,1,1,tzinfo=dt.timezone.utc).timestamp()
        doc={'timestamp':base,'trace':[[0,25.5,-80.2],[20,25.6,-80.3],[60,26.1,-80.2],[-1,0,0],[86400,0,0]]}
        self.assertEqual(samples(doc,day),{(-81,25):1,(-81,26):1})
