/* v1.0.6 polish: names without symbols, Day map palette, readable type, link focus. */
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
  await page.goto(url);
  await page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000});
  await page.evaluate(()=>document.querySelectorAll('details.panel-section').forEach(d=>d.open=true));

  // Every control's accessible name starts with a word, never a symbol (a "›" or "◈" would be read aloud).
  const cdp=await page.context().newCDPSession(page);const {nodes}=await cdp.send('Accessibility.getFullAXTree');
  const named=nodes.filter(n=>!n.ignored&&/^(button|link|DisclosureTriangle|combobox|checkbox)$/.test(n.role?.value||'')&&n.name?.value);
  const bad=named.filter(n=>!/^[\p{L}\p{N}]/u.test(n.name.value.trim())).map(n=>n.role.value+': '+n.name.value);
  assert.deepEqual(bad,[],'Control names start with a symbol');
  assert.ok(named.some(n=>n.name.value.trim()==='Infrastructure'),'Section names are just their titles');

  // The Search and explore button's name includes its visible word, so voice control can find it (WCAG 2.5.3).
  assert.match(await page.locator('#toggle-panel').getAttribute('aria-label'),/^Search and explore/);

  // The map follows the theme: an outline under cables and darker fibre and highlight on Day, none at night.
  const paint=()=>page.evaluate(()=>{const m=window.__piriMap||null;return m&&{casing:m.getPaintProperty('cables-casing','line-color'),fibre:m.getPaintProperty('fibre','line-color'),hl:m.getPaintProperty('cables-hl','line-color')}});
  const norm=v=>String(v).replace(/\s/g,'').toLowerCase();
  let p=await paint();assert.ok(p,'map handle for tests');
  assert.equal(norm(p.casing),'rgba(0,0,0,0)');assert.equal(norm(p.fibre),'#ff9f43');assert.equal(norm(p.hl),'#ffffff');
  await page.locator('#day').click();
  await page.waitForFunction(()=>{const m=window.__piriMap;try{return String(m.getPaintProperty('fibre','line-color')).toLowerCase()==='#b45309'}catch{return false}},{},{timeout:15000});
  p=await paint();assert.equal(norm(p.casing),'#142b3d');assert.equal(norm(p.hl),'#0b1020');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.sw-fibre')).backgroundColor),'rgb(180, 83, 9)','legend swatch matches the Day map');
  await page.locator('#night').click();
  await page.waitForFunction(()=>{const m=window.__piriMap;try{return String(m.getPaintProperty('fibre','line-color')).toLowerCase()==='#ff9f43'}catch{return false}},{},{timeout:15000});
  assert.equal(norm((await paint()).casing),'rgba(0,0,0,0)');

  // No panel text under 12px, and type follows the browser's text-size setting.
  const smallest=await page.evaluate(()=>Math.min(...[...document.querySelectorAll('#panel *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>parseFloat(getComputedStyle(e).fontSize))));
  assert.ok(smallest>=12,'smallest panel text is '+smallest+'px');
  const before=await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('#panel .tag')).fontSize));
  await page.addStyleTag({content:'html{font-size:20px}'});
  const after=await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('#panel .tag')).fontSize));
  assert.ok(after>before,'text scales with the root font size');
  await page.addStyleTag({content:'html{font-size:100%}'});

  // Links get the same accent focus ring as buttons.
  await page.locator('footer a').first().focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
  const ring=await page.evaluate(()=>{const cs=getComputedStyle(document.activeElement);return [document.activeElement.tagName,cs.outlineStyle,cs.outlineWidth]});
  assert.deepEqual(ring,['A','solid','2px']);

  assert.deepEqual(errors,[]);
  console.log('v1.0.6 polish checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
