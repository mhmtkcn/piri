/* v1.0.1 UX: shareable links, typed network suggestions, linked cards, Escape, country view. */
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
  const ready=async()=>{await page.waitForFunction(()=>performance.getEntriesByName('piri-first-idle').length>0,{},{timeout:45000})};
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:url.slice(0,-1)});
  await page.goto(url);await ready();

  // Infrastructure comes first in the menu.
  assert.equal(await page.locator('#panel > details').first().getAttribute('id'),'section-incidents');

  // Selecting a cable writes a link; the card has actions and linked landing stations.
  await page.locator('#q').fill('2Africa');await page.locator('#q').press('Enter');
  await page.waitForFunction(()=>document.querySelector('#detail h2')?.textContent.includes('2Africa'),{},{timeout:15000});
  assert.equal(new URL(page.url()).searchParams.get('sel'),'cable:2africa');
  assert.equal(await page.locator('#detail [data-act="zoom"]').count(),1);
  assert.match(await page.locator('#detail .detail-actions a').getAttribute('href'),/submarinecablemap\.com\/submarine-cable\/2africa$/);
  assert.ok(await page.locator('#detail [data-go^="landing:"]').count()>=40,'2Africa lists its landing stations as links');
  assert.equal(await page.locator('#detail dd',{hasText:/^Unknown$/}).count(),0,'No "Unknown" shown as a fact');

  // Copy link puts the current address on the clipboard.
  await page.locator('#detail [data-act="copy"]').click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),page.url());

  // Following a landing link selects the station and shows what is nearby.
  await page.locator('#detail [data-more]').click();
  await page.locator('#detail [data-go^="landing:"]',{hasText:'Marseille'}).first().click();
  await page.waitForFunction(()=>document.querySelector('#detail .kind')?.textContent==='Cable landing station',{},{timeout:15000});
  assert.match(new URL(page.url()).searchParams.get('sel'),/^landing:marseille/);
  assert.ok(await page.locator('#detail .nearby [data-go^="fac:"]').count()>0,'Marseille has data centers nearby');

  // Escape closes the card first (and drops it from the link); the menu stays open.
  await page.locator('#map').click({position:{x:5,y:5},trial:true});
  await page.evaluate(()=>document.activeElement?.blur());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#detail').isHidden(),true);
  assert.equal(await page.locator('#panel').isVisible(),true);
  assert.equal(new URL(page.url()).searchParams.get('sel'),null);

  // A shared link restores the selection on a fresh visit, keeping the sender's camera.
  const shared=url+'?sel=cable:seabras-1#4/-10/-30';
  const fresh=await browser.newPage({viewport:{width:1280,height:800}});
  await fresh.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
  await fresh.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
  fresh.on('pageerror',e=>errors.push(e.message));
  await fresh.goto(shared);
  await fresh.waitForFunction(()=>document.querySelector('#detail h2')?.textContent.includes('Seabras-1'),{},{timeout:45000});
  assert.equal(new URL(fresh.url()).searchParams.get('sel'),'cable:seabras-1');

  // Typing an AS number offers the network right away; picking it draws the footprint and links it.
  const network=await page.evaluate(()=>fetch('data/network-search.json').then(r=>r.json()).then(d=>d.asn[0]));
  await page.locator('#q').fill('AS'+network[0]);
  await page.waitForFunction(n=>[...document.querySelectorAll('#results li[data-kind="network"]')].some(li=>li.textContent.includes(n)),String(network[1]),{timeout:15000});
  await page.locator('#results li[data-kind="network"]').first().click();
  await page.waitForFunction(()=>!document.getElementById('ni-focus-bar').hidden,{},{timeout:20000});
  assert.equal(new URL(page.url()).searchParams.get('asn'),String(network[0]));

  // The second network must have mapped sites, so the footprint bar (and its Clear button) shows.
  const other=await page.evaluate(n=>fetch('data/network-catalog.json').then(r=>r.json()).then(d=>d.networks.find(x=>x[0]!==n&&x[5].length>=3)[0]),network[0]);
  const query=page.locator('#q');
  await query.fill('AS'+other);
  await query.press('Enter');
  const expectNetwork=async asn=>{
    await page.waitForFunction(n=>(document.querySelector('#ni-profile h3')?.textContent||'').startsWith('AS'+n+' '),asn);
    assert.equal(new URL(page.url()).searchParams.get('asn'),String(asn));
    assert.equal(await page.locator('#ni-results button').count(),0);
    assert.equal(await page.locator('#ni-country').inputValue(),'');
  };
  await expectNetwork(other);
  await page.goBack();
  await expectNetwork(network[0]);
  await page.goForward();
  await expectNetwork(other);
  await query.fill('AS'+network[0]);
  await page.locator('#results li[data-kind="network"]').first().waitFor({state:'visible'});
  await query.fill('');
  await query.press('Enter');
  await expectNetwork(other);

  // Country view: linked, synced select, cables lit, and it zooms without pressing Fit.
  await page.locator('#ni-focus-clear').click();
  assert.equal(new URL(page.url()).searchParams.get('asn'),null);
  const before=await page.evaluate(()=>location.hash);
  await page.selectOption('#ni-country','BR');
  await page.waitForFunction(()=>document.getElementById('ni-focus-name').textContent==='Brazil',{},{timeout:15000});
  await page.waitForFunction(b=>location.hash!==b,before,{timeout:10000});
  assert.equal(new URL(page.url()).searchParams.get('country'),'BR');
  assert.ok(Number((await page.locator('#ni-profile dd').nth(2).textContent()).replace(/\D/g,''))>0,'Brazil lists cables');
  assert.equal(await page.locator('#ni-focus-copy').count(),1);

  // A shared network link draws its footprint at start-up (v1.0.1 regression).
  const net=await browser.newPage({viewport:{width:1280,height:800}});
  await net.route('https://tiles.openfreemap.org/styles/**',r=>r.fulfill({json:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#172638'}}]}}));
  await net.route('https://**/*',r=>r.request().url().startsWith('https://tiles.openfreemap.org/styles/')?r.fallback():r.abort());
  net.on('pageerror',e=>errors.push(e.message));
  await net.goto(url+'?asn='+network[0]);
  await net.waitForFunction(()=>!document.getElementById('ni-focus-bar').hidden&&document.getElementById('ni-focus-bar').dataset.layers==='ready',{},{timeout:45000});
  await net.close();

  // v1.0.3: the map has a text equivalent that follows the view, layers and filters.
  await page.locator('#ni-focus-clear').click();
  await page.evaluate(()=>{location.hash='#3/-15/-45'});
  await page.waitForFunction(()=>/^In this view: .*cable/.test(document.getElementById('list-summary').textContent),{},{timeout:15000});
  assert.equal(await page.locator('#map').getAttribute('aria-describedby'),'list-summary');
  await page.locator('#section-list > summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('#list-items [data-go^="cable:"]').length>0,{},{timeout:10000});
  const cablesInView=Number((await page.locator('#list-tabs button').first().textContent()).replace(/\D/g,''));
  assert.ok(cablesInView>0&&cablesInView<715,'Only cables in view are listed');
  await page.locator('#list-tabs button',{hasText:'Data centers'}).click();
  await page.locator('#list-items [data-go^="fac:"]').first().click();
  await page.waitForFunction(()=>document.querySelector('#detail .kind')?.textContent==='Data center',{},{timeout:15000});
  // Turning a layer off removes its tab (v1.0.4: types with nothing in view are hidden).
  await page.locator('#layers input[data-layer="ixps"]').uncheck();
  await page.waitForFunction(()=>![...document.querySelectorAll('#list-tabs button')].some(b=>/^Internet exchanges/.test(b.textContent)),{},{timeout:10000});
  await page.locator('#layers input[data-layer="ixps"]').check();

  // Filter changes are announced in one polite status region.
  await page.locator('#section-cables > summary').click();
  await page.locator('[data-cable-preset="all"]').click().catch(()=>{});
  await page.selectOption('#cable-owner',{index:1});
  await page.waitForFunction(()=>/cable systems shown\.$/.test(document.getElementById('announce').textContent),{},{timeout:5000});
  await page.locator('#clear-cable').click();

  // Search is an accessible combobox; the keyboard highlight is announced.
  await page.locator('#q').fill('Seabras');
  await page.waitForFunction(()=>!document.getElementById('results').hidden,{},{timeout:10000});
  assert.equal(await page.locator('#q').getAttribute('aria-expanded'),'true');
  assert.equal(await page.locator('#results').getAttribute('role'),'listbox');
  await page.locator('#q').press('ArrowDown');
  const activeId=await page.locator('#q').getAttribute('aria-activedescendant');
  assert.ok(activeId&&await page.locator('#'+activeId).getAttribute('aria-selected')==='true');
  await page.locator('#q').press('Escape');
  assert.equal(await page.locator('#q').getAttribute('aria-expanded'),'false');

  // Skip link opens the menu and focuses search.
  await page.locator('#panel-hide').click();
  await page.locator('.skip-link').first().focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'q');
  assert.equal(await page.locator('#panel').isVisible(),true);

  assert.deepEqual(errors,[]);
  console.log('v1.0.1 and v1.0.3 UX checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
