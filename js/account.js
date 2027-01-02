/* Accounts: sign in, ask for access (invite or approval), change password, sign out.
   Talks to the piri-accounts service at /api/account/. When that service isn't deployed the
   account button stays hidden and nothing else changes.
   Other scripts read window.PiriAccount.user and listen for the 'piri-account' event to gate features. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),API='/api/account/';
 const state={user:null,available:false};
 let resolveReady;const ready=new Promise(r=>{resolveReady=r});

 async function call(path,payload){
  const opt=payload===undefined?{cache:'no-store'}:{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)};
  let r;try{r=await fetch(API+path,{...opt,credentials:'same-origin',signal:AbortSignal.timeout(20000)})}catch{return {ok:false,status:0,data:{error:'The account service is not reachable. Try again in a minute.'}}}
  let data={};if((r.headers.get('content-type')||'').startsWith('application/json')){try{data=await r.json()}catch{}}
  return {ok:r.ok,status:r.status,data,json:(r.headers.get('content-type')||'').startsWith('application/json')};
 }
 function set(user){
  state.user=user||null;
  const btn=$('account-open');
  if(btn){const label=state.user?'Account: '+state.user:'Sign in';btn.setAttribute('aria-label',label);btn.title=label;btn.textContent=label;btn.classList.toggle('signed-in',!!state.user)}
  document.documentElement.toggleAttribute('data-signed-in',!!state.user);
  window.dispatchEvent(new CustomEvent('piri-account',{detail:{user:state.user}}));
 }

 const VIEWS=['signin','request','me','password'];
 const TITLES={signin:'Sign in',request:'Ask for access',me:'Your account',password:'Change password'};
 function show(view,note){
  for(const v of VIEWS){const el=$('acct-'+v);if(el)el.hidden=v!==view}
  $('account-title').textContent=TITLES[view];
  if(view==='me')$('acct-name').textContent=state.user||'';
  if(view==='password')$('acct-password').elements.username.value=state.user||''; // lets password managers update the right entry
  for(const m of document.querySelectorAll('#account .acct-msg')){m.textContent='';m.classList.remove('ok')}
  if(note){const m=document.querySelector('#acct-'+view+' .acct-msg');if(m){m.textContent=note;m.classList.add('ok')}}
  const first=document.querySelector('#acct-'+view+' input, #acct-'+view+' button');
  first?.focus(); // now, not on the next frame: typing that starts at once must land here
 }
 function open(){const d=$('account');if(!d.open)d.showModal();show(state.user?'me':'signin')}

 function busy(form,on){for(const el of form.elements)el.disabled=on;form.setAttribute('aria-busy',String(on))}
 function fail(form,text){const m=form.querySelector('.acct-msg');m.classList.remove('ok');m.textContent=text}
 const values=form=>Object.fromEntries(new FormData(form).entries());

 async function submit(form,fn){
  // Say what's missing in the form's own message line (read out by screen readers), not in a browser bubble.
  for(const f of form.elements)f.removeAttribute?.('aria-invalid');
  const bad=[...form.elements].find(f=>f.willValidate&&!f.checkValidity());
  if(bad){bad.setAttribute('aria-invalid','true');const name=bad.closest('label')?.firstChild?.textContent?.trim()||'This field';
   form.querySelector('.acct-msg').textContent=name+': '+(bad.validity.valueMissing?'please fill this in.':bad.validationMessage);bad.focus();return}
  const v=values(form); // read before disabling: disabled fields are left out of FormData
  busy(form,true);
  try{await fn(v)}finally{busy(form,false)}
 }
 function wire(){
  const dialog=$('account');
  $('account-open').onclick=open;
  dialog.addEventListener('click',e=>{
   if(e.target===dialog||e.target.closest('[data-close]'))dialog.close();
   const go=e.target.closest('[data-view]');if(go)show(go.dataset.view);
  });
  // Escape closes only the dialog; without this the page's own Escape shortcut would also act.
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation()});
  dialog.addEventListener('close',()=>{for(const f of dialog.querySelectorAll('form'))f.reset()});

  $('acct-signin').onsubmit=e=>{e.preventDefault();submit(e.target,async v=>{
   const r=await call('login',{username:v.username,password:v.password});
   if(r.ok){set(r.data.user);show('me')}
   else fail(e.target,r.data.error||'Sign-in failed.');
  })};
  // With an invite code the account is made at once; without one it is a request that waits for approval.
  const invite=$('acct-request').elements.invite;invite.oninput=()=>{$('acct-request-submit').textContent=invite.value.trim()?'Create account':'Send request'};
  $('acct-request').onsubmit=e=>{e.preventDefault();submit(e.target,async v=>{
   if(v.password!==v.confirm)return fail(e.target,'The two passwords are different.');
   const payload={username:v.username,password:v.password};if(v.invite.trim())payload.invite=v.invite.trim();
   const r=await call('register',payload);
   if(r.status===201){set(r.data.user);show('me','Your account is ready.')}
   else if(r.status===202){e.target.reset();show('signin','Request sent. You can sign in once it is approved.')}
   else fail(e.target,r.data.error||'The request failed.');
  })};
  $('acct-password').onsubmit=e=>{e.preventDefault();submit(e.target,async v=>{
   if(v.new!==v.confirm)return fail(e.target,'The two new passwords are different.');
   const r=await call('password',{current:v.current,new:v.new});
   if(r.ok){e.target.reset();show('me','Password changed. Other devices are signed out.')}
   else if(r.status===401){set(null);show('signin','Your session ended. Sign in again.')}
   else fail(e.target,r.data.error||'The change failed.');
  })};
  $('acct-signout').onclick=async()=>{
   const r=await call('logout',{});
   if(r.ok||r.status===401){set(null);$('account').close()}
   else fail($('acct-me'),r.data.error||'Sign-out failed.');
  };
 }

 async function init(){
  const r=await call('me');
  // Only a JSON answer of 200 or 401 means the service is there; a 404 page means it is not deployed.
  if(r.json&&(r.status===200||r.status===401)){
   state.available=true;wire();$('account-open').hidden=false;set(r.status===200?r.data.user:null);
  }
  resolveReady(state);
 }
 window.PiriAccount={get user(){return state.user},get available(){return state.available},ready,open};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
