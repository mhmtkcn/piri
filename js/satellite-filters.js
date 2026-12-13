/* Satellite metadata filters; pure functions reusable in tests. */
(() => {
'use strict';
const names={starlink:'Starlink',oneweb:'OneWeb',kuiper:'Amazon Leo / Kuiper',iridium:'Iridium',globalstar:'Globalstar',orbcomm:'ORBCOMM',ses:'SES / O3b',intelsat:'Intelsat',eutelsat:'Eutelsat',telesat:'Telesat',qianfan:'Qianfan',hulianwang:'Hulianwang',planet:'Planet',spire:'Spire',gps:'GPS',glonass:'GLONASS',galileo:'Galileo',beidou:'BeiDou',qzss:'QZSS',navic:'NavIC',goes:'GOES',noaa:'NOAA',sentinel:'Copernicus Sentinel',inmarsat:'Inmarsat',other:'Other catalogued satellites'};
function constellation(p){
 const n=String(p.name||'').toUpperCase();
 for(const [re,c] of [[/^STARLINK/,'starlink'],[/^ONEWEB/,'oneweb'],[/^(KUIPER|AMAZON LEO)/,'kuiper'],[/^IRIDIUM/,'iridium'],[/^GLOBALSTAR/,'globalstar'],[/^ORBCOMM/,'orbcomm'],[/^(SES[ -]|O3B)/,'ses'],[/^INTELSAT/,'intelsat'],[/^EUTELSAT/,'eutelsat'],[/^TELESAT/,'telesat'],[/^QIANFAN/,'qianfan'],[/^HULIANWANG/,'hulianwang'],[/^(FLOCK|SKYSAT)/,'planet'],[/^LEMUR/,'spire'],[/^(GPS|NAVSTAR)/,'gps'],[/^(GLONASS|COSMOS.*GLONASS)/,'glonass'],[/^GALILEO/,'galileo'],[/^(BEIDOU|BDS|COMPASS)/,'beidou'],[/^(QZS|QZSS)/,'qzss'],[/^(IRNSS|NAVIC)/,'navic'],[/^GOES/,'goes'],[/^NOAA/,'noaa'],[/^SENTINEL/,'sentinel'],[/^INMARSAT/,'inmarsat']])if(re.test(n))return c;
 return p.category==='starlink'?'starlink':p.constellation&&p.constellation!=='other'?p.constellation:'other';
}
function enrich(features,metadata={}){
 return features.map(f=>{const p=f.properties,c=constellation(p),m=Object.hasOwn(metadata,String(p.event_id))?metadata[String(p.event_id)]:{};
 return {...f,properties:{...p,constellation:c,operator:m.operator||'Unknown',country:m.country||'Unknown',model:m.model||'Unknown',bus:m.bus||'',launch_year:m.launch_year||'Unknown',metadata_known:!!m.catalog_name}};
 });
}
function match(p,q){
 if(q.category!=='all'&&p.constellation!==q.category)return false;
 for(const k of ['operator','country','model','launch_year'])if(q[k]&&p[k]!==q[k])return false;
 const a=Number(p.altitude_km);
 if(q.altitude==='low'&&!(Number.isFinite(a)&&a<2000))return false;
 if(q.altitude==='medium'&&!(a>=2000&&a<30000))return false;
 if(q.altitude==='high'&&!(a>=30000))return false;
 const needle=(q.search||'').trim().toLowerCase();
 return !needle||[p.name,p.event_id,p.operator,p.model,p.bus].join(' ').toLowerCase().includes(needle);
}
function acceptsSnapshot(previous,next,isSatellite=false){
 if(!Array.isArray(next?.data?.features)||!Number.isFinite(Date.parse(next.generated_at)))return false;
 if(!previous)return true;
 return Date.parse(next.generated_at)>=Date.parse(previous.generated_at)&&(!isSatellite||previous.catalog_group!=='active'||next.catalog_group==='active');
}
const api={names,constellation,enrich,match,acceptsSnapshot};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.PiriSatelliteFilters=api;
})();
