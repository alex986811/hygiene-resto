{
const H = window.HR;
const $ = s => document.querySelector(s);
let map, layer, meDot, tilesFailed = 0, tilesOk = 0;
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function setHeader() { document.documentElement.style.setProperty('--hh', $('#top').offsetHeight + 'px'); }

function init() {
  setHeader();
  map = L.map('mapc', { zoomControl: false, preferCanvas: true, worldCopyJump: false, maxZoom: 19, minZoom: 5 });
  L.control.zoom({ position: 'topright' }).addTo(map);
  const tl = L.tileLayer(TILE, { maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Alim\'confiance' });
  tl.on('tileerror', () => { tilesFailed++; note(); });
  tl.on('tileload', () => { tilesOk++; if (tilesFailed && tilesOk > 4) { tilesFailed = 0; note(); } });
  tl.addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('moveend', draw);
  addEventListener('resize', () => { setHeader(); map.invalidateSize(); });
  $('#mapLocate').onclick = locate;
  $('#mapSave').onclick = saveArea;

  center(true);
  draw();
  map.on('moveend', () => { try { localStorage.setItem('mapView', JSON.stringify({ c: map.getCenter(), z: map.getZoom() })); } catch (e) {} });
}

let lastCtx = null, pin = null;
function ctxKey() {
  const a = H.anchor(); if (a) return 'a' + a.label;
  const r = H.results(); if (r && r.length && H.mode() !== 'home') return H.mode() + r.slice(0, 5).join(',');
  return 'home';
}
// view: around a searched address, else the current results, else the user, else last view, else France
function center(first) {
  const k = ctxKey();
  if (!first && k === lastCtx) return;
  lastCtx = k;
  if (pin) { pin.remove(); pin = null; }
  const a = H.anchor(), res = H.results(), here = H.here();
  if (a) {
    map.setView(a.ll, 17);
    pin = L.marker(a.ll, { icon: L.divIcon({ className: 'cluIcon', html: '<div class="pin"></div>', iconSize: [0, 0] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
  } else if (H.mode() === 'near' && here) map.setView(here, 16);
  else if (res && res.length && H.mode() === 'search') {
    const pts = res.slice(0, 300).map(i => H.E[i]).filter(e => e[4]).map(e => [e[4] / 1e5, e[5] / 1e5]);
    if (pts.length) map.fitBounds(pts, { maxZoom: 16, padding: [30, 30] });
  } else if (first) {
    let start = null;
    try { start = JSON.parse(localStorage.getItem('mapView')); } catch (e) {}
    if (here) map.setView(here, 16); else if (start) map.setView(start.c, start.z); else map.setView([46.6, 2.4], 6);
  }
}

let msg = '';
function note(t) {
  if (t !== undefined) msg = t;
  const off = tilesFailed > 2 || !navigator.onLine;
  const parts = [];
  if (off) parts.push('Hors ligne : le fond de carte n\'est disponible que sur les zones déjà vues ou gardées. Les établissements restent affichés.');
  if (msg) parts.push(msg);
  $('#mapNote').textContent = parts.join(' ');
}

function visible() {
  const b = map.getBounds().pad(0.15);
  const s = b.getSouth() * 1e5, n = b.getNorth() * 1e5, w = b.getWest() * 1e5, e = b.getEast() * 1e5;
  const out = [];
  const E = H.E;
  for (let i = 0; i < E.length; i++) {
    const x = E[i];
    if (!x[4] || x[4] < s || x[4] > n || x[5] < w || x[5] > e) continue;
    if (!H.passes(i)) continue;
    out.push(i);
  }
  return out;
}

function draw() {
  if (!map) return;
  layer.clearLayers();
  const z = map.getZoom();
  const vis = visible();
  if (z >= 14 || vis.length <= 1500) points(vis, z);
  else clusters(vis, z);
  note(vis.length ? '' : 'Aucun établissement ici avec ces filtres.');
}

function points(vis, z) {
  const r = z >= 17 ? 9 : z >= 15 ? 7 : 5;
  // draw worst levels last so they stay on top
  vis.sort((a, b) => H.E[a][7][0][1] - H.E[b][7][0][1]);
  for (const i of vis) {
    const e = H.E[i], l = e[7][0][1];
    const old = H.todayN() - e[7][0][0] > 730;
    const ll = [e[4] / 1e5, e[5] / 1e5];
    L.circleMarker(ll, { radius: r, color: '#fff', weight: 1.5, fillColor: H.COL[l], fillOpacity: old ? 0.45 : 0.95 })
      .on('click', () => L.popup({ maxWidth: 260 }).setLatLng(ll).setContent(popup(i)).openOn(map))
      .addTo(layer);
  }
}

function popup(i) {
  const e = H.E[i], h = e[7], l = h[0][1];
  const hist = h.length > 1 ? `<small>${h.length} contrôles depuis ${H.fmtShort(h[h.length - 1][0])}</small><br>` : '';
  return `<div class="pop"><b>${H.esc(e[0])}</b><small>${H.esc(e[1] || '')} ${H.esc(H.coms[e[3]] || '')}</small>
    <div class="lvl"><i style="background:${H.COL[l]}"></i>${H.esc(H.LV[l])}</div>
    <small>Contrôle du ${H.esc(H.fmt(h[0][0]))}</small><br>${hist}<a href="#e${i}">Voir la fiche et l'historique</a></div>`;
}

function clusters(vis, z) {
  const cell = 110, groups = new Map();
  for (const i of vis) {
    const e = H.E[i];
    const p = map.project([e[4] / 1e5, e[5] / 1e5], z);
    const k = Math.floor(p.x / cell) + ':' + Math.floor(p.y / cell);
    let g = groups.get(k);
    if (!g) { g = { n: 0, la: 0, lo: 0, c: [0, 0, 0, 0, 0] }; groups.set(k, g); }
    g.n++; g.la += e[4]; g.lo += e[5]; g.c[e[7][0][1]]++;
  }
  for (const g of groups.values()) {
    const ll = [g.la / g.n / 1e5, g.lo / g.n / 1e5];
    const bar = [1, 2, 3, 4].filter(l => g.c[l]).map(l => `<s style="width:${g.c[l] / g.n * 100}%;background:${H.COL[l]}"></s>`).join('');
    const n = g.n >= 10000 ? Math.round(g.n / 1000) + 'k' : g.n >= 1000 ? (g.n / 1000).toFixed(1).replace('.', ',') + 'k' : g.n;
    L.marker(ll, { icon: L.divIcon({ className: 'cluIcon', html: `<div class="clu"><b>${n}</b><i>${bar}</i></div>`, iconSize: [0, 0] }), keyboard: false })
      .on('click', () => map.setView(ll, Math.min(map.getZoom() + 2, 16)))
      .addTo(layer);
  }
}

function locate() {
  if (!navigator.geolocation) return note('La localisation n\'est pas disponible sur cet appareil.');
  note('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(p => {
    const ll = [p.coords.latitude, p.coords.longitude];
    H.setHere(ll);
    if (meDot) meDot.remove();
    meDot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f7bff', fillOpacity: 1, interactive: false }).addTo(map);
    note('');
    map.setView(ll, 17);
  }, err => note(err.code === 1 ? 'Localisation refusée : autorise-la pour ce site dans les réglages du navigateur.' : 'Impossible d\'obtenir ta position.'),
  { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}

// keep the base map of the current area for offline use (current zoom up to 17, capped)
async function saveArea() {
  const b = map.getBounds(), z0 = Math.max(map.getZoom(), 12);
  const tiles = [];
  for (let z = z0; z <= Math.min(17, z0 + 2); z++) {
    const a = map.project(b.getNorthWest(), z).divideBy(256).floor(), c = map.project(b.getSouthEast(), z).divideBy(256).floor();
    for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) tiles.push([z, x, y]);
  }
  if (tiles.length > 200) return note('Zone trop grande : zoome un peu (un quartier ou une petite ville à la fois).');
  let done = 0, fail = 0;
  const cache = await caches.open('tiles-v2');
  const queue = tiles.slice();
  async function worker() {
    while (queue.length) {
      const [z, x, y] = queue.shift();
      const url = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
      try {
        if (!(await cache.match(url))) { const r = await fetch(url, { mode: 'no-cors' }); await cache.put(url, r); }
        done++;
      } catch (e) { fail++; }
      note(`Enregistrement de la zone… ${done + fail}/${tiles.length}`);
    }
  }
  await Promise.all([worker(), worker()]);
  note(fail ? `Zone enregistrée en partie (${done}/${tiles.length}). Réessaie avec du réseau.` : 'Zone enregistrée : son fond de carte marchera sans réseau.');
}

window.HRmap = {
  open() { if (!map) init(); else { setHeader(); map.invalidateSize(); center(false); draw(); } },
  refresh() { draw(); }
};
addEventListener('online', () => { tilesFailed = 0; note(); });
addEventListener('offline', () => note());
}
