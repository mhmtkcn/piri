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
  assert.deepEqual(errors,[]);
  console.log('Production browser acceptance passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
