/* P0 intelligence: exact-ID joins and an on-demand catalog, no browser upstream calls. */
(() => {
'use strict';
const id=v=>String(v),uniq=a=>[...new Set(a.map(id))], norm=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function model(doc){
 if(doc?.schema!==1||!Array.isArray(doc.networks)||!doc.organizations||!doc.facilities||!doc.exchanges)throw Error('Invalid network catalog');
 const nets=doc.networks.map(([asn,name,org,aka,type,fac,ix])=>({asn,name,org:id(org),aka,type,fac:uniq(fac),ix:uniq(ix)}));
 const asns=new Map(),byOrg=new Map(),byIx=new Map(),byCountry=new Map(),ownedFac=new Map(),ownedIx=new Map();
 const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
 for(const [k,r] of Object.entries(doc.facilities))add(ownedFac,id(r[1]),k);
 for(const [k,r] of Object.entries(doc.exchanges))add(ownedIx,id(r[1]),k);
 for(const n of nets){asns.set(id(n.asn),n);add(byOrg,n.org,n);for(const k of n.ix)add(byIx,k,n);
  const countries=new Set([...n.fac.map(k=>doc.facilities[k]?.[3]),...n.ix.map(k=>doc.exchanges[k]?.[3])].filter(Boolean));
  for(const c of countries)add(byCountry,c,n);
 }
 const orgName=k=>doc.organizations[k]?.name||'Unknown organization';
 function search(q){
  const t=norm(q),a=/^(?:as\s*)?(\d+)$/.exec(t);
  if(a){const n=asns.get(a[1]);return n?[{kind:'asn',key:id(n.asn),label:'AS'+n.asn+' · '+n.name}]:[]}
  if(t.length<2)return [];
  const found=[];
  for(const n of nets)if(norm(n.name+' '+n.aka).includes(t))found.push({kind:'asn',key:id(n.asn),label:'AS'+n.asn+' · '+n.name,score:norm(n.name)===t?0:2});
  for(const [k,o] of Object.entries(doc.organizations))if(norm(o.name).includes(t))found.push({kind:'org',key:k,label:o.name+' · Organization',score:norm(o.name)===t?-1:1});
  return found.sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label)).slice(0,50);
 }
 function footprint(kind,key){
  const ns=kind==='asn'?[asns.get(id(key))].filter(Boolean):byOrg.get(id(key))||[];
  const fac=uniq(ns.flatMap(n=>n.fac)),ix=uniq(ns.flatMap(n=>n.ix));
  return {networks:ns,fac,ix,ownedFac:kind==='org'?ownedFac.get(id(key))||[]:[],ownedIx:kind==='org'?ownedIx.get(id(key))||[]:[],
    countries:uniq([...fac.map(k=>doc.facilities[k]?.[3]),...ix.map(k=>doc.exchanges[k]?.[3])].filter(Boolean))};
 }
 return {doc,nets,asns,byOrg,byIx,byCountry,orgName,search,footprint};
}
function countrySummary(data,code,name){
 const fac=data.facilities.features.filter(f=>f.properties.country===code),ix=data.ixps.features.filter(f=>f.properties.country===code);
 // A cable matches when its record lists the country, or when one of its landing stations
 // (named "City, Country") is in it. Both are explicit evidence; names are never guessed from.
 const landed=new Set((data.landing?.features||[]).filter(f=>[norm(code),norm(name)].includes(norm(String(f.properties.name||'').split(',').pop()))).map(f=>id(f.properties.id)));
 const cable=data.cables.features.filter(f=>{let v=f.properties.countries; if(typeof v==='string'){try{v=JSON.parse(v)}catch{v=v.split(',')}}return (Array.isArray(v)&&v.some(c=>[norm(code),norm(name)].includes(norm(c))))||String(f.properties.landing_ids||'').split(',').some(k=>landed.has(k))});
 const fibre=data.fibre.features.filter(f=>[norm(code),norm(name)].includes(norm(f.properties.country)));
 return {fac,ix,cable,fibre};
}
const api={model,countrySummary};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
const $=s=>document.getElementById(s),EMPTY={type:'FeatureCollection',features:[]};
let ctx,db,pending,token=0,focus=EMPTY,lastList=[],listOffset=0,filterText='',listLabel='';
function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function action(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
function note(text){$('ni-status').textContent=text}
function clear(){token++;focus=EMPTY;ctx?.map.getSource('intelligence-focus')?.setData(focus);$('ni-profile').replaceChildren();$('ni-results').replaceChildren();$('ni-list').replaceChildren();$('ni-list-controls').hidden=true;lastList=[];note('')}
function open(){ $('section-networks').open=true;window.PiriMenu?.showDetail();$('section-networks').scrollIntoView({block:'nearest'}); }
async function load(){
 if(db)return db;
 if(!pending){note('Loading public network catalog…');pending=fetch('data/network-catalog.json',{cache:'no-cache',signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(d=>{db=model(d);note('PeeringDB snapshot · '+d.observed_at.slice(0,10));return db}).finally(()=>pending=null)}
 return pending;
}
function install(){
 const map=ctx.map;if(!map.isStyleLoaded())return;
 if(!map.getSource('intelligence-focus'))map.addSource('intelligence-focus',{type:'geojson',data:focus});
 if(!map.getLayer('intelligence-ring'))map.addLayer({id:'intelligence-ring',type:'circle',source:'intelligence-focus',paint:{'circle-radius':['interpolate',['linear'],['zoom'],0,5,7,10,13,15],'circle-color':'rgba(0,0,0,0)','circle-stroke-color':['match',['get','role'],'owned','#facc15','exchange','#d8b4fe','#22d3ee'],'circle-stroke-width':2.3}});
}
function highlight(fac,ix,ownedFac=[],ownedIx=[]){
 const records=new Map(),put=(kind,k,role)=>{const f=ctx.find(kind,k);if(f?.geometry?.type==='Point')records.set(kind+':'+k,{type:'Feature',geometry:f.geometry,properties:{role}})};
 fac.forEach(k=>put('fac',k,'presence'));ix.forEach(k=>put('ix',k,'exchange'));ownedFac.forEach(k=>put('fac',k,'owned'));ownedIx.forEach(k=>put('ix',k,'owned'));
 focus={type:'FeatureCollection',features:[...records.values()]};install();ctx.map.getSource('intelligence-focus')?.setData(focus);
 return focus.features.length;
}
function zoom(){if(!focus.features.length)return;const p=focus.features.map(f=>f.geometry.coordinates),xs=p.map(x=>x[0]),ys=p.map(x=>x[1]);ctx.map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:60,maxZoom:11,duration:350})}
function stats(entries){const dl=node('dl',null,'ni-stats');for(const [k,v] of entries){dl.append(node('dt',k),node('dd',typeof v==='number'?v.toLocaleString():v))}return dl}
function renderList(){
 const el=$('ni-list');el.replaceChildren();const term=norm(filterText);const matches=lastList.filter(r=>!term||norm(r.label).includes(term));const subset=matches.slice(listOffset,listOffset+40);
 for(const r of subset)el.append(action(r.label,r.run));
 $('ni-list-label').textContent=listLabel+' · '+matches.length.toLocaleString()+' results · '+(matches.length?listOffset+1:0)+'–'+Math.min(listOffset+40,matches.length);
 $('ni-prev').disabled=listOffset===0;$('ni-next').disabled=listOffset+40>=matches.length;
}
function list(rows,label){lastList=rows;listLabel=label;listOffset=0;filterText='';$('ni-list-filter').value='';$('ni-list-controls').hidden=false;renderList()}
function networkRows(ns){return ns.map(n=>({label:'AS'+n.asn+' · '+n.name,run:()=>profile('asn',id(n.asn))}))}
function locationRows(kind,keys,records){return keys.map(k=>({label:(records[k]?.[0]||k)+' · '+[records[k]?.[2],records[k]?.[3]].filter(Boolean).join(', '),run:()=>ctx.select(kind,k)}))}
async function profile(kind,key){
 open();const t=++token;let d;try{d=await load()}catch(e){if(t===token)note('Network catalog not available yet. Retry after collection.');return}if(t!==token)return;
 const n=d.asns.get(key),p=d.footprint(kind,key);if(kind==='asn'&&!n)return note('ASN not listed in this snapshot.');
 const e=$('ni-profile');e.replaceChildren(node('h3',kind==='asn'?'AS'+n.asn+' · '+n.name:d.orgName(key)));
 const mapped=highlight(p.fac,p.ix,p.ownedFac,p.ownedIx);
 const countries=uniq([...p.countries,...p.ownedFac.map(k=>d.doc.facilities[k]?.[3]),...p.ownedIx.map(k=>d.doc.exchanges[k]?.[3])].filter(Boolean));
 e.append(stats([['Registered networks',p.networks.length],['Reported facilities',p.fac.length],['Reported exchanges',p.ix.length],...(kind==='org'?[['Org-listed facilities',p.ownedFac.length],['Org-listed exchanges',p.ownedIx.length]]:[]),['Countries / territories',countries.length],['Mapped highlights',mapped]]),node('p','Cyan: facility presence · violet: exchange · gold: organization-listed infrastructure. No traffic path is implied.','world-note'));
 if(kind==='asn'&&n.org!=='null')e.append(action('Organization profile: '+d.orgName(n.org),()=>profile('org',n.org)));
 const controls=node('div',null,'quick');
 controls.append(action('Zoom to footprint',zoom),action('Networks',()=>list(networkRows(p.networks),'Networks')),action('Facilities',()=>list(locationRows('fac',p.fac,d.doc.facilities),'Reported facilities')),action('Exchanges',()=>list(locationRows('ix',p.ix,d.doc.exchanges),'Reported exchanges')));
 if(kind==='org')controls.append(action('Org-listed facilities',()=>list(locationRows('fac',p.ownedFac,d.doc.facilities),'Organization-listed facilities')),action('Org-listed exchanges',()=>list(locationRows('ix',p.ownedIx,d.doc.exchanges),'Organization-listed exchanges')));
 e.append(controls);list(networkRows(p.networks),'Networks');note('PeeringDB snapshot · '+d.doc.observed_at.slice(0,10));
}
async function members(ixid){
 open();const t=++token;let d;try{d=await load()}catch{if(t===token)note('Network catalog not available yet.');return}if(t!==token)return;
 highlight([],[ixid]);const members=d.byIx.get(id(ixid))||[],e=$('ni-profile');e.replaceChildren(node('h3',d.doc.exchanges[id(ixid)]?.[0]||'Internet exchange'),stats([['Unique reported member ASNs',members.length]]),node('p','Listed operational connections, deduplicated by ASN. Not proof of bilateral peering.','world-note'));
 list(networkRows(members),'IXP members');note('PeeringDB snapshot · '+d.doc.observed_at.slice(0,10));
}
const display=new Intl.DisplayNames(['en'],{type:'region'});
function countryName(code){try{return display.of(code)||code}catch{return code}}
async function country(code){
 if(!code)return;open();const t=++token,name=countryName(code),p=countrySummary(ctx.data,code,name),e=$('ni-profile');
 const mapped=highlight(p.fac.map(f=>id(f.properties.id)),p.ix.map(f=>id(f.properties.id)));
 e.replaceChildren(node('h3',name),stats([['Mapped data centers',p.fac.length],['Mapped IXPs',p.ix.length],['Cables with reported country match',p.cable.length],['Mapped terrestrial routes',p.fibre.length],['Mapped highlights',mapped]]),node('p','Cables are matched by their listed countries and landing stations; a zero is not proof there is none. Counts are mapped observations.','world-note'));
 const controls=node('div',null,'quick');const rows=(kind,fs)=>fs.map(f=>({label:f.properties.name,run:()=>ctx.select(kind,id(f.properties.id))}));
 controls.append(action('Zoom to country sites',zoom),action('Data centers',()=>list(rows('fac',p.fac),'Mapped facilities')),action('IXPs',()=>list(rows('ix',p.ix),'Mapped exchanges')),action('Cables',()=>list(rows('cable',p.cable),'Reported cable countries')));e.append(controls);list(rows('fac',p.fac),'Mapped facilities');
 try{const d=await load();if(t!==token)return;const ns=d.byCountry.get(code)||[];e.append(stats([['ASNs with reported presence',ns.length]]),action('Browse country ASNs',()=>list(networkRows(ns),'ASNs with reported presence')))}catch{if(t===token)note('Physical counts available; network catalog not yet installed.')}
}
async function search(q){
 const t=++token;let d;try{d=await load()}catch{if(t===token)note('Network catalog not available yet. Retry after collection.');return}if(t!==token)return;
 const r=d.search(q);$('ni-results').replaceChildren(...r.map(x=>action(x.label,()=>{ $('ni-results').replaceChildren();profile(x.kind,x.key)})));
 if(!r.length)note('No matching public ASN or organization.');else if(/^as\s*\d+$/i.test(q.trim())&&r.length===1)profile(r[0].kind,r[0].key);
}
function attach(c){
 ctx=c;install();ctx.map.on('style.load',install);
 const sel=$('ni-country'),countries=uniq([...ctx.data.facilities.features,...ctx.data.ixps.features].map(f=>f.properties.country).filter(Boolean));
 for(const code of countries.sort((a,b)=>countryName(a).localeCompare(countryName(b))))sel.append(new Option(countryName(code),code));
 $('ni-country').onchange=()=>country(sel.value);$('ni-clear').onclick=()=>{clear();sel.value='';$('ni-query').value=''};
 $('ni-search').onclick=()=>search($('ni-query').value);$('ni-query').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search(e.target.value)}};
 $('ni-list-filter').oninput=e=>{filterText=e.target.value;listOffset=0;renderList()};
 $('ni-prev').onclick=()=>{listOffset=Math.max(0,listOffset-40);renderList()};$('ni-next').onclick=()=>{listOffset+=40;renderList()};
 $('ni-open').onclick=()=>{open();$('ni-query').focus()};
 $('q').addEventListener('keydown',e=>{if(e.key==='Enter'&&/^as\s*\d+$/i.test(e.target.value.trim())){e.preventDefault();e.stopImmediatePropagation();$('results').hidden=true;open();$('ni-query').value=e.target.value;search(e.target.value)}},true);
}
window.PiriIntelligence={attach,members,profile,clear};
})();
