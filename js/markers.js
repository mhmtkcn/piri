/* Local, reusable GPU symbol sprites. No external image requests. */
(() => {
'use strict';
const styles={
 facility:{id:'piri-dc-square',token:'fac',shape:'square'},
 advanced:{id:'piri-advanced-hexagon',token:'advanced',shape:'hexagon'},
 landing:{id:'piri-landing-anchor',token:'landing',shape:'circle'},
 exchange:{id:'piri-ix-diamond',token:'ix',shape:'diamond'},
 earthquake:{id:'piri-quake-seismic',token:'quake',shape:'seismic'}
};
const runtime=typeof module!=='undefined'&&module.exports?require('./runtime-policy.js'):window.PiriRuntime;
const colorOf=kind=>runtime.color(styles[kind].token);
function contains(shape,x,y,r){
 if(shape==='square')return Math.max(Math.abs(x),Math.abs(y))<=r*.78;
 if(shape==='diamond')return Math.abs(x)+Math.abs(y)<=r;
 if(shape==='hexagon')return Math.abs(x)<=r*.866 && Math.abs(y)+Math.abs(x)/Math.sqrt(3)<=r;
 if(shape==='seismic'||shape==='circle')return x*x+y*y<=r*r;
 return false;
}
// Seismic pulse: a white zig-zag inside a red outlined disk.
function pulse(x,y){
 const points=[[-.64,0],[-.34,0],[-.17,-.40],[.04,.43],[.24,-.25],[.38,0],[.64,0]];
 return points.slice(1).some((b,i)=>{const a=points[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<.082});
}
function glyph(kind,x,y){
 if(kind==='earthquake')return pulse(x,y);
 if(kind==='facility'||kind==='advanced')return Math.abs(x)<.36&&[-.25,0,.25].some(v=>Math.abs(y-v)<.055);
 if(kind==='landing')return (Math.abs(Math.hypot(x,y+.37)-.105)<.045)||(Math.abs(x)<.05&&y>-.28&&y<.43)||(Math.abs(y+.12)<.05&&Math.abs(x)<.23)||(y>.06&&Math.abs(Math.hypot(x,y-.06)-.37)<.055);
 return false;
}
function image(kind){
 const style=styles[kind],width=48,height=48,data=new Uint8Array(width*height*4);
 const rgb=colorOf(kind).slice(1).match(/../g).map(s=>parseInt(s,16));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let n=0,r=0,g=0,b=0;
  for(const oy of [.25,.75])for(const ox of [.25,.75]){
   const u=(x+ox-width/2)/(width/2),v=(y+oy-height/2)/(height/2);
   if(!contains(style.shape,u,v,.94))continue;
   const c=contains(style.shape,u,v,.72)?(glyph(kind,u,v)?[255,255,255]:rgb):contains(style.shape,u,v,.82)?[247,250,255]:[21,32,49];
   n++;r+=c[0];g+=c[1];b+=c[2];
  }
  const i=(y*width+x)*4;
  if(n){data[i]=Math.round(r/n);data[i+1]=Math.round(g/n);data[i+2]=Math.round(b/n);data[i+3]=Math.round(n*255/4);}
 }
 return {width,height,data};
}
// The basemap style names a few icons its sprite doesn't carry ("circle-11", "wood-pattern").
// A plain dot stands in for circle icons; anything else gets a transparent pixel, which is what was drawn anyway.
function standIn(id){
 if(!/^circle(?:-|$)/.test(id))return {width:1,height:1,data:new Uint8Array(4)};
 const size=22,data=new Uint8Array(size*size*4),r=size/2;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const d=Math.hypot(x+.5-r,y+.5-r),i=(y*size+x)*4,a=Math.max(0,Math.min(1,r*.55-d+.5));if(a){data[i]=148;data[i+1]=163;data[i+2]=184;data[i+3]=Math.round(a*200)}}
 return {width:size,height:size,data};
}
function install(map,only){
 for(const kind of Object.keys(styles)){
  const id=styles[kind].id;
  if((!only||id===only)&&!map.hasImage(id))map.addImage(id,image(kind),{pixelRatio:2});
 }
}
function layout(kind,size){
 return {'icon-image':styles[kind].id,'icon-size':size,'icon-allow-overlap':true,
  'icon-ignore-placement':true,'icon-pitch-alignment':'viewport','icon-rotation-alignment':'viewport'};
}
// Classify only explicitly reported types, never infer hyperscale from operator or network count.
const advancedKinds=new Set(['cloud','cloud_region','hyperscale','ai','ai_campus','dedicated_ai']);
const isAdvanced=kind=>advancedKinds.has(kind);
function facilityLayout(features,size){
 const ids=[...new Set(features.filter(f=>isAdvanced(f.properties.kind)&&f.properties.id!=null).map(f=>String(f.properties.id)))];
 const l=layout('facility',size);
 if(ids.length)l['icon-image']=['case',['in',['to-string',['get','id']],['literal',ids]],styles.advanced.id,styles.facility.id];
 return l;
}
const api={styles,image,install,standIn,layout,contains,facilityLayout,isAdvanced,colorOf};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.PiriMarkers=api;
})();
