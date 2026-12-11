{
const $ = s => document.querySelector(s);
const LV = ['', 'Très satisfaisant', 'Satisfaisant', 'À améliorer', 'À corriger de manière urgente'];
const LVs = ['', 'Très satisfaisant', 'Satisfaisant', 'À améliorer', 'À corriger'];
const COL = ['', '#0f8a4f', '#7cc242', '#f39c1f', '#e0322b'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const EPOCH = Date.UTC(2000, 0, 1);
const PAGE = 60;
let D = null, E = [], idx = [], cat = [], acts = [], coms = [];
let results = [], shown = 0, mode = 'search', here = null, levelFilter = new Set(), typeFilter = '';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dayDate = n => new Date(EPOCH + n * 864e5);
const fmt = n => { const d = dayDate(n); return d.getUTCDate() + ' ' + MOIS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
const fmtShort = n => { const d = dayDate(n); return MOIS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
const todayN = () => { const t = new Date(); return Math.floor((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - EPOCH) / 864e5); };
const ago = n => { const m = Math.round((todayN() - n) / 30.4); return m < 1 ? 'ce mois-ci' : m < 12 ? `il y a ${m} mois` : `il y a ${Math.floor(m / 12)} an${m >= 24 ? 's' : ''}${m % 12 && m < 60 ? ' et ' + (m % 12) + ' mois' : ''}`; };

const FACES = [
  '',
  '<path d="M7 14.5c1.3 2 3 3 5 3s3.7-1 5-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M8 15c1.2 1.2 2.5 1.8 4 1.8s2.8-.6 4-1.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M8 16h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M7.5 17.5c1.3-1.8 2.8-2.6 4.5-2.6s3.2.8 4.5 2.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
];
const badge = (l, big) => `<span class="badge ${big ? 'big ' : ''}l${l}" style="color:${l == 2 ? '#14310f' : '#fff'}" title="${LV[l]}"><svg viewBox="0 0 24 24"><circle cx="8.5" cy="9.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="9.5" r="1.5" fill="currentColor"/>${FACES[l]}</svg></span>`;
const badgeOn = l => `<span class="badge big" style="color:${COL[l]}"><svg viewBox="0 0 24 24"><circle cx="8.5" cy="9.5" r="1.5" fill="currentColor"/><circle cx="15.5" cy="9.5" r="1.5" fill="currentColor"/>${FACES[l]}</svg></span>`;

function catOf(labels) {
  const s = labels.toLowerCase();
  const c = new Set();
  if (/restaurant/.test(s)) c.add('resto');
  if (/restauration collective/.test(s)) c.add('coll');
  if (/boulang|pain|pâtiss|chocolat|glacier/.test(s)) c.add('boul');
  if (/boucherie|charcut|traiteur|métier de bouche/.test(s)) c.add('bouch');
  if (/poissonn/.test(s)) c.add('pois');
  if (/alimentation générale|libre service|commerce alimentaire|rayon|fromagerie|primeur|vente de denrées sur place|remise directe|distribution automatique/.test(s)) c.add('comm');
  if (!c.size) c.add('autre');
  return c;
}
const actLabels = e => { const s = new Set(); for (const h of e[7]) for (let i = 2; i < h.length; i++) for (const p of acts[h[i]].split('|')) { const t = p.trim().replace(/^Restaurants$/, 'Restaurant'); if (t && t !== '_') s.add(t); } return [...s]; };

// ---------- favourites ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const keyOf = e => (e[6] || '') + '|' + e[0] + '|' + e[2];
let favs = store.get('favs', []), recent = store.get('recent', []);

// ---------- loading ----------
async function load() {
  if ('serviceWorker' in navigator) {
    try {
      const had = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      reg.update().catch(() => {});
    } catch (e) {}
  }
  let res = null, cache = null;
  try { cache = await caches.open('data-v1'); res = await cache.match('data.json'); } catch (e) {}
  if (!res) {
    res = await fetch('data.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (cache) { try { await cache.put('data.json', res.clone()); } catch (e) {} }
  }
  const total = (!res.headers.get('content-encoding') && +res.headers.get('content-length')) || 30e6;
  let txt;
  if (res.body && res.body.getReader) {
    const rd = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      parts.push(value); got += value.length;
      $('#progBar').style.width = Math.min(98, got / total * 100) + '%';
      $('#loadMsg').textContent = `Chargement des données… ${(got / 1e6).toFixed(1)} Mo`;
    }
    txt = new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  } else txt = await res.text();
  $('#loadMsg').textContent = 'Préparation…';
  await new Promise(r => setTimeout(r, 30));
  D = JSON.parse(txt);
  E = D.e; acts = D.meta.acts; coms = D.meta.coms;
  const catCache = new Map();
  idx = new Array(E.length); cat = new Array(E.length);
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    idx[i] = ' ' + norm(e[0] + ' ' + e[1] + ' ' + e[2] + ' ' + coms[e[3]]) + ' ';
    const k = e[7][0].slice(2).join(',');
    let c = catCache.get(k);
    if (!c) { c = catOf(e[7][0].slice(2).map(a => acts[a]).join('|')); catCache.set(k, c); }
    cat[i] = c;
  }
  $('#loading').hidden = true;
  $('#q').disabled = false;
  $('#aboutStats').textContent = `${E.length.toLocaleString('fr-FR')} établissements, ${D.meta.inspections.toLocaleString('fr-FR')} contrôles, du ${fmt(Math.round((Date.parse(D.meta.from) - EPOCH) / 864e5))} au ${fmt(Math.round((Date.parse(D.meta.to) - EPOCH) / 864e5))}. Données préparées le ${D.meta.generated}.`;
  route();
  checkUpdate(false);
}

// ---------- search ----------
function passes(i) {
  if (typeFilter && !cat[i].has(typeFilter)) return false;
  if (levelFilter.size && !levelFilter.has(E[i][7][0][1])) return false;
  return true;
}
function search() {
  const q = norm($('#q').value);
  if (!q) { mode = 'home'; return showHome(); }
  mode = 'search';
  const toks = q.split(' ');
  const out = [];
  for (let i = 0; i < E.length; i++) {
    const s = idx[i];
    let ok = true;
    for (const t of toks) { if (s.indexOf(t) < 0) { ok = false; break; } }
    if (ok && passes(i)) out.push(i);
  }
  // rank: name starts with query > word starts > rest; then most recent inspection
  const sc = new Map(out.map(i => [i, score(i, toks)]));
  out.sort((a, b) => sc.get(b) - sc.get(a) || E[b][7][0][0] - E[a][7][0][0]);
  results = out; shown = 0;
  $('#status').textContent = out.length ? `${out.length.toLocaleString('fr-FR')} résultat${out.length > 1 ? 's' : ''}` : '';
  $('#list').innerHTML = '';
  $('#empty').hidden = !!out.length;
  $('#empty').textContent = 'Aucun établissement trouvé. Essaie avec moins de mots, ou juste le nom de la ville.';
  renderMore();
}
function score(i, toks) {
  const n = ' ' + norm(E[i][0]) + ' ', c = ' ' + norm(coms[E[i][3]]) + ' ' + E[i][2] + ' ';
  let s = n.startsWith(' ' + toks[0]) ? 3 : 0;
  for (const t of toks) { if (n.includes(' ' + t)) s += 2; if (c.includes(' ' + t)) s += 3; }
  return s;
}

function dist(a, b, c, d) { const R = 6371, p = Math.PI / 180, x = (d - b) * p * Math.cos((a + c) / 2 * p), y = (c - a) * p; return R * Math.sqrt(x * x + y * y); }
function nearby() {
  if (!navigator.geolocation) { $('#status').textContent = 'La localisation n\'est pas disponible sur cet appareil.'; return; }
  $('#status').textContent = 'Recherche de ta position…';
  navigator.geolocation.getCurrentPosition(p => {
    here = [p.coords.latitude, p.coords.longitude];
    $('#q').value = '';
    runNearby();
  }, err => {
    $('#status').textContent = err.code === 1 ? 'Localisation refusée. Autorise-la pour ce site dans les réglages du navigateur.' : 'Impossible d\'obtenir ta position. Réessaie dehors ou cherche par ville.';
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
function runNearby() {
  mode = 'near';
  const [la, lo] = here;
  const cand = [];
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    if (!e[4]) continue;
    const y = e[4] / 1e5, x = e[5] / 1e5;
    if (Math.abs(y - la) > 0.5 || Math.abs(x - lo) > 0.7) continue;
    if (!passes(i)) continue;
    cand.push([dist(la, lo, y, x), i]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  results = cand.slice(0, 600).map(c => c[1]);
  const dm = new Map(cand.slice(0, 600).map(c => [c[1], c[0]]));
  results.dist = dm; shown = 0;
  $('#list').innerHTML = '';
  $('#status').textContent = results.length ? 'Les plus proches de toi (position GPS, coordonnées officielles parfois approximatives)' : 'Aucun établissement connu dans un rayon de 50 km.';
  $('#empty').hidden = true;
  renderMore();
}
function row(i, d) {
  const e = E[i], h = e[7], l = h[0][1];
  const old = todayN() - h[0][0] > 730;
  const dl = d != null ? (d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1).replace('.', ',') + ' km') : '';
  const strip = h.length > 1 ? ` · ${h.length} contrôles` : '';
  return `<button class="row" data-i="${i}">${badge(l)}<span class="t"><b>${esc(e[0])}</b><span>${esc(LVs[l])} · ${esc(fmtShort(h[0][0]))}${strip}${old ? ' · ancien' : ''}</span><span>${esc(e[1] ? e[1] + ', ' : '')}${esc(coms[e[3]] || '')}</span></span><span class="d">${dl}</span></button>`;
}
function renderMore() {
  const part = results.slice(shown, shown + PAGE);
  $('#list').insertAdjacentHTML('beforeend', part.map(i => row(i, results.dist ? results.dist.get(i) : null)).join(''));
  shown += part.length;
  $('#more').hidden = shown >= results.length;
}
function showHome() {
  results = []; shown = 0;
  $('#more').hidden = true; $('#empty').hidden = true;
  const f = favs.map(k => E.findIndex(e => keyOf(e) === k)).filter(i => i >= 0);
  const r = recent.map(k => E.findIndex(e => keyOf(e) === k)).filter(i => i >= 0 && !f.includes(i)).slice(0, 15);
  let html = '';
  if (f.length) html += '<p class="sect">Favoris</p>' + f.map(i => row(i)).join('');
  if (r.length) html += '<p class="sect">Consultés récemment</p>' + r.map(i => row(i)).join('');
  $('#list').innerHTML = html;
  $('#status').textContent = html ? '' : `Cherche un restaurant, un boulanger, un boucher… par nom, rue ou ville, ou touche « Autour de moi ». ${E.length.toLocaleString('fr-FR')} établissements disponibles hors ligne.`;
}

// ---------- detail ----------
function detail(i) {
  const e = E[i]; if (!e) return route('');
  const k = keyOf(e);
  recent = [k, ...recent.filter(x => x !== k)].slice(0, 30); store.set('recent', recent);
  const h = e[7], cur = h[0];
  const labels = actLabels(e);
  const isFav = favs.includes(k);
  const items = h.map((x, j) => {
    const prev = h[j + 1];
    let gapTxt = '';
    if (prev) {
      const a = dayDate(prev[0]), b = dayDate(x[0]);
      // warn when the interval overlaps a known archive gap
      const g1 = [Date.UTC(2019, 1, 1), Date.UTC(2019, 10, 1)], g2 = [Date.UTC(2024, 9, 1), Date.UTC(2025, 7, 1)];
      if ((a < g1[1] && b > g1[0]) || (a < g2[1] && b > g2[0])) gapTxt = '<li style="--c:var(--line)"><span class="gap">Période sans archive : un contrôle a pu avoir lieu ici sans être conservé.</span></li>';
    }
    const ac = x.slice(2).map(a => acts[a]).join('|').split('|').map(s => s.trim()).filter(s => s && s !== '_');
    return `<li style="--c:${COL[x[1]]}"><div class="dt">${esc(fmt(x[0]))}</div><div class="lv">${esc(LV[x[1]])}</div>${ac.length && labels.length > 1 ? `<div class="ac">${esc([...new Set(ac)].join(', '))}</div>` : ''}</li>` + gapTxt;
  }).join('');
  const strip = h.slice().reverse().map(x => `<i style="background:${COL[x[1]]}" title="${esc(fmt(x[0]) + ' : ' + LV[x[1]])}"></i>`).join('');
  const addr = [e[1], [e[2], coms[e[3]]].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const qmap = encodeURIComponent(e[0] + ', ' + addr);
  const geo = e[4] ? `${e[4] / 1e5},${e[5] / 1e5}` : '';
  const old = todayN() - cur[0] > 730;
  $('#detail').innerHTML = `
    <h2>${esc(e[0])}</h2>
    <p class="addr">${esc(addr)}</p>
    <div class="now l${cur[1]}" style="background:${COL[cur[1]]}">${badgeOn(cur[1])}<div><div class="lv">${esc(LV[cur[1]])}</div><div class="when">Dernier contrôle connu : ${esc(fmt(cur[0]))} (${esc(ago(cur[0]))})</div></div></div>
    ${old ? '<p class="small">Ce résultat a plus de 2 ans : l\'établissement a pu changer depuis, ou être contrôlé pendant une période sans archive.</p>' : ''}
    <div class="acts">${labels.map(s => `<span>${esc(s)}</span>`).join('')}</div>
    <h3>Historique (${h.length} contrôle${h.length > 1 ? 's' : ''})</h3>
    ${h.length > 1 ? `<div class="strip" aria-hidden="true">${strip}</div>` : ''}
    <ul class="tl">${items}</ul>
    <div class="links">
      <button class="star" id="fav" aria-pressed="${isFav}">${isFav ? '★ En favori' : '☆ Ajouter aux favoris'}</button>
      <a href="https://www.google.com/maps/search/?api=1&query=${geo ? encodeURIComponent(geo) : qmap}" target="_blank" rel="noopener">Itinéraire</a>
      ${e[6] ? `<a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e[6])}" target="_blank" rel="noopener">Fiche entreprise</a>` : ''}
    </div>
    <p class="small">${e[6] ? 'SIRET ' + esc(e[6]) + '. ' : ''}Source : contrôles officiels Alim'confiance (ministère de l'Agriculture).</p>`;
  $('#fav').onclick = () => {
    favs = favs.includes(k) ? favs.filter(x => x !== k) : [k, ...favs]; store.set('favs', favs);
    const on = favs.includes(k); $('#fav').setAttribute('aria-pressed', on); $('#fav').textContent = on ? '★ En favori' : '☆ Ajouter aux favoris';
  };
}

// ---------- routing ----------
function show(view) {
  for (const v of ['home', 'detail', 'about', 'map']) $('#' + v).hidden = v !== view;
  $('#back').hidden = view === 'home' || view === 'map';
  $('#searchRow').hidden = view !== 'home';
  $('#filters').hidden = view !== 'home' && view !== 'map';
  $('#mapBtn').hidden = view !== 'home'; $('#listBtn').hidden = view !== 'map';
  document.body.classList.toggle('onmap', view === 'map');
  $('#ttl').textContent = view === 'about' ? 'À propos des données' : 'Hygiène resto';
}
let lastScroll = 0;
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('e') && /^e\d+$/.test(h) && E.length) { show('detail'); detail(+h.slice(1)); scrollTo(0, 0); }
  else if (h === 'infos') { show('about'); scrollTo(0, 0); }
  else if (h === 'carte' && E.length) { show('map'); scrollTo(0, 0); openMap(); }
  else { show('home'); if (E.length && !$('#list').children.length) { if ($('#q').value) search(); else if (mode === 'near' && here) runNearby(); else showHome(); } requestAnimationFrame(() => scrollTo(0, lastScroll)); }
}
addEventListener('hashchange', route);
$('#back').onclick = () => { if (history.length > 1) history.back(); else location.hash = ''; };
$('#infoBtn').onclick = () => { location.hash = 'infos'; };
$('#mapBtn').onclick = () => { if (E.length) location.hash = 'carte'; };
$('#listBtn').onclick = () => { location.hash = ''; };
let mapLoading = null;
function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.body.appendChild(s); }); }
async function openMap() {
  window.HR = { E, coms, LV, LVs, COL, passes, fmt, fmtShort, esc, badge, todayN, here: () => here, setHere: h => { here = h; }, results: () => results, mode: () => mode };
  try {
    if (!window.L) { mapLoading = mapLoading || loadScript('lib/leaflet.js').then(() => loadScript('map.js')); await mapLoading; }
    window.HRmap.open();
  } catch (e) { $('#mapNote').textContent = 'La carte n\'a pas pu se charger. Recharge l\'appli une fois avec du réseau.'; }
}
$('#list').onclick = ev => { const b = ev.target.closest('.row'); if (b) { lastScroll = scrollY; location.hash = 'e' + b.dataset.i; } };
$('#more').onclick = renderMore;
let tm; $('#q').oninput = () => { clearTimeout(tm); tm = setTimeout(search, 180); };
$('#q').onkeydown = ev => { if (ev.key === 'Enter') { clearTimeout(tm); search(); $('#q').blur(); } };
$('#near').onclick = () => { if (E.length) nearby(); };
const rerun = () => { if (!E.length) return; if (!$('#map').hidden && window.HRmap) return window.HRmap.refresh(); if (mode === 'near' && here) runNearby(); else if ($('#q').value) search(); else showHome(); };
$('#type').onchange = () => { typeFilter = $('#type').value; rerun(); };
for (const c of document.querySelectorAll('.chip')) {
  c.setAttribute('aria-pressed', 'false');
  c.onclick = () => { const l = +c.dataset.l; levelFilter.has(l) ? levelFilter.delete(l) : levelFilter.add(l); c.setAttribute('aria-pressed', levelFilter.has(l)); rerun(); };
}

// ---------- updates ----------
async function checkUpdate(manual) {
  if (manual) $('#updMsg').textContent = 'Vérification…';
  try {
    const v = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (v.generated && D && v.generated !== D.meta.generated) {
      $('#updMsg').textContent = 'Nouvelles données trouvées, téléchargement…';
      const r = await fetch('data.json?refresh=' + v.generated, { cache: 'no-store' });
      if (r.ok) { const c = await caches.open('data-v1'); await c.put('data.json', r); $('#updMsg').textContent = `Données du ${v.generated} installées. Elles s'afficheront au prochain lancement.`; }
    } else if (manual) $('#updMsg').textContent = 'Tes données sont à jour.';
  } catch (e) { if (manual) $('#updMsg').textContent = 'Pas de réseau pour l\'instant : tu gardes les données déjà enregistrées.'; }
}
$('#update').onclick = () => checkUpdate(true);

load().catch(err => {
  $('#loadMsg').textContent = 'Impossible de charger les données.';
  $('#loadSub').textContent = 'Il faut du réseau la toute première fois. Vérifie ta connexion puis recharge la page. (' + err.message + ')';
});
}
