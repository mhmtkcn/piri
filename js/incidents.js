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
// How long it has been open. Not "down": a cable with a few damaged fibres can still carry traffic.
function age(x,now=Date.now()){
 if(!isOpen(x))return 'Fixed '+day(x.fixed);
 const n=Math.max(0,Math.floor((now-Date.parse(x.since))/DAY));return n?'Open '+plural(n,'day'):'Reported today';
}
function due(x,now=Date.now()){
 if(!isOpen(x))return '';
 const end=x.etr_to||x.etr_from;if(!end)return x.etr_note?'repair estimate: '+x.etr_note:'no repair date yet';
 if(Date.parse(end)+DAY<now)return 'repair was due '+day(end);
 return (x.etr_to?'repair expected by ':'repair expected from ')+day(end);
}
// The one-line status under a cable's name in the list.
function brief(x,now=Date.now()){
 if(x.state==='fixed')return 'Fixed '+day(x.fixed);
 const n=plural(Math.max(0,Math.floor((now-Date.parse(x.since))/DAY)),'day');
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
function cluster(points,gap=30){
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
 if(x.located)return (x.place||'Position published').replace(/([^.!?])$/,'$1.')+(x.radius_m>=1000&&!/marker is placed/.test(x.place||'')?' The marker is approximate (within about '+Math.round(x.radius_m/1000).toLocaleString('en-US')+' km).':'');
 return 'Exact position not published. The marker sits '+(x.near?'at the '+x.near.split(',')[0]+' landing station, which the report names.':'on the middle of the cable’s route.');
}
const api={STATES,valid,isActive,brief,age,due,byCable,cluster,circle,bounds,where,day};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}

