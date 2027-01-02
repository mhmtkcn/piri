/* Progressive local tile delivery with a validated GeoJSON fallback. */
(() => {
'use strict';
const keys=['cables','landing','facilities','ixps','fibre'];
const cache=new Map();
let manifest=null,protocol;
function valid(m){
 if(!m||m.schema!==1||typeof m.revision!=='string'||!/^[a-f0-9]{20}$/.test(m.revision))return false;
 const base='/data/tiled/'+m.revision+'/';
 return m.catalog===base+'catalog.json'&&keys.every(k=>m.layers?.[k]===base+k+'.pmtiles');
}
async function json(url,options){const r=await fetch(url,options);if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function loadScript(){if(window.pmtiles?.Protocol)return Promise.resolve();return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/vendor/pmtiles/pmtiles.js?v=4.5.0';const timeout=setTimeout(()=>{s.remove();reject(Error('PMTiles library timed out'))},7000);s.onload=()=>{clearTimeout(timeout);resolve()};s.onerror=()=>{clearTimeout(timeout);reject(Error('PMTiles library unavailable'))};document.head.append(s)})}
async function range(url){
 const r=await fetch(url,{headers:{Range:'bytes=0-126'},cache:'no-cache',signal:AbortSignal.timeout(7000)});
 if(r.status!==206||!/^bytes 0-126\/\d+$/.test(r.headers.get('Content-Range')||'')||!['','identity'].includes(r.headers.get('Content-Encoding')||'')){await r.body?.cancel();throw Error('Server does not support identity PMTiles ranges')}
 const b=new Uint8Array(await r.arrayBuffer());
 if(b.length!==127||String.fromCharCode(...b.slice(0,7))!=='PMTiles'||b[7]!==3)throw Error('Invalid PMTiles header');
}
// An image archive leaves out tiles with nothing in them (the population grid has none where nobody lives).
// PMTiles answers those with null, and MapLibre then keeps the tile loading forever: the map never goes idle.
// An all-zero 256 px tile says "nothing here" instead.
const BLANK='iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQAAAAB0CZXLAAAAH0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAABYOSdlwAAAABJRU5ErkJggg==';
const blank=()=>Uint8Array.from(atob(BLANK),c=>c.charCodeAt(0));
async function tile(params,abort){const r=await protocol.tile(params,abort);return r.data===null?{...r,data:blank()}:r}
function register(){if(protocol)return;protocol=new pmtiles.Protocol();maplibregl.addProtocol('pmtiles',tile)}
async function prepare(){
 if(new URLSearchParams(location.search).get('tiles')==='0')return null;
 try{
  const m=await json('/data/tile-manifest.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)});
  if(!valid(m))throw Error('Invalid tile manifest');
  // The catalog downloads alongside and is not awaited here: the map can draw from the archives without it.
  const catalog=json(m.catalog,{signal:AbortSignal.timeout(20000)}).then(c=>{
   if(!keys.every(k=>c[k]?.type==='FeatureCollection'&&Array.isArray(c[k].features)))throw Error('Incomplete compact catalog');
   return c});
  catalog.catch(()=>{});
  await Promise.all([loadScript(),...keys.map(k=>range(m.layers[k]))]);
  register()
  manifest=m;return {catalog};
 }catch(e){console.warn('PIRI tile mode unavailable; using GeoJSON',e);manifest=null;return null}
}
function source(kind,fallback){return manifest?{type:'vector',url:'pmtiles://'+location.origin+manifest.layers[kind],...(fallback.attribution?{attribution:fallback.attribution}:{})}:fallback}
function layer(l){return manifest&&keys.includes(l.source)?{...l,'source-layer':l.source}:l}
async function detail(kind,f){
 if(!manifest||f.properties._detail==null)return f.properties;
 const k={cable:'cables',landing:'landing',fac:'facilities',ix:'ixps',fibre:'fibre'}[kind],shard=f.properties._detail;
 if(!k||!Number.isInteger(shard)||shard<0)return f.properties;
 const url='/data/tiled/'+manifest.revision+'/details/'+k+'/'+shard+'.json';
 if(cache.has(url)){const hit=cache.get(url);cache.delete(url);cache.set(url,hit)}
 else{const limit=window.PiriRuntime?.settings.detailCache||32;if(cache.size>=limit)cache.delete(cache.keys().next().value);const promise=json(url,{signal:AbortSignal.timeout(8000)}).catch(e=>{if(cache.get(url)===promise)cache.delete(url);throw e});cache.set(url,promise)}
 const doc=await cache.get(url),id=String(f.properties.id);
 if(!Object.hasOwn(doc,id))throw Error('Record missing in detail shard');
 return {...doc[id],...f.properties};
}
// Load the PMTiles reader and register its protocol once, for any PMTiles source (also used by the population layer).
async function ensureProtocol(){await loadScript();register()}
window.PiriTiles={prepare,source,layer,detail,ensureProtocol,active:()=>!!manifest};
})();
