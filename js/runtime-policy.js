/* Shared runtime policy; no telemetry or persistent device identification. */
(() => {
'use strict';
function policy({mobile=false,memory=0,ratio=1,reduced=false}={}){
 const constrained=mobile||(memory>0&&memory<=4);
 return {pixelRatio:Math.min(ratio||1,constrained?1.5:2),tileCache:constrained?48:96,
         detailCache:constrained?8:32,fadeDuration:reduced?0:constrained?150:300};
}
function contains(bounds,coordinates){
 const [x,y]=coordinates,west=bounds.getWest(),east=bounds.getEast();
 if(y<bounds.getSouth()||y>bounds.getNorth())return false;
 if(east-west>=360)return true;
 const span=((east-west)%360+360)%360;
 return ((x-west)%360+360)%360<=span;
}
function routeBounds(geom){
 const lines=geom.type==='MultiLineString'?geom.coordinates:[geom.coordinates],intervals=[],ys=[];
 const mod=x=>((x%360)+360)%360;
 function add(a,b){const start=mod(Math.min(a,b)),end=start+Math.abs(b-a);intervals.push([start,Math.min(end,360)]);if(end>360)intervals.push([0,end-360])}
 for(const line of lines){let prev=null;for(const [x,y] of line){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid route coordinate');ys.push(y);if(prev===null)add(x,x);else{let delta=x-prev;if(Math.abs(delta)>180)delta=mod(delta+180)-180;add(prev,prev+delta)}prev=x}}
 if(!ys.length)throw Error('Missing geometry');
 const merged=[];for(const [a,b] of intervals.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){const p=merged.at(-1);if(p&&a<=p[1]+1e-9)p[1]=Math.max(p[1],b);else merged.push([a,b])}
 let gap=-1,start=0,minY=90,maxY=-90;for(const y of ys){minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 merged.forEach((p,i)=>{const next=merged[(i+1)%merged.length][0]+(i===merged.length-1?360:0);if(next-p[1]>gap){gap=next-p[1];start=mod(next)}});
 if(gap<=1e-9)return [[-180,minY],[180,maxY]];
 const west=mod(start+180)-180;return [[west,minY],[west+360-gap,maxY]];
}
// Map and legend colours come from the CSS tokens in css/style.css (:root).
// PALETTE is only the fallback when no stylesheet is available (tests, failed CSS);
// tests/test_palette.js keeps it identical to the CSS.
const PALETTE={cable:'#2fd3c6',landing:'#14b8a6',fac:'#3185e6',advanced:'#e5a538',ix:'#b56aee',fibre:'#ff9f43',quake:'#ef4444',storm:'#eab308',fire:'#f97316',flood:'#38bdf8',volcano:'#d946ef',event:'#a78bfa',landslide:'#b7791f',down:'#ff4d4f',repair:'#ffb020','incident-case':'#0b1020'};
function color(name){let v='';try{v=getComputedStyle(document.documentElement).getPropertyValue('--'+name).trim()}catch{}return v||PALETTE[name]}
function count(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null}
const api={policy,contains,routeBounds,count,color,PALETTE};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
window.PiriRuntime={...api,settings:policy({mobile:matchMedia('(max-width: 700px)').matches,memory:navigator.deviceMemory||0,ratio:devicePixelRatio||1,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches})};
})();
