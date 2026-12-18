/* Account dialog: hidden without the service; sign in, wrong password, ask for access, sign out, keyboard. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname,rel=pathname==='/'?'index.html':pathname.slice(1),file=path.resolve(root,rel);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404,{'Content-Type':'text/html'});return res.end('<h1>404</h1>')}
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
});
// A stand-in for piri-accounts with the same answers.
function mockService(page){
 const s={user:null,users:{mehmet:{password:'correct horse battery',status:'active'}},calls:[]};
 const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 return page.route('**/api/account/*',async route=>{
  const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON?.()||{};
  s.calls.push({name,method:req.method(),contentType:req.headers()['content-type']||''});
  if(name==='me')return s.user?json(route,200,{user:s.user}):json(route,401,{user:null});
  if(name==='login'){const u=s.users[body.username];
   if(!u||u.password!==body.password)return json(route,401,{error:'Wrong username or password.'});
   if(u.status==='pending')return json(route,403,{error:'Your account is waiting for approval.',status:'pending'});
   s.user=body.username;return json(route,200,{user:s.user})}
  if(name==='register'){if(s.users[body.username])return json(route,409,{error:'That username is taken.'});
   if(body.invite==='GOOD-CODE'){s.users[body.username]={password:body.password,status:'active'};s.user=body.username;return json(route,201,{user:s.user,status:'active'})}
   if(body.invite)return json(route,400,{error:'That invite code is not valid or has been used.'});
   s.users[body.username]={password:body.password,status:'pending'};return json(route,202,{user:null,status:'pending'})}
  if(name==='logout'){s.user=null;return json(route,200,{user:null})}
  return json(route,404,{error:'Not found.'});
 }).then(()=>s);
}
(async()=>{
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/?tiles=0';
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const open=async withService=>{
   const page=await browser.newPage({viewport:{width:1280,height:800},colorScheme:'dark'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('https://**/*',r=>r.abort());
   const s=withService?await mockService(page):null;
   await page.goto(url);
   await page.waitForFunction(()=>window.PiriAccount,{},{timeout:20000});
   await page.evaluate(()=>window.PiriAccount.ready);
   return {page,errors,s};
  };

  // No service deployed (the static site answers 404 with HTML): nothing appears.
  {const {page,errors}=await open(false);
   assert.equal(await page.locator('#account-open').isHidden(),true);
   assert.equal(await page.evaluate(()=>window.PiriAccount.available),false);
   assert.deepEqual(errors,[]);await page.close();}

  const {page,errors,s}=await open(true);
  const btn=page.locator('#account-open');
  assert.equal(await btn.isVisible(),true);
  assert.equal(await btn.getAttribute('aria-label'),'Sign in');

  // Wrong password: an error message, dialog stays open.
  await btn.click();
  assert.equal(await page.locator('#account').evaluate(d=>d.open),true);
  assert.equal(await page.locator('#account-title').textContent(),'Sign in');
  assert.equal(await page.evaluate(()=>document.activeElement.name),'username');
  await page.fill('#acct-signin [name=username]','mehmet');
  await page.fill('#acct-signin [name=password]','not it at all');
  await page.click('#acct-signin .acct-primary');
  await page.waitForFunction(()=>document.querySelector('#acct-signin .acct-msg').textContent.includes('Wrong'));
  assert.ok(s.calls.some(c=>c.name==='login'&&c.contentType.startsWith('application/json')),'login posts JSON');

  // Right password: signed in, button reflects it, event fired.
  await page.evaluate(()=>{window.__events=[];addEventListener('piri-account',e=>window.__events.push(e.detail.user))});
  await page.fill('#acct-signin [name=password]','correct horse battery');
  await page.click('#acct-signin .acct-primary');
  await page.waitForFunction(()=>!document.getElementById('acct-me').hidden);
  assert.equal(await page.locator('#acct-name').textContent(),'mehmet');
  assert.equal(await btn.getAttribute('aria-label'),'Account: mehmet');
  assert.deepEqual(await page.evaluate(()=>window.__events),['mehmet']);
  assert.equal(await page.evaluate(()=>window.PiriAccount.user),'mehmet');

  // Escape closes; the password field is cleared.
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.getElementById('account').open);
  // The close event (which clears the forms) fires a moment after the dialog closes.
  await page.waitForFunction(()=>document.querySelector('#acct-signin [name=password]').value==='');

  // Sign out.
  await btn.click();await page.click('#acct-signout');
  await page.waitForFunction(()=>!document.getElementById('account').open);
  assert.equal(await btn.getAttribute('aria-label'),'Sign in');
  assert.equal(await page.evaluate(()=>window.PiriAccount.user),null);

  // Ask for access without an invite: goes to approval, back on the sign-in view with a note.
  await btn.click();await page.click('#acct-signin [data-view=request]');
  assert.equal(await page.locator('#account-title').textContent(),'Ask for access');
  await page.fill('#acct-request [name=username]','newperson');
  await page.fill('#acct-request [name=password]','a long enough one');
  await page.fill('#acct-request [name=confirm]','a different one!!');
  await page.click('#acct-request .acct-primary');
  assert.match(await page.locator('#acct-request .acct-msg').textContent(),/different/);
  await page.fill('#acct-request [name=confirm]','a long enough one');
  await page.click('#acct-request .acct-primary');
  await page.waitForFunction(()=>!document.getElementById('acct-signin').hidden);
  assert.match(await page.locator('#acct-signin .acct-msg').textContent(),/approved/);
  // Pending account cannot sign in yet.
  await page.fill('#acct-signin [name=username]','newperson');
  await page.fill('#acct-signin [name=password]','a long enough one');
  await page.click('#acct-signin .acct-primary');
  await page.waitForFunction(()=>document.querySelector('#acct-signin .acct-msg').textContent.includes('approval'));

  // With a good invite the account works at once.
  await page.click('#acct-signin [data-view=request]');
  await page.fill('#acct-request [name=username]','invited');
  await page.fill('#acct-request [name=password]','another long one');
  await page.fill('#acct-request [name=confirm]','another long one');
  await page.fill('#acct-request [name=invite]','GOOD-CODE');
  await page.click('#acct-request .acct-primary');
  await page.waitForFunction(()=>!document.getElementById('acct-me').hidden);
  assert.equal(await page.locator('#acct-name').textContent(),'invited');

  // Text stays readable at small sizes and the dialog fits a phone.
  await page.setViewportSize({width:375,height:700});
  const box=await page.locator('#account').boundingBox();
  assert.ok(box.width<=375-16&&box.x>=0,'dialog fits a phone screen');
  assert.deepEqual(errors,[]);
  console.log('account browser test passed');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
