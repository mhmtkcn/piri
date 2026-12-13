/* piri: a map of the internet's physical layer */
(() => {
  'use strict';

  const COLORS = { cable: '#2fd3c6', fibre: '#ff9f43', landing: '#f5c542', fac: '#6c8cff', ix: '#ff5c8a', hl: '#ffffff' };
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const LAYER_GROUPS = {
    cables: ['cables', 'cables-hit', 'cables-hl'],
    fibre: ['fibre', 'fibre-planned', 'fibre-hit', 'fibre-hl'],
    landing: ['landing'],
    facilities: ['facilities', 'facilities-hl'],
    ixps: ['ix-links', 'ixps', 'ixps-hl'],
  };

  const map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/dark',
    center: [10, 30],
    zoom: 1.8,
    hash: true,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl(), 'bottom-right');

  const data = {};
  let searchIndex = [];
  const byKey = new Map(); // "kind:id" -> feature

  const fetchJSON = (url) => fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
  });

  const loaded = Promise.all([
    fetchJSON('data/cables.geojson'),
    fetchJSON('data/landing-points.geojson'),
    fetchJSON('data/facilities.geojson'),
    fetchJSON('data/ixps.geojson'),
    fetchJSON('data/meta.json').catch(() => null),
    fetchJSON('data/fibre.geojson').catch(() => EMPTY),
  ]).then(([cables, landing, facilities, ixps, meta, fibre]) => {
    Object.assign(data, { cables, landing, facilities, ixps, meta, fibre });
    buildIndex();
    setCounts();
  });

  map.on('load', async () => {
    try { await loaded; } catch (e) { console.error(e); alert('Could not load map data. Run scripts/fetch_data.py first.'); return; }

    map.addSource('cables', { type: 'geojson', data: data.cables });
    map.addSource('landing', { type: 'geojson', data: data.landing });
    map.addSource('facilities', { type: 'geojson', data: data.facilities });
    map.addSource('ixps', { type: 'geojson', data: data.ixps });
    map.addSource('fibre', { type: 'geojson', data: data.fibre });
    map.addSource('ix-links', { type: 'geojson', data: EMPTY });

    // Terrestrial fibre: solid when live, dashed when planned or under construction.
    const fibreWidth = ['interpolate', ['linear'], ['zoom'], 2, 0.8, 6, 1.8, 10, 2.5];
    map.addLayer({ id: 'fibre', type: 'line', source: 'fibre', filter: ['!=', ['get', 'live'], false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.fibre, 'line-width': fibreWidth, 'line-opacity': 0.85 } });
    map.addLayer({ id: 'fibre-planned', type: 'line', source: 'fibre', filter: ['==', ['get', 'live'], false],
      paint: { 'line-color': COLORS.fibre, 'line-width': fibreWidth, 'line-opacity': 0.6, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'fibre-hit', type: 'line', source: 'fibre',
      paint: { 'line-color': '#000', 'line-width': 10, 'line-opacity': 0 } });
    map.addLayer({ id: 'fibre-hl', type: 'line', source: 'fibre', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.hl, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2, 8, 4] } });

    // Cables: drawn in their TeleGeography color, faded, with a wide invisible hit layer.
    map.addLayer({ id: 'cables', type: 'line', source: 'cables',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], COLORS.cable],
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1, 6, 2.2, 10, 3],
        'line-opacity': 0.75,
      } });
    map.addLayer({ id: 'cables-hit', type: 'line', source: 'cables',
      paint: { 'line-color': '#000', 'line-width': 10, 'line-opacity': 0 } });
    map.addLayer({ id: 'cables-hl', type: 'line', source: 'cables', filter: ['==', ['get', 'id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLORS.hl, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.5, 8, 5] } });

    map.addLayer({ id: 'landing', type: 'circle', source: 'landing', minzoom: 1.5,
      paint: {
        'circle-color': COLORS.landing,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 1.5, 1.5, 6, 3.5, 10, 5],
        'circle-stroke-color': '#0b1020', 'circle-stroke-width': 0.5,
      } });

    // Facilities sized by number of networks present.
    map.addLayer({ id: 'facilities', type: 'circle', source: 'facilities',
      paint: {
        'circle-color': COLORS.fac,
        'circle-opacity': 0.8,
        'circle-radius': ['interpolate', ['linear'], ['zoom'],
          1, ['interpolate', ['linear'], ['get', 'nets'], 0, 1, 100, 2.5, 500, 5],
          8, ['interpolate', ['linear'], ['get', 'nets'], 0, 3, 100, 6, 500, 12]],
        'circle-stroke-color': '#0b1020', 'circle-stroke-width': 0.5,
      } });
    map.addLayer({ id: 'facilities-hl', type: 'circle', source: 'facilities', filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 9, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 2 } });

    // Lines from a selected IXP to each of its facilities.
    map.addLayer({ id: 'ix-links', type: 'line', source: 'ix-links',
      paint: { 'line-color': COLORS.ix, 'line-width': 1.5, 'line-opacity': 0.8, 'line-dasharray': [3, 2] } });

    // IXPs sized by number of member networks.
    map.addLayer({ id: 'ixps', type: 'circle', source: 'ixps',
      paint: {
        'circle-color': COLORS.ix,
        'circle-opacity': 0.9,
        'circle-radius': ['interpolate', ['linear'], ['zoom'],
          1, ['interpolate', ['linear'], ['get', 'nets'], 0, 1.5, 200, 4, 1000, 8],
          8, ['interpolate', ['linear'], ['get', 'nets'], 0, 4, 200, 9, 1000, 16]],
        'circle-stroke-color': '#0b1020', 'circle-stroke-width': 1,
      } });
    map.addLayer({ id: 'ixps-hl', type: 'circle', source: 'ixps', filter: ['==', ['get', 'id'], -1],
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 12, 'circle-stroke-color': COLORS.hl, 'circle-stroke-width': 2.5 } });

    wireInteractions();
  });

  /* ---------- interactions ---------- */

  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  const CLICKABLE = ['ixps', 'facilities', 'landing', 'cables-hit', 'fibre-hit'];

  function wireInteractions() {
    CLICKABLE.forEach((layer) => {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; hover.remove(); });
      map.on('mousemove', layer, (e) => {
        const f = e.features[0];
        hover.setLngLat(e.lngLat).setHTML(`<strong>${esc(f.properties.name)}</strong>${sub(f)}`).addTo(map);
      });
    });
    map.on('click', (e) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: CLICKABLE.filter((l) => map.getLayer(l)) });
      if (!hits.length) { clearSelection(); return; }
      const f = hits[0];
      const kind = { ixps: 'ix', facilities: 'fac', landing: 'landing', 'cables-hit': 'cable', 'fibre-hit': 'fibre' }[f.layer.id];
      select(kind, f.properties.id, false);
    });

    document.querySelectorAll('#layers input').forEach((cb) => {
      cb.addEventListener('change', () => {
        LAYER_GROUPS[cb.dataset.layer].forEach((id) =>
          map.setLayoutProperty(id, 'visibility', cb.checked ? 'visible' : 'none'));
      });
    });
  }

  function sub(f) {
    const p = f.properties;
    const place = [p.city, p.country].filter(Boolean).join(', ');
    return place ? `<br><span class="sub">${esc(place)}</span>` : '';
  }

  function clearSelection() {
    if (!map.getLayer('cables-hl')) return;
    map.setFilter('cables-hl', ['==', ['get', 'id'], '']);
    map.setFilter('fibre-hl', ['==', ['get', 'id'], '']);
    map.getSource('ix-links').setData(EMPTY);
    map.setFilter('ixps-hl', ['==', ['get', 'id'], -1]);
    map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', []]]);
    document.getElementById('detail').hidden = true;
  }

  function select(kind, id, fly = true) {
    const f = byKey.get(`${kind}:${id}`);
    if (!f) return;
    clearSelection();
    const p = f.properties;
    let rows = [];
    let title = p.name;
    let kindLabel = '';

    if (kind === 'cable') {
      kindLabel = 'Subsea cable';
      map.setFilter('cables-hl', ['==', ['get', 'id'], id]);
      rows = [
        ['Length', p.length],
        ['RFS', p.rfs],
        ['Landings', p.landings],
        ['Details', link(`https://www.submarinecablemap.com/submarine-cable/${encodeURIComponent(id)}`, 'TeleGeography')],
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
        ['Name', p.long && p.long !== p.name ? p.long : null],
        ['Location', [p.city, p.country].filter(Boolean).join(', ') + (p.approx ? ' (approximate)' : '')],
        ['Networks', p.nets],
        ['Facilities', facs.length || null],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
        ['PeeringDB', link(`https://www.peeringdb.com/ix/${id}`, `ix/${id}`)],
      ];
      if (fly) map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 9) });
    } else if (kind === 'fibre') {
      kindLabel = p.live === false ? 'Terrestrial fibre (planned or under construction)' : 'Terrestrial fibre';
      map.setFilter('fibre-hl', ['==', ['get', 'id'], id]);
      rows = [
        ['Route', p.phase_name],
        ['Owner', p.owner_name && p.owner_name !== p.name ? p.owner_name : null],
        ['Country', p.country],
        ['Live since', p.go_live],
        ['Fibre cores', p.fibre_cores],
        ['Type', [p.type, p.technology].filter(Boolean).join(', ')],
        ['Source', p.source_url ? link(p.source_url, host(p.source_url)) : null],
        ['Data', link('https://afterfibre.opentelecomdata.org/', 'AfTerFibre')],
      ];
      if (fly) map.fitBounds(bbox(f.geometry), { padding: 60, maxZoom: 8 });
    } else if (kind === 'fac') {
      kindLabel = 'Data center';
      map.setFilter('facilities-hl', ['in', ['get', 'id'], ['literal', [id]]]);
      rows = [
        ['Operator', p.org],
        ['Location', [p.city, p.country].filter(Boolean).join(', ')],
        ['Networks', p.nets],
        ['IXPs', p.ixs],
        ['Carriers', p.carriers],
        ['Website', p.web ? link(p.web, host(p.web)) : null],
        ['PeeringDB', link(`https://www.peeringdb.com/fac/${id}`, `fac/${id}`)],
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
    el.hidden = false;
    el.querySelector('.close').onclick = clearSelection;
    el.querySelectorAll('[data-cable]').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault(); select('cable', a.dataset.cable);
    }));
    if (window.innerWidth <= 700) document.getElementById('panel').classList.remove('collapsed');
  }

  /* ---------- search ---------- */

  const cablesByLanding = new Map();

  function buildIndex() {
    const add = (kind, label, fc, extra) => fc.features.forEach((f) => {
      byKey.set(`${kind}:${f.properties.id}`, f);
      searchIndex.push({ kind, label, id: f.properties.id, name: f.properties.name,
        hay: `${f.properties.name} ${extra(f.properties)}`.toLowerCase(), weight: f.properties.nets || 0 });
    });
    add('cable', 'Cable', data.cables, () => '');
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
    n('n-facilities', data.facilities.features.length);
    n('n-ixps', data.ixps.features.length);
    if (data.meta && data.meta.updated) {
      document.getElementById('updated').textContent = `Updated ${data.meta.updated.slice(0, 10)}.`;
    }
  }

  const q = document.getElementById('q');
  const results = document.getElementById('results');
  let active = -1;

  q.addEventListener('input', () => {
    const term = q.value.trim().toLowerCase();
    active = -1;
    if (term.length < 2) { results.hidden = true; return; }
    const words = term.split(/\s+/);
    const hits = searchIndex
      .filter((r) => words.every((w) => r.hay.includes(w)))
      .map((r) => ({ r, score: (r.name.toLowerCase().startsWith(term) ? 1e6 : 0) + r.weight }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
    results.innerHTML = hits.length
      ? hits.map(({ r }, i) => `<li data-i="${i}" data-kind="${r.kind}" data-id="${esc(String(r.id))}">${esc(r.name)}<small>${r.label}</small></li>`).join('')
      : '<li><small>No matches</small></li>';
    results.hidden = false;
  });
  q.addEventListener('keydown', (e) => {
    const items = [...results.querySelectorAll('li[data-kind]')];
    if (!items.length) return;
    if (e.key === 'ArrowDown') active = Math.min(active + 1, items.length - 1);
    else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
    else if (e.key === 'Enter') { pick(items[Math.max(active, 0)]); return; }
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
    const id = kind === 'fac' || kind === 'ix' ? Number(li.dataset.id) : li.dataset.id;
    results.hidden = true;
    q.blur();
    select(kind, id);
  }

  document.getElementById('toggle-panel').addEventListener('click', () =>
    document.getElementById('panel').classList.toggle('collapsed'));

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