const $=id=>document.getElementById(id),EMPTY={type:'FeatureCollection',features:[]},NONE=['==',['get','id'],''];
const LINES=['incident-glow-hl','incident-case-hl','incident-line-hl','incident-dash-hl'],QUIET={landing:.12,facilities:.1,ixps:.12,fibre:.15,'fibre-planned':.12};
let ctx,doc=null,items=[],markers=[],only=false,timer,kept=new Map(),pendingOnly=null;
const ready=fetchDoc();
async function fetchDoc(){
 try{const r=await fetch('data/cable-incidents.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!valid(d))throw Error('Invalid incident file');return d}
 catch(e){console.warn('Cable incidents unavailable',e);return null}
}
const shown=()=>$('incidents').checked;
const open=()=>items.filter(isOpen),active=()=>items.filter(isActive);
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
 const on=shown(),rows=byCable(active()),ids=t=>rows.filter(r=>t.includes(STATES[r.state].tone)).map(r=>r.cable),within=l=>on&&l.length?['in',['get','id'],['literal',l]]:NONE;
 const down=ids(['down']),repair=ids(['repair']),C=n=>window.PiriRuntime.color(n);
 map.setFilter(LINES[0],within([...down,...repair]));map.setFilter(LINES[1],within([...down,...repair]));map.setFilter(LINES[2],within(down));map.setFilter(LINES[3],within(repair));
 map.setPaintProperty(LINES[0],'line-color',down.length?['case',['in',['get','id'],['literal',down]],C('down'),C('repair')]:C('repair'));
 map.setPaintProperty(LINES[1],'line-color',C('incident-case'));map.setPaintProperty(LINES[2],'line-color',C('down'));map.setPaintProperty(LINES[3],'line-color',C('repair'));
 for(const [l,k] of [['incident-area','fill-color'],['incident-area-edge','line-color']])map.setPaintProperty(l,k,['case',['==',['get','tone'],'down'],C('down'),C('repair')]);
 map.getSource('incident-area')?.setData(on?{type:'FeatureCollection',features:active().filter(x=>x.located&&x.radius_m).map(x=>({type:'Feature',properties:{tone:STATES[x.state].tone},geometry:circle(x.at,x.radius_m)}))}:EMPTY);
 drawMarkers();
}
const ICON={down:'<path d="M12 6.5v7M12 17.2v.3"/>',repair:'<path d="M15.6 5.4a4.2 4.2 0 0 0-5 5.3l-5 5a1.9 1.9 0 0 0 2.7 2.7l5-5a4.2 4.2 0 0 0 5.300-5l-2.500 2.500-2.400-.6-.6-2.400z"/>',ending:'<path d="M6.500 12.500l3.700 3.700 7.300-8"/>'};
function drawMarkers(){
 for(const m of markers)m.remove();markers=[];
 if(!shown())return;
 const map=ctx.map,hidden=x=>!!map.transform?.isLocationOccluded?.(new maplibregl.LngLat(...x.at)),points=open().filter(x=>!hidden(x)).map(item=>{const p=map.project(item.at);return {x:p.x,y:p.y,item}});
 for(const g of cluster(points)){
  const list=g.items,top=list.reduce((a,x)=>STATES[x.state].rank<STATES[a.state].rank?x:a),cables=[...new Set(list.flatMap(x=>x.cables))],tone=STATES[top.state].tone;
  const b=el('button','inc-marker inc-'+tone+(list.every(x=>!x.located)?' inc-rough':''));b.type='button';
  b.innerHTML='<i class="inc-ring"></i><span class="inc-badge">'+(list.length>1?'<b>'+list.length+'</b>':'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+ICON[tone]+'</svg>')+'</span>';
  const label=list.length>1?plural(list.length,'cable fault')+': '+cables.map(nameOf).join(', '):nameOf(top.cables[0])+': '+STATES[top.state].label+'. '+age(top)+', '+due(top)+'.';
  b.setAttribute('aria-label',label);b.title=label;
  b.onclick=e=>{e.stopPropagation();if(cables.length===1)show(cables[0],top,list.length===1);else spread(list)};
  markers.push(new maplibregl.Marker({element:b}).setLngLat(top.at).addTo(map));
 }
}
const move=()=>({duration:calm()?0:900});
function padding(){const n=70,panel=$('panel'),closed=panel.classList.contains('collapsed'),sheet=matchMedia('(max-width: 700px)').matches,r=panel.getBoundingClientRect();
 return {top:sheet?130:n,right:n,left:!sheet&&!closed?Math.ceil(r.right)+n:sheet?40:n,bottom:sheet&&!closed?Math.ceil(r.height)+30:n}}
function fit(list,maxZoom){ctx.map.fitBounds(bounds(list.map(x=>x.at)),{padding:padding(),maxZoom,...move()})}
// A crowded badge zooms in until its faults separate; if they never will, the list says which is which.
function spread(list){const b=bounds(list.map(x=>x.at));if(b[1][0]-b[0][0]+b[1][1]-b[0][1]<.02||ctx.map.getZoom()>9){openSection();return}fit(list,9)}
function show(cable,item,near=true){
 ctx.select('cable',cable);
 const f=()=>ctx.map.flyTo({center:item.at,zoom:near?Math.max(ctx.map.getZoom(),item.located?6:5):Math.max(ctx.map.getZoom(),4.5),offset:ctx.offset(),...move()});
 requestAnimationFrame(f);
}
// "Outages only": everything else steps back, so the affected cables are the map.
function setOnly(on,write=true,frame=true){
 if(!ctx||!doc){pendingOnly=on?{frame}:null;return}
 on=!!on&&active().length>0;if(on===only){if(write)window.PiriLink?.set({outages:on?1:null});return}
 const map=ctx.map;
 if(on){
  if(!shown()){$('incidents').checked=true;paint()}
  window.PiriIntelligence?.focused()&&window.PiriIntelligence.clear();
  for(const [id,v] of Object.entries(QUIET)){if(!map.getLayer(id))continue;const k=map.getLayer(id).type==='symbol'?'icon-opacity':'line-opacity';kept.set(id,[k,map.getPaintProperty(id,k)]);map.setPaintProperty(id,k,v)}
  ctx.cableOpacity(.13);
 }else{
  for(const [id,[k,v]] of kept)if(map.getLayer(id))map.setPaintProperty(id,k,v);
  kept.clear();ctx.cableOpacity(null);
 }
 only=on;if(write)window.PiriLink?.set({outages:on?1:null});
 document.documentElement.classList.toggle('outages-only',on);controls();
 if(on&&frame)fit(active(),5);
}

/* ---------- menu ---------- */
function openSection(){const s=$('section-incidents');s.open=true;window.PiriMenu?.openTo?.(s)}
function controls(){
 const n=active().length,cables=byCable(active()).length,chip=$('outage-chip');
 chip.hidden=!n||!shown();chip.setAttribute('aria-pressed',String(only));
 $('outage-chip-text').textContent=only?'Showing cable faults only':plural(n,'open cable fault');$('outage-chip-hint').textContent=only?'Show everything':'Show only these';
 $('incidents-only').textContent=only?'Show everything':'Show only cable faults';$('incidents-only').setAttribute('aria-pressed',String(only));$('incidents-only').disabled=!n;
 $('incidents-count').textContent=n?String(n):'';
 $('incidents-summary').textContent=!doc?'Cable faults couldn’t be loaded. The rest of the map works.':n?plural(n,'open fault')+' on '+plural(cables,'cable')+'.':'No open cable faults in the current records.';
}
function row(r){
 const li=el('li'),b=el('button','inc-row');b.type='button';
 const main=r.list.find(x=>x.state===r.state)||r.list[0],line=el('small','inc-'+STATES[r.state].tone);
 const text=(r.list.length>1?plural(r.list.length,'fault')+', ':'')+brief(main);line.append(el('i','inc-key'),el('span',null,text.replace(/^./,c=>c.toUpperCase())));
 b.append(el('b',null,nameOf(r.cable)),line);
 b.onclick=()=>show(r.cable,main);li.append(b);return li;
}
function list(){
 const openRows=byCable(open()),fixed=byCable(items.filter(x=>!isOpen(x))).sort((a,b)=>Date.parse(b.list[0].fixed)-Date.parse(a.list[0].fixed));
 $('incidents-list').replaceChildren(...openRows.map(row));
 $('incidents-fixed').hidden=!fixed.length;$('incidents-fixed-title').textContent='Fixed in the last 60 days ('+fixed.length+')';$('incidents-fixed-list').replaceChildren(...fixed.map(row));
 checked();
}
function checked(){
 const late=doc&&Date.now()-Date.parse(doc.checked_at)>3*DAY;
 $('incidents-checked').textContent=doc?(late?'These records may be out of date: last checked ':'Last checked ')+day(doc.checked_at)+', '+new Date(doc.checked_at).toISOString().slice(11,16)+' UTC.':'';
 $('incidents-checked').classList.toggle('inc-late',!!late);
}
// A picked cable keeps its full colour; the other faulted cables step back.
function focus(id){for(const l of LINES)if(ctx?.map.getLayer(l)){const v=l===LINES[0]?.45:1;ctx.map.setPaintProperty(l,'line-opacity',id?['case',['==',['get','id'],id],v,v*.3]:v)}}
// The block at the top of a cable's card: every open fault, and recent repairs.
function card(cable){
 const mine=items.filter(x=>x.cables.includes(cable));if(!mine.length)return null;
 const box=el('section','inc-card');box.setAttribute('aria-label','Faults on this cable');
 for(const x of mine){
  const a=el('article','inc-item inc-'+STATES[x.state].tone),top=el('div','inc-head');top.append(pill(x.state),el('small',null,age(x)));
  a.append(top,el('b','inc-title',x.title));
  if(isOpen(x))a.append(el('p','inc-due',due(x).replace(/^./,c=>c.toUpperCase())+'.'));
  if(x.summary)a.append(el('p',null,x.summary));
  a.append(el('p','world-note','Reported '+day(x.since)+'. '+where(x)));
  const src=el('a',null,(x.sources?plural(x.sources,'source'):'Sources')+' and timeline');src.href=x.url;src.target='_blank';src.rel='noopener';
  const line=el('p','inc-src');line.append(src);
  if(isOpen(x)){const z=el('button','link-button','Zoom to the fault');z.type='button';z.onclick=()=>show(cable,x);line.append(z)}
  a.append(line);box.append(a);
 }
 const credit=el('p','world-note','Fault records: '),l=el('a',null,'Submarine Cable Status');l.href='https://submarinecablestatus.com';l.target='_blank';l.rel='noopener';credit.append(l,' (CC BY 4.0). Traffic usually moves to other cables, so a fault does not always mean slow internet. The whole cable is coloured to make it easy to find; parts of it may still work.');box.append(credit);
 return box;
}
function render(){install();paint();list();controls();window.PiriMenu?.counts?.()}
async function attach(c){
 ctx=c;doc=await ready;items=doc?.incidents.filter(x=>x.cables.some(k=>ctx.find('cable',k)))||[];
 $('incidents').onchange=()=>{if(!shown()&&only)setOnly(false);paint();controls()};
 $('incidents-only').onclick=$('outage-chip').onclick=()=>setOnly(!only);
 render();
 ctx.map.on('moveend',drawMarkers);
 ctx.map.on('projectiontransition',drawMarkers);
 if(doc&&pendingOnly)setOnly(true,false,pendingOnly.frame);
 ctx.refreshCard();
 clearInterval(timer);timer=setInterval(async()=>{if(document.hidden)return;const d=await fetchDoc();if(!d||d.checked_at===doc?.checked_at)return;const same=JSON.stringify(d.incidents)===JSON.stringify(doc?.incidents);doc=d;if(same){checked();return}items=d.incidents.filter(x=>x.cables.some(k=>ctx.find('cable',k)));if(only&&!active().length)setOnly(false);render()},30*60000);
}
window.PiriIncidents={attach,card,focus,setOnly,retheme:()=>{if(doc)paint()},only:()=>only,state:cable=>{const r=byCable(open().filter(x=>x.cables.includes(cable)))[0];return r?STATES[r.state].label:''}};
})();
