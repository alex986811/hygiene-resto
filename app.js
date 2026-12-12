{
const $ = s => document.querySelector(s);
const LV = ['', 'Très satisfaisant', 'Satisfaisant', 'À améliorer', 'À corriger de manière urgente'];
const LVs = ['', 'Très satisfaisant', 'Satisfaisant', 'À améliorer', 'À corriger'];
const COL = ['', '#0f8a4f', '#7cc242', '#f39c1f', '#e0322b'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const EPOCH = Date.UTC(2000, 0, 1);
const PAGE = 60;
let D = null, E = [], cat = [], acts = [], coms = [];
let results = [], shown = 0, mode = 'search', here = null, levelFilter = new Set(), typeFilter = '', histMode = false, colorMode = 'cur';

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
  let res = null, cache = null, fromCache = false;
  try { cache = await caches.open('data-v1'); res = await cache.match('data.json'); fromCache = !!res; } catch (e) {}
  if (!res) {
    res = await fetch('data.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (cache) { try { await cache.put('data.json', res.clone()); } catch (e) {} }
  }
  const total = (!res.headers.get('content-encoding') && +res.headers.get('content-length')) || 30e6;
  let txt;
  if (fromCache) { // local: no progress bar needed, let the browser decode and parse in one go
    $('#loadMsg').textContent = 'Ouverture des données…';
    D = await res.json();
  } else if (res.body && res.body.getReader) {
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
  if (!D) {
    $('#loadMsg').textContent = 'Préparation…';
    await new Promise(r => setTimeout(r, 30));
    D = JSON.parse(txt); txt = null;
  }
  E = D.e; acts = D.meta.acts; coms = D.meta.coms;
  const catCache = new Map();
  cat = new Array(E.length);
  for (let i = 0; i < E.length; i++) {
    const e = E[i];
    const k = e[7][0].slice(2).join(',');
    let c = catCache.get(k);
    if (!c) { c = catOf(e[7][0].slice(2).map(a => acts[a]).join('|')); catCache.set(k, c); }
    cat[i] = c;
  }
  $('#loading').hidden = true;
  $('#q').placeholder = 'Préparation de la recherche…';
  $('#q').disabled = false;
  setTimeout(async () => {
    const t0 = performance.now();
    const ver = idxVersion();
    if (!(await idxLoad(ver))) { await buildIndex(); idxSave(ver); }
    window.HRidxMs = Math.round(performance.now() - t0);
    $('#q').placeholder = 'Nom, adresse, ville…';
    if ($('#q').value) search(); else if (document.activeElement === $('#q')) acEmpty();
  }, 30);
  $('#aboutStats').textContent = `${E.length.toLocaleString('fr-FR')} établissements, ${D.meta.inspections.toLocaleString('fr-FR')} contrôles, du ${fmt(Math.round((Date.parse(D.meta.from) - EPOCH) / 864e5))} au ${fmt(Math.round((Date.parse(D.meta.to) - EPOCH) / 864e5))}. Données préparées le ${D.meta.generated}.`;
  route();
  checkUpdate(false);
}

// ---------- search ----------
const ABBR = { st: 'saint', ste: 'sainte', sts: 'saints', bd: 'boulevard', bld: 'boulevard', boul: 'boulevard', av: 'avenue', ave: 'avenue', pl: 'place', r: 'rue', ch: 'chemin', che: 'chemin', rte: 'route', imp: 'impasse', all: 'allee', fbg: 'faubourg', fg: 'faubourg', qu: 'quai', crs: 'cours', sq: 'square', res: 'residence', zi: 'zone', za: 'zone', zac: 'zone', cc: 'centre', ctre: 'centre', gd: 'grand', gde: 'grande', pte: 'porte', mcdo: 'mcdonald', macdo: 'mcdonald', mcdonalds: 'mcdonald', mcdonald: 'mcdonald', macdonald: 'mcdonald', macdonalds: 'mcdonald', bk: 'burger', boulangeri: 'boulangerie', resto: 'restaurant', restau: 'restaurant', arr: 'arrondissement', er: '', e: '' };
const STOP = new Set(['pas', 'cher', 'chers', 'manger', 'ou', 'pour', 'avec', 'un', 'une', 'dans', 'vers', 'sympa', 'bon', 'bons', 'bonne', 'bonnes', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'a', 'au', 'aux', 'en', 'sur', 'chez', 'the', 'er', 'e', 'eme', 's']);
const STREET = new Set(['rue', 'avenue', 'boulevard', 'place', 'quai', 'chemin', 'route', 'cours', 'allee', 'impasse', 'faubourg', 'square', 'passage', 'promenade', 'esplanade', 'parvis', 'voie', 'sentier', 'rond', 'galerie', 'mail', 'villa', 'cite', 'hameau', 'lieu']);
const canon = w => (w in ABBR ? ABBR[w] : w);
const words = s => { const r = []; for (const w of norm(s).split(' ')) { if (!w) continue; const c = canon(w); if (c) r.push(c); } return r; };
let VOC = [], vocId = new Map(), W, WS, WN, WA, WC, P, PS, IDF, PHON; // word ids per establishment, with field boundaries
async function buildIndex() {
  const ids = [], starts = new Int32Array(E.length + 1), nameEnd = new Int32Array(E.length), addrEnd = new Int32Array(E.length), cityEnd = new Int32Array(E.length);
  const actWords = acts.map(a => [...new Set(words(a.replace(/\|/g, ' ')))]);
  const cityCache = new Map();
  const id = w => { let k = vocId.get(w); if (k === undefined) { k = VOC.length; VOC.push(w); vocId.set(w, k); } return k; };
  let tick = performance.now();
  for (let i = 0; i < E.length; i++) {
    // yield to the UI regularly so the app stays responsive while the index builds
    if ((i & 1023) === 0 && performance.now() - tick > 40) {
      $('#q').placeholder = `Préparation de la recherche… ${Math.round(i / E.length * 100)} %`;
      await new Promise(r => setTimeout(r, 0)); tick = performance.now();
    }
    const e = E[i];
    starts[i] = ids.length;
    for (const w of words(e[0])) ids.push(id(w));
    nameEnd[i] = ids.length;
    for (const w of words(e[1])) ids.push(id(w));
    addrEnd[i] = ids.length;
    const ck = e[3] + '|' + e[2];
    let cw = cityCache.get(ck); if (!cw) cityCache.set(ck, cw = words(coms[e[3]] + ' ' + e[2]).map(id));
    for (const w of cw) ids.push(w);
    cityEnd[i] = ids.length;
    const seen = new Set();
    const h0 = e[7][0];
    if (h0.length === 3) for (const w of actWords[h0[2]]) ids.push(id(w));
    else for (let a = 2; a < h0.length; a++) for (const w of actWords[h0[a]]) if (!seen.has(w)) { seen.add(w); ids.push(id(w)); }
  }
  starts[E.length] = ids.length;
  W = Int32Array.from(ids); WS = starts; WN = nameEnd; WA = addrEnd; WC = cityEnd;
  // inverted index: vocabulary word -> establishments containing it
  const cnt = new Int32Array(VOC.length + 1), last = new Int32Array(VOC.length).fill(-1);
  for (let i = 0; i < E.length; i++) for (let k = WS[i]; k < WS[i + 1]; k++) { const w = W[k]; if (last[w] !== i) { last[w] = i; cnt[w + 1]++; } }
  for (let w = 0; w < VOC.length; w++) cnt[w + 1] += cnt[w];
  PS = cnt; P = new Int32Array(cnt[VOC.length]);
  const fill = PS.slice(0, VOC.length); last.fill(-1);
  for (let i = 0; i < E.length; i++) for (let k = WS[i]; k < WS[i + 1]; k++) { const w = W[k]; if (last[w] !== i) { last[w] = i; P[fill[w]++] = i; } }
  // rare words weigh more than common ones ("restaurant", "rue", "paris")
  IDF = new Float32Array(VOC.length); const lmax = Math.log(1 + E.length);
  for (let w = 0; w < VOC.length; w++) IDF[w] = 0.55 + 0.45 * Math.log(1 + E.length / Math.max(1, PS[w + 1] - PS[w])) / lmax;
  PHON = null;
}
// The index only depends on the data: keep it in IndexedDB so later launches skip the build.
const IDXV = 1;
const idxVersion = () => [IDXV, D.meta.generated, E.length, D.meta.inspections].join(':');
function idb() {
  return new Promise((ok, ko) => { const r = indexedDB.open('hygiene', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}
async function idxLoad(ver) {
  try {
    const db = await idb();
    const v = await new Promise((ok, ko) => { const r = db.transaction('kv').objectStore('kv').get('idx'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    db.close();
    if (!v || v.ver !== ver) return false;
    ({ VOC, W, WS, WN, WA, WC, P, PS, IDF } = v);
    vocId = new Map(); for (let k = 0; k < VOC.length; k++) vocId.set(VOC[k], k);
    PHON = null;
    return true;
  } catch (e) { return false; }
}
async function idxSave(ver) {
  try {
    const db = await idb();
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ ver, VOC, W, WS, WN, WA, WC, P, PS, IDF }, 'idx');
    tx.oncomplete = () => db.close();
  } catch (e) {}
}
function buildPhon() {
  PHON = new Map();
  for (let w = 0; w < VOC.length; w++) { const v = VOC[w]; if (v.length < 4 || /\d/.test(v)) continue; const k = phon(v); let a = PHON.get(k); if (!a) PHON.set(k, a = []); a.push(w); }
}
// bounded Damerau-Levenshtein
function lev(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let p2 = null, p = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const c = [i]; let best = i;
    for (let j = 1; j <= lb; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v; if (v < best) best = v;
    }
    if (best > max) return max + 1;
    p2 = p; p = c;
  }
  return p[lb];
}
// rough French phonetic key: "boulanjerie" ~ "boulangerie", "kebabb" ~ "kebab"
function phon(w) {
  return w.replace(/ph/g, 'f').replace(/qu|ck|c(?=[aou])|q/g, 'k').replace(/g(?=[ei])/g, 'j').replace(/c(?=[eiy])/g, 's').replace(/y/g, 'i')
    .replace(/(ai|ei)/g, 'e').replace(/(eau|au)/g, 'o').replace(/h/g, '').replace(/(.)\1+/g, '$1').replace(/e?[sxtdz]?$/, '');
}
const tokCache = new Map();
// returns a Float32Array vocabId -> quality (3 exact, 2 prefix, ~1 typo/sound-alike), with .ids and .cost (number of postings)
function matchTok(t, last) {
  const key = t + (last ? '*' : '');
  if (tokCache.has(key)) return tokCache.get(key);
  const m = new Float32Array(VOC.length), ids = [];
  const set = (k, v) => { if (!m[k]) ids.push(k); if (v > m[k]) m[k] = v; };
  const isNum = /^\d+$/.test(t);
  const ex = vocId.get(t), exDf = ex === undefined ? 0 : PS[ex + 1] - PS[ex];
  // a common word typed correctly is not "corrected" ("lyon" must not also match "leon")
  const maxd = (exDf >= 3 && !LOOSE.has(t)) || isNum ? 0 : t.length >= 8 ? 2 : t.length >= 4 || LOOSE.has(t) ? 1 : t.length === 3 && !last ? 1 : 0;
  if (!PHON) buildPhon();
  const pt = t.length >= 3 && !isNum ? phon(t) : null;
  const pop = k => 0.08 * Math.log10(1 + PS[k + 1] - PS[k]);
  for (let k = 0; k < VOC.length; k++) {
    const w = VOC[k];
    if (w === t) { set(k, 3); continue; }
    if (w.startsWith(t) && (last || t.length >= 3 || isNum)) { set(k, isNum && t.length < 5 && w.length === 5 ? 0.5 : 2 - Math.min(0.6, (w.length - t.length) * 0.05)); continue; }
    if (!maxd || w[0] !== t[0] && w[1] !== t[1] && w[0] !== t[1]) continue;
    const d = lev(t, w, maxd);
    if (d <= maxd) { set(k, (d === 1 ? 1.3 : 0.9) + (pt && phon(w) === pt ? 0.6 : 0) + pop(k)); continue; }
    if (last && t.length >= 5 && w.length > t.length) { const d2 = lev(t, w.slice(0, t.length), 1); if (d2 <= 1) set(k, 0.9 + pop(k)); }
  }
  // singular / plural ("boulangeries" ~ "boulangerie", "gateaux" ~ "gateau")
  if (!isNum && t.length >= 4) {
    const v = /[sx]$/.test(t) ? [t.slice(0, -1)] : [t + 's', t + 'x'];
    if (t.endsWith('aux')) v.push(t.slice(0, -3) + 'al');
    for (const x of v) { const k = vocId.get(x); if (k !== undefined) set(k, 2.8); }
  }
  // sound-alike words ("pitaia", "boulanjerie", "kebabb")
  if (pt && t.length >= 4 && exDf < 3) for (const k of PHON.get(pt) || []) set(k, 1.6 + pop(k));
  // best correction for this word, shown as "Recherche corrigée"
  let bestK = -1, bestQ = 0;
  for (const k of ids) { const q = m[k] + pop(k) * 2; if (q > bestQ) { bestQ = q; bestK = k; } }
  m.fix = !ex && bestK >= 0 && !VOC[bestK].startsWith(t) ? VOC[bestK] : null;
  let cost = 0; for (const k of ids) cost += PS[k + 1] - PS[k];
  m.ids = ids; m.cost = cost;
  if (tokCache.size > 40) tokCache.clear();
  tokCache.set(key, m);
  return m;
}
function passes(i) {
  if (typeFilter && !cat[i].has(typeFilter)) return false;
  if (qfOn && qFilter) {
    if (qFilter.type && !cat[i].has(qFilter.type)) return false;
    if (qFilter.lv) { const h = E[i][7]; if (qFilter.hist || histMode ? !h.some(x => qFilter.lv.has(x[1])) : !qFilter.lv.has(h[0][1])) return false; }
  }
  if (levelFilter.size) {
    const h = E[i][7];
    if (histMode) { if (!h.some(x => levelFilter.has(x[1]))) return false; }
    else if (!levelFilter.has(h[0][1])) return false;
  }
  return true;
}
// glued words ("burgerking", "burgerkig") become two words when the whole has no direct match
function expand(t) {
  if (t.length < 6 || vocId.has(t)) return [t];
  // a glued word that is itself (almost) a known word stays whole, unless that word is rare
  // ("burgerkig" ~ "burgerking" in 2 names, but "burger" + "king" are everywhere)
  let df = 0;
  for (let k = 0; k < VOC.length && df < 20; k++) {
    const w = VOC[k];
    if (w.startsWith(t) || (w[0] === t[0] || w[1] === t[1]) && lev(t, w, 1) <= 1) df += PS[k + 1] - PS[k];
  }
  if (df >= 20) return [t];
  for (let p = t.length - 3; p >= 3; p--) {
    const l = canon(t.slice(0, p)), r = t.slice(p);
    const lk = vocId.get(l);
    if (lk === undefined || (df && PS[lk + 1] - PS[lk] < 3)) continue;
    for (let k = 0; k < VOC.length; k++) {
      const w = VOC[k];
      if (w[0] === r[0] && (w === r || w.startsWith(r) || lev(r, w, 1) <= 1)) { LOOSE.add(r); return [l, r]; }
    }
  }
  return [t];
}
const LOOSE = new Set();
let MARK = null, lastMt = [];
function candidates(lists) {
  if (!MARK || MARK.length !== E.length) MARK = new Uint8Array(E.length);
  const out = [];
  for (const m of lists) for (const k of m.ids) for (let p = PS[k]; p < PS[k + 1]; p++) { const i = P[p]; if (!MARK[i]) { MARK[i] = 1; out.push(i); } }
  for (const i of out) MARK[i] = 0;
  return out;
}
// core ranking, shared by the list and the map search
function rank(raw, opt = {}) {
  const base = rank1(raw, opt);
  if (opt.noJoin) return base;
  const tw = words(raw);
  for (let j = 0; j + 1 < tw.length; j++) {
    const jw = canon(tw[j] + tw[j + 1]);
    if (vocId.has(jw) && PS[vocId.get(jw) + 1] - PS[vocId.get(jw)] >= 3) {
      const alt = rank1(tw.slice(0, j).concat([jw], tw.slice(j + 2)).join(' ') + (/\s$/.test(raw) ? ' ' : ''), opt);
      const seen = new Map(base.out.map(x => [x[1], x]));
      for (const x of alt.out) { const y = seen.get(x[1]); if (!y) { base.out.push(x); seen.set(x[1], x); } else if (x[0] > y[0]) y[0] = x[0]; }
      base.out.sort((a, b) => b[0] - a[0] || E[b[1]][7][0][0] - E[a[1]][7][0][0]);
      base.exactN = Math.max(base.exactN, alt.exactN) + 0; base.approx = base.approx && alt.approx;
      break;
    }
  }
  return base;
}
function rank1(raw, opt = {}) {
  let toks = words(raw);
  const kept = toks.filter(t => !STOP.has(t));
  if (kept.length) toks = kept;
  toks = toks.flatMap(expand);
  if (!toks.length) return { out: [], exactN: 0, toks };
  const lastTyped = !/\s$/.test(raw);
  const mt = toks.map((t, j) => matchTok(t, lastTyped && j === toks.length - 1));
  lastMt = mt;
  const need = toks.length;
  const near = opt.near || here;
  const byCost = mt.slice().sort((a, b) => a.cost - b.cost);
  const run = (allowMiss, cand) => {
    const out = [];
    for (const i of cand) {
      if (!passes(i)) continue;
      let sc = 0, miss = 0, nameHits = 0, addrHits = 0;
      const s0 = WS[i], s1 = WS[i + 1], n1 = WN[i], a1 = WA[i], c1 = WC[i];
      for (let j = 0; j < need; j++) {
        const m = mt[j]; let best = 0, field = 0;
        for (let k = s0; k < s1; k++) {
          const q = m[W[k]];
          if (q) { const f = (k < n1 ? 3 : k < a1 ? 1.6 : k < c1 ? 3 : 1.2) * IDF[W[k]]; if (q * f > best) { best = q * f; field = k < n1 ? 1 : k < a1 ? 2 : k < c1 ? 3 : 4; } }
        }
        if (!best) { if (++miss > allowMiss) break; continue; }
        sc += best; if (field === 1) nameHits++; else if (field === 2) addrHits++;
      }
      if (miss > allowMiss) continue;
      if (nameHits && mt[0][W[s0]]) sc += 2;                // name starts with the first word
      if (nameHits === need && WN[i] - s0 === need) sc += 2; // name is exactly the query
      if (cat[i].has('resto')) sc += 0.5;
      if (near && E[i][4]) sc += 2.5 * Math.exp(-dist(near[0], near[1], E[i][4] / 1e5, E[i][5] / 1e5) / 8);
      out.push([sc - miss * 4, i, nameHits, addrHits]);
    }
    return out;
  };
  let out = run(0, candidates([byCost[0]])), approx = false;
  const exactN = out.length;
  // relax progressively: allow 1, then more missing words (the rarest words still have to be there)
  for (let miss = 1; out.length < 3 && miss < need && miss <= Math.max(1, Math.floor(need / 2)); miss++) {
    const have = new Set(out.map(x => x[1]));
    const more = run(miss, candidates(byCost.slice(0, miss + 1))).filter(x => !have.has(x[1]));
    if (more.length) { approx = !out.length; out = out.concat(more.map(x => (x[0] -= 1000 * miss, x))); }
  }
  out.sort((a, b) => b[0] - a[0] || E[b[1]][7][0][0] - E[a[1]][7][0][0]);
  const streetWord = toks.some(t => STREET.has(t)) || /^\s*\d+\s*(bis|ter)?\s+\D/.test(raw.toLowerCase());
  const addrLike = streetWord && out.slice(0, 5).some(x => x[3] > 0);
  const fixed = toks.map((t, j) => mt[j].fix || t), corrected = fixed.some((t, j) => t !== toks[j]) ? fixed.join(' ') : null;
  return { out, exactN, approx, toks, addrLike, corrected };
}
// local guess of an address position from the establishments of that street
function streetGuess(raw, out) {
  const num = (raw.match(/^\s*(\d+)/) || [])[1];
  const best = out.find(x => x[3] > 0 && E[x[1]][4] && num && norm(E[x[1]][1]).startsWith(num + ' ')) || out.find(x => x[3] > 0 && E[x[1]][4]);
  if (!best) return null;
  const e = E[best[1]];
  return { ll: [e[4] / 1e5, e[5] / 1e5], label: (num && !norm(e[1]).startsWith(num + ' ') ? '' : '') + e[1] + ', ' + coms[e[3]] };
}
// online: national address database (Base Adresse Nationale)
async function geocode(raw, near, limit = 1) {
  if (!navigator.onLine) return [];
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 3000);
    const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(raw)}&limit=${limit}&autocomplete=1${near ? `&lat=${near[0]}&lon=${near[1]}` : ''}`, { signal: ctl.signal });
    const j = await r.json();
    return (j.features || []).filter(f => f.properties.score > 0.4).map(f => ({ ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]], label: f.properties.label, type: f.properties.type }));
  } catch (e) { return []; }
}
function remember(raw) {
  raw = raw.trim(); if (raw.length < 2) return;
  let r = store.get('searches', []); r = [raw, ...r.filter(x => x.toLowerCase() !== raw.toLowerCase())].slice(0, 8); store.set('searches', r);
}
let searchSeq = 0;
// ---------- query understanding: "à corriger lyon", "kebab près de moi", "boulangeries mal notées" ----------
const INTENTS = [
  { re: /\b(tres satisfaisant(e?s?)?|tres bien note(e)?s?|tres propres?|irreprochables?)\b/, lv: [1], label: 'Très satisfaisant' },
  { re: /\b(a corriger( de maniere urgente)?|corriger|urgents?|insalubres?|tres sales?|degueulasses?|degueu|crades?|dangereux|fermes? administrativement)\b/, lv: [4], label: 'À corriger' },
  { re: /\b(a ameliorer|ameliorer)\b/, lv: [3], label: 'À améliorer' },
  { re: /\b(mal note(e)?s?|mauvaise?s? notes?|mauvais|mauvaises|sales?|pires?|nuls?|a eviter)\b/, lv: [3, 4], label: 'Mal notés' },
  { re: /\b(bien note(e)?s?|bonnes? notes?|propres?|meilleurs?|meilleures?|nickel)\b/, lv: [1], label: 'Bien notés' },
  { re: /\bsatisfaisante?s?\b/, lv: [2], label: 'Satisfaisant' },
  { re: /\b(deja eu|a eu|ayant eu|historique|deja|un jour|une fois)\b/, hist: true, label: 'Dans l\'historique' },
  { re: /\b(pres de moi|autour de moi|a cote( de moi)?|proches? de moi|ici|dans le coin|a proximite)\b/, near: true, label: 'Près de moi' },
  { re: /\b(cantines?|restauration collective|ecoles?|creches?|ehpad|hopitals?|hopitaux)\b/, type: 'coll', label: 'Cantines', keep: true },
  { re: /\b(boulangeries?|boulangers?|patisseries?|patissiers?)\b/, type: 'boul', label: 'Boulangeries', keep: true },
  { re: /\b(boucheries?|bouchers?|charcuteries?|traiteurs?)\b/, type: 'bouch', label: 'Boucheries, traiteurs', keep: true },
  { re: /\b(poissonneries?|poissonniers?)\b/, type: 'pois', label: 'Poissonneries', keep: true },
  { re: /\b(supermarches?|supermarche|hypermarches?|epiceries?|superettes?)\b/, type: 'comm', label: 'Commerces', keep: true },
  { re: /\b(restaurants?|restos?|restaus?)\b/, type: 'resto', label: 'Restaurants', keep: false }
];
let qFilter = null, ignored = new Set(), qfOn = false;
function parseIntent(raw) {
  let t = ' ' + norm(raw) + ' ';
  const f = { lv: null, hist: false, near: false, type: '', pills: [] };
  for (const it of INTENTS) {
    if (ignored.has(it.label)) continue;
    const m = t.match(it.re); if (!m) continue;
    if (it.lv && f.lv) continue;
    if (it.type && f.type) continue;
    if (it.lv) f.lv = new Set(it.lv);
    if (it.hist) f.hist = true;
    if (it.near) f.near = true;
    if (it.type) f.type = it.type;
    f.pills.push(it.label);
    // category words stay in the text only when they can also be part of a name ("Boulangerie Paul")
    if (!it.keep) t = t.replace(it.re, ' ');
  }
  f.rest = t.replace(/\s+/g, ' ').trim();
  return f;
}
const SORTS = { rel: 'Pertinence', dist: 'Distance', recent: 'Contrôle le plus récent', worst: 'Pire note d\'abord', best: 'Meilleure note d\'abord' };
let sortBy = 'rel';
function applySort(list, d) {
  const E7 = i => E[i][7];
  if (sortBy === 'recent') list.sort((a, b) => E7(b)[0][0] - E7(a)[0][0]);
  else if (sortBy === 'worst') list.sort((a, b) => Math.max(...E7(b).map(x => x[1])) - Math.max(...E7(a).map(x => x[1])) || E7(b)[0][1] - E7(a)[0][1]);
  else if (sortBy === 'best') list.sort((a, b) => E7(a)[0][1] - E7(b)[0][1] || E7(b)[0][0] - E7(a)[0][0]);
  else if (sortBy === 'dist' && d) list.sort((a, b) => (d.get(a) ?? 1e9) - (d.get(b) ?? 1e9));
}
function distMap(list, ll) { const m = new Map(); for (const i of list) { const e = E[i]; if (e[4]) m.set(i, dist(ll[0], ll[1], e[4] / 1e5, e[5] / 1e5)); } return m; }
function pills(f) {
  $('#pills').innerHTML = f && f.pills.length ? '<span class="small">Compris :</span>' + f.pills.map(p => `<button class="pill-f" data-p="${esc(p)}">${esc(p)} <span aria-hidden="true">✕</span></button>`).join('') : '';
}
function search() {
  const raw = $('#q').value;
  $('#qx').hidden = !raw;
  if (!W) { if (raw) $('#status').textContent = 'Préparation de la recherche… encore un instant.'; return; }
  if (!words(raw).length) { mode = 'home'; ignored.clear(); qFilter = null; pills(null); $('#anchor').hidden = true; $('#chips').innerHTML = ''; return showHome(); }
  const f = parseIntent(raw);
  qFilter = f; pills(f);
  if (f.near && !here) { mode = 'search'; $('#status').textContent = 'Recherche de ta position…'; return locateThen(search); }
  mode = 'search';
  let out, exactN, approx, addrLike, corrected;
  qfOn = true;
  if (words(f.rest).length) ({ out, exactN, approx, addrLike, corrected } = rank(f.rest + (/\s$/.test(raw) ? ' ' : '')));
  else { // only filters ("à corriger près de moi"): everything that passes them
    out = []; for (let i = 0; i < E.length; i++) if (passes(i)) out.push([0, i, 0, 0]);
    out.sort((a, b) => E[b[1]][7][0][0] - E[a[1]][7][0][0]); exactN = out.length; approx = false; addrLike = false;
  }
  qfOn = false;
  let list = out.map(x => x[1]), d = null;
  if (f.near && here) { // near me: keep what is within 3 km, closest first
    d = distMap(list, here);
    list = list.filter(i => (d.get(i) ?? 1e9) < 3).sort((a, b) => d.get(a) - d.get(b));
  }
  if (sortBy !== 'rel') { if (sortBy === 'dist' && !d && here) d = distMap(list, here); applySort(list, d); }
  results = list; results.dist = d; shown = 0;
  const n = f.near ? list.length : exactN;
  $('#status').textContent = !list.length ? '' : approx ? `Pas de résultat exact. Résultats approchés (un des mots ne correspond pas) :` : `${n.toLocaleString('fr-FR')} résultat${n > 1 ? 's' : ''}${f.near ? ' à moins de 3 km' : ''}${!f.near && out.length > exactN ? ', puis des résultats approchés' : ''}`;
  if (corrected && list.length) $('#status').innerHTML = `Résultats pour <b>${esc(corrected)}</b> · ` + esc($('#status').textContent);
  // quick refinements: the most common names among the results (chains, homonyms)
  const names = new Map();
  for (const x of out.slice(0, 300)) { if (x[2] === 0) continue; const k = norm(E[x[1]][0]); const v = names.get(k); if (v) v.n++; else names.set(k, { n: 1, label: E[x[1]][0] }); }
  const chips = [...names.values()].filter(v => v.n > 1).sort((a, b) => b.n - a.n).slice(0, 5);
  $('#chips').innerHTML = chips.length > 1 && !addrLike ? chips.map(c => `<button class="rq" data-q="${esc(c.label)}">${esc(c.label.length > 28 ? c.label.slice(0, 27) + '…' : c.label)} · ${c.n}</button>`).join('') : '';
  $('#list').innerHTML = '';
  $('#empty').hidden = !!list.length;
  $('#empty').innerHTML = noResults(raw, f);
  $('#anchor').hidden = true;
  $('#sortRow').hidden = !list.length;
  acRender(raw, f, out, addrLike);
  if (addrLike && !f.near) return addressMode(f.rest, out, ++searchSeq);
  renderMore();
}
// zero results: never a dead end
function noResults(raw, f) {
  let h = '<b>Aucun établissement trouvé.</b><br>';
  const tips = [];
  if (f.pills.length) tips.push('Retire un des filtres « Compris » ci-dessus.');
  if (typeFilter || levelFilter.size) tips.push('Des filtres de type ou de note sont actifs dans la barre du haut.');
  tips.push('Essaie juste le nom, ou juste la ville.');
  h += tips.map(t => esc(t)).join('<br>');
  const w = words(f.rest);
  if (w.length > 1) h += `<div class="recent" style="margin-top:12px">${w.map(x => `<button class="rq" data-q="${esc(x)}">Chercher « ${esc(x)} »</button>`).join('')}</div>`;
  return h;
}
function locateThen(fn) {
  if (!navigator.geolocation) { $('#status').textContent = 'La localisation n\'est pas disponible sur cet appareil.'; return; }
  navigator.geolocation.getCurrentPosition(p => { here = [p.coords.latitude, p.coords.longitude]; fn(); },
    () => { ignored.add('Près de moi'); $('#status').textContent = 'Position indisponible : recherche sans « près de moi ».'; fn(); },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 120000 });
}
// ---------- address search: show what's around ----------
let anchor = null;
async function addressMode(raw, out, seq) {
  const g = streetGuess(raw, out);
  showAround(g && g.ll, g ? g.label : raw, out, false);
  const [f] = await geocode(raw, g && g.ll);
  if (seq !== searchSeq || !f) return;
  if (!g || dist(g.ll[0], g.ll[1], f.ll[0], f.ll[1]) < 30) showAround(f.ll, f.label, out, true);
}
function showAround(ll, label, out, precise) {
  if (!ll) { renderMore(); return; }
  anchor = { ll, label };
  const cand = [];
  for (let i = 0; i < E.length; i++) {
    const e = E[i]; if (!e[4] || !passes(i)) continue;
    const y = e[4] / 1e5, x = e[5] / 1e5;
    if (Math.abs(y - ll[0]) > 0.02 || Math.abs(x - ll[1]) > 0.03) continue;
    const d = dist(ll[0], ll[1], y, x);
    if (d <= 1.2) cand.push([d, i]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  results = cand.map(c => c[1]); results.dist = new Map(cand.map(c => [c[1], c[0]])); shown = 0;
  $('#anchor').hidden = false;
  $('#anchorLbl').textContent = label;
  $('#anchorSub').textContent = `${cand.length.toLocaleString('fr-FR')} établissement${cand.length > 1 ? 's' : ''} à moins de 1,2 km${precise ? '' : ' (position estimée)'}`;
  $('#status').textContent = '';
  $('#empty').hidden = !!cand.length;
  $('#list').innerHTML = '';
  renderMore();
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
// highlight the words that matched the search
function hl(text) {
  const t = String(text || '');
  if (mode !== 'search' || !lastMt.length || hlOff) return esc(t);
  return t.split(/([^A-Za-zÀ-ÿ0-9]+)/).map(p => {
    const w = canon(norm(p)); const k = w && vocId.get(w);
    return k !== undefined && w && lastMt.some(m => m[k] >= 0.8) ? `<mark>${esc(p)}</mark>` : esc(p);
  }).join('');
}
function row(i, d) {
  const e = E[i], h = e[7], l = h[0][1];
  const old = todayN() - h[0][0] > 730;
  const dl = d != null ? (d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1).replace('.', ',') + ' km') : '';
  const strip = h.length > 1 ? ` · ${h.length} contrôles` : '';
  let past = '';
  if (histMode && levelFilter.size && !levelFilter.has(l)) {
    const hit = h.find(x => levelFilter.has(x[1]));
    if (hit) past = `<span class="past" style="--c:${COL[hit[1]]}">A eu « ${esc(LVs[hit[1]])} » en ${esc(fmtShort(hit[0]))}</span>`;
  }
  return `<button class="row" data-i="${i}">${badge(l)}<span class="t"><b>${hl(e[0])}</b><span>${esc(LVs[l])} · ${esc(fmtShort(h[0][0]))}${strip}${old ? ' · ancien' : ''}</span>${past}<span>${e[1] ? hl(e[1]) + ', ' : ''}${hl(coms[e[3]] || '')}</span></span><span class="d">${dl}</span></button>`;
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
  let html = `<div class="tiles">
    <button class="tile" data-t="near"><b>Autour de moi</b><span>Les plus proches, avec leur note</span></button>
    <button class="tile" data-t="map"><b>Carte</b><span>Tous les points, par couleur</span></button>
    <button class="tile bad" data-t="bad"><b>Mal notés près de moi</b><span>À améliorer ou à corriger</span></button>
    <button class="tile" data-t="good"><b>Très bien notés près de moi</b><span>Contrôle récent, très satisfaisant</span></button>
  </div>`;
  const rs = store.get('searches', []);
  if (rs.length) html += '<p class="sect">Recherches récentes</p><div class="recent">' + rs.map(q => `<button class="rq">${esc(q)}</button>`).join('') + '</div>';
  if (f.length) html += '<p class="sect">Favoris</p>' + f.map(i => row(i)).join('');
  if (r.length) html += '<p class="sect">Consultés récemment</p>' + r.map(i => row(i)).join('');
  $('#list').innerHTML = html;
  $('#status').textContent = f.length || r.length || rs.length ? '' : `Cherche un restaurant, un boulanger, un boucher… par nom, rue ou ville, ou touche « Autour de moi ». ${E.length.toLocaleString('fr-FR')} établissements disponibles hors ligne.`;
}

// ---------- detail ----------
let focusI = null, hlOff = false;
// better-rated places of the same kind within walking distance
function betterNearby(i) {
  const e = E[i]; if (!e[4]) return '';
  const cur = e[7][0][1], kinds = cat[i], now = todayN();
  const out = [];
  for (let j = 0; j < E.length; j++) {
    if (j === i) continue;
    const x = E[j]; if (!x[4] || Math.abs(x[4] - e[4]) > 700 || Math.abs(x[5] - e[5]) > 1000) continue;
    const l = x[7][0][1]; if (l > 1 && !(l < cur)) continue;
    if (now - x[7][0][0] > 730 || x[7].some(h => h[1] >= 3)) continue;
    if (![...kinds].some(k => cat[j].has(k))) continue;
    const d = dist(e[4] / 1e5, e[5] / 1e5, x[4] / 1e5, x[5] / 1e5);
    if (d < 0.6) out.push([d, j]);
  }
  if (!out.length) return '';
  out.sort((a, b) => E[a[1]][7][0][1] - E[b[1]][7][0][1] || a[0] - b[0]);
  hlOff = true;
  const rows = out.slice(0, 4).map(([d, j]) => row(j, d)).join('');
  hlOff = false;
  return `<h3>${cur >= 3 ? 'Mieux notés' : 'Aussi très bien notés'} à moins de 600 m</h3><p class="small">Même type d'établissement, contrôle récent, jamais « à améliorer » ni « à corriger ».</p>` + rows;
}
const MEANING = ['',
  "Aucune non-conformité, ou seulement des non-conformités mineures. C'est le meilleur niveau.",
  "Quelques non-conformités sans danger : l'exploitant reçoit un courrier de rappel de la réglementation pour améliorer ses pratiques.",
  "L'exploitant a été mis en demeure de corriger des problèmes dans un délai fixé, puis un nouveau contrôle vérifie les corrections.",
  "Problèmes pouvant mettre en danger la santé des clients : l'administration a ordonné une fermeture, un retrait ou une suspension d'agrément (au moins le temps de corriger)."];
// one-glance reading of the history: trend, worst level ever, how many of each
function recordSummary(h) {
  if (h.length < 2) return '<p class="small sum1">Un seul contrôle connu pour cet établissement.</p>';
  const cur = h[0][1], prev = h[1][1], worst = Math.max(...h.map(x => x[1]));
  const n = [0, 0, 0, 0, 0]; for (const x of h) n[x[1]]++;
  const trend = cur < prev ? ['up', '↗ En amélioration', `mieux qu'au contrôle précédent (${LVs[prev].toLowerCase()})`]
    : cur > prev ? ['down', '↘ En baisse', `moins bien qu'au contrôle précédent (${LVs[prev].toLowerCase()})`]
    : ['flat', '→ Stable', 'même niveau qu\'au contrôle précédent'];
  const span = h[0][0] - h[h.length - 1][0], yr = Math.round(span / 365);
  const spanTxt = span < 45 ? 'quelques semaines' : span < 335 ? Math.round(span / 30.4) + ' mois' : yr <= 1 ? 'environ 1 an' : 'environ ' + yr + ' ans';
  const bars = [1, 2, 3, 4].filter(l => n[l]).map(l => `<span class="cnt" style="--c:${COL[l]}"><b>${n[l]}×</b> ${esc(LVs[l])}</span>`).join('');
  return `<div class="sum">
    <div class="trend ${trend[0]}"><b>${trend[1]}</b><span>${esc(trend[2])}</span></div>
    <div class="cnts">${bars}</div>
    <p class="small">${h.length} contrôles sur ${spanTxt}. ${worst >= 3 ? `Pire note eue : <b style="color:${COL[worst]}">${esc(LVs[worst])}</b> (${esc(fmtShort(h.find(x => x[1] === worst)[0]))}).` : 'Jamais noté « à améliorer » ni « à corriger ».'}</p>
  </div>`;
}
function detail(i) {
  const e = E[i]; if (!e) return route('');
  const k = keyOf(e);
  recent = [k, ...recent.filter(x => x !== k)].slice(0, 30); store.set('recent', recent);
  const h = e[7], cur = h[0];
  const labels = actLabels(e);
  const isFav = favs.includes(k);
  // group the timeline by year, newest first
  let lastY = null;
  const itemsY = h.map((x, j) => {
    const y = dayDate(x[0]).getUTCFullYear();
    const head = y !== lastY ? `<li class="yr">${y}</li>` : ''; lastY = y;
    return head;
  });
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
    return itemsY[j] + `<li style="--c:${COL[x[1]]}"><div class="dt">${esc(fmt(x[0]))}</div><div class="lv">${esc(LV[x[1]])}</div>${ac.length && labels.length > 1 ? `<div class="ac">${esc([...new Set(ac)].join(', '))}</div>` : ''}</li>` + gapTxt;
  }).join('');
  const summary = recordSummary(h);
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
    <details class="why"><summary>Que veut dire « ${esc(LV[cur[1]])} » ?</summary><p>${esc(MEANING[cur[1]])}</p></details>
    <div class="acts">${labels.map(s => `<span>${esc(s)}</span>`).join('')}</div>
    ${summary}
    <h3>Historique (${h.length} contrôle${h.length > 1 ? 's' : ''})</h3>
    ${h.length > 1 ? `<div class="strip" aria-hidden="true">${strip}</div>` : ''}
    <ul class="tl">${items}</ul>
    <div class="links">
      <button class="star" id="fav" aria-pressed="${isFav}">${isFav ? '★ En favori' : '☆ Ajouter aux favoris'}</button>
      <a href="https://www.google.com/maps/search/?api=1&query=${geo ? encodeURIComponent(geo) : qmap}" target="_blank" rel="noopener">Itinéraire</a>
      ${e[4] ? '<button class="star" id="onMap">Voir sur la carte</button>' : ''}
      <button class="star" id="share">Partager</button>
      ${e[6] ? `<a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e[6])}" target="_blank" rel="noopener">Fiche entreprise</a>` : ''}
    </div>
    <p id="shareMsg" class="small"></p>
    ${betterNearby(i)}
    <p class="small">${e[6] ? 'SIRET ' + esc(e[6]) + '. ' : ''}Source : contrôles officiels Alim'confiance (ministère de l'Agriculture).</p>`;
  if ($('#onMap')) $('#onMap').onclick = () => { focusI = i; location.hash = 'carte'; };
  $('#share').onclick = async () => {
    const txt = `${e[0]} (${addr}) : ${LV[cur[1]]} au contrôle sanitaire du ${fmt(cur[0])}${h.length > 1 ? `, ${h.length} contrôles connus` : ''}. Source : Alim'confiance.`;
    try { if (navigator.share) { await navigator.share({ title: e[0], text: txt, url: location.href }); return; } } catch (err) { if (err.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(txt + ' ' + location.href); $('#shareMsg').textContent = 'Copié : tu peux le coller dans un message.'; } catch (err) { $('#shareMsg').textContent = txt; }
  };
  $('#detail').querySelectorAll('.row').forEach(b => b.onclick = () => { location.hash = 'e' + b.dataset.i; });
  $('#fav').onclick = () => {
    favs = favs.includes(k) ? favs.filter(x => x !== k) : [k, ...favs]; store.set('favs', favs);
    const on = favs.includes(k); $('#fav').setAttribute('aria-pressed', on); $('#fav').textContent = on ? '★ En favori' : '☆ Ajouter aux favoris';
  };
}

// ---------- autocomplete (as you type) ----------
let acSel = -1, acAddr = [], acSeq = 0, CITIES = null, CITYW = null;
function buildCities() {
  const m = new Map();
  for (const e of E) { let c = m.get(e[3]); if (!c) m.set(e[3], c = { i: e[3], n: 0, la: 0, lo: 0, g: 0 }); c.n++; if (e[4]) { c.la += e[4]; c.lo += e[5]; c.g++; } }
  CITIES = [...m.values()].map(c => ({ name: coms[c.i], key: norm(coms[c.i]), n: c.n, ll: c.g ? [c.la / c.g / 1e5, c.lo / c.g / 1e5] : null })).sort((a, b) => b.n - a.n);
}
function acClose() { $('#ac').hidden = true; acSel = -1; }
// emphasize the part the user has not typed yet (Baymard)
function acHl(text, typed) {
  const t = String(text), q = norm(typed).split(' ').filter(Boolean);
  return t.split(/(\s+)/).map(p => { const n = norm(p); const hit = q.find(x => n.startsWith(x)); return hit ? `${esc(p.slice(0, hit.length))}<b>${esc(p.slice(hit.length))}</b>` : `<b>${esc(p)}</b>`; }).join('');
}
function acShow(html) {
  if (document.activeElement !== $('#q')) return;
  const hb = $('#top').getBoundingClientRect(), sb = $('#searchRow').getBoundingClientRect();
  $('#ac').style.top = (sb.bottom - hb.top + 6) + 'px';
  $('#ac').innerHTML = html; $('#ac').hidden = !html; acSel = -1;
}
function acEmpty() {
  const rs = store.get('searches', []).slice(0, 5);
  let h = '<div class="ah">Raccourcis</div><button class="ai" data-k="near"><span class="ic">◎</span><span>Autour de moi</span></button><button class="ai" data-k="nearbad"><span class="ic" style="background:#e0322b;color:#fff">!</span><span>Les mal notés près de moi</span></button>';
  if (rs.length) h += '<div class="ah">Recherches récentes</div>' + rs.map(q => `<button class="ai" data-k="q" data-v="${esc(q)}" data-fill="${esc(q)}"><span class="ic">↺</span><span>${esc(q)}</span></button>`).join('');
  acShow(h);
}
function acRender(raw, f, out, addrLike) {
  if (!CITIES) buildCities();
  const rest = norm(f.rest), items = [];
  // 1) cities (query is a place name)
  const cities = rest.length >= 2 ? CITIES.filter(c => c.key.startsWith(rest) || (rest.length >= 4 && c.key.split(' ').some(w => w.startsWith(rest)))).slice(0, 3) : [];
  for (const c of cities) items.push(`<button class="ai" data-k="q" data-v="${esc(c.name)}" data-fill="${esc(c.name)}"><span class="ic">⌂</span><span class="tx"><span>${acHl(c.name, rest)}</span><small>${c.n.toLocaleString('fr-FR')} établissements</small></span></button>`);
  // 2) scoped suggestions: "pitaya" in the cities where it is most present
  const qw = words(f.rest).filter(w => !STOP.has(w));
  if (!CITYW) { CITYW = new Set(); for (const c of CITIES) if (c.n >= 30) for (const w of c.key.split(' ')) if (w.length > 2 && !/\d/.test(w) && w !== 'arrondissement') CITYW.add(w); }
  if (out.length > 3 && !addrLike && !cities.length && !f.near && !qw.some(w => CITYW.has(w))) {
    const by = new Map(); for (const x of out.slice(0, 400)) { if (!x[2]) continue; const k = E[x[1]][3]; by.set(k, (by.get(k) || 0) + 1); }
    const top = [...by.entries()].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (top.length > 1) for (const [ci, n] of top) { const q = qw.join(' ') + ' ' + coms[ci]; items.push(`<button class="ai scope" data-k="q" data-v="${esc(q)}" data-fill="${esc(q)}"><span class="ic">⌕</span><span class="tx"><span>${esc(qw.join(' '))} <i>à ${esc(coms[ci])}</i></span><small>${n} résultat${n > 1 ? 's' : ''}</small></span></button>`); }
  }
  // 3) establishments
  for (const x of out.slice(0, 4)) {
    const e = E[x[1]], l = e[7][0][1];
    items.push(`<button class="ai" data-k="e" data-v="${x[1]}"><span class="ic" style="background:${COL[l]}"></span><span class="tx"><span>${acHl(e[0], rest)}</span><small>${esc(LVs[l])} · ${esc(coms[e[3]] || '')}</small></span></button>`);
  }
  let h = items.join('');
  if (out.length > 4) h += `<button class="ai all" data-k="q" data-v="${esc(raw)}"><span class="ic">⌕</span><span>Voir les ${out.length.toLocaleString('fr-FR')} résultats</span></button>`;
  acShow(h);
  // 4) addresses from the national address database, when online
  if (addrLike || /\b(rue|avenue|bd|boulevard|place|quai|chemin|route|cours|allee|impasse)\b/.test(norm(raw))) {
    const seq = ++acSeq;
    geocode(raw, here, 3).then(gs => {
      if (seq !== acSeq || !gs.length) return;
      acAddr = gs;
      const ah = '<div class="ah">Adresses</div>' + gs.map((g, j) => `<button class="ai" data-k="a" data-v="${j}"><span class="ic">📍</span><span class="tx"><span>${esc(g.label)}</span><small>Voir les établissements autour</small></span></button>`).join('');
      acShow(ah + h);
    });
  }
}

// ---------- routing ----------
function show(view) {
  for (const v of ['home', 'detail', 'about', 'map']) $('#' + v).hidden = v !== view;
  $('#back').hidden = view === 'home' || view === 'map';
  $('#searchRow').hidden = view !== 'home';
  $('#filters').hidden = view !== 'home' && view !== 'map';
  $('#mapBtn').hidden = view !== 'home'; $('#listBtn').hidden = view !== 'map';
  $('#colorMode').hidden = view !== 'map';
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
  window.HR = { focus: () => { const f = focusI; focusI = null; return f; }, rank, geocode, streetGuess, dist, words, colorMode: () => colorMode, anchor: () => ($('#anchor').hidden || mode !== 'search' ? null : anchor), E, coms, LV, LVs, COL, passes, fmt, fmtShort, esc, badge, todayN, here: () => here, setHere: h => { here = h; }, results: () => results, mode: () => mode };
  try {
    if (!window.L) { mapLoading = mapLoading || loadScript('lib/leaflet.js').then(() => loadScript('map.js')); await mapLoading; }
    window.HRmap.open();
  } catch (e) { $('#mapNote').textContent = 'La carte n\'a pas pu se charger. Recharge l\'appli une fois avec du réseau.'; }
}
$('#empty').onclick = ev => { const b = ev.target.closest('.rq'); if (b) { $('#q').value = b.dataset.q; search(); } };
$('#pills').onclick = ev => { const b = ev.target.closest('.pill-f'); if (b) { ignored.add(b.dataset.p); search(); } };
$('#sort').onchange = () => {
  sortBy = $('#sort').value;
  if (sortBy === 'dist' && !here) return locateThen(() => { rerun(); });
  rerun();
};
$('#chips').onclick = ev => { const b = ev.target.closest('.rq'); if (b) { $('#q').value = b.dataset.q; search(); } };
$('#list').onclick = ev => {
  const t = ev.target.closest('.tile');
  if (t) {
    const k = t.dataset.t;
    if (k === 'near') nearby(); else if (k === 'map') location.hash = 'carte';
    else { $('#q').value = k === 'bad' ? 'mal notés près de moi' : 'très bien notés près de moi'; search(); }
    return;
  }
  const q = ev.target.closest('.rq');
  if (q) { $('#q').value = q.textContent; search(); return; }
  const b = ev.target.closest('.row');
  if (b) { if (mode === 'search') remember($('#q').value); lastScroll = scrollY; location.hash = 'e' + b.dataset.i; }
};
$('#more').onclick = renderMore;
let tm; $('#q').oninput = () => { ignored.clear(); clearTimeout(tm); tm = setTimeout(search, 150); if (!$('#q').value) acEmpty(); };
$('#q').onkeydown = ev => {
  const items = [...document.querySelectorAll('#ac .ai')];
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault(); if (!items.length) return;
    acSel = (acSel + (ev.key === 'ArrowDown' ? 1 : -1) + items.length + 1) % (items.length + 1) - 1;
    items.forEach((x, j) => x.classList.toggle('on', j === acSel));
    if (acSel >= 0 && items[acSel].dataset.fill) $('#q').value = items[acSel].dataset.fill;
    return;
  }
  if (ev.key === 'Escape') { if (!$('#ac').hidden) { ev.preventDefault(); acClose(); } return; }
  if (ev.key === 'Enter') {
    if (acSel >= 0 && items[acSel]) { items[acSel].click(); return; }
    clearTimeout(tm); search(); remember($('#q').value); acClose(); $('#q').blur();
  }
};
$('#q').onfocus = () => { if (!E.length) return; if (!$('#q').value) acEmpty(); };
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#ac, #qwrap')) acClose(); });
addEventListener('scroll', () => { if (document.activeElement !== $('#q')) acClose(); }, { passive: true });
$('#ac').onclick = ev => {
  const b = ev.target.closest('.ai'); if (!b) return;
  const k = b.dataset.k, v = b.dataset.v;
  acClose();
  if (k === 'q') { $('#q').value = v; search(); remember(v); $('#q').blur(); }
  else if (k === 'e') { remember($('#q').value); lastScroll = scrollY; location.hash = 'e' + v; $('#q').blur(); }
  else if (k === 'near') { $('#q').blur(); nearby(); }
  else if (k === 'nearbad') { $('#q').value = 'mal notés près de moi'; search(); $('#q').blur(); }
  else if (k === 'a') { const a = acAddr[+v]; $('#q').blur(); mode = 'search'; showAround(a.ll, a.label, [], true); }
};
$('#near').onclick = () => { if (E.length) nearby(); };
const rerun = () => { if (!E.length) return; if (!$('#map').hidden && window.HRmap) return window.HRmap.refresh(); if (mode === 'near' && here) runNearby(); else if ($('#q').value) search(); else showHome(); };
$('#type').onchange = () => { typeFilter = $('#type').value; rerun(); };
$('#lvMode').onchange = () => { histMode = $('#lvMode').value === 'hist'; rerun(); };
$('#colorMode').onchange = () => { colorMode = $('#colorMode').value; if (window.HRmap) window.HRmap.refresh(); };
$('#qx').onclick = () => { $('#q').value = ''; $('#qx').hidden = true; $('#anchor').hidden = true; search(); $('#q').focus(); };
$('#anchorMap').onclick = () => { location.hash = 'carte'; };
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
