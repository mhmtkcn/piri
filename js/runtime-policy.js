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
const api={policy,contains};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
window.PiriRuntime={...api,settings:policy({mobile:matchMedia('(max-width: 700px)').matches,memory:navigator.deviceMemory||0,ratio:devicePixelRatio||1,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches})};
})();
