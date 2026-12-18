/* Actual MapLibre and PMTiles, local HTTP ranges; no external basemap. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),requests=[];
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.geojson':'application/geo+json','.pmtiles':'application/octet-stream','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname,rel=pathname==='/'?'index.html':pathname.slice(1);
 const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 const size=fs.statSync(file).size,headers={'Content-Type':types[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes'};
 requests.push({pathname,range:req.headers.range||''});
 const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(match){const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),size-1):size-1;
  if(start>=size||end<start){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
  res.writeHead(206,{...headers,'Content-Range':'bytes '+start+'-'+end+'/'+size,'Content-Length':end-start+1});
  return fs.createReadStream(file,{start,end}).pipe(res)
 }
 res.writeHead(200,{...headers,'Content-Length':size});fs.createReadStream(file).pipe(res);
});
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
  await page.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
  await page.goto(url);
  await page.waitForFunction(()=>document.documentElement.dataset.delivery==='tiles',{},{timeout:45000});
  await page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000});
  assert.equal(requests.filter(r=>r.pathname.endsWith('.geojson')).length,0,'No full geometry in tiled mode');
  assert.equal(requests.filter(r=>/facility-evidence|cable-enrichment|cable-owners|cable-ownership/.test(r.pathname)).length,0,'No browser-side enrichment');
  assert.ok(await page.locator('footer .credits a').getAttribute('href')==='web/credits.html');
  assert.ok(requests.some(r=>r.pathname.endsWith('.pmtiles')&&r.range&&r.range!=='bytes=0-126'),'Real tile data requested');
  assert.equal(requests.filter(r=>r.pathname.includes('/details/')).length,0,'Details not fetched before selection');
  assert.equal(await page.locator('#n-cables').textContent(),JSON.parse(fs.readFileSync(path.join(root,'data/cables.geojson'))).features.length.toLocaleString('en-US'));
  await page.locator('#section-cables > summary').click();
  assert.ok(await page.locator('#cable-country option[value="CD"]').count(),'Compound landing country normalized');
  await page.locator('#cable-country').selectOption('CD');
  assert.ok(parseInt((await page.locator('#n-cables').textContent()).replaceAll(',',''))>0,'Linked landing country filters cables');
  await page.locator('#clear-cable').click();
  await page.locator('#q').fill('2Africa');await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.getElementById('detail').querySelector('h2')?.textContent.includes('2Africa'),{},{timeout:15000});
  assert.ok(requests.some(r=>r.pathname.includes('/details/cables/')),'Detail shard requested');
  assert.equal(requests.filter(r=>r.pathname.endsWith('/network-catalog.json')).length,0,'Network catalog stays off startup path');
  // Name search must work without fetching the full topology.
  await page.locator('#q').fill('Equinix');
  await page.locator('#results li[data-kind="network-search"]').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('#ni-results button')].some(b=>b.textContent.includes('Equinix, Inc.')),{},{timeout:15000});
  assert.ok(requests.some(r=>r.pathname.endsWith('/network-search.json')),'Lightweight search index requested');
  assert.equal(requests.filter(r=>r.pathname.endsWith('/network-catalog.json')).length,0,'Topology stays lazy during name search');
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'data/network-catalog.json')));
  const fac=new Set(JSON.parse(fs.readFileSync(path.join(root,'data/facilities.geojson'))).features.map(f=>String(f.properties.id)));
  const ix=new Set(JSON.parse(fs.readFileSync(path.join(root,'data/ixps.geojson'))).features.map(f=>String(f.properties.id)));
  const network=catalog.networks.find(r=>r[0]===7195)||catalog.networks.find(r=>r[5].some(k=>fac.has(String(k))));
  const mapped=new Set(network[5].map(String).filter(k=>fac.has(k))).size+new Set(network[6].map(String).filter(k=>ix.has(k))).size;
  await page.locator('#q').fill('AS'+network[0]);await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>!document.getElementById('ni-focus-bar').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#ni-focus-count').textContent(),mapped.toLocaleString('en-US')+' mapped locations');
  assert.ok(await page.locator('#ni-focus-name').textContent().then(t=>t.startsWith('AS'+network[0])));
  await page.locator('#panel-hide').click();
  assert.equal(await page.locator('#ni-focus-bar').isVisible(),true);
  await page.locator('#ni-focus-fit').click();
  await page.locator('#ni-focus-clear').click();
  assert.equal(await page.locator('#ni-focus-bar').isVisible(),false);
  await page.locator('#toggle-panel').click();
  await page.locator('#q').fill('Equinix');
  await page.locator('#results li[data-kind="network-search"]').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('#ni-results button')].some(b=>b.textContent.includes('Equinix, Inc.')),{},{timeout:15000});
  await page.locator('#ni-results button').filter({hasText:'Equinix, Inc. · Organization'}).first().click();
  await page.waitForFunction(()=>document.getElementById('ni-focus-name').textContent==='Equinix, Inc.'&&!document.getElementById('ni-focus-bar').hidden,{},{timeout:15000});
  await page.locator('#ni-focus-clear').click();
  assert.deepEqual(errors,[]);
  await page.goto(url+'?tiles=0');
  await page.waitForFunction(()=>document.documentElement.dataset.delivery==='geojson',{},{timeout:45000});
  assert.ok(requests.some(r=>r.pathname.endsWith('/canonical/cables.geojson')),'Canonical compatibility path available');
  await page.locator('#q').fill('2Africa');await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.getElementById('detail').querySelector('h2')?.textContent.includes('2Africa'),{},{timeout:15000});
  // The complete credit text is reachable but does not occupy the map permanently.
  const attribution=page.locator('.maplibregl-ctrl-attrib');
  await page.waitForFunction(()=>!document.querySelector('.maplibregl-ctrl-attrib').classList.contains('maplibregl-compact-show'),{},{timeout:12000});
  await attribution.locator('summary').click();
  assert.ok(await attribution.locator('.maplibregl-ctrl-attrib-inner').isVisible());
  assert.equal(await attribution.getByRole('link',{name:'Data credits'}).getAttribute('href'),'web/credits.html');
  await attribution.locator('summary').click();
  // Losing one layer must not prevent the remaining atlas from loading.
  await page.route('**/data/canonical/fibre.geojson',r=>r.fulfill({status:503,body:'unavailable'}));
  await page.goto(url+'?tiles=0');
  await page.waitForFunction(()=>document.documentElement.dataset.delivery==='geojson',{},{timeout:45000});
  assert.ok((await page.locator('#layer-warning').textContent()).includes('fibre'));
  assert.equal(await page.locator('#layer-warning').isVisible(),true);
  await page.locator('#q').fill('2Africa');await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.getElementById('detail').querySelector('h2')?.textContent.includes('2Africa'),{},{timeout:15000});
  // The map must draw from the archives without waiting for the catalog: hold the catalog back and expect real tile requests.
  const early=await browser.newPage({viewport:{width:1280,height:800}});let release;const held=new Promise(r=>release=r);
  await early.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
  await early.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
  await early.route('**/catalog.json',async r=>{await held;r.fallback()});
  const tileRequest=early.waitForRequest(r=>r.url().endsWith('.pmtiles')&&(r.headers().range||'')!=='bytes=0-126',{timeout:30000});
  await early.goto(url);await tileRequest;
  assert.equal(await early.evaluate(()=>performance.getEntriesByName('piri-infrastructure-ready').length),0,'Tiles requested before the catalog arrived');
  release();
  await early.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000});
  assert.equal(await early.evaluate(()=>document.documentElement.dataset.delivery),'tiles');
  assert.ok(parseInt((await early.locator('#n-cables').textContent()).replaceAll(',',''))>0,'Catalog still fills the counts');
  await early.close();
  console.log('Progressive range requests, lazy detail, partial failure and fallback verified');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
