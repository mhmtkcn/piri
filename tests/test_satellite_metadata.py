import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from satellite_metadata import rows,collect,model
class MetadataTests(unittest.TestCase):
    def test_tsv(self):
        raw=b'#Satcat\tType\tName\tBus\tOwner\tState\tLDate\n# Updated\n00123\tP\tStarlink 1\tStarlink V2MD\tSPX\tUS\t2024 Jan 1\n'
        cats=list(rows(raw,{'Satcat','Bus'}))
        rec=collect(cats,[{'Code':'SPX','ShortName':'SpaceX'}],{'123':'STARLINK-1'})
        self.assertEqual(rec['123']['model'],'V2 Mini Direct-to-Cell')
        self.assertEqual(rec['123']['operator'],'SpaceX')
        self.assertEqual(collect(cats,[],{'123':'STARLINK-2'}),{})
    def test_variants(self):
        self.assertEqual(model('Starlink V2MO'),'V2 Mini Optical / Optimized')
        self.assertEqual(model('Starlink V1.5'),'V1.5')
        self.assertEqual(model('unknown'),'')
