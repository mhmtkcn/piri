/* Live public acceptance, no writes and no provider collection. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Observe the map handed to the world layer without changing its data or events.
  await page.addInitScript(()=>{
   Object.defineProperty(window,'PiriWorld',{configurable:true,set(world){
    Object.defineProperty(window,'PiriWorld',{value:world,writable:true,enumerable:true,configurable:true});
    const attach=world.attach;
    world.attach=function(map,...args){
     window.acceptanceMap=map;
     world.attach=attach;
     return attach.call(this,map,...args);
    };
   }});
  });
  await page.goto('https://piri.akcin.net/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>document.documentElement.dataset.delivery&&performance.getEntriesByName('piri-first-idle').length,{},{timeout:60000});
  console.log('Live delivery:',await page.locator('html').getAttribute('data-delivery'));
  assert.equal(await page.locator('#panel > details').first().getAttribute('id'),'section-infrastructure');
  assert.equal(await page.locator('html').getAttribute('data-delivery'),'tiles');
  await page.locator('#q').fill('2Africa');
  await page.waitForFunction(()=>!document.getElementById('results').hidden&&document.getElementById('results').textContent.includes('2Africa'),{},{timeout:15000});
  await page.locator('#q').press('Escape');
  await page.locator('#section-satellites > summary').click();
  await page.locator('#satellites').check();
  await page.waitForFunction(()=>document.querySelectorAll('#satellite-category option').length>2,{},{timeout:30000});
  const categories=await page.locator('#satellite-category option').evaluateAll(a=>a.map(o=>({value:o.value,label:o.textContent})));
  console.log('Live satellite categories:',JSON.stringify(categories));
  console.log('Live coverage:',await page.locator('#satellite-coverage').textContent());
  const nonStarlink=categories.find(c=>!['all','starlink'].includes(c.value));
  assert.ok(nonStarlink,'Non-Starlink constellation selectable');
  await page.locator('#satellite-category').selectOption(nonStarlink.value);
  await page.waitForFunction(()=>{const m=document.getElementById('sat-matches').textContent.match(/^([\d,]+) visible/);return m&&Number(m[1].replaceAll(',',''))>0},{},{timeout:20000});
  console.log('Live non-Starlink matches:',await page.locator('#sat-matches').textContent());
  // The count alone cannot prove that the filtered points were drawn.
  // Locate a rendered point in the unobstructed canvas and click like a visitor.
  assert.equal(await page.locator('[data-hazard]:checked').count(),0);
  const count=Number(nonStarlink.label.match(/\(([\d,]+)\)$/)[1].replaceAll(',',''));
  assert.equal(await page.locator('#sat-matches').textContent().then(s=>Number(s.split(' ')[0].replaceAll(',',''))),count);
  // Wait for the GeoJSON worker to apply the filter, then click a marker center.
  const point=await page.waitForFunction(category=>{
   const map=window.acceptanceMap;
   if(!map?.isSourceLoaded('world-satellites'))return false;
   const opts={layers:['starlink-point']};
   const points=map.queryRenderedFeatures(undefined,opts);
   if(!points.length||!points.every(f=>f.properties.constellation===category))return false;
   const canvas=map.getCanvas(),rect=canvas.getBoundingClientRect();
   for(const f of points){
    const p=map.project(f.geometry.coordinates);
    const x=Math.round(rect.left+p.x),y=Math.round(rect.top+p.y);
    if(x<460||x>1050||y<150||y>650||document.elementFromPoint(x,y)!==canvas)continue;
    const hit=map.queryRenderedFeatures([x-rect.left,y-rect.top],opts)[0];
    if(hit?.properties.name===f.properties.name)
     return {x,y,name:f.properties.name,id:String(f.properties.event_id),rendered:points.length};
   }
   return false;
  },nonStarlink.value,{timeout:30000,polling:300}).then(h=>h.jsonValue()).catch(async e=>{
   console.error('Map diagnostic:',await page.evaluate(()=>{
    const m=window.acceptanceMap;
    return {attached:!!m,layer:!!m?.getLayer('starlink-point'),source:m?.querySourceFeatures('world-satellites').length,
     rendered:m?.queryRenderedFeatures(undefined,{layers:['starlink-point']}).length};
   }),errors);
   throw e;
  });
  console.log('Live filtered marker:',point);
  assert.ok(point.name&&!/^STARLINK/i.test(point.name)&&/^\d+$/.test(point.id));
  await page.mouse.click(point.x,point.y);
  const popup=page.locator('.world-popup');
  await popup.waitFor({state:'visible',timeout:5000});
  assert.equal(await popup.locator('strong').innerText(),point.name);
  assert.ok((await popup.innerText()).includes('Catalog ID: '+point.id));
  console.log('Live satellite map click:',point.name,point.id);
  assert.deepEqual(errors,[]);
  console.log('Production browser acceptance passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
