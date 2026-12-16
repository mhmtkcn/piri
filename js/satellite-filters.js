/* Satellite metadata filters; pure functions reusable in tests. */
(() => {
'use strict';
const names={starlink:'Starlink',oneweb:'OneWeb',kuiper:'Amazon Leo / Kuiper',iridium:'Iridium',globalstar:'Globalstar',orbcomm:'ORBCOMM',ses:'SES / O3b',intelsat:'Intelsat',eutelsat:'Eutelsat',telesat:'Telesat',qianfan:'Qianfan',hulianwang:'Hulianwang',planet:'Planet',spire:'Spire',gps:'GPS',glonass:'GLONASS',galileo:'Galileo',beidou:'BeiDou',qzss:'QZSS',navic:'NavIC',goes:'GOES',noaa:'NOAA',sentinel:'Copernicus Sentinel',inmarsat:'Inmarsat',other:'Other catalogued satellites'};
function constellation(p){
 const n=String(p.name||'').toUpperCase();
 for(const [re,c] of [[/^STARLINK/,'starlink'],[/^ONEWEB/,'oneweb'],[/^(KUIPER|AMAZON LEO)/,'kuiper'],[/^IRIDIUM/,'iridium'],[/^GLOBALSTAR/,'globalstar'],[/^ORBCOMM/,'orbcomm'],[/^(SES[ -]|O3B)/,'ses'],[/^INTELSAT/,'intelsat'],[/^EUTELSAT/,'eutelsat'],[/^TELESAT/,'telesat'],[/^QIANFAN/,'qianfan'],[/^HULIANWANG/,'hulianwang'],[/^(FLOCK|SKYSAT|PELICAN)/,'planet'],[/^LEMUR/,'spire'],[/^(GPS|NAVSTAR)/,'gps'],[/GLONASS/,'glonass'],[/^GALILEO|\(GALILEO/,'galileo'],[/^(BEIDOU|BDS|COMPASS)/,'beidou'],[/^(QZS|QZSS)/,'qzss'],[/^(IRNSS|NAVIC|NVS-)/,'navic'],[/^GOES/,'goes'],[/^NOAA/,'noaa'],[/^SENTINEL/,'sentinel'],[/^INMARSAT/,'inmarsat']])if(re.test(n))return c;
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
// Positions at viewing time, from each satellite's mean elements (CelesTrak GP): a Kepler
// orbit plus the steady drift caused by the Earth's bulge (J2). Good to a fraction of a
// degree for a few days, which is what a dot on a world map needs.
const MAX_ELEMENT_HOURS=72,RAD=Math.PI/180,MU=398600.8,RE=6378.135,J2=.001082616;
const hasElements=p=>Array.isArray(p?.gp)&&p.gp.length===6&&p.gp.every(Number.isFinite)&&p.gp[0]>0&&p.gp[1]>=0&&p.gp[1]<1;
const epochMs=p=>Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(p.epoch||'')?p.epoch:(p.epoch||'')+'Z');
function siderealAngle(ms){const d=ms/86400000+2440587.5-2451545;return ((280.46061837+360.98564736629*d)%360+360)%360*RAD}
function subpoint(p,ms,theta=siderealAngle(ms)){
 if(!hasElements(p))return null;
 const t=(ms-epochMs(p))/1000;if(!Number.isFinite(t))return null;
 const [rev,e,inc,node,perigee,anomaly]=p.gp,i=inc*RAD,c=Math.cos(i),no=rev*2*Math.PI/86400,b=1-e*e;
 // The catalogue's mean motion already includes the J2 term; take it out to get the semi-major axis.
 let a=Math.cbrt(MU/(no*no));a*=1-.5*J2*(RE/a)**2*(3*c*c-1)/Math.sqrt(b)**3;
 const k=1.5*J2*(RE/(a*b))**2*no;
 const O=node*RAD-k*c*t,w=perigee*RAD+k*(2.5*c*c-.5)*t,M=(anomaly*RAD+no*t)%(2*Math.PI);
 let E=M+e*Math.sin(M);for(let n=0;n<12;n++){const d=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));E-=d;if(Math.abs(d)<1e-9)break}
 const r=a*(1-e*Math.cos(E)),u=w+Math.atan2(Math.sqrt(b)*Math.sin(E),Math.cos(E)-e);
 const lon=(O+Math.atan2(Math.sin(u)*c,Math.cos(u))-theta)/RAD,lat=Math.asin(Math.max(-1,Math.min(1,Math.sin(u)*Math.sin(i))))/RAD;
 return {lon:((lon+180)%360+360)%360-180,lat,altitude:r-6371};
}
// Moves catalogue entries to where they are at "ms"; entries without usable elements are left out.
function locate(features,ms){
 const theta=siderealAngle(ms),at=new Date(ms).toISOString(),out=[];
 for(const f of features){const s=subpoint(f.properties,ms,theta);if(!s||!(s.altitude>0))continue;
  out.push({type:'Feature',geometry:{type:'Point',coordinates:[Math.round(s.lon*1e3)/1e3,Math.round(s.lat*1e3)/1e3]},properties:{...f.properties,altitude_km:Math.round(s.altitude),observed_at:at}})}
 return out;
}
const api={MAX_ELEMENT_HOURS,hasElements,subpoint,locate,names,constellation,enrich,match,acceptsSnapshot};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.PiriSatelliteFilters=api;
})();
