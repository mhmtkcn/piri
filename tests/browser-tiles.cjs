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
  await page.waitForFunction(()=>document.getElementById('delivery-mode').textContent.includes('Vector tiles'),{},{timeout:45000});
  await page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000});
  assert.equal(requests.filter(r=>r.pathname.endsWith('.geojson')).length,0,'No full geometry in tiled mode');
  assert.ok(requests.some(r=>r.pathname.endsWith('.pmtiles')&&r.range&&r.range!=='bytes=0-126'),'Real tile data requested');
  assert.equal(requests.filter(r=>r.pathname.includes('/details/')).length,0,'Details not fetched before selection');
  assert.equal(await page.locator('#n-cables').textContent(),JSON.parse(fs.readFileSync(path.join(root,'data/cables.geojson'))).features.length.toLocaleString('en-US'));
  await page.locator('#q').fill('2Africa');await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.getElementById('detail').querySelector('h2')?.textContent.includes('2Africa'),{},{timeout:15000});
  assert.ok(requests.some(r=>r.pathname.includes('/details/cables/')),'Detail shard requested');
  assert.deepEqual(errors,[]);
  await page.goto(url+'?tiles=0');
  await page.waitForFunction(()=>document.getElementById('delivery-mode').textContent.includes('GeoJSON'),{},{timeout:45000});
  assert.ok(requests.some(r=>r.pathname.endsWith('/cables.geojson')),'Compatibility path available');
  console.log('Progressive range requests, lazy detail and fallback verified');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
