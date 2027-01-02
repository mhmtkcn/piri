/* piri: a map of the internet's physical layer */
(() => {
  'use strict';

  const C = window.PiriRuntime.color;
  // Read when a layer is built, so the colours follow the Day or Night theme set below.
  const COLORS = { get cable(){return C('cable')}, get fibre(){return C('fibre')}, get landing(){return C('landing')}, get fac(){return C('fac')}, get ix(){return C('ix')}, get hl(){return C('map-hl')||'#ffffff'}, get casing(){return C('map-casing')||'rgba(0,0,0,0)'} };
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const LAYER_GROUPS = {
    cables: ['cables-casing', 'cables', 'cables-hit', 'cables-hl', 'cables-country-hl'],
    fibre: ['fibre', 'fibre-planned', 'fibre-hit', 'fibre-hl'],
    landing: ['landing'],
    facilities: ['facilities', 'facilities-hl'],
    ixps: ['ix-links', 'ixps', 'ixps-hl'],
  };

  const $ = id => document.getElementById(id);
  // Size the opening flat map so the whole world fits across the map (world width is 512*2^z px).
  function openingZoom(){
    const el=document.getElementById('map'),width=el?.clientWidth||innerWidth;
    return Math.max(1,Math.min(2.4,Math.log2(width/512)));
  }
  // Shareable state lives in the query string; MapLibre keeps the camera in the hash.
  let browsing=false, lastSearch=location.search;
  const link$={
    get:k=>new URLSearchParams(location.search).get(k),
    set(changes){
      const u=new URL(location.href);
      for(const [k,v] of Object.entries(changes)){
        if(v==null||v==='')u.searchParams.delete(k);
        else u.searchParams.set(k,String(v));
      }
      if(u.search===location.search)return;
      const method=browsing?'pushState':'replaceState';
      history[method](history.state,'',u.pathname+u.search+u.hash);
      lastSearch=u.search;
    },
  };
  window.PiriLink=link$;
  // Read once at start-up: filter setup clears the selection (and its link) before restore runs.
  const initialLink=new URLSearchParams(location.search),initialHash=location.hash.replace('#','');
  let theme;
  try { theme = localStorage.getItem('piri-theme'); } catch {}
  if (!['day','night'].includes(theme)) theme='day';
  const themeURL = t => 'https://tiles.openfreemap.org/styles/'+(t==='day'?'positron':'dark');
  // Red is kept for cable faults: cables whose own colour is red are drawn in a violet of the same depth.
  function cableColor(){
    const own=['coalesce',['get','color'],COLORS.cable],ch=i=>['at',i,['var','c']];
    return ['let','c',['to-rgba',['to-color',own]],['case',['all',['>',ch(0),130],['>',ch(0),['*',1.75,ch(1)]],['>',ch(0),['*',1.5,ch(2)]]],
      ['rgb',['*',.68,ch(0)],['+',30,['*',.7,ch(1)]],['*',.9,ch(0)]],own]];
  }
  // Repaint the infrastructure layers after a theme switch; they keep their paint when the basemap changes.
  function applyMapTheme(){
    const set=(id,prop,v)=>{if(map.getLayer(id))map.setPaintProperty(id,prop,v)};
    for(const id of ['fibre','fibre-planned'])set(id,'line-color',COLORS.fibre);
    for(const id of ['cables','cables-country-hl'])set(id,'line-color',cableColor());
    for(const id of ['cables-hl','fibre-hl'])set(id,'line-color',COLORS.hl);
    for(const id of ['facilities-hl','ixps-hl'])set(id,'circle-stroke-color',COLORS.hl);
    set('cables-casing','line-color',COLORS.casing);
    if(basemapLost)set('background','background-color',C('bg'));
    window.PiriPopulation?.retheme();window.PiriIncidents?.retheme();
  }
  function reflectTheme(){document.documentElement.dataset.theme=theme;document.querySelector('meta[name=theme-color]')?.setAttribute('content',theme==='day'?'#eef4f8':'#0b1020');for(const t of ['day','night'])$(t).setAttribute('aria-pressed',String(t===theme));}
  reflectTheme();
  // Without WebGL MapLibre throws here; say why instead of leaving "Loading infrastructure…" up.
  let map;
  try{map = new maplibregl.Map({
    container: 'map',
    style: themeURL(theme),
    center: [10, 30],
    zoom: openingZoom(),
    hash: true,
    attributionControl: { compact: true, customAttribution: '<a href="web/credits.html">Data credits</a>' },
    maxTileCacheSize: window.PiriRuntime.settings.tileCache,
    pixelRatio: window.PiriRuntime.settings.pixelRatio,
    fadeDuration: window.PiriRuntime.settings.fadeDuration,
  })}catch(e){console.error(e);window.PiriMenu?.error("The map can't start: this browser has WebGL turned off or doesn't support it. Turn on hardware acceleration or try another browser.");return}
  // If the base map can't load (OpenFreeMap down, blocked or offline), draw the infrastructure on a plain background.
  let basemapLost=false;
  const plainStyle=()=>({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':C('bg')}}]});
  function loseBasemap(){
    if(basemapLost||map.isStyleLoaded())return;
    basemapLost=true;console.warn('Base map unavailable; using a plain background');
    map.setStyle(plainStyle());
    const n=$('basemap-note');n.textContent="The base map didn't load, so countries and coastlines are missing. Cables, sites and search still work. Refresh to try again.";n.hidden=false;
  }
  const basemapTimer=setTimeout(loseBasemap,20000),basemapError=e=>{if(/\/styles\//.test(e?.error?.url||e?.error?.message||''))loseBasemap()};
  map.on('error',basemapError);
  map.once('style.load',()=>{clearTimeout(basemapTimer);map.off('error',basemapError)});
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  // Wide enough that "1000 km" fits inside the bar at the menu's text size.
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 140 }), 'bottom-right');
  window.PiriMenu?.attach(map);
  map.on('styleimagemissing', e => {
    window.PiriMarkers.install(map,e.id);
    if(!map.hasImage(e.id))map.addImage(e.id,window.PiriMarkers.standIn(e.id),{pixelRatio:2});
  });
  // Open in the chosen view (flat by default) instead of drawing flat first and switching a moment later.
  // Runs on every style load, so a Day/Night switch keeps the view too.
  map.on('style.load', () => {
    window.PiriMarkers.install(map);
    const want=window.PiriWorld?.projection?.()||'globe';
    try{if(typeof map.setProjection==='function'&&map.getProjection()?.type!==want)map.setProjection({type:want})}catch(e){console.warn('Projection unavailable',e)}
    updateScale();
  });
  // One bar can't measure a globe seen whole: the distance it shows is true only at the centre.
  function updateScale(){
    const el=document.querySelector('.maplibregl-ctrl-scale');if(!el)return;
    el.style.visibility=map.getProjection?.()?.type==='globe'&&map.getZoom()<5?'hidden':'';
  }
  map.on('zoomend',updateScale);map.on('projectiontransition',updateScale);

  const data = {};
  let searchIndex = [],searchClient=null;
  const byKey = new Map(); // "kind:id" -> feature

  // Canonical, build-time enrichment is shared by tiles, index, details and fallback.
  const fetchJSON = async (url) => {
    const r = await fetch(url, {cache:'no-cache',signal:AbortSignal.timeout(10000)});
    if (!r.ok) { const e=new Error(url+': '+r.status);e.status=r.status;throw e; }
    return r.json();
  };
  const unavailable = new Set();
  async function layerFile(key, filename) {
    try {
      let doc;
      try { doc=await fetchJSON('data/canonical/'+filename); }
      catch(e) { if(e.status!==404)throw e;doc=await fetchJSON('data/'+filename); }
      if(doc?.type!=='FeatureCollection'||!Array.isArray(doc.features))throw Error('Invalid layer');
      return doc;
    } catch(e) { unavailable.add(key);console.warn('Infrastructure layer unavailable',key,e);return EMPTY; }
  }
  const metaPending=fetchJSON('data/meta.json').catch(()=>null);
  // With vector tiles the map draws from the archives; the catalog (names, search, filters) arrives alongside.
  const tiles=window.PiriTiles.prepare();
  const layerFiles=()=>Promise.all([
    layerFile('cables','cables.geojson'),layerFile('landing','landing-points.geojson'),
    layerFile('facilities','facilities.geojson'),layerFile('ixps','ixps.geojson'),layerFile('fibre','fibre.geojson')]);
  const geography=tiles.then(t=>t?t.catalog.then(c=>[c.cables,c.landing,c.facilities,c.ixps,c.fibre],e=>{console.warn('Catalog unavailable; using GeoJSON records',e);return layerFiles()}):layerFiles());
  const loaded=geography.then(([cables,landing,facilities,ixps,fibre])=>{
    if(unavailable.size===5)throw Error('All infrastructure layers unavailable');
    Object.assign(data,{cables,landing,facilities,ixps,fibre});
    const known=cables.features.filter(f=>list(f.properties.owners).length).length;
    $('owner-coverage').textContent=known.toLocaleString()+' / '+cables.features.length.toLocaleString()+' cable systems with reported ownership';
    $('owner-label').textContent='Owner (known for '+known.toLocaleString()+' of '+cables.features.length.toLocaleString()+' cables)';
    buildIndex();setCounts();
    if(unavailable.size){
      $('layer-warning').textContent='Unavailable layers: '+[...unavailable].join(', ')+'. Refresh to retry.';
      $('layer-warning').hidden=false;
    }
    metaPending.then(meta=>{data.meta=meta;showFreshness();});
  });

  // Infrastructure sources and layers. With vector tiles this runs as soon as the style is ready,
  // without waiting for the catalog or for the base map to finish loading.
  let drawn=false;
  function draw(){
    if(drawn)return;drawn=true;
    window.PiriMarkers.install(map);
    map.addSource('cables', window.PiriTiles.active()?window.PiriTiles.source('cables', {attribution:'© TeleGeography (CC BY-NC-SA 3.0)'}):{ type: 'geojson', data: renderData(data.cables,'id,name,color'.split(',')), tolerance: 0.65, attribution: '© <a href="https://www.submarinecablemap.com/">TeleGeography</a> (CC BY-NC-SA 3.0)' });
    map.addSource('landing', window.PiriTiles.active()?window.PiriTiles.source('landing', {attribution:'© TeleGeography (CC BY-NC-SA 3.0)'}):{ type: 'geojson', data: renderData(data.landing,'id,name'.split(',')), maxzoom:12 });
    map.addSource('facilities', window.PiriTiles.active()?window.PiriTiles.source('facilities', {attribution:'PeeringDB'}):{ type: 'geojson', data: renderData(data.facilities,'id,name,city,country,nets'.split(',')), maxzoom:12, attribution: '<a href="https://www.peeringdb.com/">PeeringDB</a>' });
    map.addSource('ixps', window.PiriTiles.active()?window.PiriTiles.source('ixps', {attribution:'PeeringDB'}):{ type: 'geojson', data: renderData(data.ixps,'id,name,city,country,nets'.split(',')), maxzoom:12 });

    map.addSource('fibre', window.PiriTiles.active()?window.PiriTiles.source('fibre', {attribution:'© AfTerFibre contributors (CC BY 4.0)'}):{ type: 'geojson', data: renderData(data.fibre,'id,name,live'.split(',')), tolerance: 0.65, attribution: '© <a href="https://afterfibre.opentelecomdata.org/">AfTerFibre</a> contributors (CC BY 4.0)' });
    map.addSource('ix-links', { type: 'geojson', data: EMPTY });

    const addLayer=l=>map.addLayer(window.PiriTiles.layer(l));
    // Terrestrial fibre: solid when live, dashed when planned or under construction.
    const fibreWidth = ['interpolate', ['linear'], ['zoom'], 2, 0.8, 6, 1.8, 10, 2.5];
    addLayer({ id: 'fibre', type: 'line', source: 'fibre', filter: ['!=', ['get', 'live'], false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.fibre, 'line-width': fibreWidth, 'line-opacity': 0.85 } });
    addLayer({ id: 'fibre-planned', type: 'line', source: 'fibre', filter: ['==', ['get', 'live'], false],
      paint: { 'line-color': COLORS.fibre, 'line-width': fibreWidth, 'line-opacity': 0.6, 'line-dasharray': [2, 2] } });
    addLayer({ id: 'fibre-hit', type: 'line', source: 'fibre',
      paint: { 'line-color': '#000', 'line-width': 10, 'line-opacity': 0 } });
    addLayer({ id: 'fibre-hl', type: 'line', source: 'fibre', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.hl, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2, 8, 4] } });

    // A thin outline under every cable, shown on the light Day map so pale source colours
    // still stand out against land and water (WCAG 1.4.11); transparent at night.
    addLayer({ id: 'cables-casing', type: 'line', source: 'cables',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.casing, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.4, 6, 3.8, 10, 4.8], 'line-opacity': 0.5 } });
    // Cables: drawn in their TeleGeography color, faded, with a wide invisible hit layer.
    addLayer({ id: 'cables', type: 'line', source: 'cables',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': cableColor(),
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1, 6, 2.2, 10, 3],
        'line-opacity': 0.75,
      } });
    addLayer({ id: 'cables-hit', type: 'line', source: 'cables',
      paint: { 'line-color': '#000', 'line-width': 10, 'line-opacity': 0 } });
    addLayer({ id: 'cables-country-hl', type: 'line', source: 'cables', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': cableColor(), 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2, 8, 4], 'line-opacity': 1 } });
    addLayer({ id: 'cables-hl', type: 'line', source: 'cables', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.hl, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.5, 8, 5] } });

    addLayer({ id: 'landing', type: 'symbol', source: 'landing', minzoom: 1.5,
      layout: window.PiriMarkers.layout('landing',['interpolate',['linear'],['zoom'],1.5,.16,4,.26,6,.43,10,.65]),
      paint: {'icon-opacity':['interpolate',['linear'],['zoom'],1.5,.6,4,.96]} });

    // At world zoom, overlapping sites hide (the busiest are drawn first) so cables and
    // place names stay readable; from zoom 4 every site is shown.
    const THIN={'icon-allow-overlap':['step',['zoom'],false,4,true],'icon-ignore-placement':['step',['zoom'],false,4,true],'symbol-sort-key':['-',0,['coalesce',['get','nets'],0]]};
    // Documented cloud, AI and hyperscale facilities share a gold hexagon; all others use blue squares.
    addLayer({ id: 'facilities', type: 'symbol', source: 'facilities',
      layout: Object.assign(window.PiriMarkers.facilityLayout(data.facilities?.features||[],['interpolate',['linear'],['zoom'],
        1,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.40,100,.52,500,.72],
        8,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.60,100,.85,500,1.15]]),THIN),
      paint:{'icon-opacity':['interpolate',['linear'],['zoom'],1.5,.12,2.6,.35,3.6,.96]} });
    addLayer({ id: 'facilities-hl', type: 'circle', source: 'facilities', filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 12, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 3 } });

    // Lines from a selected IXP to each of its facilities.
    addLayer({ id: 'ix-links', type: 'line', source: 'ix-links',
      paint: { 'line-color': COLORS.ix, 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [3, 2] } });

    // Internet exchanges: violet diamonds, sized by member networks.
    addLayer({ id: 'ixps', type: 'symbol', source: 'ixps',
      layout: Object.assign(window.PiriMarkers.layout('exchange',['interpolate',['linear'],['zoom'],
        1,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.30,200,.44,1000,.62],
        8,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.65,200,1.0,1000,1.35]]),THIN),
      paint:{'icon-opacity':['interpolate',['linear'],['zoom'],1.5,.3,2.6,.55,3.6,.98]} });
    addLayer({ id: 'ixps-hl', type: 'circle', source: 'ixps', filter: ['==', ['get', 'id'], -1],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 15, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 4 } });
  }
  const styled=new Promise(r=>map.once('style.load',r));
  Promise.all([styled,tiles]).then(([,t])=>{if(t)draw()}).catch(e=>console.error(e));

  // Counts, search, filters and interactions need the records, not the finished base map.
  styled.then(async () => {
    try { await loaded; } catch (e) { console.error(e); window.PiriMenu?.error(); return; }
    // Layers drawn early used plain data center markers; the catalog says which sites get the cloud and AI marker.
    if(drawn)map.setLayoutProperty('facilities','icon-image',window.PiriMarkers.facilityLayout(data.facilities.features)['icon-image']);
    else draw();
    wireInteractions();
    setupFilters();
    setupList();
    setupThemes();
    window.PiriWorld?.attach(map);
    window.PiriPopulation?.attach(map);
    window.PiriIntelligence?.attach({map,data,focusCables:ids=>{countryCables=ids;applyCountryCables()},find:(kind,id)=>byKey.get(kind+':'+id),clearSelection:()=>{if(selected||!$('detail').hidden)clearSelection()},select:(kind,id)=>{const f=byKey.get(kind+':'+id);if(f)select(kind,f.properties.id);else{const n=document.getElementById('ni-status');if(n)n.textContent='This reported site has no map coordinates in the current snapshot.'}}});
    window.PiriIncidents?.attach({map,find:(kind,id)=>byKey.get(kind+':'+id),select:(kind,id,keyboard)=>select(kind,id,false,keyboard),offset:viewOffset,hush:()=>hover.remove(),announce,title:setTitle,
      cableVisible:id=>!visibleCables||visibleCables.has(id),
      cableOpacity:v=>{cablesDimmed=false;setCableOpacity(v);cableBase=v},
      refreshCard:()=>{if(selected?.kind==='cable'&&!$('detail').hidden){incidentCard(selected.id);window.PiriIncidents.focus(selected.id)}}});
    performance.mark('piri-infrastructure-ready');
    map.once('idle',()=>{performance.mark('piri-first-idle');performance.measure('piri-map-ready-to-idle','piri-infrastructure-ready','piri-first-idle')});
    // Delivery mode is for maintainers and tests, not visitors: a data attribute and the version tooltip.
    const delivery=window.PiriTiles.active()?'tiles':'geojson';
    document.documentElement.dataset.delivery=delivery;
    $('version').title=delivery==='tiles'?'Map data: vector tiles':'Map data: GeoJSON fallback';
    // MapLibre's built-in attribution starts expanded; collapse after a short notice.
    const attribution=document.querySelector('.maplibregl-ctrl-attrib');
    if(attribution){
      const summary=attribution.querySelector('summary');
      let touched=false;summary?.addEventListener('click',()=>{touched=true},{once:true});
      const collapse=()=>{if(!touched){attribution.open=false;attribution.classList.remove('maplibregl-compact-show');}};
      setTimeout(collapse,5000);
    }
    window.PiriMenu?.ready();
    window.PiriMenu?.counts();
    restoreFromLink(initialLink,initialHash);
    browsing=true;
    window.addEventListener('popstate',()=>{
      if(lastSearch===location.search)return;
      lastSearch=location.search;
      const target=location.href;
      map.stop();
      if(location.href!==target)history.replaceState(history.state,'',target);
      cancelSearch();
      results.hidden=true;
      q.value='';
      clearSelection(false);
      window.PiriIntelligence?.clear(false);window.PiriIncidents?.setOnly(false,false);
      restoreFromLink(new URLSearchParams(location.search),location.hash.slice(1));
    });
  });

  window.addEventListener('keydown',e=>{
    // Esc inside a dialog closes the dialog only; the card behind it stays.
    if(e.key!=='Escape'||e.defaultPrevented||e.target.matches?.('input:not([type=checkbox]),textarea,select')||document.querySelector('dialog[open]'))return;
    if(!$('detail').hidden){clearSelection();e.preventDefault()}
    else if(window.PiriIncidents?.only()){window.PiriIncidents.setOnly(false);e.preventDefault()}
  },true);

  /* ---------- shareable links ---------- */

  // ?sel=cable:2africa  ?asn=7195  ?org=123  ?country=BR  (+ the camera in the hash)
  function restoreFromLink(params,hash){
    const kept=/^\d+(?:\.\d+)?\//.test(hash),get=k=>params.get(k);
    restoreFilters(params);
    const valid={asn:/^\d+$/,org:/^\d+$/,country:/^[A-Z]{2}$/},ok=k=>valid[k].test(get(k)||'');
    if(ok('asn'))window.PiriIntelligence?.profile('asn',get('asn'),!kept);
    else if(ok('org'))window.PiriIntelligence?.profile('org',get('org'),!kept);
    else if(ok('country'))window.PiriIntelligence?.country(get('country'),!kept);
    if(get('outages')==='1')window.PiriIncidents?.setOnly(true,false,!kept&&!get('sel'));
    // Drop values that can't be used, so a shared link doesn't carry them on.
    const bad=Object.keys(valid).filter(k=>get(k)!==null&&!ok(k));
    if(bad.length)link$.set(Object.fromEntries(bad.map(k=>[k,null])));
    const raw=get('sel'),sel=/^(cable|landing|fac|ix|fibre):(.+)$/.exec(raw||'');
    const f=sel&&byKey.get(sel[1]+':'+sel[2]);
    if(f)select(sel[1],f.properties.id,!kept);
    else if(raw){
      // Say why a shared link shows nothing, and start the search for it.
      const what={cable:'a cable',landing:'a landing station',fac:'a data center',ix:'an internet exchange',fibre:'a fibre route'};
      linkNote(sel?'This link points to '+what[sel[1]]+' called “'+sel[2]+'”, which isn\'t in the current snapshot. It may have been renamed or removed, so try the search.':'This link asks for “'+raw+'”, which piri can\'t read, so it shows the whole map.',sel?sel[2].replace(/[-_]+/g,' '):'');
    }
    else if(bad.length)linkNote('This link has '+(bad.length>1?'values':'a value')+' piri can\'t read ('+bad.join(', ')+'), so it shows the whole map.');
    if(raw&&!selected)link$.set({sel:null});
    // /?q=… (from the 404 page, or any link) opens with that search ready; the value isn't kept in the address.
    const asked=(get('q')||'').trim().slice(0,200);
    if(asked){link$.set({q:null});if(!q.value){q.value=asked;window.PiriMenu?.showDetail?.();runSearch(true)}}
    // /?search (the 404 page's button) opens the map with the search box ready.
    if(params.has('search')){link$.set({search:null});requestAnimationFrame(()=>q.focus())}
  }
  // ?landing=TR  ?owner=…  ?dc-country=DE: the filters travel with the link, like a selection does.
  const FILTER_KEYS={status:'cable-status',owner:'cable-owner',supplier:'cable-supplier',landing:'cable-country',year:'cable-year',
    'dc-operator':'fac-operator','dc-country':'fac-country','dc-status':'fac-status','dc-type':'fac-kind','dc-evidence':'fac-confidence','dc-precision':'fac-precision','dc-area':'fac-area'};
  let filtersReady=false;
  function restoreFilters(params){
    let changed=false;
    for(const [k,id] of Object.entries(FILTER_KEYS)){
      const e=$(id),v=params.get(k)||'';
      if(e.type==='checkbox'){if(e.checked!==(v==='1')){e.checked=v==='1';changed=true}continue}
      if(e.value===v)continue;
      e.value=v;if(e.selectedIndex<0)e.value='';changed=true;
    }
    filtersReady=true;
    if(changed){filterCables();filterFacilities();window.PiriMenu?.counts()}
    else keepFilters();
  }
  function keepFilters(){
    if(!filtersReady)return;
    link$.set(Object.fromEntries(Object.entries(FILTER_KEYS).map(([k,id])=>[k,$(id).type==='checkbox'?($(id).checked?1:null):$(id).value||null])));
    // The map says when it isn't showing everything.
    const has=p=>Object.entries(FILTER_KEYS).some(([,id])=>id.startsWith(p)&&($(id).type==='checkbox'?$(id).checked:$(id).value)),lines=[];
    if(has('cable-'))lines.push((visibleCables?.size??data.cables.features.length).toLocaleString()+' of '+data.cables.features.length.toLocaleString()+' cables');
    if(has('fac-'))lines.push((visibleFacilities?.size??data.facilities.features.length).toLocaleString()+' of '+data.facilities.features.length.toLocaleString()+' data centers');
    $('filter-bar').hidden=!lines.length;$('filter-bar-text').textContent=lines.length?'Filtered: '+lines.join(', '):'';
  }
  function linkNote(text,prefill=''){
    const n=$('link-note'),close=document.createElement('button');
    close.type='button';close.className='link-note-close';close.setAttribute('aria-label','Dismiss');close.innerHTML='<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 7L7 17M7 7l10 10"/></svg>';close.onclick=hideLinkNote;
    n.replaceChildren(document.createTextNode(text),close);n.hidden=false;window.PiriMenu?.showDetail?.();
    if(prefill&&!q.value){q.value=prefill;runSearch(true)}
  }
  window.PiriNotice=(text,prefill)=>linkNote(text,prefill);
  function hideLinkNote(){const n=$('link-note');if(n&&!n.hidden){n.hidden=true;n.replaceChildren()}}
  async function copyLink(button){
    const url=location.href,label=button.textContent;
    try{await navigator.clipboard.writeText(url);button.textContent='Link copied'}
    catch{
      // Clipboard can be blocked (e.g. insecure context); show the link to copy by hand.
      const input=document.createElement('input');input.value=url;input.readOnly=true;input.className='copy-fallback';input.setAttribute('aria-label','Link to this view');
      button.after(input);input.select();button.textContent='Copy the link';
    }
    setTimeout(()=>{button.textContent=label},1800);
  }
  window.PiriCopyLink=copyLink;

  /* ---------- interactions ---------- */

  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  const CLICKABLE = ['ixps', 'facilities', 'landing', 'cables-hit', 'fibre-hit'];

  function wireInteractions() {
    CLICKABLE.forEach((layer) => {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; hover.remove(); });
      map.on('mousemove', layer, (e) => {
        if(window.PiriIntelligence?.focused()||e.originalEvent?.target?.closest?.('.inc-marker,.maplibregl-popup')){hover.remove();return}
        const f = e.features[0];
        hover.setLngLat(e.lngLat).setHTML(`<strong>${esc(f.properties.name)}</strong>${sub(f)}${faultNote(layer,f)}`).addTo(map);
      });
    });
    map.on('click', (e) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE.filter((l) => map.getLayer(l) && map.getLayoutProperty(l,'visibility')!=='none') });
      if (window.PiriIntelligence?.hasHit(e.point)||window.PiriWorld?.hasHit(e.point)) return;
      if (!hits.length) { clearSelection(); window.PiriWorld?.inspectBuilding(e); return; }
      const f = hits[0];
      const kind = { ixps: 'ix', facilities: 'fac', landing: 'landing', 'cables-hit': 'cable', 'fibre-hit': 'fibre' }[f.layer.id];
      select(kind, f.properties.id, false);
    });

    document.querySelectorAll('#layers input').forEach((cb) => {
      cb.addEventListener('change', () => {
        if(['facilities','advanced'].includes(cb.dataset.layer)){filterFacilities();return;}
        LAYER_GROUPS[cb.dataset.layer].forEach((id) =>
          map.setLayoutProperty(id, 'visibility', cb.checked ? 'visible' : 'none'));
      });
    });
  }

  function renderData(fc, keys) {
    return {type:'FeatureCollection',features:fc.features.map(f=>({type:'Feature',geometry:f.geometry,properties:Object.fromEntries(keys.filter(k=>Object.hasOwn(f.properties,k)).map(k=>[k,f.properties[k]]))}))};
  }

  function faultNote(layer,f){const s=layer==='cables-hit'&&window.PiriIncidents?.state(f.properties.id);return s?`<br><span class="sub">Cable fault: ${esc(s.toLowerCase())}</span>`:''}
  function sub(f) {
    const p = f.properties;
    const place = [p.city, p.country].filter(Boolean).join(', ');
    return place ? `<br><span class="sub">${esc(place)}</span>` : '';
  }

  // Cables a country dashboard highlights; the cable filters apply to them too.
  let countryCables=[];
  function applyCountryCables(){
    if(!map.getLayer('cables-country-hl'))return;
    window.PiriIncidents?.sync();
    const ids=visibleCables?countryCables.filter(id=>visibleCables.has(id)):countryCables;
    map.setFilter('cables-country-hl',ids.length?['in',['get','id'],['literal',ids]]:['==',['get','id'],'']);
  }

  let selectionToken=0,selected=null;
  // A selected cable stands out by fading the others, unless a country or network footprint already owns the dimming.
  // The cable faults view sets its own, quieter level for all cables (cableBase) while it is on.
  let cablesDimmed=false,cableBase=null;
  const setCableOpacity=v=>{for(const [l,n] of [['cables',0.75],['cables-casing',0.5]])if(map.getLayer(l)&&(l==='cables'||cableBase!==v))map.setPaintProperty(l,'line-opacity',v??n)};
  function dimOtherCables(id){if(window.PiriIntelligence?.focused()||cableBase!==null||!map.getLayer('cables'))return;cablesDimmed=true;const only=(on,off)=>['case',['==',['get','id'],id],on,off];map.setPaintProperty('cables','line-opacity',only(0.75,0.22));map.setPaintProperty('cables-casing','line-opacity',only(0.5,0.08))}
  function clearSelection(writeLink=true) {
    selectionToken++;selected=null;
    if (!map.getLayer('cables-hl')) return;
    map.setFilter('cables-hl', ['==', ['get', 'id'], '']);
    if(cablesDimmed){cablesDimmed=false;map.setPaintProperty('cables','line-opacity',cableBase??0.75);map.setPaintProperty('cables-casing','line-opacity',cableBase??0.5)}
    window.PiriIncidents?.focus(null);
    map.setFilter('fibre-hl', ['==', ['get', 'id'], '']);
    map.getSource('ix-links').setData(EMPTY);
    map.setFilter('ixps-hl', ['==', ['get', 'id'], -1]);
    map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', []]]);
    map.setPaintProperty('facilities-hl','circle-stroke-width',3);map.setPaintProperty('facilities-hl','circle-radius',12);
    document.getElementById('detail').hidden = true;
    if(writeLink){link$.set({sel:null});window.PiriIncidents?.returnFocus();if(backToSearch){backToSearch=false;q.focus({preventScroll:true})}}
    setTitle();
  }
  // The tab, the history and bookmarks say what the view shows.
  const siteTitle=document.title;
  function setTitle(){
    const name=selected&&byKey.get(selected.kind+':'+selected.id)?.properties.name||window.PiriIntelligence?.name()||(window.PiriIncidents?.only()?'Open subsea cable faults':'');
    document.title=name?name+' · piri':siteTitle;
  }

  // Faults on a cable come first in its card, right under the buttons.
  function incidentCard(id){
    const el=$('detail');el.querySelector('.inc-card')?.remove();
    const box=window.PiriIncidents?.card(id);if(box)el.querySelector('.detail-actions')?.after(box);
  }

  let flyToSelection=null,backToSearch=false;
  // On phones the open menu covers the lower half of the map: frame selections in the part above it.
  function viewPadding(n){
    const panel=$('panel'),sheet=matchMedia('(max-width: 700px)').matches&&!panel.classList.contains('collapsed');
    const bars=$('map-bars').getBoundingClientRect(),top=matchMedia('(max-width: 700px)').matches&&bars.height?Math.min(Math.ceil(bars.bottom)+40,innerHeight*.4):n;
    return {top:Math.max(n,top),left:n,right:n,bottom:sheet?Math.ceil(panel.getBoundingClientRect().height)+25:n};
  }
  // flyTo keeps a padding option; an offset applies to this move only.
  function viewOffset(){const p=viewPadding(0);return [0,-(p.bottom-p.top)/2]}
  async function select(kind, id, fly = true, keyboard = false) {
    const f = byKey.get(`${kind}:${id}`);
    if (!f) return;
    hideLinkNote();
    // A highlighted country or network would dim an unrelated selection: drop it unless the pick is part of it.
    if(window.PiriIntelligence?.focused()&&!window.PiriIntelligence.has(kind,id))window.PiriIntelligence.clear();
    clearSelection(false);
    link$.set({sel:kind+':'+id});
    selected={kind,id};backToSearch=false;setTitle();
    // A selection is always drawn, even when its layer is switched off.
    for(const l of {cable:['cables-hl'],landing:['cables-hl'],fibre:['fibre-hl'],fac:['facilities-hl'],ix:['ix-links','ixps-hl','facilities-hl']}[kind]||[])if(map.getLayer(l))map.setLayoutProperty(l,'visibility','visible');
    const token=selectionToken;
    let p=f.properties, detailFailed=false;
    if(window.PiriTiles.active()){
      const el=$('detail');el.textContent='Loading '+p.name+'…';el.hidden=false;window.PiriMenu?.showDetail();
      try{p=await window.PiriTiles.detail(kind,f)}catch(e){detailFailed=true;console.warn('Detail unavailable',e)}
      if(token!==selectionToken)return;
    }
    let rows = [];
    let title = p.name;
    let kindLabel = '';
    let source = null;
    let extra = '';
    const point=()=>f.geometry.coordinates;

    if (kind === 'cable') {
      kindLabel = 'Subsea cable';
      map.setFilter('cables-hl', ['==', ['get', 'id'], id]);dimOtherCables(id);
      const landings=String(p.landing_ids||'').split(',').filter(Boolean).map(lid=>byKey.get('landing:'+lid)).filter(Boolean);
      rows = [
        ['Length', esc(p.length)],
        ['Ready for service', esc(p.rfs)],
        ['Status', p.status&&p.status!=='unknown'?esc(statusLabel(p.status)):null],
        ['Reported owners', esc(list(p.owners).join(', ') || 'Not reported')],
        ['Ownership evidence', esc([p.ownership_kind,p.ownership_date].filter(Boolean).join(' · '))],
        ['Ownership note', esc(p.ownership_note)],
        ['Suppliers', list(p.suppliers).length?esc(list(p.suppliers).join(', ')):null],
        // The landing list below is grouped by country, so a separate country list only shows when there is no landing list.
        ['Countries', landings.length?null:esc((list(p.linked_landing_country_codes).length?list(p.linked_landing_country_codes).map(countryLabel):list(p.countries)).join(', '))],
        [`Landing stations (${landings.length||count(p.landings)||0})`, landings.length?landingLinks(landings):esc(list(p.landing_names).join('; '))],
        ['Notes', esc(p.notes)],
        ['Project website', p.url && !/telegeography|submarinecablemap\.com/i.test(p.url) ? link(p.url, host(p.url)) : null],
      ];
      flyToSelection=()=>map.fitBounds((f.properties._bounds||window.PiriRuntime.routeBounds(f.geometry)), { padding: viewPadding(60), maxZoom: 6 });
      source=['TeleGeography','https://www.submarinecablemap.com/submarine-cable/'+encodeURIComponent(id)];
    } else if (kind === 'ix') {
      kindLabel = 'Internet exchange';
      map.setFilter('ixps-hl', ['==', ['get', 'id'], id]);
      const facs = (p.facs || '').split(',').filter(Boolean).map(Number);
      map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', facs]]);
      // The exchange's own ring is the strong one; its data centers get a light ring.
      map.setPaintProperty('facilities-hl','circle-stroke-width',1.5);map.setPaintProperty('facilities-hl','circle-radius',9);
      const from = point();
      map.getSource('ix-links').setData({ type: 'FeatureCollection', features: facs
        .map((fid) => byKey.get(`fac:${fid}`)).filter(Boolean)
        .map((fac) => ({ type: 'Feature', properties: {},
          geometry: { type: 'LineString', coordinates: [from, fac.geometry.coordinates] } })) });
      const facLinks=facs.map(fid=>byKey.get('fac:'+fid)).filter(Boolean);
      rows = [
        ['Name', p.long && p.long !== p.name ? esc(p.long) : null],
        ['Location', esc([p.city, p.country].filter(Boolean).join(', ') + (p.approx ? ' (approximate)' : ''))],
        ['Networks', count(p.nets)],
        [`Data centers (${facs.length})`, facLinks.length?itemLinks('fac',facLinks):null],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
      ];
      flyToSelection=()=>map.flyTo({ center: point(), zoom: Math.max(map.getZoom(), 9), offset: viewOffset() });
      if(/^\d+$/.test(String(id)))source=['PeeringDB','https://www.peeringdb.com/ix/'+id];
    } else if (kind === 'fibre') {
      kindLabel = p.live === false ? 'Terrestrial fibre (planned or under construction)' : 'Terrestrial fibre';
      map.setFilter('fibre-hl', ['==', ['get', 'id'], id]);
      rows = [
        ['Route', esc(p.phase_name)],
        ['Owner', p.owner_name && p.owner_name !== p.name ? esc(p.owner_name) : null],
        ['Country', esc(p.country)],
        ['Live since', esc(p.go_live)],
        ['Fibre cores', esc(p.fibre_cores)],
        ['Type', esc([p.type, p.technology].filter(Boolean).join(', '))],
      ];
      flyToSelection=()=>map.fitBounds((f.properties._bounds||window.PiriRuntime.routeBounds(f.geometry)), { padding: viewPadding(60), maxZoom: 8 });
      source=['AfTerFibre','https://afterfibre.opentelecomdata.org/'];
    } else if (kind === 'fac') {
      kindLabel = 'Data center';
      map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', [id]]]);
      map.setPaintProperty('facilities-hl','circle-stroke-width',3);map.setPaintProperty('facilities-hl','circle-radius',12);
      const known=v=>v&&v!=='unknown'?v:null;
      rows = [
        ['Operator', esc(p.org)],
        ['Location', esc([p.city, p.country].filter(Boolean).join(', '))],
        ['Networks', count(p.nets)],
        ['Internet exchanges', count(p.ixs)],
        ['Carriers', count(p.carriers)],
        ['Operating status', known(p.status)?esc(statusLabel(p.status)):null],
        ['Data center type', esc(known(p.kind))],
        ['Location precision', esc(known(p.precision))],
        ['How well confirmed', p.confidence&&p.confidence!=='single'?esc({corroborated:'Listed by several sources',review:'Needs review'}[p.confidence]||p.confidence):null],
        ['Review flags', esc(list(p.issues).join(', '))],
        ['Reported MW', typeof p.mw==='number' ? p.mw : null],
        ['Capacity basis', esc(p.mw_basis)],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
      ];
      extra=nearbyBlock(point(),{landing:'Nearest landing stations',ix:'Exchanges nearby'});
      flyToSelection=()=>map.flyTo({ center: point(), zoom: Math.max(map.getZoom(), 12), offset: viewOffset() });
      if(/^\d+$/.test(String(id)))source=['PeeringDB','https://www.peeringdb.com/fac/'+id];
    } else if (kind === 'landing') {
      kindLabel = 'Cable landing station';
      const cables = cablesByLanding.get(id) || [];
      map.setFilter('cables-hl', ['in', ['get', 'id'], ['literal', cables.map((c) => c.properties.id)]]);
      rows = [[`Cables (${cables.length})`, cables.length ? itemLinks('cable',cables) : null]];
      extra=nearbyBlock(point(),{fac:'Data centers nearby',ix:'Exchanges nearby'});
      flyToSelection=()=>map.flyTo({ center: point(), zoom: Math.max(map.getZoom(), 5), offset: viewOffset() });
      source=['TeleGeography','https://www.submarinecablemap.com/landing-point/'+encodeURIComponent(id)];
    }

    const el = document.getElementById('detail');
    el.innerHTML = `<div class="detail-head"><div><h2>${esc(title)}</h2><p class="kind">${kindLabel}</p></div><button class="close" aria-label="Close details" title="Close (Esc)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 7L7 17M7 7l10 10"/></svg></button></div>
      <div class="detail-actions"><button type="button" data-act="zoom">Zoom to</button><button type="button" data-act="copy">Copy link</button>${source?`<a href="${esc(source[1])}" target="_blank" rel="noopener" title="Open the source record">${esc(source[0])} <svg class="i i-sm" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 16L16 8M9.5 8H16v6.5"/></svg></a>`:''}</div>
      <dl>${rows.filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `<dt>${k}</dt><dd>${typeof v === 'number' ? v.toLocaleString() : v}</dd>`).join('')}</dl>${extra}`;
    if(detailFailed){const note=document.createElement('p');note.textContent='The full record didn\'t load, so this shows the basic fields. Select it again to retry.';el.append(note)}
    if(kind==='cable'){incidentCard(id);window.PiriIncidents?.focus(id)}
    if(kind==='ix'&&window.PiriIntelligence){const b=document.createElement('button');b.type='button';b.className='ni-entry';b.textContent='Browse networks at this exchange';b.onclick=()=>window.PiriIntelligence.members(id);el.append(b)}
    el.hidden = false;
    requestAnimationFrame(()=>window.PiriMenu?.revealDetail?.());
    el.querySelector('.close').onclick = clearSelection;
    el.querySelector('[data-act="zoom"]').onclick = () => flyToSelection?.();
    el.querySelector('[data-act="copy"]').onclick = (ev) => copyLink(ev.currentTarget);
    el.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault(); const [k,v]=a.dataset.go.split(/:(.+)/); const t=byKey.get(k+':'+v); if(t) select(k, t.properties.id);
    }));
    el.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => { b.previousElementSibling?.classList.remove('folded'); b.remove(); }));
    window.PiriMenu?.showDetail();
    // Fly after the menu is open, so phones frame the selection above the sheet.
    if (fly) flyToSelection?.();
    // Opened from the keyboard: continue in the card. Otherwise say that it opened.
    if(keyboard){const h=el.querySelector('h2');h.tabIndex=-1;h.focus({preventScroll:true})}
    else{const fault=kind==='cable'&&window.PiriIncidents?.state(id);announce(title+', '+kindLabel.toLowerCase()+(fault?', cable fault: '+fault.toLowerCase():'')+'. Details are open in the menu.')}
  }

  // Links between layers: what's close to a point, from the already-loaded catalogue.
  const NEAR_KM=50;
  function km(a,b){const r=Math.PI/180,x=(b[0]-a[0])*r*Math.cos((a[1]+b[1])/2*r),y=(b[1]-a[1])*r;return 6371*Math.hypot(x,y)}
  function nearby(kind,at,limit=6){
    const fc={fac:data.facilities,ix:data.ixps,landing:data.landing}[kind];if(!fc)return [];
    const found=[];for(const f of fc.features){const c=f.geometry?.coordinates;if(!Array.isArray(c)||Math.abs(c[1]-at[1])>1)continue;const d=km(at,c);if(d<=NEAR_KM)found.push([d,f])}
    found.sort((a,b)=>a[0]-b[0]);return {total:found.length,items:found.slice(0,limit)};
  }
  function nearbyBlock(at,kinds){
    let html='';
    for(const [kind,label] of Object.entries(kinds)){
      const n=nearby(kind,at);if(!n.total)continue;
      html+=`<h3 class="near-title">${label} <small>within ${NEAR_KM} km · ${n.total.toLocaleString()}</small></h3><ul class="near">${n.items.map(([d,f])=>`<li><a href="#" data-go="${kind}:${esc(String(f.properties.id))}">${esc(f.properties.name)}</a><small>${d<1?'<1':Math.round(d)} km</small></li>`).join('')}</ul>`;
    }
    return html?`<section class="nearby" aria-label="Nearby infrastructure">${html}<p class="world-note">Distances are straight lines between mapped points. Being close does not mean two sites are connected.</p></section>`:'';
  }
  function itemLinks(kind,features,fold=8){
    const links=features.map(f=>`<a href="#" data-go="${kind}:${esc(String(f.properties.id))}">${esc(f.properties.name)}</a>`);
    if(links.length<=fold)return links.join(', ');
    return `<span class="folded">${links.join(', ')}</span><button type="button" class="link-button" data-more>Show all ${links.length}</button>`;
  }
  function landingLinks(landings){
    // Group by country so long lists (2Africa has 50) stay readable.
    const groups=new Map();
    for(const f of landings){const c=f.properties.country_code?countryLabel(f.properties.country_code):String(f.properties.name).split(',').pop().trim();if(!groups.has(c))groups.set(c,[]);groups.get(c).push(f)}
    const html=[...groups].sort((a,b)=>a[0].localeCompare(b[0])).map(([c,fs])=>`<span class="landing-group"><b>${esc(c)}</b> ${fs.map(f=>`<a href="#" data-go="landing:${esc(String(f.properties.id))}">${esc(String(f.properties.name).split(',')[0])}</a>`).join(', ')}</span>`);
    if(html.length<=6)return html.join('');
    return `<span class="folded">${html.join('')}</span><button type="button" class="link-button" data-more>Show all ${landings.length} in ${html.length} countries</button>`;
  }

  /* ---------- list view: a text version of what the map shows ---------- */

  const LIST_KINDS=[['cable','Cables','cables'],['landing','Landing stations','landing'],['fac','Data centers','facilities'],['ix','Internet exchanges','ixps'],['fibre','Fibre routes','fibre']];
  const LIST_PAGE=25;
  let listKind='cable',listChoice='cable',listPage=0,listTimer=null,listResult=null,announceReady=false;
  const routeBox=new Map();
  function boxOf(f){if(!routeBox.has(f)){let b=null;try{b=f.properties._bounds||window.PiriRuntime.routeBounds(f.geometry)}catch{}routeBox.set(f,b)}return routeBox.get(f)}
  function lonOverlap(w1,e1,w2,e2){if(e1-w1>=360||e2-w2>=360)return true;const m=x=>((x%360)+360)%360,a=m(w1),b=m(w2);return m(b-a)<=e1-w1||m(a-b)<=e2-w2}
  function inView(kind,f,bounds){
    if(kind==='cable'||kind==='fibre'){const b=boxOf(f);return !!b&&b[1][1]>=bounds.getSouth()&&b[0][1]<=bounds.getNorth()&&lonOverlap(b[0][0],b[1][0],bounds.getWest(),bounds.getEast())}
    const c=f.geometry?.coordinates;return Array.isArray(c)&&window.PiriRuntime.contains(bounds,c);
  }
  function layerOn(name){const cb=document.querySelector(`#layers input[data-layer="${name}"]`);return !cb||cb.checked}
  function listed(kind,f){
    const id=f.properties.id;
    if(kind==='cable')return layerOn('cables')&&(!visibleCables||visibleCables.has(id));
    if(kind==='fac')return (window.PiriMarkers.isAdvanced(f.properties.kind)?layerOn('advanced'):layerOn('facilities'))&&(!visibleFacilities||visibleFacilities.has(id));
    if(kind==='landing')return layerOn('landing')&&(!visibleLandings||visibleLandings.has(String(id)));
    return layerOn(kind==='ix'?'ixps':'fibre');
  }
  let listDirty=false;
  function scheduleList(){if(!map.getSource('cables'))return;listDirty=true;clearTimeout(listTimer);listTimer=setTimeout(updateList,200)}
  // Lines are listed only when part of their route is on screen; a long cable's bounding box
  // can cover a city its route never reaches. This checks the routes in the loaded map tiles:
  // asking the map what it drew (queryRenderedFeatures) misses many lines on the globe.
  function linesOnScreen(source){
    if(!map.getSource(source))return null;
    const ids=new Set(),{clientWidth:w,clientHeight:h}=map.getCanvas(),hidden=map.transform?.isLocationOccluded?.bind(map.transform);
    const at=([x,y])=>{const ll=new maplibregl.LngLat(x,y);if(hidden?.(ll))return {on:false,back:true};const q=map.project(ll);return {x:q.x,y:q.y,on:q.x>=0&&q.y>=0&&q.x<=w&&q.y<=h}};
    const crosses=line=>{
      let a=null,pa=null;
      for(const b of line){
        const pb=at(b);if(pb.on)return true;
        if(a){
          // Neither end is on screen: look along the stretch between them.
          const steps=pa.back||pb.back?8:Math.min(32,Math.ceil(Math.hypot(pb.x-pa.x,pb.y-pa.y)/24));
          for(let i=1;i<steps;i++)if(at([a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps]).on)return true;
        }
        a=b;pa=pb;
      }
      return false;
    };
    try{
      for(const f of map.querySourceFeatures(source,{sourceLayer:source})){
        const id=String(f.properties.id);if(ids.has(id))continue;
        const g=f.geometry,lines=g.type==='MultiLineString'?g.coordinates:g.type==='LineString'?[g.coordinates]:[];
        if(lines.some(crosses))ids.add(id);
      }
      return ids;
    }catch{return null}
  }
  function updateList(){
    const bounds=map.getBounds();listResult={};
    const drawn={cable:linesOnScreen('cables'),fibre:linesOnScreen('fibre')};
    for(const [kind,,key] of LIST_KINDS)listResult[kind]=(data[key]?.features||[]).filter(f=>listed(kind,f)&&(drawn[kind]?drawn[kind].has(String(f.properties.id)):inView(kind,f,bounds)));
    const parts=LIST_KINDS.map(([k,label])=>[listResult[k].length,label.toLowerCase()]).filter(([n])=>n);
    $('list-summary').textContent=parts.length?'In this view: '+parts.map(([n,l])=>n.toLocaleString()+' '+(n===1?l.replace(/s$/,''):l)).join(', ')+'.':'Nothing from the visible layers is in this view.';
    if($('section-list').open)renderListView();
  }
  function renderListView(){
    if(!listResult)return;
    // Show the type the user chose whenever it has something; otherwise the first type that does.
    listKind=listResult[listChoice].length?listChoice:(LIST_KINDS.find(([k])=>listResult[k].length)||LIST_KINDS[0])[0];
    $('list-tabs').replaceChildren(...LIST_KINDS.filter(([kind])=>listResult[kind].length||kind===listKind).map(([kind,label])=>{const b=document.createElement('button');b.type='button';b.textContent=label+' '+listResult[kind].length.toLocaleString();b.setAttribute('aria-pressed',String(kind===listKind));b.onclick=()=>{listChoice=listKind=kind;listPage=0;renderListView()};return b}));
    const rows=[...listResult[listKind]].sort(['fac','ix'].includes(listKind)?(a,b)=>(Number(b.properties.nets)||0)-(Number(a.properties.nets)||0)||String(a.properties.name).localeCompare(String(b.properties.name)):(a,b)=>String(a.properties.name).localeCompare(String(b.properties.name)));
    const pages=Math.max(1,Math.ceil(rows.length/LIST_PAGE));listPage=Math.min(listPage,pages-1);
    const shown=rows.slice(listPage*LIST_PAGE,listPage*LIST_PAGE+LIST_PAGE);
    $('list-items').innerHTML=shown.length?shown.map(f=>{const p=f.properties,place=[p.city,p.country].filter(Boolean).join(', ');return `<li><button type="button" data-go="${listKind}:${esc(String(p.id))}">${esc(p.name)}${place?`<small>${esc(place)}</small>`:''}</button></li>`}).join(''):'<li class="world-note">None in this view. Zoom out or move the map.</li>';
    $('list-items').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const [k,v]=b.dataset.go.split(/:(.+)/),t=byKey.get(k+':'+v);if(t)select(k,t.properties.id)});
    $('list-range').textContent=rows.length?(listPage*LIST_PAGE+1).toLocaleString()+'–'+(listPage*LIST_PAGE+shown.length).toLocaleString()+' of '+rows.length.toLocaleString():'';
    $('list-prev').disabled=listPage===0;$('list-next').disabled=listPage>=pages-1;
  }
  function setupList(){
    $('list-prev').onclick=()=>{listPage--;renderListView()};$('list-next').onclick=()=>{listPage++;renderListView()};
    $('section-list').addEventListener('toggle',()=>{if($('section-list').open)renderListView()});
    document.querySelectorAll('#layers input').forEach(cb=>cb.addEventListener('change',scheduleList));
    map.on('moveend',()=>{listPage=0;scheduleList()});
    // Switching to the globe changes what is in view; refresh the list when the projection changes.
    map.on('projectiontransition',scheduleList);
    map.on('idle',()=>{if(listDirty){listDirty=false;updateList()}});
    updateList();announceReady=true;
  }
  // One polite status region for changes that happen away from the control the user is on.
  function announceNow(text){const el=$('announce');el.textContent='';requestAnimationFrame(()=>{el.textContent=text})}
  function announce(text){if(announceReady)announceNow(text)}

  /* ---------- search ---------- */

  const cablesByLanding = new Map();

  function buildIndex() {
    const add = (kind, label, fc, extra) => fc.features.forEach((f) => {
      byKey.set(`${kind}:${f.properties.id}`, f);
      searchIndex.push({ kind, label, id: f.properties.id, name: f.properties.name,
        hay: window.PiriSearch.norm(`${f.properties.name} ${extra(f.properties)}`), weight: f.properties.nets || 0 });
    });
    add('cable', 'Cable', data.cables, p => [list(p.owners).join(' '),list(p.suppliers).join(' '),list(p.countries).join(' '),cableCountries(p).map(c=>c+' '+countryLabel(c)).join(' '),p.status||''].join(' '));
    add('fibre', 'Fibre', data.fibre, (p) => `${p.owner_name || ''} ${p.phase_name || ''} ${p.country || ''}`);
    add('ix', 'Internet exchange', data.ixps, (p) => `${p.long || ''} ${p.city || ''} ${p.country || ''}`);
    add('fac', 'Data center', data.facilities, (p) => `${p.org || ''} ${p.city || ''} ${p.country || ''}`);
    add('landing', 'Landing', data.landing, () => '');

    searchClient=window.PiriSearch.client(searchIndex);
    data.cables.features.forEach((c) => (c.properties.landing_ids || '').split(',').filter(Boolean).forEach((lid) => {
      if (!cablesByLanding.has(lid)) cablesByLanding.set(lid, []);
      cablesByLanding.get(lid).push(c);
    }));
  }

  function setCounts() {
    const n = (id, v) => { document.getElementById(id).textContent = v.toLocaleString(); };
    n('n-cables', data.cables.features.length);
    n('n-landing', data.landing.features.length);
    n('n-fibre', data.fibre.features.length);
    n('n-facilities', data.facilities.features.filter(f=>!window.PiriMarkers.isAdvanced(f.properties.kind)).length);
    n('n-advanced', data.facilities.features.filter(f=>window.PiriMarkers.isAdvanced(f.properties.kind)).length);
    // Show the cloud/hyperscale/AI switch only once the data has explicitly typed facilities.
    if(!data.facilities.features.some(f=>window.PiriMarkers.isAdvanced(f.properties.kind))){
      document.querySelector('[data-layer="advanced"]')?.closest('label')?.setAttribute('hidden','');
      const label=document.getElementById('n-facilities')?.previousSibling;
      if(label&&label.nodeType===3)label.textContent=label.textContent.replace('Other data centers','Data centers');
    }
    n('n-ixps', data.ixps.features.length);
  }
  function showFreshness(){
    if (data.meta && data.meta.updated) {
      const m=data.meta, stamps=Object.values(m.last_success||{}), known=stamps.filter(t=>t&&Number.isFinite(Date.parse(t))), stale=m.stale||[];
      const oldest=known.sort()[0], unknown=stamps.some(t=>!t);
      document.getElementById('updated').textContent = 'Weekly infrastructure snapshot · '+(oldest&&!unknown?'Oldest source: '+oldest.slice(0,10):'Last refresh attempt: '+m.updated.slice(0,10))+(stale.length?' · Some layers retained from earlier snapshots':'')+(unknown?' · Some source dates unknown':'')+'.';
    }
  }

  const q = document.getElementById('q');
  // The / shortcut means nothing on a touch screen.
  if(matchMedia('(pointer:coarse)').matches)q.placeholder='Search cables, countries, ASNs…';
  const results = document.getElementById('results');
  let active = -1;

  let searchTimer,countTimer,searchGeneration=0;
  function cancelSearch(){clearTimeout(searchTimer);searchTimer=undefined;searchGeneration++;searchClient?.cancel()}
  function runSearch(immediate=false) {
    searchTimer=undefined;
    const generation=++searchGeneration,term=q.value.trim().toLowerCase();
    active=-1;
    if(term.length<2){results.hidden=true;return}
    if(window.PiriIntelligence&&/^as\s*\d+$/.test(term)){renderHits([],term);return}
    const c=visibleCables?[...visibleCables]:null,f=visibleFacilities?[...visibleFacilities]:null;
    const render=hits=>{if(generation!==searchGeneration||q.value.trim().toLowerCase()!==term||!hits)return;renderHits(hits,term);};
    if(immediate||!searchClient)render(window.PiriSearch.rank(searchIndex,term,c,f));
    else searchClient.query(term,c,f).then(hits=>{if(hits===null&&generation===searchGeneration)render(searchClient.sync(term,c,f));else render(hits)});
  }
  // Results come in groups, in the order their best match ranks; countries lead when the name fits.
  const GROUPS={cable:'Subsea cables',landing:'Landing stations',fac:'Data centers',ix:'Internet exchanges',fibre:'Terrestrial fibre'};
  let lastHits=[],lastTerm='';
  function countryHits(term){
    const t=window.PiriSearch.norm(term),sel=$('ni-country');if(t.length<2||!sel)return [];
    const out=[];
    for(const o of sel.options){
      if(!o.value)continue;
      const n=window.PiriSearch.norm(o.textContent),exact=n===t||o.value.toLowerCase()===t,starts=n.startsWith(t);
      if(exact||starts||(t.length>=3&&n.includes(t)))out.push({code:o.value,name:o.textContent,score:exact?0:starts?1:2});
    }
    return out.sort((a,b)=>a.score-b.score||a.name.localeCompare(b.name)).slice(0,3);
  }
  // Two rows with the same name get the detail that tells them apart.
  function tellApart(r){
    const p=byKey.get(r.kind+':'+r.id)?.properties||{};
    if(r.kind==='fibre')return [p.phase_name&&p.phase_name!==p.name?p.phase_name:'',p.country].filter(Boolean).join(', ');
    if(r.kind==='cable')return p.rfs_year?'ready '+p.rfs_year:'';
    return [p.city,p.country].filter(Boolean).join(', ');
  }
  function renderHits(hits,term='',expand=null){
    lastHits=hits;lastTerm=term;
    const asn=/^as\s*(\d+)$/.exec(term);
    if(asn){
      // An AS number goes straight to a network row; its name fills in when the index answers.
      results.innerHTML=`<li role="option" data-kind="network" data-net="asn:${asn[1]}">AS${asn[1]}<small>Network · looking up…</small></li>`;
    }else{
      const countries=countryHits(term),names=new Map(),order=[];
      hits.forEach(({r},i)=>{const k=r.kind+'|'+r.name;names.set(k,(names.get(k)||0)+1);if(!order.includes(r.kind))order.push(r.kind);r._i=i});
      let html=countries.length?'<li role="presentation" class="result-group">Countries</li>'+countries.map(c=>`<li role="option" data-kind="country" data-id="${esc(c.code)}" aria-label="${esc(c.name)}, country">${esc(c.name)}</li>`).join(''):'';
      for(const kind of order){
        const rows=hits.filter(h=>h.r.kind===kind),cap=expand===kind?rows.length:5;
        html+=`<li role="presentation" class="result-group">${GROUPS[kind]||kind}</li>`+rows.slice(0,cap).map(({r})=>{
          // The group heading already names the type; a row only adds what tells same-named rows apart.
          const extra=names.get(r.kind+'|'+r.name)>1?tellApart(r):'',fault=r.kind==='cable'?window.PiriIncidents?.brief(r.id):null;
          return `<li role="option" data-i="${r._i}" data-kind="${r.kind}" data-id="${esc(String(r.id))}" aria-label="${esc(r.name+(extra?', '+extra:'')+', '+r.label+(fault?', '+fault.text:''))}"><span>${esc(r.name)}</span>${extra?`<small>${esc(extra)}</small>`:''}${fault?`<small class="inc-hit inc-${fault.tone}"><i class="inc-key"></i>${esc(fault.text)}</small>`:''}</li>`;
        }).join('');
        if(rows.length>cap)html+=`<li role="option" class="result-more" data-kind="more" data-id="${kind}">Show ${rows.length-cap} more ${(GROUPS[kind]||kind).toLowerCase()}</li>`;
      }
      if(!html)html=`<li role="presentation" class="result-empty" data-empty><small>Nothing on the map matches “${esc(term)}”. Try a cable (2Africa), a city, a country (Brazil or BR), an AS number (AS13335) or a company.</small></li>`;
      results.innerHTML=html;
    }
    results.hidden = false;
    clearTimeout(countTimer);countTimer=setTimeout(()=>{if(results.hidden)return;const n=results.querySelectorAll('li[data-kind]:not(.result-more)').length;announce(n?n+(n===1?' result':' results')+' for '+term+'.':'Nothing on the map matches '+term+'.')},700);
    performance.clearMarks('piri-search-results');performance.mark('piri-search-results');
    if(window.PiriIntelligence?.suggest&&(asn||term.length>=3))suggestNetworks(term,!!asn);
  }
  async function suggestNetworks(term,isAsn){
    const generation=searchGeneration,found=await window.PiriIntelligence.suggest(term,3);
    if(generation!==searchGeneration||q.value.trim().toLowerCase()!==term||results.hidden)return;
    const row=n=>`<li role="option" data-kind="network" data-net="${esc(n.kind+':'+n.key)}">${esc(n.label.replace(/ · Organization$/,''))}<small>${n.kind==='org'?'Organization':'Network'}</small></li>`;
    if(isAsn){
      const li=results.querySelector('li[data-kind="network"]');if(!li)return;
      if(found&&found.length){
        const next=document.createElement('template');
        next.innerHTML=row(found[0]);
        li.replaceChildren(...next.content.firstElementChild.childNodes);
      }
      else li.querySelector('small').textContent=found?'Not in this PeeringDB snapshot':'Network lookup';
      return;
    }
    if(!found||!found.length)return;
    results.querySelector('[data-empty]')?.remove();
    const html='<li role="presentation" class="result-group">Networks and companies</li>'+found.map(row).join('')+`<li role="option" class="result-more" data-kind="network-search" data-id="">All networks and companies matching “${esc(term)}”</li>`;
    // A company whose name starts with the query ("Equinix") is what an engineer most likely wants: list it right after countries.
    // Only for organizations: a network named like an exchange ("KIXP") shouldn't push the exchange down.
    const t=window.PiriSearch.norm(term),lead=found[0].kind==='org'&&window.PiriSearch.norm(found[0].label.replace(/ · Organization$/,'')).startsWith(t);
    const anchor=lead?[...results.querySelectorAll('li.result-group')].find(li=>li.textContent!=='Countries'):null;
    if(anchor)anchor.insertAdjacentHTML('beforebegin',html);else results.insertAdjacentHTML('beforeend',html);
  }
  q.addEventListener('input', () => { hideLinkNote();cancelSearch();results.hidden=true;if(q.value.trim().length<2)return;searchTimer=setTimeout(runSearch,75); });
  q.addEventListener('keydown', (e) => {
    if(e.key==='Escape'){cancelSearch();results.hidden=true;e.preventDefault();return}
    if(e.key==='Enter'&&(searchTimer||results.hidden)&&q.value.trim().length>=2){cancelSearch();runSearch(true)}
    if(results.hidden||q.value.trim().length<2)return;
    const items = [...results.querySelectorAll('li[data-kind]')];
    if (!items.length) return;
    // Suggestions may have been inserted above the highlighted row.
    active=items.findIndex(item=>item.classList.contains('active'));
    if (e.key === 'ArrowDown') active = Math.min(active + 1, items.length - 1);
    else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
    else if (e.key === 'Enter') { e.preventDefault();pick(items[Math.max(active, 0)],true); return; }
    else if (e.key === 'Escape') { results.hidden = true; return; }
    else return;
    e.preventDefault();
    items.forEach((li, i) => { li.id = 'q-opt-' + i; li.classList.toggle('active', i === active); li.setAttribute('aria-selected', String(i === active)); });
    q.setAttribute('aria-activedescendant', items[active].id);
    items[active].scrollIntoView({ block: 'nearest' });
  });
  // Keep the combobox state in step with the list however it is shown or hidden.
  new MutationObserver(() => { q.setAttribute('aria-expanded', String(!results.hidden)); if (results.hidden) q.removeAttribute('aria-activedescendant'); })
    .observe(results, { attributes: true, attributeFilter: ['hidden'] });
  results.addEventListener('click', (e) => { const li = e.target.closest('li[data-kind]'); if (li) pick(li); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')){cancelSearch();results.hidden=true;} });

  function pick(li,keyboard=false) {
    const kind = li.dataset.kind;
    // "Show more" opens one group in place and keeps the list and the typing focus.
    if(kind==='more'){renderHits(lastHits,lastTerm,li.dataset.id);q.focus();return}
    const id = (kind === 'ix' || kind === 'fac') && /^\d+$/.test(li.dataset.id) ? Number(li.dataset.id) : li.dataset.id;
    cancelSearch();
    results.hidden = true;
    q.blur();
    hideLinkNote();
    if(kind==='network-search'){window.PiriIntelligence?.searchFromMap(q.value);return}
    // Once something is picked the box is ready for the next search, not showing the last one.
    q.value='';
    // From the keyboard, carry on where the answer opens.
    const section=()=>{if(keyboard)$('section-networks').querySelector('summary').focus({preventScroll:true})};
    if(kind==='country'){window.PiriIntelligence?.country(li.dataset.id);section();return}
    if(kind==='network'){const [k,key]=li.dataset.net.split(':');window.PiriIntelligence?.profile(k,key);section();return}
    select(kind, id, true, keyboard);backToSearch=keyboard;
  }




  let visibleCables=null, visibleFacilities=null, visibleLandings=null;
  function list(v){if(Array.isArray(v))return v.map(String);if(!v)return [];if(typeof v==='string'){try{const x=JSON.parse(v);if(Array.isArray(x))return x.map(String)}catch{}return v.split(',').map(x=>x.trim()).filter(Boolean)}return []}
  function statusLabel(s){return ({in_service:'In service',operational:'Operating',planned:'Planned',construction:'Under construction',retired:'Retired',unknown:'Not reported'})[s]||'Not reported'}
  const regions=new Intl.DisplayNames(['en'],{type:'region',fallback:'code'});
  function countryLabel(c){try{return regions.of(c)||c}catch{return c}}
  function cableCountries(p){return Array.isArray(p.landing_country_codes)?p.landing_country_codes:list(p.countries)}
  const cableFields=['cable-status','cable-owner','cable-supplier','cable-country','cable-year'];
  const facFields=['fac-operator','fac-country','fac-status','fac-kind','fac-confidence','fac-precision'];
  function fill(id,values,label=v=>v){const s=$(id);for(const v of [...new Set(values.filter(Boolean).map(String))].sort((a,b)=>label(a).localeCompare(label(b)))){const o=document.createElement('option');o.value=v;o.textContent=label(v);s.append(o)}}
  function statusMatch(wanted,actual){return !wanted||wanted===actual||(wanted==='future'&&['planned','construction'].includes(actual))}
  function filterCables(){if(!map.getSource('cables'))return;
    const [s,o,su,c,y]=cableFields.map(k=>$(k).value);
    const features=data.cables.features.filter(f=>{const p=f.properties;return statusMatch(s,p.status||'unknown')&&(!o||list(p.owners).includes(o))&&(!su||list(p.suppliers).includes(su))&&(!c||cableCountries(p).includes(c))&&(!y||String(p.rfs_year||String(p.rfs||'').match(/\b\d{4}\b/)?.[0]||'')===y)});
    visibleCables=features.length===data.cables.features.length?null:new Set(features.map(f=>f.properties.id));
    const active=[s,o,su,c,y].some(Boolean), filter=active&&visibleCables?['in',['get','id'],['literal',[...visibleCables]]]:null;
    for(const id of ['cables-casing','cables','cables-hit'])map.setFilter(id,filter);
    const links=new Set(features.flatMap(f=>String(f.properties.landing_ids||'').split(',').filter(Boolean)));
    visibleLandings=active?links:null;
    map.setFilter('landing',active?['in',['to-string',['get','id']],['literal',[...links]]]:null);
    $('n-cables').textContent=features.length.toLocaleString();$('cable-matches').textContent=features.length.toLocaleString()+' of '+data.cables.features.length.toLocaleString()+' cable systems';
    $('cable-matches').title='Unknown status is never treated as operational.';applyCountryCables();
    // Close the card only when its own cable no longer matches.
    if(selected?.kind==='cable'&&visibleCables&&!visibleCables.has(selected.id))clearSelection();if(q.value)runSearch();
    keepFilters();announce($('cable-matches').textContent+' shown.');scheduleList();
  }
  function filterFacilities(){if(!map.getSource('facilities'))return;
    const [o,c,s,k,conf,prec]=facFields.map(k=>$(k).value);
    const regular=document.querySelector('[data-layer="facilities"]').checked,advanced=document.querySelector('[data-layer="advanced"]').checked;
    const area=$('fac-area').checked,bounds=area?map.getBounds():null;
    const features=data.facilities.features.filter(f=>{const p=f.properties;return(window.PiriMarkers.isAdvanced(p.kind)?advanced:regular)&&(!o||p.org===o)&&(!c||p.country===c)&&statusMatch(s,p.status||'unknown')&&(!k||k===(p.kind||'unknown'))&&(!conf||conf===(p.confidence||'single'))&&(!prec||prec===(p.precision||'unknown'))&&(!area||window.PiriRuntime.contains(bounds,f.geometry.coordinates))});
    visibleFacilities=features.length===data.facilities.features.length?null:new Set(features.map(f=>f.properties.id));
    const active=[o,c,s,k,conf,prec].some(Boolean)||$('fac-area').checked||!regular||!advanced;
    map.setFilter('facilities',active&&visibleFacilities?['in',['get','id'],['literal',[...visibleFacilities]]]:null);
    const nAdvanced=features.filter(f=>window.PiriMarkers.isAdvanced(f.properties.kind)).length;
    $('n-facilities').textContent=(features.length-nAdvanced).toLocaleString();$('n-advanced').textContent=nAdvanced.toLocaleString();
    if(!regular&&!advanced)map.setLayoutProperty('facilities-hl','visibility','none');else map.setLayoutProperty('facilities-hl','visibility','visible');$('fac-matches').textContent=features.length.toLocaleString()+' of '+data.facilities.features.length.toLocaleString()+' data center records on the map';
    if(q.value)runSearch();
    keepFilters();announce($('fac-matches').textContent+' shown.');scheduleList();
  }
  function setupFilters(){
    const cables=data.cables.features.map(f=>f.properties), facs=data.facilities.features.map(f=>f.properties);
    fill('cable-owner',cables.flatMap(p=>list(p.owners)));fill('cable-supplier',cables.flatMap(p=>list(p.suppliers)));fill('cable-country',cables.flatMap(cableCountries),countryLabel);fill('cable-year',cables.map(p=>p.rfs_year||String(p.rfs||'').match(/\b\d{4}\b/)?.[0]));
    fill('fac-operator',facs.map(p=>p.org));fill('fac-country',facs.map(p=>p.country),countryLabel);fill('fac-kind',facs.map(p=>p.kind||'unknown'));fill('fac-precision',facs.map(p=>p.precision||'unknown'));
    // Hide filters today's data can't answer; each returns once a source reports values.
    const reported=(rows,k)=>rows.some(p=>p[k]!=null&&p[k]!==''&&p[k]!=='unknown');
    const facStatus=reported(facs,'status'),cableStatus=reported(cables,'status');
    $('fac-status').closest('label').hidden=!facStatus;
    $('fac-kind').closest('label').hidden=!reported(facs,'kind');
    $('fac-precision').closest('label').hidden=!reported(facs,'precision');
    $('cable-status').closest('label').hidden=!cableStatus;
    document.querySelectorAll('[data-fac-preset="operational"],[data-fac-preset="future"]').forEach(b=>b.hidden=!facStatus);
    const cablePresets=document.querySelector('[data-cable-preset]')?.closest('.quick');if(cablePresets)cablePresets.hidden=!cableStatus;
    for(const k of cableFields)$(k).onchange=filterCables;for(const k of facFields)$(k).onchange=filterFacilities;$('fac-area').onchange=filterFacilities;
    $('clear-cable').onclick=()=>{for(const k of cableFields)$(k).value='';filterCables()};
    $('clear-fac').onclick=()=>{for(const k of facFields)$(k).value='';$('fac-area').checked=false;filterFacilities()};
    document.querySelectorAll('[data-cable-preset]').forEach(b=>b.onclick=()=>{$('cable-status').value=b.dataset.cablePreset;filterCables()});
    document.querySelectorAll('[data-fac-preset]').forEach(b=>b.onclick=()=>{for(const k of facFields)$(k).value='';$('fac-area').checked=false;const v=b.dataset.facPreset;$(v==='review'?'fac-confidence':'fac-status').value=v;filterFacilities()});
    $('filter-bar-clear').onclick=()=>{$('clear-cable').click();$('clear-fac').click();window.PiriMenu?.counts();map.getCanvas().focus({preventScroll:true})};
    map.on('moveend',()=>{if($('fac-area').checked)filterFacilities()});filterCables();filterFacilities();
  }
  function setupThemes(){let busy=false;for(const t of ['day','night'])$(t).onclick=async()=>{if(busy||theme===t)return;busy=true;for(const x of ['day','night'])$(x).disabled=true;try{const next=basemapLost?plainStyle():await fetchJSON(themeURL(t)),prev=map.getStyle(),names=new Set(['incident-area','cables','landing','facilities','ixps','fibre','ix-links','intelligence-focus','population']);map.setStyle({...next,...(prev.projection?{projection:prev.projection}:{}),sources:{...next.sources,...Object.fromEntries(Object.entries(prev.sources).filter(([k])=>names.has(k)))},layers:[...next.layers,...prev.layers.filter(l=>names.has(l.source))]},{diff:false});theme=t;reflectTheme();const repaint=()=>{try{applyMapTheme()}catch(e){console.error(e)}};if(map.isStyleLoaded())repaint();map.once('style.load',repaint);map.once('idle',repaint);try{localStorage.setItem('piri-theme',t)}catch{}}catch(e){console.error('Theme switch failed',e);announceNow("Couldn't load the "+(t==='day'?'Day':'Night')+' base map. Check your connection and try again.')}finally{busy=false;for(const x of ['day','night'])$(x).disabled=false}};}
  fetchJSON('build.json').then(b=>{$('version').textContent='v'+b.version;if(b.commit)$('version').title='Commit '+b.commit.slice(0,7);$('build-date').textContent='Built '+b.built_at.slice(0,10)+' UTC';$('build-date').title=b.built_at}).catch(()=>{});

  window.addEventListener('pagehide',()=>{cancelSearch();searchClient?.stop()});
  /* ---------- helpers ---------- */

  const count=window.PiriRuntime.count;
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u) ? u : `https://${u}`; }
  function link(url, text) { return `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(text)}</a>`; }
  function host(u) { try { return new URL(safeUrl(u)).hostname.replace(/^www\./, ''); } catch { return u; } }


})();
