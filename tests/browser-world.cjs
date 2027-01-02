/* v1.0.8 and v1.0.10: satellites from an old snapshot, layer switches, accents, leaving a 3D city. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),requests=[];
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.geojson':'application/geo+json','.pmtiles':'application/octet-stream','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
// A day-old snapshot: GitHub often runs the refresh job only once or twice a day.
const fixture=require('./fixtures/satellite-elements.json'),hour=3600000,now=Date.now(),shift=now-20*hour-Date.parse(fixture.at);
let withElements=true;
const make=()=>JSON.stringify({generated_at:new Date(now-20*hour).toISOString(),catalog_group:'active',data:{type:'FeatureCollection',features:Array.from({length:40},(_,i)=>fixture.records.map(f=>{const {gp,...p}=f.properties;return {...f,properties:{...p,event_id:p.event_id+String(i).padStart(2,'0'),epoch:new Date(Date.parse(p.epoch+'Z')+shift).toISOString(),...(withElements?{gp:[...gp.slice(0,5),(gp[5]+i*9)%360]}:{})}}})).flat()}});
let snapshot=make();
const quakes=JSON.stringify({generated_at:new Date(now).toISOString(),data:{type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Point',coordinates:[10,-5]},properties:{event_id:'q1',name:'M 6.1 - test',category:'earthquake',magnitude:6.1,depth_km:null,observed_at:new Date(now-hour).toISOString()}}]}});
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname,rel=pathname==='/'?'index.html':pathname.slice(1);
 const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 if(pathname==='/data/world-satellites.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(snapshot)}
 if(pathname==='/data/world-quakes.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(quakes)}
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
  const base='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const open=async()=>{
   const page=await browser.newPage({viewport:{width:1280,height:800}});page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
   await page.addInitScript(()=>{Object.defineProperty(window,'PiriWorld',{configurable:true,set(w){Object.defineProperty(window,'PiriWorld',{value:w,writable:true,configurable:true});const a=w.attach;w.attach=function(m,...r){window.testMap=m;w.attach=a;return a.call(this,m,...r)}}})});
   await page.goto(base,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length,{},{timeout:90000});
   await page.evaluate(()=>document.querySelectorAll('#panel details').forEach(d=>d.open=true));
   return page;
  };
  const drawn=(page,layer)=>page.evaluate(l=>testMap.getLayer(l)?testMap.queryRenderedFeatures({layers:[l]}).length:-1,layer);
  const until=(page,layer,some)=>page.waitForFunction(([l,some])=>testMap.getLayer(l)&&(testMap.queryRenderedFeatures({layers:[l]}).length>0)===some,[layer,some],{timeout:30000,polling:300});

  const page=await open();
  await page.locator('#satellites').check();
  await until(page,'starlink-point',true);
  assert.match(await page.locator('#sat-matches').textContent(),/^360 shown of 360 /);
  assert.match(await page.locator('#world-health').textContent(),/360 estimated for .* orbital data from/);
  await page.locator('#satellite-category').selectOption('galileo');
  assert.match(await page.locator('#sat-matches').textContent(),/^40 shown/);
  await page.locator('#satellites').uncheck();await until(page,'starlink-point',false);

  await page.locator('#ni-country').selectOption('BR');await until(page,'cables-country-hl',true);
  await page.locator('#layers [data-layer="cables"]').uncheck();await until(page,'cables-country-hl',false);
  await page.locator('#layers [data-layer="cables"]').check();await until(page,'cables-country-hl',true);
  // The cable filters apply to the highlighted country cables too.
  const all=await drawn(page,'cables-country-hl');
  await page.locator('#cable-year').selectOption({index:1});
  await page.waitForFunction(n=>testMap.queryRenderedFeatures({layers:['cables-country-hl']}).length<n,all,{timeout:30000,polling:300});
  await page.locator('#clear-cable').click();
  await page.waitForFunction(n=>testMap.queryRenderedFeatures({layers:['cables-country-hl']}).length>=n,all,{timeout:30000,polling:300});
  await page.locator('#ni-focus-clear').click();

  // Names, not codes.
  const countries=await page.locator('#fac-country option').allInnerTexts();
  assert.ok(countries.includes('Germany')&&!countries.includes('DE'));

  // A selection is drawn although its layer is off, and only its own filter closes its card.
  const pick=async(t,kind)=>{await page.locator('#q').fill('');await page.locator('#q').fill(t);await page.locator('#results li[data-kind="'+kind+'"]').first().click();await page.locator('#detail .close').waitFor()};
  await page.locator('#layers [data-layer="cables"]').uncheck();
  await pick('2africa','cable');await page.waitForFunction(()=>{const {clientWidth:w,clientHeight:h}=testMap.getCanvas();for(let x=0;x<w;x+=80)for(let y=0;y<h;y+=80)if(testMap.queryRenderedFeatures([[x,y],[x+80,y+80]],{layers:['cables-hl']}).length)return true;return false},{},{timeout:60000,polling:500});assert.equal(await drawn(page,'cables'),0);
  await page.locator('#layers [data-layer="cables"]').check();
  await page.locator('#cable-year').selectOption('2027');assert.equal(await page.locator('#detail').isVisible(),false);
  await pick('de-cix frankfurt','ix');
  await page.locator('#clear-cable').click();assert.equal(await page.locator('#detail').isVisible(),true);
  await page.locator('#detail .close').click();

  // The list counts every cable on screen, also where the globe fills the window (it said 58 of 351).
  // The site opens flat now; this check is about the globe.
  await page.evaluate(()=>{testMap.setProjection({type:'globe'});testMap.jumpTo({center:[25,10],zoom:2.69})});
  await page.waitForFunction(()=>{const n=Number(/([\d,]+) cables/.exec(document.getElementById('list-summary').textContent)?.[1]);return n>330&&n<370},{},{timeout:90000,polling:500});

  // The list is made again when the map changes shape without moving. Tile loading can
  // change counts for other layers, so do not require an identical aggregate string.
  const summary=()=>page.locator('#list-summary').textContent();
  const switchProjection=async(type,previous)=>{
   await page.evaluate(type=>{
    window.testListObserver?.disconnect();window.testListRefreshes=0;
    window.testListObserver=new MutationObserver(()=>window.testListRefreshes++);
    window.testListObserver.observe(document.getElementById('list-summary'),{childList:true,characterData:true,subtree:true});
    testMap.setProjection({type});
   },type);
   try{
    await page.waitForFunction(({type,previous})=>{
     const current=document.getElementById('list-summary').textContent;
     const count=Number(/([0-9,]+) cables/.exec(current)?.[1]?.replaceAll(',',''));
     return testMap.getProjection()?.type===type&&window.testListRefreshes>0&&current!==previous&&
      (type!=='globe'||(count>330&&count<370));
    },{type,previous},{timeout:60000,polling:500});
   }catch(e){
    const state=await page.evaluate(()=>({projection:testMap.getProjection(),summary:document.getElementById('list-summary').textContent,refreshes:window.testListRefreshes}));
    throw new Error('Projection list check failed: '+JSON.stringify({type,previous,state}),{cause:e});
   }finally{await page.evaluate(()=>window.testListObserver?.disconnect())}
  };
  await switchProjection('mercator',await summary());
  await switchProjection('globe',await summary());

  // Hazard dots: pointer cursor, no "null" depth, and the popup closes with its layer.
  await page.locator('[data-hazard="earthquake"]').check();
  await page.evaluate(()=>testMap.jumpTo({center:[10,-5],zoom:5}));await until(page,'quake-seismic',true);
  const at=await page.evaluate(()=>{const c=testMap.getCanvas().getBoundingClientRect(),q=testMap.project([10,-5]);return [c.left+q.x,c.top+q.y]});
  await page.mouse.move(at[0]-200,at[1]);await page.mouse.move(...at);
  await page.waitForFunction(()=>getComputedStyle(testMap.getCanvas()).cursor==='pointer',{},{timeout:5000});
  await page.mouse.click(...at);
  assert.match(await page.locator('.world-popup').innerText(),/M6\.1 · depth not reported/);
  await page.locator('[data-hazard="earthquake"]').uncheck();await page.locator('.world-popup').waitFor({state:'detached',timeout:5000});

  const search=async t=>{await page.locator('#q').fill('');await page.locator('#q').fill(t);await page.waitForFunction(()=>!document.getElementById('results').hidden,{},{timeout:15000});await page.waitForTimeout(300);return page.locator('#results li[data-i]').evaluateAll(a=>a.map(x=>x.dataset.id))};
  const plain=await search('valparaiso'),accented=await search('valparaíso');
  assert.ok(plain.length>0);assert.deepEqual(plain,accented);
  await page.locator('#q').press('Escape');

  await page.locator('#metro').selectOption('9');await page.waitForFunction(()=>testMap.getZoom()>15&&!testMap.isMoving(),{},{timeout:30000});
  await page.locator('[data-view="globe"]').click();await page.waitForFunction(()=>testMap.getZoom()<3,{},{timeout:30000});
  assert.equal(await page.locator('#metro').inputValue(),'');
  assert.deepEqual(page.errors,[]);await page.close();

  // Old positions without orbits must still be withheld rather than shown in the wrong place.
  withElements=false;snapshot=make();
  const old=await open();await old.locator('#satellites').check();
  await old.waitForFunction(()=>/Expired estimate/.test(document.getElementById('world-health').textContent),{},{timeout:30000});
  assert.ok(await drawn(old,'starlink-point')<=0);
  console.log('v1.0.8 and v1.0.10 world layer checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
