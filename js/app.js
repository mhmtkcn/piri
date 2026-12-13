/* piri: a map of the internet's physical layer */
(() => {
  'use strict';

  const COLORS = { cable: '#2fd3c6', fibre: '#ff9f43', landing: '#14b8a6', fac: '#3185e6', ix: '#b56aee', hl: '#ffffff' };
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const LAYER_GROUPS = {
    cables: ['cables', 'cables-hit', 'cables-hl'],
    fibre: ['fibre', 'fibre-planned', 'fibre-hit', 'fibre-hl'],
    landing: ['landing'],
    facilities: ['facilities', 'facilities-hl'],
    ixps: ['ix-links', 'ixps', 'ixps-hl'],
  };

  const $ = id => document.getElementById(id);
  let theme = 'night';
  try { theme = localStorage.getItem('piri-theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'night'); } catch {}
  if (!['day','night'].includes(theme)) theme='night';
  const themeURL = t => 'https://tiles.openfreemap.org/styles/'+(t==='day'?'positron':'dark');
  function reflectTheme(){document.documentElement.dataset.theme=theme;for(const t of ['day','night'])$(t).setAttribute('aria-pressed',String(t===theme));}
  reflectTheme();
  const map = new maplibregl.Map({
    container: 'map',
    style: themeURL(theme),
    center: [10, 30],
    zoom: 1.8,
    hash: true,
    attributionControl: { compact: true },
    maxTileCacheSize: 96,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl(), 'bottom-right');
  window.PiriMenu?.attach(map);
  map.on('styleimagemissing', e => window.PiriMarkers.install(map,e.id));
  map.on('style.load', () => window.PiriMarkers.install(map));

  const data = {};
  let searchIndex = [];
  const byKey = new Map(); // "kind:id" -> feature

  // Revalidate with the server's ETag on every load.
  const fetchJSON = (url) => fetch(url, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
  });

  const geography=window.PiriTiles.prepare().then(c=>c?[c.cables,c.landing,c.facilities,c.ixps,c.fibre]:Promise.all([
    fetchJSON('data/cables.geojson'),fetchJSON('data/landing-points.geojson'),fetchJSON('data/facilities.geojson'),fetchJSON('data/ixps.geojson'),fetchJSON('data/fibre.geojson').catch(()=>EMPTY)]));
  const loaded = Promise.all([
    geography,
    fetchJSON('data/meta.json').catch(() => null),
    fetchJSON('data/facility-evidence.json').catch(() => null),
    fetchJSON('data/cable-enrichment.json').catch(() => null),
    fetchJSON('data/cable-owners-curated.json').catch(() => null),
    fetchJSON('data/cable-ownership.json').catch(() => null),
    fetchJSON('data/cable-owners-wikidata.json').catch(() => null),
  ]).then(([[cables, landing, facilities, ixps, fibre], meta, evidence, enrichment, curated, ownership, wikidata]) => {
    Object.assign(data, { cables, landing, facilities, ixps, meta, fibre });
    addEvidence(evidence);
    const extras=enrichment?.records||{};
    for(const f of cables.features){const p=f.properties, e=Object.hasOwn(extras,p.id)?extras[p.id]:null;if(e)for(const k of ['owners','suppliers','countries','rfs','rfs_year','length','notes','url','status','landing_names'])if((p[k]==null||p[k]===''||p[k]==='unknown'||(Array.isArray(p[k])&&!p[k].length))&&e[k]!=null)p[k]=e[k];}
    for(const feature of cables.features){
      const p=feature.properties, live=ownership?.records, historical=curated?.records;
      const current=live&&Object.hasOwn(live,p.id)?live[p.id]:null;
      const manual=historical&&Object.hasOwn(historical,p.id)?historical[p.id]:null;
      const wiki=wikidata?.records&&Object.hasOwn(wikidata.records,p.id)?wikidata.records[p.id]:null;
      const existing=list(p.owners);
      if(current&&list(current.owners).length){p.owners=current.owners;p.ownership_date=current.observed_at;p.ownership_kind='Reported in weekly catalog';}
      else if(existing.length){p.ownership_kind='Reported in stored metadata';}
      else if(manual&&list(manual.owners).length){p.owners=manual.owners;p.ownership_date=manual.evidence_date;p.ownership_kind=manual.evidence_type;p.ownership_note=manual.ownership_note||'Reported at disclosure; current legal ownership not independently verified.';}
      // Dated operator disclosures are primary sources; community Wikidata fills gaps after them.
      else if(wiki&&list(wiki.owners).length){p.owners=wiki.owners;p.ownership_date=wiki.observed_at;p.ownership_kind='Wikidata reported ownership';p.ownership_note='Community-maintained ownership assertions; may be incomplete or historical. Date is retrieval, not legal verification.';}
      if(manual&&!list(p.suppliers).length&&manual.suppliers)p.suppliers=manual.suppliers;
      if(current&&!list(p.suppliers).length&&current.suppliers)p.suppliers=current.suppliers;
    }
    const ownersKnown=cables.features.filter(f=>list(f.properties.owners).length).length;
    $('owner-coverage').textContent=ownersKnown.toLocaleString()+' / '+cables.features.length.toLocaleString()+' cable systems with reported ownership';
    buildIndex();
    setCounts();
  });

  map.on('load', async () => {
    try { await loaded; } catch (e) { console.error(e); window.PiriMenu?.error(); return; }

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

    // Cables: drawn in their TeleGeography color, faded, with a wide invisible hit layer.
    addLayer({ id: 'cables', type: 'line', source: 'cables',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], COLORS.cable],
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1, 6, 2.2, 10, 3],
        'line-opacity': 0.75,
      } });
    addLayer({ id: 'cables-hit', type: 'line', source: 'cables',
      paint: { 'line-color': '#000', 'line-width': 10, 'line-opacity': 0 } });
    addLayer({ id: 'cables-hl', type: 'line', source: 'cables', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.hl, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.5, 8, 5] } });

    addLayer({ id: 'landing', type: 'symbol', source: 'landing', minzoom: 1.5,
      layout: window.PiriMarkers.layout('landing',['interpolate',['linear'],['zoom'],1.5,.24,6,.43,10,.65]),
      paint: {'icon-opacity':.96} });

    // Documented cloud, AI and hyperscale facilities share a gold hexagon; all others use blue squares.
    addLayer({ id: 'facilities', type: 'symbol', source: 'facilities',
      layout: window.PiriMarkers.facilityLayout(data.facilities.features,['interpolate',['linear'],['zoom'],
        1,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.40,100,.52,500,.72],
        8,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.60,100,.85,500,1.15]]),
      paint:{'icon-opacity':.96} });
    addLayer({ id: 'facilities-hl', type: 'circle', source: 'facilities', filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 9, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 2 } });

    // Lines from a selected IXP to each of its facilities.
    addLayer({ id: 'ix-links', type: 'line', source: 'ix-links',
      paint: { 'line-color': COLORS.ix, 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [3, 2] } });

    // Internet exchanges: violet diamonds, sized by member networks.
    addLayer({ id: 'ixps', type: 'symbol', source: 'ixps',
      layout: window.PiriMarkers.layout('exchange',['interpolate',['linear'],['zoom'],
        1,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.40,200,.60,1000,.86],
        8,['interpolate',['linear'],['coalesce',['get','nets'],0],0,.65,200,1.0,1000,1.35]]),
      paint:{'icon-opacity':.98} });
    addLayer({ id: 'ixps-hl', type: 'circle', source: 'ixps', filter: ['==', ['get', 'id'], -1],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 12, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 2.5 } });

    wireInteractions();
    setupFilters();
    setupThemes();
    window.PiriWorld?.attach(map);
    window.PiriIntelligence?.attach({map,data,find:(kind,id)=>byKey.get(kind+':'+id),select:(kind,id)=>{const f=byKey.get(kind+':'+id);if(f)select(kind,f.properties.id);else{const n=document.getElementById('ni-status');if(n)n.textContent='This reported site has no map coordinates in the current snapshot.'}}});
    performance.mark('piri-infrastructure-ready');
    map.once('idle',()=>{performance.mark('piri-first-idle');performance.measure('piri-map-ready-to-idle','piri-infrastructure-ready','piri-first-idle')});
    // Delivery mode is for maintainers and tests, not visitors: a data attribute and the version tooltip.
    const delivery=window.PiriTiles.active()?'tiles':'geojson';
    document.documentElement.dataset.delivery=delivery;
    $('version').title=delivery==='tiles'?'Map data: vector tiles':'Map data: GeoJSON fallback';
    window.PiriMenu?.ready();
    window.PiriMenu?.counts();
  });

  /* ---------- interactions ---------- */

  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  const CLICKABLE = ['ixps', 'facilities', 'landing', 'cables-hit', 'fibre-hit'];

  function wireInteractions() {
    CLICKABLE.forEach((layer) => {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; hover.remove(); });
      map.on('mousemove', layer, (e) => {
        if(window.PiriIntelligence?.focused()){hover.remove();return}
        const f = e.features[0];
        hover.setLngLat(e.lngLat).setHTML(`<strong>${esc(f.properties.name)}</strong>${sub(f)}`).addTo(map);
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

  function sub(f) {
    const p = f.properties;
    const place = [p.city, p.country].filter(Boolean).join(', ');
    return place ? `<br><span class="sub">${esc(place)}</span>` : '';
  }

  let selectionToken=0;
  function clearSelection() {
    selectionToken++;
    if (!map.getLayer('cables-hl')) return;
    map.setFilter('cables-hl', ['==', ['get', 'id'], '']);
    map.setFilter('fibre-hl', ['==', ['get', 'id'], '']);
    map.getSource('ix-links').setData(EMPTY);
    map.setFilter('ixps-hl', ['==', ['get', 'id'], -1]);
    map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', []]]);
    document.getElementById('detail').hidden = true;
  }

  async function select(kind, id, fly = true) {
    const f = byKey.get(`${kind}:${id}`);
    if (!f) return;
    clearSelection();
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

    if (kind === 'cable') {
      kindLabel = 'Subsea cable';
      map.setFilter('cables-hl', ['==', ['get', 'id'], id]);
      rows = [
        ['Length', esc(p.length)],
        ['RFS', esc(p.rfs)],
        ['Landings', p.landings],
        ['Landing locations', esc(list(p.landing_names).join('; ') || String(p.landing_ids||'').split(',').map(id=>byKey.get('landing:'+id)?.properties.name).filter(Boolean).join('; '))],
        ['Status', esc(statusLabel(p.status || 'unknown'))],
        ['Reported owners', esc(list(p.owners).join(', ') || 'Not reported')],
        ['Ownership evidence', esc([p.ownership_kind,p.ownership_date].filter(Boolean).join(' · '))],
        ['Ownership note', esc(p.ownership_note)],
        ['Suppliers', esc(list(p.suppliers).join(', ') || 'Not reported')],
        ['Landing countries', esc(list(p.countries).join(', '))],
        ['Notes', esc(p.notes)],
        ['Project website', p.url && !/telegeography|submarinecablemap\.com/i.test(p.url) ? link(p.url, host(p.url)) : null],
      ];
      if (fly) map.fitBounds(bbox(f.geometry), { padding: 60, maxZoom: 6 });
    } else if (kind === 'ix') {
      kindLabel = 'Internet exchange';
      map.setFilter('ixps-hl', ['==', ['get', 'id'], id]);
      const facs = (p.facs || '').split(',').filter(Boolean).map(Number);
      map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', facs]]);
      const from = f.geometry.coordinates;
      map.getSource('ix-links').setData({ type: 'FeatureCollection', features: facs
        .map((fid) => byKey.get(`fac:${fid}`)).filter(Boolean)
        .map((fac) => ({ type: 'Feature', properties: {},
          geometry: { type: 'LineString', coordinates: [from, fac.geometry.coordinates] } })) });
      rows = [
        ['Name', p.long && p.long !== p.name ? esc(p.long) : null],
        ['Location', esc([p.city, p.country].filter(Boolean).join(', ') + (p.approx ? ' (approximate)' : ''))],
        ['Networks', p.nets],
        ['Facilities', facs.length || null],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
        
      ];
      if (fly) map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 9) });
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
      if (fly) map.fitBounds(bbox(f.geometry), { padding: 60, maxZoom: 8 });
    } else if (kind === 'fac') {
      kindLabel = 'Data center';
      map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', [id]]]);
      rows = [
        ['Operator', esc(p.org)],
        ['Location', esc([p.city, p.country].filter(Boolean).join(', '))],
        ['Networks', p.nets],
        ['IXPs', p.ixs],
        ['Carriers', p.carriers],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
        ['Operating status', esc(statusLabel(p.status || 'unknown'))],
        ['Facility type', esc(p.kind || 'unknown')],
        ['Location precision', esc(p.precision || 'unknown')],
        ['Evidence quality', esc(p.confidence || 'single')],
        ['Review flags', esc(list(p.issues).join(', '))],
        ['Reported MW', typeof p.mw==='number' ? p.mw : null],
        ['Capacity basis', esc(p.mw_basis)],
      ];
      if (fly) map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 12) });
    } else if (kind === 'landing') {
      kindLabel = 'Cable landing station';
      const cables = cablesByLanding.get(id) || [];
      map.setFilter('cables-hl', ['in', ['get', 'id'], ['literal', cables.map((c) => c.properties.id)]]);
      rows = [['Cables', cables.length ? cables.map((c) =>
        `<a href="#" data-cable="${esc(c.properties.id)}">${esc(c.properties.name)}</a>`).join(', ') : null]];
      if (fly) map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 5) });
    }

    const el = document.getElementById('detail');
    el.innerHTML = `<button class="close" aria-label="Close">×</button>
      <div class="kind">${kindLabel}</div><h2>${esc(title)}</h2>
      <dl>${rows.filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `<dt>${k}</dt><dd>${typeof v === 'number' ? v.toLocaleString() : v}</dd>`).join('')}</dl>`;
    if(detailFailed){const note=document.createElement('p');note.textContent='Full record unavailable; showing catalog fields. Select again to retry.';el.append(note)}
    if(kind==='ix'&&window.PiriIntelligence){const b=document.createElement('button');b.type='button';b.className='ni-entry';b.textContent='Browse reported IXP members';b.onclick=()=>window.PiriIntelligence.members(id);el.append(b)}
    el.hidden = false;
    el.querySelector('.close').onclick = clearSelection;
    el.querySelectorAll('[data-cable]').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault(); select('cable', a.dataset.cable);
    }));
    window.PiriMenu?.showDetail();
  }

  /* ---------- search ---------- */

  const cablesByLanding = new Map();

  function buildIndex() {
    const add = (kind, label, fc, extra) => fc.features.forEach((f) => {
      byKey.set(`${kind}:${f.properties.id}`, f);
      searchIndex.push({ kind, label, id: f.properties.id, name: f.properties.name,
        hay: `${f.properties.name} ${extra(f.properties)}`.toLowerCase(), weight: f.properties.nets || 0 });
    });
    add('cable', 'Cable', data.cables, p => [list(p.owners).join(' '),list(p.suppliers).join(' '),list(p.countries).join(' '),p.status||''].join(' '));
    add('fibre', 'Fibre', data.fibre, (p) => `${p.owner_name || ''} ${p.phase_name || ''} ${p.country || ''}`);
    add('ix', 'IXP', data.ixps, (p) => `${p.long || ''} ${p.city || ''} ${p.country || ''}`);
    add('fac', 'Data center', data.facilities, (p) => `${p.org || ''} ${p.city || ''} ${p.country || ''}`);
    add('landing', 'Landing', data.landing, () => '');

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
    if (data.meta && data.meta.updated) {
      const m=data.meta, stamps=Object.values(m.last_success||{}), known=stamps.filter(t=>t&&Number.isFinite(Date.parse(t))), stale=m.stale||[];
      const oldest=known.sort()[0], unknown=stamps.some(t=>!t);
      document.getElementById('updated').textContent = 'Weekly infrastructure snapshot · '+(oldest&&!unknown?'Oldest source: '+oldest.slice(0,10):'Last refresh attempt: '+m.updated.slice(0,10))+(stale.length?' · Some layers retained from earlier snapshots':'')+(unknown?' · Some source dates unknown':'')+'.';
    }
  }

  const q = document.getElementById('q');
  const results = document.getElementById('results');
  let active = -1;

  let searchTimer;
  function runSearch() {
    searchTimer=undefined;
    const term = q.value.trim().toLowerCase();
    active = -1;
    if (term.length < 2) { results.hidden = true; return; }
    // AS numbers are looked up by the network section (js/network-intelligence.js), not here.
    if (window.PiriIntelligence && /^as\s*\d+$/.test(term)) { results.hidden = true; return; }
    const words = term.split(/\s+/);
    const hits = searchIndex
      .filter((r) => words.every((w) => r.hay.includes(w)) && (r.kind!=='cable'||!visibleCables||visibleCables.has(r.id)) && (r.kind!=='fac'||!visibleFacilities||visibleFacilities.has(r.id)))
      .map((r) => ({ r, score: (r.name.toLowerCase().startsWith(term) ? 1e6 : 0) + r.weight }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
    results.innerHTML = hits.length
      ? hits.map(({ r }, i) => `<li data-i="${i}" data-kind="${r.kind}" data-id="${esc(String(r.id))}">${esc(r.name)}<small>${r.label}</small></li>`).join('')
      : '<li><small>No infrastructure matches</small></li>';
    results.insertAdjacentHTML('beforeend', '<li data-kind="network-search" data-id="">Search networks &amp; companies<small>ASN / company</small></li>');
    results.hidden = false;
  }
  q.addEventListener('input', () => { clearTimeout(searchTimer); if(q.value.trim().length<2){results.hidden=true;return} searchTimer=setTimeout(runSearch,100); });
  q.addEventListener('keydown', (e) => {
    if(e.key==='Escape'){clearTimeout(searchTimer);results.hidden=true;e.preventDefault();return}
    if(e.key==='Enter'&&(searchTimer||results.hidden)&&q.value.trim().length>=2){clearTimeout(searchTimer);runSearch()}
    const items = [...results.querySelectorAll('li[data-kind]')];
    if (!items.length) return;
    if (e.key === 'ArrowDown') active = Math.min(active + 1, items.length - 1);
    else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
    else if (e.key === 'Enter') { e.preventDefault();pick(items[Math.max(active, 0)]); return; }
    else if (e.key === 'Escape') { results.hidden = true; return; }
    else return;
    e.preventDefault();
    items.forEach((li, i) => li.classList.toggle('active', i === active));
    items[active].scrollIntoView({ block: 'nearest' });
  });
  results.addEventListener('click', (e) => { const li = e.target.closest('li[data-kind]'); if (li) pick(li); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) results.hidden = true; });

  function pick(li) {
    const kind = li.dataset.kind;
    const id = (kind === 'ix' || kind === 'fac') && /^\d+$/.test(li.dataset.id) ? Number(li.dataset.id) : li.dataset.id;
    clearTimeout(searchTimer);
    results.hidden = true;
    q.blur();
    if(kind==='network-search'){window.PiriIntelligence?.searchFromMap(q.value);return}
    select(kind, id);
  }




  let visibleCables=null, visibleFacilities=null;
  function list(v){if(Array.isArray(v))return v.map(String);if(!v)return [];if(typeof v==='string'){try{const x=JSON.parse(v);if(Array.isArray(x))return x.map(String)}catch{}return v.split(',').map(x=>x.trim()).filter(Boolean)}return []}
  function statusLabel(s){return ({in_service:'In service',operational:'Operating',planned:'Planned',construction:'Under construction',retired:'Retired',unknown:'Unknown'})[s]||'Unknown'}
  function addEvidence(doc){
    if(!doc||!Array.isArray(doc.records))return;
    const base=new Map(data.facilities.features.map(f=>[String(f.properties.id),f]));
    for(const r of doc.records){
      if(!r||!r.id||!r.name)continue;
      const m={status:r.status||'unknown',kind:r.kind||'unknown',precision:r.precision||'unknown',confidence:r.confidence||'single',issues:r.issues||[],mw:r.mw,mw_basis:r.mw_basis};
      if(r.source==='peeringdb'&&base.has(String(r.id).split(':')[1])){Object.assign(base.get(String(r.id).split(':')[1]).properties,m);continue}
      if(!Array.isArray(r.coordinates)||r.coordinates.length!==2||!r.coordinates.every(Number.isFinite)||Math.abs(r.coordinates[0])>180||Math.abs(r.coordinates[1])>90||['city','region'].includes(r.precision))continue;
      data.facilities.features.push({type:'Feature',geometry:{type:'Point',coordinates:r.coordinates},properties:{id:String(r.id),name:String(r.name),org:r.operator||'',city:r.city||'',country:r.country||'',nets:0,ixs:0,carriers:0,...m}});
    }
    if(doc.records.some(r=>['osm','pnnl'].includes(r.source)))document.querySelector('.credits').append(' · © OpenStreetMap contributors');
  }
  const cableFields=['cable-status','cable-owner','cable-supplier','cable-country','cable-year'];
  const facFields=['fac-operator','fac-country','fac-status','fac-kind','fac-confidence','fac-precision'];
  function fill(id,values){const s=$(id);for(const v of [...new Set(values.filter(Boolean).map(String))].sort((a,b)=>a.localeCompare(b))){const o=document.createElement('option');o.value=v;o.textContent=v;s.append(o)}}
  function statusMatch(wanted,actual){return !wanted||wanted===actual||(wanted==='future'&&['planned','construction'].includes(actual))}
  function filterCables(){if(!map.getSource('cables'))return;
    const [s,o,su,c,y]=cableFields.map(k=>$(k).value);
    const features=data.cables.features.filter(f=>{const p=f.properties;return statusMatch(s,p.status||'unknown')&&(!o||list(p.owners).includes(o))&&(!su||list(p.suppliers).includes(su))&&(!c||list(p.countries).includes(c))&&(!y||String(p.rfs_year||String(p.rfs||'').match(/\b\d{4}\b/)?.[0]||'')===y)});
    visibleCables=new Set(features.map(f=>f.properties.id));
    const active=[s,o,su,c,y].some(Boolean), filter=active?['in',['get','id'],['literal',[...visibleCables]]]:null;
    for(const id of ['cables','cables-hit'])map.setFilter(id,filter);
    const links=new Set(features.flatMap(f=>String(f.properties.landing_ids||'').split(',').filter(Boolean)));
    map.setFilter('landing',active?['in',['to-string',['get','id']],['literal',[...links]]]:null);
    $('n-cables').textContent=features.length.toLocaleString();$('cable-matches').textContent=features.length.toLocaleString()+' of '+data.cables.features.length.toLocaleString()+' cable systems';
    $('cable-matches').title='Unknown status is never treated as operational.';clearSelection();if(q.value)runSearch();
  }
  function filterFacilities(){if(!map.getSource('facilities'))return;
    const [o,c,s,k,conf,prec]=facFields.map(k=>$(k).value);
    const regular=document.querySelector('[data-layer="facilities"]').checked,advanced=document.querySelector('[data-layer="advanced"]').checked;
    const features=data.facilities.features.filter(f=>{const p=f.properties;return(window.PiriMarkers.isAdvanced(p.kind)?advanced:regular)&&(!o||p.org===o)&&(!c||p.country===c)&&statusMatch(s,p.status||'unknown')&&(!k||k===(p.kind||'unknown'))&&(!conf||conf===(p.confidence||'single'))&&(!prec||prec===(p.precision||'unknown'))&&(!$('fac-area').checked||map.getBounds().contains(f.geometry.coordinates))});
    visibleFacilities=new Set(features.map(f=>f.properties.id));
    const active=[o,c,s,k,conf,prec].some(Boolean)||$('fac-area').checked||!regular||!advanced;
    map.setFilter('facilities',active?['in',['get','id'],['literal',[...visibleFacilities]]]:null);
    const nAdvanced=features.filter(f=>window.PiriMarkers.isAdvanced(f.properties.kind)).length;
    $('n-facilities').textContent=(features.length-nAdvanced).toLocaleString();$('n-advanced').textContent=nAdvanced.toLocaleString();
    if(!regular&&!advanced)map.setLayoutProperty('facilities-hl','visibility','none');else map.setLayoutProperty('facilities-hl','visibility','visible');$('fac-matches').textContent=features.length.toLocaleString()+' of '+data.facilities.features.length.toLocaleString()+' mapped observations (not unique sites)';
    if(q.value)runSearch();
  }
  function setupFilters(){
    const cables=data.cables.features.map(f=>f.properties), facs=data.facilities.features.map(f=>f.properties);
    fill('cable-owner',cables.flatMap(p=>list(p.owners)));fill('cable-supplier',cables.flatMap(p=>list(p.suppliers)));fill('cable-country',cables.flatMap(p=>list(p.countries)));fill('cable-year',cables.map(p=>p.rfs_year||String(p.rfs||'').match(/\b\d{4}\b/)?.[0]));
    fill('fac-operator',facs.map(p=>p.org));fill('fac-country',facs.map(p=>p.country));fill('fac-kind',facs.map(p=>p.kind||'unknown'));fill('fac-precision',facs.map(p=>p.precision||'unknown'));
    for(const k of cableFields)$(k).onchange=filterCables;for(const k of facFields)$(k).onchange=filterFacilities;$('fac-area').onchange=filterFacilities;
    $('clear-cable').onclick=()=>{for(const k of cableFields)$(k).value='';filterCables()};
    $('clear-fac').onclick=()=>{for(const k of facFields)$(k).value='';$('fac-area').checked=false;filterFacilities()};
    document.querySelectorAll('[data-cable-preset]').forEach(b=>b.onclick=()=>{$('cable-status').value=b.dataset.cablePreset;filterCables()});
    document.querySelectorAll('[data-fac-preset]').forEach(b=>b.onclick=()=>{for(const k of facFields)$(k).value='';$('fac-area').checked=false;const v=b.dataset.facPreset;$(v==='review'?'fac-confidence':'fac-status').value=v;filterFacilities()});
    map.on('moveend',()=>{if($('fac-area').checked)filterFacilities()});filterCables();filterFacilities();
  }
  function setupThemes(){let busy=false;for(const t of ['day','night'])$(t).onclick=async()=>{if(busy||theme===t)return;busy=true;for(const x of ['day','night'])$(x).disabled=true;try{const next=await fetchJSON(themeURL(t)),prev=map.getStyle(),names=new Set(['cables','landing','facilities','ixps','fibre','ix-links','intelligence-focus']);map.setStyle({...next,sources:{...next.sources,...Object.fromEntries(Object.entries(prev.sources).filter(([k])=>names.has(k)))},layers:[...next.layers,...prev.layers.filter(l=>names.has(l.source))]},{diff:false});theme=t;reflectTheme();try{localStorage.setItem('piri-theme',t)}catch{}}catch(e){console.error('Theme switch failed',e)}finally{busy=false;for(const x of ['day','night'])$(x).disabled=false}};}
  fetchJSON('build.json').then(b=>{$('version').textContent='v'+b.version+(b.commit?' · '+b.commit.slice(0,7):'');$('build-date').textContent='Built '+b.built_at.slice(0,10)+' UTC';$('build-date').title=b.built_at}).catch(()=>{});

  /* ---------- helpers ---------- */

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u) ? u : `https://${u}`; }
  function link(url, text) { return `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(text)}</a>`; }
  function host(u) { try { return new URL(safeUrl(u)).hostname.replace(/^www\./, ''); } catch { return u; } }

  function bbox(geom) {
    let minX = 180, minY = 90, maxX = -180, maxY = -90;
    const walk = (c) => {
      if (typeof c[0] === 'number') {
        minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
        minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
      } else c.forEach(walk);
    };
    walk(geom.coordinates);
    return [[minX, minY], [maxX, maxY]];
  }
})();
