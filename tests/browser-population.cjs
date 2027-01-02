/* Population density layer: hidden without data; with data it draws under infrastructure and follows the theme. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const REV='0123456789abcdef0123';
const archive=fs.readFileSync(path.join(__dirname,'fixtures/population/population.pmtiles'));
const manifest={schema:1,builder:2,revision:REV,url:`/data/population/${REV}/population.pmtiles`,epoch:2025,maxzoom:3,tiles:4,
 encoding:{redFactor:256,greenFactor:1,blueFactor:1/256,baseShift:0,scale:1000},attribution:'Population: test fixture',license:'CC BY 4.0'};
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.geojson':'application/geo+json','.pmtiles':'application/octet-stream','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
let withData=false;
function send(req,res,buf,type){
 const size=buf.length,m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(!m){res.writeHead(200,{'Content-Type':type,'Content-Length':size,'Accept-Ranges':'bytes'});return res.end(buf)}
 const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),size-1):size-1;
 res.writeHead(206,{'Content-Type':type,'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':end-start+1});res.end(buf.subarray(start,end+1));
}
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/data/population.json'){if(!withData){res.writeHead(404);return res.end()}return send(req,res,Buffer.from(JSON.stringify(manifest)),'application/json')}
 if(pathname===manifest.url){if(!withData){res.writeHead(404);return res.end()}return send(req,res,archive,'application/octet-stream')}
 const rel=pathname==='/'?'index.html':pathname.slice(1),file=path.resolve(root,rel);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 send(req,res,fs.readFileSync(file),types[path.extname(file)]||'application/octet-stream');
});
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/?tiles=0#2/-20/-45';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const open=async()=>{
   const page=await browser.newPage({viewport:{width:1280,height:800},colorScheme:'dark'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
   await page.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
   // Keep a handle on the map: PiriWorld.attach receives it right before PiriPopulation.attach.
   await page.addInitScript(()=>{Object.defineProperty(window,'PiriWorld',{configurable:true,set(w){Object.defineProperty(window,'PiriWorld',{value:w,writable:true,configurable:true});const a=w.attach;w.attach=function(m,...r){window.__map=m;return a.call(this,m,...r)}}})});
   // The app defaults to Day regardless of OS color scheme; explicitly start this test in Night.
   await page.addInitScript(()=>localStorage.setItem('piri-theme','night'));
   await page.goto(url);
   await page.waitForFunction(()=>window.__map&&window.__map.isStyleLoaded(),{},{timeout:45000});
   assert.equal(await page.locator('html').getAttribute('data-theme'),'night');
   return {page,errors};
  };

  // Without a deployed manifest the option never appears.
  {const {page,errors}=await open();
   await page.waitForTimeout(1500);
   assert.equal(await page.locator('#population-toggle').isHidden(),true);
   assert.deepEqual(errors,[]);await page.close();}

  withData=true;
  const {page,errors}=await open();
  await page.waitForSelector('#population-toggle:not([hidden])',{timeout:10000});
  // On then off before the archive is ready: the last click wins.
  await page.evaluate(()=>{const b=document.getElementById('population');b.click();b.click()});
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(()=>{const l=window.__map.getLayer('population-density');return !l||window.__map.getLayoutProperty('population-density','visibility')==='none'}),true,'quick on/off leaves the layer hidden');
  await page.locator('#population').check();
  await page.waitForFunction(()=>window.__map.getLayer('population-density'),{},{timeout:15000});
  const state=()=>page.evaluate(()=>{const m=window.__map,ids=m.getStyle().layers.map(l=>l.id),src=m.getStyle().sources.population;
   return {ids,src,vis:m.getLayoutProperty('population-density','visibility'),ramp:JSON.stringify(m.getPaintProperty('population-density','color-relief-color')),
    legend:!document.getElementById('population-legend').hidden,saved:localStorage.getItem('piri-population')}});
  let s=await state();
  assert.equal(s.vis,'visible');assert.equal(s.legend,true);assert.equal(s.saved,'1');
  assert.equal(s.src.blueFactor,1/256,'blue factor must be non-zero for color-relief');
  const pop=s.ids.indexOf('population-density');
  for(const id of ['cables','landing','facilities','ixps'])if(s.ids.includes(id))assert.ok(pop<s.ids.indexOf(id),`population draws under ${id}`);
  const dayRamp=s.ramp;

  // The archive has no tile where nobody lives. Those must not keep the map loading, or the view buttons go dead.
  await page.evaluate(()=>window.__map.jumpTo({center:[0,60],zoom:2}));
  await page.waitForFunction(()=>window.__map.areTilesLoaded()&&window.__map.isStyleLoaded(),{},{timeout:15000});
  for(const [view,projection] of [['globe','globe'],['perspective','mercator'],['flat','mercator']]){
   await page.locator(`[data-view="${view}"]`).click();
   await page.waitForFunction(([v,p])=>document.querySelector(`[data-view="${v}"]`).getAttribute('aria-pressed')==='true'&&window.__map.getProjection().type===p,[view,projection],{timeout:5000});
  }
  await page.evaluate(()=>window.__map.jumpTo({center:[-45,-20],zoom:2}));

  // A tile that never arrives must not block the views either.
  await page.evaluate(()=>{maplibregl.addProtocol('stuck',()=>new Promise(()=>{}));
   window.__map.addSource('stuck',{type:'raster',tiles:['stuck://{z}/{x}/{y}'],tileSize:256});window.__map.addLayer({id:'stuck',type:'raster',source:'stuck'})});
  await page.waitForFunction(()=>!window.__map.isStyleLoaded());
  await page.locator('[data-view="globe"]').click();
  await page.waitForFunction(()=>window.__map.getProjection().type==='globe',{},{timeout:5000});
  await page.locator('[data-view="flat"]').click();
  await page.evaluate(()=>{window.__map.removeLayer('stuck');window.__map.removeSource('stuck')});

  // Night theme (the map opens in Day): new palette, still under the infrastructure after the basemap swap.
  await page.locator('#night').click();
  await page.waitForFunction(r=>window.__map.getLayer('population-density')&&JSON.stringify(window.__map.getPaintProperty('population-density','color-relief-color'))!==r,dayRamp,{timeout:20000});
  s=await state();
  assert.notEqual(s.ramp,dayRamp);
  for(const id of ['cables','landing','facilities','ixps'])if(s.ids.includes(id))assert.ok(s.ids.indexOf('population-density')<s.ids.indexOf(id),`after theme switch population draws under ${id}`);

  // Off hides the layer and the legend, and is remembered.
  await page.locator('#population').uncheck();
  await page.waitForFunction(()=>window.__map.getLayoutProperty('population-density','visibility')==='none',{},{timeout:5000});
  s=await state();assert.equal(s.legend,false);assert.equal(s.saved,'0');
  assert.deepEqual(errors,[]);
  console.log('population browser test passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
