/* Population density: people per km² from GHSL GHS-POP, drawn as a heat map under the infrastructure.
   scripts/population.py stores value = round(1000 * log10(1 + people per km²)) in a raster-DEM archive,
   and a color-relief layer colours it here, with its own palette for Day and Night. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const SOURCE='population',LAYER='population-density',KEY='piri-population';
 const value=d=>Math.round(1000*Math.log10(1+d));
 // People per km² at each colour stop; the first stop is fully transparent so empty land shows the basemap.
 const STOPS=[0,1,10,50,250,1000,5000,20000];
 const RAMPS={
  night:['rgba(0,0,0,0)','#3d1a78','#6a2c91','#9b3a8f','#cc4778','#f0605d','#fd9a6a','#fcfdbf'],
  day:['rgba(255,255,255,0)','#fff1b8','#fed976','#feb24c','#fd8d3c','#f03b20','#bd0026','#67000d'],
 };
 // The grid is 1 km: strong across countries, faint by street level so streets and sites stay readable.
 const OPACITY=['interpolate',['linear'],['zoom'],5,0.78,9,0.5,12,0.28,15,0.16];
 let map=null,doc=null,ready=null;
 const theme=()=>document.documentElement.dataset.theme==='day'?'day':'night';
 const ramp=()=>['interpolate',['linear'],['elevation'],...STOPS.flatMap((s,i)=>[value(s),RAMPS[theme()][i]])];
 // Blue is always 0 in the tiles but its factor must not be: color-relief divides by the smallest factor.
 const ENCODING={redFactor:256,greenFactor:1,blueFactor:1/256,baseShift:0};
 const valid=m=>m&&m.schema===1&&typeof m.url==='string'&&/^\/data\/population\/[a-f0-9]{20}\/population\.pmtiles$/.test(m.url)&&m.encoding?.redFactor===ENCODING.redFactor&&m.encoding?.greenFactor===ENCODING.greenFactor&&m.encoding?.blueFactor===ENCODING.blueFactor;

 // Under the basemap's labels, so city names stay readable on top of the heat, and under all infrastructure.
 const INFRA=new Set(['cables','landing','facilities','ixps','fibre','ix-links','intelligence-focus']);
 function beforeId(){for(const l of map.getStyle().layers)if(l.type==='symbol'||INFRA.has(l.source))return l.id;return undefined}
 function legend(){
  const bar=$('population-scale');if(!bar)return;
  const max=value(STOPS[STOPS.length-1]);
  bar.style.background='linear-gradient(to right,'+STOPS.map((s,i)=>`${RAMPS[theme()][i]} ${(100*value(s)/max).toFixed(1)}%`).join(',')+')';
 }
 function addLayer(){
  if(!map.getSource(SOURCE))map.addSource(SOURCE,{type:'raster-dem',url:'pmtiles://'+location.origin+doc.url,encoding:'custom',
   ...ENCODING,
   tileSize:256,maxzoom:doc.maxzoom,attribution:doc.attribution});
  if(!map.getLayer(LAYER))map.addLayer({id:LAYER,type:'color-relief',source:SOURCE,paint:{'color-relief-color':ramp(),'color-relief-opacity':OPACITY}},beforeId());
 }
 function apply(on){
  if(on){addLayer();map.setLayoutProperty(LAYER,'visibility','visible')}
  else if(map.getLayer(LAYER))map.setLayoutProperty(LAYER,'visibility','none');
  $('population-legend').hidden=!on;legend();
 }
 let seq=0;
 async function toggle(on){
  const mine=++seq;
  try{localStorage.setItem(KEY,on?'1':'0')}catch{}
  if(on){await ready;await window.PiriTiles.ensureProtocol()}
  if(mine!==seq)return; // a later click won while this one waited for the data
  apply(on);
  const live=$('announce');if(live){live.textContent='';requestAnimationFrame(()=>{live.textContent=on?'Population density shown':'Population density hidden'})}
 }
 // After a theme switch: new colours, and back under the new basemap's labels.
 function retheme(){
  legend();
  if(!map||!map.getLayer(LAYER))return;
  map.setPaintProperty(LAYER,'color-relief-color',ramp());
  const before=beforeId();if(before&&before!==LAYER)map.moveLayer(LAYER,before);
 }
 async function attach(m){
  map=m;
  ready=fetch('/data/population.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).catch(()=>null).then(d=>{doc=valid(d)?d:null;return doc});
  if(!await ready)return; // no population data deployed: the toggle stays hidden
  const box=$('population');$('population-toggle').hidden=false;
  if(doc.epoch)$('population-epoch').textContent=String(doc.epoch);
  box.onchange=()=>toggle(box.checked);
  let saved=null;try{saved=localStorage.getItem(KEY)}catch{}
  if(saved==='1'){box.checked=true;toggle(true)}
 }
 window.PiriPopulation={attach,retheme,SOURCE,value};
})();
