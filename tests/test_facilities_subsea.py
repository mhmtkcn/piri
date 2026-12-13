import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import facilities as f,subsea as s
class FacilityTests(unittest.TestCase):
    def row(self,source,**overrides):
        return f.canonical(dict(id='1',name='Test DC',address='123 Test Street',city='Test City',country='US',latitude=30,longitude=-80,precision='site',**overrides),source)
    def test_independent_candidate(self):
        r=f.reconcile([self.row('osm'),self.row('operator')]);self.assertEqual(r[0]['confidence'],'corroborated');self.assertEqual(len(r),2)
    def test_dependent_sources(self):
        self.assertEqual(f.reconcile([self.row('osm'),self.row('pnnl')])[0]['confidence'],'single')
    def test_conflict(self):
        self.assertEqual(f.reconcile([self.row('osm',status='planned'),self.row('operator',status='operational')])[0]['confidence'],'review')
    def test_coordinate_validation(self):
        self.assertIsNone(f.coords({'latitude':0,'longitude':0}));self.assertIsNone(f.coords({'latitude':91,'longitude':0}))
    def test_unknown_is_not_operating(self):
        self.assertEqual(self.row('peeringdb')['status'],'unknown')
    def test_no_merge(self):
        self.assertEqual(len(f.reconcile([self.row('osm'),self.row('operator')])),2)
class CableTests(unittest.TestCase):
    def test_planned_not_construction(self):
        self.assertEqual(s.normalize({'id':'a','is_planned':True,'rfs_year':2000})['status'],'planned')
    def test_override_requires_evidence(self):
        with self.assertRaises(ValueError):s.normalize({'id':'a'},{'status':'construction'})
        self.assertEqual(s.normalize({'id':'a'},{'status':'construction','source':'operator announcement','observed_at':'2026-12-12'})['status'],'construction')
    def test_owner_names(self):
        self.assertEqual(s.normalize({'id':'a','owners':['One','Two','One']})['owners'],['One','Two'])
if __name__=='__main__':unittest.main()
