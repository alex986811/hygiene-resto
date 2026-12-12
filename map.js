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
  initSearch();
  draw();
  map.on('moveend', () => { try { localStorage.setItem('mapView', JSON.stringify({ c: map.getCenter(), z: map.getZoom() })); } catch (e) {} });
}

let lastCtx = null, pin = null;
let focusPending = null;
function ctxKey() {
  if (focusPending !== null) return 'f' + focusPending;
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
  if (focusPending !== null) {
    const i = focusPending, e = H.E[i], ll = [e[4] / 1e5, e[5] / 1e5]; focusPending = null;
    map.setView(ll, 18);
    setTimeout(() => L.popup({ maxWidth: 260 }).setLatLng(ll).setContent(popup(i)).openOn(map), 300);
  } else if (a) {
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

// level shown on the dot: latest inspection, or the worst one ever recorded
const lvl = e => H.colorMode() === 'worst' ? e[7].reduce((m, x) => Math.max(m, x[1]), 0) : e[7][0][1];
function draw() {
  if (!map) return;
  layer.clearLayers();
  const z = map.getZoom();
  const vis = visible();
  if (z >= 14 || vis.length <= 1500) points(vis, z);
  else clusters(vis, z);
  note(vis.length ? '' : 'Aucun établissement ici avec ces filtres.');
  legend(vis);
}

// legend = live count per level in view; tapping a level filters on it (same as the chips)
function legend(vis) {
  const n = [0, 0, 0, 0, 0]; for (const i of vis) n[lvl(H.E[i])]++;
  const box = document.getElementById('legend');
  box.innerHTML = [1, 2, 3, 4].map(l => {
    const chip = document.querySelector(`.chip[data-l="${l}"]`);
    const on = chip && chip.getAttribute('aria-pressed') === 'true';
    const c = n[l] >= 10000 ? Math.round(n[l] / 1000) + 'k' : n[l] >= 1000 ? (n[l] / 1000).toFixed(1).replace('.', ',') + 'k' : n[l];
    return `<button data-l="${l}" aria-pressed="${on}" title="${H.esc(H.LV[l])}"><em><i style="background:${H.COL[l]}"></i><b>${c}</b></em><span>${['', 'Très satisf.', 'Satisfaisant', 'À améliorer', 'À corriger'][l]}</span></button>`;
  }).join('') + (H.colorMode() === 'worst' ? '<small>Couleur = pire note eue dans l\'historique</small>' : '');
  box.onclick = ev => { const b = ev.target.closest('button'); if (!b) return; const chip = document.querySelector(`.chip[data-l="${b.dataset.l}"]`); if (chip) chip.click(); };
}

function points(vis, z) {
  const r = z >= 17 ? 9 : z >= 15 ? 7 : 5;
  // draw worst levels last so they stay on top
  vis.sort((a, b) => lvl(H.E[a]) - lvl(H.E[b]));
  for (const i of vis) {
    const e = H.E[i], l = lvl(e);
    const old = H.colorMode() !== 'worst' && H.todayN() - e[7][0][0] > 730;
    const ll = [e[4] / 1e5, e[5] / 1e5];
    L.circleMarker(ll, { radius: r, color: '#fff', weight: 1.5, fillColor: H.COL[l], fillOpacity: old ? 0.45 : 0.95 })
      .on('click', () => L.popup({ maxWidth: 260 }).setLatLng(ll).setContent(popup(i)).openOn(map))
      .addTo(layer);
  }
}

function popup(i) {
  const e = H.E[i], h = e[7], l = h[0][1];
  const hist = h.length > 1 ? `<small>${h.length} contrôles depuis ${H.fmtShort(h[h.length - 1][0])}</small><br>` : '';
  const w = h.reduce((m, x) => (x[1] > m[1] ? x : m), h[0]);
  const worst = w[1] > l ? `<div class="lvl"><i style="background:${H.COL[w[1]]}"></i>Pire note : ${H.esc(H.LVs[w[1]])} (${H.esc(H.fmtShort(w[0]))})</div>` : '';
  return `<div class="pop"><b>${H.esc(e[0])}</b><small>${H.esc(e[1] || '')} ${H.esc(H.coms[e[3]] || '')}</small>
    <div class="lvl"><i style="background:${H.COL[l]}"></i>${H.esc(H.LV[l])}</div>
    <small>Contrôle du ${H.esc(H.fmt(h[0][0]))}</small>${worst}<br>${hist}<a href="#e${i}">Voir la fiche et l'historique</a></div>`;
}

function clusters(vis, z) {
  const cell = 110, groups = new Map();
  for (const i of vis) {
    const e = H.E[i];
    const p = map.project([e[4] / 1e5, e[5] / 1e5], z);
    const k = Math.floor(p.x / cell) + ':' + Math.floor(p.y / cell);
    let g = groups.get(k);
    if (!g) { g = { n: 0, la: 0, lo: 0, c: [0, 0, 0, 0, 0] }; groups.set(k, g); }
    g.n++; g.la += e[4]; g.lo += e[5]; g.c[lvl(e)]++;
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

// ---------- search inside the map ----------
let mqT, mqSeq = 0, sugg = [], corr = null;
function pinAt(ll) {
  if (pin) pin.remove();
  pin = L.marker(ll, { icon: L.divIcon({ className: 'cluIcon', html: '<div class="pin"></div>', iconSize: [0, 0] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
}
function goTo(s) {
  $('#sugg').hidden = true; $('#mq').blur();
  if (s.i !== undefined) {
    const e = H.E[s.i], ll = [e[4] / 1e5, e[5] / 1e5];
    map.setView(ll, 18);
    setTimeout(() => L.popup({ maxWidth: 260 }).setLatLng(ll).setContent(popup(s.i)).openOn(map), 350);
  } else {
    map.setView(s.ll, s.type === 'municipality' ? 14 : s.type === 'street' ? 16 : 18);
    pinAt(s.ll);
  }
  lastCtx = ctxKey();
}
function renderSugg() {
  const box = $('#sugg');
  if (!sugg.length) { box.hidden = !$('#mq').value.trim(); box.innerHTML = '<div class="hd">Aucun résultat</div>'; return; }
  let html = '', prev = '';
  sugg.forEach((s, j) => {
    const sec = s.i !== undefined ? 'Établissements' : 'Adresses et lieux';
    if (sec !== prev) { html += `<div class="hd">${sec}</div>`; prev = sec; }
    if (s.i !== undefined) {
      const e = H.E[s.i], l = e[7][0][1];
      html += `<button data-j="${j}"><span class="ic" style="background:${H.COL[l]}"></span><span class="tx"><b>${H.esc(e[0])}</b><small>${H.esc((e[1] ? e[1] + ', ' : '') + (H.coms[e[3]] || ''))}</small></span></button>`;
    } else {
      html += `<button data-j="${j}"><span class="ic">📍</span><span class="tx"><b>${H.esc(s.label)}</b><small>${s.online ? 'Base Adresse Nationale' : 'Position estimée (hors ligne)'}</small></span></button>`;
    }
  });
  if (corr) html = `<div class="hd">Résultats pour « ${H.esc(corr)} »</div>` + html;
  box.innerHTML = html; box.hidden = false;
}
async function mapSearch() {
  const raw = $('#mq').value, seq = ++mqSeq;
  $('#mqx').hidden = !raw;
  if (!H.words(raw).length) { sugg = []; $('#sugg').hidden = true; return; }
  const c = map.getCenter();
  const r = H.rank(raw, { near: [c.lat, c.lng] });
  corr = r.corrected;
  const local = r.addrLike ? H.streetGuess(raw, r.out) : null;
  const est = r.out.slice(0, r.exactN || 5).filter(x => {
    const e = H.E[x[1]]; if (!e[4]) return false;
    return !local || H.dist(local.ll[0], local.ll[1], e[4] / 1e5, e[5] / 1e5) < 1;
  }).slice(0, 5).map(x => ({ i: x[1] }));
  sugg = (local ? [{ ll: local.ll, label: local.label, online: false }] : []).concat(est);
  renderSugg();
  const geo = await H.geocode(raw, [c.lat, c.lng], 4);
  if (seq !== mqSeq || !geo.length) return;
  sugg = geo.map(g => ({ ...g, online: true })).concat(est);
  if (!r.addrLike && est.length && r.out[0][2]) sugg = est.concat(geo.map(g => ({ ...g, online: true }))); // name match first
  renderSugg();
}
function initSearch() {
  $('#mq').oninput = () => { clearTimeout(mqT); mqT = setTimeout(mapSearch, 220); };
  $('#mq').onkeydown = ev => { if (ev.key === 'Enter') { clearTimeout(mqT); mapSearch().then(() => { if (sugg[0]) goTo(sugg[0]); }); } if (ev.key === 'Escape') $('#sugg').hidden = true; };
  $('#mq').onfocus = () => { if (sugg.length && $('#mq').value) $('#sugg').hidden = false; };
  $('#mqx').onclick = () => { $('#mq').value = ''; $('#mqx').hidden = true; sugg = []; $('#sugg').hidden = true; if (pin) { pin.remove(); pin = null; } $('#mq').focus(); };
  $('#sugg').onclick = ev => { const b = ev.target.closest('button'); if (b) goTo(sugg[+b.dataset.j]); };
  map.on('click', () => { $('#sugg').hidden = true; });
}

window.HRmap = {
  open() { focusPending = H.focus(); if (!map) init(); else { setHeader(); map.invalidateSize(); center(false); draw(); } },
  refresh() { draw(); }
};
addEventListener('online', () => { tilesFailed = 0; note(); });
addEventListener('offline', () => note());
}
