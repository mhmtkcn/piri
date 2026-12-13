/* Local controlled benchmark: actual MapLibre/PMTiles, synthetic basemap, no production claims. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs');
const {server}=require('./performance-server.cjs');
const {performance}=require('node:perf_hooks');
const output=process.env.PIRI_PERF_REPORT||'performance-report.json';
const cases=[
 {name:'desktop-cold',mobile:false,warm:false,fallback:false},
 {name:'desktop-warm',mobile:false,warm:true,fallback:false},
 {name:'mobile-cold',mobile:true,warm:false,fallback:false},
 {name:'mobile-warm',mobile:true,warm:true,fallback:false},
 {name:'mobile-geojson',mobile:true,warm:false,fallback:true}
];
async function startup(page,url,c){
 const started=performance.now();
 await page.goto(url+(c.fallback?'?tiles=0':''),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.documentElement.dataset.delivery&&performance.getEntriesByName('piri-first-idle').length,{},{timeout:60000});
 assert.equal(await page.locator('html').getAttribute('data-delivery'),c.fallback?'geojson':'tiles');
 const startup=await page.evaluate(()=>{
  const mark=n=>performance.getEntriesByName(n).at(-1)?.startTime??null;
  const entries=performance.getEntriesByType('resource');
  const local=entries.filter(e=>e.name.startsWith(location.origin));
  const nav=performance.getEntriesByType('navigation')[0];
  return {ready_ms:mark('piri-infrastructure-ready'),idle_ms:mark('piri-first-idle'),
   local_transfer_bytes:local.reduce((n,e)=>n+e.transferSize,nav?.transferSize||0),
   local_encoded_body_bytes:local.reduce((n,e)=>n+e.encodedBodySize,nav?.encodedBodySize||0),
   local_resource_count:local.length,js_heap_bytes:performance.memory?.usedJSHeapSize??null,
   canvas_pixels:(()=>{const el=document.querySelector('canvas.maplibregl-canvas');return el?el.width*el.height:null})(),
   menu_open:!document.getElementById('panel').classList.contains('collapsed'),
   viewport:[innerWidth,innerHeight],camera_hash:location.hash};
 });
 return {...startup,wall_ms:Math.round(performance.now()-started)};
}
async function interaction(page){
 // Interactions run only after both matched startup measurements finish.
 if(!(await page.locator('#q').isVisible()))await page.locator('#toggle-panel').click();
 await page.locator('#q').waitFor({state:'visible'});
 await page.locator('#q').fill('2Africa');
 await page.waitForFunction(()=>!document.getElementById('results').hidden&&document.getElementById('results').textContent.includes('2Africa'),{},{timeout:10000});
 const search=await page.evaluate(async()=>{
  const q=document.getElementById('q');performance.clearMarks('piri-search-results');const start=performance.now();
  q.value='Equinix';q.dispatchEvent(new Event('input',{bubbles:true}));
  const deadline=start+10000;
  while(!performance.getEntriesByName('piri-search-results').length&&performance.now()<deadline)await new Promise(r=>setTimeout(r,10));
  const end=performance.getEntriesByName('piri-search-results').at(-1)?.startTime;
  return end==null?null:end-start;
 });
 assert.notEqual(search,null,'Search benchmark returned results');
 await page.locator('#q').press('Escape');
 if(await page.locator('#panel-hide').isVisible())await page.locator('#panel-hide').click();
 // Sample requestAnimationFrame delivery while dragging the actual map canvas.
 await page.evaluate(()=>{window.__piriFrameTimes=[];const until=performance.now()+1500;let prev=performance.now();function frame(t){window.__piriFrameTimes.push(t-prev);prev=t;if(t<until)requestAnimationFrame(frame)}requestAnimationFrame(frame)});
 const box=await page.locator('canvas.maplibregl-canvas').boundingBox();
 await page.mouse.move(box.x+box.width*.6,box.y+box.height*.55);await page.mouse.down();
 await page.mouse.move(box.x+box.width*.3,box.y+box.height*.45,{steps:15});await page.mouse.up();
 await page.waitForTimeout(1550);
 const frames=await page.evaluate(()=>window.__piriFrameTimes.slice(1));
 const sorted=[...frames].sort((a,b)=>a-b),sum=frames.reduce((a,b)=>a+b,0);
 return {search_ms:Math.round(search),raf_fps:sum?Math.round(1000*frames.length/sum):null,raf_p95_ms:sorted[Math.floor(sorted.length*.95)]??null};
}
(async()=>{
 let browser;const results=[],interactions=[];
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  let context,page;
  for(const c of cases){
   if(!c.warm){
    await context?.close();
    context=await browser.newContext(c.mobile?{viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true}:{viewport:{width:1280,height:800},deviceScaleFactor:1});
   }
    // A fresh page in the same context retains the HTTP cache but resets camera,
    // renderer state and page-level workers. No dragging before warm startup.
    await page?.close();page=await context.newPage();
    // Route only the synthetic external style; Playwright routing disables the HTTP cache.
    // Serve the fixture via CDP interception instead to keep browser caching available.
    const session=await context.newCDPSession(page);
    await session.send('Fetch.enable',{patterns:[{urlPattern:'https://tiles.openfreemap.org/styles/*'}]});
    session.on('Fetch.requestPaused',async e=>{
     try{await session.send('Fetch.fulfillRequest',{requestId:e.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'},{name:'Cache-Control',value:'public, max-age=3600'}],body:Buffer.from(JSON.stringify({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]})).toString('base64')})}catch{}
    });
    if(c.mobile)await session.send('Emulation.setCPUThrottlingRate',{rate:2});
   const metrics=await startup(page,url,c);
   if(c.warm){const cold=results.at(-1);for(const field of ['canvas_pixels','menu_open','viewport','camera_hash'])assert.deepEqual(metrics[field],cold[field],c.name+' matched '+field)}
   results.push({case:c.name,...metrics});console.log(c.name,JSON.stringify(metrics));
   if(c.warm||c.fallback){const m=await interaction(page);interactions.push({case:c.name,...m});console.log(c.name+' interaction',JSON.stringify(m))}
  }
  await context?.close();
 }finally{
  fs.writeFileSync(output,JSON.stringify({schema:2,environment:'CI Chromium SwiftShader, synthetic local basemap; mobile viewport and 2x CPU throttling, not a physical device or production network',results,interactions},null,2));
  await browser?.close();server.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
