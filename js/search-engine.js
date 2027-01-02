/* Shared ranking logic and lazy worker, with synchronous compatibility fallback. */
(() => {
'use strict';
function rank(rows,term,cables=null,facilities=null){
 const q=norm(term),words=q.split(/\s+/),c=cables===null?null:new Set(cables),f=facilities===null?null:new Set(facilities);
 return rows.filter(r=>words.every(w=>r.hay.includes(w))&&(r.kind!=='cable'||!c||c.has(r.id))&&(r.kind!=='fac'||!f||f.has(r.id)))
 // A cable is best known by its short name: "sjc2" means "… Cable 2 (SJC2)".
 .map(r=>{const n=norm(r.name);return {r,score:(r.kind==='cable'&&n.endsWith('('+q+')')?2e6:n.startsWith(q)?1e6:0)+r.weight}})
 .sort((a,b)=>b.score-a.score).slice(0,30);
}
// Accents never matter in search: "dusseldorf" finds "Düsseldorf" and the other way round.
const PLAIN={ø:'o',đ:'d',ð:'d',ł:'l',ß:'ss',æ:'ae',œ:'oe',þ:'th',ı:'i'};
const norm=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[øđðłßæœþı]/g,c=>PLAIN[c]).trim();
function network(rows,q){
 const t=norm(q),a=/^(?:as\s*)?(\d+)$/.exec(t);
 if(a){const key=a[1].replace(/^0+(?=\d)/,'');const n=rows.find(r=>r[0]==='asn'&&r[1]===key);return n?[{kind:n[0],key:n[1],label:n[2]}]:[]}
 if(t.length<2)return [];
 return rows.filter(r=>r[3].includes(t)).map(r=>({kind:r[0],key:r[1],label:r[2],score:r[4]===t?(r[0]==='org'?-1:0):(r[0]==='org'?1:2)}))
 .sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label)).slice(0,50);
}
function expand(d){
 const rows=[];
 for(const [k,n,a] of d.asn){const key=String(k),name=norm(n);rows.push(['asn',key,'AS'+key+' · '+n,a?norm(n+' '+a):name,name])}
 for(const [k,n] of d.org){const name=norm(n);rows.push(['org',String(k),n+' · Organization',name,name])}
 return rows;
}
const api={norm,rank,network,expand};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
if(typeof document==='undefined'){
 let rows=[];
 self.onmessage=e=>{const m=e.data;try{
  if(m.type==='init'){rows=m.rows;return}
  if(m.type==='search')self.postMessage({id:m.id,hits:rank(rows,m.term,m.cables,m.facilities)});
 }catch(err){self.postMessage({id:m.id,error:String(err)})}};
 return;
}
const url=document.currentScript.src;
function client(rows){
 let worker=null,next=0,pending=null,disabled=false;
 const sync=(term,c,f)=>rank(rows,term,c,f);
 function cancel(){if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.resolve(null)}}
 function stop(){cancel();worker?.terminate();worker=null}
 function start(){
  if(worker||disabled||typeof Worker==='undefined')return;
  try{
   worker=new Worker(url);
   worker.onmessage=e=>{if(!pending||pending.id!==e.data.id)return;const p=pending;pending=null;clearTimeout(p.timer);p.resolve(e.data.error?null:e.data.hits)};
   worker.onerror=()=>{disabled=true;stop()};worker.postMessage({type:'init',rows});
  }catch{disabled=true;stop()}
 }
 function query(term,c,f){
  cancel();start();
  if(!worker)return Promise.resolve(sync(term,c,f));
  const id=++next;
  return new Promise(resolve=>{
   const timer=setTimeout(()=>{pending=null;disabled=true;stop();resolve(sync(term,c,f))},2000);
   pending={id,resolve,timer};
   try{worker.postMessage({type:'search',id,term,cables:c,facilities:f})}catch{disabled=true;stop()}
  });
 }
 return {query,sync,stop,cancel};
}
window.PiriSearch={...api,client};
})();
