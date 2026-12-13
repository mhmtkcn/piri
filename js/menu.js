/* Map-first navigation; native details, no extra runtime dependencies. */
(() => {
'use strict';
const $=id=>document.getElementById(id),panel=$('panel'),toggle=$('toggle-panel'),hide=$('panel-hide');
const sections=[...panel.querySelectorAll('details.panel-section')];
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const mobile=matchMedia('(max-width: 700px)');
let map,resizeQueued=false;
function resize(){if(resizeQueued)return;resizeQueued=true;requestAnimationFrame(()=>{resizeQueued=false;map?.resize()})}
function setOpen(open,focus=false,remember=true){
 panel.classList.toggle('collapsed',!open);document.documentElement.classList.toggle('menu-collapsed',!open);
 toggle.setAttribute('aria-expanded',String(open));toggle.hidden=open;
 panel.inert=!open;if(remember)storage.set('piri-panel-'+(mobile.matches?'mobile':'desktop'),open?'open':'closed');
 if(focus)(open?hide:toggle).focus();resize();
}
// First visit: the menu is open on desktop but folded away on phones, where it would cover
// most of the map. After that, each layout remembers what the visitor chose.
function restore(){const saved=storage.get('piri-panel-'+(mobile.matches?'mobile':'desktop'));setOpen(saved===null?!mobile.matches:saved==='open',false,false)}
function setCount(id,count,always=false){$(id).textContent=count||always?String(count):''}
function counts(){
 const n=s=>panel.querySelectorAll(s).length,infra=n('#layers input:checked'),hazards=n('[data-hazard]:checked'),sat=$('satellites').checked?1:0,traffic=n('#air-traffic:checked,#ship-traffic:checked');
 $('layer-overview').textContent=(infra+hazards+sat+traffic)+' layers on';
 setCount('infra-active',infra,true);setCount('hazard-active',hazards);setCount('sat-active',sat);setCount('traffic-active',traffic);
 setCount('cable-active',n('#section-cables select option:checked:not([value=""])'));
 setCount('fac-active',n('#section-facilities select option:checked:not([value=""])')+n('#fac-area:checked'));
}
for(const s of sections){
 const saved=storage.get('piri-section-'+s.id);
 if(saved!==null)s.open=saved==='open';
 s.addEventListener('toggle',()=>storage.set('piri-section-'+s.id,s.open?'open':'closed'));
}
hide.onclick=()=>setOpen(false,true);toggle.onclick=()=>setOpen(true,true);
$('map-refresh').onclick=()=>location.reload();
$('collapse-sections').onclick=()=>sections.forEach(s=>s.open=false);
$('expand-sections').onclick=()=>sections.forEach(s=>s.open=true);
panel.addEventListener('change',counts);
panel.addEventListener('click',()=>queueMicrotask(counts));
mobile.addEventListener('change',restore);
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;
 const editing=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable;
 if(e.key==='/'&&!editing){e.preventDefault();setOpen(true);$('q').focus()}
 if(e.key==='Escape'&&!editing&&!panel.classList.contains('collapsed'))setOpen(false,true);
});
restore();counts();
window.PiriMenu={attach(m){map=m;resize()},showDetail(){setOpen(true);panel.scrollTop=0},ready(){const el=$('map-ready');el.textContent='Infrastructure ready';el.classList.add('ready');setTimeout(()=>{if(el.classList.contains('ready'))el.hidden=true},3500)},error(){setOpen(true,false,false);const el=$('map-ready');el.hidden=false;el.textContent='Infrastructure could not load. Refresh the page to retry.'},counts};
})();
