/* v1.0.5: phone sheet, detail card, contrast of skip link and attribution, text pages. */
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
const ratio=()=>{const lum=c=>{const m=c.match(/[\d.]+/g);const [r,g,b]=m.slice(0,3).map(v=>{v=v/255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*r+.7152*g+.0722*b};
 return (fg,bg)=>{const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}};
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const phone=await browser.newContext({viewport:{width:390,height:664},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'dark'});
  const page=await phone.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));

  // A shared selection opens with the card itself at the top of the bottom sheet.
  await page.goto(url+'?sel=cable:2africa');
  await page.waitForSelector('#detail:not([hidden]) h2',{timeout:30000});
  await page.waitForTimeout(800);
  // The sheet opens low (peek) with the card right under its handle; the handle raises it.
  const measure=()=>page.evaluate(()=>{const p=document.getElementById('panel').getBoundingClientRect(),h=document.getElementById('sheet-handle').getBoundingClientRect(),d=document.getElementById('detail').getBoundingClientRect(),c=document.querySelector('#detail .close').getBoundingClientRect();
   return {offset:d.top-h.bottom,visible:Math.min(d.bottom,p.bottom)-Math.max(d.top,h.bottom),sheet:p.height,close:[c.width,c.height],peek:document.documentElement.classList.contains('sheet-peek')}});
  let card=await measure();
  assert.ok(card.peek,'A selection opens the sheet low');
  assert.ok(card.offset>=-1&&card.offset<=24,'Detail card starts right under the handle ('+card.offset+')');
  assert.ok(card.visible>=150,'The low sheet still shows the top of the card ('+card.visible+')');
  assert.ok(card.close[0]>=44&&card.close[1]>=44,'Close button is a 44px target');
  const low=card.sheet;
  await page.locator('#sheet-handle').click();await page.waitForTimeout(300);
  card=await measure();
  assert.ok(!card.peek&&card.sheet>low+60,'The handle raises the sheet ('+low+' → '+card.sheet+')');
  await page.locator('#sheet-handle').click();await page.waitForTimeout(300);

  // Map controls sit above the open sheet, never on top of it.
  const overlap=await page.evaluate(()=>{const p=document.getElementById('panel').getBoundingClientRect();
   return [...document.querySelectorAll('.maplibregl-ctrl-bottom-right .maplibregl-ctrl,.maplibregl-ctrl-bottom-left .maplibregl-ctrl')].some(c=>{const r=c.getBoundingClientRect();return r.height&&r.bottom>p.top+1})});
  assert.equal(overlap,false,'Scale and attribution stay above the sheet');

  // Night mode: skip link and attribution text meet WCAG AA.
  const colors=await page.evaluate(()=>{const solid=e=>{while(e){const c=getComputedStyle(e).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return c;e=e.parentElement}return getComputedStyle(document.body).backgroundColor};
   const s=document.querySelector('.skip-link'),a=document.querySelector('.maplibregl-ctrl-attrib');
   return {skip:[getComputedStyle(s).color,getComputedStyle(s).backgroundColor],attrib:a?[getComputedStyle(a).color,solid(a)]:null}});
  const r=ratio();
  assert.ok(r(...colors.skip)>=4.5,'Skip link contrast '+r(...colors.skip).toFixed(2));
  if(colors.attrib)assert.ok(r(...colors.attrib)>=4.5,'Attribution contrast '+r(...colors.attrib).toFixed(2));

  // Swiping the sheet scrolls it; it does not move the map.
  await page.evaluate(()=>document.getElementById('panel').scrollTop=0);
  const box=await page.locator('#panel').boundingBox(),cdp=await phone.newCDPSession(page),hash=await page.evaluate(()=>location.hash);
  const t=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:box.x+box.width/2,y}]});
  await t('touchStart',box.y+box.height*.8);for(let i=1;i<=8;i++)await t('touchMove',box.y+box.height*.8-i*25);await t('touchEnd');
  await page.waitForTimeout(600);
  assert.ok(await page.evaluate(()=>document.getElementById('panel').scrollTop>0),'Sheet scrolled');
  assert.equal(await page.evaluate(()=>location.hash),hash,'Map did not move');

  // Text pages: themed, no sideways scrolling on a phone.
  for(const p of ['web/credits.html','404.html']){
   await page.goto(url+p);
   const s=await page.evaluate(()=>({sideways:document.documentElement.scrollWidth>innerWidth,bg:getComputedStyle(document.body).backgroundColor}));
   assert.equal(s.sideways,false,p+' fits the phone');
   assert.equal(s.bg,'rgb(11, 16, 32)',p+' uses the Night background');
  }
  assert.deepEqual(errors,[]);
  console.log('v1.0.5 phone checks passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
