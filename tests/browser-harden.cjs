/* Failure paths: no WebGL, base map unreachable, blocked storage, bad link parameters. */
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
