/* Map-first navigation; native details, no extra runtime dependencies. */
(() => {
'use strict';
const $=id=>document.getElementById(id),panel=$('panel'),toggle=$('toggle-panel'),hide=$('panel-hide');
const sections=[...panel.querySelectorAll('details.panel-section')];
const storage={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const mobile=matchMedia('(max-width: 700px)');
let map,resizeQueued=false;
function resize(){if(resizeQueued)return;resizeQueued=true;requestAnimationFrame(()=>{resizeQueued=false;map?.resize()})}
// Phones only: the sheet can sit low (peek) so a selection stays in view above it.
const handle=$('sheet-handle');
function setPeek(peek){document.documentElement.classList.toggle('sheet-peek',peek);handle.setAttribute('aria-expanded',String(!peek));handle.setAttribute('aria-label',peek?'Show more of the menu':'Show less of the menu');resize()}
handle.onclick=()=>setPeek(!document.documentElement.classList.contains('sheet-peek'));
// The sheet's search button works from any scroll position: raise the sheet and go to the search box.
// The sheet bar repeats the logo and search only once the header has scrolled out of view.
const sheetBar=document.querySelector('.sheet-bar'),brandRow=document.querySelector('.brand-row');
if(sheetBar&&brandRow&&'IntersectionObserver' in window)new IntersectionObserver(([e])=>sheetBar.classList.toggle('header-out',!e.isIntersecting),{root:panel,threshold:0}).observe(brandRow);
else sheetBar?.classList.add('header-out');
$('sheet-search').onclick=()=>{setPeek(false);panel.scrollTop=0;$('q').focus()};
// Reset: drop everything in the address (selection, highlight, view position) and extra layers; theme and menu layout stay.
$('map-reset').onclick=()=>{try{localStorage.removeItem('piri-population')}catch{}location.assign(location.pathname)};
const help=$('shortcuts');
function showHelp(){if(!help.open)help.showModal()}
$('shortcuts-open').onclick=showHelp;
help.querySelector('[data-close]').onclick=()=>help.close();
help.addEventListener('click',e=>{if(e.target===help)help.close()});
// Zoom and copy act on whatever is in focus: the footprint bar first, then the open card.
function act(name){
 const bar=$('ni-focus-bar');
 if(!bar.hidden){(name==='zoom'?$('ni-focus-fit'):$('ni-focus-copy')).click();return}
 const d=$('detail'),faults=window.PiriIncidents;if(d.hidden&&faults?.only()){if(name==='zoom')faults.fit();else $('outage-copy').click();return}
 if(!d.hidden)d.querySelector(name==='zoom'?'[data-act="zoom"]':'[data-act="copy"]')?.click();
}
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
 const n=s=>panel.querySelectorAll(s).length;
 setCount('cable-active',n('#section-cables select option:checked:not([value=""])'));
 setCount('fac-active',n('#section-facilities select option:checked:not([value=""])')+n('#fac-area:checked'));
}
for(const s of sections){
 const saved=storage.get('piri-section-'+s.id);
 if(saved!==null)s.open=saved==='open';
 s.addEventListener('toggle',()=>storage.set('piri-section-'+s.id,s.open?'open':'closed'));
}
hide.onclick=()=>setOpen(false,true);toggle.onclick=()=>{setPeek(false);setOpen(true,true)};
for(const a of document.querySelectorAll('.skip-link'))a.addEventListener('click',e=>{e.preventDefault();
 const to=a.getAttribute('href');if(to==='#q'){setOpen(true);$('q').focus()}else if(to==='#map')(map?.getCanvas()||$('map')).focus();else window.PiriMenu.openTo($('section-incidents'))});
$('map-refresh').onclick=()=>location.reload();
panel.addEventListener('change',counts);
panel.addEventListener('click',()=>queueMicrotask(counts));
mobile.addEventListener('change',restore);
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;
 const editing=e.target.matches?.('input:not([type=checkbox]),textarea,select')||e.target.isContentEditable;
 if(e.key==='/'&&!editing){e.preventDefault();setOpen(true);$('q').focus()}
 if(editing||document.querySelector('dialog[open]'))return;
 if(e.key==='?'){e.preventDefault();showHelp()}
 else if(e.key==='z')act('zoom');
 else if(e.key==='c')act('copy');
 else if(e.key==='t')$(document.documentElement.dataset.theme==='day'?'night':'day').click();
 if(e.key==='Escape'&&!editing&&!panel.classList.contains('collapsed'))setOpen(false,true);
});
restore();counts();
window.PiriMenu={attach(m){map=m;resize()},showDetail(){setOpen(true);if(mobile.matches)setPeek(true);this.revealDetail()},
 // On phones the menu is a short bottom sheet: bring the card itself to its top.
 revealDetail(){const d=$('detail');panel.scrollTop=d&&!d.hidden&&matchMedia('(max-width:700px)').matches?Math.max(0,d.getBoundingClientRect().top-panel.getBoundingClientRect().top+panel.scrollTop-8-handle.offsetHeight):0},ready(){const el=$('map-ready');el.textContent='Infrastructure ready';el.classList.add('ready');setTimeout(()=>{if(!el.classList.contains('ready'))return;
  // Hiding the note shortens the menu; keep whatever is on screen where it is.
  const h=panel.scrollHeight;el.hidden=true;if(panel.scrollTop>0)panel.scrollTop-=h-panel.scrollHeight},3500)},error(msg){setOpen(true,false,false);const el=$('map-ready');el.hidden=false;el.classList.remove('ready');el.classList.add('failed');el.textContent=msg||'Infrastructure could not load. Refresh the page to retry.'},
 // Open one section and bring it to the top of the menu.
 openTo(s){setOpen(true);setPeek(false);s.open=true;requestAnimationFrame(()=>{panel.scrollTop+=s.getBoundingClientRect().top-panel.getBoundingClientRect().top-(mobile.matches?handle.offsetHeight:$('panel-top').offsetHeight)-4;s.querySelector('summary').focus({preventScroll:true})})},counts};
})();
