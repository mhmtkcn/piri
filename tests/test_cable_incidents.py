import copy,datetime as dt,json,pathlib,sys,tempfile,unittest
from unittest import mock
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
import cable_incidents as ci
T=dt.datetime(2027,1,2,tzinfo=dt.timezone.utc)
CABLES={'alpha':{'type':'Feature','properties':{'id':'alpha','landing_ids':'tanshui-taiwan,perth-wa-australia'},'geometry':{'type':'MultiLineString','coordinates':[[[0,0],[10,0]],[[50,0],[51,0]]]}}}
LANDINGS={'tanshui-taiwan':{'properties':{'name':'Tanshui, Taiwan'},'geometry':{'coordinates':[121.46,25.18]}}}
BASE={'slug':'2026-10-alpha','title':'Alpha cut','status':'REPAIR_PLANNED','verification':'CONFIRMED','cables':[{'slug':'alpha'}],'detectedAt':'2026-10-01T00:00:00.000Z','lastUpdatedAt':'2026-12-30T00:00:00.000Z',
      'currentEtr':{'etrEnd':'2027-02-28T00:00:00.000Z','precision':'DAY'},'publicSummary':'  Cut   at sea. ','citationCount':2,'location':{'coordinates':[114.27,21.24],'accuracyMeters':20000,'label':'109 km out'}}
def one(**k):
    r=copy.deepcopy(BASE);r.update(k);return ci.convert(r,CABLES,T,LANDINGS)
class Incidents(unittest.TestCase):
    def test_keeps_the_facts_the_map_needs(self):
        x=one()
        self.assertEqual((x['state'],x['cables'],x['at'],x['located'],x['radius_m'],x['etr_to'],x['summary']),('planned',['alpha'],[114.27,21.24],True,20000,'2027-02-28','Cut at sea.'))
        self.assertEqual(x['url'],'https://submarinecablestatus.com/incidents/2026-10-alpha')
    def test_unconfirmed_is_never_shown_as_confirmed(self):
        self.assertEqual(one(verification='SUSPECTED',status='CONFIRMED_FAULT')['state'],'reported')
        self.assertIsNone(one(verification='OBSERVED'));self.assertIsNone(one(status='CLOSED'))
    def test_unknown_open_status_stays_visible(self):self.assertEqual(one(status='SOMETHING_NEW')['state'],'damaged')
    def test_repaired_cables_drop_off_after_sixty_days(self):
        self.assertEqual(one(status='RESTORED',restoredAt='2026-12-20T00:00:00Z')['state'],'fixed')
        self.assertIsNone(one(status='RESTORED',restoredAt='2026-10-20T00:00:00Z'));self.assertIsNone(one(status='RESTORED'))
    def test_missing_position_is_never_invented(self):
        x=one(location=None,title='Cut near Tamsui, Taiwan')
        self.assertEqual((x['located'],x['near'],x['at']),(False,'Tanshui, Taiwan',[121.46,25.18]))
        x=one(location=None);self.assertEqual((x['located'],x['at']),(False,[5,0]));self.assertNotIn('near',x);self.assertNotIn('radius_m',x)
    def test_bad_records(self):
        self.assertIsNone(one(cables=[{'slug':'unknown'}]))
        self.assertFalse(one(location={'coordinates':[999,0]})['located'])
        with self.assertRaises(ValueError):one(slug='../evil')
        with self.assertRaises(ValueError):ci.build([],CABLES,T)
    def test_most_serious_first(self):
        rows=[dict(BASE),dict(BASE,slug='b',status='CONFIRMED_FAULT')]
        self.assertEqual([x['state'] for x in ci.build(rows,CABLES,T)],['damaged','planned'])
    def test_failed_fetch_keeps_the_last_good_file(self):
        with tempfile.TemporaryDirectory() as d:
            out=pathlib.Path(d)/'x.json';out.write_text('{"keep":1}')
            with mock.patch.object(ci,'fetch',side_effect=OSError('down')),mock.patch.object(sys,'argv',['x','--output',str(out)]),self.assertRaises(OSError):ci.main()
            self.assertEqual(out.read_text(),'{"keep":1}')
    def test_pages_are_followed(self):
        pages=[{'data':[1],'meta':{'nextCursor':'a/b'}},{'data':[2],'meta':{'nextCursor':None}}]
        with mock.patch.object(ci,'fetch',side_effect=pages) as f:self.assertEqual(ci.records(),[1,2])
        self.assertTrue(f.call_args[0][0].endswith('?cursor=a%2Fb'))
    def test_shipped_snapshot(self):
        doc=json.loads((ROOT/'data/cable-incidents.json').read_text());ids={f['properties']['id'] for f in json.loads((ROOT/'data/cables.geojson').read_text())['features']}
        self.assertEqual((doc['schema'],doc['license'],doc['credit_url']),(1,'CC BY 4.0','https://submarinecablestatus.com'))
        for x in doc['incidents']:self.assertTrue(set(x['cables'])<=ids)
if __name__=='__main__':unittest.main()
