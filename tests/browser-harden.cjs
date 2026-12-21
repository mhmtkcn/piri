/* Failure paths: no WebGL, base map unreachable, blocked storage, bad link parameters. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {server}=require('./performance-server.cjs');
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  async function open(path,{init,style=true}={}){
   const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   if(init)await page.addInitScript(init);
   await page.route('https://tiles.openfreemap.org/styles/**',r=>style?r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#dde'}}]}}):r.abort());
   await page.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
   await page.goto(url+path);return {page,errors};
  }
  const ready=page=>page.waitForFunction(()=>performance.getEntriesByName('piri-infrastructure-ready').length>0,{},{timeout:45000});

  // No WebGL: the menu says why instead of "Loading infrastructure…".
  let {page,errors}=await open('',{init:()=>{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:g.call(this,t,...a)}}});
  await page.waitForFunction(()=>/WebGL/.test(document.getElementById('map-ready').textContent),{},{timeout:15000});
  assert.deepEqual(errors,[]);await page.close();

  // Base map unreachable: infrastructure still loads on a plain background, with a note; Night still switches.
  ({page,errors}=await open('',{style:false}));await ready(page);
  assert.equal(await page.locator('#basemap-note').isVisible(),true);
  await page.click('#night');
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='night');
  assert.deepEqual(errors,[]);await page.close();

  // Blocked storage and a stored value that isn't a theme both open in Day.
  for(const init of [()=>{Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})},()=>localStorage.setItem('piri-theme','purple')]){
   ({page,errors}=await open('',{init}));await ready(page);
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'day');
   assert.deepEqual(errors,[]);await page.close();
  }

  // Link parameters that can't be used are dropped from the address.
  ({page,errors}=await open('?asn=abc&country=zz&org=1x&sel=cable:nope'));await ready(page);
  await page.waitForFunction(()=>location.search==='',{},{timeout:10000});
  assert.deepEqual(errors,[]);await page.close();
  console.log('failure-path checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
