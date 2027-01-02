/* Subsea cable faults and repairs: coloured cables, fault markers, the list and the cable card.
   Records: Submarine Cable Status (CC BY 4.0), copied into data/cable-incidents.json by scripts/cable_incidents.py. */
(() => {
'use strict';
const STATES={
 damaged:{label:'Fault confirmed',tone:'down',rank:0},
 reported:{label:'Reported, not confirmed',tone:'down',rank:1},
 repairing:{label:'Being repaired',tone:'repair',rank:2},
 planned:{label:'Repair planned',tone:'repair',rank:3},
 testing:{label:'Testing after repair',tone:'repair',rank:4},
 likely_fixed:{label:'Likely fixed',tone:'ending',rank:5},
 fixed:{label:'Fixed',tone:'ending',rank:6},
};
const DAY=86400000,MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const day=v=>{const d=new Date(v);return Number.isFinite(+d)?d.getUTCDate()+' '+MONTHS[d.getUTCMonth()]+' '+d.getUTCFullYear():''};
const plural=(n,w)=>n.toLocaleString('en-US')+' '+w+(n===1?'':'s');
const isOpen=x=>x.state!=='fixed';
// Counted and coloured on the map. "Likely fixed" keeps a grey marker until the repair is confirmed.
const isActive=x=>isOpen(x)&&x.state!=='likely_fixed';
function valid(doc){
 return doc?.schema===1&&Array.isArray(doc.incidents)&&doc.incidents.every(x=>STATES[x.state]&&typeof x.id==='string'&&Array.isArray(x.cables)&&x.cables.length&&
  Array.isArray(x.at)&&x.at.length===2&&x.at.every(Number.isFinite)&&/^https:\/\/submarinecablestatus\.com\/incidents\/[a-z0-9-]+$/.test(x.url));
}
const days=(v,now=Date.now())=>Math.max(0,Math.floor((now-Date.parse(v))/DAY));
// A record nobody has updated for a month may no longer be true: the list and the card say so.
const STALE=30,stale=(x,now=Date.now())=>isOpen(x)&&!!x.updated&&days(x.updated,now)>STALE;
// A marker is exact only when the source gives a position good to a few kilometres.
const exact=x=>!!x.located&&!(x.radius_m>=5000);
// How long it has been open. Not "down": a cable with a few damaged fibres can still carry traffic.
function age(x,now=Date.now()){
 if(!isOpen(x))return 'Fixed '+day(x.fixed);
 const n=days(x.since,now);if(x.state==='likely_fixed')return n?'Reported '+plural(n,'day')+' ago':'Reported today';
 return n?'Open '+plural(n,'day'):'Reported today';
}
function due(x,now=Date.now()){
 if(!isOpen(x))return '';
 if(x.state==='likely_fixed')return 'repair not confirmed yet';
 const end=x.etr_to||x.etr_from;if(!end)return x.etr_note?'repair estimate: '+x.etr_note:'no repair date yet';
 if(Date.parse(end)+DAY<now)return 'repair was due '+day(end);
 return (x.etr_to?'repair expected by ':'repair expected from ')+day(end);
}
// The one-line status under a cable's name in the list.
function brief(x,now=Date.now(),since=x.since){
 if(x.state==='fixed')return 'Fixed '+day(x.fixed);
 const n=plural(days(since,now),'day');
 if(x.state==='likely_fixed')return 'Likely fixed, not confirmed yet';
 const d=due(x,now).replace(/^repair expected (by|from) /,'repair $1 ');
 return ({damaged:'Fault, ',reported:'Reported, not confirmed, ',testing:'Testing after repair, ',repairing:'Being repaired, '}[x.state]||'')+d+' · '+n;
}
// One row per cable, most serious first; a cable can have several open faults at once.
function byCable(items){
 const m=new Map();
 for(const x of items)for(const c of x.cables){if(!m.has(c))m.set(c,[]);m.get(c).push(x)}
 return [...m].map(([cable,list])=>({cable,list,state:list.reduce((a,x)=>STATES[x.state].rank<STATES[a].rank?x.state:a,list[0].state)}))
  .sort((a,b)=>STATES[a.state].rank-STATES[b.state].rank||Date.parse(b.list[0].since)-Date.parse(a.list[0].since));
}
// Markers closer than `gap` pixels share one badge with a count.
function cluster(points,gap=44){
 const groups=[];
 for(const p of points){const g=groups.find(g=>Math.hypot(g.x-p.x,g.y-p.y)<gap);if(g)g.items.push(p.item);else groups.push({x:p.x,y:p.y,items:[p.item]})}
 return groups;
}
// The accuracy circle, as a polygon that keeps its size on the ground.
function circle([lon,lat],metres,steps=48){
 const ring=[],dLat=metres/111320,dLon=dLat/Math.max(.05,Math.cos(lat*Math.PI/180));
 for(let i=0;i<=steps;i++){const a=i/steps*2*Math.PI;ring.push([lon+dLon*Math.cos(a),Math.max(-89,Math.min(89,lat+dLat*Math.sin(a)))])}
 return {type:'Polygon',coordinates:[ring]};
}
// The smallest box around the points, crossing the date line when that is shorter.
function bounds(points){
 const xs=points.map(p=>((p[0]%360)+360)%360).sort((a,b)=>a-b),ys=points.map(p=>p[1]);
 let gap=-1,start=0;xs.forEach((x,i)=>{const d=(i+1<xs.length?xs[i+1]:xs[0]+360)-x;if(d>gap){gap=d;start=(x+d)%360}});
 const west=start>180?start-360:start;return [[west,Math.min(...ys)],[west+360-gap,Math.max(...ys)]];
}
function where(x){
 if(x.located)return (x.place||'Position published').replace(/([^.!?])$/,'$1.')+(x.radius_m>=1000&&!/marker is placed/.test(x.place||'')?(exact(x)?' The marker is good to about ':' The marker is approximate (within about ')+Math.round(x.radius_m/1000).toLocaleString('en-US')+' km'+(exact(x)?'.':').'):'');
 return 'Exact position not published. The marker sits '+(x.near?'at the '+x.near.split(',')[0]+' landing station, which the report names.':'on the middle of the cable’s route.');
}
const api={STATES,valid,isActive,brief,age,due,stale,exact,place,byCable,cluster,circle,bounds,where,day};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}

const $=id=>document.getElementById(id),EMPTY={type:'FeatureCollection',features:[]},NONE=['==',['get','id'],''];
const LINES=['incident-glow-hl','incident-case-hl','incident-line-hl','incident-dash-hl'],QUIET={landing:.12,facilities:.1,ixps:.12,fibre:.15,'fibre-planned':.12};
let ctx,doc=null,items=[],markers=new Map(),only=false,timer,kept=new Map(),pendingOnly=null,picked=null,back=null,wanted=null,all=false,inView=0,pop=null,settle;
let ready=fetchDoc();
const settled=new Promise(r=>{settle=r});
async function fetchDoc(){
 try{const r=await fetch('data/cable-incidents.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!valid(d))throw Error('Invalid incident file');return d}
 catch(e){console.warn('Cable incidents unavailable',e);return null}
}
const shown=()=>$('incidents').checked;
const open=()=>items.filter(isOpen),active=()=>items.filter(isActive);
// The cable filters apply to faults too; a picked cable always shows.
const passes=c=>c===picked||ctx.cableVisible(c),onMap=x=>x.cables.some(passes);
// Outside a highlighted country or network, faults step back with everything else.
const quiet=x=>!!window.PiriIntelligence?.focused()&&!x.cables.some(c=>c===picked||window.PiriIntelligence.has('cable',c));
const layerOn=()=>only||document.querySelector('[data-layer="cables"]').checked;
const say=(e,text)=>{if(e.textContent!==text)e.textContent=text};
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const nameOf=c=>ctx.find('cable',c)?.properties.name||c;
function pill(state){const p=el('span','inc-pill inc-'+STATES[state].tone,STATES[state].label);return p}

/* ---------- map ---------- */
function install(){
 const map=ctx.map;if(!map.getSource('cables')||map.getLayer(LINES[0]))return;
 const C=n=>window.PiriRuntime.color(n),round={'line-cap':'round','line-join':'round'},before=map.getLayer('landing')?'landing':undefined;
 const tone=['case',['in',['get','id'],['literal',[]]],C('down'),C('repair')],add=l=>map.addLayer(window.PiriTiles.layer(l),before);
 map.addSource('incident-area',{type:'geojson',data:EMPTY,attribution:'<a href="https://submarinecablestatus.com">Submarine Cable Status</a> (CC BY 4.0)'});
 map.addLayer({id:'incident-area',type:'fill',source:'incident-area',paint:{'fill-color':['case',['==',['get','tone'],'down'],C('down'),C('repair')],'fill-opacity':['interpolate',['linear'],['zoom'],3,.1,7,.2]}},before);
 map.addLayer({id:'incident-area-edge',type:'line',source:'incident-area',paint:{'line-color':['case',['==',['get','tone'],'down'],C('down'),C('repair')],'line-width':1.2,'line-dasharray':[3,3],'line-opacity':['interpolate',['linear'],['zoom'],3,.3,6,.9]}},before);
 // Glow, dark edge, then the colour: solid red for a fault with no repair booked, dashed amber once one is.
 add({id:LINES[0],type:'line',source:'cables',filter:NONE,layout:round,paint:{'line-color':tone,'line-width':['interpolate',['linear'],['zoom'],1,10,6,18,10,26],'line-blur':['interpolate',['linear'],['zoom'],1,7,10,16],'line-opacity':.45}});
 add({id:LINES[1],type:'line',source:'cables',filter:NONE,layout:round,paint:{'line-color':C('incident-case'),'line-width':['interpolate',['linear'],['zoom'],1,4.2,6,6.5,10,8.5]}});
 add({id:LINES[2],type:'line',source:'cables',filter:NONE,layout:round,paint:{'line-color':C('down'),'line-width':['interpolate',['linear'],['zoom'],1,2.6,6,4.2,10,6]}});
 add({id:LINES[3],type:'line',source:'cables',filter:NONE,layout:{'line-cap':'butt','line-join':'round'},paint:{'line-color':C('repair'),'line-width':['interpolate',['linear'],['zoom'],1,2.6,6,4.2,10,6],'line-dasharray':[2.2,.9]}});
}
function paint(){
 const map=ctx.map;if(!map.getLayer(LINES[0]))return;
 const on=shown()&&layerOn(),rows=byCable(active()).filter(r=>passes(r.cable)),ids=t=>rows.filter(r=>t.includes(STATES[r.state].tone)).map(r=>r.cable),within=l=>on&&l.length?['in',['get','id'],['literal',l]]:NONE;
 const down=ids(['down']),repair=ids(['repair']),C=n=>window.PiriRuntime.color(n);
 map.setFilter(LINES[0],within([...down,...repair]));map.setFilter(LINES[1],within([...down,...repair]));map.setFilter(LINES[2],within(down));map.setFilter(LINES[3],within(repair));
 map.setPaintProperty(LINES[0],'line-color',down.length?['case',['in',['get','id'],['literal',down]],C('down'),C('repair')]:C('repair'));
 map.setPaintProperty(LINES[1],'line-color',C('incident-case'));map.setPaintProperty(LINES[2],'line-color',C('down'));map.setPaintProperty(LINES[3],'line-color',C('repair'));
 for(const [l,k] of [['incident-area','fill-color'],['incident-area-edge','line-color']])map.setPaintProperty(l,k,['case',['==',['get','tone'],'down'],C('down'),C('repair')]);
 map.getSource('incident-area')?.setData(shown()?{type:'FeatureCollection',features:active().filter(x=>onMap(x)&&!quiet(x)&&x.located&&x.radius_m).map(x=>({type:'Feature',properties:{tone:STATES[x.state].tone},geometry:circle(x.at,x.radius_m)}))}:EMPTY);
 lineOpacity();drawMarkers();
}
const ICON={down:'<path d="M12 6.5v7M12 17.2v.3"/>',repair:'<path d="M15.6 5.4a4.2 4.2 0 0 0-5 5.3l-5 5a1.9 1.9 0 0 0 2.7 2.7l5-5a4.2 4.2 0 0 0 5.300-5l-2.500 2.500-2.400-.6-.6-2.400z"/>',ending:'<path d="M7 12h.01M12 12h.01M17 12h.01"/>'};
// Markers are kept while their faults stay together, so moving the map never takes the keyboard focus away.
function drawMarkers(){
 const map=ctx.map,next=new Map(),focused=[...markers.values()].find(m=>m.el===document.activeElement);
 const hidden=x=>!!map.transform?.isLocationOccluded?.(new maplibregl.LngLat(...x.at));
 const points=shown()?open().filter(x=>onMap(x)&&!hidden(x)).map(item=>{const p=map.project(item.at);return {x:p.x,y:p.y,item}}):[];
 inView=0;
 for(const g of cluster(points)){
  const list=g.items,key=list.map(x=>x.id+x.state).join('|'),top=list.reduce((a,x)=>STATES[x.state].rank<STATES[a.state].rank?x:a),m=markers.get(key)||build(list,top);
  markers.delete(key);next.set(key,m);
  m.el.classList.toggle('inc-quiet',list.every(quiet));
  // Markers outside the view, or under the menu, are not stops for the Tab key.
  const p=map.project(top.at),seen=clear(p);m.el.tabIndex=seen?0:-1;if(seen)inView+=list.filter(isActive).length;
 }
 for(const m of markers.values())m.marker.remove();
 markers=next;
 if(focused&&!focused.el.isConnected)([...markers.values()].find(m=>m.list.includes(focused.top))?.el||map.getCanvas()).focus({preventScroll:true});
 chipText();
}
function clear(p){
 const box=ctx.map.getContainer().getBoundingClientRect(),x=p.x+box.left,y=p.y+box.top,panel=$('panel'),r=panel.getBoundingClientRect();
 if(p.x<0||p.y<0||p.x>box.width||p.y>box.height)return false;
 return panel.classList.contains('collapsed')||x<r.left||x>r.right||y<r.top||y>r.bottom;
}
function build(list,top){
 const cables=[...new Set(list.flatMap(x=>x.cables))],tone=STATES[top.state].tone;
 const b=el('button','inc-marker inc-'+tone+(list.every(x=>!exact(x))?' inc-rough':''));b.type='button';
 b.innerHTML='<i class="inc-ring"></i><span class="inc-badge">'+(list.length>1?'<b>'+list.length+'</b>':'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+ICON[tone]+'</svg>')+'</span>';
 const label=list.length>1?plural(list.length,'cable fault')+': '+cables.map(nameOf).join(', '):nameOf(top.cables[0])+': '+STATES[top.state].label+'. '+age(top)+', '+due(top)+'.';
 b.setAttribute('aria-label',label);
 b.onclick=e=>{e.stopPropagation();tip();const key=e.detail===0;if(cables.length===1)show(cables[0],top,list.length===1,key);else spread(list,top,key)};
 // The marker names its own fault; the cable that happens to run underneath stays quiet.
 const on=()=>{ctx.hush();tip(top.at,cables.map(c=>{const r=byCable(list.filter(x=>x.cables.includes(c)))[0];return [nameOf(c),(r.list.length>1?plural(r.list.length,'fault')+', ':'')+STATES[r.state].label.toLowerCase()]}))};
 b.onmouseenter=on;b.onmouseleave=()=>tip();b.onfocus=()=>{if(b.matches(':focus-visible'))on()};b.onblur=()=>tip();
 b.onmousemove=e=>e.stopPropagation();
 return {el:b,list,top,marker:new maplibregl.Marker({element:b}).setLngLat(top.at).addTo(ctx.map)};
}
let tipBox=null;
function tip(at,rows){
 tipBox?.remove();if(!at||pop)return;
 const box=el('div');for(const [name,state] of rows)box.append(el('strong',null,name),el('br'),el('span','sub','Cable fault: '+state),el('br'));box.lastChild.remove();
 tipBox=tipBox||new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:20,className:'inc-tip'});
 tipBox.setLngLat(at).setDOMContent(box).addTo(ctx.map);
}
const move=()=>({duration:calm()?0:900});
// The map already starts beside the menu; on phones the menu covers its lower part. Keep clear of the button on top.
function padding(){const phone=matchMedia('(max-width: 700px)').matches,panel=$('panel'),box=ctx.map.getContainer().getBoundingClientRect(),side=Math.min(phone?40:70,box.width/6);
 return {top:Math.min(Math.max(70,Math.ceil($('map-bars').getBoundingClientRect().bottom)+30),box.height*.4),right:side,left:side,bottom:phone&&!panel.classList.contains('collapsed')?Math.ceil(panel.getBoundingClientRect().height)+30:70}}
function fit(list,maxZoom){ctx.map.fitBounds(bounds(list.map(x=>x.at)),{padding:padding(),maxZoom,...move()})}
// A crowded badge zooms in until its faults separate; if they never will, it asks which one.
function spread(list,top,key){const b=bounds(list.map(x=>x.at));if(b[1][0]-b[0][0]+b[1][1]-b[0][1]<.02||ctx.map.getZoom()>9){choose(list,top,key);return}fit(list,9)}
function choose(list,top,key){
 pop?.remove();const box=el('div','inc-choose');box.setAttribute('role','group');box.setAttribute('aria-label','Faults at this place');
 box.append(el('strong',null,plural(list.length,'fault')+' at this place'));
 for(const x of list){const b=rowButton(nameOf(x.cables[0]),x.state,brief(x));b.onclick=e=>{pop?.remove();show(x.cables[0],x,true,e.detail===0)};box.append(b)}
 const p=pop=new maplibregl.Popup({closeButton:true,closeOnClick:true,offset:20,maxWidth:'300px',focusAfterOpen:false,className:'inc-pop'}).setLngLat(top.at).setDOMContent(box).addTo(ctx.map);
 const marker=()=>[...markers.values()].find(m=>m.list.includes(top))?.el;
 p.on('close',()=>{if(pop===p)pop=null});
 p.getElement().addEventListener('keydown',e=>{if(e.key!=='Escape')return;e.preventDefault();e.stopPropagation();p.remove();marker()?.focus()});
 if(key)box.querySelector('button').focus();
}
function show(cable,item,near=true,key=false){
 wanted=item.id;ctx.select('cable',cable,key);back=key?item:null;
 const f=()=>ctx.map.flyTo({center:item.at,zoom:near?Math.max(ctx.map.getZoom(),item.located?6:5):Math.max(ctx.map.getZoom(),4.5),offset:ctx.offset(),...move()});
 requestAnimationFrame(f);
}
// Closing a card opened from the keyboard goes back to the marker or list row it came from.
function returnFocus(){const x=back;back=null;if(!x)return;([...markers.values()].find(m=>m.list.includes(x)&&clear(ctx.map.project(x.at)))?.el||$('incidents-list').querySelector('[data-cable="'+x.cables[0]+'"]'))?.focus({preventScroll:true})}
// "Outages only": everything else steps back, so the affected cables are the map.
function setOnly(on,write=true,frame=true){
 if(!ctx||!doc){pendingOnly=on?{frame}:null;return}
 on=!!on&&active().some(onMap);if(on===only){if(write)window.PiriLink?.set({outages:on?1:null});return}
 const map=ctx.map;
 if(on){
  if(!shown())$('incidents').checked=true;
  window.PiriIntelligence?.focused()&&window.PiriIntelligence.clear();
  for(const [id,v] of Object.entries(QUIET)){if(!map.getLayer(id))continue;const k=map.getLayer(id).type==='symbol'?'icon-opacity':'line-opacity';kept.set(id,[k,map.getPaintProperty(id,k)]);map.setPaintProperty(id,k,v)}
  ctx.cableOpacity(.13);
 }else{
  for(const [id,[k,v]] of kept)if(map.getLayer(id))map.setPaintProperty(id,k,v);
  kept.clear();ctx.cableOpacity(null);
 }
 only=on;paint();if(write)window.PiriLink?.set({outages:on?1:null});
 document.documentElement.classList.toggle('outages-only',on);controls();
 if(write)ctx.announce(on?'Showing cable faults only: '+plural(active().filter(onMap).length,'open fault')+'.':'Showing everything on the map.');
 if(on&&frame)fit(active().filter(onMap),5);
}

/* ---------- menu ---------- */
const tally=list=>({down:list.filter(x=>STATES[x.state].tone==='down').length,repair:list.filter(x=>STATES[x.state].tone==='repair').length});
function keyed(tone,text){const s=el('span','inc-'+tone);s.append(el('i','inc-key'),text);return s}
// The button on the map: how many, in which state, and where to look.
function chipText(){
 const every=active(),list=every.filter(onMap),n=list.length,t=tally(list),part=n<every.length;
 $('outage-bar').hidden=!n||!shown();
 say($('outage-chip-text'),only?'Cable faults only':part?n+' of '+every.length+' open cable faults':plural(n,'open cable fault'));
 const keys=$('outage-chip-keys'),sig=t.down+'/'+t.repair;
 if(keys.dataset.sig!==sig){keys.dataset.sig=sig;keys.replaceChildren(...[t.down&&keyed('down',t.down+' no repair booked'),t.repair&&keyed('repair',t.repair+' repair booked')].filter(Boolean))}
 say($('outage-chip-date'),only?'Checked '+day(doc.checked_at):'');
 say($('outage-chip-hint'),only?'Show everything':inView?'Show only these':'None in this view · Show them');
 $('outage-copy').hidden=!only;
}
function controls(){
 if(!ctx)return;
 const every=active(),n=every.length,cables=byCable(every).length,here=every.filter(onMap).length,likely=byCable(open()).length-cables;
 say($('incidents-only'),only?'Show everything':'Show only cable faults');$('incidents-only').disabled=!here;
 say($('incidents-count'),n?String(n):'');$('incidents-retry').hidden=!!doc;
 say($('incidents-summary'),!doc?'Cable faults couldn’t be loaded. The rest of the map works.':n?plural(n,'open fault')+' on '+plural(cables,'cable')+(likely?', and '+likely+' likely fixed':'')+'.'+(here<n?' The cable filters hide '+(n-here)+' of them on the map.':''):'No open cable faults in the current records.');
 chipText();ctx.title();
}
function rowButton(name,state,text){
 const b=el('button','inc-row'),line=el('small','inc-'+STATES[state].tone);b.type='button';
 line.append(el('i','inc-key'),el('span',null,text.replace(/^./,c=>c.toUpperCase())));b.append(el('b',null,name),line);return b;
}
// The oldest fault sets the age; a cable is out of date only when none of its records is recent.
function rowText(r,main){
 const since=r.list.reduce((a,x)=>x.since<a?x.since:a,main.since),last=r.list.reduce((a,x)=>(x.updated||'')>a?x.updated:a,'');
 return (r.list.length>1?plural(r.list.length,'fault')+', ':'')+brief(main,Date.now(),since)+(r.list.every(x=>stale(x))?' · no update since '+day(last):r.list.some(x=>stale(x))?' · '+r.list.filter(x=>stale(x)).length+' of them not updated lately':'');
}
function row(r){
 const li=el('li'),main=r.list.find(x=>x.state===r.state)||r.list[0],b=rowButton(nameOf(r.cable),r.state,rowText(r,main));
 b.dataset.cable=r.cable;b.onclick=e=>show(r.cable,main,true,e.detail===0);li.append(b);return li;
}
const TOP=3;
function list(){
 const openRows=byCable(open()),fixed=byCable(items.filter(x=>!isOpen(x))).sort((a,b)=>Date.parse(b.list[0].fixed)-Date.parse(a.list[0].fixed)),more=$('incidents-more');
 $('incidents-list').replaceChildren(...(all?openRows:openRows.slice(0,TOP)).map(row));
 more.hidden=openRows.length<=TOP;more.textContent=all?'Show fewer':'Show all '+openRows.length+' cables';
 $('incidents-fixed').hidden=!fixed.length;$('incidents-fixed-title').textContent='Fixed in the last 60 days ('+fixed.length+')';$('incidents-fixed-list').replaceChildren(...fixed.map(row));
 checked();
}
function checked(){
 const late=doc&&Date.now()-Date.parse(doc.checked_at)>3*DAY;
 $('incidents-checked').textContent=doc?(late?'These records may be out of date: last checked ':'Last checked ')+day(doc.checked_at)+', '+new Date(doc.checked_at).toISOString().slice(11,16)+' UTC.':'';
 $('incidents-checked').classList.toggle('inc-late',!!late);
}
// A picked cable keeps its full colour; the other faulted cables step back.
function focus(id){if(picked===id||!ctx){return}picked=id;if(doc)paint()}
function lineOpacity(){
 const far=window.PiriIntelligence?.focused()?byCable(active()).map(r=>r.cable).filter(c=>!window.PiriIntelligence.has('cable',c)):[];
 for(const l of LINES)if(ctx.map.getLayer(l)){const v=l===LINES[0]?.45:1;ctx.map.setPaintProperty(l,'line-opacity',picked?['case',['==',['get','id'],picked],v,v*.3]:far.length?['case',['in',['get','id'],['literal',far]],v*.17,v]:v)}
}
const shortName=c=>/\(([^()]{2,12})\)\s*$/.exec(nameOf(c))?.[1]||'';
// A report may say traffic moved to another cable that has a fault of its own.
function others(x){
 const text=' '+(x.summary||'')+' ';
 return byCable(active()).filter(r=>!x.cables.includes(r.cable)&&shortName(r.cable)&&new RegExp('[^A-Za-z0-9]'+shortName(r.cable).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[^A-Za-z0-9]').test(text));
}
// Where it is, in a few words, to tell the faults on one cable apart.
function place(x){const p=(x.located?x.place||'':x.near?'Near '+x.near:'').replace(/^About /,'').replace(/ \([A-Z]{3,}\)$/,'').replace(/(\d+)\.\d+ km/,'$1 km');return p.length<=48?p:''}
function item(x,cable,several,opened){
 const a=el(several?'details':'article','inc-item inc-'+STATES[x.state].tone),top=el(several?'summary':'div','inc-head');
 top.append(pill(x.state),el('small',null,age(x)));if(several){a.open=opened;const note=[place(x),stale(x)?'no update for '+plural(days(x.updated),'day'):''].filter(Boolean).join(' · ');if(note)top.append(el('small','inc-place',note))}else a.setAttribute('aria-label',x.title);
 a.append(top,el('h3','inc-title',(x.state==='likely_fixed'?'Reported as: ':'')+x.title));
 if(isOpen(x))a.append(el('p','inc-due',due(x).replace(/^./,c=>c.toUpperCase())+'.'));
 if(stale(x))a.append(el('p','inc-stale','No update for '+plural(days(x.updated),'day')+', so this may be out of date.'));
 if(x.summary)a.append(el('p',null,x.summary));
 for(const r of others(x)){const p=el('p'),b=el('button','link-button',shortName(r.cable)+' has an open fault too');b.type='button';b.onclick=e=>show(r.cable,r.list[0],true,e.detail===0);p.append(b);a.append(p)}
 a.append(el('p','world-note','Reported '+day(x.since)+'. '+(x.updated?'Record last updated '+day(x.updated)+'. ':'')+where(x)));
 const src=el('a',null,(x.sources?plural(x.sources,'source'):'Sources')+' and timeline');src.href=x.url;src.target='_blank';src.rel='noopener';
 const line=el('p','inc-src');line.append(src);
 if(isOpen(x)){const z=el('button','link-button',x.located?'Zoom to the fault':x.near?'Zoom to the landing station':'Zoom to the cable');z.type='button';z.onclick=()=>{const k=back;show(cable,x);back=k};line.append(z)}
 a.append(line);return a;
}
// The block at the top of a cable's card: every open fault, and recent repairs. Without one, it says that too.
function card(cable){
 if(!doc)return null;
 const mine=items.filter(x=>x.cables.includes(cable)).sort((a,b)=>STATES[a.state].rank-STATES[b.state].rank),box=el('section','inc-card');box.setAttribute('aria-label','Faults on this cable');
 if(!mine.some(isOpen))box.append(el('p','world-note','No open fault in public records. Last checked '+day(doc.checked_at)+'.'));
 if(!mine.length)return box;
 const first=mine.find(x=>x.id===wanted)||mine[0];
 wanted=null;
 for(const x of mine)box.append(item(x,cable,mine.length>1,x===first));
 const credit=el('p','world-note','Fault records: '),l=el('a',null,'Submarine Cable Status');l.href='https://submarinecablestatus.com';l.target='_blank';l.rel='noopener';credit.append(l,' (CC BY 4.0).'+(mine.some(isActive)?' Traffic usually moves to other cables, so a fault does not always mean slow internet. The whole cable is coloured to make it easy to find; parts of it may still work.':''));box.append(credit);
 return box;
}
function render(){install();paint();list();controls();window.PiriMenu?.counts?.()}
const known=d=>d?.incidents.filter(x=>x.cables.some(k=>ctx.find('cable',k)))||[];
async function load(){
 doc=await ready;items=known(doc);render();
 if(pendingOnly){const p=pendingOnly;pendingOnly=null;if(active().length)setOnly(true,false,p.frame);else window.PiriNotice?.(doc?'This link shows cable faults only, but there are no open faults right now, so it shows the whole map.':'This link shows cable faults only, but the fault records couldn’t be loaded, so it shows the whole map. Use “Try again” under Cable faults.')}
 if(doc)ctx.refreshCard();
}
async function attach(c){
 ctx=c;
 $('incidents').onchange=()=>{if(!shown()&&only)setOnly(false);paint();controls()};
 $('incidents-only').onclick=$('outage-chip').onclick=()=>setOnly(!only);
 $('outage-copy').onclick=e=>window.PiriCopyLink?.(e.currentTarget);
 $('incidents-more').onclick=()=>{all=!all;list()};
 $('incidents-retry').onclick=async e=>{const b=e.currentTarget;b.disabled=true;say(b,'Trying…');ready=fetchDoc();await load();b.disabled=false;say(b,'Try again');if(doc)$('incidents-only').focus()};
 document.querySelector('[data-layer="cables"]').addEventListener('change',()=>paint());
 await load();settle();
 ctx.map.on('moveend',drawMarkers);
 ctx.map.on('projectiontransition',drawMarkers);
 clearInterval(timer);timer=setInterval(async()=>{if(document.hidden)return;const d=await fetchDoc();if(!d||d.checked_at===doc?.checked_at)return;const same=JSON.stringify(d.incidents)===JSON.stringify(doc?.incidents);doc=d;if(same){checked();return}items=known(d);if(only&&!active().some(onMap))setOnly(false);render()},30*60000);
}
// The cable filters or the highlighted footprint changed.
function sync(){if(!ctx||!doc)return;if(only&&!active().some(onMap))setOnly(false);paint();controls()}
// For search results and country pages: the state of one cable, in a few words.
function state(cable){const r=ctx&&byCable(open().filter(x=>x.cables.includes(cable)))[0];return r?STATES[r.state].label:''}
function brieflyFor(cable){const r=ctx&&byCable(open().filter(x=>x.cables.includes(cable)))[0];if(!r)return null;const x=r.list.find(x=>x.state===r.state);return {tone:STATES[r.state].tone,active:isActive(x),text:STATES[r.state].label+(x.etr_to&&isActive(x)&&Date.parse(x.etr_to)+DAY>Date.now()?', by '+day(x.etr_to):'')}}
window.PiriIncidents={attach,card,focus,setOnly,sync,returnFocus,state,brief:brieflyFor,settled,fit:()=>fit(active().filter(onMap),5),retheme:()=>{if(doc)paint()},only:()=>only};
})();
