/* P0 intelligence: exact-ID joins and an on-demand catalog, no browser upstream calls. */
(() => {
'use strict';
const id=v=>String(v),uniq=a=>[...new Set(a.map(id))];
const norm=(typeof module!=='undefined'&&module.exports?require('./search-engine.js'):window.PiriSearch).norm;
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
  if(a){const n=asns.get(a[1].replace(/^0+(?=\d)/,''));return n?[{kind:'asn',key:id(n.asn),label:'AS'+n.asn+' · '+n.name}]:[]}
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
 const matches=p=>p.country_code!=null?p.country_code===code:[norm(code),norm(name)].includes(norm(p.country));
 const fac=data.facilities.features.filter(f=>matches(f.properties)),ix=data.ixps.features.filter(f=>matches(f.properties));
 // Canonical data shares one normalized country mapping. Legacy data has only
 // explicitly supplied labels; keep that compatibility path without guessing.
 const landed=new Set((data.landing?.features||[]).filter(f=>f.properties.country_code!=null?f.properties.country_code===code:[norm(code),norm(name)].includes(norm(String(f.properties.name||'').split(',').pop()))).map(f=>id(f.properties.id)));
 const cable=data.cables.features.filter(f=>{const p=f.properties;if(Array.isArray(p.landing_country_codes))return p.landing_country_codes.includes(code);let v=p.countries;if(typeof v==='string'){try{v=JSON.parse(v)}catch{v=v.split(',')}}return (Array.isArray(v)&&v.some(c=>[norm(code),norm(name)].includes(norm(c))))||String(p.landing_ids||'').split(',').some(k=>landed.has(k))});
 const fibre=data.fibre.features.filter(f=>matches(f.properties));
 return {fac,ix,cable,fibre};
}
// Geographic focus is derived only from mapped public catalog IDs.
function focusFeatures(find,fac,ix,ownedFac=[],ownedIx=[]){
 const records=new Map();
 function put(kind,key,role){const f=find(kind,key);if(f?.geometry?.type!=='Point'||!f.geometry.coordinates.every(Number.isFinite))return;
 records.set(kind+':'+key,{type:'Feature',geometry:f.geometry,properties:{role,kind,key:id(key),name:f.properties.name||id(key),place:[f.properties.city,f.properties.country].filter(Boolean).join(', ')}});
 }
 fac.forEach(k=>put('fac',k,'presence'));ix.forEach(k=>put('ix',k,'exchange'));ownedFac.forEach(k=>put('fac',k,'owned'));ownedIx.forEach(k=>put('ix',k,'owned'));
 return {type:'FeatureCollection',features:[...records.values()]};
}
function footprintBounds(features){
 if(!features.length)return null;
 const p=features.map(f=>f.geometry.coordinates),xs=p.map(x=>((x[0]%360)+360)%360).sort((a,b)=>a-b),ys=p.map(x=>x[1]);
 let gap=-1,start=0;
 for(let i=0;i<xs.length;i++){const next=i+1<xs.length?xs[i+1]:xs[0]+360,d=next-xs[i];if(d>gap){gap=d;start=next%360}}
 const span=360-gap,west=start>180?start-360:start;
 return [[west,Math.min(...ys)],[west+span,Math.max(...ys)]];
}
// Zoom-driven paint values must stay top-level interpolate/step, so dim their outputs instead of wrapping them.
function dimOpacity(value,factor=.17){
 if(typeof value==='number')return value*factor;
 if(value==null)return factor;
 const byZoom=Array.isArray(value)&&Array.isArray(value[value[0]==='interpolate'?2:1])&&value[value[0]==='interpolate'?2:1][0]==='zoom';
 if(byZoom&&value[0]==='interpolate'){const out=value.slice(0,3);for(let i=3;i<value.length;i+=2)out.push(value[i],dimOpacity(value[i+1],factor));return out}
 if(byZoom&&value[0]==='step'){const out=[value[0],value[1],dimOpacity(value[2],factor)];for(let i=3;i<value.length;i+=2)out.push(value[i],dimOpacity(value[i+1],factor));return out}
 return ['*',value,factor];
}
const api={model,countrySummary,focusFeatures,footprintBounds,dimOpacity};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
const $=s=>document.getElementById(s),EMPTY={type:'FeatureCollection',features:[]};
let focusCableIds=new Set(),ctx,db,pending,searchRows,searchPending,token=0,focus=EMPTY,lastList=[],listOffset=0,filterText='',listLabel='',focusName='',focusActive=false,focusHover,queued=false,waiting=false;
const originals=new Map(),contextSources=new Set(['cables','landing','facilities','ixps','fibre','ix-links','world-hazards','world-satellites','world-air','world-ship','compute-catalog']);
function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function action(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
// List switches look and act like tabs: one is pressed, and it says which list is showing.
function tabs(label,items,first=0){const g=node('div',null,'quick segmented');g.setAttribute('role','group');g.setAttribute('aria-label',label);
 items.forEach(([text,fn],i)=>{const b=action(text,()=>{for(const x of g.children)x.setAttribute('aria-pressed',String(x===b));fn()});b.setAttribute('aria-pressed',String(i===first));g.append(b)});return g}
function note(text){$('ni-status').textContent=text}
function setCables(ids){focusCableIds=new Set(ids.map(id));ctx?.focusCables?.(ids)}
// Is this item part of the highlighted footprint (a site in it, or one of its cables)?
function has(kind,key){return kind==='cable'?focusCableIds.has(id(key)):focus.features.some(f=>f.properties.kind===kind&&f.properties.key===id(key))}
function resetLookup(value=''){
 $('ni-country').value='';
 $('ni-results').replaceChildren();
}
function clear(writeLink=true){token++;resetLookup();if(writeLink)window.PiriLink?.set({asn:null,org:null,country:null});setCables([]);focus=EMPTY;focusActive=false;focusName='';focusHover?.remove();ctx?.map.getSource('intelligence-focus')?.setData(focus);updateFocusBar();applyDimming();$('ni-profile').replaceChildren();$('ni-results').replaceChildren();$('ni-list').replaceChildren();$('ni-list-controls').hidden=true;$('ni-pager').hidden=true;lastList=[];note('')}
// Bring the Networks section to the top of the menu and hold it there while the map settles:
// sections above it (such as the "On the map now" list) grow when the map moves to a footprint.
let unpin=null;
function open(){
 const el=$('section-networks'),panel=$('panel');el.open=true;window.PiriMenu?.showDetail();
 unpin?.();
 const pin=()=>{const top=$('panel-top'),sticky=top&&getComputedStyle(top).position==='sticky';const bar=document.querySelector('.sheet-bar'),onPhone=bar&&getComputedStyle(bar).display!=='none';const head=sticky?top.getBoundingClientRect().bottom:onPhone?bar.getBoundingClientRect().bottom:panel.getBoundingClientRect().top;panel.scrollTop+=el.getBoundingClientRect().top-head-(onPhone?2:8)};
 pin();
 if(typeof ResizeObserver!=='function')return;
 const ro=new ResizeObserver(pin),stop=()=>{ro.disconnect();clearTimeout(timer);for(const t of ['wheel','touchstart','pointerdown','keydown'])panel.removeEventListener(t,stop);if(unpin===stop)unpin=null};
 // Anything above the section can still change height while data arrives (counts, status lines), so watch it all.
 for(const s of panel.children)if(s!==el&&s.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)ro.observe(s);
 for(const t of ['wheel','touchstart','pointerdown','keydown'])panel.addEventListener(t,stop,{passive:true});
 const timer=setTimeout(stop,12000);unpin=stop;
}
async function loadSearch(){
 if(db)return null;
 if(searchRows)return searchRows;
 if(!searchPending)searchPending=fetch('data/network-search.json',{cache:'no-cache',signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(d=>{if(d.schema!==2||!Array.isArray(d.asn)||!Array.isArray(d.org))throw Error('Invalid network search catalog');searchRows=db?null:window.PiriSearch.expand(d);note('PeeringDB snapshot · '+String(d.observed_at||'').slice(0,10));return searchRows}).finally(()=>searchPending=null);
 return searchPending;
}
async function load(){
 if(db)return db;
 if(!pending){note('Loading public network catalog…');pending=fetch('data/network-catalog.json',{cache:'no-cache',signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(d=>{db=model(d);searchRows=null;note('PeeringDB snapshot · '+d.observed_at.slice(0,10));return db}).finally(()=>pending=null)}
 return pending;
}
function updateFocusBar(){
 const bar=$('ni-focus-bar');bar.hidden=!focusActive;
 $('ni-focus-name').textContent=focusName;
 $('ni-focus-count').textContent=focus.features.length.toLocaleString()+' mapped locations';
 window.PiriIncidents?.sync();
}
function applyDimming(){
 if(!ctx)return;const map=ctx.map;if(!map.getStyle())return;
 if(!focusActive){
  for(const [id,props] of originals){if(!map.getLayer(id))continue;for(const [k,v] of Object.entries(props))map.setPaintProperty(id,k,v==null?null:v)}
  originals.clear();return;
 }
 for(const l of map.getStyle().layers||[]){
  if(!contextSources.has(l.source)||l.id.endsWith('-hit')||l.id.endsWith('-hl'))continue;
  // Icons dim less than lines, so squares, diamonds and hexagons stay readable as shapes.
  const factor=l.type==='symbol'?.35:.17;
  const props={line:['line-opacity'],circle:['circle-opacity','circle-stroke-opacity'],symbol:['icon-opacity','text-opacity'],fill:['fill-opacity']}[l.type];if(!props)continue;
  if(!originals.has(l.id))originals.set(l.id,Object.fromEntries(props.map(k=>[k,map.getPaintProperty(l.id,k)])));
  for(const k of props){const wanted=dimOpacity(originals.get(l.id)[k],factor);if(JSON.stringify(map.getPaintProperty(l.id,k))!==JSON.stringify(wanted))map.setPaintProperty(l.id,k,wanted)}
 }
}
function scheduleDim(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;applyDimming()})}
function install(){
 const map=ctx.map;
 // isStyleLoaded() also waits for every tile; adding a source only needs the style itself.
 // Waiting for 'idle' could miss the moment when a shared link opens a footprint at start-up.
 try{if(!map.getSource('intelligence-focus'))map.addSource('intelligence-focus',{type:'geojson',data:focus})}
 catch{if(!waiting){waiting=true;map.once('styledata',()=>{waiting=false;install()})}return}
 const C=window.PiriRuntime.color,palette=['match',['get','role'],'owned',C('advanced'),'exchange',C('ix'),C('fac')];
 if(!map.getLayer('intelligence-halo'))map.addLayer({id:'intelligence-halo',type:'circle',source:'intelligence-focus',paint:{'circle-radius':['interpolate',['linear'],['zoom'],0,11,7,16,13,21],'circle-color':palette,'circle-opacity':.26,'circle-blur':.45}});
 // Highlights keep each type's shape (square, diamond, hexagon), so colour is never the only cue.
 if(!map.getLayer('intelligence-ring'))map.addLayer({id:'intelligence-ring',type:'symbol',source:'intelligence-focus',layout:{'icon-image':['case',['==',['get','role'],'owned'],'piri-advanced-hexagon',['==',['get','kind'],'ix'],'piri-ix-diamond','piri-dc-square'],'icon-size':['interpolate',['linear'],['zoom'],0,.55,7,.8,13,1.1],'icon-allow-overlap':true,'icon-ignore-placement':true,'icon-pitch-alignment':'viewport','icon-rotation-alignment':'viewport','symbol-sort-key':['match',['get','kind'],'ix',2,1]},paint:{'icon-opacity':1}});
 $('ni-focus-bar').dataset.layers='ready';
 scheduleDim();
}
function highlight(fac,ix,ownedFac=[],ownedIx=[],name='Selected footprint'){
 window.PiriIncidents?.setOnly(false);
 focus=focusFeatures(ctx.find,fac,ix,ownedFac,ownedIx);focusName=name;focusActive=focus.features.length>0;
 install();ctx.map.getSource('intelligence-focus')?.setData(focus);applyDimming();updateFocusBar();
 return focus.features.length;
}
function zoom(){
 const bounds=footprintBounds(focus.features);if(!bounds)return;
 const expected=focusName;requestAnimationFrame(()=>{
  if(!focusActive||focusName!==expected)return;
  const panel=$('panel'),mobile=matchMedia('(max-width: 700px)').matches;
  const bottom=mobile&&!panel.classList.contains('collapsed')?Math.ceil(panel.getBoundingClientRect().height)+25:55;
  const bar=$('ni-focus-bar'),mapTop=ctx.map.getContainer().getBoundingClientRect().top,top=bar.hidden?75:Math.max(75,Math.ceil(bar.getBoundingClientRect().bottom-mapTop)+16);
  ctx.map.fitBounds(bounds,{padding:{top,bottom,left:55,right:55},maxZoom:11,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:500});
 });
}
function hits(point){if(!focusActive||!ctx?.map.getLayer('intelligence-ring'))return [];return ctx.map.queryRenderedFeatures(point,{layers:['intelligence-ring']})}
function showHover(e){
 const fs=hits(e.point);if(!fs.length){focusHover?.remove();return}
 const target=node('div',null,'world-popup'),seen=new Set();target.append(node('strong',focusName));
 for(const f of fs){const p=f.properties,k=p.kind+':'+p.key;if(seen.has(k))continue;seen.add(k);if(seen.size>8)break;target.append(node('small',p.name+(p.place?' · '+p.place:'')))}
 focusHover=focusHover||new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:10});
 focusHover.setLngLat(e.lngLat).setDOMContent(target).addTo(ctx.map);
}
function clickFocus(e){const f=hits(e.point)[0];if(f){focusHover?.remove();ctx.select(f.properties.kind,f.properties.key)}}
function stats(entries){const dl=node('dl',null,'ni-stats');for(const [k,v] of entries){dl.append(node('dt',k),node('dd',typeof v==='number'?v.toLocaleString():v))}return dl}
function renderList(){
 const el=$('ni-list');el.replaceChildren();const term=norm(filterText);const matches=lastList.filter(r=>!term||norm(r.label).includes(term));const subset=matches.slice(listOffset,listOffset+40);
 for(const r of subset)el.append(action(r.label,r.run));
 $('ni-list-label').textContent=listLabel+' · '+(matches.length===1?'1 result':matches.length.toLocaleString()+' results')+' · '+(matches.length?listOffset+1:0)+'–'+Math.min(listOffset+40,matches.length);
 $('ni-prev').disabled=listOffset===0;$('ni-next').disabled=listOffset+40>=matches.length;
 // The pager only shows when there is more than one page.
 $('ni-pager').hidden=$('ni-list-controls').hidden||matches.length<=40;
}
function list(rows,label,reveal=false){lastList=rows;listLabel=label;listOffset=0;filterText='';$('ni-list-filter').value='';$('ni-list-controls').hidden=false;renderList();if(reveal)$('ni-list-controls').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
function networkRows(ns){return ns.map(n=>({label:'AS'+n.asn+' · '+n.name,run:()=>profile('asn',id(n.asn))}))}
function locationRows(kind,keys,records){return keys.map(k=>({label:(records[k]?.[0]||k)+' · '+[records[k]?.[2],records[k]?.[3]].filter(Boolean).join(', '),run:()=>ctx.select(kind,k)}))}
async function profile(kind,key,fit=true){
 if(kind==='asn')key=id(key).replace(/^0+(?=\d)/,'');
 // A footprint replaces any site picked before it, so the link and the map don't keep a stale selection.
 ctx.clearSelection?.();
 open();const t=++token;let d;try{d=await load()}catch(e){if(t===token)note('The network catalog isn\'t available yet. Try again later.');return}if(t!==token)return;
 const n=d.asns.get(key);
 // A link to a network or organization that isn't in this snapshot says so, instead of showing a profile of zeros.
 if((kind==='asn'&&!n)||(kind==='org'&&!d.doc.organizations[key])){window.PiriLink?.set({asn:null,org:null});const what=kind==='asn'?'AS'+key:'organization '+key;window.PiriNotice?.('This link points to '+what+', which isn\'t in the current PeeringDB snapshot.',kind==='asn'?'AS'+key:'');return note(kind==='asn'?'ASN not listed in this snapshot.':'Organization not listed in this snapshot.')}
 const p=d.footprint(kind,key);
 resetLookup(kind==='asn'?'AS'+n.asn:d.orgName(key));
 const e=$('ni-profile');e.replaceChildren(node('h3',kind==='asn'?'AS'+n.asn+' · '+n.name:d.orgName(key)));
 const title=kind==='asn'?'AS'+n.asn+' · '+n.name:d.orgName(key);
 window.PiriLink?.set({asn:kind==='asn'?key:null,org:kind==='org'?key:null,country:null});setCables([]);
 const mapped=highlight(p.fac,p.ix,p.ownedFac,p.ownedIx,title);
 if(fit)zoom();
 const countries=uniq([...p.countries,...p.ownedFac.map(k=>d.doc.facilities[k]?.[3]),...p.ownedIx.map(k=>d.doc.exchanges[k]?.[3])].filter(Boolean));
 const reported=uniq([...p.fac,...p.ownedFac]).length+uniq([...p.ix,...p.ownedIx]).length;
 e.append(stats([['Registered networks',p.networks.length],['Reported data centers',p.fac.length],['Reported internet exchanges',p.ix.length],...(kind==='org'?[['Organization-listed data centers',p.ownedFac.length],['Organization-listed exchanges',p.ownedIx.length]]:[]),['Countries / territories',countries.length],['Sites on the map',mapped.toLocaleString()+' of '+reported.toLocaleString()]]),node('p',(reported>mapped?(reported-mapped).toLocaleString()+(reported-mapped===1?' reported site has':' reported sites have')+' no map coordinates in this snapshot, so '+(reported-mapped===1?'it isn\'t':'they aren\'t')+' drawn. ':'')+'Blue squares: data centers where it reports a presence · violet diamonds: exchanges'+(kind==='org'&&p.ownedFac.length+p.ownedIx.length?' · gold hexagons: sites the organization lists itself':'')+'. Everything else is dimmed. The map does not show traffic paths.','world-note'));
 if(kind==='asn'&&n.org!=='null')e.append(action('Organization profile: '+d.orgName(n.org),()=>profile('org',n.org)));
 const controls=node('div',null,'quick');
 const lists=[['Networks',()=>list(networkRows(p.networks),'Networks',true)],['Data centers',()=>list(locationRows('fac',p.fac,d.doc.facilities),'Reported data centers',true)],['Exchanges',()=>list(locationRows('ix',p.ix,d.doc.exchanges),'Reported internet exchanges',true)]];
 if(kind==='org')controls.append(action('Only organization-listed locations',()=>{highlight([],[],p.ownedFac,p.ownedIx,title+' · listed locations');zoom();list([...locationRows('fac',p.ownedFac,d.doc.facilities),...locationRows('ix',p.ownedIx,d.doc.exchanges)],'Organization-listed locations')}),action('All reported presence',()=>{highlight(p.fac,p.ix,p.ownedFac,p.ownedIx,title);zoom()}));
 if(kind==='org')lists.push(['Organization-listed data centers',()=>list(locationRows('fac',p.ownedFac,d.doc.facilities),'Organization-listed data centers',true)],['Organization-listed exchanges',()=>list(locationRows('ix',p.ownedIx,d.doc.exchanges),'Organization-listed exchanges',true)]);
 // One network lists only itself, so its profile opens on data centers and drops that tab.
 if(p.networks.length<=1)lists.shift();
 const first=Math.max(0,lists.findIndex(([t])=>t==='Data centers'));
 if(controls.children.length)e.append(controls);e.append(tabs('Show list',lists,first));list(...(first===lists.findIndex(([t])=>t==='Data centers')?[locationRows('fac',p.fac,d.doc.facilities),'Reported data centers']:[networkRows(p.networks),'Networks']));note('PeeringDB snapshot · '+d.doc.observed_at.slice(0,10));
}
async function members(ixid){
 open();const t=++token;let d;try{d=await load()}catch{if(t===token)note('The network catalog isn\'t available yet.');return}if(t!==token)return;
 window.PiriLink?.set({asn:null,org:null,country:null});setCables([]);
 resetLookup();
 highlight([],[ixid],[],[],d.doc.exchanges[id(ixid)]?.[0]||'Internet exchange');const members=d.byIx.get(id(ixid))||[],e=$('ni-profile');e.replaceChildren(node('h3',d.doc.exchanges[id(ixid)]?.[0]||'Internet exchange'),stats([['Unique reported member ASNs',members.length]]),node('p','Networks listed as connected here, counted once per ASN. Two networks at the same exchange do not necessarily peer with each other.','world-note'));
 list(networkRows(members),'Exchange members');note('PeeringDB snapshot · '+d.doc.observed_at.slice(0,10));
}
const display=new Intl.DisplayNames(['en'],{type:'region'});
function countryName(code){try{return display.of(code)||code}catch{return code}}
async function country(code,fit=true){
 if(!code)return clear();
 ctx.clearSelection?.();
 resetLookup();
 open();const t=++token,name=countryName(code),p=countrySummary(ctx.data,code,name),e=$('ni-profile');
 const mapped=highlight(p.fac.map(f=>id(f.properties.id)),p.ix.map(f=>id(f.properties.id)),[],[],name);
 window.PiriLink?.set({country:code,asn:null,org:null});$('ni-country').value=code;setCables(p.cable.map(f=>f.properties.id));if(fit)zoom();
 e.replaceChildren(node('h3',name),stats([['Mapped data centers',p.fac.length],['Mapped internet exchanges',p.ix.length],['Cables landing or listed here',p.cable.length],['Mapped terrestrial routes',p.fibre.length||'None mapped'],['Highlighted on the map',mapped]]),node('p','A cable counts if it lists this country or has a landing station here. Counts cover mapped records only, so a zero does not prove there are none.'+(p.fibre.length?'':' Terrestrial fibre is mapped in Africa only.'),'world-note'));
 const fault=f=>window.PiriIncidents?.brief(f.properties.id),rows=(kind,fs)=>fs.map(f=>({label:f.properties.name+(kind==='cable'&&fault(f)?' · '+fault(f).text:''),run:()=>ctx.select(kind,id(f.properties.id))}));
 const faults=node('div');e.append(faults);
 window.PiriIncidents?.settled.then(()=>{if(t!==token)return;const hit=p.cable.filter(f=>fault(f)?.active);if(hit.length)faults.append(stats([['Cables with an open fault',hit.length]]),action(hit.length===1?'Show the cable with a fault':'Show the '+hit.length+' cables with faults',()=>list(rows('cable',hit),'Cables here with an open fault',true)))});
e.append(tabs('Show list',[['Data centers',()=>list(rows('fac',p.fac),'Mapped data centers',true)],['Exchanges',()=>list(rows('ix',p.ix),'Mapped internet exchanges',true)],['Cables',()=>list(rows('cable',p.cable),'Cables landing here',true)]]));list(rows('fac',p.fac),'Mapped data centers');
 try{const d=await load();if(t!==token)return;const ns=d.byCountry.get(code)||[];e.append(stats([['ASNs with reported presence',ns.length]]),action('Browse country ASNs',()=>list(networkRows(ns),'ASNs with reported presence',true)))}catch{if(t===token)note('Showing mapped counts. The network catalog isn\'t available yet.')}
}
async function search(q){
 const t=++token;let r;try{if(db)r=db.search(q);else{try{const rows=await loadSearch();r=rows?window.PiriSearch.network(rows,q):db.search(q)}catch{r=(await load()).search(q)}}}catch{if(t===token)note('The network catalog isn\'t available yet. Try again later.');return}if(t!==token)return;
$('ni-results').replaceChildren(...r.map(x=>action(x.label,()=>{ $('ni-results').replaceChildren();profile(x.kind,x.key)})));
 if(!r.length)note('No network or company in the PeeringDB snapshot matches “'+q.trim()+'”. Try an AS number such as AS13335, or part of a company name.');else if(/^as\s*\d+$/i.test(q.trim())&&r.length===1)profile(r[0].kind,r[0].key);else note((r.length===50?'First 50':r.length.toLocaleString())+' networks and companies matching “'+q.trim()+'”');
}
async function suggest(q,limit=3){
 try{let r;if(db)r=db.search(q);else{const rows=await loadSearch();r=rows?window.PiriSearch.network(rows,q):db.search(q)}return r.slice(0,limit)}catch{return null}
}
function attach(c){
 ctx=c;install();ctx.map.on('style.load',install);ctx.map.on('styledata',scheduleDim);ctx.map.on('mousemove',showHover);ctx.map.on('click',clickFocus);
 $('ni-focus-clear').onclick=()=>{clear();const q=$('q');if(q)q.value=''};$('ni-focus-fit').onclick=zoom;$('ni-focus-copy').onclick=e=>window.PiriCopyLink?.(e.currentTarget);
 const sel=$('ni-country'),countries=uniq([...ctx.data.facilities.features,...ctx.data.ixps.features,...ctx.data.landing.features,...ctx.data.fibre.features].map(f=>f.properties.country_code||f.properties.country).concat(ctx.data.cables.features.flatMap(f=>f.properties.landing_country_codes||[])).filter(c=>typeof c==='string'&&/^[A-Z]{2}$/.test(c)));
 for(const code of countries.sort((a,b)=>countryName(a).localeCompare(countryName(b))))sel.append(new Option(countryName(code),code));
 $('ni-country').onchange=()=>country(sel.value);
 $('ni-list-filter').oninput=e=>{filterText=e.target.value;listOffset=0;renderList()};
 $('ni-prev').onclick=()=>{listOffset=Math.max(0,listOffset-40);renderList()};$('ni-next').onclick=()=>{listOffset+=40;renderList()};
}
window.PiriIntelligence={attach,members,profile,country,suggest,clear,has,hasHit:p=>hits(p).length>0,focused:()=>focusActive,name:()=>focusActive?focusName:'',searchFromMap:q=>{open();search(q)}};
})();
