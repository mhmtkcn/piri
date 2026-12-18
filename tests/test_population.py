import importlib.util,io,json,math,pathlib,re,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import population
from public_assets import candidates,population_release

HAVE_BUILD_DEPS=all(importlib.util.find_spec(m) for m in ('numpy','rasterio','pmtiles','PIL'))


def decode(png):
    import numpy as np
    from PIL import Image
    a=np.asarray(Image.open(io.BytesIO(png)).convert('RGB')).astype(np.int64)
    self_check=a[...,2]
    assert not self_check.any(),'blue channel must stay 0'
    v=a[...,0]*256+a[...,1]
    return 10**(v/population.SCALE)-1


def synthetic_grid(path,density=None,city=None):
    """A 0.5 degree WGS84 people-count grid: uniform density between 60S and 60N, or one city."""
    import numpy as np,rasterio
    from rasterio.transform import from_origin
    res=0.5;w,h=720,360
    counts=np.full((h,w),-200.0,dtype=np.float32)
    lat=90-(np.arange(h)+0.5)*res
    area=(population.EARTH_RADIUS_KM**2)*math.radians(res)**2*np.cos(np.radians(lat))
    if density is not None:
        band=np.abs(lat)<60
        counts[band,:]=(density*area[band])[:,None]
    if city is not None:
        lon,la,people=city
        counts[int((90-la)/res),int((lon+180)/res)]=people
    with rasterio.open(path,'w',driver='GTiff',width=w,height=h,count=1,dtype='float32',crs='EPSG:4326',
                       transform=from_origin(-180,90,res,res),nodata=-200) as dst:
        dst.write(counts,1)


@unittest.skipUnless(HAVE_BUILD_DEPS,'population build dependencies not installed')
class PopulationBuildTests(unittest.TestCase):
    def test_uniform_density_survives_every_zoom(self):
        import rasterio
        with tempfile.TemporaryDirectory() as td:
            tif=pathlib.Path(td)/'grid.tif';synthetic_grid(tif,density=500.0)
            with rasterio.open(tif) as src:tiles=population.build_tiles(src,progress=lambda *_:None,maxzoom=3)
        self.assertEqual({z for z,_,_ in tiles},{0,1,2,3})
        for z,x,y in [(3,4,3),(2,2,1),(0,0,0)]:
            d=decode(tiles[(z,x,y)])
            # Pixels well inside the band (row 128 is the equator at zoom 0) read back as 500/km² within rounding.
            self.assertAlmostEqual(float(d[128 if z==0 else 200,128]),500.0,delta=500*0.01,msg=(z,x,y))
        # Nothing north of 60N: the top rows of the zoom 0 tile are empty.
        self.assertEqual(float(decode(tiles[(0,0,0)])[5].max()),0.0)

    def test_city_lands_in_its_tile_and_empty_tiles_are_skipped(self):
        import rasterio
        with tempfile.TemporaryDirectory() as td:
            tif=pathlib.Path(td)/'grid.tif';synthetic_grid(tif,city=(-46.6,-23.5,1_000_000))
            with rasterio.open(tif) as src:tiles=population.build_tiles(src,progress=lambda *_:None,maxzoom=3)
        z3=[k for k in tiles if k[0]==3]
        self.assertEqual(z3,[(3,2,4)])  # Sao Paulo is in zoom 3 tile x=2, y=4
        # 1M people spread over one 0.5 degree cell centred near 23.75S.
        cell=(population.EARTH_RADIUS_KM**2)*math.radians(0.5)**2*math.cos(math.radians(23.75))
        self.assertAlmostEqual(float(decode(tiles[(3,2,4)]).max()),1_000_000/cell,delta=1_000_000/cell*0.01)

    def test_archive_round_trip(self):
        import rasterio
        from pmtiles.reader import Reader,MmapSource
        with tempfile.TemporaryDirectory() as td:
            tif=pathlib.Path(td)/'grid.tif';synthetic_grid(tif,density=50.0)
            with rasterio.open(tif) as src:tiles=population.build_tiles(src,progress=lambda *_:None,maxzoom=3)
            out=pathlib.Path(td)/'p.pmtiles'
            population.write_pmtiles(tiles,out,{'name':'test'},maxzoom=3)
            with open(out,'rb') as f:
                r=Reader(MmapSource(f))
                self.assertEqual(r.header()['max_zoom'],3)
                self.assertEqual(r.get(3,4,3),tiles[(3,4,3)])


class DownloadCheckTests(unittest.TestCase):
    def test_truncated_zip_is_rejected(self):
        import zipfile
        with tempfile.TemporaryDirectory() as td:
            z=pathlib.Path(td)/'s.zip'
            with zipfile.ZipFile(z,'w',zipfile.ZIP_DEFLATED) as f:f.writestr('grid.tif',bytes(range(256))*4000)
            self.assertTrue(population.zip_ok(z))
            data=z.read_bytes();z.write_bytes(data[:len(data)//2])
            self.assertFalse(population.zip_ok(z))


class PopulationContractTests(unittest.TestCase):
    def test_blue_factor_is_never_zero(self):
        # MapLibre's color-relief divides by the smallest channel factor when it packs the colour stops.
        self.assertGreater(min(population.ENCODING[k] for k in ('redFactor','greenFactor','blueFactor')),0)

    def test_python_and_browser_agree_on_encoding(self):
        js=(ROOT/'js/population.js').read_text()
        m=re.search(r'const ENCODING=\{redFactor:(\d+),greenFactor:(\d+),blueFactor:1/(\d+),baseShift:(\d+)\}',js)
        self.assertIsNotNone(m)
        self.assertEqual((int(m[1]),int(m[2]),1/int(m[3]),int(m[4])),
                         tuple(population.ENCODING[k] for k in ('redFactor','greenFactor','blueFactor','baseShift')))


def release(root,**over):
    rev='a'*20
    doc={'schema':1,'revision':rev,'url':f'/data/population/{rev}/population.pmtiles',
         'encoding':{**population.ENCODING,'scale':population.SCALE}}
    doc.update(over)
    (root/'data/population'/rev).mkdir(parents=True)
    (root/'data/population'/rev/'population.pmtiles').write_bytes(b'PMTiles')
    (root/'vendor/pmtiles').mkdir(parents=True)
    for n in ('pmtiles.js','LICENSE'):(root/'vendor/pmtiles'/n).write_text('x')
    (root/'data/population.json').write_text(json.dumps(doc))


class PopulationReleaseTests(unittest.TestCase):
    def test_valid_release_is_published(self):
        with tempfile.TemporaryDirectory() as td:
            root=pathlib.Path(td);release(root)
            names=candidates(root)
            self.assertIn('data/population.json',names)
            self.assertIn('data/population/'+'a'*20+'/population.pmtiles',names)

    def test_bad_manifests_are_refused(self):
        bad=[{'url':'/data/population/../../secret/population.pmtiles'},
             {'revision':'b'*20},
             {'schema':2},
             {'encoding':{**population.ENCODING,'blueFactor':0}}]
        for over in bad:
            with self.subTest(over=over),tempfile.TemporaryDirectory() as td:
                root=pathlib.Path(td);release(root,**over)
                with self.assertRaises(ValueError):population_release(root)

    def test_missing_archive_is_refused(self):
        with tempfile.TemporaryDirectory() as td:
            root=pathlib.Path(td);release(root)
            (root/'data/population'/('a'*20)/'population.pmtiles').unlink()
            with self.assertRaises(ValueError):population_release(root)


if __name__=='__main__':
    unittest.main()
