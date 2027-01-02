/* Cable faults: coloured cables, markers, the faults-only view, the card, links and a missing file. */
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
  const page=await browser.newPage({viewport:{width:1280,height:800},colorScheme:'dark'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
  await page.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
  await page.addInitScript(()=>{try{localStorage.setItem('piri-theme','night')}catch{}});
  // Reach the map the same way production-acceptance does: through PiriWorld.attach, no production global.
  await page.addInitScript(()=>{Object.defineProperty(window,'PiriWorld',{configurable:true,set(world){
   Object.defineProperty(window,'PiriWorld',{value:world,writable:true,enumerable:true,configurable:true});
   const attach=world.attach;world.attach=function(map,...args){window.__piriMap=map;world.attach=attach;return attach.call(this,map,...args)};
  }})});
  // A fixed set of faults, so the test doesn't change with the news.
  const ago=n=>new Date(Date.now()-n*86400000).toISOString(),link='https://submarinecablestatus.com/incidents/';
  const rec=(id,state,cable,at,more={})=>({id,state,title:'Test '+id,cables:[cable],since:ago(10),updated:ago(1),summary:'Summary '+id,at,located:true,place:'Off the coast',sources:2,url:link+id,radius_m:20000,...more});
  const doc={schema:1,checked_at:ago(0),credit:'Submarine Cable Status',credit_url:'https://submarinecablestatus.com',license:'CC BY 4.0',incidents:[
   rec('one','damaged','indigo-central',[115.47,-32.19],{updated:ago(147)}),rec('two','planned','southeast-asia-japan-cable-2-sjc2',[114.27,21.24],{etr_to:ago(-30).slice(0,10)}),
   rec('three','likely_fixed','south-american-crossing-sac',[-64.57,17.96],{radius_m:1000}),rec('four','fixed','eac-c2c',[126.4,25.9],{fixed:ago(5)})]};
  let serve=true;await page.route('**/data/cable-incidents.json',r=>serve?r.fulfill({json:doc}):r.fulfill({status:404,body:''}));
  const ready=()=>page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000});
  const filter=id=>page.evaluate(i=>JSON.stringify(window.__piriMap.getFilter(i)),id);
  await page.goto(url);await ready();await page.locator('.inc-marker').first().waitFor();
  // The line style tells the state as well as the colour: solid for a fault, dashed once a repair is booked.
  assert.match(await filter('incident-line-hl'),/indigo-central/);assert.match(await filter('incident-dash-hl'),/sjc2/);
  for(const l of ['incident-line-hl','incident-dash-hl'])assert.doesNotMatch(await filter(l),/south-american|eac-c2c/,'a repaired cable is not coloured');
  assert.equal(await page.locator('.inc-marker').count(),3,'two faults and the likely repair have markers');
  assert.equal(await page.locator('#outage-chip-text').textContent(),'2 open cable faults');
  assert.equal(await page.locator('#incidents-list .inc-row').count(),3);assert.equal(await page.locator('#incidents-fixed-list .inc-row').count(),1);

  // Faults only: everything else steps back, the link says so, and switching it off restores the map.
  const opacity=()=>page.evaluate(()=>window.__piriMap.getPaintProperty('cables','line-opacity'));
  await page.locator('#outage-chip').click();assert.equal(await opacity(),.13);assert.match(page.url(),/outages=1/);
  await page.locator('#outage-chip').click();assert.equal(await opacity(),.75);assert.doesNotMatch(page.url(),/outages/);

  // Esc leaves the view before it closes the menu, the link can be copied, and the tab says what it shows.
  await page.locator('#outage-chip').click();assert.match(await page.title(),/^Open subsea cable faults/);assert.ok(await page.locator('#outage-copy').isVisible());
  await page.locator('.inc-marker').first().focus();await page.keyboard.press('Escape');assert.equal(await opacity(),.75);assert.equal(await page.locator('#panel').isVisible(),true);

  // Pointing at a marker names its own fault, never the cable under it.
  for(const m of await page.locator('.inc-marker[tabindex="0"]').all()){const label=await m.getAttribute('aria-label');await m.hover({force:true});await page.mouse.move(2,2);await m.hover({force:true});
   const tips=await page.locator('.maplibregl-popup-content').allInnerTexts();assert.equal(tips.length,1);assert.ok(tips[0].startsWith(label.split(': ')[0]),tips[0]+' / '+label)}
  await page.mouse.move(640,790);
  // A position good to 20 km only is drawn as approximate; one good to 1 km is not.
  assert.match(await page.locator('.inc-marker.inc-down').getAttribute('class'),/inc-rough/);assert.doesNotMatch(await page.locator('.inc-marker.inc-ending').getAttribute('class'),/inc-rough/);
  // A record nobody updates is flagged; cables without a fault say so; filters apply to faults.
  assert.match(await page.locator('.inc-row',{hasText:'INDIGO'}).innerText(),/no update since/);
  await page.locator('#q').fill('sjc2');await page.locator('#results li[data-kind=cable]').first().waitFor();assert.match(await page.locator('#results li[data-kind]').first().innerText(),/SJC2\)[\s\S]*Repair planned/);
  await page.locator('#q').fill('marea');await page.locator('#results li[data-id=marea]').click();assert.match(await page.locator('#detail .inc-card').innerText(),/No open fault in public records/);await page.keyboard.press('Escape');
  const country=v=>page.evaluate(c=>{const e=document.getElementById('cable-country');e.value=c;e.dispatchEvent(new Event('change',{bubbles:true}))},v);
  await country('KE');assert.equal(await page.locator('.inc-marker').count(),0);assert.match(await page.locator('#incidents-summary').textContent(),/filters hide 2/);
  await country('');assert.equal(await page.locator('.inc-marker').count(),3);

  // A row opens the cable's card with the fault first, its source and its dates.
  await page.locator('.inc-row',{hasText:'SJC2'}).click();await page.locator('#detail .inc-card').waitFor();
  const card=await page.locator('#detail .inc-card').innerText();assert.match(card,/Record last updated/);assert.match(await page.title(),/SJC2/);assert.match(card,/Repair planned/);assert.match(card,/Repair expected by/);assert.match(card,/Submarine Cable Status/);
  assert.equal(await page.locator('#detail .inc-src a').getAttribute('href'),link+'two');
  await page.keyboard.press('Escape');assert.equal(await page.locator('#detail').isVisible(),false);
  assert.equal(await page.evaluate(()=>window.__piriMap.getPaintProperty('incident-line-hl','line-opacity')),1);

  // A marker works from the keyboard, and Day recolours the faults.
  await page.locator('.inc-marker.inc-down').focus();await page.keyboard.press('Enter');await page.locator('#detail h2',{hasText:'INDIGO-Central'}).waitFor();
  // The keyboard continues in the card, and closing it returns to the marker.
  await page.waitForFunction(()=>document.activeElement?.closest('#detail'));await page.waitForFunction(()=>!window.__piriMap.isMoving());await page.keyboard.press('Escape');assert.match(await page.evaluate(()=>document.activeElement.className),/inc-marker/);
  await page.evaluate(()=>{const m=window.__piriMap;m.jumpTo({zoom:m.getZoom()+.3})});assert.match(await page.evaluate(()=>document.activeElement.className),/inc-marker/,'moving the map keeps the focus');
  await page.locator('#day').click();
  await page.waitForFunction(()=>{try{return String(window.__piriMap.getPaintProperty('incident-line-hl','line-color')).toLowerCase()==='#d92d20'}catch{return false}},{},{timeout:15000});

  // The layer can be switched off.
  await page.locator('#incidents').uncheck();assert.equal(await page.locator('.inc-marker').count(),0);assert.equal(await page.locator('#outage-chip').isVisible(),false);

  // A shared link opens the faults-only view.
  await page.goto(url+'?outages=1');await ready();await page.waitForFunction(()=>document.documentElement.classList.contains('outages-only'));assert.equal(await opacity(),.13);

  // Without the file the map still works and says what is missing.
  serve=false;await page.goto(url+'?missing=1');await ready();
  await page.waitForFunction(()=>/couldn’t be loaded/.test(document.getElementById('incidents-summary').textContent));
  assert.equal(await page.locator('#outage-chip').isVisible(),false);assert.equal(await opacity(),.75);

  serve=true;await page.locator('#incidents-retry').click();await page.locator('#outage-chip').waitFor();assert.equal(await page.locator('#incidents-retry').isVisible(),false);
  // A faults-only link without the file says why it shows the whole map.
  serve=false;await page.goto(url+'?outages=1');await ready();await page.locator('#link-note',{hasText:'couldn’t be loaded'}).waitFor();

  // Tablets: the faults-only view frames every open fault beside the menu.
  serve=true;await page.setViewportSize({width:768,height:1024});await page.goto(url+'?outages=1');await ready();await page.waitForFunction(()=>document.querySelectorAll('.inc-marker.inc-down[tabindex="0"],.inc-marker.inc-repair[tabindex="0"]').length===2);
  // A broken link explains itself where it can be read.
  await page.setViewportSize({width:1280,height:800});await page.goto(url+'?sel=cable:nope');await ready();await page.locator('#link-note').waitFor();
  assert.ok(await page.evaluate(()=>{const r=document.getElementById('link-note').getBoundingClientRect();return !!document.elementFromPoint(r.x+r.width/3,r.y+r.height/2).closest('#link-note')}),'nothing covers the note');
  // Filters travel with the link, survive a reload and can be cleared on the map.
  await page.goto(url+'?landing=TR');await ready();assert.equal(await page.locator('#cable-country').inputValue(),'TR');assert.match(await page.locator('#filter-bar-text').textContent(),/^Filtered: \d+ of 715 cables$/);
  await page.locator('#filter-bar-clear').click();assert.doesNotMatch(page.url(),/landing/);assert.equal(await page.locator('#filter-bar').isVisible(),false);
  // A result picked from the keyboard moves into the card and back; shortcuts work after a checkbox.
  await page.locator('#q').fill('marea');await page.waitForFunction(()=>/results? for marea/.test(document.getElementById('announce').textContent));await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.activeElement?.closest('#detail'));await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>document.activeElement.id),'q');
  await page.locator('#incidents').focus();await page.keyboard.press('/');assert.equal(await page.evaluate(()=>document.activeElement.id),'q');

  // Phones: the button clears the menu button and the zoom buttons, and markers stay under the menu.
  serve=true;await page.setViewportSize({width:390,height:844});await page.goto(url+'?phone=1');await ready();await page.locator('#outage-chip').waitFor();
  const box=await page.locator('#outage-chip').boundingBox(),menu=await page.locator('#toggle-panel').boundingBox(),zoom=await page.locator('.maplibregl-ctrl-top-right').boundingBox();
  assert.ok(box.y>=menu.y+menu.height&&box.x+box.width<=zoom.x&&box.height>=44,'the faults button overlaps nothing');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('map')).isolation),'isolate');
  assert.deepEqual(errors,[]);
  console.log('cable faults browser test passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
