/* Offline browser UI smoke tests: no external tiles or network data. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const allowed=new Set(['/index.html','/css/style.css','/js/menu.js','/icon.svg']);
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 const name=p==='/'?'/index.html':p;
 if(!allowed.has(name)){res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':'application/javascript'});return res.end('')}
 const mime=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'application/javascript';
 res.writeHead(200,{'Content-Type':mime});res.end(fs.readFileSync(path.join(root,name.slice(1))));
});
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
  const url='http://127.0.0.1:'+server.address().port+'/';
  await page.goto(url);
  await page.waitForFunction(()=>!!window.PiriMenu);
  await page.evaluate(()=>window.PiriMenu.attach({resize(){}}));
  assert.equal(await page.locator('#panel').isVisible(),true);
  assert.equal(await page.locator('#panel > details').first().getAttribute('id'),'section-infrastructure');
  assert.equal(await page.locator('#section-views').getAttribute('open'),'');
  assert.equal(await page.locator('#world-views [data-view]').count(),6);
  assert.ok((await page.locator('#map').boundingBox()).x>300);
  await page.locator('#panel-hide').click();
  assert.equal(await page.locator('#panel').isVisible(),false);
  assert.equal(await page.locator('#toggle-panel').getAttribute('aria-expanded'),'false');
  assert.equal((await page.locator('#map').boundingBox()).x,0);
  await page.locator('#toggle-panel').click();
  await page.locator('#section-hazards > summary').click();
  assert.equal(await page.locator('#section-hazards').getAttribute('open'),'');
  await page.locator('[data-hazard="earthquake"]').check();
  if(await page.locator('#section-cables').getAttribute('open')===null)await page.locator('#section-cables > summary').click();
  assert.equal(await page.locator('#section-cables').getAttribute('open'),'');
  await page.locator('#section-cables > summary').click();
  await page.waitForFunction(()=>localStorage.getItem('piri-section-section-cables')==='closed');
  await page.reload();
  await page.waitForFunction(()=>!!window.PiriMenu);
  assert.equal(await page.locator('#section-cables').getAttribute('open'),null);
  await page.locator('#panel-hide').click();
  await page.locator('#toggle-panel').focus();
  await page.keyboard.press('/');
  assert.equal(await page.locator('#q').evaluate(el=>document.activeElement===el),true);
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>matchMedia('(max-width: 700px)').matches);
  // First visit on a phone: the menu starts folded away so the map is visible.
  await page.waitForFunction(()=>document.getElementById('panel').classList.contains('collapsed'));
  assert.equal(await page.locator('#panel').isVisible(),false);
  assert.equal(await page.locator('#toggle-panel').isVisible(),true);
  assert.equal((await page.locator('#map').boundingBox()).width,390);
  assert.equal(await page.evaluate(()=>localStorage.getItem('piri-panel-mobile')),null);
  await page.locator('#toggle-panel').click();
  assert.equal(await page.locator('#panel > details').first().getAttribute('id'),'section-infrastructure');
  const box=await page.locator('#panel').boundingBox();
  assert.ok(box&&box.x>=0&&box.x+box.width<=390&&box.height<=844*.55);
  await page.locator('#panel-hide').click();
  assert.equal(await page.locator('#panel').isVisible(),false);
  assert.equal((await page.locator('#map').boundingBox()).width,390);
  await page.locator('#toggle-panel').click();
  assert.equal(await page.locator('#panel').isVisible(),true);
  // Once the visitor opens it, the phone layout remembers that.
  await page.reload();
  await page.waitForFunction(()=>!!window.PiriMenu);
  assert.equal(await page.locator('#panel').isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('Desktop and mobile menu browser checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
