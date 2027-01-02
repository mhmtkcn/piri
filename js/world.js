/* Same-origin Earth & space observations. */
(() => {
'use strict';
const $=id=>document.getElementById(id),fc=features=>({type:'FeatureCollection',features}), empty=fc([]);
const C=n=>window.PiriRuntime.color(n);
const colors=['match',['get','category'],'earthquake',C('quake'),'severeStorms',C('storm'),'wildfires',C('fire'),'floods',C('flood'),'volcanoes',C('volcano'),'landslides',C('landslide'),C('event')];
const layers=['quake-seismic','hazard-point','hazard-line','hazard-area','starlink-point'];
let map,mode='flat',wanted='flat', snapshots={},config={},popup,busy=false,configLoaded=false,updateKey='',lastLoad={},errors={},pending=false;
const wants=()=>({quakes:!!document.querySelector('[data-hazard="earthquake"]:checked'),events:!!document.querySelector('[data-hazard]:not([data-hazard="earthquake"]):checked'),satellites:$('satellites').checked});
const get=async name=>{try{const r=await fetch('data/'+name+'.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});if(!r.ok){errors[name]=r.status===404?'snapshot not installed':'HTTP '+r.status;return null}const doc=await r.json();delete errors[name];return doc}catch{errors[name]='network or invalid JSON response';return null}};
function missing(k){return errors['world-'+k]||'snapshot not yet available'}
function snapshotStatus(k,count,maxAge=2){const s=snapshots[k];if(!s)return missing(k);const old=hours(s.generated_at)>maxAge;return count.toLocaleString()+' worldwide · '+stamp(s.generated_at)+(old?' (stale snapshot)':'')+(errors['world-'+k]?' · refresh failed: '+errors['world-'+k]:'')}
const hours=t=>Number.isFinite(Date.parse(t))?Math.max(0,(Date.now()-Date.parse(t))/3600000):Infinity;
const stamp=t=>Number.isFinite(Date.parse(t))?new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC':'unavailable';
const local=s=>typeof s==='string'&&/^\/[^/]/.test(s)&&!s.includes('..')&&!s.includes('\\');
function buttons(){for(const b of document.querySelectorAll('[data-view]')){b.setAttribute('aria-pressed',String(b.dataset.view===mode));b.disabled=(b.dataset.view==='earth'&&!config.imagery)||(b.dataset.view==='terrain'&&!config.terrain)||(b.dataset.view==='globe'&&typeof map.setProjection!=='function')}}
// isStyleLoaded() also waits for every tile, so one slow or stuck tile would block the views and the
// hazard layers. They only need the style itself, and getStyle() is empty until that is there.
const styleReady=()=>!!map.getStyle();
// The zoom at which the globe fills most of the map beside the menu.
function globeZoom(){const box=map.getContainer().getBoundingClientRect();
return Math.log2(1.15*Math.min(box.width,box.height)*Math.PI/512*Math.cos(map.getCenter().lat*Math.PI/180))}
function view(next,move=true,center=null){if(!(next==='earth'&&!config.imagery||next==='terrain'&&!config.terrain))wanted=next;// A view still waiting for the style is dropped if a newer one was chosen meanwhile.
if(!styleReady()){map.once('style.load',()=>{if(wanted===next)view(next,move,center)});return}
if(next==='earth'&&!config.imagery||next==='terrain'&&!config.terrain)return;
try{if(typeof map.setProjection==='function'){const type=['globe','earth'].includes(next)?'globe':'mercator';if(map.getProjection()?.type!==type)map.setProjection({type})}
if(map.getLayer('world-earth'))map.setLayoutProperty('world-earth','visibility',next==='earth'?'visible':'none');
if(typeof map.setTerrain==='function')map.setTerrain(next==='terrain'&&map.getSource('world-dem')?{source:'world-dem',exaggeration:1}:null);
const city=next==='city',leavingCity=mode==='city'&&!city;const buildings=window.PiriCity?.apply(map,city,document.documentElement.dataset.theme);
if(move)map.easeTo({pitch:['perspective','terrain','city'].includes(next)?55:0,...(center?{center,zoom:15.6,bearing:20}:{}),
// A globe can't be seen from street level: step back out when leaving a 3D city for it.
...(leavingCity?{bearing:0,...(['globe','earth'].includes(next)&&map.getZoom()>5?{zoom:2}:{})}:{}),
...(['globe','earth'].includes(next)&&map.getZoom()<globeZoom()?{zoom:globeZoom()}:{}),duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:650});
$('city-note').hidden=!city;if(!city)$('metro').value='';$('metro').disabled=!window.PiriCity;
if(city)$('city-note').textContent=buildings?'Zoom to neighborhood level (15+) to see 3D buildings where mapped. Click a building for its approximate rendered height.':'Building geometry is unavailable in this basemap.';
mode=next;buttons();$('view-note').textContent=(next==='earth'?'Historical Blue Marble imagery.':next==='perspective'?'A tilted view of the map. It does not show elevation.':next==='city'?'3D metropolitan view · existing infrastructure remains visible.':'Same infrastructure layers in every view.')+(!config.imagery?' Earth imagery not installed.':'')+(!config.terrain?' Terrain tiles not installed.':'');
}catch(e){$('view-note').textContent='View unavailable: '+e.message}}
function install(){if(!styleReady())return; // runs again on style.load
const first=map.getStyle().layers.find(l=>['cables','fibre','facilities','ixps','landing'].includes(l.source))?.id;
if(config.imagery&&!map.getSource('world-earth')){map.addSource('world-earth',{type:'raster',tiles:[location.origin+config.imagery.tiles],tileSize:256,maxzoom:config.imagery.maxzoom||3,attribution:'NASA Earth Observatory / NASA GIBS'});map.addLayer({id:'world-earth',type:'raster',source:'world-earth',layout:{visibility:'none'}},first)}
if(config.terrain&&!map.getSource('world-dem'))map.addSource('world-dem',{type:'raster-dem',tiles:[location.origin+config.terrain.tiles],tileSize:config.terrain.tileSize||512,maxzoom:config.terrain.maxzoom||12,encoding:config.terrain.encoding==='mapbox'?'mapbox':'terrarium',attribution:String(config.terrain.attribution||'Local elevation data')});
window.PiriMarkers.install(map);
if(!map.getSource('world-hazards')){map.addSource('world-hazards',{type:'geojson',data:empty});
map.addLayer({id:'hazard-area',type:'fill',source:'world-hazards',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':colors,'fill-opacity':.2}});
map.addLayer({id:'hazard-line',type:'line',source:'world-hazards',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':colors,'line-width':2,'line-dasharray':[2,2]}});
map.addLayer({id:'hazard-point',type:'circle',source:'world-hazards',filter:['all',['==',['geometry-type'],'Point'],['!=',['get','category'],'earthquake']],paint:{'circle-color':colors,'circle-radius':5,'circle-stroke-width':.7,'circle-stroke-color':'#fff','circle-opacity':.8}});
map.addLayer({id:'quake-seismic',type:'symbol',source:'world-hazards',filter:['all',['==',['geometry-type'],'Point'],['==',['get','category'],'earthquake']],layout:window.PiriMarkers.layout('earthquake',['interpolate',['linear'],['coalesce',['get','magnitude'],4],2.5,.48,5,.80,8,1.35]),paint:{'icon-opacity':.98}})}
if(!map.getSource('world-satellites')){map.addSource('world-satellites',{type:'geojson',data:empty});map.addLayer({id:'starlink-point',type:'circle',source:'world-satellites',paint:{'circle-color':['match',['get','constellation'],'starlink','#67e8f9','oneweb','#facc15','kuiper','#fb923c','iridium','#a78bfa','globalstar','#34d399','#cbd5e1'],'circle-radius':['interpolate',['linear'],['zoom'],0,1.2,3,1.6,6,3,10,5],'circle-opacity':['interpolate',['linear'],['zoom'],0,.7,4,.8,7,.9],'circle-stroke-color':'#0b1020','circle-stroke-width':.6}})}
updateKey='';refresh();view(wanted,false)}
let catalogCache=[],catalogVersion='',facetVersion='';
const satFields={operator:'sat-operator',model:'sat-model',country:'sat-country',launch_year:'sat-year'};
function setOptions(el,rows,base,first){
 const prev=el.value;el.replaceChildren(new Option(base,first));
 for(const [value,label] of rows)el.append(new Option(label,value));
 if([...el.options].some(o=>o.value===prev))el.value=prev;
}
function satQuery(){return {category:$('satellite-category').value||'all',search:$('sat-search').value,altitude:$('sat-altitude').value,...Object.fromEntries(Object.entries(satFields).map(([k,id])=>[k,$(id).value]))}}
function updateFacets(catalog,version){
 const api=window.PiriSatelliteFilters,counts={};
 if(facetVersion.startsWith(version+'|')===false){
  for(const f of catalog){const c=f.properties.constellation;counts[c]=(counts[c]||0)+1}
  setOptions($('satellite-category'),Object.entries(api.names).filter(([c])=>counts[c]>0).map(([c,n])=>[c,n+' ('+counts[c].toLocaleString()+')']),'All available satellites ('+catalog.length.toLocaleString()+')','all');
 }
 const category=$('satellite-category').value||'all',key=version+'|'+category;
 if(facetVersion===key)return;
 const subset=catalog.filter(f=>category==='all'||f.properties.constellation===category);
 for(const [k,id] of Object.entries(satFields)){
  const counts=new Map();for(const f of subset){const v=f.properties[k]||'Unknown';counts.set(v,(counts.get(v)||0)+1)}
  const ordered=[...counts].sort(([a],[b])=>a==='Unknown'?1:b==='Unknown'?-1:k==='launch_year'?b.localeCompare(a):a.localeCompare(b));
  setOptions($(id),ordered.map(([v,n])=>[v,v+' ('+n.toLocaleString()+')']),'All '+({operator:'operators',model:'types',country:'countries',launch_year:'years'}[k]),'');
 }
 facetVersion=key;
}
function refresh(){const selected=wants(),types=new Set([...document.querySelectorAll('[data-hazard]:checked')].map(x=>x.dataset.hazard)),age=Number($('hazard-age').value)*24,mag=Number($('hazard-mag').value);
const all=['quakes','events'].flatMap(k=>snapshots[k]?.data?.features||[]);
const visible=all.filter(f=>types.has(f.properties.category)&&hours(f.properties.observed_at)<=age&&(f.properties.category!=='earthquake'||f.properties.magnitude>=mag));
const api=window.PiriSatelliteFilters,sat=snapshots.satellites,meta=snapshots.satelliteMeta;
// With orbital elements the browser works out where each satellite is now, so a snapshot stays
// usable for days. Without them it only holds past positions, which are wrong within hours.
const orbits=!!sat?.data?.features?.some(f=>api.hasElements(f.properties)),fresh=hours(sat?.generated_at)<=(orbits?api.MAX_ELEMENT_HOURS:3);
const minute=orbits?Math.floor(Date.now()/60000)*60000:0;
const panel=$('satellite-filters');panel.hidden=!selected.satellites;panel.disabled=!selected.satellites;
const coverage=$('satellite-coverage');coverage.hidden=!selected.satellites;
const version=String(sat?.generated_at||'none')+';'+String(meta?.retrieved_at||'none');
if(selected.satellites&&catalogVersion!==version){catalogCache=window.PiriSatelliteFilters.enrich(sat?.data?.features||[],meta?.records||{});catalogVersion=version;facetVersion=''}
if(selected.satellites)updateFacets(catalogCache,version);
const q=satQuery();
const matching=selected.satellites&&fresh?catalogCache.filter(f=>api.match(f.properties,q)):[],orbit=orbits?api.locate(matching,minute):matching;
if(selected.satellites){
 $('sat-matches').textContent=orbit.length.toLocaleString()+' shown of '+catalogCache.length.toLocaleString()+' catalogued estimates';
 const matched=catalogCache.filter(f=>f.properties.metadata_known).length;
 coverage.textContent=sat?(sat.catalog_group==='active'?'Active catalogue snapshot.':'Partial catalogue: the full active feed has not been published yet. Only categories with actual positions are listed.')+' GCAT metadata matched: '+matched.toLocaleString()+'/'+catalogCache.length.toLocaleString()+'. '+(meta?'Operator and hardware type as reported, not independently checked.':'Metadata not installed yet.'):'Awaiting satellite catalogue snapshot.';
}
const updates=[
 ['world-hazards',JSON.stringify([Array.from(types),age,mag,snapshots.quakes?.generated_at,snapshots.events?.generated_at,visible.map(f=>f.properties.event_id+f.properties.observed_at)]),()=>fc(visible)],
 ['world-satellites',JSON.stringify([selected.satellites,fresh,q,version,minute]),()=>fc(orbit)],
];
if(!updateKey||typeof updateKey!=='object')updateKey={};
for(const [id,key,getData] of updates){const src=map.getSource(id);if(src&&updateKey[id]!==key){src.setData(getData());updateKey[id]=key}}
updatePopup([...visible,...orbit]);
const status=[];
if(selected.quakes)status.push('Earthquakes: '+snapshotStatus('quakes',new Set(visible.filter(f=>f.properties.category==='earthquake').map(f=>f.properties.event_id)).size));
if(selected.events)status.push('Natural events: '+snapshotStatus('events',new Set(visible.filter(f=>f.properties.category!=='earthquake').map(f=>f.properties.event_id)).size));
if(selected.satellites)status.push('Satellites: '+(fresh?orbit.length.toLocaleString()+(orbits?' estimated for '+stamp(new Date(minute).toISOString())+' · orbital data from ':' estimates · ')+stamp(sat.generated_at)+(errors['world-satellites']?' · refresh failed: '+errors['world-satellites']:''):sat?'Expired estimate from '+stamp(sat.generated_at)+'; hidden':missing('satellites')+'; collection may not be enabled'));
const health=$('world-health');health.textContent=status.join(' · ');health.hidden=!status.length;}
async function load(force=false){if(document.hidden)return;if(busy){pending=true;return}busy=true;try{
const selected=wants(),keys=Object.keys(selected).filter(k=>selected[k]&&(force||Date.now()-(lastLoad[k]||0)>60000));
const work=keys.map(async k=>{lastLoad[k]=Date.now();let x=await get('world-'+k);if(k==='satellites'&&!x&&!snapshots.satellites)x=await get('world-starlink');if(Array.isArray(x?.data?.features)&&Number.isFinite(Date.parse(x.generated_at))){if(window.PiriSatelliteFilters.acceptsSnapshot(snapshots[k],x,k==='satellites')){snapshots[k]=x;delete errors['world-'+k]}else errors['world-'+k]='older or narrower snapshot retained'}else if(x)errors['world-'+k]='invalid snapshot format'});
if(selected.satellites&&(force||Date.now()-(lastLoad.satelliteMeta||0)>3600000)){lastLoad.satelliteMeta=Date.now();work.push((async()=>{const m=await get('satellite-metadata');if(m?.records&&m.retrieved_at)snapshots.satelliteMeta=m})())}
if(!configLoaded){configLoaded=true;work.push((async()=>{const c=await get('world-config');if(c)config={imagery:c.imagery&&local(c.imagery.tiles)?c.imagery:null,terrain:c.terrain&&local(c.terrain.tiles)?c.terrain:null}})())}
await Promise.all(work);if((config.imagery&&!map.getSource('world-earth'))||(config.terrain&&!map.getSource('world-dem'))||!map.getSource('world-hazards'))install();else refresh();buttons()
}finally{busy=false;if(pending){pending=false;queueMicrotask(()=>load(true))}}}
// The open popup belongs to one event or satellite: it follows it, and closes when it is no longer shown.
let popupFor=null;
const isSatellite=p=>['starlink','satellite'].includes(p.category),featureKey=p=>(isSatellite(p)?'sat:':'event:')+p.event_id;
function popupLines(p){
 const lines=isSatellite(p)?['Estimated subpoint · '+p.altitude_km+' km',stamp(p.observed_at),'Not live telemetry or service coverage.','Catalog ID: '+p.event_id,'Operator: '+(p.operator||'Unknown'),'Hardware: '+(p.model||'Unknown'),'Launch year: '+(p.launch_year||'Unknown')]
  :[p.category==='earthquake'?'M'+p.magnitude+(Number.isFinite(p.depth_km)?' · depth '+p.depth_km+' km':' · depth not reported'):p.category+' · observed event',stamp(p.observed_at),'Not a confirmed internet outage.'];
 const title=document.createElement('strong');title.textContent=p.name;
 return [title,...lines.map(t=>{const a=document.createElement('small');a.textContent=t;return a})];
}
function updatePopup(shown){
 if(!popupFor||!popup?.isOpen()){popupFor=null;return}
 const f=shown.find(x=>featureKey(x.properties)===popupFor.key);
 if(!f){popup.remove();popupFor=null;return}
 if(isSatellite(f.properties)){popup.setLngLat(f.geometry.coordinates);popupFor.el.replaceChildren(...popupLines(f.properties))}
}
// A class, not an inline cursor: the infrastructure layers set and clear that one themselves.
function pointer(e){const w=wants();map.getCanvas().classList.toggle('over-world',(w.quakes||w.events||w.satellites)&&hits(e.point).length>0)}
function hits(p){const l=layers.filter(x=>map.getLayer(x));return l.length?map.queryRenderedFeatures(p,{layers:l}):[]}
function show(e){if(window.PiriIntelligence?.hasHit(e.point))return;const f=hits(e.point)[0];if(!f)return;const el=document.createElement('div');el.className='world-popup';el.append(...popupLines(f.properties));popup?.remove();popup=new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(el).addTo(map);popupFor={key:featureKey(f.properties),el}}
// The view asked for, even while it waits for the style, so a Day/Night switch keeps it.
window.PiriWorld={projection:()=>['globe','earth'].includes(wanted)?'globe':'mercator',hasHit:p=>!!map&&hits(p).length>0,inspectBuilding:e=>mode==='city'&&!!window.PiriCity?.inspect(map,e),attach(m){map=m;
const metro=$('metro');for(const [i,city] of (window.PiriCity?.metros||[]).entries()){const opt=document.createElement('option');opt.value=String(i);opt.textContent=city[0];metro.append(opt)}metro.onchange=()=>{if(metro.value==='')return;const city=window.PiriCity.metros[Number(metro.value)];if(city)view('city',true,city.slice(1))};for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{view(b.dataset.view);
// From a world view there are no buildings to see yet: ask for the city.
if(b.dataset.view==='city'&&!metro.disabled&&map.getZoom()<12){metro.focus();$('city-note').textContent='Choose a metro below to fly to its 3D buildings, or zoom in to any city.'}};for(const x of document.querySelectorAll('[data-hazard],#hazard-age,#hazard-mag,#satellites,#satellite-category'))x.onchange=()=>{refresh();load()};for(const id of Object.values(satFields).concat('sat-altitude'))$(id).onchange=refresh;let satSearchTimer;$('sat-search').oninput=()=>{clearTimeout(satSearchTimer);satSearchTimer=setTimeout(refresh,120)};$('sat-clear').onclick=()=>{$('satellite-category').value='all';for(const id of Object.values(satFields).concat('sat-altitude','sat-search'))$(id).value='';refresh()};map.on('style.load',install);map.on('click',show);map.on('mousemove',pointer);buttons();install();load();setInterval(()=>load(),65000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})}};
})();
