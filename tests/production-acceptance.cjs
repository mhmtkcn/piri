/* Live public acceptance, no writes and no provider collection. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://piri.akcin.net/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>document.documentElement.dataset.delivery&&performance.getEntriesByName('piri-first-idle').length,{},{timeout:60000});
  console.log('Live delivery:',await page.locator('html').getAttribute('data-delivery'));
  assert.equal(await page.locator('#panel > details').first().getAttribute('id'),'section-views');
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
  const canvas=page.locator('#map canvas.maplibregl-canvas');
  const findPoint=()=>canvas.evaluate(el=>{
   const bounds=el.getBoundingClientRect();
   const hit=(a,b,c,d)=>window.PiriWorld.hasHit([[a,b],[c,d]]);
   function scan(x,y,w){
    if(!hit(x,y,x+w,y+w))return null;
    if(w<=1){
     const px=x+.5,py=y+.5;
     if(document.elementFromPoint(bounds.left+px,bounds.top+py)===el&&window.PiriWorld.hasHit([px,py]))
      return {x:bounds.left+px,y:bounds.top+py};
     return null;
    }
    const h=w/2;
    return scan(x,y,h)||scan(x+h,y,h)||scan(x,y+h,h)||scan(x+h,y+h,h);
   }
   return scan(448,128,512)||scan(960,256,256);
  });
  const expectedName=nonStarlink.value==='oneweb'?/^ONEWEB/i:/^(?!STARLINK).+/i;
  let selected='';
  // MapLibre updates the source asynchronously after the UI counter changes.
  for(let i=0;i<12;i++){
   const point=await findPoint();
   if(point){
    await page.mouse.click(point.x,point.y);
    const name=page.locator('.world-popup strong');
    try{
     await name.waitFor({state:'visible',timeout:1000});
     selected=await name.innerText();
     if(expectedName.test(selected))break;
     await page.locator('.maplibregl-popup:has(.world-popup) .maplibregl-popup-close-button').click();
    }catch(e){if(e.name!=='TimeoutError')throw e}
   }
   await page.waitForTimeout(350);
  }
  assert.match(selected,expectedName,'Click a rendered satellite in the filtered constellation');
  assert.match(await page.locator('.world-popup').innerText(),/Catalog ID:\s*\d+/);
  console.log('Live satellite map click:',selected);
  assert.deepEqual(errors,[]);
  console.log('Production browser acceptance passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
