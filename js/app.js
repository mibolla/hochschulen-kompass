// Hochschulen-Kompass – static app. Reads precomputed JSON from data/ (built by tools/build_app.py).
// Principles: docs/prinzipien/*.md (D design, V visualisation, N nomenclature, M usage patterns, P provenance).
const $ = (s, el = document) => el.querySelector(s);
// minimum font size for chart text (V-05, 21.12.2026): chart SVGs scale with their card, so a 10-unit label in a 560-wide
// viewBox shows at ~7–9px. After every render and resize, text below CHART_MIN_PX on screen is raised to it. Maps,
// networks, schemas and icons keep their own label logic.
const CHART_MIN_PX = 11, CHART_SKIP = '.cmap, .cm-inset, .pm, .pp-map, .msvg, .tk-svg, .wx-svg, .hx-l, .pin, .pkc-ic, .sp-ic, .fbi, .fbi-c';
const chartFit = (svg) => {
  const vb = svg.viewBox?.baseVal, w = svg.getBoundingClientRect().width;
  if (!vb?.width || !w) return;
  const k = w / vb.width;
  svg.querySelectorAll('text').forEach((t) => {
    if (t._fs0 == null) { t.style.fontSize = ''; t._fs0 = parseFloat(getComputedStyle(t).fontSize) || 0; t.setAttribute('data-fs', ''); }
    t.style.fontSize = t._fs0 && t._fs0 * k < CHART_MIN_PX ? `${(CHART_MIN_PX / k).toFixed(2)}px` : '';
  });
};
const chartRO = new ResizeObserver((es) => es.forEach((e) => chartFit(e.target)));
const chartScan = (root) => root.querySelectorAll?.('svg[viewBox]').forEach((svg) => {
  if (svg.matches(CHART_SKIP) || !svg.querySelector('text:not([data-fs])')) return;
  if (!svg._fit) { svg._fit = 1; chartRO.observe(svg); }
  chartFit(svg);
});
// labels inside bar segments: shown only when they fit on one line (no «10 / %» wrapping); the tooltip keeps the value
const segFit = (root) => root.querySelectorAll?.('.hl-s i:not([data-fit])').forEach((i) => {
  i.setAttribute('data-fit', ''); if (!i.textContent || !i.clientWidth) return;
  const r = document.createRange(); r.selectNodeContents(i); if (r.getBoundingClientRect().width > i.clientWidth - 6) i.classList.add('seg-x'); });
let chartQ = 0;
new MutationObserver(() => { if (!chartQ) chartQ = requestAnimationFrame(() => { chartQ = 0; chartScan(document.body); segFit(document.body); }); })
  .observe(document.documentElement, { childList: true, subtree: true });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => (v == null || isNaN(v) ? '–' : Number(v).toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, "'"));
const pct = (v, d = 1) => (v == null || !isFinite(v) ? '–' : `${fmt(v * 100, d)} %`);
const chf = (v) => (v == null ? '–' : v >= 1e6 ? `CHF ${fmt(v / 1e6, 1)} Mio.` : `CHF ${fmt(v)}`);
const sy = (y) => `${y}/${String(y + 1).slice(2)}`; // study year label
const GRUND = ['diplom', 'bachelor', 'master'];
const STUFEN = { grund: { l: 'Bachelor, Master, Diplom', s: GRUND }, bachelor: { l: 'Bachelor', s: ['bachelor'] }, master: { l: 'Master', s: ['master'] }, wb: { l: 'Weiterbildung', s: ['weiterbildung'] } };

let META, STU, AR, FIN; const ARP = {};
const store = { get mine() { return ''; }, set mine(v) {} }; // «Meine FH» removed from the UI (header redesign); highlighting stays off
try { localStorage.removeItem('hk-mine'); } catch (e) { /* ignore */ }

// ---------- data access
const orgById = (id) => META.orgs.find((o) => o.id === id) || META.uh?.find((o) => o.id === id); // universities/ETH domain kept apart from META.orgs (ADR-016)
const isUH = (o) => o && ['UH', 'ETH-Bereich'].includes(o.typ);
const short = (id) => id.replace('org:', '');
const themeLabel = (t) => (META.themen.find((x) => x.id === t) || {}).label || t;
function series({ org = null, thema = null, stufen = GRUND, frauen = false } = {}) {
  const out = STU.jahre.map(() => 0), src = frauen ? STU.frauen : STU.werte;
  for (const [k, v] of Object.entries(src)) {
    const [o, t, s] = k.split('|');
    if ((org && o !== org) || (thema && t !== thema) || !stufen.includes(s)) continue;
    v.forEach((x, i) => (out[i] += x));
  }
  return out;
}
const lastYear = () => STU.jahre[STU.jahre.length - 1];
const yi = (y) => STU.jahre.indexOf(y);
const currentOrgs = () => META.orgs.filter((o) => !o.bis && o.id !== 'org:andere-fh' && series({ org: o.id, stufen: [...GRUND, 'weiterbildung'] }).at(-1) > 0)
  .sort((a, b) => series({ org: b.id }).at(-1) - series({ org: a.id }).at(-1));
// research organisations (CSEM, ADR-011) have their own page but are not counted as FH in overall project totals
const isResearch = (id) => orgById(id)?.typ === 'Forschung';
const arFH = () => Object.entries(AR.org).filter(([id]) => !isResearch(id)).map(([, v]) => v);
const pastOrgs = () => META.orgs.filter((o) => o.bis);

// ---------- tooltip + info dialog
const tip = $('#tip');
// keeps the tip inside the window: right edge, and above the pointer if it would leave the bottom
function showTip(html, e) { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - w - 8))}px`;
  tip.style.top = `${e.clientY + 14 + h > innerHeight - 8 ? Math.max(8, Math.min(e.clientY - h - 14, innerHeight - h - 8)) : e.clientY + 14}px`; }
// touch / click: tap shows the hover info, tap elsewhere or scrolling hides it
document.addEventListener('click', (e) => { const t = e.target.closest?.('[data-tip]'); if (t && !t.closest('.nw') && matchMedia('(hover: none)').matches) showTip(t.dataset.tip, e); else if (!t) tip.hidden = true; });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
document.addEventListener('mousemove', (e) => { const t = e.target.closest?.('[data-tip]'); if (t && !t.closest('.nw')) showTip(t.dataset.tip, e); else if (!e.target.closest?.('.hover-zone')) tip.hidden = true; });
function info(kz = [], src = []) {
  const k = kz.map((id) => META.kennzahlen[id]).filter(Boolean);
  const s = src.map((id) => META.quellen[id]).filter(Boolean);
  $('#info-body').innerHTML = `<h3 id="info-h">Woher stammen diese Zahlen?</h3>
  ${k.map((x, i) => `<p class="eyebrow" style="margin:12px 0 6px">${esc(kz[i])} · ${esc(x.name)}</p><dl>
     ${x.frage ? `<dt>Frage</dt><dd>${esc(x.frage)}</dd>` : ''}<dt>Berechnung</dt><dd>${esc(x.berechnung)}</dd>
     ${x.einschraenkungen ? `<dt>Grenzen</dt><dd>${esc(x.einschraenkungen)}</dd>` : ''}</dl>`).join('')}
  ${s.map((x) => `<p class="eyebrow" style="margin:14px 0 6px">Quelle</p><dl><dt>Quelle</dt><dd><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></dd>
     <dt>Herausgeber</dt><dd>${esc(x.herausgeber)}</dd><dt>Stand</dt><dd>${esc(x.stand)}</dd><dt>Abruf</dt><dd>${esc((x.abruf || '').slice(0, 10))}</dd>
     <dt>Nutzung</dt><dd>${esc(x.lizenz)}</dd></dl>`).join('')}
  <p class="small muted" style="margin-top:14px">Alle Quellen und Verarbeitungsschritte: <a href="#/daten" onclick="document.getElementById('info').close()">Daten &amp; Methodik</a></p>`;
  $('#info').showModal();
}
// close any dialog when clicking outside its box (the backdrop counts as the dialog element itself)
document.addEventListener('click', (e) => {
  const d = e.target.closest?.('dialog[open]'); if (!d || e.target !== d) return;
  const r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
});

// ---------- card with tools (table toggle, ⓘ) and source line (D-05, V-10, V-12)
function card(el, { title, sub = '', kz = [], src = [], srcline = '', draw, table }) {
  const c = document.createElement('article'); c.className = 'card';
  c.innerHTML = `<div class="card-h"><div><h2>${esc(title)}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>
    <div class="tools">${table ? '<button type="button" class="tb" aria-pressed="false">Tabelle</button>' : ''}<button type="button" class="i" aria-label="Herkunft und Berechnung">i</button></div></div>
    <div class="body"></div><div class="tblwrap" hidden></div><p class="srcline">${srcline} · <a href="#" class="ilink">ⓘ Methode</a></p>`;
  el.appendChild(c);
  const open = (e) => { e.preventDefault(); info(kz, src); };
  $('.i', c).onclick = open; $('.ilink', c).onclick = open;
  draw($('.body', c));
  if (table) {
    const tb = $('.tb', c), tw = $('.tblwrap', c);
    tb.onclick = () => { const on = tw.hidden; tw.hidden = !on; $('.body', c).hidden = on; tb.setAttribute('aria-pressed', on); tb.textContent = on ? 'Grafik' : 'Tabelle'; if (on && !tw.innerHTML) tw.innerHTML = table(); };
  }
  return c;
}
const tableHtml = (head, rows, meRow = () => false) => `<table class="tbl"><thead><tr>${head.map((h, i) => `<th class="${i ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr class="${meRow(r) ? 'me' : ''}">${r.map((v, i) => `<td class="${i ? 'r' : ''}">${typeof v === 'number' ? fmt(v) : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ---------- year switch: slim track with 5-year ticks, ‹ › steps, play; keyboard via native range (M-0x: same control everywhere)
function yearSwitch(el, years, cur, onChange, { label = sy } = {}) {
  let i = Math.max(0, years.indexOf(cur)), timer = null;
  const n = years.length - 1;
  el.innerHTML = `<div class="ysw" role="group" aria-label="Jahr wählen">
    <button type="button" class="ysw-b" data-d="-1" aria-label="Jahr zurück">‹</button>
    <output class="ysw-y"></output>
    <button type="button" class="ysw-b" data-d="1" aria-label="Jahr vor">›</button>
    <div class="ysw-t"><input type="range" min="0" max="${n}" step="1" value="${i}" aria-label="Jahr">
      <div class="ysw-ticks">${years.map((y, k) => (String(y).endsWith('0') || String(y).endsWith('5') || k === n ? `<span style="left:${(100 * k / n).toFixed(2)}%">${String(y).slice(0, 4)}</span>` : '')).join('')}</div></div>
    <button type="button" class="ysw-p" aria-label="Zeitraffer abspielen" title="Zeitraffer">▶</button></div>`;
  const r = $('input', el), out = $('.ysw-y', el), play = $('.ysw-p', el);
  const set = (k, fire = true) => { i = Math.max(0, Math.min(n, k)); r.value = i; out.textContent = label(years[i]); r.style.setProperty('--p', `${(100 * i / n).toFixed(2)}%`);
    el.querySelector('[data-d="-1"]').disabled = i === 0; el.querySelector('[data-d="1"]').disabled = i === n; if (fire) onChange(years[i]); };
  const stop = () => { clearInterval(timer); timer = null; play.textContent = '▶'; play.setAttribute('aria-label', 'Zeitraffer abspielen'); };
  r.oninput = () => { stop(); set(+r.value); };
  el.querySelectorAll('.ysw-b').forEach((b) => (b.onclick = () => { stop(); set(i + +b.dataset.d); }));
  play.onclick = () => { if (timer) return stop(); if (i === n) set(0); play.textContent = '❚❚'; play.setAttribute('aria-label', 'Zeitraffer anhalten');
    timer = setInterval(() => { if (i >= n || !el.isConnected) return stop(); set(i + 1); }, 650); };
  set(i, false);
}

// ---------- charts (SVG, one axis, thin marks, direct labels: V-02, V-08, V-09)
const NS = 'http://www.w3.org/2000/svg';
const step = (max, n = 4) => { const raw = (max || 1) / n, e = 10 ** Math.floor(Math.log10(raw)), f = raw / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
const ticksFor = (max, integer = false) => { let st = step(max); if (integer) st = Math.max(1, Math.round(st)); const top = Math.ceil(max / st) * st, t = []; for (let v = 0; v <= top + 1e-9; v += st) t.push(v); return t; };
const nice = (max) => { const e = 10 ** Math.floor(Math.log10(max || 1)), f = max / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
const widthOf = (el, d = 620) => Math.max(420, Math.min(1100, el.clientWidth || d));
const showYear = (i, n) => i % 5 === 0 || (i === n - 1 && (n - 1) % 5 > 2);
// ---------- Fachbereich icons: own line set, 24×24 grid, stroke 1.8, round joins, currentColor (one look for all 12 BFS Fachbereiche)
const FB_ICON = {
  'architektur-bau-planung': '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M9.5 21v-5.5h5V21"/>',
  'technik-it': '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
  'chemie-life-sciences': '<path d="M9 3h6M10 3v6.2L5.2 17.6A2.3 2.3 0 0 0 7.2 21h9.6a2.3 2.3 0 0 0 2-3.4L14 9.2V3"/><path d="M7.4 14.5h9.2"/>',
  'land-forstwirtschaft': '<path d="M12 21v-9"/><path d="M12 12c0-4.4 3.1-7.5 7.5-7.5 0 4.4-3.1 7.5-7.5 7.5z"/><path d="M12 15.5c0-3.3-2.5-5.8-6.2-5.8 0 3.3 2.5 5.8 6.2 5.8z"/>',
  'wirtschaft-dienstleistungen': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.2A2.2 2.2 0 0 1 10.7 3h2.6a2.2 2.2 0 0 1 2.2 2.2V7M3 13h18"/>',
  design: '<path d="M12 2.5 18 9l-6 12.5L6 9z"/><path d="M12 2.5v7"/><circle cx="12" cy="11.3" r="1.7"/>',
  sport: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5l3.2-3.2M10 2.5h4M12 2.5V6M18.5 6.5l1.5-1.5"/>',
  'musik-theater-kuenste': '<path d="M9 18V5.5L20 3.5v12.5"/><circle cx="6.2" cy="18" r="2.8"/><circle cx="17.2" cy="16" r="2.8"/>',
  'angewandte-linguistik': '<path d="M4 4h10a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H9l-4 3.2v-3.2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M18.5 8.5H20a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2h-1v3l-3.5-3H12"/>',
  'soziale-arbeit': '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20.5c0-3.5 2.8-6.3 6.2-6.3s6.2 2.8 6.2 6.3"/><circle cx="17.2" cy="9" r="2.5"/><path d="M16.4 14.3c2.8.1 4.8 2.6 4.8 5.6"/>',
  'angewandte-psychologie': '<path d="M15 21v-3h2.2a2 2 0 0 0 2-2v-2.6l1.6-.6-1.6-3.2A7.4 7.4 0 1 0 7.6 15.6V21"/><path d="M10.2 9.4a2.2 2.2 0 1 1 3 2c-.8.4-1.2.9-1.2 1.8"/>',
  gesundheit: '<path d="M12 20.5s-7.5-4.6-9.2-9.6A4.7 4.7 0 0 1 12 7.3a4.7 4.7 0 0 1 9.2 3.6c-1.7 5-9.2 9.6-9.2 9.6z"/><path d="M6.5 12.5h3l1.4-2.4 2.2 4.6 1.4-2.2h3"/>',
  lehrkraefteausbildung: '<path d="M2.5 5h6A3.5 3.5 0 0 1 12 8.5v12a2.7 2.7 0 0 0-2.7-2.7H2.5z"/><path d="M21.5 5h-6A3.5 3.5 0 0 0 12 8.5v12a2.7 2.7 0 0 1 2.7-2.7h6.8z"/>',
  'nicht-zuteilbar': '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
};
const ICON_ATTR = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
// project topics (Innosuisse areas / ARAMIS Bereiche): same line style as FB_ICON (V-09)
const TH_ICON_SVG = {
  gear: '<path d="M15 4.2a4.6 4.6 0 0 0-5.6 6L3.6 16a2.1 2.1 0 0 0 3 3l5.8-5.8a4.6 4.6 0 0 0 6-5.6l-2.8 2.8-2.6-.6-.6-2.6z"/>',
  atom: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)"/>',
  dna: '<path d="M7 2.5c0 6 10 7 10 13s-10 0-10 6M17 2.5c0 6-10 7-10 13s10 0 10 6"/><path d="M8.5 6h7M8.5 18h7M10 12h4"/>',
  mgmt: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20.5h8"/><path d="M6.5 12.5l3.2-3.2 2.6 2.2 4.7-4.5"/>',
  bolt: '<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>',
  nano: '<path d="M12 3.5l4.3 2.5v5L12 13.5 7.7 11V6z"/><path d="M7.7 11 3.4 13.5v5L7.7 21l4.3-2.5v-5M16.3 11l4.3 2.5v5L16.3 21 12 18.5"/>',
  globe: '<circle cx="12" cy="12" r="9.2"/><path d="M2.8 12h18.4M12 2.8c2.6 2.6 3.8 5.8 3.8 9.2s-1.2 6.6-3.8 9.2c-2.6-2.6-3.8-5.8-3.8-9.2s1.2-6.6 3.8-9.2z"/>',
  sun: '<circle cx="12" cy="9" r="3.4"/><path d="M12 2v1.6M5.5 4.5l1.1 1.1M18.5 4.5l-1.1 1.1M3 9h1.6M19.4 9H21"/><path d="M4 21l2-6h12l2 6zM9.3 15l-.7 6M14.7 15l.7 6M5 18h14"/>',
  thermo: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v8"/><path d="M17.5 5.5h3M17.5 9h3"/>',
  media: '<rect x="2.5" y="4.5" width="19" height="13" rx="2"/><path d="M10 8.5v5l4.3-2.5z"/><path d="M8 21h8"/>',
  road: '<path d="M8.5 3 4 21M15.5 3 20 21"/><path d="M12 4v2.5M12 10v3M12 16.5V20"/>',
};
const TH_ICON = { 'Ingenieurwissenschaften': 'gear', 'Engineering': 'gear', 'Enabling Sciences': 'atom', 'Life Sciences': 'dna', 'Sozialwissenschaften & Management': 'mgmt',
  'ICT': 'technik-it', 'SoftNet': 'technik-it', 'Energie & Umwelt': 'bolt', 'Nano & Mikro': 'nano', 'Pflanzenbau und pflanzliche Produkte': 'land-forstwirtschaft',
  'Obstbau, Weinbau und Gartenbau': 'land-forstwirtschaft', 'Agrarökologie': 'land-forstwirtschaft', 'COST-Aktionen': 'globe', 'Photovoltaik': 'sun', 'Wärmepumpen und Kältetechnik': 'thermo',
  'Medienforschung': 'media', 'Berufsbildungsforschung': 'lehrkraefteausbildung', 'ASTRA': 'road', 'VSS': 'road', 'SVI': 'road', 'ohne Angabe': 'nicht-zuteilbar', 'Andere': 'nicht-zuteilbar',
  'bereichsübergreifend': 'nicht-zuteilbar' };
const thIcon = (label, size = 18, cls = '') => { const k = TH_ICON[label], body = k && (TH_ICON_SVG[k] || FB_ICON[k]); return body ? `<svg class="fbi ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" ${ICON_ATTR} aria-hidden="true">${body}</svg>` : ''; };
// HTML icon (inline svg) and SVG-in-chart icon (nested svg at x,y)
const fbIcon = (id, size = 18, cls = '') => (FB_ICON[id] ? `<svg class="fbi ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" ${ICON_ATTR} aria-hidden="true">${FB_ICON[id]}</svg>` : '');
const fbIconSvg = (id, x, y, size = 18) => (FB_ICON[id] ? `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" ${ICON_ATTR} class="fbi-c">${FB_ICON[id]}</svg>` : '');

// signet (uniform 2:1 crop of the official logo) for an org id – inside SVG charts or as HTML
const signetSvg = (id, x, y, w = 40) => { const o = orgById(id); return o?.signet ? `<image href="${esc(o.signet.datei)}" x="${x}" y="${y}" width="${w}" height="${w / 2}" preserveAspectRatio="xMidYMid meet"><title>Signet ${esc(o.kurz)} (Ausschnitt des offiziellen Logos)</title></image>` : ''; };
// one row of a list of study offers in a side card: level and logo of the institution on the left, title and unit on the right (as in the project lists)
const anLi = (D, r, i, ext = '') => { const lg = signetImg(`org:${String(r.org).replace("org:", "")}`, 40); return `<li data-i="${i}" tabindex="0" role="button"><span class="an-l"><span class="an-st" style="background:${AN_COL[r.stufe] || '#c3cad1'}">${esc(r.stufe)}</span><span class="pd-f">${lg}</span></span><span><b>${esc(r.titel)}</b><small>${esc([lg ? '' : anKurz(r.org), D.deps[r.dep] ? D.deps[r.dep].replace(/^(Departement|Dipartimento|Département)\s+/, '') : '', r.ort, ext].filter(Boolean).join(' · '))}</small></span></li>`; };
const signetImg = (id, w = 40) => { const o = orgById(id); if (o?.signet) return `<img class="signet" src="${esc(o.signet.datei)}" width="${w}" height="${w / 2}" alt="" title="Signet ${esc(o.kurz)}">`;
  // universities: official logo (ADR-016), fitted into the same 2:1 box as the FH signets
  const u = META?.uni_logos?.[String(id).split(':').pop()]; return u ? `<img class="signet uni${u.hell ? ' hell' : ''}" src="${esc(u.datei)}" width="${w}" height="${w / 2}" alt="" title="${esc(u.name)}">` : ''; };
function barsH(el, items, { unit = '', valueFmt = fmt, maxV = 0, labelW = 120 } = {}) {
  const sig = items.some((d) => orgById(d.id)?.signet), ico = !sig && items.some((d) => FB_ICON[d.id]), sw = sig ? 48 : ico ? 26 : 0;
  // FH bars: logo only (larger), name in the hover; text label only where an org has no signet
  const SW = 60, mine = store.mine, max = Math.max(maxV, ...items.map((d) => d.value), 1), rowH = sig ? 34 : 26, lw = sig ? SW + 12 : labelW + sw, W = widthOf(el, 600), H = items.length * rowH + 4;
  const anyMe = items.some((d) => d.id === mine);
  el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Balkendiagramm">${items.map((d, i) => {
    const w = Math.max(1, (W - lw - 90) * d.value / max), y = i * rowH + 3, me = d.id === mine;
    const fill = anyMe ? (me ? 'var(--accent)' : 'var(--grey-mark)') : 'var(--brand)';
    return `<g data-tip="${esc(d.label)}: ${valueFmt(d.value)} ${esc(unit)}${d.extra ? ' · ' + esc(d.extra) : ''}" ${d.href ? `onclick="location.hash='${d.href}'" style="cursor:pointer"` : ''}>
      <rect x="0" y="${y - 2}" width="${W}" height="${rowH}" fill="transparent"/>
      ${sig ? (orgById(d.id)?.signet ? signetSvg(d.id, 0, y, SW) : `<text x="${lw - 8}" y="${y + 18}" text-anchor="end" class="lb">${esc(d.label)}</text>`)
        : `<text x="${lw - 8 - sw}" y="${y + 14}" text-anchor="end" class="${me ? 'lbm' : 'lb'}">${esc(d.label)}</text>${ico ? fbIconSvg(d.id, lw - sw, y + 1, 18) : ''}`}
      <rect x="${lw}" y="${y + (sig ? 7 : 3)}" width="${w}" height="${sig ? 16 : rowH - 10}" rx="3" fill="${fill}"/>
      <text x="${lw + w + 6}" y="${y + (sig ? 19 : 14)}" class="${me ? 'lbm' : 'lb'} num">${valueFmt(d.value)}</text></g>`;
  }).join('')}</svg>`;
}
function line(el, years, ser, { unit = '', valueFmt = fmt, height = 230 } = {}) {
  // ser: [{label, values, color, strong}] – values may contain null (gap, V-11)
  const W = widthOf(el), H = height, pl = 52, pr = 110, pt = 14, pb = 26;
  const all = ser.flatMap((s) => s.values).filter((v) => v != null), ticks = ticksFor(Math.max(...all, 1e-9)), ymax = ticks.at(-1);
  const X = (i) => pl + (W - pl - pr) * i / Math.max(1, years.length - 1), Y = (v) => pt + (H - pt - pb) * (1 - v / ymax);
  const path = (vals) => vals.map((v, i) => (v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).reduce((acc, p) => { if (!p) acc.push([]); else acc[acc.length - 1].push(p); return acc; }, [[]]).filter((a) => a.length).map((a) => `M${a.join('L')}`).join('');
  const lastIdx = (vals) => { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] != null) return i; return -1; };
  el.innerHTML = `<svg class="chart hover-zone" viewBox="0 0 ${W} ${H}" role="img" aria-label="Liniendiagramm">
    ${ticks.map((t) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">${valueFmt(t)}</text>`).join('')}
    ${years.map((y, i) => (showYear(i, years.length) ? `<text class="ax" x="${X(i)}" y="${H - 6}" text-anchor="middle">${y}</text>` : '')).join('')}
    ${ser.map((s) => `<path d="${path(s.values)}" fill="none" stroke="${s.color}" stroke-width="${s.strong ? 2.5 : 2}" ${s.dash ? 'stroke-dasharray="4 4"' : ''}/>`).join('')}
    ${ser.map((s) => { const i = lastIdx(s.values); return i < 0 ? '' : `<circle cx="${X(i)}" cy="${Y(s.values[i])}" r="3" fill="${s.color}"/><text x="${X(i) + 6}" y="${Y(s.values[i]) + 4}" class="${s.strong ? 'lbm' : 'lb'}">${esc(s.label)}</text>`; }).join('')}
    <line class="xh" x1="0" x2="0" y1="${pt}" y2="${H - pb}" stroke="var(--ink)" stroke-opacity=".25" visibility="hidden"/>
    <rect class="hz" x="${pl}" y="${pt}" width="${W - pl - pr}" height="${H - pt - pb}" fill="transparent"/></svg>`;
  const svg = $('svg', el), xh = $('.xh', svg);
  $('.hz', svg).addEventListener('mousemove', (e) => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, i = Math.max(0, Math.min(years.length - 1, Math.round((x - pl) / (W - pl - pr) * (years.length - 1))));
    xh.setAttribute('x1', X(i)); xh.setAttribute('x2', X(i)); xh.setAttribute('visibility', 'visible');
    showTip(`<b>${years[i]}</b><br>${ser.map((s) => `${esc(s.label)}: ${s.values[i] == null ? '–' : valueFmt(s.values[i])} ${esc(unit)}`).join('<br>')}`, e);
  });
  $('.hz', svg).addEventListener('mouseleave', () => { xh.setAttribute('visibility', 'hidden'); tip.hidden = true; });
}
function cols(el, years, vals, { unit = '', valueFmt = fmt, axisFmt = valueFmt, hatchFrom = null, integer = true } = {}) {
  const ticks = ticksFor(Math.max(...vals, 1), integer), W = widthOf(el), H = 220, pl = 52, pr = 10, pt = 10, pb = 24, max = ticks.at(-1), bw = (W - pl - pr) / years.length;
  const Y = (v) => pt + (H - pt - pb) * (1 - v / max);
  el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Säulendiagramm">
    <defs><pattern id="hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#cfe0ee"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--brand)" stroke-width="2.5"/></pattern></defs>
    ${ticks.map((t) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="${pl - 6}" y="${Y(t) + 4}" text-anchor="end">${axisFmt(t)}</text>`).join('')}
    ${vals.map((v, i) => `<g data-tip="${years[i]}: ${valueFmt(v)} ${esc(unit)}${hatchFrom && years[i] >= hatchFrom ? ' · untererfasst' : ''}"><rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>
      <rect x="${pl + i * bw + 1}" y="${Y(v)}" width="${bw - 2}" height="${Math.max(0, H - pb - Y(v))}" rx="2" fill="${hatchFrom && years[i] >= hatchFrom ? 'url(#hatch)' : 'var(--brand)'}"/></g>`).join('')}
    ${years.map((y, i) => (showYear(i, years.length) ? `<text class="ax" x="${pl + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${y}</text>` : '')).join('')}</svg>`;
}
function spark(vals, color = 'var(--brand)') {
  const W = 120, H = 30, max = Math.max(...vals, 1), first = vals.findIndex((v) => v > 0);
  const pts = vals.map((v, i) => (i < first ? null : `${(W * i / (vals.length - 1)).toFixed(1)},${(H - 2 - (H - 4) * v / max).toFixed(1)}`)).filter(Boolean).join(' ');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8"/></svg>`;
}

// ---------- logo (ADR-005: official logo, unchanged, identification only, with source) – fallback: short-name badge
const logo = (o, big = false) => (o.logo
  ? `<div class="logo ${big ? 'big' : ''} ${o.logo.teile?.length ? 'multi' : ''} ${o.logo.hintergrund === 'dunkel' ? 'dunkel' : ''}" role="img" aria-label="Logo ${esc(o.kurz)}">${[o.logo.datei, ...(o.logo.teile || [])].map((f) => `<img src="${esc(f)}" alt="" loading="lazy">`).join('')}</div>`
  : `<div class="badge">${esc(o.kurz)}</div>`);
const logoSrc = (o) => (o.logo ? `<p class="logosrc">Logo: <a href="${esc(o.logo.quelle)}" target="_blank" rel="noopener">${esc(o.kurz)}</a>, abgerufen ${esc(o.logo.abruf.split('-').reverse().join('.'))} · Marke der Hochschule, nur zur Identifikation</p>` : '');

// ---------- revenue by activity (K-FIN-04, BFS SHIS-FIN)
const FIN_SRC = 'Quelle: <a href="https://statistik.admin.ch/de/asset/36998501" target="_blank" rel="noopener">BFS, SHIS-FIN – Betriebserlöse nach Fachbereich, Leistung, Geldgeber und Hochschule</a> · alle Geldgeber · öffentliche FH';
const finVal = (org, thema, lei, y) => { const k = FIN.jahre.indexOf(y), v = FIN.werte[`${org}|${thema}|${lei}`]; return k < 0 || !v ? 0 : v[k]; };
const mio = (v, d = 1) => `${fmt(v / 1e6, d)} Mio.`;
// amount with rounding proportional to its size: 3 significant digits below 1 Mio. (15'000, 379'000), 1 decimal in Mio. above
const chfR = (v) => { if (!v) return '–'; if (v >= 1e6) return `CHF ${fmt(v / 1e6, v >= 1e8 ? 0 : 1)} Mio.`; const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 2)); return `CHF ${fmt(Math.round(v / p) * p)}`; };
const LCOL = { lehre: '#1f5fa8', forschung: '#e8701a', weiterbildung: '#2f8a57', dienstleistung: '#8a63c7' };
function leistTip(r, rows, leistungen, ctx = '') {
  const all = rows.reduce((a, x) => a + x.total, 0), avg = Object.fromEntries(leistungen.map((l) => [l.id, all ? rows.reduce((a, x) => a + x[l.id], 0) / all : 0]));
  const seg = leistungen.map((l) => { const p = r.total ? r[l.id] / r.total : 0; return p > 0 ? `<i style="width:${(100 * p).toFixed(2)}%;background:${LCOL[l.id]}">${p >= 0.12 ? pct(p, 0) : ''}</i>` : ''; }).join('');
  const lines = leistungen.map((l) => { const p = r.total ? r[l.id] / r.total : 0, d = p - avg[l.id];
    return `<div class="lt-r"><span class="lt-n"><i style="background:${LCOL[l.id]}"></i>${esc(l.label)}</span><b>${r[l.id] ? mio(r[l.id]) : '–'}</b>
      <div class="lt-b"><i style="width:${(100 * p).toFixed(1)}%;background:${LCOL[l.id]}"></i><u style="left:${(100 * avg[l.id]).toFixed(1)}%" title="Durchschnitt aller FH"></u></div>
      <em>${pct(p, 0)}</em><small class="${Math.abs(d) < 0.02 ? '' : d > 0 ? 'up' : 'dn'}">${Math.abs(d) < 0.005 ? '±0' : (d > 0 ? '+' : '−') + Math.abs(100 * d).toFixed(0)} Pp.</small></div>`; }).join('');
  return `<div class="ttv lt"><div class="lt-h">${signetImg(r.id, 52)}<div><b>${esc(orgById(r.id)?.name || r.label)}</b><span>${esc(ctx)}</span></div><div class="lt-tot"><b>${mio(r.total)}</b><span>CHF total</span></div></div>
    <div class="tv-t">Verteilung auf die vier Leistungen</div><div class="lt-stack">${seg}</div>
    <div class="lt-hd"><span></span><span>CHF</span><span>Anteil <u class="lt-k"></u> Ø aller FH</span><span></span><span>vs. Ø</span></div>${lines}</div>`;
}
function smallMultiples(el, rows, leistungen, ctx = '') {
  // one panel per activity, same FH order in every panel (by total), own scale per panel; values written next to each bar (V-09)
  const mine = store.mine, anyMe = rows.some((r) => r.id === mine), rowH = 22, lw = 50, W = 260, H = rows.length * rowH + 4;
  const tips = rows.map((r) => leistTip(r, rows, leistungen, ctx));
  el.innerHTML = `<div class="sm4">${leistungen.map((l) => {
    const max = Math.max(...rows.map((r) => r[l.id]), 1), tot = rows.reduce((a, r) => a + r[l.id], 0);
    return `<div class="sm"><h4><i class="lt-dot" style="background:${LCOL[l.id]}"></i>${esc(l.label)}</h4><p class="smv">${mio(tot)} CHF</p><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(l.label)} nach Hochschule">${rows.map((r, i) => {
      const w = Math.max(r[l.id] > 0 ? 1 : 0, (W - lw - 54) * r[l.id] / max), y = i * rowH + 2, me = r.id === mine;
      const fill = anyMe ? (me ? 'var(--accent)' : 'var(--grey-mark)') : LCOL[l.id];
      return `<g class="sm-r" data-r="${i}" data-tip="${esc(tips[i])}">
        <rect class="sm-bg" x="0" y="${y}" width="${W}" height="${rowH}" rx="4" fill="transparent"/>${orgById(r.id)?.signet ? signetSvg(r.id, 4, y + 2, 36) : `<text x="${lw - 6}" y="${y + 14}" text-anchor="end" class="${me ? 'lbm' : 'lb'}">${esc(r.label)}</text>`}${me ? `<rect x="1" y="${y + 1}" width="${lw - 8}" height="${rowH - 3}" rx="3" fill="none" stroke="var(--accent)" stroke-width="1.5"/>` : ''}
        <rect x="${lw}" y="${y + 4}" width="${w}" height="${rowH - 9}" rx="2" fill="${fill}"/>
        <text x="${lw + w + 4}" y="${y + 14}" class="${me ? 'lbm' : 'lb'} num">${r[l.id] ? fmt(r[l.id] / 1e6, 1) : '–'}</text></g>`; }).join('')}</svg></div>`; }).join('')}</div>
    <p class="small muted" style="margin-top:6px">Werte in Mio. CHF. Jede Spalte hat ihren eigenen Massstab – Längen nur innerhalb einer Spalte vergleichen. Maus über eine Hochschule: Verteilung auf die vier Leistungen.</p>`;
  el.querySelectorAll('.sm-r').forEach((g) => { g.onmouseenter = () => el.querySelectorAll(`.sm-r[data-r="${g.dataset.r}"]`).forEach((x) => x.classList.add('hl')); g.onmouseleave = () => el.querySelectorAll('.sm-r.hl').forEach((x) => x.classList.remove('hl')); });
}

// ---------- pages
const main = $('#main');
// stories that belong to a data page: every story names the page with its data («go»), so the link back needs no list of its own
let STS = null, stsP = null;
const stDazu = () => { const p = location.hash.replace(/^#\//, '').split('/'), S = p[1] ? [] : (STS || []).filter((s) => s.p === p[0]);
  return S.length ? `<small>${S.length > 1 ? 'Stories' : 'Story'} dazu</small>${S.map((s) => `<a href="#/stories/${s.id}">${esc(s.kurz)}</a>`).join('')}` : ''; };
const band = (crumbs, eyebrow, title, lead = '') => `<div class="band"><div class="wrap band-g"><div class="band-t"><p class="crumbs"><span>${crumbs.replace('<a href="#/">Start</a>', '$& › <a href="#/erkunden">Daten erkunden</a>')}</span><span class="band-chip">${eyebrow}</span><span class="band-st">${stDazu()}</span></p><h1>${title}</h1></div>${lead ? `<p class="lead">${lead}</p>` : ''}</div></div>`;
const STU_SRC = `Quelle: <a href="${'https://opendata.swiss/de/dataset/studierende-an-den-fachhochschulen-ohne-ph-nach-jahr-fachbereich-studienstufe-geschlecht-und-ho3'}" target="_blank" rel="noopener">BFS, SHIS-studex</a> · FH ohne PH · Stand BFS 24.03.2026`;
const AR_SRC = 'Quelle: <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS – www.aramis.admin.ch</a> · FH-Zuordnung über Kontaktadresse';

// sections moved from the start page to their pages (start page stays lean): growth race → Hochschulen, treemap → Fachbereiche, revenues → Finanzierung
const secRace = (y) => `
    <section class="hsec hsec-in"><div class="hsec-h"><div><h2>Wie die Fachhochschulen gewachsen sind</h2><p>Studierende im Grundstudium je Hochschule, Wintersemester 2000/01 bis ${sy(y)}. Bis 2022 weist das BFS die Zürcher (ZFH) und Ostschweizer (FHO) Fachhochschulen als Verbund aus.</p></div><div id="rsw" class="ysw-host"></div></div>
      <div class="card hrace"><div id="race" class="race"></div><p class="srcline">${STU_SRC} · Grundstudium</p></div></section>
`;
const secTree = (y) => `
    <section class="hsec hsec-in"><div class="hsec-h"><div><h2>Zwölf Fachbereiche – ein Blick</h2><p>Fläche = Studierende ${sy(y)}. Farbe = Wachstum der letzten zehn Jahre. Klick öffnet das Barometer.</p></div>
      <div class="hleg"><span class="sw2" style="background:#c9d7e6"></span>schrumpfend/stabil <span class="sw2" style="background:#1f5fa8"></span>stark wachsend</div></div>
      <div class="card"><div id="tmap" class="tmap"></div><p class="srcline">${STU_SRC} · Grundstudium</p></div></section>
`;
const secLeist = () => `
    <section class="hsec hsec-in"><div class="hsec-h"><div><h2>Wofür die Fachhochschulen Geld erhalten – und wer zahlt</h2><p>Betriebserlöse ${FIN.jahre.at(-1)}, alle Fachbereiche. Links nach Leistung, rechts nach Geldgeber – dasselbe Geld aus zwei Blickwinkeln, Balkenlänge = Total der Hochschule. Maus über einen Balken zeigt die Verteilung.</p></div></div>
      <div class="card"><div id="hlei" class="hlei"></div><p class="srcline">${FIN_SRC} · Finanzierungsquellen: <a href="https://disseminate.stats.swiss/rest/data/CH1.HSFIN,DF_HSFIN_FH_FINZQUELLE,1.0.0/all?startPeriod=2000&dimensionAtObservation=AllDimensions" target="_blank" rel="noopener">BFS, Finanzen der FH nach Finanzierungsquelle</a> (K-FIN-05) · ohne HWZ, Kalaidos FH, SBS, CRCS (nicht in der Finanzstatistik) · <a href="#/themen">nach Fachbereich →</a></p></div></section>
`;

// ---------- start page (UC-EI-01, ADR-031, ADR-034): one sentence, one search, three ways in – read, explore, compile.
// Every way has a picture, one sentence, a button and three direct entries (EIN3 below; the stories change with the calendar).
const E3 = {
  stories: `<g class="e3-a"><rect x="24" y="22" width="92" height="30" rx="6" opacity=".95"/><rect x="24" y="60" width="92" height="30" rx="6" opacity=".45"/><rect x="24" y="98" width="92" height="30" rx="6" opacity=".22"/></g><rect x="132" y="22" width="164" height="106" rx="9" opacity=".16"/><g class="e3-b">${[0, 1, 2, 3, 4, 5].map((i) => `<g opacity="${i < 4 ? 1 : 0.4}" style="--i:${i}"><circle cx="${154 + i * 24}" cy="58" r="7"/><path d="M${145 + i * 24} 98V80a9 9 0 0 1 18 0v18z"/></g>`).join('')}</g><path d="m62 136 8 7 8-7" class="ln"/>`,
  daten: `<rect x="24" y="20" width="84" height="50" rx="7" opacity=".18"/><rect x="24" y="78" width="84" height="50" rx="7" opacity=".18"/><rect x="118" y="20" width="178" height="108" rx="9" opacity=".18"/><path d="M36 58V46M50 58V34M64 58V40M78 58V30M92 58V44" class="ln w"/><path d="m34 116 20-12 16 6 26-20" class="ln"/><path d="M206 74 158 46M206 74l54-32M206 74l-42 34M206 74l50 32" class="ln d"/><circle cx="158" cy="46" r="9" opacity=".6"/><circle cx="260" cy="42" r="12" opacity=".6"/><circle cx="164" cy="108" r="11" opacity=".6"/><circle cx="256" cy="106" r="8" opacity=".6"/><circle cx="206" cy="74" r="17" class="e3-p"/><path d="m212 78 6 24 6-9 11-2z" class="z"/>`,
  bericht: `<g class="e3-w"><rect x="24" y="26" width="26" height="22" rx="5"/><rect x="58" y="26" width="26" height="22" rx="5" opacity=".35"/><rect x="24" y="56" width="26" height="22" rx="5" opacity=".35"/><rect x="58" y="56" width="26" height="22" rx="5"/><rect x="24" y="86" width="26" height="22" rx="5"/><rect x="58" y="86" width="26" height="22" rx="5" opacity=".35"/></g><path d="M98 68h26M116 60l9 8-9 8" class="ln"/><g class="e3-s"><rect x="146" y="14" width="104" height="122" rx="6"/><g class="in"><rect x="158" y="26" width="14" height="14" rx="3"/><path d="M180 30h46M180 38h28" class="t"/><path d="M160 74V62M172 74V54M184 74V59M196 74V50" class="b"/><circle cx="226" cy="62" r="10" class="r"/><path d="m158 104 18-10 16 5 22-14 22-5" class="c"/><path d="M158 118h78M158 126h52" class="t"/></g></g><path d="M276 84v28M266 103l10 10 10-10M264 124h24" class="ln"/>`,
};
function pageHome() {
  const row = (d, h, v, t, k = '') => `<li><a href="${h}" data-d="${d}"><i>${v}</i><span>${k ? `<small>${k}</small>` : ''}${t}</span></a></li>`, nic = (id) => NAV.find((n) => n.id === id).ic;
  const tile = (id, c, h, l, t, go, li) => `<section class="e3" style="--c:${c}"><a class="e3-k" href="${h}" data-d="${id}"><svg viewBox="0 0 320 150" fill="#fff" aria-hidden="true">${E3[id]}</svg><b>${l}</b><span>${t}</span><em>${go}</em></a><ul id="e3-${id}">${li}</ul></section>`;
  main.innerHTML = `<section class="ein"><div class="wrap">
      <h1>Die Schweizer Hochschulen in offenen Daten</h1>
      <p class="ein-l">Mit Schwerpunkt Fachhochschulen. <b>Jede Zahl mit Quelle. Kein Ranking.</b></p>
      <div class="search ein-s" id="ein-s"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg>
        <input id="q" type="search" placeholder="Hochschule, Thema, Firma …" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="res" aria-autocomplete="list" aria-label="Suche Startseite"><div class="results" id="res" role="listbox" aria-label="Treffer" hidden></div></div>
      <p class="ein-b"><span>Zum Beispiel </span>${['Künstliche Intelligenz', 'Roche', 'CAS Data'].map((x) => `<button type="button" data-q="${x}">${x}</button>`).join('')}</p>
    </div></section>
    <div class="wrap ein-3">
      ${tile('stories', '#8a3b8f', '#/stories', 'Stories', 'Lesen, was in den Daten steckt. Einfach scrollen, die Grafik läuft mit.', 'Stories lesen', '')}
      ${tile('daten', '#1f5fa8', '#/erkunden', 'Daten erkunden', 'Selbst suchen, filtern und vergleichen. Ein Klick öffnet die Details.', 'Bereiche ansehen',
    row('nachschlagen', '#/finanzierung~hlei', nic('finanzierung'), 'Wer bezahlt die Fachhochschulen?', 'Nachschlagen') + row('vergleichen', '#/themenkarte~tk-p', nic('hochschulen'), 'Wer ist worin spezialisiert?', 'Vergleichen') + row('verbinden', '#/partner~pa-l', nic('partner'), 'Welche Firmen forschen mit?', 'Verbinden'))}
      ${tile('bericht', '#0f5e57', '#/bericht', 'Bericht erstellen', 'Hochschule oder Thema wählen. Der Bericht entsteht sofort, auch zum Herunterladen.', 'Bericht zusammenstellen',
    row('bericht_fh', '#/bericht/fh/hslu', signetImg('org:hslu', 44) || nic('hochschulen'), 'Hochschule Luzern', 'Eine Hochschule') + row('bericht_thema', '#/bericht/thema/ko-pflege', nic('themenkarte'), 'Pflege', 'Ein Thema') + row('bericht_vergleich', '#/bericht/fh/zhaw/lang/alle/-/fhnw', signetImg('org:zhaw', 44) || nic('hochschulen'), 'ZHAW und FHNW', 'Ein Vergleich'))}
    </div>`;
  main.querySelector('.ein-3').addEventListener('click', (e) => { const a = e.target.closest('a[data-d]'); if (a) window.HKT?.tuer(a.dataset.d); });
  document.querySelectorAll('.ein-b button').forEach((b) => { b.onclick = () => { const q = $('#q'); q.value = b.dataset.q; q.focus(); q.dispatchEvent(new Event('input', { bubbles: true })); }; });
  wireSearch();
  // three stories, a new trio every month
  fetch('data/stories_start.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((D) => { const ul = $('#e3-stories'); if (!D || !ul) return;
    const n = D.stories.length, d = new Date(), k = (d.getFullYear() * 12 + d.getMonth()) % n;
    ul.innerHTML = [0, 1, 2].map((i) => D.stories[(k + i) % n]).map((s) => row('story', `#/stories/${s.id}`, `<b>${esc(s.big)}</b>`, esc(s.kurz), esc(HKStories.GR[s.g][0]))).join(''); });
}

// ---------- stories (UC-OE-01, ADR-030): module js/stories.js, data from tools/build_stories.py; stOff stops the mounted page
let stOff = null, stPage = null, STO = null;
async function pageStories(a) {
  main.innerHTML = '<div class="wrap home-st st-lay"><nav class="svert" id="svert" aria-label="Alle Stories"></nav><div id="st-root"><div class="loading"><span class="spinner" aria-hidden="true"></span><p>Stories werden geladen …</p></div></div></div>';
  STO ??= await fetch('data/stories.json').then((r) => (r.ok ? r.json() : null)).catch(() => null); const box = $('#st-root');
  if (!box?.isConnected || stPage) return; if (!STO || !window.HKStories) { box.innerHTML = '<p>Die Stories konnten nicht geladen werden. Bitte laden Sie die Seite neu.</p>'; return; }
  const k = HKStories.index(STO, location.hash.split('/')[2]); box.innerHTML = '';
  stPage = HKStories.page(box, STO, { start: k, icon: (h) => NAV.find((n) => n.id === h.slice(2).split(/[/~]/)[0])?.ic || '', onPick: (i, id) => { if (location.hash === `#/stories/${id}`) stPage.jump(i); else location.hash = `#/stories/${id}`; },
    onStep: (i, s, id, nur) => { snav(STO.stories[i].g, i, s); if (!nur) window.HKT?.story(id, s + 1); }, onTop: (g) => snav(g) });
  if (!$('#svert').innerHTML) snav('');
  if (HKStories.SL[a]) stPage.gruppe(a);
  stOff = () => { stPage?.stop(); stPage = null; };
}

// header row 2 in the area «Stories»: the four categories, and on the right the story that is open; follows the scrolling
// wide screens: the same as a vertical list beside the stories (#svert), the open story with its headline and its steps
function sVert(g, i, st) {
  const S = STO.stories, el = $('#svert'), GR = HKStories.GR; if (!el) return;
  if (!el.innerHTML) el.innerHTML = `<a href="#/stories" class="sv-all">Alle Stories</a>${Object.entries(HKStories.SL).map(([sl, k]) => `<section data-g="${k}" style="--c:${GR[k][1]}"><a href="#/stories/${sl}" class="sv-g"><i></i>${GR[k][0]}</a><ol>${S.map((s, n) => (s.g === k ? `<li data-i="${n}"><a href="#/stories/${s.id}"><b>${esc(s.kurz)}</b><span class="sv-t"><span>${esc(s.titel)}<em>${s.s.map(() => '<u></u>').join('')}</em></span></span></a></li>` : '')).join('')}</ol></section>`).join('')}`;
  el.querySelector('.sv-all').classList.toggle('on', !g);
  el.querySelectorAll('section').forEach((x) => x.classList.toggle('on', x.dataset.g === g));
  el.querySelectorAll('li').forEach((x) => { const on = +x.dataset.i === i; x.classList.toggle('on', on); if (on) { x.querySelector('a').setAttribute('aria-current', 'true'); x.querySelectorAll('u').forEach((u, k) => u.classList.toggle('on', k <= st)); if (el.scrollHeight > el.clientHeight) el.scrollTo({ top: x.offsetTop - el.clientHeight / 2 }); } else x.querySelector('a').removeAttribute('aria-current'); });
}
function snav(g, i, st) {
  const S = STO?.stories, el = $('#snav'); if (!S) return; sVert(g, i, st ?? 0); const GR = HKStories.GR, key = `${g}|${i ?? ''}`; if (el.dataset.k === key) return; el.dataset.k = key;
  el.innerHTML = `<a href="#/stories" class="${g ? '' : 'on'}">Alle Stories</a>${Object.entries(HKStories.SL).map(([sl, k]) => `<a href="#/stories/${sl}" class="${k === g ? 'on' : ''}" style="--c:${GR[k][1]}"><i></i>${GR[k][0]} <small>${S.filter((s) => s.g === k).length}</small></a>`).join('')}${i != null ? `<span class="sn-now"><small>Story ${i + 1} von ${S.length}</small> ${esc(S[i].kurz)}</span>` : ''}`;
}

// overview of the area «Daten erkunden»: the pages in their four groups, and how one moves between page, side panel and selection
const ERK = [['Hochschulen und Menschen', { hochschulen: 'Wie gross sind sie, wie wachsen sie?', organisation: 'Welche Einheit ist wofür zuständig?', personen: 'Wer arbeitet wo und woran?', regionen: 'Wie regional ist jede Fachhochschule?' }],
  ['Studium und Nachwuchs', { themen: 'Was unterscheidet die zwölf?', portfolio: 'Passen Lehre, Forschung und Arbeitsmarkt zusammen?', angebote: 'Was kann man wo lernen?', nachwuchs: 'Wer studiert morgen an einer FH?' }],
  ['Forschung und Partner', { themenkarte: 'Woran arbeiten die Hochschulen?', projekte: 'Was wird erforscht, wer fördert es?', partner: 'Wer forscht mit den Hochschulen?' }],
  ['Finanzierung und Ziele', { finanzierung: 'Woher kommt das Geld, wofür?', strategien: 'Was planen Bund und Hochschulen?' }]];
// one picture per area, drawn from the data of that area: [caption, svg or html]; viewBox 260 × 124
const ERKV = {
  async portfolio(c) { const P = await navJ('data/portfolio.json'); if (!P) return null; const n = P.jahre.length - 1, A = P.alle, B = [...P.fb].sort((a, b) => A.stu[b][n] - A.stu[a][n]).slice(0, 7), D = ['stu', 'wb', 'fo'], T = D.map((d) => P.fb.reduce((s, b) => s + A[d][b][n], 0));
    return ['Lehre, Weiterbildung, Forschung je Fachbereich', svgE(D.map((d, k) => `<text x="${44 + k * 86}" y="120" text-anchor="middle">${['Lehre', 'Weiterb.', 'Forschung'][k]}</text>`).join('') + B.map((b, y) => D.map((d, k) => { const v = A[d][b][n] / T[k]; return `<rect x="${8 + k * 86}" y="${3 + y * 15}" width="${Math.max(2, 180 * v).toFixed(1)}" height="11" rx="2.5" fill="${c}" fill-opacity="${[0.95, 0.6, 0.35][k]}"/>`; }).join('')).join(''))]; },
  async regionen(c) { const H = await loadHK(), g = await loadGeo(); if (!H || !g) return null; const y = H.jahre.at(-1), F = ['HES-SO', ZFHG, 'BFH', 'FHNW', 'HSLU', 'OST', 'SUPSI', 'FHGR'], T = [0.95, 0.42, 0.62, 0.8, 0.28, 0.6, 0.45, 0.85];
    return ['Stärkste Fachhochschule je Kanton', `<svg viewBox="0 0 ${g.breite} ${g.hoehe}" aria-hidden="true">${g.kantone.map((k) => { const d = H.d[y]?.[KT_NR[+k.id - 1]] || {}, i = F.map((f) => d[f] || 0).reduce((a, v, j, A) => (v > A[a] ? j : a), 0); return `<path d="${k.d}" fill="${c}" fill-opacity="${T[i]}" stroke="#fff" stroke-width="3"/>`; }).join('')}</svg>`]; },
  hochschulen(c) { const i = yi(lastYear()), r = currentOrgs().map((o) => ({ o, v: series({ org: o.id })[i] })).filter((d) => d.v).sort((a, b) => b.v - a.v), t = r.slice(0, 5);
    return ['Studierende, fünf grösste Hochschulen', `<div class="ev-b">${t.map((d, k) => `<div>${signetImg(d.o.id, 40) || `<span>${esc(d.o.kurz)}</span>`}<u><i style="width:${(100 * d.v / t[0].v).toFixed(1)}%;--i:${k}"></i></u><b>${fmt(d.v)}</b></div>`).join('')}</div>`]; },
  organisation(c) { const i = yi(lastYear()), T = META.themen.filter((x) => x.id !== 'nicht-zuteilbar').map((x) => ({ x, v: series({ thema: x.id })[i] })).sort((a, b) => b.v - a.v).slice(0, 12), O = currentOrgs().map((o) => ({ o, v: series({ org: o.id })[i] })).sort((a, b) => b.v - a.v).slice(0, 8);
    return ['Hochschulen (Zeilen) × Fachbereiche', svgE(O.map(({ o, v }, y) => T.map(({ x }, k) => { const a = v ? series({ org: o.id, thema: x.id })[i] / v : 0; return `<rect x="${8 + k * 20.5}" y="${3 + y * 15}" width="18" height="12.5" rx="3" fill="${c}" fill-opacity="${a ? (0.24 + 0.76 * Math.sqrt(Math.min(1, a * 2))).toFixed(2) : 0.09}"/>`; }).join('')).join(''))]; },
  async personen(c) { const H = await navJ('data/hub.json'); if (!H?.pers) return null; const r = Object.values(H.pers.fh).map((a) => a[2]).filter(Boolean).sort((a, b) => b - a), n = r.reduce((a, x) => a + x, 0), D = r.flatMap((v, k) => Array(Math.round(v / 100)).fill(k));
    return ['1 Figur = 100 Personen, Ton je Hochschule', svgE(D.map((k, i) => { const x = 8 + Math.floor(i / 6) * (246 / Math.ceil(D.length / 6)), y = 5 + (i % 6) * 20; return `<g fill="${c}" fill-opacity="${[1, 0.42][k % 2]}"><circle cx="${(x + 4).toFixed(1)}" cy="${y + 3}" r="2.9"/><path d="M${x.toFixed(1)} ${y + 14.5}v-3a4 4 0 0 1 8 0v3z"/></g>`; }).join(''))]; },
  themen(c) { const i = yi(lastYear()), t = META.themen.filter((x) => x.id !== 'nicht-zuteilbar').map((x) => ({ x, v: series({ thema: x.id })[i] })).filter((d) => d.v).sort((a, b) => b.v - a.v).slice(0, 12);
    return ['Fläche = Studierende', `<div class="ev-f">${t.map((d) => { const s = 68 * Math.sqrt(d.v / t[0].v); return `<span title="${esc(d.x.label)}: ${fmt(d.v)}" style="width:${s.toFixed(0)}px;height:${s.toFixed(0)}px">${s > 17 ? fbIcon(d.x.id, Math.round(s * 0.56)) : ''}</span>`; }).join('')}</div>`]; },
  async angebote(c) { const H = await navJ('data/hub.json'); if (!H) return null; const n = { S: 0, W: 0, K: 0 }; H.off.forEach((o) => { n[o[3]]++; }); const L = [['S', 'Studium', 48], ['W', 'Weiterbildung', 136], ['K', 'Kurse', 222]], mx = Math.max(...Object.values(n));
    return [`${fmt(H.off.length)} Angebote`, svgE(L.map(([k, l, x], i) => { const r = 48 * Math.sqrt(n[k] / mx), t = r > 34 ? '#17232c' : '#fff'; return `<circle cx="${x}" cy="${52}" r="${r.toFixed(1)}" fill="${c}" fill-opacity="${r > 34 ? 1 : 0.3}"/><text x="${x}" y="57" text-anchor="middle" style="fill:${t}" class="z">${fmt(n[k])}</text><text x="${x}" y="118" text-anchor="middle">${l}</text>`; }).join(''))]; },
  nachwuchs(c) { const b = STS?.find((s) => s.id === 'wege')?.b; if (!b) return null; const L = ['Berufsmatura', 'Gymnasium', 'Fachmatura', 'Ausland', 'Andere'], tot = b.reduce((a, x) => a + x, 0), h = 88; let y0 = 2, y1 = 18;
    return ['Weg an die Fachhochschule', svgE(b.map((v, i) => { const d = h * v / tot, a = y0, z = y1; y0 += d + 8; y1 += d; const m = a + d / 2; return `<path d="M112 ${a}C172 ${a} 172 ${z} 224 ${z}V${(z + d).toFixed(1)}C172 ${(z + d).toFixed(1)} 172 ${(a + d).toFixed(1)} 112 ${(a + d).toFixed(1)}Z" fill="${c}" fill-opacity="${[0.95, 0.68, 0.5, 0.36, 0.24][i]}"/><text x="106" y="${(m + 4).toFixed(1)}" text-anchor="end">${L[i]} ${Math.round(v)} %</text>`; }).join('') + `<rect x="224" y="18" width="7" height="${h}" rx="2" fill="${c}"/><text x="236" y="66" class="z" style="fill:#fff">FH</text>`)]; },
  async themenkarte(c) { const T = await navJ('data/themen/index.json'), h = T && await NAVV.themenkarte(c); return h ? [`${T.nodes.filter((x) => x.e === 'T').length} Themen und ihre Verbindungen`, h.slice(0, h.indexOf('</svg>') + 6).replace('-330 -330 660 660', '-335 -335 670 335')] : null; },
  projekte(c) { const J = AR.jahre || [], n = J.map((_, k) => arFH().reduce((a, o) => a + (o.n[k] || 0), 0)), mx = Math.max(...n, 1), w = 246 / J.length;
    return ['Projekte mit Bundesförderung je Startjahr', svgE(n.map((v, i) => `<rect x="${(7 + i * w).toFixed(1)}" y="${(104 - 100 * v / mx).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${(100 * v / mx).toFixed(1)}" rx="1.5" fill="${c}"/>`).join('') + `<text x="7" y="120">${J[0]}</text><text x="253" y="120" text-anchor="end">${J.at(-1)}</text>`)]; },
  async partner(c) { const K = await navJ('data/partner_karte.json'); if (!K) return null;
    return [`${fmt(K.p.length)} Partner an ihrem Sitz`, `<svg viewBox="0 0 ${K.w} ${K.h}" aria-hidden="true">${K.p.map(([, x, y, n]) => `<circle cx="${x}" cy="${y}" r="${(3 + 1.6 * Math.sqrt(n)).toFixed(1)}"/>`).join('').replace(/^/, `<g fill="${c}" fill-opacity=".4">`)}</g></svg>`]; },
  finanzierung(c) { if (!FIN?.quellen?.jahre) return null; const y = FIN.quellen.jahre.at(-1), r = fundRow('', y), G = FIN.quellen.gruppen.map((g) => [g, r.g[g.id] / r.total]), U = 2 * Math.PI * 42, TON = [1, 0.74, 0.55, 0.4, 0.28, 0.18]; let a = 0;
    return [`${fmt(r.total / 1e9, 2)} Mrd. Franken im Jahr ${y}`, svgE(G.map(([g, p], i) => { const o = `<circle cx="58" cy="62" r="42" fill="none" stroke="${c}" stroke-opacity="${TON[i]}" stroke-width="26" stroke-dasharray="${(U * p - 1.5).toFixed(1)} ${U.toFixed(1)}" stroke-dashoffset="${(-U * a).toFixed(1)}" transform="rotate(-90 58 62)"/><rect x="128" y="${8 + i * (112 / G.length)}" width="10" height="10" rx="3" fill="${c}" fill-opacity="${TON[i]}"/><text x="144" y="${17 + i * (112 / G.length)}">${esc(g.label.replace(/ \(.*/, '').replace('Studiengebühren', 'Gebühren').replace('Forschungsförderung', 'Förderung'))} ${pct(p, 0)}</text>`; a += p; return o; }).join(''))]; },
  strategien(c) { const s = STS?.find((x) => x.id === 'ausblick'); if (!s) return null; const [h, f] = s.b, n = h.length + f.length, all = [...h, ...f], lo = Math.min(...all), hi = Math.max(...all), X = (i) => 10 + i * 236 / (n - 1), Y = (v) => 100 - 84 * (v - lo) / (hi - lo), P = (a, o) => a.map((v, i) => `${i ? 'L' : 'M'}${X(i + o).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    return [`Szenario: ${esc(s.big)} Studierende`, svgE(`<path d="${P(h, 0)}" class="l" stroke="${c}"/><path d="${P([h.at(-1), ...f], h.length - 1)}" class="l" stroke="${c}" stroke-dasharray="2 8"/><circle cx="${X(h.length - 1)}" cy="${Y(h.at(-1))}" r="5" fill="${c}"/><circle cx="${X(n - 1)}" cy="${Y(f.at(-1))}" r="7" fill="#fff" stroke="${c}" stroke-width="3"/><text x="${X(h.length - 1)}" y="120" text-anchor="middle">heute</text><text x="252" y="120" text-anchor="end">2035</text>`)]; },
};
const svgE = (h) => `<svg viewBox="0 0 260 124" aria-hidden="true">${h}</svg>`;
const pageRegionen = (a) => HKFuss.page(main, { esc, fmt, orgById, signetImg, wapImg, KTL, syH, ktCenter, card, band, tableHtml, loadHK, loadGeo, GS, gsSet, gsKts }, a); // regional footprint (js/fussabdruck.js, ADR-036)
const pagePortfolio = (a, b) => HKPort.page(main, { esc, fmt, orgById, signetImg, fbIcon, fbLabel, card, band, tableHtml, GS, gsSet }, a, b); // portfolio of one FH (js/portfolio.js, ADR-037)
const pageBericht = () => { const direkt = location.hash.split('/').length > 2, r = HKBericht.page(main, { META, STU, AR, FIN, esc, fmt, sy, series, orgById, fbLabel, PKSRC5, AN_ST, TK_FUND, HK_FH, KT_NR, tkCol }); if (!direkt && !tourGesehen('bericht')) tour('bericht'); return r; }; // report builder (js/bericht.js, ADR-033)
function pageErkunden() {
  main.innerHTML = `<div class="wrap erk"><header class="erk-k"><h1>Daten erkunden</h1><p class="erk-l">${NAV.length - 1} Bereiche, jeder beantwortet eine Frage.</p><button type="button" class="tour-l" data-tour><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/></svg>Kurzeinführung</button></header>
    <div class="erk-g">${ERK.map(([g, q]) => `<section><h2 style="--c:${NAV.find((x) => x.id === Object.keys(q)[0]).c}"><i></i>${g}</h2>${Object.entries(q).map(([id, f]) => { const n = NAV.find((x) => x.id === id); return `<a href="${n.href}" data-id="${id}" style="--c:${n.c}"><span class="erk-v"></span><span class="erk-t"><b><span class="erk-i">${n.ic}</span>${esc(n.l)}</b><small>${f}</small></span></a>`; }).join('')}${q.strategien ? `<a href="#/daten" class="da erk-dm" style="--c:#46535f"><span class="erk-v"><i class="erk-c">Von der Quelle zur Zahl</i>${svgE('<rect x="8" y="14" width="62" height="20" rx="5"/><rect x="8" y="44" width="62" height="20" rx="5"/><rect x="8" y="74" width="62" height="20" rx="5"/><path d="M74 24C100 24 94 54 114 54M74 54H114M74 84C100 84 94 54 114 54M160 54H184"/><circle cx="137" cy="54" r="22"/><path d="M128 54h18M137 45v18" class="w"/><rect x="188" y="34" width="62" height="40" rx="8" class="n"/><text x="219" y="59" text-anchor="middle" class="z">Zahl ⓘ</text><text x="39" y="113" text-anchor="middle">Quellen</text><text x="137" y="113" text-anchor="middle">Berechnung</text><text x="219" y="113" text-anchor="middle">mit Herkunft</text>')}</span><span class="erk-t"><b>Daten und Methodik</b><small>Quellen, Berechnung und Grenzen</small></span></a>` : ''}</section>`).join('')}</div></div>`;
  if (!tourGesehen('daten')) tour('daten');
  document.querySelectorAll('.erk-g a[data-id]').forEach(async (a) => { const id = a.dataset.id; if (/nachwuchs|strategien/.test(id)) await stsP;
    let v = null; try { v = await ERKV[id]('#fff'); } catch (e) { console.warn(id, e); }
    if (a.isConnected && v) { a.querySelector('.erk-v').innerHTML = `<i class="erk-c">${v[0]}</i>${v[1]}`; a.classList.add('da'); } });
}

// short introduction (UC-EI-01, ADR-035): three steps with real screenshots, each before and after the click. Opens once by itself on
// «Daten erkunden» and once on «Bericht erstellen», afterwards only from the button there or the link in the footer. A key in localStorage says: seen or skipped.
// Pictures: img/tour/[b]{d,m}{step}{a,b}.webp from tools/tour_bilder.mjs (b = report, d = wide screen, m = phone).
const TOUR = { daten: ['hk-tour-2', '', [
  ['Bereich wählen', 'Im Menü oder als Kachel anklicken', 'Die Seite mit den Zahlen öffnet sich'],
  ['Details ansehen', 'Hochschule oder Thema anklicken', 'Die Details öffnen sich daneben'],
  ['Zahlen eingrenzen', 'Hochschule, Thema oder Region wählen', 'Die Zahlen passen sich an'],
]], bericht: ['hk-tour-bericht', 'b', [
  ['Wählen', 'Hochschule oder Thema anklicken', 'Der Bericht ist sofort da'],
  ['Anpassen', 'Umfang und Kapitel anklicken', 'Der Bericht ändert sich gleich mit'],
  ['Mitnehmen', 'Bericht herunterladen', 'Die Datei lässt sich im Browser öffnen'],
]] };
const tourGesehen = (was) => { try { return !!localStorage.getItem(TOUR[was][0]); } catch { return true; } };
function tour(was = location.hash.startsWith('#/bericht') ? 'bericht' : 'daten') {
  const [merk, vor, ST] = TOUR[was]; let d = $('#tour'), i = 0, uhr = 0, ende = 'uebersprungen'; const n = ST.length - 1;
  if (!d) { d = document.createElement('dialog'); d.id = 'tour'; d.className = 'tour'; d.setAttribute('aria-labelledby', 'tour-h'); document.body.append(d); }
  if (d.open) return;
  const pic = (k, ab, alt) => `<picture><source media="(max-width: 640px)" srcset="img/tour/${vor}m${k + 1}${ab}.webp"><img src="img/tour/${vor}d${k + 1}${ab}.webp" alt="${alt}"></picture>`;
  const halb = (b) => { d.querySelector('.tour-v').classList.toggle('b', b); d.querySelectorAll('.tour-s button').forEach((x, k) => x.setAttribute('aria-pressed', k === +b)); };
  const lauf = () => { clearInterval(uhr); let b = false; uhr = setInterval(() => { b = !b; halb(b); }, 2800); };
  const zeig = (k) => { i = k; const [h, a, b] = ST[k];
    d.innerHTML = `<div class="tour-h"><small>Kurzeinführung · ${k + 1} von ${n + 1}</small><h2 id="tour-h">${h}</h2><button type="button" class="x" data-w="zu" aria-label="Einführung schliessen">×</button></div>
      <div class="tour-v">${pic(k, 'a', a)}${pic(k, 'b', b)}</div>
      <div class="tour-s">${[a, b].map((t, x) => `<button type="button" data-b="${x}"><i>${x + 1}</i>${t}</button>`).join('')}</div>
      <div class="tour-k"><button type="button" class="ohne" data-w="zu"${k === n ? ' style="visibility:hidden"' : ''}>Überspringen</button><span class="tour-p" aria-hidden="true">${ST.map((_, x) => `<i${x === k ? ' class="on"' : ''}></i>`).join('')}</span>${k ? '<button type="button" data-w="-1">Zurück</button>' : ''}<button type="button" class="vor" data-w="${k < n ? 1 : 'fertig'}">${k < n ? 'Weiter' : 'Los geht’s'}</button></div>`;
    halb(false); lauf(); d.querySelector('.vor').focus();
    if (k < n) ['a', 'b'].forEach((x) => { new Image().src = `img/tour/${vor}${matchMedia('(max-width: 640px)').matches ? 'm' : 'd'}${k + 2}${x}.webp`; }); };
  d.onclick = (e) => { const s = e.target.closest('[data-b]'); if (s) { clearInterval(uhr); halb(s.dataset.b === '1'); return; } // a click on a sentence holds its picture
    const w = e.target.closest('[data-w]')?.dataset.w; if (!w) return; if (w === 'fertig') ende = 'fertig'; if (w === 'zu' || w === 'fertig') d.close(); else zeig(i + +w); };
  d.onkeydown = (e) => { if (e.key === 'ArrowRight' && i < n) zeig(i + 1); if (e.key === 'ArrowLeft' && i) zeig(i - 1); };
  const weg = () => d.close(); addEventListener('hashchange', weg);
  d.onclose = () => { clearInterval(uhr); removeEventListener('hashchange', weg); try { localStorage.setItem(merk, '1'); } catch { /* private mode */ } window.HKT?.tour?.(ende, i + 1, was); };
  d.showModal(); zeig(0);
}
document.addEventListener('click', (e) => { if (e.target.closest('#foot-tour, [data-tour]')) tour(); });

// arrival from a question on the start page: address «#/seite~ziel» opens the page, scrolls to the section and marks it briefly.
// The page builds itself step by step, so the position is corrected for some seconds, until the reader moves
function zielGo(id) {
  let n = 0, on = null; const ev = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange'], end = () => { clearInterval(iv); ev.forEach((e) => removeEventListener(e, end)); };
  const iv = setInterval(() => { const e = document.getElementById(id), b = e && (e.closest('.hsec') || e.closest('.card') || e);
    if (b?.offsetHeight > 40) { const y = scrollY + b.getBoundingClientRect().top - $('.topbar').offsetHeight - ($('#gsel:not([hidden])')?.offsetHeight || 0) - 12;
      if (Math.abs(y - scrollY) > 3) scrollTo({ top: y, behavior: 'instant' });
      if (on !== b) { on = b; b.classList.add('ziel'); setTimeout(() => b.classList.remove('ziel'), 4500); } }
    if (++n > 45) end(); }, 150);
  setTimeout(() => ev.forEach((e) => addEventListener(e, end, { passive: true })), 60);
}

function homeRace() {
  const el = $('#race'), yrs = STU.jahre, N = 12, RH = 34;
  const orgs = META.orgs.filter((o) => o.id !== 'org:andere-fh').map((o) => ({ o, s: series({ org: o.id }) })).filter((d) => d.s.some((v) => v > 0));
  const mx = Math.max(...orgs.flatMap((d) => d.s));
  el.style.height = `${N * RH}px`;
  el.innerHTML = orgs.map((d, k) => `<a class="rr" href="#/org/${short(d.o.id)}" data-k="${k}"><span class="rl">${signetImg(d.o.id, 44)}<b>${esc(d.o.kurz)}</b></span><span class="rb"><i></i><em></em></span></a>`).join('');
  const rows = [...el.querySelectorAll('.rr')];
  const paint = (yy) => { const j = yi(yy), tot = orgs.reduce((a, d) => a + d.s[j], 0);
    const rank = orgs.map((d, k) => ({ k, v: d.s[j] })).sort((a, b) => b.v - a.v);
    rank.forEach((r, pos) => { const row = rows[r.k], d = orgs[r.k], on = r.v > 0 && pos < N;
      row.style.transform = `translateY(${(on ? pos : N) * RH}px)`; row.style.opacity = on ? 1 : 0; row.style.pointerEvents = on ? '' : 'none';
      row.querySelector('i').style.width = `${(100 * r.v / mx).toFixed(2)}%`; row.querySelector('em').textContent = r.v ? fmt(r.v) : '';
      const old = d.o.bis ? ` · bis ${esc(d.o.bis.slice(0, 4))}` : '', nf = d.o.nachfolger?.length ? `<br><span class=tmuted>heute: ${d.o.nachfolger.map((x) => esc(orgById(x)?.kurz || x)).join(', ')}</span>` : '';
      row.dataset.tip = `<b>${esc(d.o.name)}</b>${old}<br>${fmt(r.v)} Studierende ${sy(yy)} · Rang ${pos + 1}<br>${pct(tot ? r.v / tot : null, 1)} aller FH-Studierenden${nf}`; });
  };
  yearSwitch($('#rsw'), yrs, yrs[0], paint); paint(yrs[0]);
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); setTimeout(() => $('#rsw .ysw-p')?.click(), 300); } }, { threshold: 0.4 });
  io.observe(el);
}

const GCOL = { traeger: '#0f5e57', fhv: '#4fa39a', bund: '#b4232a', foerderung: '#e39a1d', gebuehren: '#8c6d4f', dritte: '#94a3b8' };
const fqVal = (org, code, y) => { const Q = FIN.quellen; const k = Q?.jahre?.indexOf(y), v = Q?.werte?.[`${org}|${code}`]; return k == null || k < 0 || !v ? 0 : v[k]; };
function fundRow(org, y) { // funding by group and by source for one FH (or '' = all)
  const Q = FIN.quellen, orgs = org ? [org] : [...new Set(Object.keys(Q.werte).map((k) => k.split('|')[0]))];
  const src = Q.codes.map((c) => ({ ...c, v: orgs.reduce((a, o) => a + fqVal(o, c.code, y), 0) }));
  const g = Object.fromEntries(Q.gruppen.map((x) => [x.id, src.filter((c) => c.gruppe === x.id).reduce((a, c) => a + c.v, 0)]));
  return { src, g, total: src.reduce((a, c) => a + c.v, 0) };
}
function fundTip(r, fr, ref, ctx) {
  const Q = FIN.quellen, seg = Q.gruppen.map((x) => { const p = fr.g[x.id] / fr.total; return p > 0 ? `<i style="width:${(100 * p).toFixed(2)}%;background:${GCOL[x.id]}">${p >= 0.12 ? pct(p, 0) : ''}</i>` : ''; }).join('');
  const rows = Q.gruppen.map((x) => { const p = fr.total ? fr.g[x.id] / fr.total : 0, avg = ref.total ? ref.g[x.id] / ref.total : 0, d = p - avg;
    const det = fr.src.filter((c) => c.gruppe === x.id && c.v > 0).map((c) => `${esc(c.label)} ${mio(c.v, 1)}`).join(' · ');
    return `<div class="lt-r"><span class="lt-n"><i style="background:${GCOL[x.id]}"></i>${esc(x.label)}</span><b>${fr.g[x.id] ? mio(fr.g[x.id]) : '–'}</b>
      <div class="lt-b"><i style="width:${(100 * p).toFixed(1)}%;background:${GCOL[x.id]}"></i><u style="left:${(100 * avg).toFixed(1)}%"></u></div><em>${pct(p, 0)}</em><small class="${Math.abs(d) < 0.02 ? '' : d > 0 ? 'up' : 'dn'}">${Math.abs(d) < 0.005 ? '±0' : (d > 0 ? '+' : '−') + Math.abs(100 * d).toFixed(0)} Pp.</small></div>${det && fr.src.filter((c) => c.gruppe === x.id && c.v > 0).length > 1 ? `<div class="fq-det">${det}</div>` : ''}`; }).join('');
  return `<div class="ttv lt"><div class="lt-h">${r.id ? signetImg(r.id, 52) : ''}<div><b>${esc(r.id ? orgById(r.id)?.name || r.label : 'Alle öffentlichen FH')}</b><span>${esc(ctx)}</span></div><div class="lt-tot"><b>${mio(fr.total)}</b><span>CHF total</span></div></div>
    <div class="tv-t">Wer finanziert – sechs Gruppen</div><div class="lt-stack">${seg}</div>
    <div class="lt-hd"><span></span><span>CHF</span><span>Anteil <u class="lt-k"></u> Ø aller FH</span><span></span><span>vs. Ø</span></div>${rows}</div>`;
}
function homeLeist() {
  // per FH two parallel bars: what the money is earned for (Leistungen, K-FIN-04) and who pays (funding sources, K-FIN-05); same total
  const el = $('#hlei'); if (!el || !FIN) return;
  const fy = FIN.jahre.at(-1), L = FIN.leistungen, TH = [...new Set(Object.keys(FIN.werte).map((k) => k.split('|')[1]))], Q = FIN.quellen, hasQ = !!Q?.jahre?.includes(fy);
  const rows = META.orgs.map((o) => { const r = { id: o.id, label: o.kurz }; L.forEach((l) => (r[l.id] = TH.reduce((a, t) => a + finVal(o.id, t, l.id, fy), 0))); r.total = L.reduce((a, l) => a + r[l.id], 0); return r; })
    .filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const all = { id: '', label: 'Alle FH', total: rows.reduce((a, r) => a + r.total, 0) }; L.forEach((l) => (all[l.id] = rows.reduce((a, r) => a + r[l.id], 0)));
  const ref = hasQ ? fundRow('', fy) : null;
  const mx = rows[0]?.total || 1, ctx = `alle Fachbereiche · Betriebserlöse ${fy}`;
  const seg = (r, lab) => L.map((l) => { const p = r[l.id] / r.total; return p > 0 ? `<i style="flex:${p};background:${LCOL[l.id]}">${p * lab >= 0.085 ? pct(p, 0) : ''}</i>` : ''; }).join('');
  const segQ = (fr, lab) => Q.gruppen.map((x) => { const p = fr.g[x.id] / fr.total; return p > 0 ? `<i style="flex:${p};background:${GCOL[x.id]}">${p * lab >= 0.085 ? pct(p, 0) : ''}</i>` : ''; }).join('');
  const leg = (items) => `<div class="hl-leg">${items.map(([c, l, v, t]) => `<span title="${esc(t || '')}"><i style="background:${c}"></i>${esc(l)} <b>${pct(v / all.total, 0)}</b></span>`).join('')}</div>`;
  el.innerHTML = `<div class="hl-cols"><div></div><div><h4>Wofür – Erlöse nach Leistung</h4>${leg(L.map((l) => [LCOL[l.id], l.label, all[l.id]]))}</div>
      ${hasQ ? `<div><h4>Wer zahlt – Finanzierung nach Geldgeber</h4>${leg(Q.gruppen.map((x) => [GCOL[x.id], x.label, ref.g[x.id], x.lang]))}</div>` : ''}</div>
    ${rows.map((r) => { const fr = hasQ ? fundRow(r.id, fy) : null, w = (100 * r.total / mx).toFixed(1), lab = r.total / mx > 0.3;
      return `<a class="hl-r hl-2" href="#/org/${short(r.id)}"><span class="hl-n">${signetImg(r.id, 52) || esc(r.label)}</span>
      <span class="hl-b" data-tip="${esc(leistTip(r, rows, L, ctx))}"><span class="hl-s" style="width:${w}%">${seg(r, lab)}</span>${hasQ ? '' : `<b>${mio(r.total, 0)}</b>`}</span>
      ${hasQ ? `<span class="hl-b" data-tip="${esc(fundTip(r, fr, ref, `Finanzierung ${fy} nach Geldgeber`))}"><span class="hl-s" style="width:${w}%">${segQ(fr, lab)}</span></span><b class="hl-t">${mio(r.total, 0)}</b>` : ''}</a>`; }).join('')}
    <div class="hl-r hl-2 hl-all"><span class="hl-n"><b>Alle FH</b></span><span class="hl-b" data-tip="${esc(leistTip(all, rows, L, ctx))}"><span class="hl-s" style="width:100%">${seg(all, 1)}</span></span>
      ${hasQ ? `<span class="hl-b" data-tip="${esc(fundTip(all, ref, ref, `Finanzierung ${fy} nach Geldgeber`))}"><span class="hl-s" style="width:100%">${segQ(ref, 1)}</span></span><b class="hl-t">${fmt(all.total / 1e9, 2)} Mrd.</b>` : ''}</div>`;
}

function homeTreemap(ths, i) {
  const el = $('#tmap'), W = 1000, H = 380;
  const items = ths.map((t) => { const s = series({ thema: t.id }); return { t, v: s[i], c: i >= 10 && s[i - 10] ? s[i] / s[i - 10] - 1 : 0, w: series({ thema: t.id, frauen: true })[i] }; })
    .filter((d) => d.v > 0).sort((a, b) => b.v - a.v);
  const tot = items.reduce((a, d) => a + d.v, 0);
  // squarified treemap
  const out = [];
  const worst = (row, w) => { const s = row.reduce((a, d) => a + d.a, 0), mx = Math.max(...row.map((d) => d.a)), mn = Math.min(...row.map((d) => d.a)); return Math.max(w * w * mx / (s * s), (s * s) / (w * w * mn)); };
  const lay = (row, r) => { const s = row.reduce((a, d) => a + d.a, 0);
    if (r.w >= r.h) { const cw = s / r.h; let yy = r.y; row.forEach((d) => { const hh = d.a / cw; out.push({ ...d, x: r.x, y: yy, w: cw, h: hh }); yy += hh; }); return { x: r.x + cw, y: r.y, w: r.w - cw, h: r.h }; }
    const ch = s / r.w; let xx = r.x; row.forEach((d) => { const ww = d.a / ch; out.push({ ...d, x: xx, y: r.y, w: ww, h: ch }); xx += ww; }); return { x: r.x, y: r.y + ch, w: r.w, h: r.h - ch }; };
  let rect = { x: 0, y: 0, w: W, h: H }, row = []; const rest = items.map((d) => ({ ...d, a: d.v / tot * W * H }));
  while (rest.length) { const d = rest[0], side = Math.min(rect.w, rect.h);
    if (!row.length || worst([...row, d], side) <= worst(row, side)) { row.push(d); rest.shift(); } else { rect = lay(row, rect); row = []; } }
  if (row.length) lay(row, rect);
  const col = (c) => { const k = Math.max(0, Math.min(1, (c + 0.05) / 0.5)); return `color-mix(in srgb, #1f5fa8 ${(25 + 75 * k).toFixed(0)}%, #e6edf4)`; };
  el.innerHTML = out.map((d) => { const big = d.w > 150 && d.h > 80, mid = d.w > 80 && d.h > 50, dark = (d.c + 0.05) / 0.5 > 0.62;
    return `<a class="tm ${dark ? 'dk' : ''}" href="#/thema/${d.t.id}" style="left:${(100 * d.x / W).toFixed(3)}%;top:${(100 * d.y / H).toFixed(3)}%;width:${(100 * d.w / W).toFixed(3)}%;height:${(100 * d.h / H).toFixed(3)}%;background:${col(d.c)}"
      data-tip="${esc(`<b>${esc(d.t.label)}</b><br>${fmt(d.v)} Studierende ${sy(STU.jahre[i])} · ${pct(d.v / tot, 1)} aller<br>${d.c >= 0 ? '+' : ''}${pct(d.c, 0)} in zehn Jahren · ${pct(d.v ? d.w / d.v : null, 0)} Frauen`)}">
      ${fbIcon(d.t.id, big ? 26 : 18)}${mid ? `<b>${esc(big ? d.t.label : shortTheme(d.t.label))}</b><span>${fmt(d.v)}${big ? ` · ${d.c >= 0 ? '+' : ''}${pct(d.c, 0)}` : ''}</span>` : ''}</a>`; }).join('');
}
// ---------- search on the start page (ADR-031): universities, topics (with the terms of the ontology in four languages), Fachbereiche,
// departments and institutes, companies, programmes, cantons, pages. Index data/suche.json (tools/build_suche.py), loaded on first use.
const suN = (x) => String(x ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9+&]+/g, ' ').trim();
let SUX = null;
const suLoad = () => (SUX ??= fetch('data/suche.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((D) => {
  const X = [], add = (g, l, sub, h, w, syn = '', o = null, hid = '') => X.push({ g, l, sub, h, w, o, n: ` ${suN(l)} `, x: ` ${suN(`${hid} ${l}`)} `, s: syn ? syn.split('|').map((t) => ` ${suN(t)} `) : null });
  currentOrgs().forEach((o) => add('Hochschulen', o.kurz === o.name ? o.name : `${o.kurz} · ${o.name}`, 'Fachhochschule', `#/org/${short(o.id)}`, 2, `${o.kurz}|${o.name}`, (a) => fhDrawer(o.id, a)));
  (META.uh || []).forEach((o) => add('Hochschulen', o.kurz === o.name ? o.name : `${o.kurz} · ${o.name}`, o.typ === 'UH' ? 'Universität' : 'ETH-Bereich', `#/org/${short(o.id)}`, 1, `${o.kurz}|${o.name}`, (a) => fhDrawer(o.id, a)));
  D.t.forEach(([id, l, f, n, syn]) => add('Themen', l, `${n ? `${fmt(n)} Projekte` : f || 'Themenfeld'}`, `#/themenkarte/${id}`, n, `${l}|${syn}`));
  META.themen.filter((t) => t.id !== 'nicht-zuteilbar').forEach((t) => add('Fachbereiche', t.label, 'Studium', `#/thema/${t.id}`, 1));
  D.e.forEach(([f, lv, v, n]) => add('Departemente und Institute', v, orgById(`org:${f}`)?.kurz || f, `#/org/${f}`, n, '', (a) => unitDrawer(f, lv, v, a), orgById(`org:${f}`)?.kurz || f));
  D.p.forEach(([id, l, ort, n]) => add('Firmen und Partner', l, `${ort ? `${ort} · ` : ''}${fmt(n)} ${n === 1 ? 'Projekt' : 'Projekte'}`, `#/partner/${encodeURIComponent(id)}`, n, '', (a) => spOpen(`#/partner/${encodeURIComponent(id)}`, a)));
  D.a.forEach(([i, l, st, f]) => { const k = orgById(`org:${f}`)?.kurz || f, l2 = suN(l).split(' ').includes(suN(st)) ? l : `${st} ${l}`;
    add('Studium und Weiterbildung', l2, k, `#/angebote/${f}`, isUH(orgById(`org:${f}`)) ? 0 : 1, '', async (a) => { const A = await anLoad(); anOpen(A, A.rows[i], null); drawer()._from = a; }, `${st} ${k}`); });
  Object.entries(GS_KTN).forEach(([k, l]) => { const s_ = k.length === 2 ? `${l}|${k}` : l;
    [['Firmen und Partner', '#/partner', 2], ['Studium und Weiterbildung', '#/angebote', 1]].forEach(([t, h, w]) => add('Kantone', `${l}: ${t}`, 'Kanton', h, w, s_, () => { gsSet({ rg: k }, { silent: true }); location.hash = h; }));
    add('Kantone', `${l}: Nachwuchs`, 'Kanton', `#/nachwuchs/kantone/${k}`, 0, s_); });
  NAV.filter((n) => n.id).forEach((n) => add('Seiten', n.l, 'Seite', n.href, 0));
  return X; }).catch((e) => { SUX = null; throw e; }));
// rank of an entry: 0 whole label or term · 1 whole word(s) of the label · 2 a word begins with it · 3 a term begins with it · 4 every word found · 5 inside a word
function suRank(e, q, ws) {
  const Q = ` ${q}`, W = `${Q} `;
  if (e.n === W || e.s?.includes(W)) return 0;
  if (e.n.includes(W)) return 1;
  if (e.n.includes(Q)) return 2;
  if (q.length > 2 && e.s?.some((t) => t.startsWith(Q))) return 3;
  if (ws.length > 1 && ws.every((w) => e.x.includes(` ${w}`))) return 4;
  if (q.length > 3 && e.n.includes(q)) return 5;
  return 9;
}
function suFind(X, text) {
  const q = suN(text), ws = q.split(' '), G = new Map(); if (q.length < 2) return [];
  const R = X.map((e) => [suRank(e, q, ws), e]).filter((x) => x[0] <= 5), best = R.reduce((m, x) => Math.min(m, x[0]), 9);
  // short input such as «KI» or «ETH»: whole words only, if there are any; matches inside a word only if nothing else was found
  const max = q.length < 4 && best < 2 ? 1 : best < 5 ? 4 : 5;
  R.forEach((x) => { if (x[0] > max) return; if (!G.has(x[1].g)) G.set(x[1].g, []); G.get(x[1].g).push(x); });
  const gs = [...G].map(([g, a]) => { a.sort((x, y) => x[0] - y[0] || y[1].w - x[1].w || x[1].l.length - y[1].l.length); return { g, n: a.length, r: a[0][0], a }; });
  const ORD = ['Hochschulen', 'Kantone', 'Themen', 'Fachbereiche', 'Seiten', 'Firmen und Partner', 'Studium und Weiterbildung', 'Departemente und Institute'];
  gs.sort((a, b) => a.r - b.r || ORD.indexOf(a.g) - ORD.indexOf(b.g));
  const k = gs.length > 3 ? 3 : gs.length > 1 ? 4 : 8; return gs.slice(0, 5).map((g) => ({ ...g, a: g.a.slice(0, k).map((x) => x[1]) }));
}
function wireSearch() {
  const q = $('#q'), res = $('#res'); let hits = [], at = -1, run = 0;
  const show = (on) => { res.hidden = !on; q.setAttribute('aria-expanded', on); if (!on) { at = -1; q.removeAttribute('aria-activedescendant'); } };
  const mark = (i) => { const A = [...res.querySelectorAll('a')]; if (!A.length) return; at = (i + A.length) % A.length; A.forEach((a, k) => { a.classList.toggle('on', k === at); a.setAttribute('aria-selected', k === at); }); q.setAttribute('aria-activedescendant', A[at].id); A[at].scrollIntoView({ block: 'nearest' }); };
  const draw = async () => {
    const t = q.value.trim(), my = ++run; if (suN(t).length < 2) { show(false); return; }
    let X; try { X = await suLoad(); } catch { res.innerHTML = '<p>Die Suche konnte nicht geladen werden. Bitte laden Sie die Seite neu.</p>'; show(true); return; }
    if (my !== run || !q.isConnected) return;
    const gs = suFind(X, t); hits = gs.flatMap((g) => g.a); at = -1; let i = 0;
    res.innerHTML = gs.length ? gs.map((g) => `<div role="group" aria-label="${g.g}"><h2>${g.g}${g.n > g.a.length ? `<small>${g.a.length} von ${fmt(g.n)}</small>` : ''}</h2>${g.a.map((e) => `<a href="${esc(e.h)}" id="su-${i}" data-i="${i++}" role="option" aria-selected="false" tabindex="-1"><b>${esc(e.l)}</b><span>${esc(e.sub)}</span></a>`).join('')}</div>`).join('')
      : '<p>Keine Treffer. Versuchen Sie ein kürzeres Wort. Personen finden Sie auf der Seite <button type="button" id="su-p">Personen</button>.</p>';
    const pb = $('#su-p', res); if (pb) pb.onclick = () => { location.hash = '#/personen'; };
    res.scrollTop = 0; show(true);
  };
  q.addEventListener('focus', () => { suLoad().catch(() => {}); if (q.value.trim() && res.hidden) draw(); });
  q.addEventListener('input', draw);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (res.hidden) return; e.preventDefault(); mark(at < 0 && e.key === 'ArrowUp' ? -1 : at + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Escape') show(false);
    else if (e.key === 'Enter') { const a = res.hidden ? null : res.querySelectorAll('a')[Math.max(at, 0)]; if (a) { e.preventDefault(); a.click(); } } });
  res.addEventListener('mousedown', (e) => e.preventDefault()); // keep the focus in the field until the click
  res.addEventListener('click', (e) => { const a = e.target.closest('a[data-i]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; const h = hits[+a.dataset.i]; show(false); if (h?.o) { e.preventDefault(); h.o(q); } });
  q.addEventListener('blur', () => setTimeout(() => { if (q.isConnected && !$('#ein-s').contains(document.activeElement)) show(false); }, 120));
}

function orgTip(o, rank, nRank) {
  // visual hover card for an FH (same building blocks as the Fachbereich tiles): students, trend, change, composition, Fachbereiche, revenue by Leistung
  const s = series({ org: o.id }); const first = s.findIndex((x) => x > 0); if (first < 0) return '';
  const pred = META.orgs.filter((x) => (x.nachfolger || []).includes(o.id));
  const i = o.bis ? yi(+o.bis.slice(0, 4)) : yi(lastYear()), v = s[i], y = STU.jahre[i];
  const w = series({ org: o.id, frauen: true })[i], m = series({ org: o.id, stufen: ['master'] })[i], wb = series({ org: o.id, stufen: ['weiterbildung'] })[i], tot = series()[i];
  const dl = (k) => { const b = i - k; return b >= first && s[b] ? v / s[b] - 1 : null; }, sg = (c) => (c == null ? '–' : `${c >= 0 ? '+' : ''}${pct(c, 0)}`);
  const sub = s.slice(0, i + 1), peak = sub.indexOf(Math.max(...sub));
  const aW = 300, aH = 60, amx = Math.max(...sub, 1), aX = (k) => aW * k / (STU.jahre.length - 1), aY = (x) => aH - 2 - (aH - 10) * x / amx;
  const ap = sub.map((x, k) => (k < first ? null : `${aX(k).toFixed(1)},${aY(x).toFixed(1)}`)).filter(Boolean);
  const area = `<svg class="tv-area" viewBox="0 0 ${aW} ${aH + 12}"><path d="M${aX(first)},${aH} L${ap.join(' L')} L${aX(i)},${aH}Z" fill="rgba(31,95,168,.15)"/><polyline points="${ap.join(' ')}" fill="none" stroke="#1f5fa8" stroke-width="2"/>
    <circle cx="${aX(peak)}" cy="${aY(sub[peak])}" r="3.5" fill="#e8701a"/><text x="${Math.min(aX(peak), aW - 4)}" y="${Math.max(9, aY(sub[peak]) - 6)}" text-anchor="${aX(peak) > aW - 60 ? 'end' : 'middle'}" font-size="10" fill="#b5520c">Höchststand ${fmt(sub[peak])}</text>
    <text x="0" y="${aH + 11}" font-size="9.5" fill="#6b7785">${STU.jahre[first]}</text><text x="${aW}" y="${aH + 11}" font-size="9.5" fill="#6b7785" text-anchor="end">${y}</text></svg>`;
  const ch = [[1, dl(1)], [5, dl(5)], [10, dl(10)]].filter(([, c]) => c != null), cm = Math.max(0.2, ...ch.map(([, c]) => Math.abs(c)));
  const chg = ch.map(([k, c]) => `<div class="tv-ch"><span>${k} J.</span><div class="tv-cb"><i style="${c >= 0 ? 'left:50%' : 'right:50%'};width:${(50 * Math.abs(c) / cm).toFixed(1)}%;background:${c >= 0 ? '#2f8a57' : '#c2410c'}"></i></div><b class="${c >= 0 ? 'up' : 'dn'}">${sg(c)}</b></div>`).join('');
  const split = (l1, p1, l2, c1, c2) => `<div class="tv-sp"><div class="tv-spb"><i style="width:${(100 * p1).toFixed(1)}%;background:${c1}"></i><i style="width:${(100 - 100 * p1).toFixed(1)}%;background:${c2}"></i></div><div class="tv-spl"><span><i style="background:${c1}"></i>${l1} ${pct(p1, 0)}</span><span><i style="background:${c2}"></i>${l2} ${pct(1 - p1, 0)}</span></div></div>`;
  const fb = META.themen.map((t) => ({ t, v: series({ org: o.id, thema: t.id })[i] })).filter((d) => d.v > 0).sort((a, b) => b.v - a.v), fmx = fb[0]?.v || 1;
  const top = fb.slice(0, 5).map((d) => `<div class="tv-fh ofb" data-fb="${d.t.id}" data-tip="${esc(`${o.kurz || o.name} · ${d.t.label}: ${fmt(d.v)} Studierende ${sy(y)} – ${pct(d.v / v, 0)} der Hochschule, ${pct(d.v / Math.max(1, series({ thema: d.t.id })[i]), 1)} aller Studierenden im Fachbereich. Klick: Fachbereich an der Hochschule`)}"><span class="tv-lg">${fbIcon(d.t.id, 16)}<small>${esc(d.t.label)}</small></span><div class="tv-fb"><i style="width:${(100 * d.v / fmx).toFixed(1)}%"></i></div><b>${fmt(d.v)}</b><em>${pct(d.v / v, 0)}</em></div>`).join('');
  const fy = Math.min(y, FIN.jahre.at(-1)), TH = [...new Set(Object.keys(FIN.werte).map((k) => k.split('|')[1]))];
  const fl = FIN.leistungen.map((l) => ({ ...l, v: TH.reduce((a, t) => a + finVal(o.id, t, l.id, fy), 0) })), ft = fl.reduce((a, l) => a + l.v, 0);
  const fin = ft ? `<div class="tv-t">Erlöse ${fy} nach Leistung · ${mio(ft, 0)} CHF</div><div class="lt-stack" style="height:18px">${fl.map((l) => (l.v > 0 ? `<i style="width:${(100 * l.v / ft).toFixed(2)}%;background:${LCOL[l.id]}" data-tip="${esc(`${l.label} ${fy}: ${mio(l.v, 1)} CHF – ${pct(l.v / ft, 0)} der Erlöse der Hochschule`)}">${l.v / ft >= 0.12 ? pct(l.v / ft, 0) : ''}</i>` : '')).join('')}</div>
    <div class="tv-spl" style="flex-wrap:wrap;gap:2px 10px">${fl.map((l) => `<span data-tip="${esc(`${l.label} ${fy}: ${mio(l.v, 1)} CHF – ${pct(l.v / ft, 0)} der Erlöse`)}"><i style="background:${LCOL[l.id]}"></i>${esc(l.label)} ${mio(l.v, 0)}</span>`).join('')}</div>` : '';
  const nAr = AR.org[o.id]?.n?.reduce((a, x) => a + x, 0);
  return `<div class="ttv"><div class="tv-h">${signetImg(o.id, 48) || ''}<div><b>${esc(o.name)}</b><span>${o.bis ? `bis ${esc(o.bis)} · ` : rank ? `Rang ${rank} von ${nRank} · ` : ''}${fb.length} Fachbereiche${o.traeger ? ` · ${esc(o.traeger)}` : ''}</span></div></div>
    <div class="tv-k"><div><b>${fmt(v)}</b><span>Studierende ${sy(y)}</span></div><div><b>${pct(v / tot, 1)}</b><span>aller FH-Studierenden</span></div><div><b class="${(dl(10) || 0) >= 0 ? 'up' : 'dn'}">${sg(dl(10))}</b><span>in 10 Jahren</span></div></div>
    ${i - first >= 3 ? `<div class="tv-t">Entwicklung seit ${sy(STU.jahre[first])}</div>${area}` : ''}${pred.length && first > 0 ? `<div class="tv-more">Vorher vom BFS nur als ${pred.map((p) => esc(p.kurz)).join(', ')} (gesamt) ausgewiesen – Zeitreihe auf der Seite der Hochschule.</div>` : ''}
    <div class="tv-g"><div><div class="tv-t">Veränderung</div>${chg || '<span class="small muted">–</span>'}</div><div><div class="tv-t">Zusammensetzung</div>${split('Frauen', w / v, 'Männer', '#e8701a', '#9db4ca')}${split('Bachelor', 1 - m / v, 'Master', '#1f5fa8', '#7fb0e0')}</div></div>
    <div class="tv-t">Grösste Fachbereiche</div>${top}${fb.length > 5 ? `<div class="tv-more">+ ${fb.length - 5} weitere</div>` : ''}
    ${fin}<div class="tv-more">${wb ? `<span class="tv-wb" data-tip="Studierende in MAS, DAS, CAS ${sy(y)} (BFS). Klick: Studienangebot der Hochschule">${fmt(wb)} in der Weiterbildung (MAS, DAS, CAS)</span>` : ''}${nAr ? `${wb ? ' · ' : ''}${fmt(nAr)} ARAMIS-Projekte` : ''}</div></div>`;
}
function pageOrgs(a) {
  if (a === 'uh' || a === 'eth') return pageUhList(a);
  const y = lastYear(), mine = store.mine;
  let Y = y;
  const RK = currentOrgs().map((o) => ({ id: o.id, v: series({ org: o.id })[yi(y)] })).filter((d) => d.v > 0).sort((a, b) => b.v - a.v).map((d) => d.id);
  const ocard = (o, old) => { const s = series({ org: o.id }); const v = old ? s[yi(+o.bis.slice(0, 4))] : s[yi(Y)];
    const f = s.findIndex((x) => x > 0), own = f < 0 ? [] : s.slice(f); // sparkline only over the years the institution exists
    const sp = !old && own.length > 1 ? `<div class="spk">${spark(own, o.id === mine ? 'var(--accent)' : 'var(--brand)')}<small>${STU.jahre[f]}–${y}</small></div>` : '';
    const tip = orgTip(o, RK.indexOf(o.id) + 1, RK.length);
    return `<a class="orgcard ${o.id === mine ? 'me' : ''} ${old ? 'old' : ''}" href="#/org/${short(o.id)}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${logo(o)}<div><b>${esc(o.name)}</b>
      <div class="oc-r"><span>${old ? `bis ${esc(o.bis)} · ${fmt(v)} Stud.` : v ? `<b class="oc-n">${fmt(v)}</b> Stud. ${sy(Y)}` : `${sy(Y)} noch nicht einzeln ausgewiesen${o.von ? ` (ab ${esc(o.von)})` : ''}`}</span>${sp}</div></div></a>`; };
  main.innerHTML = band('<a href="#/">Start</a> › Hochschulen', 'Hochschulen', 'Die Fachhochschulen der Schweiz', 'Alle Hochschulen, die das BFS als Fachhochschule führt – mit Studierenden im Grundstudium (Bachelor, Master, Diplom) und ihrer Entwicklung seit 2000. Maus über eine Hochschule zeigt Verlauf, Zusammensetzung, Fachbereiche und Erlöse.')
    + `<div class="wrap page">${typeSwitch('fh')}<div class="orgs" id="orgs-cur">${currentOrgs().map((o) => ocard(o, false)).join('')}</div>
      ${secRace(y)}
      <h2 style="margin:30px 0 6px;font-size:1.2rem">Frühere Hochschulen und Verbünde</h2><p class="small muted" style="margin-bottom:12px">Aufgeteilt oder in Nachfolgern aufgegangen – ihre Zahlen bleiben für die Zeitreihen erhalten.</p>
      <div class="orgs">${pastOrgs().map((o) => ocard(o, true)).join('')}</div>
      <p class="srcline" style="margin-top:18px">${STU_SRC} · <a href="#/daten">ⓘ Methode</a></p>
      <h2 class="h-sub">Weitere Akteure der angewandten Forschung</h2>
      <div class="xorgs">${META.orgs.filter((o) => ['FH (affiliiert)', 'Forschung'].includes(o.typ)).map((o) => { const n = AR.org[o.id]?.n?.reduce((a, x) => a + x, 0) || 0;
        return `<a class="xorg" href="#/org/${short(o.id)}">${signetImg(o.id, 30) || ''}<span><b>${esc(o.kurz)}</b> ${o.name.startsWith(o.kurz) ? esc(o.name.slice(o.kurz.length).trim()) : esc(o.name)}<small>${o.typ === 'Forschung' ? 'Forschungsorganisation, keine FH' : 'affiliierte Schule der SUPSI'} · ${fmt(n)} Bundesprojekte seit 2000</small></span><i>→</i></a>`; }).join('')}</div>
      <p class="small muted">Ohne eigene BFS-Zahlen: die FFHS ist in den Zahlen der SUPSI enthalten, CSEM bildet nicht aus. Ihre Projekte zählen nicht zu den FH-Gesamtzahlen.</p>
      <div id="c-hkm" style="margin-top:var(--gap-sec)"></div><h2 class="h-sub">Spin-offs</h2><div id="c-spo"></div></div>`;
  homeRace(); spoAll($('#c-spo'));
  Promise.all([loadHK(), loadOrg()]).then(() => { const el = $('#c-hkm'); if (el && !el.childElementCount) drawHerkunftMatrix(el); });
}

// ---------- universities and ETH domain (ADR-016, stage 1): own list and page, never mixed into the FH totals
const typeSwitch = (cur) => `<nav class="typsw" aria-label="Hochschultyp"><span class="seg">${[['fh', 'Fachhochschulen', ''], ['uh', 'Universitäten', 'uh'], ['eth', 'ETH-Bereich', 'eth']]
  .map(([k, l, h]) => `<a href="#/hochschulen${h ? '/' + h : ''}"${k === cur ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</span></nav>`;
const UH_SRC = `Quellen: <a href="https://data.snf.ch" target="_blank" rel="noopener">SNF-Datenportal</a>, <a href="https://cordis.europa.eu" target="_blank" rel="noopener">CORDIS</a> (© Europäische Union, CC BY 4.0), <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS</a> · Zuordnung über Forschungsinstitution (SNF), Namen der Teilnehmenden (EU) und Kontaktadresse (ARAMIS)`;
// university logo (pipelines/fh_logos/uni.py) in the card box; abbreviation only where none was found
const uhLogo = (o, big = false) => { const u = META.uni_logos?.[String(o.id).split(':').pop()];
  return u ? `<div class="logo ${big ? 'big' : ''} ${u.hell ? 'dunkel' : ''}" role="img" aria-label="Logo ${esc(o.kurz)}"><img src="${esc(u.datei)}" alt="" loading="lazy"></div>` : logo(o, big); };
function pageUhList(a) {
  const T = a === 'eth' ? 'ETH-Bereich' : 'UH', yrs = META.uh_jahre || [];
  const L = (META.uh || []).filter((o) => o.typ === T).sort((x, y) => y.snf_lead - x.snf_lead);
  const oc = (o) => `<a class="orgcard" href="#/org/${short(o.id)}">${uhLogo(o)}<div><b>${esc(o.name)}</b>
    <div class="oc-r"><span data-tip="SNF-Projekte mit der Hochschule als Forschungsinstitution (Hauptinstitution), Start ab 2000"><b class="oc-n">${fmt(o.snf_lead)}</b> SNF-Projekte</span><div class="spk">${spark(o.snf_jahr)}<small>${yrs[0]}–${yrs.at(-1)}</small></div></div>
    ${uhBfsLine(o)}<div class="small muted">${fmt(META.uh_cordis?.[o.id] || 0)} EU-Projekte · ${fmt(META.uh_aramis?.[o.id] || 0)} ARAMIS-Projekte · ${esc(o.traeger)}</div></div></a>`;
  const V = META.typvergleich || {}, SL = { snf: 'SNF (Projekte mit Beteiligung)', cordis: 'EU-Programme (CORDIS)', aramis: 'ARAMIS (Bund, u. a. Innosuisse)' };
  main.innerHTML = band('<a href="#/">Start</a> › Hochschulen', 'Hochschulen', T === 'UH' ? 'Die kantonalen Universitäten' : 'Der ETH-Bereich',
    T === 'UH' ? 'Die zehn kantonalen Universitäten der Schweiz – mit ihren Forschungsprojekten bei SNF, EU und Bund seit 2000.' : 'ETH Zürich, EPFL und die vier Forschungsanstalten PSI, WSL, Empa und Eawag – mit ihren Forschungsprojekten bei SNF, EU und Bund seit 2000.')
    + `<div class="wrap page">${typeSwitch(a)}
      <p class="note">Projekte aus SNF, EU-Programmen und ARAMIS; Studierende, Personal und Kosten vom BFS (nicht für die vier Forschungsanstalten). Die FH-Zahlen bleiben davon unberührt – nichts wird über die Hochschultypen hinweg addiert (ADR-016).</p>
      <div class="orgs">${L.map(oc).join('')}</div><p class="srcline">${UH_SRC}</p>
      <h2 class="h-sub">Fachhochschulen, Universitäten und ETH-Bereich im Vergleich</h2><div id="c-tv"></div><h2 class="h-sub">Spin-offs</h2><div id="c-spo"></div></div>`;
  spoAll($('#c-spo'));
  card($('#c-tv'), { title: 'Wie viele Projekte haben Beteiligte aus welchem Hochschultyp?', sub: 'Projekte mit Start ab 2000, je Quelle; ein Projekt mit mehreren Typen zählt bei jedem',
    srcline: UH_SRC,
    draw: (b) => { b.innerHTML = tableHtml(['Quelle', 'Fachhochschulen', 'Universitäten', 'ETH-Bereich', 'davon FH zusammen mit UH/ETH'],
      Object.entries(V).map(([k, v]) => [SL[k] || k, fmt(v.FH), fmt(v.UH), fmt(v['ETH-Bereich']), fmt(v['FH+UH/ETH'])]))
      + '<p class="small muted">«Fachhochschulen» = öffentliche und private FH ohne CSEM. SNF: Beteiligung als Hauptinstitution oder über Gesuchstellende und Partner (diese nach heutiger Zugehörigkeit).</p>'; } });
}
// BFS key figures of a university (SHIS-STUD, SHIS-PERS, HSFIN; build_app.uh_bfs) – own series, never added to FH figures (ADR-016)
const UB = () => META.uh_bfs || {};
const ubO = (o) => UB().org?.[o.id];
const UB_SRC = () => { const p = UB().prov || {}; return `Quelle: <a href="https://www.bfs.admin.ch/bfs/de/home/statistiken/bildung-wissenschaft/personen-ausbildung/tertiaerstufe-hochschulen/universitaere.html" target="_blank" rel="noopener">BFS, Hochschulstatistik (SHIS)</a>${p.personal ? ` · abgerufen ${esc(p.personal.abruf)}` : ''}`; };
function uhBfsLine(o) {
  const b = ubO(o); if (!b) return '';
  return `<div class="small">${fmt(b.stu.at(-1))} Studierende ${sy(UB().jahre_stu.at(-1))} · ${fmt(Math.round(b.vzae.at(-1)))} VZÄ Personal ${UB().jahre_pers.at(-1)}</div>`;
}
function uhBfsTiles(o) {
  const b = ubO(o); if (!b) return '<p class="note small">Für die Forschungsanstalten des ETH-Bereichs führt das BFS keine Hochschulstatistik (Studierende, Personal, Kosten).</p>';
  const ys = UB().jahre_stu, yp = UB().jahre_pers, yk = UB().jahre_kosten, n = ys.length - 1, i15 = ys.indexOf(2015);
  const ch = i15 >= 0 && b.stu[i15] ? b.stu[n] / b.stu[i15] - 1 : null, pw = b.prof.at(-1) ? b.prof_w.at(-1) / b.prof.at(-1) : null;
  return `<div class="tiles">
    <div class="tile"><div class="v">${fmt(b.stu[n])}</div><div class="l">Studierende ${sy(ys[n])}</div><div class="d">${ch == null ? '' : `${ch >= 0 ? '+' : ''}${pct(ch, 0)} seit ${sy(2015)} · `}${pct(b.stu_w[n] / b.stu[n], 0)} Frauen</div></div>
    <div class="tile"><div class="v">${fmt(Math.round(b.vzae.at(-1)))}</div><div class="l">Vollzeitäquivalente Personal ${yp.at(-1)}</div><div class="d">${fmt(b.pers.at(-1))} Personen</div></div>
    <div class="tile"><div class="v">${pw == null ? '–' : pct(pw, 0)}</div><div class="l">Frauenanteil Professuren</div><div class="d">${fmt(b.prof_w.at(-1))} von ${fmt(b.prof.at(-1))} Personen, ${yp.at(-1)}</div></div>
    <div class="tile"><div class="v">${fmt(Math.round(b.kosten.at(-1)))} Mio.</div><div class="l">CHF Vollkosten ${yk.at(-1)}</div><div class="d">Lehre, Forschung, Weiterbildung, Dienstleistungen</div></div></div>
    <p class="srcline" style="border:0;margin:0 0 14px">${UB_SRC()} · <a href="#" id="ti-ub">ⓘ Methode</a></p>`;
}
function uhBfsCards(o) {
  const b = ubO(o); if (!b) return;
  const U = UB(), ys = U.jahre_stu, yp = U.jahre_pers, yk = U.jahre_kosten, src = UB_SRC(), S = ['bfs-shis-uh'];
  $('#ti-ub')?.addEventListener('click', (e) => { e.preventDefault(); info([], S); });
  const lab = ys.map(sy);
  card($('#c-b1'), { title: `Wie haben sich die Studierenden der ${o.kurz} entwickelt?`, sub: 'Wintersemester, alle Studienstufen, seit 2000', src: S, srcline: src,
    draw: (el) => line(el, lab, [{ label: 'Total', values: b.stu, color: 'var(--brand)', strong: true }, { label: 'Frauen', values: b.stu_w, color: 'var(--accent)' }, { label: 'Doktorat', values: b.stu_dok, color: 'var(--grey-mark)' }]),
    table: () => tableHtml(['Studienjahr', 'Total', 'Frauen', 'Doktorat'], ys.map((y, i) => [sy(y), fmt(b.stu[i]), fmt(b.stu_w[i]), fmt(b.stu_dok[i])])) });
  card($('#c-b2'), { title: 'Wie viel Personal arbeitet hier?', sub: 'Vollzeitäquivalente (VZÄ) und Personen, seit 2000', src: S, srcline: src,
    draw: (el) => line(el, yp, [{ label: 'Personen', values: b.pers, color: 'var(--grey-mark)' }, { label: 'VZÄ', values: b.vzae, color: 'var(--brand)', strong: true }], { valueFmt: (v) => fmt(Math.round(v)) }),
    table: () => tableHtml(['Jahr', 'VZÄ', 'Personen'], yp.map((y, i) => [y, fmt(Math.round(b.vzae[i])), fmt(b.pers[i])])) });
  card($('#c-b3'), { title: 'Wer arbeitet hier?', sub: `Personal nach Kategorie, VZÄ ${yp.at(-1)}`, src: S, srcline: src,
    draw: (el) => barsH(el, b.kat.map(([l, v, p]) => ({ id: l, label: l, value: v, extra: `${fmt(p)} Personen` })), { unit: 'VZÄ', valueFmt: (v) => fmt(Math.round(v)), labelW: 300 }),
    table: () => tableHtml(['Kategorie', 'VZÄ', 'Personen'], b.kat.map(([l, v, p]) => [l, fmt(Math.round(v)), fmt(p)])) });
  card($('#c-b4'), { title: 'Wofür werden die Mittel eingesetzt?', sub: `Vollkosten nach Leistung, Mio. CHF ${yk.at(-1)}`, src: S, srcline: src,
    draw: (el) => barsH(el, [...b.lei].sort((x, y) => y[1] - x[1]).map(([l, v]) => ({ id: l, label: l, value: v })), { unit: 'Mio. CHF', valueFmt: (v) => fmt(Math.round(v)), labelW: 210 }),
    table: () => tableHtml(['Leistung', 'Mio. CHF'], b.lei.map(([l, v]) => [l, fmt(Math.round(v))]).concat([['Total', fmt(Math.round(b.kosten.at(-1)))]])) });
}
function pageUh(o) {
  const yrs = META.uh_jahre || [], eth = o.typ === 'ETH-Bereich', k = eth ? 'eth' : 'uh';
  const nS = META.uh_snf?.[o.id] || 0, nE = META.uh_cordis?.[o.id] || 0, nA = META.uh_aramis?.[o.id] || 0;
  main.innerHTML = band(`<a href="#/">Start</a> › <a href="#/hochschulen/${k}">Hochschulen</a> › ${esc(o.kurz)}`, `${eth ? 'ETH-Bereich' : 'Universität'} · ${esc(o.traeger)}`, esc(o.name),
    `Forschungsprojekte der ${esc(o.kurz)} bei SNF, EU und Bund seit 2000.`)
    + `<div class="wrap page">${typeSwitch(k)}<div class="tiles">
      <div class="tile"><div class="v">${fmt(o.snf_lead)}</div><div class="l">SNF-Projekte als Hauptinstitution</div><div class="d">${fmt(nS)} mit Beteiligung, seit 2000</div></div>
      <div class="tile"><div class="v">${fmt(o.snf_chf / 1e6)} Mio.</div><div class="l">CHF vom SNF bewilligt</div><div class="d">Projekte als Hauptinstitution</div></div>
      <div class="tile"><div class="v">${fmt(nE)}</div><div class="l">EU-Projekte</div><div class="d">Forschungsrahmenprogramme FP5 – Horizon Europe</div></div>
      <div class="tile"><div class="v">${fmt(nA)}</div><div class="l">ARAMIS-Projekte</div><div class="d">Bund, u. a. Innosuisse</div></div></div>
      ${uhBfsTiles(o)}
      <p class="note small">Fakultäten und Publikationen folgen. Zusammenfassungen der Projekte stehen beim SNF bzw. in CORDIS (verlinkt).</p>
      <div class="grid2"><div id="c-b1"></div><div id="c-b2"></div></div><div class="grid2"><div id="c-b3"></div><div id="c-b4"></div></div>
      <div id="c-u1"></div><div id="c-spo"></div><div id="c4"></div></div>`;
  uhBfsCards(o); spoOrg($('#c-spo'), o);
  const W = 760, H = 180, mx = Math.max(...o.snf_jahr, 1), bw = (W - 40) / Math.max(yrs.length, 1);
  card($('#c-u1'), { title: `Wie viele SNF-Projekte leitet die ${o.kurz}?`, sub: 'Projekte mit der Hochschule als Forschungsinstitution, nach Startjahr', srcline: 'Quelle: <a href="https://data.snf.ch" target="_blank" rel="noopener">SNF-Datenportal</a>',
    draw: (b) => { b.innerHTML = `<svg viewBox="0 0 ${W} ${H + 22}" style="width:100%" role="img" aria-label="SNF-Projekte nach Startjahr">${o.snf_jahr.map((v, i) => { const h = (H - 10) * v / mx;
      return `<rect x="${36 + i * bw + 1}" y="${H - h}" width="${Math.max(bw - 2, 1)}" height="${h}" rx="2" fill="var(--brand)" data-tip="${yrs[i]}: ${fmt(v)} Projekte"/>`; }).join('')}
      ${yrs.filter((y) => y % 5 === 0).map((y) => `<text x="${36 + (y - yrs[0]) * bw + bw / 2}" y="${H + 16}" text-anchor="middle" font-size="11" fill="var(--muted)">${y}</text>`).join('')}
      <text x="30" y="14" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(mx)}</text><line x1="36" x2="${W}" y1="${H}" y2="${H}" stroke="var(--line)"/></svg>`; },
    table: () => tableHtml(['Startjahr', 'Projekte'], yrs.map((y, i) => [y, fmt(o.snf_jahr[i])])) });
  projectList($('#c4'), o);
}

function pageOrg(id) {
  const o = orgById(`org:${id}`); if (!o) return notFound();
  if (isUH(o)) return pageUh(o);
  const y = lastYear(), s = series({ org: o.id }), wb = series({ org: o.id, stufen: ['weiterbildung'] }), w = series({ org: o.id, frauen: true });
  const first = s.findIndex((v) => v > 0), lastI = o.bis ? yi(+o.bis.slice(0, 4)) : s.length - 1;
  const base = Math.max(first, yi(2015)), ch = s[base] ? s[lastI] / s[base] - 1 : null;
  const pred = META.orgs.filter((x) => x.nachfolger.includes(o.id));
  const ar = AR.org[o.id];
  // affiliated school without own BFS code (FFHS → SUPSI, ADR-009): own projects, statistics only at the parent FH
  const aff = (/affiliiert/i.test(o.traeger || '') || o.typ === 'Forschung') && !s.some((v) => v > 0);
  main.innerHTML = band(`<a href="#/">Start</a> › <a href="#/hochschulen">Hochschulen</a> › ${esc(o.kurz)}`, `${o.typ === 'Forschung' ? 'Forschungsorganisation' : 'Hochschule'} · ${esc(o.traeger || '')}`, o.logo ? `<span class="titlerow">${logo(o, true)}<span>${esc(o.name)}</span></span>` : esc(o.name),
    [o.bem, pred.length ? `Vorgänger: ${pred.map((p) => `<a href="#/org/${short(p.id)}">${esc(p.kurz)}</a>`).join(', ')}` : '',
      o.nachfolger.length ? `Nachfolger: ${o.nachfolger.map((n) => `<a href="#/org/${short(n)}">${esc(orgById(n)?.kurz || n)}</a>`).join(', ')}` : ''].filter(Boolean).map(esc2).join(' · '))
    + (aff ? affBlock(o) : `<div class="wrap page"><div class="tiles">
      <div class="tile"><div class="v">${fmt(s[lastI])}</div><div class="l">Studierende ${sy(STU.jahre[lastI])}</div><div class="d">Bachelor, Master, Diplom</div></div>
      <div class="tile"><div class="v">${ch == null ? '–' : (ch >= 0 ? '+' : '') + pct(ch, 0)}</div><div class="l">Veränderung seit ${sy(STU.jahre[base])}</div><div class="d">Grundstudium</div></div>
      <div class="tile"><div class="v">${pct(w[lastI] / s[lastI], 0)}</div><div class="l">Frauenanteil</div><div class="d">Grundstudium ${sy(STU.jahre[lastI])}</div></div>
      <div class="tile"><div class="v">${fmt(wb[lastI])}</div><div class="l">in der Weiterbildung</div><div class="d">${sy(STU.jahre[lastI])}</div></div></div>
      <p class="srcline" style="border:0;margin:0 0 14px">${STU_SRC} · <a href="#" id="ti">ⓘ Methode</a></p>${logoSrc(o)}<div id="nwbox">${nwOrgBox(o)}</div>
      <div class="grid2"><div id="c1"></div><div id="c2"></div></div><div id="c5"></div><div id="c-hk"></div><div class="grid2"><div id="c3"></div><div id="c3b"></div></div><div id="c-spo"></div><div id="c4"></div><div id="c-sa"></div><div id="c6"></div></div>`);
  spoOrg($('#c-spo'), o);
  if (aff) { if (ar) { orgArCards(o, ar); projectList($('#c4'), o); } if (o.typ === 'Forschung') researchCards(o); return; }
  finReports(null, $('#c6'), o.id);
  loadOrg().then(() => { const b = $('#nwbox'); if (b) b.innerHTML = nwOrgBox(o); });
  Promise.all([loadHK(), loadGeo(), loadOrg()]).then(() => { const el = $('#c-hk'); if (el && !el.childElementCount) drawHerkunft(el, o); });
  $('#ti').onclick = (e) => { e.preventDefault(); info(['K-STU-01', 'K-STU-05'], ['bfs-shis-studierende']); };
  const yrs = STU.jahre, cut = (a) => a.map((v, i) => (i < first || i > lastI ? null : v));
  const predSer = pred.map((p) => { const v = series({ org: p.id, stufen: GRUND }), sib = p.nachfolger.filter((n) => n !== o.id).map((n) => orgById(n)?.kurz || n);
    const vals = v.map((x, i) => (i < first && x > 0 ? x : null));
    return { label: `${p.kurz} (Vorgänger${sib.length ? ', inkl. ' + sib.join(', ') : ''})`, values: vals,
      note: `Bis ${esc(p.bis)} weist das BFS nur die ${esc(p.name || p.kurz)} als Ganzes aus${sib.length ? ` – zusammen mit ${esc(sib.join(' und '))}` : ''}; die ${esc(o.kurz)} erscheint erst ab ${esc(o.von)} einzeln. Die gestrichelte Linie zeigt deshalb den Vorgänger, nicht die ${esc(o.kurz)} allein.` }; }).filter((p) => p.values.some((x) => x != null));
  card($('#c1'), { title: `Wie haben sich die Studierenden der ${o.kurz} entwickelt?`, sub: 'Wintersemester, seit 2000', kz: ['K-STU-01', 'K-STU-05'], src: ['bfs-shis-studierende'], srcline: STU_SRC,
    // BFS reports a merged predecessor until the split (ZFH → ZHAW, ZHdK, HWZ in 2023/24; FHO → OST, FHGR in 2020/21): show it dashed, clearly labelled
    draw: (b) => { line(b, yrs, [...predSer.map((p) => ({ label: p.label, values: p.values, color: 'var(--grey-mark, #9aa5ae)', dash: true })),
      { label: 'Grundstudium', values: cut(s), color: 'var(--brand)', strong: true }, { label: 'Weiterbildung', values: cut(wb), color: 'var(--faint)' }], { unit: 'Studierende' });
      if (predSer.length) b.insertAdjacentHTML('beforeend', `<p class="note small">${predSer.map((p) => p.note).join(' ')}</p>`); },
    table: () => tableHtml(['Studienjahr', 'Grundstudium', 'davon Frauen', 'Weiterbildung', ...predSer.map((p) => p.label)], yrs.map((yy, k) => [sy(yy), k >= first ? s[k] : '', k >= first ? w[k] : '', k >= first ? wb[k] : '', ...predSer.map((p) => p.values[k] ?? '')]).filter((r, k) => k <= lastI && r.slice(1).some((v) => v !== ''))) });
  // Fachbereiche with a year switch: fixed scale over all years, so growth and shrinkage are visible
  const fbSer = META.themen.map((t) => ({ id: t.id, label: t.label, v: series({ org: o.id, thema: t.id }) }));
  const fbYears = STU.jahre.filter((_, k) => k >= first && k <= lastI), fbMax = Math.max(1, ...fbSer.flatMap((d) => d.v.filter((_, k) => k >= first && k <= lastI)));
  const fbAt = (y) => { const k = yi(y), r = fbSer.map((d) => ({ id: d.id, label: d.label, value: d.v[k] })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value); return { r, tot: r.reduce((a, d) => a + d.value, 0) }; };
  let fbY = STU.jahre[lastI];
  const c2 = card($('#c2'), { title: 'In welchen Fachbereichen studieren sie?', sub: `Grundstudium, Anteil an der Hochschule · Massstab über alle Jahre gleich`, kz: ['K-STU-01', 'K-STU-02'], src: ['bfs-shis-studierende'], srcline: STU_SRC,
    draw: (b) => { b.innerHTML = '<div class="ysw-wrap"></div><div class="fbc"></div>';
      const paint = (y) => { fbY = y; const { r, tot } = fbAt(y); barsH($('.fbc', b), r.map((d) => ({ ...d, label: shortTheme(d.label), href: `#/thema/${d.id}`, extra: pct(d.value / tot) })), { unit: 'Studierende', maxV: fbMax }); };
      if (fbYears.length > 1) yearSwitch($('.ysw-wrap', b), fbYears, fbY, paint); paint(fbY); },
    table: () => { const { r, tot } = fbAt(fbY); return `<p class="small muted">Studienjahr ${sy(fbY)}</p>` + tableHtml(['Fachbereich', 'Studierende', 'Anteil %'], r.map((d) => [d.label, d.value, fmt(100 * d.value / tot, 1)])); } });
  if (ar) {
    orgArCards(o, ar);
    projectList($('#c4'), o);
    orgChart($('#c5'), o);
  }
  if (META.arbeiten?.[o.id]) thesisCard($('#c-sa'), o);
}

// student theses from the FH repository (ADR-012): topics and activity of teaching; no student names
const TH_STOP = new Set(('der die das und oder für von mit im in am an auf aus bei zur zum zu den dem des ein eine einer eines einem einen als ist wie was wird werden '
  + 'the of and for in on to with a an by from at as is are how what case study analysis entwicklung untersuchung konzept bachelorarbeit masterarbeit thesis '
  + 'di e il la le lo gli i del della delle dei degli per con un una nel nella sul sulla da al alla ai tra come caso studio analisi '
  + 'beispiel einfluss anhand bezug unter durch über nach sowie möglichkeiten bedeutung schweiz swiss switzerland schweizer based using towards within zwischen kontext rolle auswirkungen hinblick dans pour avec des les une sur svizzera ticino ticinese').split(' '));
async function thesisCard(el, o) {
  const k = short(o.id), D = await (await fetch(`data/arbeiten/${k}.json`)).json();
  const all = D.zeilen.map(([t, y, l, d, u]) => ({ t, y, l: D.abschluss[l], d: D.dep[d], u, q: t.toLowerCase() }));
  const F = { q: '', l: null, d: null, w: null, y0: null, y1: null };
  const years = [...new Set(all.map((x) => x.y))].sort((a, b) => a - b);
  const pass = (x, skip) => (!F.q || x.q.includes(F.q)) && (skip === 'l' || !F.l || x.l === F.l) && (skip === 'd' || !F.d || x.d === F.d)
    && (!F.w || x.q.split(/[^\p{L}\p{N}]+/u).includes(F.w)) && (skip === 'y' || F.y0 == null || (x.y >= F.y0 && x.y <= F.y1));
  const LC = { Bachelor: '#1f5fa8', Master: '#7fb069', 'ohne Angabe': '#b9c3ca' };
  card(el, { title: `Studentische Arbeiten der ${o.kurz}`, sub: `${fmt(all.length)} Bachelor- und Masterarbeiten seit 2000 im Repositorium der ${o.kurz} – wozu wird in der Lehre gearbeitet? Begriff anklicken zum Filtern`,
    src: [], srcline: `Quelle: ${esc(D.quelle)} (Repositorium der Hochschule, OAI-PMH), abgerufen ${dat(D.stand)} · nur veröffentlichte Arbeiten, die Abdeckung schwankt nach Departement und Jahr · ohne Namen der Studierenden · ohne Pädagogische Hochschule`,
    draw: (b) => {
      b.innerHTML = `<div class="pf2"><div class="pf2-top"><label class="pf2-q"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg>
          <input type="search" placeholder="Titel oder Stichwort …" aria-label="Arbeiten durchsuchen"></label><span class="pf-n" aria-live="polite"></span><button type="button" class="pf-reset" hidden>Zurücksetzen</button></div>
        <div class="pf2-grid"><div class="pf2-y"><div class="pf2-lab">Jahr <small>Klick = Jahr · Shift+Klick = Zeitraum</small></div><div class="pf-hist" role="group" aria-label="Jahr"></div>
          <div class="hist-leg">${D.abschluss.map((l) => `<span><i style="background:${LC[l]}"></i>${l}</span>`).join('')}</div></div><div class="pf-facets pf2-f"></div></div>
        <div class="pf2-lab" style="margin-top:10px">Häufigste Begriffe in den Titeln</div><div class="thw"></div></div><ul class="plist pscroll"></ul>`;
      const ul = $('.plist', b), hist = $('.pf-hist', b), fac = $('.pf-facets', b), nEl = $('.pf-n', b), reset = $('.pf-reset', b), tw = $('.thw', b);
      let f = all, shown = 0;
      const more = () => { ul.insertAdjacentHTML('beforeend', f.slice(shown, shown + 40).map((x) => `<li><div class="pt"><b>${esc(x.t || '(ohne Titel)')}</b>${x.l !== 'ohne Angabe' ? `<span class="pl-src" style="background:#f1f3f5;color:#4a5963">${esc(x.l)}</span>` : ''}${x.u ? `<a class="arl" href="${esc(x.u)}" target="_blank" rel="noopener" aria-label="Im Repositorium öffnen">↗</a>` : ''}</div><span>${x.y}${x.d !== 'nicht zuordenbar' ? ` · ${esc(x.d)}` : ''}</span></li>`).join('')); shown = Math.min(f.length, shown + 40); };
      const render = () => {
        f = all.filter((x) => pass(x));
        const fy = all.filter((x) => pass(x, 'y')), cnt = Object.fromEntries(years.map((y) => [y, { Bachelor: 0, Master: 0, 'ohne Angabe': 0 }]));
        fy.forEach((x) => cnt[x.y][x.l]++);
        const mx = Math.max(1, ...years.map((y) => Object.values(cnt[y]).reduce((a, v) => a + v, 0)));
        hist.innerHTML = years.map((y) => { const c = cnt[y], t = c.Bachelor + c.Master + c['ohne Angabe'], on = F.y0 == null || (y >= F.y0 && y <= F.y1);
          return `<button type="button" data-y="${y}" class="${on ? '' : 'off'}" data-tip="<b>${y}</b>: ${fmt(t)} Arbeiten<br>Bachelor ${fmt(c.Bachelor)} · Master ${fmt(c.Master)}${c['ohne Angabe'] ? ` · ohne Angabe ${fmt(c['ohne Angabe'])}` : ''}" aria-label="${y}: ${t} Arbeiten"><b class="stk">${['ohne Angabe', 'Master', 'Bachelor'].map((l) => `<i style="background:${LC[l]};height:${c[l] ? Math.max(2, 40 * c[l] / mx).toFixed(1) : 0}px"></i>`).join('')}</b>${y % 5 === 0 ? `<span>${y}</span>` : ''}</button>`; }).join('');
        const facet = (key, lab, fld) => { const cc = {}; all.filter((x) => pass(x, key)).forEach((x) => { cc[x[fld]] = (cc[x[fld]] || 0) + 1; });
          const vals = Object.entries(cc).sort((a, c) => c[1] - a[1]); if (vals.length < 2 && !F[key]) return '';
          return `<div class="pf2-lab">${lab}</div><span class="chips" role="group" aria-label="${lab}"><button type="button" data-k="${key}" data-v="" aria-pressed="${!F[key]}">alle</button>${vals.map(([v, n]) => `<button type="button" data-k="${key}" data-v="${esc(v)}" aria-pressed="${F[key] === v}">${esc(v.replace(/^Departement |^Hochschule für /, ''))} <small>${fmt(n)}</small></button>`).join('')}</span>`; };
        fac.innerHTML = facet('l', 'Abschluss', 'l') + facet('d', 'Departement', 'd');
        // top title words under the current filter (topics)
        const wc = new Map(); f.forEach((x) => new Set(x.q.split(/[^\p{L}\p{N}]+/u)).forEach((w) => { if (w.length > 3 && !TH_STOP.has(w) && !/^\d+$/.test(w)) wc.set(w, (wc.get(w) || 0) + 1); }));
        const top = [...wc].sort((a, c) => c[1] - a[1]).slice(0, 28), tm = top[0]?.[1] || 1;
        tw.innerHTML = (F.w ? `<button type="button" class="on" data-w="">${esc(F.w)} ×</button>` : '') + top.filter(([w]) => w !== F.w).map(([w, n]) => `<button type="button" data-w="${esc(w)}" style="font-size:${(0.76 + 0.4 * n / tm).toFixed(2)}rem" data-tip="«${esc(w)}» in ${fmt(n)} Titeln">${esc(w)}</button>`).join('');
        nEl.innerHTML = `<b>${fmt(f.length)}</b> von ${fmt(all.length)}${F.y0 != null ? ` · ${F.y0 === F.y1 ? F.y0 : `${F.y0}–${F.y1}`}` : ''}`;
        reset.hidden = !(F.q || F.l || F.d || F.w || F.y0 != null);
        ul.innerHTML = f.length ? '' : '<li class="muted">Keine Arbeiten für diese Auswahl</li>'; shown = 0; ul.scrollTop = 0; more();
      };
      fac.onclick = (e) => { const c = e.target.closest('[data-k]'); if (!c) return; F[c.dataset.k] = c.dataset.v || null; render(); };
      tw.onclick = (e) => { const c = e.target.closest('[data-w]'); if (!c) return; F.w = c.dataset.w || null; render(); };
      hist.onclick = (e) => { const bt = e.target.closest('button[data-y]'); if (!bt) return; const y = +bt.dataset.y;
        if (e.shiftKey && F.y0 != null) { F.y0 = Math.min(F.y0, y); F.y1 = Math.max(F.y1, y); } else if (F.y0 === y && F.y1 === y) { F.y0 = F.y1 = null; } else { F.y0 = F.y1 = y; } render(); };
      $('input', b).oninput = (e) => { F.q = e.target.value.toLowerCase(); render(); };
      reset.onclick = () => { Object.assign(F, { q: '', l: null, d: null, w: null, y0: null, y1: null }); $('input', b).value = ''; render(); };
      ul.onscroll = () => { if (ul.scrollTop + ul.clientHeight > ul.scrollHeight - 200) more(); };
      render();
    },
    table: () => tableHtml(['Jahr', 'Bachelor', 'Master', 'ohne Angabe'], years.slice().reverse().map((y) => [y, ...D.abschluss.map((l) => all.filter((x) => x.y === y && x.l === l).length)])),
  });
}
function affBlock(o) {
  if (o.typ === 'Forschung') return `<div class="wrap page"><div class="affbox"><div><b>Forschungsorganisation – keine Fachhochschule</b>
    <p>${esc(o.kurz)} ist eine private Forschungs- und Technologieorganisation, die der Bund als Forschungseinrichtung von nationaler Bedeutung unterstützt (Art. 15 FIFG). Sie bildet nicht aus; es gibt deshalb keine Studierenden- oder Finanzzahlen des BFS.
    Der Kompass führt ${esc(o.kurz)} als wichtigen Akteur der angewandten Forschung: Projekte, Themen und die Zusammenarbeit mit den Fachhochschulen. In den Gesamtzahlen der FH-Projekte ist ${esc(o.kurz)} nicht enthalten.</p>
    <p class="small muted">Quellen: <a href="https://www.csem.ch" target="_blank" rel="noopener">csem.ch</a> · <a href="https://www.sbfi.admin.ch/sbfi/de/home/forschung-und-innovation/forschung-und-innovation-in-der-schweiz/forschungseinrichtungen-von-nationaler-bedeutung.html" target="_blank" rel="noopener">SBFI, Forschungseinrichtungen von nationaler Bedeutung</a> · Projekte: <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS</a></p></div></div>
    <div class="grid2"><div id="c3"></div><div id="c3b"></div></div><div class="grid2"><div id="c-th"></div><div id="c-fh"></div></div><div id="c4"></div></div>`;
  const par = /SUPSI/.test(o.traeger || '') ? orgById('org:supsi') : null;
  return `<div class="wrap page"><div class="affbox">${par ? signetImg(par.id, 34) : ''}<div><b>Affiliierte Schule${par ? ` der <a href="#/org/${short(par.id)}">${esc(par.kurz)}</a>` : ''}</b>
    <p>Die ${esc(o.kurz)} ist eine eigene Organisation (Stiftung) und wird hier eigenständig geführt: Ihre Projekte zählen nur bei der ${esc(o.kurz)}, nicht bei der ${par ? esc(par.kurz) : 'Mutterhochschule'}.
    Studierende, Personal und Finanzen weist das BFS nicht separat aus – sie sind in den Zahlen der ${par ? `<a href="#/org/${short(par.id)}">${esc(par.kurz)}</a>` : 'Mutterhochschule'} enthalten. Die institutionelle Akkreditierung (2021–2028) gilt für die ${par ? esc(par.kurz) : 'Mutterhochschule'} mit der ${esc(o.kurz)}.</p>
    <p class="small muted">Quellen: <a href="https://www.supsi.ch/en/rinnovato-l-accordo-di-affiliazione-tra-la-supsi-e-la-ffhs" target="_blank" rel="noopener">SUPSI, Affiliationsvertrag</a> · <a href="https://www.ffhs.ch/en/ffhs/portrait" target="_blank" rel="noopener">FFHS, Porträt</a> · BFS: keine eigene Hochschulkategorie</p></div></div>
    <div class="grid2"><div id="c3"></div><div id="c3b"></div></div><div id="c4"></div></div>`;
}
async function researchCards(o) {
  PRJ ??= await fetch('data/projekte.json').then((r) => r.json());
  const I = Object.fromEntries(PRJ.felder.map((f, i) => [f, i])), W = PRJ.werte, oi = W.org.indexOf(o.id), Z = PRJ.zeilen.filter((z) => z[I.org] === oi);
  const th = {}; Z.forEach((z) => { const t = W.th[z[I.th]]; th[t] = (th[t] || 0) + 1; });
  const rows = Object.entries(th).sort((a, b) => b[1] - a[1]), tot = Z.length;
  const PSRC = `Quelle: <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS – www.aramis.admin.ch</a> · Thema: Innosuisse-Förderbereich aus der Projektnummer, sonst ARAMIS-Bereich`;
  card($('#c-th'), { title: `In welchen Themen forscht ${o.kurz}?`, sub: `${fmt(tot)} Projekte seit 2000 nach Thema · im Vergleich: Anteil des Themas bei den FH-Projekten`, kz: ['K-PRJ-07'], src: ['aramis'], srcline: PSRC,
    draw: (b) => { const fhZ = PRJ.zeilen.filter((z) => z[I.src] !== 1 && !isResearch(W.org[z[I.org]])), fth = {}; fhZ.forEach((z) => { const t = W.th[z[I.th]]; fth[t] = (fth[t] || 0) + 1; });
      barsH(b, rows.slice(0, 10).map(([t, n]) => ({ label: t, value: n, extra: `${pct(n / tot, 0)} · FH ${pct((fth[t] || 0) / fhZ.length, 0)}` })), { unit: 'Projekte' }); },
    table: () => tableHtml(['Thema', 'Projekte', 'Anteil %'], rows.map(([t, n]) => [t, n, fmt(100 * n / tot, 1)])) });
  // joint projects with FHs: ARAMIS participants (project pages, still being fetched) – FH named next to CSEM
  const el = $('#c-fh'); if (!el) return;
  let P = null; try { P = await fetch('data/partner.json').then((r) => r.json()); } catch { /* no partner data */ }
  const me = P?.orgs?.find((x) => x.id === o.id);
  const fhN = {}; (me?.p || []).forEach((i) => (P.projekte[i]?.[3] || []).forEach((f) => { fhN[f] = (fhN[f] || 0) + 1; }));
  const fr = Object.entries(fhN).sort((a, b) => b[1] - a[1]);
  card(el, { title: `Mit welchen Fachhochschulen arbeitet ${o.kurz}?`, sub: 'Gemeinsame Projekte laut ARAMIS-Beteiligten · die Beteiligten werden schrittweise abgerufen, die Zahl wächst noch', kz: ['K-PRJ-06'], src: ['aramis'], srcline: PSRC,
    draw: (b) => { if (!fr.length) { b.innerHTML = '<p class="muted">Noch keine gemeinsamen Projekte erfasst.</p>'; return; }
      barsH(b, fr.map(([f, n]) => ({ label: orgById(f)?.kurz || f, value: n, href: `#/org/${short(f)}` })), { unit: 'gemeinsame Projekte' });
      b.insertAdjacentHTML('beforeend', `<p class="small"><a href="#/partner/${encodeURIComponent(o.id)}">Alle gemeinsamen Projekte auf der Partnerseite →</a></p>`); },
    table: () => tableHtml(['Fachhochschule', 'gemeinsame Projekte'], fr.map(([f, n]) => [orgById(f)?.kurz || f, n])) });
}
function orgArCards(o, ar) {
  {
    card($('#c3'), { title: `Wie viele Bundesprojekte mit der ${o.kurz} starten pro Jahr?`, sub: 'In ARAMIS erfasste Projekte mit FH-Kontakt, nach Startjahr (vor allem Innosuisse)', kz: ['K-PRJ-06'], src: ['aramis'], srcline: AR_SRC,
      draw: (b) => { cols(b, AR.jahre, ar.n, { unit: 'Projekte', hatchFrom: 2023 }); b.insertAdjacentHTML('beforeend', '<p class="warn">Ab 2023 untererfasst (schraffiert): neuere Innosuisse-Einträge nennen oft nur Person oder Firma als Kontakt. Vollständige Zuordnung über die «Beteiligten» ist in Arbeit.</p>'); },
      table: () => tableHtml(['Startjahr', 'Projekte', 'Bewilligte Gesamtkosten CHF'], AR.jahre.map((yy, k) => [String(yy), ar.n[k], ar.chf[k]])) });
    const gg = Object.entries(ar.geldgeber || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.charAt(0) + k.slice(1).toLowerCase()} ${fmt(v)}`).join(', ');
    card($('#c3b'), { title: `Wie viel Geld ist bewilligt?`, sub: `Bewilligte Gesamtkosten der Projekte nach Startjahr, CHF · Geldgeber: ${esc(gg)}`, kz: ['K-PRJ-06'], src: ['aramis'], srcline: AR_SRC,
      draw: (b) => cols(b, AR.jahre, ar.chf.map((v) => v || 0), { unit: '', valueFmt: chf, axisFmt: (v) => (v >= 1e6 ? `${fmt(v / 1e6, v % 1e6 ? 1 : 0)} Mio.` : fmt(v)), hatchFrom: 2023, integer: false }),
      table: () => tableHtml(['Startjahr', 'Projekte', 'Bewilligte Gesamtkosten CHF'], AR.jahre.map((yy, k) => [String(yy), ar.n[k], ar.chf[k]])) });
  }
}
const esc2 = (s) => (s.includes('<a ') ? s : esc(s));
const shortTheme = (l) => l.replace('Architektur, Bau- und Planungswesen', 'Architektur, Bau').replace('Wirtschaft und Dienstleistungen', 'Wirtschaft').replace('Musik, Theater und andere Künste', 'Musik, Theater, Kunst').replace('Chemie und Life Sciences', 'Chemie, Life Sc.').replace('Land- und Forstwirtschaft', 'Land-, Forstw.').replace('Angewandte ', 'Angew. ');

// ---------- project list: hover = main aspects, click = side card (page stays), link to ARAMIS (UC-FO-01)
const ARAMIS_SUCHE = 'https://www.aramis.admin.ch/Projektsuche/';
const ARD = {};
const dat = (d) => (d && d !== 'None' && d !== 'NaT' ? d.split('-').reverse().join('.') : '–');
const arLink = (p, label = 'ARAMIS ↗') => p.aid
  ? `<a class="arlink-d" href="https://www.aramis.admin.ch/Grunddaten/?ProjectID=${+p.aid}&Sprache=de-CH" target="_blank" rel="noopener" title="Öffnet das Projekt ${esc(p.nr)} direkt in ARAMIS">${label}</a>`
  : `<a class="arlink" href="${ARAMIS_SUCHE}" target="_blank" rel="noopener" data-nr="${esc(p.nr)}" title="Öffnet das Projekt ${esc(p.nr)} in ARAMIS">${label}</a>`;
// one ARAMIS search per click (form fields from the public search page, pipelines/aramis/fetch.py) → lands on the project page;
// fallback: search page + project number in the clipboard
let ARS = null; fetch('data/aramis_suche.json').then((r) => (r.ok ? r.json() : null)).then((v) => (ARS = v)).catch(() => {});
document.addEventListener('click', (e) => { if (e.target.closest?.('a.arlink-d')) { e.stopPropagation(); return; } const a = e.target.closest?.('a.arlink'); if (!a) return; e.stopPropagation();
  navigator.clipboard?.writeText(a.dataset.nr).catch(() => {});
  const f = ARS; if (!f || e.metaKey || e.ctrlKey || e.shiftKey) return; // default link behaviour (search page)
  e.preventDefault();
  const form = document.createElement('form'); form.method = 'post'; form.action = f.action; form.target = '_blank'; form.acceptCharset = 'utf-8'; form.hidden = true;
  const add = (n, v) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; form.appendChild(i); };
  Object.entries(f.felder).forEach(([n, v]) => add(n, v)); add(f.feld_nr, a.dataset.nr); add(f.button[0], f.button[1]);
  document.body.appendChild(form); form.submit(); form.remove(); }, true);
const pTip = (p) => `<b>${esc(p.titel || '(ohne Titel)')}</b><br><span class="tmuted">${esc(p.nr)} · ${esc(p.geldgeber || '')}</span><br>${dat(p.start)} – ${dat(p.ende)} · ${p.chf ? 'CHF ' + fmt(p.chf) : 'Betrag nicht angegeben'} · ${esc(p.status || '')}${p.fb ? `<br>${esc(p.fb.split(';')[0])}` : ''}${p.kurz ? `<br><span class="tabs">${esc(p.kurz)}</span>` : ''}<br><span class="tmuted">Klicken für Details</span>`;

// side panels (UC-KO-01): up to three levels stacked on the right. A click in the main view opens level 1, a click
// inside panel n opens (or replaces) panel n+1 and closes deeper ones. The newest panel is large, the others compact;
// a click on a compact panel enlarges it. The trail above shows where one is: page › panel 1 › panel 2 › panel 3.
const SP = { el: null, focus: 0, lvl: 0 };
let spClick = null; document.addEventListener('click', (e) => { spClick = e.target; }, true);
const spPanels = () => (SP.el ? [...SP.el.querySelectorAll('.sp-col > .sp')] : []);
function spClose(L) {
  spPanels().filter((p) => +p.dataset.l >= L).forEach((p) => p.remove());
  if (!spPanels().length) document.querySelectorAll('.plist li.sel, .pd-pl li.sel').forEach((x) => x.classList.remove('sel'));
  spLayout();
}
function spLayout() {
  if (!SP.el) return;
  const ps = spPanels(); SP.el.hidden = !ps.length; SP.el.dataset.n = ps.length; document.body.classList.toggle('sp-on', !!ps.length); spPush(); if (!ps.length) return;
  if (!ps.some((p) => +p.dataset.l === SP.focus)) SP.focus = +ps.at(-1).dataset.l;
  ps.forEach((p) => { const f = +p.dataset.l === SP.focus; p.classList.toggle('cmp', !f); p.setAttribute('aria-expanded', f); });
  ps.forEach((p) => { const k = (p.querySelector('.dbody > .eyebrow')?.textContent || '').trim();
    p.dataset.kind = /^(Them|Schwerpunkt)/.test(k) ? 'thema' : /^(Projekt|Publikation)/.test(k) ? 'projekt' : /^(Partner|Spin-offs|Hochschule \/ Forschung)/.test(k) ? 'partner'
      : /^Fachbereich/.test(k) ? 'fb' : /^(Departement|Institut|Kompetenzzentrum)/.test(k) ? 'unit' : /^(Fachhochschule|Universität|ETH-Bereich|Hochschule im Thema|Studienangebot ·)/.test(k) ? 'hs' : /(Studium|Weiterbildung|Kurs|Angebot|Bachelor|Master)/.test(k) ? 'studium' : /Person/.test(k) ? 'person' : 'x'; });
  const area = document.documentElement.dataset.area, page = area === 'stories' ? 'Stories' : document.querySelector('#pnav .pn.on .pn-t')?.textContent.trim() || (area ? 'Daten erkunden' : 'Start');
  const it = ps.map((p) => { const kind = (p.querySelector('.eyebrow')?.textContent || '').split('·')[0].trim(), t = p.querySelector('.dbody h2')?.textContent.trim() || '…';
    return `<i>›</i><button type="button" data-l="${p.dataset.l}" data-kind="${p.dataset.kind}" class="${+p.dataset.l === SP.focus ? 'on' : ''}" title="${esc(`${kind}: ${t}`)}">${kind ? `<small>${esc(kind.replace(/^Partner(firma|organisation)$/, 'Partner'))}</small>` : ''}${esc(t)}</button>`; }).join('');
  $('.sp-trail', SP.el).innerHTML = `<button type="button" class="sp-back" data-l="0" title="Seitenfenster schliessen und zurück zur Seite ${esc(page)}">← <small>Seite</small>${esc(page)}</button>${it}<span class="sp-wd" role="group" aria-label="Breite der Seitenfenster">${SPW.map(([k, w, l]) => `<button type="button" data-w="${w}" class="${Math.abs(spW() - w) < 30 ? 'on' : ''}" title="Seitenfenster ${l} (${w} px)" aria-label="Seitenfenster ${l}"><i style="width:${k}px"></i></button>`).join('')}</span><button type="button" class="sp-x" aria-label="Alle Seitenfenster schliessen">×</button>`;
}
// every side panel: a sticky bar «Inhalt» from its section headings (h3) – shows what the panel contains and jumps there
function spToc(d) {
  const body = $('.dbody', d), hs = [...body.querySelectorAll('h3')].filter((h) => !h.closest('.sp-toc, .tk-tip, details:not([open])') && h.offsetParent !== null);
  const sig = hs.map((h) => h.textContent).join('|'); if (body._tocSig === sig) return; body._tocSig = sig;
  body.querySelector('.sp-toc')?.remove(); if (hs.length < 3) return;
  const lab = (h) => { const c = h.cloneNode(true); c.querySelectorAll('.sp-q, .tk-tip-sp').forEach((x) => x.remove()); return c.textContent.replace(/\s+/g, ' ').replace(/\?$/, '').trim(); };
  hs.forEach((h, i) => { h.dataset.toc = i; });
  const anchor = ['.pd-k', '.pmeta', '.pd-reg', '.pd-h', 'h2'].map((q) => body.querySelector(q)).find(Boolean); if (!anchor) return;
  anchor.insertAdjacentHTML('afterend', `<nav class="sp-toc" aria-label="Inhalt dieses Seitenfensters">${hs.map((h, i) => `<button type="button" data-i="${i}">${esc(lab(h))}</button>`).join('')}</nav>`);
  const nav = body.querySelector('.sp-toc');
  nav.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const h = body.querySelector(`h3[data-toc="${b.dataset.i}"]`);
    d.scrollTo({ top: h.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop - nav.offsetHeight - 6, behavior: 'smooth' }); };
  const mark = () => { const top = d.getBoundingClientRect().top + nav.offsetHeight + 12; let k = 0;
    hs.forEach((h, i) => { if (h.getBoundingClientRect().top <= top) k = i; }); nav.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === k)); };
  d.removeEventListener('scroll', d._tocMark || (() => {})); d._tocMark = mark; d.addEventListener('scroll', mark, { passive: true }); mark();
}
// width of the side-panel column: drag the grip on its left edge, or pick narrow / normal / wide in the top bar; kept per browser
const SPW = [[6, 420, 'schmal'], [10, 560, 'normal'], [15, 780, 'breit']];
const spW = () => +(getComputedStyle(document.documentElement).getPropertyValue('--spw') || '560').replace('px', '') || 560;
// with a side panel open: if at least 720 px remain, the page moves left and narrows instead of lying under the panel
function spPush() { document.body.classList.toggle('sp-push', document.body.classList.contains('sp-on') && innerWidth - spW() >= 720); }
function spSetW(w, anim) {
  const max = Math.max(340, innerWidth - 320); w = Math.round(Math.min(max, Math.max(360, w)));
  SP.el?.classList.toggle('sp-anim', !!anim);
  document.documentElement.style.setProperty('--spw', `${w}px`); spPush(); try { localStorage.setItem('hk-spw', w); } catch { /* private mode */ }
  SP.el?.querySelectorAll('.sp-wd button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.w - w) < 30));
  SP.el?.querySelector('.sp-rs')?.setAttribute('aria-valuenow', w);
}
function spWidthInit() {
  let w0 = 560; try { w0 = +localStorage.getItem('hk-spw') || 560; } catch { /* */ }
  SP.el.insertAdjacentHTML('afterbegin', '<div class="sp-rs" role="separator" aria-orientation="vertical" aria-label="Breite der Seitenfenster ändern" aria-valuemin="360" tabindex="0" title="Ziehen: breiter oder schmaler · Doppelklick: normal · Pfeiltasten"><span></span></div>');
  spSetW(w0);
  const g = SP.el.querySelector('.sp-rs');
  g.addEventListener('pointerdown', (e) => { e.preventDefault(); g.setPointerCapture(e.pointerId); SP.el.classList.add('sp-drag');
    const mv = (ev) => spSetW(innerWidth - ev.clientX);
    const up = () => { SP.el.classList.remove('sp-drag'); g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); });
  g.addEventListener('dblclick', () => spSetW(560, true));
  g.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { spSetW(spW() + 40, true); e.preventDefault(); } if (e.key === 'ArrowRight') { spSetW(spW() - 40, true); e.preventDefault(); } });
  addEventListener('resize', () => spSetW(spW()));
}
function drawer(level) {
  if (!SP.el) {
    document.body.insertAdjacentHTML('beforeend', '<div id="drawer-bg" hidden></div><div id="sstack" hidden><nav class="sp-trail" aria-label="Wo bin ich?"></nav><div class="sp-col"></div></div>');
    SP.el = $('#sstack');
    spWidthInit();
    $('.sp-trail', SP.el).onclick = (e) => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.w) { spSetW(+b.dataset.w, true); return; }
      if (b.classList.contains('sp-x') || b.dataset.l === '0') { spClose(1); return; }
      const L = +b.dataset.l; SP.focus = L; spClose(L + 1); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && spPanels().length && !document.querySelector('.pkc:not([hidden])')) { spClose(+spPanels().at(-1).dataset.l); } });
    window.addEventListener('hashchange', () => spClose(1));
  }
  // a context panel (e.g. the selected topic) stays at level 1: clicks on the page below it open at level 2
  const inSp = spClick?.closest?.('.sp'), ctx = SP.el.querySelector('.sp[data-l="1"]')?._ctx;
  const from = SP.lvl || (inSp ? +inSp.dataset.l + 1 : ctx ? 2 : 1);
  const L = Math.min(4, level || from); SP.lvl = 0;
  spClose(L + 1);
  let d = SP.el.querySelector(`.sp[data-l="${L}"]`);
  if (!d) {
    $('.sp-col', SP.el).insertAdjacentHTML('beforeend', `<aside class="sp" data-l="${L}" role="dialog" aria-modal="false" aria-labelledby="sp-h${L}"><span class="sp-lv" aria-hidden="true"></span><button type="button" class="dclose" aria-label="Dieses Seitenfenster schliessen">×</button><div class="dbody"></div></aside>`);
    d = SP.el.querySelector(`.sp[data-l="${L}"]`);
    $('.dclose', d).onclick = (e) => { e.stopPropagation(); const f = d._from; spClose(L); f?.focus?.({ preventScroll: true }); };
    d.addEventListener('click', (e) => { if (d.classList.contains('cmp') && !e.target.closest('a, button, [data-prj], .pd-pj')) { SP.focus = L; spLayout(); } });
    // long descriptions: first 10 lines, «Weiterlesen» shows the full text; trail titles follow the content
    let raf = 0;
    new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      d.querySelectorAll('#drawer-h').forEach((h) => { h.id = `sp-h${L}`; });
      d.querySelectorAll('.pabs-w:not([data-cl])').forEach((w) => {
        w.dataset.cl = '1'; w.classList.add('clamp');
        if (w.scrollHeight <= w.clientHeight + 4) { w.classList.remove('clamp'); return; }
        w.insertAdjacentHTML('afterend', '<button type="button" class="pabs-more" aria-expanded="false">Weiterlesen <span aria-hidden="true">▾</span></button>');
        const bt = w.nextElementSibling;
        bt.onclick = () => { const open = w.classList.toggle('clamp') === false; bt.setAttribute('aria-expanded', open);
          bt.innerHTML = open ? 'Weniger anzeigen <span aria-hidden="true">▴</span>' : 'Weiterlesen <span aria-hidden="true">▾</span>'; };
      });
      spToc(d);
      spLayout(); window.HKT?.karte(d); }); }).observe($('.dbody', d), { childList: true, subtree: true });
  }
  const b0 = $('.dbody', d); b0.onclick = b0.onkeydown = null; delete b0.dataset.uf; // a reused panel must not keep the handlers of the card before
  SP.focus = L; d.scrollTop = 0; spLayout();
  return d;
}

// project panel from the partner data (level after the company): summary, FH, partners; «Projekt im Detail» loads the
// full ARAMIS view into the same panel
async function openPaProject(qi) {
  const q = PART.projekte[qi]; if (!q) return;
  const d = drawer(), L = +d.dataset.l, body = $('.dbody', d);
  PART._byP ??= (() => { const m = {}; PART.orgs.forEach((o) => o.p.forEach((i) => { (m[i] ??= []).push(o); })); return m; })();
  PART._by ??= Object.fromEntries(PART.orgs.map((o) => [o.id, o]));
  const ps = (PART._byP[qi] || []).slice().sort((a, b) => b.p.length - a.p.length), fhs = q[3].filter((f) => orgById(f));
  const lg = (x) => (x?.logo ? `<img class="pa-logo${x.logo_hell ? ' dark' : ''}" src="${esc(x.logo)}" alt="">` : `<span class="pa-ini">${esc((x?.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2))}</span>`);
  const yr = (t) => (t ? String(t).slice(0, 4) : '');
  // p: project row from data/aramis/<fh>.json (dates, status, areas); x: details (summary, roles, institute, links)
  const render = (p, x, fh) => {
    const y0 = +yr(p?.start) || +q[4] || 0, y1 = +yr(p?.ende) || y0, Y0 = 2000, Y1 = Math.max(2030, y1), now = new Date().getFullYear();
    const pos = (y) => (100 * (y - Y0) / (Y1 - Y0 + 1)).toFixed(1);
    const run = p?.status === 'In Bearbeitung' || (y1 >= now && y0 <= now);
    const other = x ? [['DE', x.titel_de], ['EN', x.titel_en], ['FR', x.titel_fr], ['IT', x.titel_it]].filter(([, t]) => t && t !== q[2]) : [];
    const T = x?.texte || [], kw = (T.find(([k]) => k === 'Schlüsselwörter')?.[1] || '').split(/\s*[,;]\s*/).filter(Boolean);
    const ab = x ? (x.abstract || T.find(([k]) => k === 'Abstract')?.[1] || T.find(([k]) => k === 'Kurzbeschreibung')?.[1] || '') : null;
    // roles per organisation from ARAMIS «Beteiligte»
    const role = {}; (x?.bet || []).forEach(([r, o, , , , id]) => { const k = id || o; (role[k] ??= new Set()).add(ROLE[r] || r); });
    const unit = x?.k_unit && x.k_unit[1] ? `${esc(x.k_unit[0] || '')}${x.k_unit[1] ? ` › ${esc(x.k_unit[1])}` : ''}` : '';
    const lead = fh ? `<div class="pj-lead">${signetImg(fh, 26)}<span><b>${esc(orgById(fh)?.kurz || '')}</b>${x?.dep ? ` · ${depHtml(x.dep, x)}` : ''}${unit ? `<br><span class="small muted">${unit}</span>` : ''}${x?.k_name ? `<br><span class="small">Kontakt: ${x.k_unit?.[9] ? `<a class="pk-person" href="#/personen/${esc(x.k_unit[9].split('/')[0])}/${encodeURIComponent(x.k_unit[9].split('/').slice(1).join('/'))}">${esc(x.k_name)}</a>` : esc(x.k_name)}</span>` : ''}</span></div>` : '';
    const fhRows = fhs.map((f) => `<li><a href="#/org/${short(f)}">${signetImg(f, 18) || esc(orgById(f).kurz)}<span>${esc(orgById(f).kurz)}</span></a><em>${esc([...(role[f] || [])].join(', ') || 'beteiligt')}</em></li>`).join('');
    const paRows = ps.map((o) => `<li><a href="#/partner/${encodeURIComponent(o.id)}">${lg(o)}<span>${esc((o.n || '').replace(/&amp;/g, '&'))}</span></a><em>${esc([...(role[o.id] || [])].join(', ') || (o.t === 'Firma' ? 'Partner' : ''))}</em></li>`).join('');
    const fp = (x?.links || []).filter((l) => l[3]).slice(0, 2);
    body.innerHTML = `<p class="eyebrow">Projekt · ${esc(fhs.map((f) => orgById(f).kurz).join(', '))}</p><h2 id="drawer-h">${esc(q[2] || q[0])}</h2>
      ${other.length ? `<p class="small muted ptitles">${other.map(([l, t]) => `<span class="lang">${l}</span> ${esc(t)}`).join('<br>')}</p>` : ''}
      <p class="pmeta"><span class="pm-nr">${esc(q[0])}</span><span class="pm-c">${esc(q[6] || '–')}</span><span class="pm-c ${run ? 'on' : ''}">${run ? 'laufend' : 'abgeschlossen'}</span>${q[1] ? `<a class="arlink" href="https://www.aramis.admin.ch/Grunddaten/?ProjectID=${+q[1]}&Sprache=de-CH" target="_blank" rel="noopener">ARAMIS ↗</a>` : ''}${fp.map((l) => `<a class="arlink" href="${esc(l[3])}" target="_blank" rel="noopener">Projektseite ${esc((l[2] || '').toUpperCase())} ↗</a>`).join('')}</p>
      <div class="pd-k"><span><b>${y0 ? (y1 && y1 !== y0 ? `${y0}–${String(y1).slice(2)}` : y0) : '–'}</b>Laufzeit${y1 > y0 ? ` · ${y1 - y0 + 1} J.` : ''}</span><span><b>${q[5] ? chfR(+q[5]).replace('CHF ', '') : '–'}</b>CHF bewilligt</span><span><b>${fmt(fhs.length)}</b>${fhs.length === 1 ? 'FH' : 'FH'}</span><span><b>${fmt(ps.length)}</b>Partner</span><button type="button" class="pd-prof pj-more" title="Alle Angaben aus ARAMIS: Beteiligte, Texte, verknüpfte Publikationen">Im Detail →</button></div>
      ${y0 ? `<div class="pj-tl" title="Laufzeit ${y0}–${y1}"><i style="left:${pos(y0)}%;width:${Math.max(1.2, pos(y1 + 1) - pos(y0))}%"></i><u style="left:${pos(now + 0.5)}%"></u><span>${Y0}</span><span>heute</span><span>${Y1}</span></div>` : ''}
      ${lead}
      ${(() => { const fl = [['Fachgebiet', (p?.fb || '').replace(/^[A-Z]?\d+\s*/, '')], ['Bereich', (p?.bereich || q[7] || '').replace(/^\d+\s*/, '')], ['Politikbereich', p?.nabs]].filter(([, v]) => v);
        return fl.length ? `<p class="pj-fl">${fl.map(([a2, v]) => `<span title="${a2} (ARAMIS)"><i>${a2}</i> ${esc(v)}</span>`).join('')}</p>` : ''; })()}
      ${pjTH(x)}${kw.length ? `<p class="pkw">${kw.map((w) => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
      ${(() => { const same = (a, b) => String(a || '').toLowerCase().replace(/\W+/g, '') === String(b || '').toLowerCase().replace(/\W+/g, '');
        return ab == null ? '<p class="muted small">Lädt …</p>' : ab && !same(ab, q[2]) && !other.some(([, t]) => same(ab, t)) ? `<h3 class="an-h3">Zusammenfassung</h3><div class="pabs-w">${ab.split(/\n{2,}/).map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : ''; })()}
      ${fhs.length > 1 || !fh ? `<h3 class="an-h3">Fachhochschulen <span class="sp-n">${fhs.length}</span></h3><ul class="pj-ps pj-r">${fhRows}</ul>` : ''}
      <h3 class="an-h3">Partner <span class="sp-n">${fmt(ps.length)}</span></h3><ul class="pj-ps pj-r">${paRows || '<li class="small muted">Keine weiteren Beteiligten erfasst.</li>'}</ul>
      ${pjPP(fhs, [q[0]])}<p class="srcline">${AR_SRC}; bewilligter Betrag für das ganze Projekt (alle Beteiligten); Rollen laut ARAMIS «Beteiligte».</p>`;
    $('.pj-more', body).onclick = () => { if (p) { SP.lvl = L; openProject(orgById(fh), p, null); } };
    if (!p) $('.pj-more', body).disabled = true;
    body.querySelectorAll('.pj-ps a[href^="#/partner/"]').forEach((a2) => (a2.onclick = (e) => { if (e.metaKey || e.ctrlKey) return;
      const o = PART._by[decodeURIComponent(a2.getAttribute('href').slice('#/partner/'.length))]; if (!o) return;
      e.preventDefault(); paDrawer(o, PART.projekte, a2); }));
  };
  render(null, null, fhs[0]);
  // the FH whose ARAMIS files hold the project (lead FH first), then row + details
  const got = [];
  for (const fh of fhs) {
    try { const k = short(fh);
      ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json();
      const p = ARP[k].find((y) => y.nr === q[0]); if (!p) continue;
      got.push([p, await pjDet('aramis', k, q[0]), fh]);
    } catch { /* next FH */ }
  }
  // lead FH = the FH of the ARAMIS contact person, else the first one with the project
  const lead = got.find(([, x, fh]) => (x.bet || []).some((b) => b[0] === 'Kontaktperson' && b[5] === fh)) || got[0];
  if (!body.isConnected || !$('.sp-col', SP.el).contains(d) || body.querySelector('#drawer-h, [id^="sp-h"]')?.textContent !== (q[2] || q[0])) return;
  if (lead) render(...lead); else render(null, {}, fhs[0]);
}

// unified mapping (ADR-008): participants laut ARAMIS and linked records from the FH repositories, each with its confidence
const PSITE = { hevs: 'HES-SO Valais-Wallis', hearc: 'HE-Arc', hesso: 'HES-SO', fhgr: 'FH Graubünden' };
const REPO = { zhaw: 'ZHAW digitalcollection', fhnw: 'FHNW IRF', supsi: 'SUPSI ARIS', ost: 'OST ORIX', hesso: 'HES-SO ArODES', bfh: 'BFH ARBOR', hearc: 'HE-Arc Projekte' };
const RULE = { 'R-PRJ-04': 'Innosuisse-Projekt: gleiche Personen, Umsetzungspartner, Laufzeit und Inhalt', 'R-ID-01': 'Projektnummer im Förderfeld', 'R-ID-02': 'Projektnummer im Text', 'R-TI-01': 'Titel fast gleich, gleiche FH und Laufzeit', 'R-TI-02': 'Titel ähnlich, gleiche Person, FH und Laufzeit',
  'R-TI-03': 'Titel ähnlich, gleiche FH und Laufzeit', 'R-TI-04': 'Titel entfernt ähnlich, gleiche Person', 'R-PRJ-02': 'gehört zum selben Projekt im Repositorium', 'R-PRJ-03': 'Publikation eines verknüpften FH-Projekts', 'R-MAN': 'von Hand geprüft' };
const cBand = (c) => (c >= 0.85 ? ['sicher', 'ok'] : c >= 0.7 ? ['wahrscheinlich', 'ex'] : ['möglich', 'op']);
const ROLE = { Kontaktperson: 'Forschungspartner (Hochschule)', 'Wissenschaftliche Leitung': 'Wissenschaftliche Leitung', Wirtschaftspartner: 'Umsetzungspartner (Wirtschaft)' };
const RSHORT = { 'Wissenschaftliche Leitung': 'Leitung', 'Forschungspartner (Hochschule)': 'Forschung', 'Umsetzungspartner (Wirtschaft)': 'Umsetzung' };
// role tags in the project panel: hover = what the role means + who; click = small info window with links (UC-PA-01)
const BETPOP = [];
const RDESC = { 'Wissenschaftliche Leitung': 'leitet das Projekt wissenschaftlich und ist Ansprechpartner gegenüber dem Geldgeber.',
  'Forschungspartner (Hochschule)': 'Hochschule oder Forschungsinstitution, die im Projekt forscht und dafür Fördergeld erhält.',
  'Umsetzungspartner (Wirtschaft)': 'Firma oder Organisation, die die Ergebnisse in ein Produkt oder eine Dienstleistung umsetzt; bei Innosuisse trägt sie in der Regel mindestens die Hälfte der Projektkosten selbst (Eigenleistung).' };
const TYN = { FH: 'Fachhochschule', 'Hochschule/Forschung': 'Hochschule / Forschung', Firma: 'Firma · UID', Andere: 'Organisation' };
const roleTip = (r, x) => `<b>${esc(r)}</b><br>${esc(RDESC[r] || '')}<br><span style="opacity:.8">${esc(x.o || '')}${x.ort ? ` · ${esc(x.ort)}` : ''}</span><br><i style="opacity:.7">Klick für Details und Links</i>`;
async function betPop(btn) {
  document.querySelector('.bpop')?.remove();
  const x = BETPOP[+btn.dataset.pop]; if (!x) return;
  PART ??= await fetch('data/partner.json').then((r) => r.json()).catch(() => ({ orgs: [], projekte: [] }));
  const o = PART.orgs.find((q) => q.id === x.id), fh = x.typ === 'FH' && orgById(x.id);
  const fhs = o ? [...new Set(o.p.flatMap((i) => PART.projekte[i][3]))].filter((f) => orgById(f)) : [];
  const head = fh ? (signetImg(x.id, 28) || '') : o?.logo ? `<img class="pa-logo${o.logo_hell ? ' dark' : ''}" src="${o.logo}" alt="" style="max-height:30px">` : `<span class="pa-ini">${esc((x.o || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2))}</span>`;
  const links = [fh ? `<a class="bp-go" href="#/org/${short(x.id)}">Hochschulseite öffnen →</a>` : x.id ? `<a class="bp-go" href="#/partner/${encodeURIComponent(x.id)}">Partnerseite öffnen →</a>` : '',
    o?.uid ? `<a href="https://www.uid.admin.ch/Detail.aspx?uid_id=${esc(o.uid)}" target="_blank" rel="noopener">UID-Register ↗</a>` : '', o?.web ? `<a href="${esc(o.web)}" target="_blank" rel="noopener">Website ↗</a>` : ''].filter(Boolean).join('');
  const el = document.createElement('div'); el.className = 'bpop'; el.setAttribute('role', 'dialog');
  el.innerHTML = `<button type="button" class="bp-x" aria-label="Schliessen">×</button><div class="bp-h">${head}<div><b>${esc(x.o || '–')}</b><br><span class="small muted">${esc(TYN[x.typ] || 'Organisation')}${o?.rf ? ` · ${esc(o.rf)}` : ''}${(o?.ort || x.ort) ? ` · ${esc(o?.ort || x.ort)}${o?.kt ? ` (${esc(o.kt)})` : ''}` : ''}</span></div></div>
    <p class="bp-r"><span class="pb-t ${x.role.startsWith('Umsetzung') ? 'u' : 'f'}">${esc(RSHORT[x.role] || x.role)}</span> ${esc(RDESC[x.role] || x.role)}</p>
    ${x.e && x.e.length > 2 ? `<p class="small">Einheit: ${esc(x.e)}</p>` : ''}${x.p ? `<p class="small">Kontakt: ${esc(x.p)}</p>` : ''}
    ${o ? `<p class="small"><b>${o.p.length}</b> Projekt${o.p.length === 1 ? '' : 'e'} mit FH${fhs.length ? ` · ${fhs.map((f) => signetImg(f, 16) || esc(orgById(f).kurz)).join(' ')}` : ''}</p>` : ''}
    <div class="bp-l">${links}</div>`;
  document.body.appendChild(el);
  const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px'; el.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  $('.bp-x', el).onclick = () => el.remove(); $('.bp-go', el)?.addEventListener('click', () => el.remove());
}
document.addEventListener('click', (e) => { const b = e.target.closest('button.pb-t[data-pop]'); if (b) { e.stopPropagation(); betPop(b); return; } if (!e.target.closest('.bpop')) document.querySelector('.bpop')?.remove(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelector('.bpop')?.remove(); });
addEventListener('hashchange', () => document.querySelector('.bpop')?.remove());
function betHtml(b, aid) {
  // no participants: ARAMIS page not yet fetched or answered with an error page – the user can open it in ARAMIS directly
  if (!b.length) return `<h3>Beteiligte laut ARAMIS</h3><p class="small muted">Noch nicht in unseren Daten: die Seite wurde noch nicht abgerufen oder ARAMIS war beim Abruf nicht erreichbar.${aid ? ` <a href="https://www.aramis.admin.ch/Beteiligte/?ProjectID=${+aid}" target="_blank" rel="noopener">Beteiligte in ARAMIS ansehen ↗</a>` : ''}</p>`;
  const m = new Map();
  b.forEach(([r, o, e, ort0, p, id, typ, kt, et]) => { const ort = ort0 && kt && !ort0.includes(` ${kt}`) ? `${ort0} ${kt}` : ort0; const k = `${o}|${e}|${ort}|${p}`; const role = ROLE[r] || r || 'Beteiligt';
    if (!m.has(k)) m.set(k, { o, e, ort, p, id, typ, et, roles: [] }); if (!m.get(k).roles.includes(role)) m.get(k).roles.push(role); });
  const ord = (x) => Math.min(...x.roles.map((r) => (r.startsWith('Wissenschaft') ? 0 : r.startsWith('Forschung') ? 1 : r.startsWith('Umsetzung') ? 2 : 3)));
  const rows = [...m.values()].sort((x, y) => ord(x) - ord(y));
  return `<h3>Beteiligte laut ARAMIS <span class="small muted">(${rows.length})</span></h3><ul class="pbet2">${rows.map((x) => `<li><span class="pb-tags">${x.roles.map((r) => `<button type="button" class="pb-t ${ord({ roles: [r] }) === 2 ? 'u' : 'f'}" data-pop="${BETPOP.push({ ...x, role: r }) - 1}" data-tip="${esc(roleTip(r, x))}">${esc(RSHORT[r] || r)}</button>`).join('')}</span>
    <span class="pb-lg">${x.typ === 'FH' && orgById(x.id) ? `<a href="#/org/${short(x.id)}" tabindex="-1" aria-hidden="true">${signetImg(x.id, 18) || ''}</a>` : ''}</span><span class="pb-tx">${x.typ === 'FH' && orgById(x.id) ? `<a class="pb-fh" href="#/org/${short(x.id)}"><b>${esc(x.o)}</b></a>` : x.id && x.typ !== 'FH' ? `<a class="pb-pa" href="#/partner/${encodeURIComponent(x.id)}" title="Partnerseite: alle Projekte mit FH"><b>${esc(x.o || '–')}</b></a>` : `<b>${esc(x.o || '–')}</b>`}${x.typ && x.typ !== 'FH' && x.typ !== 'Andere' ? ` <span class="pb-ty">${esc(x.typ === 'Firma' ? 'Firma · UID' : x.typ)}</span>` : ''}${x.e && x.e.length > 2 ? ` · ${esc(x.e)}` : ''}${x.ort ? ` <span class="muted">· ${esc(x.ort)}</span>` : ''}${x.p ? ` <span class="muted">· ${esc(x.p)}</span>${ethTag(x.et)}` : ''}</span></li>`).join('')}</ul>`;
}
// function and unit of a person at ETH Zurich, linked to the official profile (ADR-022, ADR-023)
const ethTag = (e) => (e ? ` <small class="muted">${esc(e[0])}${e[1] ? `, ${esc(e[1])}` : ''}</small>${e[2] ? ` <a class="small" href="${esc(e[2])}" target="_blank" rel="noopener" aria-label="Offizielles Profil bei der ETH Zürich">Profil ↗</a>` : ''}` : '');
// people named in the imprint of the project report and not listed by ARAMIS (ADR-020, ADR-023)
function berHtml(b) {
  if (!b?.length) return ''; const g = new Map(); b.forEach((x) => { if (!g.has(x[2])) g.set(x[2], []); g.get(x[2]).push(x); });
  const o = (x) => (!x[1] ? '' : ` <small class="muted">· ${x[3] && x[4] === 'FH' ? `<a href="#/org/${short(x[3])}">${esc(x[1])}</a>` : esc(x[1])}</small>`), u = b.find((x) => x[5])?.[5];
  return `<h3>Weitere Personen laut Projektbericht <span class="small muted">(${b.length})</span></h3><ul class="pbet2 pbet-fh">${[...g].map(([r, xs]) => `<li><span class="pb-tags"><span class="pb-t f">${esc(r)}</span></span><span class="pb-tx">${xs.map((x) => `<span style="display:block">${esc(x[0])}${o(x)}</span>`).join('')}</span></li>`).join('')}</ul>
    <p class="small muted">Automatisch aus dem Impressum gelesen${u ? ` · <a href="${esc(u)}" target="_blank" rel="noopener">Bericht in ARAMIS ↗</a>` : ''} · <a href="#/daten">Korrektur oder Entfernung</a></p>`;
}
const DEPR = { 'R-DEP-01': 'Kontaktadresse nennt das Departement bzw. die Schule', 'R-DEP-02': 'Institut gehört laut Hochschule zu diesem Departement', 'R-DEP-03': 'Fachgebiet des Instituts passt nur zu diesem Departement', 'R-DEP-04': 'über das verknüpfte FH-Projekt der Hochschule', 'R-DEP-05': 'Titel oder Zusammenfassung nennt das Departement', 'R-DEP-06': 'früherer Schul-, Campus- oder Institutsname bzw. Name der Abteilung, von Hand zugeordnet', 'R-DEP-07': 'Standortadresse gehört zu diesem Departement', 'R-DEP-08': 'die Kontaktperson bzw. Gesuchstellerin oder der Gesuchsteller arbeitet laut Projektseiten und Publikationen der Hochschule in diesem Departement', 'R-DEP-09': 'die Kontaktadresse nennt ein anderes Departement, aber die Kontaktperson gehört laut Personenprofil und Belegen zu diesem Departement, und der Kontaktort ist dessen Campus' };
// contact person → department and institute, from FH project pages, FH publications and ARAMIS addresses (ADR-010)
function kUnitHtml(u) {
  if (!u) return '';
  const [dep, inst, c, np, nb, na, y0, y1, cc] = u, [bl, cl] = cBand(c);
  const ev = [np ? `${fmt(np)} Projekt${np === 1 ? '' : 'e'} auf der Projektseite der FH` : '', nb ? `${fmt(nb)} Publikation${nb === 1 ? '' : 'en'} im Repositorium der FH` : '', na ? `${fmt(na)} ARAMIS-Kontaktadresse${na === 1 ? '' : 'n'}` : ''].filter(Boolean);
  const tipT = `<b>Departement, Institut${cc ? ' und Kompetenzzentrum' : ''} der Kontaktperson</b> · Zuordnung ${bl} (${fmt(c, 2)})<br>Belege: ${ev.join(', ')}${y0 ? `<br>Zeitraum der Belege: ${y0}${y1 && y1 !== y0 ? `–${y1}` : ''}` : ''}<br><span class=tmuted>Häufigste Einheit über alle Belege mit diesem Namen an dieser FH; neuere Belege zählen mehr. Die Stufen (Institut → Kompetenzzentrum) folgen dem Organigramm aus den Personenprofilen der FH</span>`;
  return `<span class="pk-unit" data-tip="${esc(tipT)}"><span class="kb ${cl}">${c >= 0.85 ? '✓' : '≈'}</span> ${[dep, inst, cc].filter(Boolean).map(esc).join(' · ')}</span>`;
}
function depHtml(dep, x) {
  if (!dep) return `<span class="muted" data-tip="${esc(`Kein Departement erkennbar${x?.k_einheit ? `<br>Kontaktadresse: ${esc(x.k_einheit)}` : ''}`)}">Departement nicht zuordenbar</span>`;
  const [, name, rule, c, ein] = dep, [bl, cl] = cBand(c);
  return `<span class="kb ${cl}" data-tip="${esc(`<b>Zuordnung ${bl}</b> · Konfidenz ${fmt(c, 2)}<br>${esc(DEPR[rule] || rule)}${ein ? `<br>${rule === 'R-DEP-08' ? 'Institut' : rule === 'R-DEP-09' ? 'Kontaktadresse in ARAMIS' : rule === 'R-DEP-04' ? 'Einheit laut Projektseite der Hochschule' : rule === 'R-DEP-05' ? 'Beleg' : 'Angabe der Quelle'}: ${esc(ein)}` : ''}`)}">${c >= 0.85 ? '✓' : '≈'}</span> ${esc(name)}`;
}
function textHtml(x, title, aid) {
  const same = (t) => (t || '').trim().toLowerCase() === (title || '').trim().toLowerCase();
  const T = (x.texte || []).filter(([, t]) => !same(t)), ab = T.filter(([k]) => k === 'Abstract' || k === 'Kurzbeschreibung').sort((a, b) => (a[0] === 'Abstract' ? -1 : 1));
  const main = (!same(x.abstract) && x.abstract) || ab[0]?.[1] || '', more = T.filter(([k]) => !['Abstract', 'Kurzbeschreibung'].includes(k));
  return (main ? `<div class="pabs-w">${main.split(/\n{2,}/).map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : `<p class="small muted">${x.texte?.length || x.bet?.length ? 'In ARAMIS ist keine Zusammenfassung erfasst.' : 'Noch nicht abgerufen (der Abruf aus ARAMIS läuft schrittweise).'}${aid ? ` <a href="https://www.aramis.admin.ch/Texte/?ProjectID=${+aid}&Sprache=de-CH" target="_blank" rel="noopener">Texte in ARAMIS lesen ↗</a>` : ''}</p>`)
    + more.map(([k, t]) => k === 'Schlüsselwörter' ? `<p class="pkw">${t.split(/\s*[,;]\s*(?![^()]*\))/).filter(Boolean).map((w) => `<span>${esc(w)}</span>`).join('')}</p>` : `<h4 class="ptx">${esc(k)}</h4><p class="small">${esc(t)}</p>`).join('');
}
function linksHtml(L) {
  if (!L.length) return '';
  return `<h3>Verknüpft bei den Hochschulen <span class="small muted" data-tip="Projektdatenbanken und Repositorien der Hochschulen">(${L.length})</span></h3><ul class="plinks">${L.map(([t, y, fh, url, doi, c, rule, typ]) => { const [bl, cl] = cBand(c);
    return `<li><span class="kb ${cl}" data-tip="${esc(`<b>Zuordnung ${bl}</b> · Konfidenz ${fmt(c, 2)}<br>${esc(RULE[rule] || rule)}<br><span class=tmuted>Regeln: Daten &amp; Methodik</span>`)}">${c >= 0.85 ? '✓' : c >= 0.7 ? '≈' : '?'}</span>
      <span><a href="${esc(url || '#')}" target="_blank" rel="noopener">${esc(t || '(ohne Titel)')}</a><br><span class="small muted">${typ === 'Project' ? '<b>FH-Projekt</b>' : 'Publikation'}${y ? ` · ${y}` : ''} · ${esc(typ === 'Project' ? `Projektseite ${PSITE[fh] || fh.toUpperCase()}` : REPO[fh] || fh)}${doi ? ` · <a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">DOI</a>` : ''}</span></span></li>`; }).join('')}</ul>`;
}

async function openProject(o, p, li) {
  const k = short(o.id), d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel');
  d._from = li; tip.hidden = true;
  const zu = `<span data-tip="${esc(`Zuordnung zur Hochschule über die Kontaktadresse («${esc(p.inst || '–')}») · Konfidenz ${p.konf === 'high' ? 'hoch' : 'mittel'}`)}">${esc(o.kurz)}</span>`;
  const facts = [['Laufzeit', `${dat(p.start)} – ${dat(p.ende)}`], ['Bewilligt', p.chf ? `CHF ${fmt(p.chf)}` : '–'],
    ['Politikbereich', esc(p.nabs || '–')], ['ARAMIS-Bereich', esc(p.bereich || '–')],
    ['Fachgebiete', esc((p.fb || '–').split(';').map((x) => x.trim()).filter(Boolean).join(' · ')), 'w']];
  const render = (x) => {
    const F = [...facts, ['Hochschule', `${zu}${x ? ` · ${depHtml(x.dep, x)}` : ''}`, 'w']];
    const other = x ? [['DE', x.titel_de], ['EN', x.titel_en], ['FR', x.titel_fr], ['IT', x.titel_it]].filter(([, t]) => t && t !== p.titel) : [];
    body.innerHTML = `<p class="eyebrow">Projekt · ${esc(o.kurz)}</p><h2 id="drawer-h">${esc(p.titel || '(ohne Titel)')}</h2>
      ${other.length ? `<p class="small muted ptitles">${other.map(([l, t]) => `<span class="lang">${l}</span> ${esc(t)}`).join('<br>')}</p>` : ''}
      <p class="pmeta"><span class="pm-nr">${esc(p.nr)}</span><span class="pm-c">${esc(p.geldgeber || '–')}</span><span class="pm-c ${p.status === 'In Bearbeitung' ? 'on' : ''}">${esc(p.status || '–')}</span>${arLink(p, 'In ARAMIS ↗')}</p>
      ${x && (x.k_org || x.k_name) ? `<div class="pkontakt2">${signetImg(o.id, 28)}<span><b>${esc(x.k_org || '–')}</b>${x.k_einheit ? ` · ${esc(x.k_einheit)}` : ''}${x.k_name ? `<br>${x.k_unit?.[9] ? `<a class="pk-person" href="#/personen/${esc(x.k_unit[9].split('/')[0])}/${encodeURIComponent(x.k_unit[9].split('/').slice(1).join('/'))}">${esc(x.k_name)}</a>` : esc(x.k_name)}` : ''}${kUnitHtml(x.k_unit)}</span><span class="pk-l2" data-tip="${x.k_name ? 'Kontaktperson und Organisation laut ARAMIS' : 'Organisation laut ARAMIS · seit 2024 nennt ARAMIS keine Kontaktperson mehr'}">Kontakt laut ARAMIS ⓘ</span></div>` : ''}
      <dl class="facts2">${F.map(([a, b, w]) => `<div class="${w || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
      ${pjTH(x)}<h3>Zusammenfassung</h3>${x ? textHtml(x, p.titel, p.aid) : '<p class="muted">Lädt …</p>'}
      ${x ? betHtml(x.bet || [], p.aid) + berHtml(x.ber) + linksHtml(x.links || []) : ''}
      ${pjPP([o.id], [p.nr])}<p class="srcline">${AR_SRC} · Stand ${esc(META.quellen.aramis?.stand || '')} · bewilligte Gesamtkosten des Projekts, nicht der Anteil der Hochschule</p>`;
  };
  render(null); d.hidden = false; $('#drawer-bg').hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0;
  try { const x = await pjDet('aramis', k, p.nr); render(Object.keys(x).length ? x : { abstract: '' }); } catch { render({ abstract: '' }); }
}

// FH projects from the FHs' own project pages (not in ARAMIS, or not linked to it) – details sharded, loaded on click
const FHD = {};
const FH_SRC = (q) => `Quelle: ${esc(q.quelle)}${q.stand ? `, abgerufen ${esc(dat(q.stand))}` : ''} · Projekte, die schon über ARAMIS verknüpft sind, erscheinen dort`;
// people by role: few → one row each; a role with many people (e.g. 21 × Mitarbeit) → one row, names in columns
function personRows(ps, f) {
  const pn = (n) => (f ? ` data-pn="${esc(f)}|${esc(n)}"` : '');
  const by = new Map(); ps.forEach(([n, r]) => { if (!by.has(r)) by.set(r, []); by.get(r).push(n); });
  return [...by.entries()].map(([r, ns]) => (ns.length > 3
    ? `<li class="pb-group"><span class="pb-tags"><span class="pb-t f">${esc(r)}</span><small class="pb-n">${ns.length}</small></span><span class="pb-tx pb-many">${ns.map((n) => `<span${pn(n)}>${esc(n)}</span>`).join('')}</span></li>`
    : ns.map((n) => `<li><span class="pb-tags"><span class="pb-t f">${esc(r)}</span></span><span class="pb-tx"><span${pn(n)}>${esc(n)}</span></span></li>`).join(''))).join('');
}
// contracts of schools from simap.ch (K-PRJ-08, ADR-028)
let SMP = null;
const smLoad = () => (SMP ??= fetch('data/simap.json').then((r) => r.json()).catch(() => { SMP = null; return { z: [] }; }));
const smBetrag = (z) => (z[5] ? `CHF ${fmt(z[5])}<br><span class="small muted">Preis wie publiziert${z[9] ? ', für die ganze Bietergemeinschaft' : ''}</span>` : '<span class="muted">nicht veröffentlicht</span>');
async function openSimap(o, z, li) {
  const D = await smLoad(), d = drawer(), body = $('.dbody', d), au = z[11] ? z[11].split(' ').map((x) => orgById(`org:${x}`)).filter(Boolean) : [];
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel'); d._from = li; tip.hidden = true; d.hidden = false; $('#drawer-bg').hidden = false; d.scrollTop = 0;
  body.innerHTML = `<p class="eyebrow">Auftrag · ${esc(o.kurz)} · simap</p><h2 id="drawer-h">${esc(z[2])}</h2>
    <p class="pmeta"><span class="pm-c">${esc(z[6] === 'freihändig' ? 'freihändig vergeben' : `${z[6]}es Verfahren`)}</span>${z[8] ? `<a class="arl" href="${esc(z[8])}" target="_blank" rel="noopener">simap.ch ↗</a>` : ''}</p>
    <dl class="facts2"><div><dt>Zuschlag</dt><dd>${dat(z[4])}</dd></div><div><dt>Betrag</dt><dd>${smBetrag(z)}</dd></div>
      <div class="w"><dt>Auftraggeberin</dt><dd>${esc(z[3])}</dd></div>
      <div class="w"><dt>Auftragnehmerin</dt><dd><a href="#/org/${short(o.id)}">${esc(o.kurz)}</a>${z[9] ? ` <span class="muted">in einer Bietergemeinschaft${au.length ? ` mit ${au.map((x) => `<a href="#/org/${short(x.id)}">${esc(x.kurz)}</a>`).join(', ')}` : ''}</span>` : ''}${z[10] > 1 ? `<br><span class="small muted">${fmt(z[10])} Anbieterinnen erhielten einen Zuschlag; Betrag nur für diese</span>` : ''}</dd></div>
      <div class="w"><dt>Art der Leistung</dt><dd>${esc(z[7] || '–')}</dd></div></dl>
    ${pjTH({ th: z[14] })}<h3>Beschreibung</h3>${z[12] ? stiAbs(z[12]) : '<p class="muted">Keine Beschreibung publiziert.</p>'}
    <p class="srcline">Quelle: <a href="https://www.simap.ch" target="_blank" rel="noopener">simap.ch</a>, abgerufen ${dat(D.stand)} · Zuschläge für Dienstleistungen seit 1. Juli 2024 · Hochschule am Namen der Anbieterin erkannt</p>`;
  body.querySelectorAll('.st-mz').forEach((b) => { b.onclick = () => { b.previousElementSibling.classList.remove('zu'); b.remove(); }; });
}
async function openFhProject(o, key, li) {
  await partIdx();
  const [rec, sh] = key.split('#'), k = short(o.id), d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel');
  d._from = li; tip.hidden = true;
  body.innerHTML = '<p class="muted">Lädt …</p>'; d.hidden = false; $('#drawer-bg').hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0;
  const f = `${k}_${sh}`;
  try { FHD[f] ??= await (await fetch(`data/fhprojekte/${f}.json`)).json(); } catch { body.innerHTML = '<p class="muted">Details nicht verfügbar.</p>'; return; }
  const { S, G } = await stiGleich(rec), SM = (await smLoad()).z.filter((z) => z[13] === rec), nm0 = (t) => String(t || '').toLowerCase().replace(/[^a-zà-ÿ0-9]+/g, '');
  const q = FHD[f][rec]; if (!q) { body.innerHTML = '<p class="muted">Details nicht verfügbar.</p>'; return; }
  const lauf = q.ende && q.ende >= new Date().toISOString().slice(0, 10);
  const alle = (a) => { const s = new Set(); return G.flatMap((g) => g.X[a] || []).filter(([t, u]) => { const i = u || nm0(t); return u !== q.url && !s.has(i) && s.add(i); }); };
  const weitere = [...new Map(G.flatMap((g) => g.z[5]).filter(([x]) => x !== o.id && orgById(x))).entries()], pFh = new Set(q.partner.map((n) => pNorm(n))), pSt = alle('p').filter(([n, x]) => x !== k && !pFh.has(pNorm(n)));
  const txt = G.map((g) => [g, g.X.t || g.x[0] || '']).filter(([, t]) => t && !(q.abstract && (nm0(q.abstract).includes(nm0(t).slice(0, 90)) || nm0(t).includes(nm0(q.abstract).slice(0, 90))))), lks = G.flatMap((g) => (g.x[9] || []).filter((l) => l[2] !== key));
  const gName = q.geldgeber.filter((n) => !(G.length && /^(Private|Stiftung|Öffentliche Hand)[a-zA-Zäöü /]*$/.test(n)) && !G.some((g) => nm0(n).includes(nm0(g.z[0]).replace(/^stiftung|stiftung$/g, '').slice(0, 8)))), z0 = G.map((g) => stiZeit(g.x)).find(Boolean);
  const F = [['Laufzeit', !q.start && !q.ende && z0 ? z0 : `${q.start ? dat(q.start) : '–'} – ${q.ende ? dat(q.ende) : '–'}`], ...(gName.length || !G.length ? [[G.length ? 'Weitere Geldgeber' : 'Geldgeber', esc(gName.join(' · ') || '–')]] : []),
    ...G.map((g) => [`Beitrag ${esc(g.z[0])}${g.z[3] ? ` · bewilligt ${g.z[3]}` : ''}`, `${stiChf(g.z[4], g.X.k)}${nm0(g.z[2]) !== nm0(q.titel) ? `<small class="muted st-ti">Titel bei der Stiftung: ${esc(g.z[2])}</small>` : ''}`, 'w']),
    ...(q.aramis?.[2] ? [['Projektvolumen', `CHF ${fmt(q.aramis[2])}<br><span class="small muted">bewilligte Gesamtkosten laut ARAMIS, ganzes Projekt, nicht der Anteil der ${esc(o.kurz)}</span>`, 'w']] : []),
    ['Hochschule', q.pfad?.length ? `<span class="upath" data-uf="${esc(short(o.id))}">${[`<a href="#/org/${short(o.id)}">${esc(o.kurz)}</a>`, ...q.pfad.map(([t, n]) => `<button type="button" class="pv-u upu" data-lv="${({ Departement: 'dep', Institut: 'inst' })[t] || 'cc'}" data-v="${esc(n)}" aria-label="${esc(t)}: ${esc(n)}">${esc(n)}</button>`)].join('<i>›</i>')}</span>${q.einheit && q.pfad.length < q.einheit.split(' · ').length ? `<br><span class="small muted">laut Projektseite: ${esc(q.einheit)}</span>` : ''}` : `${esc(o.kurz)}${q.einheit ? ` · ${esc(q.einheit)}` : ''}`, 'w'],
    ...SM.map((z) => [`Auftrag laut simap · Zuschlag ${dat(z[4])}`, `${smBetrag(z)}<br>${esc(z[3])}${z[8] ? ` · <a href="${esc(z[8])}" target="_blank" rel="noopener">simap.ch ↗</a>` : ''}`, 'w']),
    ...(weitere.length ? [['Weitere Hochschulen laut Stiftung', weitere.map(([x, l]) => `<a href="#/org/${short(x)}">${esc(orgById(x).kurz)}</a> <span class="muted">${l ? 'Leitung' : 'beteiligt'}</span>`).join(' · '), 'w']] : []),
    ...(q.aramis ? [['Auch in ARAMIS', `<a href="https://www.aramis.admin.ch/Grunddaten/?ProjectID=${+q.aramis[1]}" target="_blank" rel="noopener">${esc(q.aramis[0])} ↗</a><br><span class="small muted">dasselbe Projekt in der Forschungsdatenbank des Bundes; ${q.aramis[3] ? 'neu erfasst, noch nicht im Gesamtexport von ARAMIS' : `dort ist die ${esc(o.kurz)} nicht als beteiligt erfasst`}</span>`, 'w']] : [])];
  const leit = q.personen.filter((x) => /Leitung/.test(x[1])), rest = q.personen.filter((x) => !/Leitung/.test(x[1]));
  body.innerHTML = `<p class="eyebrow">Projekt · ${esc(o.kurz)} · ${G.length ? 'FH und Stiftung' : 'Projektseite der FH'}</p><h2 id="drawer-h">${esc(q.titel || '(ohne Titel)')}</h2>
    <p class="pmeta">${q.akronym ? `<span class="pm-nr">${esc(q.akronym)}</span>` : ''}${G.length ? '' : `<span class="pm-c">${esc(q.ag)}</span>`}<span class="pm-c ${lauf ? 'on' : ''}">${lauf ? 'laufend' : 'abgeschlossen'}</span>${q.url ? `<a class="arl" href="${esc(q.url)}" target="_blank" rel="noopener">Projektseite ↗</a>` : ''}</p>${G.map((g) => `<p class="pmeta st-gm">${stiLogo(S, g.z[0])}<span class="pm-c">${esc(g.z[0])}</span>${g.z[1] ? `<span class="pm-nr">${esc(g.z[1])}</span>` : ''}${g.z[6] ? `<a class="arl" href="${esc(g.z[6])}" target="_blank" rel="noopener">Seite der Stiftung ↗</a>` : ''}</p>`).join('')}
    <dl class="facts2">${F.map(([a, b, w]) => `<div class="${w || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    ${pjTH(q)}<h3>Zusammenfassung</h3>${q.abstract ? `<div class="pabs-w"><p class="pabs">${esc(q.abstract)}</p></div>` : txt.length ? stiAbs(txt[0][1]) : '<p class="muted">Keine Zusammenfassung auf der Projektseite.</p>'}
    ${txt.slice(q.abstract ? 0 : 1).map(([g, t]) => `<h3 class="an-h3">Beschreibung ${esc(g.z[0])}</h3>${stiAbs(t)}`).join('')}${G.map((g) => `${g.X.b ? `<h3 class="an-h3">Das Besondere</h3>${stiAbs(g.X.b)}` : ''}${g.X.r ? `<h3 class="an-h3">Resultate</h3>${stiAbs(g.X.r)}` : ''}`).join('')}
    ${q.personen.length ? `<h3>Beteiligte laut Projektseite <span class="small muted">(${q.personen.length})</span></h3><ul class="pbet2 pbet-fh">${personRows([...leit, ...rest], k)}</ul>` : ''}
    ${q.partner.length ? `<h3>Partner laut Projektseite <span class="small muted">(${q.partner.length})</span></h3><ul class="pbet2 pbet-fh">${q.partner.map((n) => { const po = partByName(n); return `<li><span class="pb-tags"><span class="pb-t u">Partner</span></span><span class="pb-tx">${po ? `<a href="#/partner/${encodeURIComponent(po.id)}" data-po="${esc(po.id)}" class="pchip-r">${partLogo(po, 18)}<b>${esc(n)}</b></a>` : `<b>${esc(n)}</b>`}</span></li>`; }).join('')}</ul>` : ''}
    ${pSt.length ? `<h3 class="an-h3">Partner laut Stiftung <span class="sp-n">${pSt.length}</span></h3>${stiPa(pSt)}` : ''}
    ${stLk('Dasselbe Projekt in anderen Quellen', lks.map((l, i) => [i, l]).filter(([, l]) => l[5]))}${stLk('Verwandte Projekte', lks.map((l, i) => [i, l]).filter(([, l]) => !l[5]))}
    ${pjPP([o.id], [rec, key, ...G.map((g) => g.k)])}${stiUp(G.flatMap((g) => g.x[8] || []))}${stiL('Dokumente', alle('D'))}${stiL('Publikationen', alle('P'))}${stiL('Links', alle('L'))}${stiL('In den Medien', alle('M'))}
    <p class="srcline">${FH_SRC(q)}${G.length ? ` · ${[...new Map(G.map((g) => [g.z[0], S.q[g.z[0]]])).entries()].map(([n, Q]) => (Q ? `<a href="${esc(Q[3])}" target="_blank" rel="noopener">${esc(n)}</a>, abgerufen ${esc(dat(Q[4]))}` : esc(n))).join(' · ')} · zusammengeführt über Titel, Personen und Hochschule (R-STI-04 bis 08) · Beitrag an das ganze Projekt` : SM.length ? '' : ' · ohne Projektbetrag (die Projektseiten nennen keine Beträge)'}${SM.length ? ' · Auftrag: simap.ch' : ''} · Personen nur mit Name und Rolle</p>`;
  body.querySelectorAll('.st-mz').forEach((b) => { b.onclick = () => { b.previousElementSibling.classList.remove('zu'); b.remove(); }; });
  body.querySelectorAll('.st-lk li[data-l]').forEach((e) => { const l = lks[+e.dataset.l]; e.onclick = () => openPersonProject([l[3], '', l[0], '', '', l[2]], l[1], e); e.onkeydown = (v) => { if (v.key === 'Enter' || v.key === ' ') { v.preventDefault(); e.onclick(); } }; });
}

const EXTD = {};
let STF = null;
// project details, one small file by project number (tools/verkleinern.py); «_o» holds what differs per university
const PJT = { snf: 160, aramis: 80, cordis: 32 }, PJD = {};
async function pjDet(src, k, nr) {
  let h = 0; for (const c of String(nr)) h = (h * 31 + c.codePointAt(0)) % 1000003;
  const u = `data/${src}/d/${h % PJT[src]}.json`, D = await (PJD[u] ??= fetch(u).then((r) => r.json()).catch(() => { delete PJD[u]; return {}; })), x = D[nr];
  if (!x) return {};
  const { _o, ...g } = x; return { ...g, ...(_o?.[k] || {}) };
}
async function openEuProject(o, p, li) {
  const k = short(o.id), d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel'); d._from = li;
  body.innerHTML = '<p class="muted">Lädt …</p>'; d.hidden = false; $('#drawer-bg').hidden = false;
  const q = await pjDet('cordis', k, p.nr), eur = (v) => (!v ? '–' : `EUR ${fmt(v)}`);
  const ours = (id) => id && orgById(id);
  const depN = q.dep?.[1] || (p._dep && p._dep !== 'nicht zuordenbar' ? p._dep : '');
  body.innerHTML = `<p class="eyebrow">Projekt · ${esc(o.kurz)}${depN ? ` · ${esc(depN.replace(/^(Departement|Dipartimento|Department)\s+/, ''))}` : ''} · EU (${esc(q.programm || p.geb)})</p><h2 id="drawer-h">${esc(p.titel || '(ohne Titel)')}</h2>
    <p class="pmeta">${q.akronym ? `<span class="pm-nr">${esc(q.akronym)}</span>` : ''}<span class="pm-c">${esc(p.instr)}</span><span class="pm-c ${p._s === 'laufend' ? 'on' : ''}">${p._s}</span>${q.url ? `<a class="arl" href="${esc(q.url)}" target="_blank" rel="noopener">CORDIS ↗</a>` : ''}</p>
    <dl class="facts2"><div><dt>Laufzeit</dt><dd>${dat(p.start)} – ${dat(p.ende)}</dd></div><div><dt>Rolle der ${esc(o.kurz)}</dt><dd>${esc(p.rolle)}</dd></div>
      <div><dt>EU-Beitrag an die ${esc(o.kurz)}</dt><dd>${eur(p.eur)}${p.rolle === 'Assoziierter Partner' ? '<br><span class="small muted">assoziiert: oft ohne EU-Geld, 2021–2024 meist vom Bund (SBFI) finanziert</span>' : ''}</dd></div>
      <div><dt>Projekt gesamt</dt><dd>${eur(q.kosten_eur)}<br><span class="small muted">EU-Beitrag max. ${eur(q.eu_max_eur)}</span></dd></div>
      ${q.dep ? `<div class="w"><dt>Departement der ${esc(o.kurz)}</dt><dd>${depHtml(q.dep)}</dd></div>` : p._dep && p._dep !== 'nicht zuordenbar' ? `<div class="w"><dt>Departement der ${esc(o.kurz)}</dt><dd>${esc(p._dep)}</dd></div>` : ''}
      ${q.ausschreibung ? `<div class="w"><dt>Ausschreibung</dt><dd>${esc(q.ausschreibung)}</dd></div>` : ''}</dl>
    ${pjTH(q)}<h3>Ziel des Projekts</h3>${q.abstract ? `<div class="pabs-w"><p class="pabs">${esc(q.abstract)}</p></div>` : (q.ohne_abstract ? `<p class="muted">Die Beschreibung steht auf der ${q.url ? `<a href="${esc(q.url)}" target="_blank" rel="noopener">CORDIS-Seite ↗</a>` : 'CORDIS-Seite'} (für Universitäten und ETH-Bereich hier nicht gespeichert).</p>` : '<p class="muted">Keine Beschreibung in CORDIS.</p>')}
    ${q.stichworte ? `<p class="pkw">${q.stichworte.split(/\s*[,;]\s*/).filter(Boolean).slice(0, 20).map((w) => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
    ${q.ch?.length ? `<h3>Beteiligte aus der Schweiz <span class="small muted">(${q.ch.length})</span></h3><ul class="pbet2 pbet-fh">${q.ch.map(([n, ort, r, e, id]) =>
      `<li><span class="pb-tags"><span class="pb-t ${r === 'Koordination' ? '' : 'u'}">${esc(r)}</span></span><span class="pb-tx">${ours(id) ? `<a href="#/org/${short(id)}"><b>${esc(ours(id).kurz)}</b></a> <span class="small muted">${esc(n)}</span>` : `<b>${esc(n)}</b>`}${ort ? ` <span class="small muted">· ${esc(ort)}</span>` : ''}${e ? ` <span class="small muted">· ${eur(e)}</span>` : ''}</span></li>`).join('')}</ul>` : ''}
    ${linksHtml(q.links || [])}
    ${pjPP([o.id], [p.nr])}<p class="srcline">Quelle: CORDIS, Europäische Kommission (© Europäische Union, CC BY 4.0), Export abgerufen ${dat(META.cordis_stand || '')} · nur Beteiligte aus der Schweiz · Beträge in EUR, nicht umgerechnet</p>`;
}
async function openExtProject(o, p, li) {
  const E = { s: 'snf' }[p._ext], k = short(o.id), d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel'); d._from = li;
  body.innerHTML = '<p class="muted">Lädt …</p>'; d.hidden = false; $('#drawer-bg').hidden = false;
  const q = await pjDet(E, k, p.nr);
  const RS = { 'Gesuchsteller:in': 'Gesuch', 'Mitgesuchsteller:in': 'Mitgesuch', 'Gesuchsteller:in im Ausland': 'Gesuch Ausland', Projektpartner: 'Partner', Praxispartner: 'Praxis', Kontaktperson: 'Kontakt', Mitarbeit: 'Mitarbeit' };
  const ps = (q.personen || []).map(([r, n, inst, et]) => ({ role: RS[r] || r, name: n, sub: inst, et }));
  const grp = {}; ps.forEach((x) => (grp[x.role] ??= []).push(x));
  const depS = q.dep?.[1] || (p._dep && p._dep !== 'nicht zuordenbar' ? p._dep : '');
  body.innerHTML = `<p class="eyebrow">Projekt · ${esc(o.kurz)}${depS ? ` · ${esc(depS.replace(/^(Departement|Dipartimento|Department)\s+/, ''))}` : ''} · SNF</p><h2 id="drawer-h">${esc(p.titel || '(ohne Titel)')}</h2>
    ${q.titel_en && q.titel_en !== p.titel ? `<p class="small muted">${esc(q.titel_en)}</p>` : ''}
    <p class="pmeta"><span class="pm-nr">${esc(p.nr)}</span><span class="pm-c">${esc(p.instr)}</span><span class="pm-c ${p._s === 'laufend' ? 'on' : ''}">${p._s}</span>${q.url ? `<a class="arl" href="${esc(q.url)}" target="_blank" rel="noopener">SNF-Datenportal ↗</a>` : ''}</p>
    <dl class="facts2"><div><dt>Laufzeit</dt><dd>${dat(p.start)} – ${dat(p.ende)}</dd></div><div><dt>Bewilligt (ganzes Projekt)</dt><dd>${p.chf ? `CHF ${fmt(p.chf)}` : '–'}</dd></div>
      <div class="w"><dt>Rolle der ${esc(o.kurz)}</dt><dd>${esc(p.rolle)}${p.konf < 1 ? '<br><span class="small muted">abgeleitet aus der heutigen Zugehörigkeit einer beteiligten Person (Personenliste des SNF)</span>' : ''}</dd></div>
      <div class="w"><dt>Hauptinstitution laut SNF</dt><dd>${esc(q.institution || '–')}${q.institut ? `<br><span class="small muted">${esc(q.institut)}</span>` : ''}</dd></div>
      ${q.dep ? `<div class="w"><dt>Departement der ${esc(o.kurz)}</dt><dd>${depHtml(q.dep)}</dd></div>` : p._dep && p._dep !== 'nicht zuordenbar' ? `<div class="w"><dt>Departement der ${esc(o.kurz)}</dt><dd>${esc(p._dep)}<br><span class="small muted">zugeordnet über das Institut laut SNF</span></dd></div>` : ''}
      <div class="w"><dt>Disziplin</dt><dd>${esc(q.disziplin || p.geb || '–')}</dd></div></dl>
    ${pjTH(q)}<h3>Zusammenfassung</h3>${q.abstract ? `<div class="pabs-w"><p class="pabs">${esc(q.abstract)}</p></div>` : (q.ohne_abstract ? `<p class="muted">Die Zusammenfassung steht im ${q.url ? `<a href="${esc(q.url)}" target="_blank" rel="noopener">SNF-Datenportal ↗</a>` : 'SNF-Datenportal'} (für Universitäten und ETH-Bereich hier nicht gespeichert).</p>` : '<p class="muted">Keine Zusammenfassung im SNF-Datenportal.</p>')}
    ${q.stichworte ? `<p class="pkw">${q.stichworte.split(/\s*;\s*/).filter(Boolean).map((w) => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
    ${ps.length ? `<h3>Beteiligte laut SNF <span class="small muted">(${ps.length})</span></h3><ul class="pbet2 pbet-fh">${Object.entries(grp).map(([r, xs]) => xs.length > 3
      ? `<li class="pb-group"><span class="pb-tags"><span class="pb-t">${esc(r)}</span></span><span class="pb-many">${xs.map((x) => `<span>${esc(x.name)}${x.sub ? ` <small class="muted">${esc(x.sub)}</small>` : ''}${ethTag(x.et)}</span>`).join('')}</span></li>`
      : xs.map((x) => `<li><span class="pb-tags"><span class="pb-t">${esc(r)}</span></span><span class="pb-tx">${esc(x.name)}${x.sub ? ` <span class="small muted">· ${esc(x.sub)}</span>` : ''}${ethTag(x.et)}</span></li>`).join('')).join('')}</ul>` : ''}
    ${linksHtml(q.links || [])}
    ${pjPP([o.id], [p.nr])}<p class="srcline">Quelle: SNF-Datenportal (data.snf.ch), Export via opendata.swiss · Betrag: bewilligte Summe des ganzen Projekts, nicht nur der Anteil der ${esc(o.kurz)} · Personen nur mit Name, Rolle und Institution</p>`;
}
async function projectList(el, o) {
  const k = short(o.id); ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json();
  PRJ ??= await fetch('data/projekte.json').then((r) => r.json());
  const PI = Object.fromEntries(PRJ.felder.map((f, i) => [f, i])), oi = PRJ.werte.org.indexOf(o.id);
  const fhRows = PRJ.zeilen.filter((z) => z[PI.src] === 1 && z[PI.org] === oi).map((z) => ({ _fh: z[PI.nr], titel: z[PI.titel], start: z[PI.start], ende: z[PI.ende], chf: null,
    geldgeber: PRJ.werte.ag[z[PI.ag]], _g: PRJ.werte.ag[z[PI.ag]], status: z[PI.laufend] ? 'In Bearbeitung' : 'Abgeschlossen', _y: z[PI.jahr], _b: null, _src: 'f',
    _dep: (PI.dep != null && PRJ.werte.dep?.[z[PI.dep]]) || 'nicht zuordenbar' }));
  // one funder grouping for both sources (FH pages are grouped in the build; ARAMIS: fördernde Stelle des Bundes)
  const gA = (g) => (/INNOSUISSE|KTI|CTI/i.test(g || '') ? 'Innosuisse / KTI' : /COST|EU/i.test(g || '') ? 'EU-Programme' : 'weitere Bundesstellen');
  // external funders' own databases (SNF; later EU/CORDIS): rows [nr, titel, start, ende, chf, instrument, rolle, konf, status, dep, gebiet]
  const EXT = { s: { key: 'snf', lab: 'SNF', ag: 'SNF' }, e: { key: 'cordis', lab: 'EU (CORDIS)', ag: 'EU-Programme' } };
  const extRows = [];
  for (const [x, E] of Object.entries(EXT)) {
    if (!META[E.key]?.[o.id] && !META['uh_' + E.key]?.[o.id]) continue;
    EXTD[E.key + k] ??= await (await fetch(`data/${E.key}/${k}.json`)).json();
    extRows.push(...EXTD[E.key + k].map(([nr, titel, start, ende, chf, instr, rolle, konf, st, dep, geb, eur]) => ({ _ext: x, nr, titel, start, ende, chf, eur, geldgeber: E.ag, _g: E.ag,
      status: st === 'laufend' ? 'In Bearbeitung' : 'Abgeschlossen', _y: +String(start).slice(0, 4) || null, _b: null, _src: x, _dep: dep || 'nicht zuordenbar',
      instr: x === 'e' ? `${geb} · ${instr}` : instr, rolle, konf, geb, _r: /Haupt|^Gesuchsteller|Koordination/.test(rolle) ? 'leitend' : 'beteiligt' })));
  }
  // foundations' own lists; a project that also has a page at the FH appears only there
  const SF = await (STF ??= fetch('data/stiftungen.json').then((r) => r.json()).catch(() => { STF = null; return { projekte: [] }; }));
  // same project on the FH page and at a foundation: one row, with the amount of the foundation, found under both sources
  const RL = await stlLoad(), drin = new Set(), SB = Object.fromEntries(SF.projekte.map((z) => [z[8], z]));
  fhRows.forEach((p) => { const g = [...new Set((RL[String(p._fh).split('#')[0]] || []).filter((x) => x[4]).map((x) => x[0]))].map((x) => SB[x]).filter(Boolean); if (!g.length) return; g.forEach((z) => drin.add(z[8]));
    p._src2 = 't'; p.chf = g.reduce((a, z) => a + (z[4] || 0), 0) || null; p.geldgeber = [...new Set(g.map((z) => z[0]))].join(' · '); p._g = 'Stiftungen'; p.kurz = g.map((z) => z[1]).join(' '); });
  // contracts from simap.ch; one with a project page at the school is the same row
  const SM = (await smLoad()).z.filter((z) => z[1] === k), smIn = new Set();
  fhRows.forEach((p) => { const z = SM.find((x) => x[13] && x[13] === String(p._fh).split('#')[0]); if (!z || p._src2) return; smIn.add(z); p._src2 = 'z'; p.chf = z[5]; });
  const smRows = SM.filter((z) => !smIn.has(z)).map((z) => ({ _sm: z, titel: z[2], start: z[4], ende: '', chf: z[5], geldgeber: z[3], kurz: z[3], _g: 'Öffentliche Aufträge', _y: +z[4].slice(0, 4), _b: null, _src: 'z', status: 'unklar', _dep: 'nicht zuordenbar', _r: '' }));
  const heute = new Date().toISOString().slice(0, 10), stRows = SF.projekte.filter((z) => z[3] >= 2000 && z[5].some(([x]) => x === o.id) && !drin.has(z[8])).map((z) => ({ _st: z[8], titel: z[2], nr: z[1], start: z[10] || String(z[3]), ende: z[11] || '', chf: z[4], geldgeber: z[0], _g: 'Stiftungen', _y: z[3], _b: null, _src: 't',
    status: !z[11] ? 'unklar' : z[11] >= heute ? 'In Bearbeitung' : 'Abgeschlossen', _dep: z[12]?.[short(o.id)] || 'nicht zuordenbar', _r: z[5].find(([x]) => x === o.id)[1] ? 'leitend' : 'beteiligt' }));
  const all = [...ARP[k].map((p) => ({ ...p, _y: +String(p.start).slice(0, 4) || null, _b: (p.bereich || '').replace(/^\d+\s*/, '').replace('Förderbereich ', '') || 'ohne Angabe', _src: 'a',
    _g: gA(p.geldgeber), _dep: p.dep || 'nicht zuordenbar' })), ...extRows, ...stRows, ...smRows, ...fhRows]
    .map((p) => ({ ...p, _s: p.status === 'In Bearbeitung' ? 'laufend' : p.status === 'unklar' ? 'unklar' : 'abgeschlossen', _c: p.chf == null ? 'ohne Betrag' : p.chf < 100000 ? '< 100\'000' : p.chf < 1e6 ? '100\'000 – 1 Mio.' : '> 1 Mio.',
      _q: `${p.titel} ${p.nr || ''} ${p.kurz || ''}`.toLowerCase() }))
    .sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')));
  const nAr = ARP[k].length, nFh = fhRows.length;
  const nZwei = fhRows.filter((p) => p._src2 === 't').length, NS = { a: nAr, f: nFh, t: stRows.length + nZwei, z: SM.length }; Object.keys(EXT).forEach((x) => (NS[x] = extRows.filter((p) => p._src === x).length));
  const SORD = ['a', ...Object.keys(EXT), 't', 'z', 'f'].filter((x) => NS[x]);
  const F = { q: '', y0: null, y1: null, s: null, d: null, r: null, p: null, b: null, g: null, c: null };
  const SRC = Object.fromEntries(SORD.map((x) => [x, true])); // all sources on; each can be switched off (at least one stays on)
  const SRCL = { a: 'ARAMIS (Bund)', t: 'Stiftungen', z: 'Aufträge (simap)', f: `${o.kurz}-Seite`, ...Object.fromEntries(Object.entries(EXT).map(([x, E]) => [x, E.lab])) };
  const STIP = { a: 'ARAMIS, Forschungsdatenbank des Bundes: vom Bund geförderte Projekte (u. a. Innosuisse), mit Beträgen',
    s: `SNF-Datenportal: vom Schweizerischen Nationalfonds geförderte Projekte, an denen die ${o.kurz} beteiligt ist – als Hauptinstitution oder über Gesuchstellende, Partner und Mitarbeitende (diese nach heutiger Zugehörigkeit der Person), mit bewilligtem Betrag des ganzen Projekts`,
    e: `CORDIS, Projektdatenbank der EU-Kommission: EU-Forschungsrahmenprogramme FP5 bis Horizon Europe, an denen die ${o.kurz} beteiligt ist – als Koordination, Partner oder assoziierter Partner, mit EU-Beitrag an die ${o.kurz} in EUR`,
    t: `Projektlisten der Stiftungen (Gebert Rüf, Age, Mercator Schweiz, Hasler, Biäsch): Projekte mit der ${o.kurz} in der Leitung oder als Beteiligte, mit dem Beitrag an das ganze Projekt. Projekte, die auch auf der Projektseite der FH stehen, sind zusammengeführt und erscheinen einmal.`,
    z: `Öffentliche Aufträge auf simap.ch: Dienstleistungen, für die die ${o.kurz} seit Juli 2024 den Zuschlag erhielt, mit dem publizierten Preis. Kleinere Aufträge müssen nicht publiziert werden und fehlen meist.`,
    f: `Projektdatenbank der ${o.kurz}: auch Auftrags-, Dienstleistungs- und intern finanzierte Projekte, ohne Beträge. Projekte, die schon in ARAMIS, beim SNF oder in CORDIS verknüpft sind, erscheinen nur einmal.` };
  // common facets for both sources first; ARAMIS-only facets marked and hidden when ARAMIS is off
  const FACETS = [['s', 'Status', '_s'], ['d', 'Departement', '_dep'], ['g', 'Geldgeber', '_g'], ['r', 'Rolle', '_r', ['s', 'e', 't']], ['p', 'Programm', 'geb', ['e']], ['b', 'Bereich', '_b', ['a']], ['c', 'Bewilligt CHF', '_c', ['a', 's', 't', 'z']]];
  const onlyLab = (only) => `nur ${only.map((x) => (x === 'a' ? 'ARAMIS' : SRCL[x])).join(', ')}`;
  const C_ORDER = ['< 100\'000', '100\'000 – 1 Mio.', '> 1 Mio.', 'ohne Betrag'];
  const pass = (p, skip) => (SRC[p._src] || (p._src2 && SRC[p._src2])) && (!F.q || p._q.includes(F.q)) && (skip === 'y' || F.y0 == null || (p._y >= F.y0 && p._y <= F.y1))
    && FACETS.every(([key, , fld]) => skip === key || F[key] == null || p[fld] === F[key]);
  const years = [...new Set(all.map((p) => p._y).filter(Boolean))].sort((a, b) => a - b);
  let f = all, shown = 0, lastY = null;
  card(el, { title: `Projekte der ${o.kurz}`, sub: `${fmt(all.length)} Projekte seit 2000: ${fmt(nAr)} in ARAMIS (Bund)${NS.s ? `, ${fmt(NS.s)} beim SNF` : ''}${NS.e ? `, ${fmt(NS.e)} in EU-Programmen` : ''}${NS.t ? `, ${fmt(NS.t)} aus Projektlisten von Stiftungen` : ''}${NS.z ? `, ${fmt(NS.z)} ${NS.z === 1 ? 'Auftrag' : 'Aufträge'} von simap` : ''}${nFh ? `, ${fmt(nFh)} ${nZwei ? '' : 'weitere '}von der Projektseite der ${o.kurz}${nZwei ? ` (${fmt(nZwei)} davon auch bei einer Stiftung, einmal gezählt)` : ''}` : ''} · Maus über ein Projekt für das Wichtigste, Klick für Details`,
    kz: NS.z ? ['K-PRJ-06', 'K-PRJ-08'] : ['K-PRJ-06'], src: ['aramis'], srcline: `${AR_SRC}${NS.s ? ` · SNF: <a href="https://data.snf.ch" target="_blank" rel="noopener">SNF-Datenportal</a> (Export via opendata.swiss, abgerufen ${dat(META.snf_stand || '')})` : ''}${NS.e ? ` · EU: <a href="https://cordis.europa.eu" target="_blank" rel="noopener">CORDIS</a> © Europäische Union, CC BY 4.0 (abgerufen ${dat(META.cordis_stand || '')}; Beträge in EUR)` : ''}${NS.t ? ' · Stiftungen: eigene Projektlisten der Stiftungen (Seite «Finanzierung»)' : ''}${NS.z ? ` · Aufträge: <a href="https://www.simap.ch" target="_blank" rel="noopener">simap.ch</a> (Zuschläge für Dienstleistungen seit 1. Juli 2024)` : ''}${nFh ? ' · weitere Projekte: Projektseiten bzw. Forschungsportal der Hochschule (ohne Beträge)' : ''}`,
    draw: (b) => {
      b.innerHTML = `<div class="pf2"><div class="pf2-top"><label class="pf2-q"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg>
            <input type="search" placeholder="Titel, Nummer oder Stichwort …" aria-label="Projekte durchsuchen"></label>
          <span class="pf-n" aria-live="polite"></span><button type="button" class="pf-reset" hidden>Zurücksetzen</button></div>
        <div class="srcsw" role="group" aria-label="Quellen"><span class="pf2-lab">Quellen</span></div>
        <div class="pf2-grid"><div class="pf2-y"><div class="pf2-lab">Startjahr <small>Klick = Jahr · Shift+Klick = Zeitraum</small></div><div class="pf-hist" role="group" aria-label="Startjahr"></div>
          <div class="hist-leg">${SORD.map((x) => `<span><i class="${x}"></i>${esc(x === 'a' ? 'ARAMIS' : SRCL[x])}</span>`).join('')}</div></div>
          <div class="pf-facets pf2-f"></div></div></div>
        <ul class="plist pscroll"></ul>`;
      const ul = $('.plist', b), hist = $('.pf-hist', b), fac = $('.pf-facets', b), nEl = $('.pf-n', b), reset = $('.pf-reset', b), sw = $('.srcsw', b);
      const item = (p, i) => (p._ext
        ? `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(`<b>${esc(p.titel)}</b><br><span class=tmuted>${esc(SRCL[p._src])} · ${esc(p.instr)} · ${esc(o.kurz)}: ${esc(p.rolle)}${p.konf < 1 ? ' (laut heutiger Zugehörigkeit)' : ''}</span><br>${dat(p.start)} – ${dat(p.ende)} · ${p._s}${p.chf ? ` · CHF ${fmt(p.chf)}` : ''}<br><span class=tmuted>Klicken für Details</span>`)}"><div class="pt"><b>${esc(p.titel || '(ohne Titel)')}</b><span class="pl-src ${p._src}">${esc(SRCL[p._src])}</span></div><span>${p._dep !== 'nicht zuordenbar' ? `${esc(p._dep)} · ` : ''}${esc(p.instr)} · ${esc(p.rolle)} · ${dat(p.start)} – ${dat(p.ende)}${p.chf ? ` · <b class="pa-chf">${chf(p.chf)}</b>` : ''}${p.eur ? ` · EU-Beitrag EUR ${fmt(p.eur)}` : ''} · ${p._s}</span></li>`
        : p._sm
        ? `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(`<b>${esc(p.titel)}</b><br><span class=tmuted>Öffentlicher Auftrag · ${esc(p._sm[6])}${p._sm[9] ? ' · Bietergemeinschaft' : ''}</span><br>${esc(p.geldgeber)}<br>Zuschlag ${dat(p.start)}${p.chf ? ` · CHF ${fmt(p.chf)}` : ''}<br><span class=tmuted>Klicken für Details</span>`)}"><div class="pt"><b>${esc(p.titel)}</b><span class="pl-src z">Auftrag</span></div><span>${esc(p.geldgeber)} · Zuschlag ${dat(p.start)}${p.chf ? ` · <b class="pa-chf">${chf(p.chf)}</b>` : ''}</span></li>`
        : p._st
        ? `<li tabindex="0" role="button" data-i="${i}" data-stp="${esc(p._st)}"><div class="pt"><b>${esc(p.titel || '(ohne Titel)')}</b><span class="pl-src t">Stiftung</span></div><span>${esc(p.geldgeber)} · ${p._r === 'leitend' ? 'Leitung' : 'beteiligt'} · ${p._y}${p.chf ? ` · <b class="pa-chf">${chf(p.chf)}</b>` : ''}</span></li>`
        : p._fh
        ? `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(`<b>${esc(p.titel)}</b><br><span class=tmuted>Projektseite der ${esc(o.kurz)} · ${esc(p.geldgeber)}</span><br>${p.start ? dat(p.start) : '–'} – ${p.ende ? dat(p.ende) : '–'} · ${p._s}<br><span class=tmuted>Klicken für Details</span>`)}"><div class="pt"><b>${esc(p.titel || '(ohne Titel)')}</b><span class="pl-src f">${esc(o.kurz)}-Seite</span>${p._src2 ? `<span class="pl-src ${p._src2}">${p._src2 === 'z' ? 'Auftrag' : 'Stiftung'}</span>` : ''}</div><span>${p._dep !== 'nicht zuordenbar' ? `${esc(p._dep)} · ` : ''}${esc(p.geldgeber)} · ${p.start ? dat(p.start) : '–'} – ${p.ende ? dat(p.ende) : '–'}${p.chf ? ` · <b class="pa-chf">${chf(p.chf)}</b>` : ''} · ${p._s}</span></li>`
        : `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(pTip(p))}"><div class="pt"><b>${esc(p.titel || '(ohne Titel)')}</b><span class="pl-src a">ARAMIS</span>${arLink(p, '↗')}</div><span>${p._dep !== 'nicht zuordenbar' ? `${esc(p._dep)} · ` : ''}${esc(p.geldgeber)} · ${dat(p.start)} – ${dat(p.ende)}${p.chf ? ` · <b class="pa-chf">${chf(p.chf)}</b>` : ''} · ${esc(p.status || '')}${p.konf === 'medium' ? ' · Zuordnung mittel' : ''}</span></li>`);
      const more = () => { if (shown >= f.length) return; ul.insertAdjacentHTML('beforeend', f.slice(shown, shown + 40).map((p, j) => item(p, shown + j)).join('')); shown = Math.min(f.length, shown + 40); };
      const render = () => {
        f = all.filter((p) => pass(p));
        // year histogram (counts under all other filters), selected range highlighted
        // sources: two toggles with counts under the other filters
        const ns = Object.fromEntries(SORD.map((x) => [x, 0])); all.filter((p) => { const on = SRC[p._src]; SRC[p._src] = true; const ok = pass(p); SRC[p._src] = on; return ok; }).forEach((p) => ns[p._src]++); all.forEach((p) => { const y = p._src2; if (!y) return; const on = SRC[y]; SRC[y] = true; if (pass(p)) ns[y]++; SRC[y] = on; });
        sw.innerHTML = `<span class="pf2-lab">Quellen</span>${SORD.map((x) => `<button type="button" class="srcb ${x} ${SRC[x] ? 'on' : ''}" data-src="${x}" aria-pressed="${SRC[x]}"
            data-tip="${esc(STIP[x] || '')}"><i></i>${esc(SRCL[x])} <small>${fmt(ns[x])}</small></button>`).join('')}`;
        // year histogram, stacked by source (counts under all other filters), selected range highlighted
        const fy = all.filter((p) => pass(p, 'y')), cnt = Object.fromEntries(years.map((y) => [y, Object.fromEntries(SORD.map((x) => [x, 0]))])); fy.forEach((p) => { if (p._y in cnt) cnt[p._y][p._src]++; });
        const tot = (c) => SORD.reduce((a, x) => a + c[x], 0), mx = Math.max(1, ...Object.values(cnt).map(tot));
        hist.innerHTML = years.map((y) => { const on = F.y0 == null || (y >= F.y0 && y <= F.y1), c = cnt[y], t = tot(c);
          return `<button type="button" data-y="${y}" class="${on ? '' : 'off'}" data-tip="<b>${y}</b>: ${fmt(t)} Projekte${SORD.filter((x) => c[x]).length > 1 ? `<br>${SORD.filter((x) => c[x]).map((x) => `${esc(x === 'a' ? 'ARAMIS' : SRCL[x])} ${fmt(c[x])}`).join(' · ')}` : ''}<br><span class=tmuted>Klick: nur dieses Jahr · Shift+Klick: Zeitraum</span>" aria-label="${y}: ${t} Projekte"><b class="stk">${SORD.slice().reverse().map((x) => `<i class="${x}" style="height:${(c[x] ? Math.max(2, 40 * c[x] / mx) : 0).toFixed(1)}px"></i>`).join('')}</b>${y % 5 === 0 ? `<span>${y}</span>` : ''}</button>`; }).join('');
        fac.innerHTML = FACETS.map(([key, lab0, fld, only]) => {
          if (only && !only.some((x) => SRC[x])) return '';
          const lab = only && SORD.some((x) => SRC[x] && !only.includes(x)) ? `${lab0} <em class="only">${onlyLab(only.filter((x) => NS[x]))}</em>` : lab0;
          const cc = {}; all.filter((p) => pass(p, key) && (!only || only.includes(p._src))).forEach((p) => { cc[p[fld]] = (cc[p[fld]] || 0) + 1; });
          const vals = Object.entries(cc).sort((x, y2) => (key === 'c' ? C_ORDER.indexOf(x[0]) - C_ORDER.indexOf(y2[0]) : y2[1] - x[1]));
          if (vals.length < 2 && F[key] == null) return '';
          if (key === 'd' && vals.length <= 9) return `<div class="pf2-lab">${lab}</div><span class="chips" role="group" aria-label="${lab0}"><button type="button" data-k="d" data-v="" aria-pressed="${F.d == null}">alle</button>${vals.map(([v, n]) => `<button type="button" data-k="d" data-v="${esc(v)}" aria-pressed="${F.d === v}">${esc(v.replace(/^Departement /, ''))} <small>${fmt(n)}</small></button>`).join('')}</span>`;
          if (key === 's') return `<div class="pf2-lab">${lab}</div><span class="seg seg-s" role="group" aria-label="${lab}"><button type="button" data-k="s" data-v="" aria-pressed="${F.s == null}">alle</button>${vals.map(([v, n]) => `<button type="button" data-k="s" data-v="${esc(v)}" aria-pressed="${F.s === v}">${esc(v)} <small>${fmt(n)}</small></button>`).join('')}</span>`;
          const mx = Math.max(1, ...vals.map((x) => x[1]));
          return `<div class="pf2-lab">${lab}</div><div class="dd ${F[key] != null ? 'on' : ''}"><button type="button" class="dd-b" data-dd="${key}" aria-expanded="false">${F[key] != null ? esc(F[key]) : `alle <small>${vals.length}</small>`}<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
            ${F[key] != null ? `<button type="button" class="dd-x" data-k="${key}" data-v="" aria-label="${lab} zurücksetzen">×</button>` : ''}
            <div class="dd-m" hidden role="listbox">${vals.map(([v, n]) => `<button type="button" role="option" class="dd-o ${F[key] === v ? 'on' : ''}" data-k="${key}" data-v="${esc(v)}"><span>${esc(v)}</span><i style="--w:${(100 * n / mx).toFixed(0)}%"></i><small>${fmt(n)}</small></button>`).join('')}</div></div>`; }).join('');
        const active = F.q || F.y0 != null || FACETS.some(([key]) => F[key] != null);
        nEl.innerHTML = `<b>${fmt(f.length)}</b> von ${fmt(all.length)}${F.y0 != null ? ` · ${F.y0 === F.y1 ? F.y0 : `${F.y0}–${F.y1}`}` : ''}${f.some((p) => p.chf) ? ` · CHF ${fmt(f.reduce((a, p) => a + (p.chf || 0), 0))} <small>(${SRC.f && nFh ? 'ohne FH-Seite; ' : ''}SNF: ganzes Projekt)</small>` : ''}`;
        reset.hidden = !active;
        ul.innerHTML = f.length ? '' : '<li class="muted">Keine Projekte für diese Auswahl</li>'; shown = 0; ul.scrollTop = 0; more();
      };
      sw.onclick = (e) => { const bt = e.target.closest('[data-src]'); if (!bt) return; const x = bt.dataset.src;
        SRC[x] = !SRC[x]; if (!SORD.some((z) => SRC[z])) SRC[SORD.find((z) => z !== x) || x] = true; // at least one source stays on
        FACETS.forEach(([key, , , only]) => { if (only && !only.some((z) => SRC[z])) F[key] = null; }); render(); };
      hist.onclick = (e) => { const bt = e.target.closest('button[data-y]'); if (!bt) return; const y = +bt.dataset.y;
        if (e.shiftKey && lastY != null) { F.y0 = Math.min(lastY, y); F.y1 = Math.max(lastY, y); }
        else if (F.y0 === y && F.y1 === y) { F.y0 = F.y1 = null; } else { F.y0 = F.y1 = y; lastY = y; }
        render(); };
      const closeDD = () => fac.querySelectorAll('.dd-m').forEach((m) => { m.hidden = true; m.previousElementSibling?.setAttribute?.('aria-expanded', 'false'); });
      fac.onclick = (e) => {
        const t = e.target.closest('.dd-b'); if (t) { const m = t.parentElement.querySelector('.dd-m'), open = m.hidden; closeDD(); m.hidden = !open; t.setAttribute('aria-expanded', open); e.stopPropagation(); return; }
        const c = e.target.closest('[data-k]'); if (!c) return; const v = c.dataset.v || null; F[c.dataset.k] = c.classList.contains('dd-o') && F[c.dataset.k] === v ? null : v; render(); };
      document.addEventListener('click', (e) => { if (!e.target.closest('.dd')) closeDD(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDD(); });
      reset.onclick = () => { Object.keys(F).forEach((x) => (F[x] = x === 'q' ? '' : null)); $('input', b).value = ''; lastY = null; render(); };
      $('input', b).oninput = (e) => { F.q = e.target.value.toLowerCase(); render(); };
      ul.onscroll = () => { if (ul.scrollTop + ul.clientHeight > ul.scrollHeight - 200) more(); };
      const pick = (e) => { const li = e.target.closest('li[data-i]'); if (!li || e.target.closest('a')) return; const p = f[+li.dataset.i]; if (p._ext === 'e') openEuProject(o, p, li); else if (p._ext) openExtProject(o, p, li); else if (p._sm) openSimap(o, p._sm, li); else if (p._st) openStiProject(p._st, li); else if (p._fh) openFhProject(o, p._fh, li); else openProject(o, p, li); };
      ul.onclick = pick; ul.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
      render();
    },
    table: () => tableHtml(['Quelle', 'Nr.', 'Titel', 'Geldgeber', 'Start', 'Ende', 'CHF', 'Status', 'Bereich'], all.filter((p) => pass(p)).map((p) => [p._src, p.nr || '', p.titel, p.geldgeber, p.start, p.ende, p.chf ?? '', p.status, p._b])) });
}

function finAll() {
  // sum over all Fachbereiche of the BFS finance statistics (same view as on the Fachbereich page, K-FIN-04)
  const fy = FIN.jahre.at(-1), L = FIN.leistungen, mine = store.mine, TH = [...new Set(Object.keys(FIN.werte).map((k) => k.split('|')[1]))];
  const sum = (o, l, y) => TH.reduce((a, t) => a + finVal(o, t, l, y), 0);
  const rows = META.orgs.map((o) => { const r = { id: o.id, label: o.kurz }; L.forEach((l) => (r[l.id] = sum(o.id, l.id, fy))); r.total = L.reduce((a, l) => a + r[l.id], 0); return r; })
    .filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  if (!rows.length) return;
  const tot = Object.fromEntries(L.map((l) => [l.id, rows.reduce((a, r) => a + r[l.id], 0)])), all = Object.values(tot).reduce((a, v) => a + v, 0);
  const prev = Object.fromEntries(L.map((l) => [l.id, META.orgs.reduce((a, o) => a + sum(o.id, l.id, fy - 5), 0)]));
  const me = rows.find((r) => r.id === mine);
  $('#ftall').innerHTML = `<div class="tiles">${L.map((l) => `<div class="tile"><div class="v">${mio(tot[l.id])}</div><div class="l"><i class="lt-dot" style="background:${LCOL[l.id]}"></i>${esc(l.label)} · ${pct(all ? tot[l.id] / all : null, 0)}</div>
    <div class="d">CHF ${fy}, alle öffentlichen FH${prev[l.id] ? ` · ${tot[l.id] >= prev[l.id] ? '+' : ''}${pct(tot[l.id] / prev[l.id] - 1, 0)} seit ${fy - 5}` : ''}${me ? `<br>${esc(me.label)}: ${mio(me[l.id])}` : ''}</div></div>`).join('')}</div>`;
  card($('#fcall'), { title: 'Wofür erzielen die Fachhochschulen ihre Erlöse?', sub: `Betriebserlöse ${fy} nach Leistung und Hochschule, alle Fachbereiche, alle Geldgeber · total ${mio(all)} CHF`,
    kz: ['K-FIN-04'], src: ['bfs-shis-finanzen'], srcline: FIN_SRC + ' · Summe über alle Fachbereiche · ohne HWZ, Kalaidos FH, SBS, CRCS (nicht in der Finanzstatistik)',
    draw: (b) => smallMultiples(b, rows, L, `alle Fachbereiche · Betriebserlöse ${fy}`),
    table: () => tableHtml(['Hochschule', ...L.map((l) => `${l.label} CHF`), 'Total CHF', 'Anteil Forschung %'], rows.map((r) => [r.label, ...L.map((l) => r[l.id]), r.total, fmt(100 * r.forschung / r.total, 1)]), (x) => me && x[0] === me.label) });
}
function pageThemes() {
  const all = META.themen.filter((t) => t.id !== 'nicht-zuteilbar').map((t) => ({ ...t, s: series({ thema: t.id }), w: series({ thema: t.id, frauen: true }), m: series({ thema: t.id, stufen: ['master'] }) }));
  const y = lastYear(), i = yi(y), tot = series()[i], orgs = META.orgs.filter((o) => o.id !== 'org:andere-fh');
  const dlt = (t, k) => { const b = i - k; return b >= 0 && t.s[b] ? t.s[i] / t.s[b] - 1 : null; };
  const sg = (c) => (c == null ? '–' : `${c >= 0 ? '+' : ''}${pct(c, 0)}`);
  main.innerHTML = band('<a href="#/">Start</a> › Fachbereiche', 'Themen', 'Fachbereiche im Vergleich', `Die zwölf Fachbereiche der Fachhochschulen nach BFS, Studierende ${sy(y)}. Maus über eine Kachel zeigt Verlauf, Zusammensetzung und die grössten Hochschulen. Klick öffnet das Barometer.`)
    + `<div class="wrap page"><p class="themes-leg">Je Kachel: Studierende ${sy(y)} und vor 10 Jahren (▲▼) · Balken unten = Erlöse nach Leistung: ${FIN.leistungen.map((l) => `<span><i style="background:${LCOL[l.id]}"></i>${esc(l.label)}</span>`).join('')}</p><div class="themes" id="thg"></div>
      <p class="srcline" style="margin-top:18px">${STU_SRC} · Grundstudium (Bachelor, Master, Diplom) · Veränderung gegenüber zehn Jahren davor · <a href="#/daten">ⓘ Methode</a></p>
      <h2 style="margin-top:34px">Erlöse nach Leistung – alle Fachbereiche</h2><p class="muted small" style="margin:-4px 0 12px">Lehre, Forschung, Weiterbildung und Dienstleistungen, summiert über alle Fachbereiche – Betriebserlöse aller Geldgeber gemäss BFS-Finanzstatistik.</p>
      <div id="ftall"></div><div id="fcall"></div>
      ${secTree(y)}
      <div id="fb-ang" style="margin-top:var(--gap)"></div>
      <p class="note">Weitere Themen (Energie, Digitalisierung und KI, Gesundheit und Alter …) folgen mit Projekten und Publikationen – siehe Kompass-Taxonomie.</p></div>`;
  finAll();
  anLoad().then((D) => { const el = $('#fb-ang'); if (!el) return;
    card(el, { title: 'Studienangebot je Fachbereich', sub: 'Studiengänge, Weiterbildungen und Kurse der Fachhochschulen nach Fachbereich und Stufe (aktueller Katalog). Klick öffnet das Angebot im Fachbereich.', kz: ['K-ANG-01'], src: ['studyprogrammes', 'sdbb-weiterbildung'],
      srcline: `Quellen: swissuniversities (studyprogrammes.ch) und SDBB (berufsberatung.ch) · Zuordnung über Departement und Themen (R-ANG-03 bis R-ANG-06) · <a href="#/angebote">Angebot →</a>`,
      draw: (b) => { anFbBars(b, D, {}, () => {}); b.addEventListener('click', (e) => { const r = e.target.closest('.an-fbr'); if (r) { e.stopImmediatePropagation(); location.hash = `#/angebote/-/fb:${r.dataset.fb}`; } }, true); },
      table: () => tableHtml(['Fachbereich', 'Angebote'], anFbs(D).map(([k, n]) => [fbLabel(k), n])) }); });
  homeTreemap(META.themen.filter((t) => t.id !== 'nicht-zuteilbar'), i);
  const th = [...all].sort((p, q) => q.s[i] - p.s[i]);
  $('#thg').innerHTML = th.map((t, r) => {
    const v = t.s[i], fh = orgs.map((o) => ({ o, v: series({ org: o.id, thema: t.id })[i] })).filter((d) => d.v > 0).sort((p, q) => q.v - p.v);
    const first = t.s.findIndex((x) => x > 0), peak = t.s.indexOf(Math.max(...t.s));
    const wsh = v ? t.w[i] / v : 0, msh = v ? t.m[i] / v : 0, d10 = dlt(t, 10);
    // mini area chart 2000–today with peak
    const aW = 300, aH = 64, amx = Math.max(...t.s, 1), aX = (k) => aW * k / (STU.jahre.length - 1), aY = (x) => aH - 2 - (aH - 10) * x / amx;
    const ap = t.s.map((x, k) => (k < first ? null : `${aX(k).toFixed(1)},${aY(x).toFixed(1)}`)).filter(Boolean);
    const area = `<svg class="tv-area" viewBox="0 0 ${aW} ${aH + 12}"><path d="M${aX(first)},${aH} L${ap.join(' L')} L${aX(i)},${aH}Z" fill="rgba(31,95,168,.15)"/><polyline points="${ap.join(' ')}" fill="none" stroke="#1f5fa8" stroke-width="2"/>
      <circle cx="${aX(peak)}" cy="${aY(t.s[peak])}" r="3.5" fill="#e8701a"/><text x="${Math.min(aX(peak), aW - 4)}" y="${Math.max(9, aY(t.s[peak]) - 6)}" text-anchor="${aX(peak) > aW - 60 ? 'end' : 'middle'}" font-size="10" fill="#b5520c">Höchststand ${fmt(t.s[peak])}</text>
      <text x="0" y="${aH + 11}" font-size="9.5" fill="#6b7785">${STU.jahre[first]}</text><text x="${aW}" y="${aH + 11}" font-size="9.5" fill="#6b7785" text-anchor="end">${y}</text></svg>`;
    // change 1 / 5 / 10 years as diverging bars
    const ch = [[1, dlt(t, 1)], [5, dlt(t, 5)], [10, d10]], cm = Math.max(0.2, ...ch.map(([, c]) => Math.abs(c || 0)));
    const chg = ch.map(([k, c]) => `<div class="tv-ch"><span>${k} J.</span><div class="tv-cb"><i style="${c >= 0 ? 'left:50%' : `right:50%`};width:${(50 * Math.abs(c || 0) / cm).toFixed(1)}%;background:${c >= 0 ? '#2f8a57' : '#c2410c'}"></i></div><b class="${c >= 0 ? 'up' : 'dn'}">${sg(c)}</b></div>`).join('');
    const split = (l1, p1, l2, c1, c2) => `<div class="tv-sp"><div class="tv-spb"><i style="width:${(100 * p1).toFixed(1)}%;background:${c1}"></i><i style="width:${(100 - 100 * p1).toFixed(1)}%;background:${c2}"></i></div><div class="tv-spl"><span><i style="background:${c1}"></i>${l1} ${pct(p1, 0)}</span><span><i style="background:${c2}"></i>${l2} ${pct(1 - p1, 0)}</span></div></div>`;
    const fmx = fh[0]?.v || 1;
    const top = fh.slice(0, 5).map((d) => `<div class="tv-fh"><span class="tv-lg">${signetImg(d.o.id, 40) || `<b>${esc(d.o.kurz)}</b>`}</span><div class="tv-fb"><i style="width:${(100 * d.v / fmx).toFixed(1)}%"></i></div><b>${fmt(d.v)}</b><em>${pct(d.v / v, 0)}</em></div>`).join('');
    const tipHtml = `<div class="ttv"><div class="tv-h">${fbIcon(t.id, 26)}<div><b>${esc(t.label)}</b><span>Rang ${r + 1} von ${th.length} · ${fh.length} Hochschulen</span></div></div>
      <div class="tv-k"><div><b>${fmt(v)}</b><span>Studierende ${sy(y)}</span></div><div><b>${pct(v / tot, 1)}</b><span>aller FH-Studierenden</span></div><div><b class="${(d10 || 0) >= 0 ? 'up' : 'dn'}">${sg(d10)}</b><span>in 10 Jahren</span></div></div>
      <div class="tv-t">Entwicklung seit ${sy(STU.jahre[first])}</div>${area}
      <div class="tv-g"><div><div class="tv-t">Veränderung</div>${chg}</div><div><div class="tv-t">Zusammensetzung</div>${split('Frauen', wsh, 'Männer', '#e8701a', '#9db4ca')}${split('Bachelor', 1 - msh, 'Master', '#1f5fa8', '#7fb0e0')}</div></div>
      <div class="tv-t">Grösste Hochschulen</div>${top}${fh.length > 5 ? `<div class="tv-more">+ ${fh.length - 5} weitere</div>` : ''}</div>`;
    // lean tile: number + sparkline, then today vs. 10 years ago (share, women, FH count), then revenue split by Leistung
    const W = 120, H = 34, mx = Math.max(...t.s, 1), X = (k) => W * k / (STU.jahre.length - 1), Yv = (x) => H - 2 - (H - 6) * x / mx;
    const pts = t.s.map((x, k) => (k < first ? null : `${X(k).toFixed(1)},${Yv(x).toFixed(1)}`)).filter(Boolean).join(' ');
    const sp = `<svg class="tsp2" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M${X(first)},${H} L${pts.replaceAll(' ', ' L')} L${X(i)},${H}Z" fill="rgba(31,95,168,.10)"/><polyline points="${pts}" fill="none" stroke="var(--brand)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
    const c = dlt(t, 10), j = i - 10, yj = STU.jahre[j];
    const sh = v / tot, shj = j >= 0 && t.s[j] ? t.s[j] / series()[j] : null;
    const wj = j >= 0 && t.s[j] ? t.w[j] / t.s[j] : null, nfj = j >= 0 ? orgs.filter((o) => series({ org: o.id, thema: t.id })[j] > 0).length : null;
    const arr = (now, then, eps) => (then == null ? '' : now - then > eps ? '<i class="up">▲</i>' : then - now > eps ? '<i class="dn">▼</i>' : '<i class="eq">▶</i>');
    const kpi = (lab, now, then, a, cls = '') => `<div class="tk ${cls}"><span>${lab}</span><b>${now}</b><em>${then == null ? '' : `${a} ${yj}: ${then}`}</em></div>`;
    const fy = FIN.jahre.at(-1), fl = FIN.leistungen.map((l) => ({ ...l, v: orgs.reduce((a2, o) => a2 + finVal(o.id, t.id, l.id, fy), 0) })), ft = fl.reduce((a2, l) => a2 + l.v, 0);
    const fin = ft ? `<div class="tfin"><span>Erlöse ${fy} · ${mio(ft, 0)} CHF</span><div class="tfb">${fl.map((l) => (l.v > 0 ? `<i style="flex:${l.v / ft};background:${LCOL[l.id]}" title="${esc(l.label)} ${pct(l.v / ft, 0)}">${l.v / ft >= 0.14 ? pct(l.v / ft, 0) : ''}</i>` : '')).join('')}</div></div>`
      : `<div class="tfin"><span>Erlöse: keine Finanzdaten (nicht in der BFS-Finanzstatistik)</span></div>`;
    // side panel (M-11): the hover blocks plus all FH (each opens its FH panel), revenue by Leistung and the way to the full page
    FBP[t.id] = `<p class="eyebrow">Fachbereich <span>· Rang ${r + 1} von ${th.length}</span></p><div class="pd-h">${fbIcon(t.id, 26)}<h2 id="drawer-h">${esc(t.label)}</h2></div>
      <div class="pd-k sp-keep"><span><b>${fmt(v)}</b>Studierende ${sy(y)}</span><span><b>${pct(v / tot, 1)}</b>aller FH-Studierenden</span><span><b class="${(d10 || 0) >= 0 ? 'up' : 'dn'}">${sg(d10)}</b>in 10 Jahren</span><a class="pd-prof sp-go" href="#/thema/${t.id}">Fachbereich-Seite →</a></div>
      <h3 class="an-h3">Entwicklung</h3><div class="ttv sp-ttv">${area}<div class="tv-g"><div><div class="tv-t">Veränderung</div>${chg}</div><div><div class="tv-t">Zusammensetzung</div>${split('Frauen', wsh, 'Männer', '#e8701a', '#9db4ca')}${split('Bachelor', 1 - msh, 'Master', '#1f5fa8', '#7fb0e0')}</div></div></div>
      <h3 class="an-h3">Hochschulen <span class="sp-n">${fh.length}</span></h3><div class="ttv sp-ttv">${fh.map((d) => `<a class="tv-fh fb-fh" href="#/org/${short(d.o.id)}" title="${esc(d.o.kurz)}: ${fmt(d.v)} Studierende – Klick öffnet die Hochschule"><span class="tv-lg">${signetImg(d.o.id, 40) || `<b>${esc(d.o.kurz)}</b>`}</span><div class="tv-fb"><i style="width:${(100 * d.v / fmx).toFixed(1)}%"></i></div><b>${fmt(d.v)}</b><em>${pct(d.v / v, 0)}</em></a>`).join('')}</div>
      <h3 class="an-h3">Erlöse ${FIN.jahre.at(-1)}</h3>${fin}
      <p class="srcline">${STU_SRC} · Grundstudium (Bachelor, Master, Diplom); Erlöse: BFS-Finanzstatistik</p>`;
    return `<a class="theme t2" href="#/thema/${t.id}" data-tip="${esc(tipHtml)}"><h3>${fbIcon(t.id, 20, 'lead')}<span>${esc(t.label)}</span></h3>
      <div class="ttop"><div><div class="v">${fmt(v)}</div><div class="d">Studierende${c == null ? '' : ' · <b class="' + (c >= 0 ? 'up' : 'dn') + '">' + sg(c) + '</b> in 10 J.'}</div></div>${sp}</div>
      <div class="tks">${kpi('Anteil', pct(sh, 0), shj == null ? null : pct(shj, 0), arr(sh, shj, 0.005))}${kpi('Frauen', pct(wsh, 0), wj == null ? null : pct(wj, 0), arr(wsh, wj, 0.005), 'fr')}${kpi('Hochschulen', fh.length, nfj, arr(fh.length, nfj, 0))}</div>
      ${fin}</a>`;
  }).join('');
  $('#thg').addEventListener('click', (e) => { const a = e.target.closest('a.theme.t2'); if (!a || e.metaKey || e.ctrlKey) return; e.preventDefault(); tip.hidden = true;
    const id = a.getAttribute('href').split('/').pop(), d = drawer(), body = $('.dbody', d); d._from = a; d._partner = null;
    document.querySelectorAll('#thg a.theme.sel').forEach((x) => x.classList.remove('sel')); a.classList.add('sel');
    body.innerHTML = FBP[id] || ''; d.hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0;
    anLoad().then((D) => { const sl = body.querySelector('.srcline'); if (sl && !body.querySelector('.fb-ang')) sl.insertAdjacentHTML('beforebegin', `<div class="fb-ang"><h3 class="an-h3">Angebot</h3>${anFbBlock(D, id)}</div>`); }); });
}
const FBP = {};

function pageTheme(id) {
  const t = META.themen.find((x) => x.id === id); if (!t) return notFound();
  const st = { y: lastYear(), stufe: 'grund' };
  main.innerHTML = band(`<a href="#/">Start</a> › <a href="#/themen">Fachbereiche</a> › ${esc(t.label)}`, 'Barometer Fachbereich', `<span class="titlerow">${fbIcon(t.id, 40, 'title')}<span>${esc(t.label)}</span></span>`, 'Alle Fachhochschulen im gleichen Fachbereich nebeneinander.')
    + `<div class="wrap page"><div class="controls"><div id="yr" class="ysw-host"></div>
      <span class="seg" role="group" aria-label="Studienstufe">${Object.entries(STUFEN).map(([k, v]) => `<button type="button" data-s="${k}" aria-pressed="${k === 'grund'}">${v.l}</button>`).join('')}</span></div>
      <div id="tiles"></div>${nwThemeBox(t)}<div class="grid2"><div id="c1"></div><div id="c2"></div></div>
      <h2 class="sec">Erlöse nach Leistung</h2><p class="small muted sec-lead">Lehre, Forschung, Weiterbildung und Dienstleistungen im Fachbereich – Betriebserlöse aller Geldgeber gemäss BFS-Finanzstatistik.</p>
      <div id="ftiles"></div><div id="c3"></div></div>`;
  const draw = () => {
    const i = yi(st.y), S = STUFEN[st.stufe].s, mine = store.mine;
    const rows = META.orgs.filter((o) => o.id !== 'org:andere-fh').map((o) => {
      const v = series({ org: o.id, thema: id, stufen: S })[i], all = series({ org: o.id, stufen: S })[i], wv = series({ org: o.id, thema: id, stufen: S, frauen: true })[i];
      return { id: o.id, label: o.kurz, value: v, share: all ? v / all : null, w: v ? wv / v : null, href: `#/org/${short(o.id)}` };
    }).filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    const tot = rows.reduce((a, d) => a + d.value, 0), me = rows.find((d) => d.id === mine);
    $('#tiles').innerHTML = `<div class="tiles"><div class="tile"><div class="v">${fmt(tot)}</div><div class="l">Studierende ${sy(st.y)}</div><div class="d">${STUFEN[st.stufe].l}, alle FH</div></div>
      <div class="tile"><div class="v">${rows.length}</div><div class="l">Hochschulen mit Angebot</div><div class="d">mit Studierenden in diesem Fachbereich</div></div>
      <div class="tile"><div class="v">${rows[0] ? pct(rows[0].value / tot, 0) : '–'}</div><div class="l">Grösste: ${rows[0] ? esc(rows[0].label) : '–'}</div><div class="d">${rows[0] ? `${fmt(rows[0].value)} Studierende` : ''}</div></div>
      <div class="tile"><div class="v">${tot ? pct(rows.reduce((x, d) => x + d.value * (d.w || 0), 0) / tot, 0) : '–'}</div><div class="l">Frauenanteil</div><div class="d">alle FH in diesem Fachbereich</div></div></div>`;
    $('#c1').innerHTML = ''; $('#c2').innerHTML = '';
    card($('#c1'), { title: `Wie viele Studierende hat ${t.label} an den Fachhochschulen?`, sub: `${STUFEN[st.stufe].l}, ${sy(st.y)} · Personen`, kz: ['K-STU-01', 'K-STU-03', 'K-STU-02'], src: ['bfs-shis-studierende'], srcline: STU_SRC,
      draw: (b) => barsH(b, rows.map((d) => ({ ...d, extra: `Marktanteil ${pct(d.value / tot)}` })), { unit: 'Studierende' }),
      table: () => tableHtml(['Hochschule', 'Studierende', 'Marktanteil %', 'Anteil an der FH %', 'Frauen %'], rows.map((d) => [d.label, d.value, fmt(100 * d.value / tot, 1), fmt(100 * d.share, 1), fmt(100 * d.w, 0)]), (r) => me && r[0] === me.label) });
    const ch = series({ thema: id, stufen: S }), mys = mine ? series({ org: mine, thema: id, stufen: S }) : null;
    card($('#c2'), mys && mys.some((v) => v > 0)
      ? { title: `Wächst der Marktanteil der ${orgById(mine).kurz}?`, sub: `Anteil an allen Studierenden im Fachbereich, ${STUFEN[st.stufe].l}`, kz: ['K-STU-03'], src: ['bfs-shis-studierende'], srcline: STU_SRC,
        draw: (b) => line(b, STU.jahre, [{ label: orgById(mine).kurz, values: mys.map((v, k) => (ch[k] && v ? v / ch[k] : null)), color: 'var(--accent)', strong: true }], { valueFmt: (v) => pct(v, 0) }),
        table: () => tableHtml(['Studienjahr', orgById(mine).kurz, 'Alle FH', 'Marktanteil %'], STU.jahre.map((y, k) => [sy(y), mys[k], ch[k], ch[k] ? fmt(100 * mys[k] / ch[k], 1) : '–'])) }
      : { title: `Wie hat sich ${t.label} seit 2000 entwickelt?`, sub: `Alle FH, ${STUFEN[st.stufe].l} · Personen im Wintersemester`, kz: ['K-STU-01'], src: ['bfs-shis-studierende'], srcline: STU_SRC,
        draw: (b) => line(b, STU.jahre, [{ label: 'Alle FH', values: ch, color: 'var(--brand)', strong: true }], { unit: 'Studierende' }),
        table: () => tableHtml(['Studienjahr', 'Studierende'], STU.jahre.map((y, k) => [sy(y), ch[k]])) });
  };
  const drawFin = () => {
    if (!FIN) return;
    const fy = Math.min(st.y, FIN.jahre.at(-1)), L = FIN.leistungen, mine = store.mine;
    if (fy < FIN.jahre[0]) { $('#ftiles').innerHTML = `<p class="note">Die Finanzstatistik beginnt mit dem Rechnungsjahr ${FIN.jahre[0]}.</p>`; $('#c3').innerHTML = ''; return; }
    const rows = META.orgs.map((o) => { const r = { id: o.id, label: o.kurz }; L.forEach((l) => (r[l.id] = finVal(o.id, id, l.id, fy))); r.total = L.reduce((a, l) => a + r[l.id], 0); return r; })
      .filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
    const tot = Object.fromEntries(L.map((l) => [l.id, rows.reduce((a, r) => a + r[l.id], 0)])), all = Object.values(tot).reduce((a, v) => a + v, 0);
    const prev = Object.fromEntries(L.map((l) => [l.id, META.orgs.reduce((a, o) => a + finVal(o.id, id, l.id, fy - 5), 0)]));
    const me = rows.find((r) => r.id === mine);
    $('#ftiles').innerHTML = rows.length ? `<div class="tiles">${L.map((l) => `<div class="tile"><div class="v">${mio(tot[l.id])}</div><div class="l">${esc(l.label)} · ${pct(all ? tot[l.id] / all : null, 0)}</div>
      <div class="d">CHF ${fy}, alle öffentlichen FH${prev[l.id] ? ` · ${tot[l.id] >= prev[l.id] ? '+' : ''}${pct(tot[l.id] / prev[l.id] - 1, 0)} seit ${fy - 5}` : ''}${me ? `<br>${esc(me.label)}: ${mio(me[l.id])}` : ''}</div></div>`).join('')}</div>`
      : `<p class="note">Für diesen Fachbereich weist die Finanzstatistik keine Erlöse aus (z. B. Sport: die EHSM ist nicht Teil der Statistik).</p>`;
    $('#c3').innerHTML = '';
    if (!rows.length) return;
    const noFin = META.orgs.filter((o) => !o.bis && series({ org: o.id, thema: id, stufen: GRUND })[yi(Math.min(st.y, lastYear()))] > 0 && !rows.some((r) => r.id === o.id)).map((o) => o.kurz);
    card($('#c3'), { title: `Wofür erzielen die Fachhochschulen in ${t.label} ihre Erlöse?`, sub: `Betriebserlöse ${fy} nach Leistung und Hochschule, alle Geldgeber${st.y > fy ? ` · neuestes Rechnungsjahr der Finanzstatistik` : ''}`,
      kz: ['K-FIN-04'], src: ['bfs-shis-finanzen'], srcline: FIN_SRC + (noFin.length ? ` · ohne ${esc(noFin.join(', '))} (nicht in der Finanzstatistik)` : ''),
      draw: (b) => smallMultiples(b, rows, L, `${t.label} · Betriebserlöse ${fy}`),
      table: () => tableHtml(['Hochschule', ...L.map((l) => `${l.label} CHF`), 'Total CHF', 'Anteil Forschung %'], rows.map((r) => [r.label, ...L.map((l) => r[l.id]), r.total, fmt(100 * r.forschung / r.total, 1)]), (x) => me && x[0] === me.label) });
  };
  yearSwitch($('#yr'), STU.jahre, st.y, (y) => { st.y = y; draw(); drawFin(); });
  main.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => { st.stufe = b.dataset.s; main.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); }));
  draw(); drawFin();
}

// ---------- Finanzierung (UC-FI-01): who pays, by which rules, and how the FH differ. Rules: research docs/recherche/fh-finanzierung-*.md, every figure linked to its source
const FQ_SRC = 'https://disseminate.stats.swiss/rest/data/CH1.HSFIN,DF_HSFIN_FH_FINZQUELLE,1.0.0/all?startPeriod=2000&dimensionAtObservation=AllDimensions';
const FIN_RULES = {
  traeger: { wer: 'Trägerkanton(e)', basis: 'Je FH eigenes Gesetz, Konkordat oder Staatsvertrag', punkte: ['Finanzieren den Rest: Global- oder Restfinanzierung über einen mehrjährigen Leistungsauftrag.', 'Teils zahlen sie für eigene Studierende zuerst den FHV-Tarif (HSLU, OST, SUPSI), dann den Rest.', 'Grösster Geldgeber jeder öffentlichen FH.'], links: [] },
  fhv: { wer: 'Andere Kantone (FHV)', basis: 'Interkantonale Fachhochschulvereinbarung FHV vom 12.6.2003', punkte: ['Der Wohnsitzkanton zahlt der FH eine Pauschale pro Studierende und Jahr.', 'Tarif je Fachbereichsgruppe, deckt 85 % der Ausbildungskosten (nach Gebühren, Infrastruktur, Bund).', 'Nur Bachelor und Master, keine Weiterbildung. 2025/26: 11\'300 bis 29\'800 CHF.'], links: [['FHV', 'https://be.lexwork.naz.ch/de/dta/439.21-1.pdf'], ['EDK-Tarife 2025–27', 'https://edudoc.ch/record/238091/files/FHV-Tarife_Studienjahre_2025-26_2026-27_d.pdf']] },
  bund: { wer: 'Bund – Grundbeiträge SBFI', basis: 'HFKG (SR 414.20) Art. 47–51 · V-HFKG Art. 7–17', punkte: ['Der Bund trägt 30 % der Referenzkosten (ab 2027 «höchstens 30 %»).', 'Verteilt nach Leistung: 85 % Lehre, 15 % Forschung.', 'Zahlungsrahmen 2025–2028: 2\'397 Mio. CHF.'], links: [['HFKG', 'https://www.fedlex.admin.ch/eli/cc/2014/691/de'], ['V-HFKG', 'https://www.fedlex.admin.ch/eli/cc/2016/741/de'], ['BB 2025–28', 'https://www.fedlex.admin.ch/eli/fga/2024/2532/de']] },
  foerderung: { wer: 'Forschungsförderung', basis: 'FIFG (SR 420.1) · Innosuisse-Gesetz · EU-Programmabkommen', punkte: ['Innosuisse zahlt die direkten Kosten der Hochschule; der Umsetzungspartner trägt 40–60 % des Projekts.', 'SNF-Projektförderung offen für FH; Overhead höchstens 15 %.', 'EU: Horizon Europe 2021–24 nicht assoziiert, ab 2025 wieder assoziiert.'], links: [['FIFG', 'https://www.fedlex.admin.ch/eli/cc/2013/786/de'], ['BB Innosuisse 2025–28', 'https://www.fedlex.admin.ch/eli/fga/2024/2458/de'], ['SBFI EU-Programme', 'https://www.sbfi.admin.ch/de/eu-programme-fuer-forschung-und-innovation']] },
  gebuehren: { wer: 'Studierende – Gebühren', basis: 'Gebührenordnungen der Träger; FHV Art. 10', punkte: ['Bachelor/Master: 700–1\'000 CHF pro Semester an öffentlichen FH, Zuschlag für Bildungsausländer:innen.', 'Weiterbildung (CAS, DAS, MAS) mindestens kostendeckend (WeBiG Art. 9).', 'Erhöhungen seit 2025: HES-SO, FHNW, BFH, SUPSI (ab 2027/28).'], links: [] },
  dritte: { wer: 'Dritte und übrige', basis: 'Verträge, Aufträge, Weiterbildung, Private', punkte: ['Aufträge und Dienstleistungen für Wirtschaft und Verwaltung.', 'Weiterbildungserträge von Firmen und Privaten.', 'Übrige Erträge (Mieten, Verkäufe u. a.).'], links: [] },
};
const FIN_FH = [ // Trägerschaft, Mechanismus, Gebühren je FH (Recherche, Stand 12/2026)
  ['org:bfh', 'BE', 'Leistungsauftrag (4 J.), pauschaler Kantonsbeitrag', 'https://be.lexwork.naz.ch/de/dta/435.411.pdf', 850, '2\'550'],
  ['org:hesso', 'BE, FR, VD, VS, NE, GE, JU', 'Budget des Comité gouvernemental; Kantone 5 % fix, 50 % nach Studierenden, 45 % Standortvorteil', 'https://silgeneve.ch/legis/program/books/rsg/htm/rsg_c1_27.htm', 700, '1\'500'],
  ['org:fhnw', 'AG, BL, BS, SO', 'Globalbeitrag als Restfinanzierung; 80 % nach Wohnsitz, 20 % nach Studienort', 'https://so.ch/fileadmin/internet/staatskanzlei/stk-volksrechte/pdf/2005/229-2004-staatsv-beil.pdf', 750, '1\'000 / ≥ 5\'000'],
  ['org:hslu', 'LU, UR, SZ, OW, NW, ZG', 'FHV-Tarif für eigene Studierende + Restfinanzierung; Standortvorteil 6 % des Umsatzes', 'https://zg.lexwork.naz.ch/de/dta/414.31.pdf', 800, '1\'300'],
  ['org:ost', 'SG, SZ, GL, AR, AI, TG, FL', 'FHV + Zuschlag je Fachbereich (28.65–62.49 %); SG Pauschale inkl. FHV', 'https://sg.lexwork.naz.ch/de/dta/218.21.pdf', 1000, '1\'500'],
  ['org:fhgr', 'GR', 'Leistungsauftrag mit Globalbeitrag', 'https://gr.lexwork.naz.ch/de/dta/427.200.pdf', 960, '1\'550 ?'],
  ['org:zhaw', 'ZH', 'Kantonsrat bewilligt Kostenbeitrag je Hochschule (Globalbudget)', 'https://zhdk.ch/file/live/3f/3fc430c50188573a219fadaa82e8b6bfeb6f38b2/fachhochschulgesetz_414.10_2.4.07_95_fahg.pdf', 720, '1\'220'],
  ['org:zhdk', 'ZH', 'Kantonsrat bewilligt Kostenbeitrag je Hochschule (Globalbudget)', 'https://zhdk.ch/file/live/3f/3fc430c50188573a219fadaa82e8b6bfeb6f38b2/fachhochschulgesetz_414.10_2.4.07_95_fahg.pdf', 720, '1\'220'],
  ['org:supsi', 'TI', 'FHV-Äquivalent pro Tessiner Studierende + Betriebs- und Infrastrukturbeitrag', 'https://www3.ti.ch/COMUNICAZIONI/240933/M8438%20Politica%20universitaria%202025-2028.pdf', 800, '1\'600'],
];
const FHV_TARIF = [['Musik, Film, Theater, Kunst', 29800], ['Land-/Forstw., Chemie, Life Sciences', 29100], ['Technik und IT', 24300], ['Architektur, Bau, Planung', 21900], ['Design', 20900], ['Gesundheit', 16200], ['Soziale Arbeit, Psychologie, Linguistik', 12800], ['Wirtschaft und Dienstleistungen', 11300]];

// FH annual reports (data/manual/fh_finanzberichte_ertrag.csv): contributions per Träger canton, and the BFS ↔ report check
const KT_COL = ['#0f5e57', '#2f7d74', '#4fa39a', '#7cbdb4', '#a9d5cf', '#cfe8e4'];
const repLink = (u, p) => (u ? `${u}${p ? `#page=${p}` : ''}` : '');
const KL = { identisch: ['✓', 'übereinstimmend', 'ok'], rundung: ['≈', 'Rundung/Periodisierung (≤ 3 %)', 'ok'], erklaert: ['ⓘ', 'Abweichung erklärt (Abgrenzung)', 'ex'], offen: ['?', 'offen', 'op'] };
function finReports(elKt, elChk, only) {
  const B = FIN?.berichte; if (!B?.traeger) return;
  const REP = 'Quelle: Jahresrechnungen und Jahresberichte der Fachhochschulen (Seite je Wert verlinkt) · Vergleich mit <a href="' + FQ_SRC + '" target="_blank" rel="noopener">BFS, Finanzen der FH nach Finanzierungsquelle</a>';
  if (elKt) { const rows = Object.entries(B.traeger).map(([id, t]) => ({ id, ...t, tot: t.items.reduce((a, x) => a + x.chf, 0) })).sort((a, b) => b.tot - a.tot), mx = rows[0]?.tot || 1;
    card(elKt, { title: 'Wie viel zahlen die einzelnen Trägerkantone?', sub: 'Anteile der Trägerkantone je Hochschule (100 % = Total rechts, Mio. CHF laut Jahresrechnung) · die Abgrenzung unterscheidet sich je Hochschule (Zeile beachten) · OST: keine Jahresrechnung publiziert', src: ['fh-berichte'], srcline: REP,
      draw: (b) => { b.innerHTML = `<div class="fi-kt">${rows.map((r) => `<div class="fk-r"><a class="hl-n" href="#/org/${short(r.id)}">${signetImg(r.id, 52) || esc(orgById(r.id)?.kurz)}</a>
        <span class="fk-b" style="width:100%">${r.items.map((x, k) => `<a href="${repLink(x.url, x.seite)}" target="_blank" rel="noopener" style="flex:${x.chf};background:${KT_COL[Math.min(k, KT_COL.length - 1)]};color:${k > 3 ? '#1b2a3a' : '#fff'}" data-tip="${esc(`<b>${esc(orgById(r.id)?.kurz)} · ${esc(x.kt)}</b><br>${mio(x.chf, 1)} CHF (${pct(x.chf / r.tot, 0)}) · ${r.jahr}<br><span class=tmuted>${esc(r.was)}<br>Jahresrechnung${x.seite ? `, S. ${x.seite}` : ''} – Klick öffnet den Bericht</span>`)}">${x.chf / r.tot >= 0.07 ? (x.kt.replace(' (Arc)', '').length > 4 && x.chf / r.tot < 0.2 ? pct(x.chf / r.tot, 0) : `${esc(x.kt.replace(' (Arc)', ''))} ${pct(x.chf / r.tot, 0)}`) : x.chf / r.tot >= 0.035 ? esc(x.kt.replace(' (Arc)', '').split(',')[0]) : ''}</a>`).join('')}</span>
        <b class="fk-t">${mio(r.tot, 0)}</b><span class="fk-w">${r.jahr} · ${esc(r.was)}</span></div>`).join('')}</div>`; },
      table: () => tableHtml(['Hochschule', 'Jahr', 'Kanton', 'CHF', 'Abgrenzung', 'Seite'], rows.flatMap((r) => r.items.map((x) => [orgById(r.id)?.kurz, r.jahr, x.kt, x.chf, r.was, x.seite || '']))) }); }
  if (elChk) { const C = B.abgleich.filter((c) => !only || c.org === only); if (!C.length) return;
    const th = [...new Set(B.abgleich.map((c) => c.thema))], orgs = [...new Set(C.map((c) => c.org))].sort((a, b) => fundRow(b, 2025).total - fundRow(a, 2025).total);
    const n = (k) => C.filter((c) => c.klasse === k).length;
    const cell = (c) => { const k = KL[c.klasse]; return `<a class="kb ${k[2]}" href="${repLink(c.url, c.seite)}" target="_blank" rel="noopener" data-tip="${esc(`<b>${esc(orgById(c.org)?.kurz)} · ${esc(c.thema)} · ${c.jahr}</b><br>BFS ${mio(c.bfs, 1)} · Jahresrechnung ${mio(c.bericht, 1)} · ${c.diff == null ? '' : `${c.diff >= 0 ? '+' : ''}${fmt(100 * c.diff, 1)} %`}<br><b>${k[1]}</b>${c.text ? `: ${esc(c.text)}` : ''}<br><span class=tmuted>Klick öffnet den Bericht${c.seite ? `, S. ${c.seite}` : ''}</span>`)}">${k[0]}</a>`; };
    card(elChk, { title: only ? 'Stimmen Bundesstatistik und Jahresrechnung überein?' : 'Stimmen Bundesstatistik und Jahresrechnungen überein?', sub: `${C.length} Vergleiche BFS ↔ Jahresrechnung: ${n('identisch') + n('rundung')} übereinstimmend, ${n('erklaert')} erklärt durch Abgrenzung (z. B. Pädagogische Hochschule, Infrastruktur), ${n('offen')} offen · Maus über ein Zeichen: Beträge und Begründung`, src: ['fh-berichte', 'bfs-shis-finanzen'], srcline: REP,
      draw: (b) => { b.innerHTML = `<div class="hl-leg">${Object.entries(KL).filter(([k], i, a) => a.findIndex((x) => x[1][2] === KL[k][2] && x[1][0] === KL[k][0]) === i).map(([, k]) => `<span><span class="kb ${k[2]}">${k[0]}</span>${k[1]}</span>`).join('')}</div>
        <table class="fchk"><thead><tr><th></th>${th.map((t) => `<th>${esc(t)}</th>`).join('')}</tr></thead><tbody>${orgs.map((o) => `<tr><th>${signetImg(o, 48) || esc(orgById(o)?.kurz)}</th>${th.map((t) => { const c = C.find((x) => x.org === o && x.thema === t); return `<td>${c ? cell(c) : '<span class="kb na">–</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`; },
      table: () => tableHtml(['Hochschule', 'Thema', 'Jahr', 'BFS CHF', 'Jahresrechnung CHF', 'Differenz %', 'Einordnung', 'Begründung', 'Seite'], C.map((c) => [orgById(c.org)?.kurz, c.thema, c.jahr, c.bfs, c.bericht, c.diff == null ? '' : fmt(100 * c.diff, 1), KL[c.klasse][1], c.text, c.seite || ''])) }); }
}

// foundation projects: rows of the page «Finanzierung» plus the details of the side card (stiftung_projekte.json), loaded on demand
let STI = null;
const stiLoad = () => (STI ??= Promise.all(['stiftungen', 'stiftung_projekte'].map((f) => fetch(`data/${f}.json`).then((r) => r.json()))).then(([s, d]) => ({ q: Object.fromEntries(s.quellen.map((x) => [x[0], x])), logos: s.logos || {}, by: Object.fromEntries(s.projekte.map((z) => [z[8], z])), d })).catch(() => { STI = null; return null; }));
const stiLogo = (S, n) => { const l = S.logos?.[n]; return l ? `<img class="fi-lg${l[2] ? ' hell' : ''}" src="${esc(l[0])}" alt="" loading="lazy">` : ''; };
// further content of a foundation's project page: full text, results, partners, publications, links (stiftung_d, one of 32 files)
const STM = {};
const stiMehr = (k) => { const n = [...k].reduce((a, c) => a + c.codePointAt(0), 0) % 32; return (STM[n] ??= fetch(`data/stiftung_d/${n}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => { delete STM[n]; return {}; })).then((d) => d[k] || {}); };
const stiL = (h, L, n = 5) => (L?.length ? `<h3 class="an-h3">${h} <span class="sp-n">${L.length}</span></h3><ul class="st-m${L.length > n + 1 ? ' zu' : ''}" style="--n:${n}">${L.map(([t, u], i) => `<li${L.length > n + 1 && i >= n ? ' class="mm"' : ''}>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>` : esc(t)}</li>`).join('')}</ul>${L.length > n + 1 ? `<button type="button" class="pabs-more st-mz">Alle ${L.length} zeigen <span aria-hidden="true">▾</span></button>` : ''}` : '');
const stiAbs = (t) => `<div class="pabs-w">${t.split(/\n+/).map((x) => `<p class="pabs">${esc(x)}</p>`).join('')}</div>`;
const stiUp = (up) => (up.length ? `<h3 class="an-h3">Personen der Universitäten und des ETH-Bereichs <span class="sp-n">${up.length}</span></h3><ul class="pj-pl pj-uh">${up.map(([o, n, fn, eh, u, r]) => { const h = `<span class="un-av">${esc(n.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).slice(0, 2).join(''))}</span><span><b>${esc(n)}</b><small>${esc([orgById(`org:${o}`)?.kurz, fn, eh].filter(Boolean).join(' · '))}</small></span>${r === 'Leitung' ? '<em class="pj-rl r-leitung">Leitung</em>' : ''}`; return `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${h}</a>` : `<div>${h}</div>`}</li>`; }).join('')}</ul>` : '');
const stiChf = (chf, k) => (chf ? `CHF ${fmt(chf)}${k > chf ? `<span class="st-q" role="img" aria-label="${pct(chf / k, 0)} der Gesamtkosten"><i style="width:${(100 * chf / k).toFixed(1)}%"></i></span><small class="muted">${pct(chf / k, 0)} von CHF ${fmt(k)} Gesamtkosten</small>` : ''}` : '<span class="muted">keine Angabe</span>');
const stiPa = (P) => (P?.length ? `<div class="st-pa">${P.map(([n, o]) => (o && orgById(`org:${o}`) ? `<a href="#/org/${o}" class="pchip">${signetImg(`org:${o}`, 28)}${esc(n)}</a>` : partChip(n))).join('')}</div>` : '');
// one project, two sources (R-STI-04 to 06, 08 «gleich»): the grants of foundations that belong to a project page of the FH
const stlLoad = () => (STL ??= fetch('data/stiftung_links.json').then((r) => r.json()).catch(() => ({})));
async function stiGleich(rec) {
  const R = (await stlLoad())[rec]?.filter((x) => x[4]) || []; if (!R.length) return { G: [] };
  const S = await stiLoad(); if (!S) return { G: [] };
  const G = await Promise.all([...new Set(R.map((x) => x[0]))].filter((k) => S.by[k]).map(async (k) => ({ k, z: S.by[k], x: S.d[k] || [], X: await stiMehr(k) })));
  return { S, G: G.sort((a, b) => (a.z[3] || 0) - (b.z[3] || 0)) };
}
const stiZeit = (x) => { const a = (x[2] || '').slice(0, 4), b = (x[3] || '').slice(0, 4); return a && b ? (a === b ? a : `${a}–${b}`) : ''; };
const stLk = (h, L, tipT = '') => (L.length ? `<h3 class="an-h3"${tipT ? ` data-tip="${esc(tipT)}"` : ''}>${h} <span class="sp-n">${L.length}</span></h3><ul class="pd-pl st-lk">${L.map(([i, [src, o, , t, y]]) => `<li class="pd-pj" data-l="${i}" tabindex="0" role="button" aria-label="Projekt öffnen: ${esc(t)}"><span class="pd-y">${esc(y || '–')}<span class="pd-f">${signetImg(`org:${o}`, 40)}</span></span><div><b>${esc(t)}</b><span class="pd-m"><span>${src === 'FH-Seite' ? `Projektseite der ${esc(orgById(`org:${o}`)?.kurz || o)}` : esc(src)}</span></span></div></li>`).join('')}</ul>` : '');
// way back: foundation projects that equal or belong to a project of another source (stiftung_links.json)
let STL = null;
async function stRvFill(el) {
  el.dataset.done = '1'; const R = await stlLoad(), K0 = JSON.parse(el.dataset.k || '[]'), S0 = new Set();
  const L = JSON.parse(el.dataset.k || '[]').flatMap((k) => R[k] || []).filter((x) => !K0.includes(x[0]) && !S0.has(x[0]) && S0.add(x[0])); if (!L.length) return;
  const S = await stiLoad(); if (!S) return;
  el.innerHTML = `<h3 class="an-h3">Von Stiftungen gefördert <span class="sp-n">${L.length}</span></h3><ul class="pd-pl st-lk">${L.map(([k, st, t, y, g]) => `<li class="pd-pj" data-stp="${esc(k)}" tabindex="0" role="button" aria-label="Projekt öffnen: ${esc(t)}"><span class="pd-y">${y || '–'}<span class="pd-f">${stiLogo(S, st)}</span></span><div><b>${esc(t)}</b><span class="pd-m"><span>${esc(st)}</span><span>${g ? 'dasselbe Projekt' : 'verwandtes Projekt'}</span></span></div></li>`).join('')}</ul>`;
  el.querySelectorAll('li').forEach((e) => { e.onclick = () => openStiProject(e.dataset.stp, e); e.onkeydown = (v) => { if (v.key === 'Enter' || v.key === ' ') { v.preventDefault(); e.onclick(); } }; });
}
new MutationObserver(() => document.querySelectorAll('.st-rv:not([data-done])').forEach(stRvFill)).observe(document.body, { childList: true, subtree: true });
async function openStiProject(key, li) {
  const [S, X] = await Promise.all([stiLoad(), stiMehr(key), partIdx().catch(() => null)]), z = S?.by[key];
  const eins = (S?.d[key]?.[9] || []).find((l) => l[0] === 'FH-Seite' && l[5]); if (eins && orgById(`org:${eins[1]}`)) { openFhProject(orgById(`org:${eins[1]}`), eins[2], li); return; } // same project at the FH: one card
  const d = drawer(), body = $('.dbody', d); d._from = li; tip.hidden = true; d.hidden = false; if (!z) { body.innerHTML = '<p class="muted">Details nicht verfügbar.</p>'; return; }
  const [st, nr, titel, jahr, chf, orgs, url, uf] = z, x = S.d[key] || [], [ab, prog, , , empf, fo, fk, th, up = [], lk = []] = x, zeit = stiZeit(x), Q = S.q[st], fhs = orgs.map(([o]) => o).filter((o) => orgById(o) && !isUH(orgById(o)));
  const F = [[zeit ? 'Laufzeit' : 'Bewilligt', zeit || jahr || '–'], ...(zeit && jahr ? [['Bewilligt', jahr]] : []),
    ['Beitrag der Stiftung', stiChf(chf, X.k)],
    ...(X.k && !(X.k > chf && chf) ? [['Gesamtkosten', `CHF ${fmt(X.k)}`]] : []),
    ['Hochschulen', orgs.map(([o, l]) => { const u = X.u?.[short(o)]; return `<span class="st-hs" data-uf="${esc(short(o))}"><a href="#/org/${short(o)}">${esc(orgById(o)?.kurz || o)}</a>${(u || []).map(([lv, n, c]) => ` › ${c ? `<button type="button" class="pv-u" data-lv="${lv}" data-v="${esc(n)}">${esc(n)}</button>` : esc(n)}`).join('')} <span class="muted">${l ? 'Leitung' : 'beteiligt'}</span></span>`; }).join(''), 'w'],
    ...(empf && !Object.values(X.u || {}).some((u) => u.length > 1) ? [['Empfänger laut Stiftung', esc(empf), 'w']] : []),
    ...(!lk.length && uf ? [['Auch auf der Projektseite der FH', `<a href="${esc(uf)}" target="_blank" rel="noopener">Projektseite ↗</a>`, 'w']] : [])];
  body.innerHTML = `<p class="eyebrow">Projekt · ${esc(orgs.map(([o]) => orgById(o)?.kurz || o).join(', '))} · Stiftung</p><h2 id="drawer-h">${esc(titel)}</h2>
    <p class="pmeta">${stiLogo(S, st)}<span class="pm-c">${esc(st)}</span>${nr ? `<span class="pm-nr">${esc(nr)}</span>` : ''}${prog ? `<span class="pm-c">${esc(prog)}</span>` : ''}${url ? `<a class="arl" href="${esc(url)}" target="_blank" rel="noopener">Seite der Stiftung ↗</a>` : ''}</p>
    <dl class="facts2">${F.map(([a, b, w]) => `<div class="${w || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    ${th ? pjTH({ th }) : ''}<h3>Zusammenfassung</h3>${ab && X.t && !X.t.startsWith(ab.slice(0, 60)) ? `<p class="st-lead">${esc(ab)}</p>` : ''}${X.t || ab ? stiAbs(X.t || ab) : '<p class="muted">Die Stiftung veröffentlicht zu diesem Projekt keine Beschreibung.</p>'}
    ${X.b ? `<h3 class="an-h3">Das Besondere</h3>${stiAbs(X.b)}` : ''}${X.r ? `<h3 class="an-h3">Resultate</h3>${stiAbs(X.r)}` : ''}
    ${X.p ? `<h3 class="an-h3">Partner <span class="sp-n">${X.p.length}</span></h3>${stiPa(X.p)}` : ''}
    ${stLk('Dasselbe Projekt in anderen Quellen', lk.map((l, i) => [i, l]).filter(([, l]) => l[5]))}${stLk('Verwandte Projekte', lk.map((l, i) => [i, l]).filter(([, l]) => !l[5]), 'Gleiche Personen und ähnliches Thema oder dieselbe Idee, aber eine andere Förderung oder Phase.')}
    ${fhs.length ? pjPP(fhs, [key]) : ''}${stiUp(up)}${stiL('Dokumente', X.D)}${stiL('Publikationen', X.P)}${stiL('Links', X.L)}${stiL('In den Medien', X.M)}<p class="srcline">Quelle: <a href="${esc(Q?.[3] || url)}" target="_blank" rel="noopener">${esc(st)}</a>${Q ? `, abgerufen ${esc(dat(Q[4]))}` : ''} · Beitrag an das ganze Projekt, nicht der Anteil der Hochschule</p>`;
  body.querySelectorAll('.st-mz').forEach((b) => { b.onclick = () => { b.previousElementSibling.classList.remove('zu'); b.remove(); }; });
  body.querySelectorAll('.st-lk li[data-l]').forEach((e) => { const l = lk[+e.dataset.l]; e.onclick = () => openPersonProject([l[3], '', l[0], '', '', l[2]], l[1], e); e.onkeydown = (v) => { if (v.key === 'Enter' || v.key === ' ') { v.preventDefault(); e.onclick(); } }; });
}
// hover of the matrix Hochschule × foundation: how much, when, on what, the latest projects (same layout as the partner cards)
function stiTip(S, PA, o, s, TN) {
  const P = PA.filter((z) => (!s || z[0] === s) && (!o || z[5].some(([x]) => x === o))), n = P.length, O = o && orgById(o), mitB = P.filter((z) => z[4]), sum = mitB.reduce((a, z) => a + z[4], 0);
  const lead = o ? P.filter((z) => z[5].some(([x, l]) => x === o && l)).length : 0, by = {}; P.forEach((z) => { if (z[3]) by[z[3]] = (by[z[3]] || 0) + 1; });
  const ys = Object.keys(by).map(Number), Y1 = Math.max(new Date().getFullYear(), ...ys), W = 300, H = 30, bw = W / (Y1 - 1999), mx = Math.max(1, ...Object.values(by)), top = ys.reduce((a, b) => (by[b] > (by[a] || 0) ? b : a), ys[0]);
  const bars = (L, img) => { const m = L[0]?.[1] || 1; return L.map(([k, v, t]) => `<div class="tv-fh ofb"><span class="tv-lg">${img(k)}</span><div class="tv-fb"><i style="width:${(100 * v / m).toFixed(0)}%${t ? ';background:#8e3f96' : ''}"></i></div><b>${t || fmt(v)}</b><em></em></div>`).join(''); };
  const cnt = (f) => { const c = {}; P.forEach((z) => f(z).forEach((k) => { c[k] = (c[k] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
  const sp = !o ? cnt((z) => z[5].map(([x]) => x)).filter(([x]) => orgById(x)) : !s ? cnt((z) => [z[0]]) : [], th = {}; let nT = 0;
  if (TN) P.forEach((z) => { const L = (S.d[z[8]]?.[7] || []).filter((t) => t[1] > 0 && TN[t[0]]), q = L.reduce((a, t) => a + t[1], 0); if (!q) return; nT++; L.forEach(([t, p]) => { th[t] = (th[t] || 0) + p / q; }); });
  const tt = Object.entries(th).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, v]) => [t, v, pct(v / nT, 0)]), lg = o && signetImg(o, 60), neu = P.slice().sort((a, b) => (b[3] || 0) - (a[3] || 0)).slice(0, 3);
  return `<div class="ttv pm-tt st-tt"><div class="pm-hh">${o ? `<span class="st-hl">${lg || `<b>${esc(O.kurz)}</b>`}</span>` : ''}${s ? `<span class="st-hl">${stiLogo(S, s)}</span>` : ''}<div><b>${esc([o && (s ? O.kurz : O.name || O.kurz), s].filter(Boolean).join(' · '))}</b><span>${o && s ? 'gemeinsame Projekte seit 2000' : o ? 'Projekte von Stiftungen seit 2000' : 'Projekte mit Hochschulen seit 2000'}</span></div></div>
    <div class="pm-kpi"><div><b>${fmt(n)}</b><span>${n === 1 ? 'Projekt' : 'Projekte'}</span></div><div><b>${sum ? chfR(sum).replace('CHF ', '') : '–'}</b><span>${sum ? `CHF Beiträge${mitB.length < n ? `, ${mitB.length} von ${n} Projekten` : ''}` : 'CHF nicht veröffentlicht'}</span></div>${o ? `<div><b>${fmt(lead)}</b><span>davon in Leitung</span></div>` : `<div><b>${fmt(sp.length)}</b><span>Hochschulen</span></div>`}</div>
    ${ys.length ? `<div class="tv-t">Bewilligt nach Jahr${mx > 1 ? ` <span class="pm-yn">am meisten ${top}: ${by[top]}</span>` : ''}</div><svg class="pm-yr" viewBox="0 0 ${W} ${H + 12}" width="${W}" height="${H + 12}" aria-hidden="true">${ys.map((y) => { const h = Math.max(2, H * by[y] / mx); return `<rect x="${((y - 2000) * bw + .5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1"${mx > 1 && y === top ? ' class="mx"' : ''}/>`; }).join('')}<line x1="0" x2="${W}" y1="${H + .5}" y2="${H + .5}"/><text x="0" y="${H + 11}">2000</text><text x="${W}" y="${H + 11}" text-anchor="end">${Y1}</text></svg>` : ''}
    ${sp.length ? `<div class="tv-t">${o ? 'Stiftungen' : 'Hochschulen'} <span class="pm-yn">Projekte</span></div>${bars(sp.slice(0, 5), (k) => (o ? `${stiLogo(S, k)}<small>${esc(k)}</small>` : `${signetImg(k, 34) || ''}<small>${esc(orgById(k).kurz)}</small>`))}${sp.length > 5 ? `<div class="tv-more">und ${fmt(sp.length - 5)} weitere</div>` : ''}` : ''}
    ${tt.length ? `<div class="tv-t">Wichtigste Themen <span class="pm-yn">Anteil an ${nT === 1 ? '1 Projekt' : `${fmt(nT)} Projekten`}</span></div>${bars(tt, (k) => `<small>${esc(TN[k].l)}</small>`)}` : ''}
    ${o && s ? `<div class="tv-t">${n > 3 ? 'Neueste Projekte' : n === 1 ? 'Projekt' : 'Projekte'}</div>${neu.map((z) => `<div class="oe-t"><small>${z[3] || '–'}</small><span>${esc(z[2])}</span></div>`).join('')}` : ''}
    <div class="pkc-f"><span class="pkc-go">Klick: Liste auf diese Auswahl filtern →</span></div></div>`;
}
async function stiCard(key) { const S = await stiLoad(); return S?.by[key] ? pjTip([await pjInfo(['', null, 'Stiftung', '', '', key], '')]) : ''; }
const STI_COL = ['#1f5fa8', '#d9822b', '#2f8a57', '#7a5cc4', '#c04f7d'];

// spin-offs and start-ups (UC-SP-01, K-SPO-01/02, ADR-026): companies on the schools' own lists; no ranking, each school counts differently
let SPO = null;
const spoLoad = () => (SPO ??= fetch('data/spinoffs.json').then((r) => (r.ok ? r.json() : null)).catch(() => { SPO = null; return null; }));
const spoK = (o) => orgById(`org:${o}`)?.kurz || o.toUpperCase();
const spoJ = (n) => `${fmt(n)} ${n === 1 ? 'Firma' : 'Firmen'}`;
async function spoOpen(f0, from) {
  const D = await spoLoad(); if (!D) return;
  const d = drawer(), body = $('.dbody', d), F = { o: '', t: null, y: null, n: 100, ...f0 }; d._from = from; d._partner = null; tip.hidden = true;
  const T = (i) => (i < 0 ? 'nicht zugeordnet' : D.felder_t[i]), hit = (r, s) => (s === 'o' || !F.o || r[1].some((x) => x[0] === F.o)) && (s === 't' || F.t == null || r[2] === F.t) && (F.y == null || r[1].some((x) => x[1] === F.y && (!F.o || x[0] === F.o)));
  const draw = () => {
    const yr = (r) => (r[1].find((x) => x[0] === F.o) || r[1][0])[1], L = D.firmen.filter((r) => hit(r)).sort((a, b) => (yr(b) || 0) - (yr(a) || 0)), cT = {}, cO = {}; D.firmen.forEach((r) => { if (hit(r, 't')) cT[r[2]] = (cT[r[2]] || 0) + 1; if (hit(r, 'o')) r[1].forEach((x) => { if (F.y == null || x[1] === F.y) cO[x[0]] = (cO[x[0]] || 0) + 1; }); });
    if (F.t != null) cT[F.t] ??= 0; if (F.o) cO[F.o] ??= 0;
    body.innerHTML = `<p class="eyebrow">Spin-offs · ${F.o ? esc(spoK(F.o)) : 'alle Listen'}</p><h2 id="drawer-h">${esc([F.t != null && T(F.t), F.y].filter(Boolean).join(' · ') || 'Spin-offs und Start-ups')}</h2>
      <div class="pd-k sp-keep"><span><b>${fmt(L.length)}</b>${F.o ? `Firmen der Liste, ${esc(D.org[F.o][1])}` : 'verschiedene Firmen seit 2000'}</span></div>
      ${F.y != null ? `<div class="pd-flt">Nur ${F.y} · <button type="button" class="spo-y">alle Jahre zeigen</button></div>` : ''}
      <h3 class="an-h3">Tätigkeit</h3><div class="tkq-f">${Object.entries(cT).sort((a, b) => (+a[0] < 0) - (+b[0] < 0) || b[1] - a[1]).map(([k, n]) => `<button type="button" data-t="${k}" aria-pressed="${F.t === +k}">${esc(T(+k))}<em>${fmt(n)}</em></button>`).join('')}</div>
      <h3 class="an-h3">Hochschulen</h3><div class="tkq-f">${Object.entries(cO).sort((a, b) => spoK(a[0]).localeCompare(spoK(b[0]))).map(([k, n]) => `<button type="button" data-o="${esc(k)}" aria-pressed="${F.o === k}" title="${esc(spoK(k))}: ${fmt(n)}">${signetImg(`org:${k}`, 30) || esc(spoK(k))}<em>${fmt(n)}</em></button>`).join('')}</div>
      <h3 class="an-h3">Firmen <span class="sp-n">${fmt(L.length)}</span></h3><ul class="pd-pl spo-l">${L.slice(0, F.n).map((r) => `<li><span class="pd-y">${yr(r) || '–'}<span class="pd-f">${r[1].map((x) => signetImg(`org:${x[0]}`, 40) || esc(spoK(x[0]))).join('')}</span></span><div><b>${r[4] ? `<a href="${esc(r[4])}" target="_blank" rel="noopener">${esc(r[0])} ↗</a>` : esc(r[0])}</b><span class="pd-m"><span>${esc(T(r[2]))}</span>${r[3] && r[3] !== 'aktiv' ? `<span>${esc(r[3])}</span>` : ''}</span></div></li>`).join('') || '<li class="muted small">Keine Firmen für diese Auswahl.</li>'}</ul>
      ${L.length > F.n ? `<button type="button" class="btn an-more">weitere zeigen (${fmt(L.length - F.n)} übrig)</button>` : ''}
      <p class="srcline">Quelle: ${F.o ? `<a href="${esc(D.org[F.o][2])}" target="_blank" rel="noopener">Liste der ${esc(spoK(F.o))}</a>` : 'Listen der Hochschulen'}, abgerufen ${dat(D.stand)} · Tätigkeit abgeleitet aus Branche, Beschreibung oder Webseite (R-SPO-03); einzelne Zuordnungen können falsch sein</p>`;
    body.querySelectorAll('.tkq-f button').forEach((b) => (b.onclick = () => { if (b.dataset.t != null) F.t = F.t === +b.dataset.t ? null : +b.dataset.t; else F.o = F.o === b.dataset.o ? '' : b.dataset.o; F.n = 100; draw(); }));
    const m = $('.an-more', body), y = $('.spo-y', body); if (m) m.onclick = () => { F.n += 200; draw(); }; if (y) y.onclick = () => { F.y = null; draw(); };
  };
  draw(); d.hidden = false; $('#drawer-bg').hidden = false; d.scrollTop = 0;
}
const spoGo = (el, sel, fn) => el.querySelectorAll(sel).forEach((x) => { x.onclick = () => spoOpen(fn(x), x); x.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); x.onclick(); } }; });
// one institution: new companies per year and what they do
async function spoOrg(el, o) {
  const D = await spoLoad(), k = short(o.id), I = D?.org[k]; if (!I || !el?.isConnected || el.childElementCount) return;
  const rows = D.firmen.map((r) => [r, r[1].find((x) => x[0] === k)]).filter((x) => x[1]), end = 2026, Y = [...Array(end - 1999)].map((_, i) => 2000 + i), c = Object.fromEntries(Y.map((y) => [y, [0, 0]])), cT = {};
  rows.forEach(([r, x]) => { if (x[1]) c[x[1]][x[2]]++; if (r[2] >= 0) cT[r[2]] = (cT[r[2]] || 0) + 1; });
  const nT = Object.values(cT).reduce((a, v) => a + v, 0), top = Object.entries(cT).sort((a, b) => b[1] - a[1]), tot = (y) => c[y][0] + c[y][1], mx = Math.max(1, ...Y.map(tot)), two = Y.some((y) => c[y][1]), few = I[4] || rows.length < 25;
  const m5 = Y.filter((y) => y > I[3] - 5 && y <= I[3]).reduce((a, y) => a + tot(y), 0) / 5;
  card(el, { title: few ? `Welche Spin-offs hat die ${o.kurz}?` : `Wie viele Spin-offs entstehen pro Jahr aus der ${o.kurz}?`, kz: ['K-SPO-01', 'K-SPO-02'],
    sub: `${few ? `${spoJ(rows.length)} auf der Liste` : `Im Mittel ${fmt(m5, m5 < 10 ? 1 : 0)} pro Jahr (${I[3] - 4}–${I[3]}), ${fmt(rows.length)} seit 2000`} · Gezählt: ${esc(I[1])} · nicht mit anderen Hochschulen vergleichbar`,
    srcline: `Quelle: <a href="${esc(I[2])}" target="_blank" rel="noopener">Liste der ${esc(o.kurz)}</a>, abgerufen ${dat(D.stand)}`,
    draw: (b) => {
      const W = 620, H = 150, bw = (W - 30) / Y.length;
      b.innerHTML = `<div class="spo-g${few || !nT ? ' eins' : ''}">${few ? '' : `<div><svg viewBox="0 0 ${W} ${H + 20}" role="group" aria-label="Neue Firmen pro Jahr"><text x="24" y="12" text-anchor="end">${mx}</text><line x1="30" x2="${W}" y1="${H}" y2="${H}" stroke="var(--line)"/>${Y.map((y, i) => { const [a, s] = c[y], h1 = (H - 8) * a / mx, h2 = (H - 8) * s / mx, x = 30 + i * bw; return `<g class="spo-b" data-y="${y}" ${a + s ? 'tabindex="0" role="button"' : ''} aria-label="${y}: ${spoJ(a + s)}" data-tip="${esc(`<b>${y}</b>: ${spoJ(a + s)}${two ? `<br>${a} Spin-offs · ${s} Start-ups` : ''}${y === end ? '<br><span class=tmuted>Jahr noch nicht vollständig</span>' : ''}${a + s ? '<br><span class=tmuted>Klick zeigt die Firmen</span>' : ''}`)}"><rect x="${x}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${x + 1}" y="${H - h1}" width="${bw - 2}" height="${h1}" fill="var(--brand)"/>${s ? `<rect x="${x + 1}" y="${H - h1 - h2 - 1}" width="${bw - 2}" height="${h2}" fill="var(--spo2)"/>` : ''}</g>${y % 5 ? '' : `<text x="${x + bw / 2}" y="${H + 15}" text-anchor="middle">${y}</text>`}`; }).join('')}</svg>${two ? '<div class="hist-leg"><span><i style="background:var(--brand)"></i>Spin-offs</span><span><i style="background:var(--spo2)"></i>Start-ups</span></div>' : ''}</div>`}
        ${nT ? `<div><div class="pf2-lab">Tätigkeit <small>${fmt(nT)} von ${fmt(rows.length)} zugeordnet</small></div>${top.slice(0, 6).map(([t, n]) => `<button type="button" class="spo-t" data-t="${t}"><span>${esc(D.felder_t[t])}</span><i><b style="width:${(100 * n / top[0][1]).toFixed(0)}%"></b></i><em>${pct(n / nT, 0)}</em></button>`).join('')}</div>` : ''}</div>
        <button type="button" class="pd-prof spo-all">Alle ${fmt(rows.length)} Firmen zeigen</button>`;
      spoGo(b, '.spo-b[role]', (x) => ({ o: k, y: +x.dataset.y })); spoGo(b, '.spo-t', (x) => ({ o: k, t: +x.dataset.t })); spoGo(b, '.spo-all', () => ({ o: k })); },
    table: () => (few ? tableHtml(['Firma', 'Jahr'], rows.map(([r, x]) => [r[0], x[1] ? String(x[1]) : '–'])) : tableHtml(['Jahr', ...(two ? ['Spin-offs', 'Start-ups'] : []), 'Firmen'], Y.map((y) => [String(y), ...(two ? c[y] : []), tot(y)]))) });
}
// all institutions: activity profile (shares per list) and the yearly survey of swiTT by type of institution
async function spoAll(el) {
  const D = await spoLoad(); if (!D || !el?.isConnected || el.childElementCount) return;
  el.innerHTML = '<div></div><div></div>'; const [e1, e2] = el.children;
  const cnt = {}; Object.keys(D.org).forEach((o) => (cnt[o] = { n: 0, t: {} })); const all = { n: 0, t: {} };
  D.firmen.forEach((r) => { if (r[2] < 0) return; all.n++; all.t[r[2]] = (all.t[r[2]] || 0) + 1; r[1].forEach((x) => { const c = cnt[x[0]]; c.n++; c.t[r[2]] = (c.t[r[2]] || 0) + 1; }); });
  const O = ['ethz', 'epfl', 'uzh', 'unisg', 'unibas', 'unibe', 'zhaw'].filter((o) => cnt[o]?.n >= 25), TT = D.felder_t.map((t, i) => [i, t]);
  const cell = (c, i, o) => { const n = c.t[i] || 0, v = c.n ? n / c.n : 0, a = Math.min(1, v / .4); return `<td>${n ? `<button type="button" data-t="${i}" data-o="${o}" style="background:color-mix(in srgb,var(--brand) ${Math.round(100 * a)}%,#fff);color:${a > .66 ? '#fff' : 'var(--ink)'}" data-tip="${esc(`<b>${esc(D.felder_t[i])}</b><br>${o ? esc(spoK(o)) : 'Alle Listen'}: ${pct(v, 0)}, ${spoJ(n)}<br><span class=tmuted>Klick zeigt die Firmen</span>`)}">${v < .005 ? '<1' : fmt(100 * v)}</button>` : '<span>·</span>'}</td>`; };
  card(e1, { title: 'Was tun die Spin-offs der Hochschulen?', kz: ['K-SPO-02', 'K-SPO-01'], sub: `Anteil der Firmen je Tätigkeit in Prozent, seit 2000 · ${fmt(D.firmen.length)} Firmen auf ${Object.keys(D.org).length} öffentlichen Listen, ${fmt(all.n)} davon zugeordnet · Klick zeigt die Firmen`,
    srcline: `Quelle: Listen der Hochschulen, abgerufen ${dat(D.stand)} · Tätigkeit abgeleitet (R-SPO-03)`,
    draw: (b) => { b.innerHTML = `<div class="spo-hs"><table class="spo-h"><thead><tr><th></th><th>alle</th>${O.map((o) => `<th><a href="#/org/${o}" title="${esc(spoK(o))}">${signetImg(`org:${o}`, 52) || esc(spoK(o))}</a></th>`).join('')}</tr></thead><tbody>${TT.map(([i, t]) => `<tr><th>${esc(t)}</th>${cell(all, i, '')}${O.map((o) => cell(cnt[o], i, o)).join('')}</tr>`).join('')}<tr class="spo-s"><th>Firmen zugeordnet</th><td>${fmt(all.n)}</td>${O.map((o) => `<td>${fmt(cnt[o].n)} von ${fmt(D.org[o][0])}</td>`).join('')}</tr></tbody></table></div>
      <p class="small muted">Jede Hochschule zählt anders, zum Beispiel mit oder ohne Firmen von Studierenden; die Zahl der Firmen ist darum kein Vergleich. Kleine Listen: ${Object.keys(D.org).filter((o) => !O.includes(o)).map((o) => `<button type="button" class="pd-prof spo-k" data-o="${o}">${esc(spoK(o))} ${D.org[o][0]}</button>`).join(' ')}. Die übrigen Fachhochschulen und Universitäten führen keine öffentliche Liste, oder sie ist nicht automatisch lesbar (HSLU, Universität Genf).</p>`;
      spoGo(b, '.spo-h button', (x) => ({ o: x.dataset.o, t: +x.dataset.t })); spoGo(b, '.spo-k', (x) => ({ o: x.dataset.o })); },
    table: () => tableHtml(['Tätigkeit', 'alle', ...O.map(spoK)], TT.map(([i, t]) => [t, all.t[i] || 0, ...O.map((o) => cnt[o].t[i] || 0)])) });
  const G = [['uni', 'Universitäten, ETH Zürich, EPFL'], ['fh', 'Fachhochschulen'], ['fa', 'Forschungsanstalten']], mx = Math.max(...G.flatMap(([g]) => D.switt[g].map((x) => x[1] || 0)));
  card(e2, { title: 'Wie viele Firmen entstehen pro Jahr aus Schweizer Hochschulen?', kz: ['K-SPO-01'], sub: 'Neue Firmen laut Umfrage bei den Transferstellen, 2009–2025, gleiche Skala · Die Fachhochschulen melden seit 2022 keine Gründungen mehr, vorher antworteten nicht jedes Jahr dieselben',
    srcline: 'Quelle: <a href="https://switt.ch/switt-reports" target="_blank" rel="noopener">swiTT-Reports 2010–2026</a>',
    draw: (b) => { const W = 330, H = 100; b.innerHTML = `<div class="hist-leg"><span><i style="background:var(--brand)"></i>mit formeller Lizenz (ab 2012 ausgewiesen)</span><span><i style="background:var(--spo2)"></i>ohne Lizenz</span><span>– keine Angabe</span></div><div class="spo-3">${G.map(([g, l]) => { const R = D.switt[g], bw = W / R.length, last = R.reduce((a, x, i) => (x[1] != null ? i : a), 0);
      return `<div><b>${l}</b><svg viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="${l}: neue Firmen pro Jahr"><line x1="0" x2="${W}" y1="${H}" y2="${H}" stroke="var(--line)"/>${R.map(([y, n, z], i) => { const x = i * bw, h = (H - 16) * (n || 0) / mx, hz = (H - 16) * (z || 0) / mx; return n == null ? `<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle">–</text>` : `<g data-tip="${esc(`<b>${y}</b>: ${spoJ(n)}${z == null ? '' : `<br>davon ${z} mit formeller Lizenz`}`)}"><rect x="${x}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${x + 1}" y="${H - h}" width="${bw - 2}" height="${h}" fill="var(--spo2)"/><rect x="${x + 1}" y="${H - hz}" width="${bw - 2}" height="${hz}" fill="var(--brand)"/></g>${i === 0 || i === last ? `<text x="${x + bw / 2}" y="${H - h - 4}" text-anchor="middle">${n}</text>` : ''}`; }).join('')}${R.map(([y], i) => (y % 5 ? '' : `<text x="${i * bw + bw / 2}" y="${H + 14}" text-anchor="middle">${y}</text>`)).join('')}</svg></div>`; }).join('')}</div>`; },
    table: () => tableHtml(['Jahr', ...G.map(([, l]) => l)], D.switt.uni.map(([y], i) => [String(y), ...G.map(([g]) => D.switt[g][i][1] ?? '–')])) });
}

// foundations as funders (UC-FO-02, K-FIN-06): named on the FHs' project pages; and the projects the foundations publish themselves
async function finStiftungen(el) {
  const S = await fetch('data/stiftungen.json').then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!S || !el?.isConnected) return;
  const top = S.nennung.slice(0, 12), mx = top[0]?.[2] || 1, C = GCOL.dritte, fhn = (f) => orgById(`org:${f}`)?.kurz || f.toUpperCase();
  const stLogo = (n) => { const l = S.logos?.[n]; return l ? `<img class="fi-lg${l[2] ? ' hell' : ''}" src="${esc(l[0])}" alt="" loading="lazy">` : ''; };
  card(el, { title: 'Welche Stiftungen fördern Projekte der Fachhochschulen?', kz: ['K-FIN-06'],
    sub: `Nur Fachhochschulen, denn nur sie nennen die Geldgeber auf ihren Projektseiten · Anzahl Projekte, deren Projektseite die Stiftung als Geldgeberin nennt · ${fmt(S.n_stiftungen)} Stiftungen in ${fmt(S.n_projekte)} Projekten, hier die ${top.length} häufigsten · weitere ${fmt(S.n_ohne_name)} Projekte nennen «Stiftung» oder «Private» ohne Namen`,
    srcline: 'Quelle: Projektseiten der Fachhochschulen · Stiftungen laut <a href="https://www.uid.admin.ch" target="_blank" rel="noopener">UID-Register (BFS)</a>, soweit eindeutig',
    draw: (b) => { b.innerHTML = `<div class="fi-bars fi-stb">${top.map(([n, , v, fh]) => { const L = Object.entries(fh).sort((x, y) => y[1] - x[1]);
      return `<div data-tip="${esc(`<b>${esc(n)}</b><br>${L.map(([f, k]) => `${esc(fhn(f))} ${fmt(k)}`).join(' · ')}`)}"><span class="fi-stn"><s>${stLogo(n)}</s>${esc(n)}</span><i><u style="width:${(100 * v / mx).toFixed(1)}%;background:${C}"></u></i><b>${fmt(v)}</b><span class="fi-fhs">${L.map(([f, k]) => `<a href="#/org/${esc(f)}" data-tip="${esc(`<b>${esc(fhn(f))}</b><br>${fmt(k)} ${k === 1 ? 'Projekt nennt' : 'Projekte nennen'} ${esc(n)}`)}">${signetImg(`org:${f}`, 40) || esc(fhn(f))}<small>${fmt(k)}</small></a>`).join('')}</span></div>`; }).join('')}</div>`; },
    table: () => tableHtml(['Stiftung', 'Projekte', 'Hochschulen', 'UID'], S.nennung.map(([n, u, v, fh]) => [n, v, Object.entries(fh).map(([f, k]) => `${fhn(f)} ${k}`).join(', '), u])) });
  const PA = S.projekte; if (!PA.length) return; let stF = '', orF = '';
  const cnt = {}, stn = {}, orn = {}; PA.forEach((z) => { stn[z[0]] = (stn[z[0]] || 0) + 1; z[5].forEach(([o]) => { orn[o] = (orn[o] || 0) + 1; cnt[`${o}|${z[0]}`] = (cnt[`${o}|${z[0]}`] || 0) + 1; }); });
  const ST = Object.keys(stn).sort((a, b) => stn[b] - stn[a]), grp = (o) => { const x = orgById(o); return x?.typ === 'ETH-Bereich' ? 2 : isUH(x) ? 1 : 0; }, G = [0, 1, 2].map((g) => Object.keys(orn).filter((o) => orgById(o) && grp(o) === g).sort((a, b) => orn[b] - orn[a]));
  const mxC = Math.max(...Object.values(cnt)), pg = [0, 1, 2].map((g) => PA.filter((z) => z[5].some(([o]) => grp(o) === g)).length), GN = ['Fachhochschulen', 'Universitäten', 'ETH-Bereich'];
  card(el, { title: 'Welche Hochschulen sind an Projekten der Stiftungen beteiligt?', kz: ['K-FIN-06'],
    sub: `${fmt(PA.length)} Projekte ab 2000 aus den Listen von ${ST.length} Stiftungen, mit einer Hochschule als Leitung oder Beteiligte · Klick auf Stiftung, Hochschule oder Zahl filtert die Liste · Beitrag der Stiftung an das ganze Projekt, CHF`,
    srcline: `Quelle: ${S.quellen.map(([n, k, , u, d]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a> (${fmt(k)} Projekte, abgerufen ${esc(dat(d))})`).join(' · ')} · Beträge nennen nur Gebert Rüf, Mercator und Age · Logos: Websites der Stiftungen`,
    draw: (b) => { let y0 = null, y1 = null, last = null, TD = null; const Y = Array.from({ length: Math.max(...PA.map((z) => z[3] || 0)) - 1999 }, (_, i) => 2000 + i), sc = Object.fromEntries(ST.map((x, i) => [x, STI_COL[i % STI_COL.length]]));
      const paint = () => { const V = PA.filter((z) => (!stF || z[0] === stF) && (!orF || z[5].some(([o]) => o === orF))), P = V.filter((z) => y0 == null || (z[3] >= y0 && z[3] <= y1));
      const cell = (o, s) => { const n = cnt[`${o}|${s}`] || 0; return n ? `<button type="button" data-o="${o}" data-s="${esc(s)}" aria-pressed="${orF === o && stF === s}" style="background:rgba(31,95,168,${(.07 + .38 * Math.sqrt(n / mxC)).toFixed(2)})" aria-label="${esc(orgById(o).kurz)}, ${esc(s)}: ${fmt(n)} Projekte" data-tip=" ">${fmt(n)}</button>` : ''; };
      b.innerHTML = `<div class="fi-smx">${G.map((L, g) => `<table><caption>${GN[g]} <small>${fmt(pg[g])} Projekte</small></caption><thead><tr><td></td>${ST.map((s) => `<th><button type="button" data-o="" data-s="${esc(s)}" aria-pressed="${!orF && stF === s}" aria-label="${esc(s)}" data-tip=" ">${stLogo(s) || esc(s)}</button></th>`).join('')}</tr></thead><tbody>${L.map((o) => `<tr><th><button type="button" data-o="${o}" data-s="" aria-pressed="${orF === o && !stF}" aria-label="${esc(orgById(o).kurz)}" data-tip=" ">${signetImg(o, 48) || esc(orgById(o).kurz)}</button></th>${ST.map((s) => `<td>${cell(o, s)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}</div>
        <div class="fi-stf"><b>${stF || orF ? [orF && orgById(orF).kurz, stF].filter(Boolean).map(esc).join(' · ') : 'Alle Projekte'}</b> <span class="muted">${fmt(P.length)} ${P.length === 1 ? 'Projekt' : 'Projekte'}${y0 != null ? ` · ${y0 === y1 ? y0 : `${y0}–${y1}`}` : ''}</span>${stF || orF || y0 != null ? ' <button type="button" class="fi-stm" data-x="1">Zurücksetzen</button>' : ''}</div>
        <div class="fi-pl"><ul class="pd-pl"></ul><div class="fi-yr"><div class="pf2-lab">Jahr der Bewilligung <small>Klick = Jahr · Shift+Klick = Zeitraum</small></div><div class="pf-hist" role="group" aria-label="Jahr der Bewilligung"></div><div class="hist-leg">${ST.filter((x) => V.some((z) => z[0] === x)).map((x) => `<span><i style="background:${sc[x]}"></i>${esc(x)}</span>`).join('')}</div></div></div>`;
      const mxEl = $('.fi-smx', b); let lastE = null; mxEl.onpointerenter = () => Promise.all([stiLoad(), gsTopics()]).then(([d, T]) => { TD = d && [d, Object.fromEntries(T.nodes.map((n) => [n.id, n]))]; const h = mxEl.querySelector('button[data-s]:hover'); if (h && lastE) h.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: lastE.clientX, clientY: lastE.clientY })); });
      mxEl.addEventListener('mouseover', (e) => { lastE = e; const t = e.target.closest('button[data-s]'); if (t && !(t._t && (t._t > 1 || !TD))) { t._t = TD ? 2 : 1; t.dataset.tip = stiTip(TD?.[0] || S, PA, t.dataset.o, t.dataset.s, TD?.[1]); } }, true);
      const C = {}; V.forEach((z) => { const c = (C[z[3]] ??= {}); c[z[0]] = (c[z[0]] || 0) + 1; }); const tot = (y) => Object.values(C[y] || {}).reduce((a, v) => a + v, 0), mx = Math.max(1, ...Y.map(tot));
      const H = $('.pf-hist', b); H.innerHTML = Y.map((y) => `<button type="button" data-y="${y}" class="${y0 == null || (y >= y0 && y <= y1) ? '' : 'off'}" aria-label="${y}: ${tot(y)} Projekte" data-tip="${esc(`<b>${y}</b>: ${fmt(tot(y))} Projekte${ST.filter((x) => C[y]?.[x]).map((x) => `<br>${esc(x)} ${fmt(C[y][x])}`).join('')}`)}"><b class="stk">${ST.map((x) => (C[y]?.[x] ? `<i style="height:${Math.max(2, 40 * C[y][x] / mx).toFixed(1)}px;background:${sc[x]}"></i>` : '')).join('')}</b>${y % 5 === 0 ? `<span>${y}</span>` : ''}</button>`).join('');
      H.onclick = (e) => { const t = e.target.closest('[data-y]'); if (!t) return; const y = +t.dataset.y; if (e.shiftKey && last != null) { y0 = Math.min(last, y); y1 = Math.max(last, y); } else if (y0 === y && y1 === y) y0 = y1 = null; else { y0 = y1 = y; last = y; } tip.hidden = true; paint(); };
      const ul = $('.fi-pl .pd-pl', b); let n = 0; const more = () => { ul.insertAdjacentHTML('beforeend', P.slice(n, n + 40).map(([st, , t, y, chf, fh, , , key]) => `<li class="pd-pj" data-stp="${esc(key)}" tabindex="0" role="button" aria-label="Projekt öffnen: ${esc(t)}"><span class="pd-y">${y || '–'}</span><span class="pd-f">${fh.slice(0, 3).map(([o]) => signetImg(o, 40) || esc(orgById(o)?.kurz || '')).join('')}</span><div><b>${esc(t)}</b><span class="pd-m"><span>${esc(st)}</span>${chf ? `<span>${chfR(chf)}</span>` : ''}</span></div></li>`).join('')); n += 40; };
      more(); ul.onscroll = () => { if (n < P.length && ul.scrollTop + ul.clientHeight > ul.scrollHeight - 200) more(); };
      const pick = (e) => { const li = e.target.closest('.pd-pj'); if (!li) return; ul.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); li.classList.add('sel'); openStiProject(li.dataset.stp, li); };
      ul.onclick = pick; ul.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
      const x0 = $('[data-x]', b); if (x0) x0.onclick = () => { stF = orF = ''; y0 = y1 = null; paint(); };
      b.querySelectorAll('button[data-s]').forEach((x) => (x.onclick = () => { const same = x.getAttribute('aria-pressed') === 'true'; stF = same ? '' : x.dataset.s; orF = same ? '' : x.dataset.o; paint(); })); }; paint(); },
    table: () => tableHtml(['Jahr', 'Projekt', 'Stiftung', 'Nummer', 'Hochschulen', 'CHF'], PA.map(([s, nr, t, y, chf, fh]) => [String(y || ''), t, s, nr, fh.map(([o]) => orgById(o)?.kurz).join(', '), chf ?? '–'])) });
}

function pageFinance() {
  const Q = FIN.quellen; if (!Q?.jahre) return notFound();
  const fy = Q.jahre.at(-1), ref = fundRow('', fy), T = ref.total, L = FIN.leistungen, TH = [...new Set(Object.keys(FIN.werte).map((k) => k.split('|')[1]))];
  const lei = L.map((l) => ({ ...l, v: Object.keys(FIN.werte).filter((k) => k.endsWith(`|${l.id}`)).reduce((a, k) => a + (FIN.werte[k][FIN.jahre.indexOf(fy)] || 0), 0) }));
  const kt = ref.g.traeger + ref.g.fhv, bu = ref.g.bund + ref.g.foerderung;
  const SRC = `Quelle: <a href="${FQ_SRC}" target="_blank" rel="noopener">BFS, Finanzen der FH nach Finanzierungsquelle</a> (K-FIN-05) · <a href="https://statistik.admin.ch/de/asset/36998501" target="_blank" rel="noopener">BFS, Betriebserlöse nach Leistung</a> (K-FIN-04) · öffentliche FH ohne PH`;
  main.innerHTML = band('<a href="#/">Start</a> › Finanzierung', 'Finanzierung', 'Wie werden die Fachhochschulen finanziert?', `Sechs Geldgeber mit eigenen Regeln finanzieren die öffentlichen Fachhochschulen – ${fmt(T / 1e9, 2)} Mrd. CHF im Jahr ${fy}. Wer zahlt, nach welchen Regeln, wofür das Geld eingesetzt wird und wie sich die Hochschulen unterscheiden.`)
    + `<div class="wrap page">
      <div class="tiles fi-k">
        <div class="tile"><div class="v">${pct(kt / T, 0)}</div><div class="l">Kantone</div><div class="d">Trägerkantone ${pct(ref.g.traeger / T, 0)} · andere Kantone (FHV) ${pct(ref.g.fhv / T, 0)}</div></div>
        <div class="tile"><div class="v">${pct(bu / T, 0)}</div><div class="l">Bund</div><div class="d">Grundbeiträge ${pct(ref.g.bund / T, 0)} · Forschungsförderung ${pct(ref.g.foerderung / T, 0)}</div></div>
        <div class="tile"><div class="v">${pct(ref.g.gebuehren / T, 0)}</div><div class="l">Studierende</div><div class="d">Studien- und Weiterbildungsgebühren</div></div>
        <div class="tile"><div class="v">${pct(ref.g.dritte / T, 0)}</div><div class="l">Dritte</div><div class="d">Aufträge, Private, übrige Erträge</div></div></div>
      ${secLeist()}<div id="fi-flow"></div><div id="fi-rules"></div><div id="fi-bund"></div><div id="fi-mix"></div><div id="fi-kt"></div><div id="fi-ts"></div><div id="fi-chk"></div><div id="fi-st"></div><div class="grid2"><div id="fi-tarif"></div><div id="fi-geb"></div></div></div>`;

  homeLeist();
  // ① flow, interactive: FH × Fachbereich. Six funder groups (K-FIN-05) exist per FH only and are not linked to activities;
  // the revenue table (K-FIN-04) links three funders (Kantone, Bund, Dritte) to the four activities, also per Fachbereich.
  const G3 = FIN.geldgeber, G3COL = { kanton: GCOL.traeger, bund: GCOL.bund, dritte: GCOL.dritte }, fyI = FIN.jahre.indexOf(fy);
  const g3v = (org, th, lei, g) => Object.entries(G3.werte).reduce((a2, [k, v]) => { const [o, t, l, gg] = k.split('|'); return (!org || o === org) && (!th || t === th) && (!lei || l === lei) && (!g || gg === g) ? a2 + (v[fyI] || 0) : a2; }, 0);
  const leiV = (org, th, l) => Object.entries(FIN.werte).reduce((a2, [k, v]) => { const [o, t, ll] = k.split('|'); return (!org || o === org) && (!th || t === th) && ll === l ? a2 + (v[fyI] || 0) : a2; }, 0);
  const FS = { org: '', th: '', mode: '6' };
  const flowSvg = (left, right, links, total, mid) => { const W = 1000, H = 380, pad = 6, cx = 485, cw = mid ? 60 : 0, xl = 262, xr = 755, gap = 8, T2 = total || 1;
    const sc = (H - pad * 2 - gap * (Math.max(left.length, right.length) - 1)) / T2;
    let y = pad; left.forEach((d) => { d.y = y; d.h = d.v * sc; y += d.h + gap; }); const lh = y - gap - pad;
    y = pad + (lh - (right.reduce((a2, d) => a2 + d.v * sc, 0) + gap * (right.length - 1))) / 2; right.forEach((d) => { d.y = y; d.h = d.v * sc; y += d.h + gap; });
    const rib = (x1, y1, x2, y2, h, c, tip) => h <= 0 ? '' : `<path d="M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2} L${x2},${y2 + h} C${(x1 + x2) / 2},${y2 + h} ${(x1 + x2) / 2},${y1 + h} ${x1},${y1 + h}Z" fill="${c}" opacity=".38" data-tip="${esc(tip)}"/>`;
    let sv = '';
    if (mid) { let ym = pad + (lh - T2 * sc) / 2; const y0 = ym;
      left.forEach((d) => { sv += rib(xl, d.y, cx, ym, d.h, d.c, `<b>${esc(d.l)}</b><br>${mio(d.v, 1)} CHF · ${pct(d.v / T2, 0)}`); ym += d.h; });
      ym = y0; right.forEach((d) => { sv += rib(cx + cw, ym, xr, d.y, d.h, d.c, `<b>${esc(d.l)}</b><br>${mio(d.v, 1)} CHF · ${pct(d.v / T2, 0)}`); ym += d.h; });
      sv += `<rect x="${cx}" y="${y0}" width="${cw}" height="${T2 * sc}" rx="4" fill="#1b2a3a"/><text x="${cx + cw / 2}" y="${y0 + T2 * sc / 2 - 4}" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">${T2 >= 1e9 ? fmt(T2 / 1e9, 2) : fmt(T2 / 1e6, 0)}</text><text x="${cx + cw / 2}" y="${y0 + T2 * sc / 2 + 12}" text-anchor="middle" fill="#fff" font-size="10">${T2 >= 1e9 ? 'Mrd.' : 'Mio.'} CHF</text>`;
    } else { const lo = Object.fromEntries(left.map((d) => [d.id, d.y])), ro = Object.fromEntries(right.map((d) => [d.id, d.y]));
      links.forEach((k) => { const h = k.v * sc; sv += rib(xl, lo[k.s], xr, ro[k.t], h, G3COL[k.s], `<b>${esc(left.find((d) => d.id === k.s).l)} → ${esc(right.find((d) => d.id === k.t).l)}</b><br>${mio(k.v, 1)} CHF · ${pct(k.v / T2, 0)} des Totals<br>${pct(k.v / right.find((d) => d.id === k.t).v, 0)} der ${esc(right.find((d) => d.id === k.t).l)}`); lo[k.s] += h; ro[k.t] += h; }); }
    left.forEach((d) => { sv += `<rect x="${xl - 14}" y="${d.y}" width="14" height="${Math.max(d.h, 1)}" fill="${d.c}" rx="2"/><text x="${xl - 22}" y="${d.y + d.h / 2 + 4}" text-anchor="end" font-size="13" fill="var(--ink)"><tspan font-weight="600">${esc(d.l)}</tspan> ${mio(d.v, 0)} · ${pct(d.v / T2, 0)}</text>`; });
    right.forEach((d) => { sv += `<rect x="${xr}" y="${d.y}" width="14" height="${Math.max(d.h, 1)}" fill="${d.c}" rx="2"/><text x="${xr + 22}" y="${d.y + d.h / 2 + 4}" font-size="13" fill="var(--ink)"><tspan font-weight="600">${esc(d.l)}</tspan> ${mio(d.v, 0)} · ${pct(d.v / T2, 0)}</text>`; });
    return `<svg class="chart fi-flow" viewBox="0 0 ${W} ${H}" role="img" aria-label="Finanzierungsfluss">${sv}</svg>`; };
  const ths = META.themen.filter((t) => Object.keys(FIN.werte).some((k) => k.split('|')[1] === t.id));
  const drawFlow = () => { const o = FS.org ? orgById(FS.org) : null, t = FS.th ? META.themen.find((x) => x.id === FS.th) : null, linked = !!t || FS.mode === '3';
    const right = L.map((l) => ({ id: l.id, l: l.label, v: leiV(FS.org, FS.th, l.id), c: LCOL[l.id] })).filter((d) => d.v > 0), tot = right.reduce((a2, d) => a2 + d.v, 0);
    let left, links = [];
    if (linked) { left = G3.gruppen.map((g) => ({ id: g.id, l: g.label, v: g3v(FS.org, FS.th, null, g.id), c: G3COL[g.id] })).filter((d) => d.v > 0);
      left.forEach((g) => right.forEach((r) => links.push({ s: g.id, t: r.id, v: g3v(FS.org, FS.th, r.id, g.id) }))); }
    else { const fr = fundRow(FS.org, fy); left = Q.gruppen.map((g) => ({ id: g.id, l: g.label, v: fr.g[g.id], c: GCOL[g.id] })).filter((d) => d.v > 0); }
    const what = `${o ? esc(o.kurz) : 'alle öffentlichen FH'}${t ? ` · ${esc(t.label)}` : ''}`;
    $('#fi-flowc').innerHTML = '';
    card($('#fi-flowc'), { title: `Woher das Geld kommt – wofür es eingesetzt wird (${fy})`, sub: `Mio. CHF, ${what} · ${linked ? 'drei Geldgeber, direkt mit den Leistungen verknüpft' : 'sechs Geldgeber links, Leistungen rechts – dieselbe Summe, in der Statistik nicht verknüpft'}`, kz: ['K-FIN-05', 'K-FIN-04'], src: ['bfs-shis-finanzen'], srcline: SRC,
      draw: (b) => { b.innerHTML = tot ? flowSvg(left, right, links, tot, !linked) + `<p class="small muted">${linked ? 'Bänder = Geldgeber → Leistung laut BFS (Betriebserlöse nach Geldgeber). «Dritte» enthält hier auch die Studiengebühren, «Bund» auch die Forschungsförderung.' : 'Die Finanzstatistik weist die sechs Geldgeber nur je Hochschule aus, nicht je Leistung oder Fachbereich – darum treffen sich die Bänder in der Mitte. Für die direkte Verknüpfung «drei Geldgeber» wählen.'}</p>` : '<p class="note">Für diese Auswahl weist die Finanzstatistik keine Erlöse aus.</p>'; },
      table: () => tableHtml(linked ? ['Geldgeber', ...right.map((r) => `${r.l} CHF`), 'Total CHF'] : ['Seite', 'Posten', 'CHF', 'Anteil %'],
        linked ? left.map((g) => [g.l, ...right.map((r) => links.find((k) => k.s === g.id && k.t === r.id)?.v || 0), g.v]) : [...left.map((d) => ['Geldgeber', d.l, d.v, fmt(100 * d.v / tot, 1)]), ...right.map((d) => ['Leistung', d.l, d.v, fmt(100 * d.v / tot, 1)])]) });
    $('#fi-flow').querySelectorAll('.fi-mode button').forEach((x) => { x.disabled = !!t && x.dataset.m === '6'; x.setAttribute('aria-pressed', (linked ? '3' : '6') === x.dataset.m); }); };
  $('#fi-flow').innerHTML = `<div class="fi-ctl"><div class="fi-sel" data-k="org"><button data-v="" aria-pressed="true">Alle FH</button>${META.orgs.filter((o) => Q.werte && Object.keys(Q.werte).some((k) => k.startsWith(o.id + '|')) && fundRow(o.id, fy).total > 0).sort((a2, b2) => fundRow(b2.id, fy).total - fundRow(a2.id, fy).total).map((o) => `<button data-v="${o.id}" aria-pressed="false" title="${esc(o.name)}">${signetImg(o.id, 40) || esc(o.kurz)}</button>`).join('')}</div>
    <div class="fi-sel fi-th" data-k="th"><button data-v="" aria-pressed="true">Alle Fachbereiche</button>${ths.map((t) => `<button data-v="${t.id}" aria-pressed="false" title="${esc(t.label)}">${fbIcon(t.id, 16)}<span>${esc(shortTheme(t.label))}</span></button>`).join('')}</div>
    <div class="seg fi-mode"><button data-m="6" aria-pressed="true" title="BFS Finanzierungsquellen, nur je Hochschule">6 Geldgeber</button><button data-m="3" aria-pressed="false" title="BFS Betriebserlöse nach Geldgeber: mit Leistungen verknüpft, auch je Fachbereich">3 Geldgeber, verknüpft</button></div></div><div id="fi-flowc"></div>`;
  $('#fi-flow').querySelectorAll('.fi-sel button').forEach((bt) => (bt.onclick = () => { const k = bt.parentElement.dataset.k; FS[k] = bt.dataset.v; bt.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === bt)); drawFlow(); }));
  $('#fi-flow').querySelectorAll('.fi-mode button').forEach((bt) => (bt.onclick = () => { if (bt.disabled) return; FS.mode = bt.dataset.m; drawFlow(); }));
  drawFlow();

  // ② the six funders and their rules
  $('#fi-rules').innerHTML = `<h2 class="fi-h">Sechs Geldgeber, sechs Regelwerke</h2><div class="fi-rules">${Q.gruppen.map((g) => { const r = FIN_RULES[g.id], det = ref.src.filter((c) => c.gruppe === g.id && c.v > 0);
    return `<div class="fi-rule" style="--c:${GCOL[g.id]}"><div class="fi-rh"><b>${esc(r.wer)}</b><span>${mio(ref.g[g.id], 0)} · ${pct(ref.g[g.id] / T, 0)}</span></div><div class="fi-rb"><i style="width:${(100 * ref.g[g.id] / Math.max(...Object.values(ref.g))).toFixed(1)}%"></i></div>
      <p class="fi-basis">${esc(r.basis)}</p><ul>${r.punkte.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${det.length > 1 ? `<p class="fi-det">${det.map((c) => `${esc(c.label)}: ${mio(c.v, 0)}`).join(' · ')}</p>` : ''}${r.links.length ? `<p class="fi-links">${r.links.map(([l, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(l)}</a>`).join(' · ')}</p>` : ''}</div>`; }).join('')}</div>`;

  // ③ how the federal basic contributions are distributed
  const BK = [['Studierende, nach Fachbereich gewichtet', 70, '#1f5fa8'], ['ausländische Studierende', 5, '#5b8fd0'], ['Bachelorabschlüsse', 10, '#9cc0ea'], ['Drittmittel (SNF, Innosuisse, EU, übrige)', 7.5, '#e8701a'], ['Personal in Lehre und Forschung', 7.5, '#f3b47c']];
  card($('#fi-bund'), { title: 'Wie der Bund die Grundbeiträge verteilt', sub: 'Referenzkosten 2025–2028: 7\'991 Mio. CHF, davon 30 % Bund = 2\'397 Mio. für vier Jahre, verteilt nach Leistung (V-HFKG Art. 7)', src: ['bfs-shis-finanzen'],
    srcline: 'Quelle: <a href="https://www.fedlex.admin.ch/eli/cc/2016/741/de" target="_blank" rel="noopener">V-HFKG (SR 414.201) Art. 7, 9, 11, 15–17</a> · <a href="https://www.fedlex.admin.ch/eli/fga/2024/2532/de" target="_blank" rel="noopener">BB 2025–28</a> · <a href="https://www.sbfi.admin.ch/de/grundbeitraege-nach-hfkg" target="_blank" rel="noopener">SBFI Grundbeiträge</a>',
    draw: (b) => { b.innerHTML = `<div class="fi-bk"><div class="fi-bkl"><span>Lehre 85 %</span><span>Forschung 15 %</span></div><div class="fi-bkb">${BK.map(([l, v, c]) => `<i style="flex:${v};background:${c}" data-tip="${esc(`<b>${l}</b><br>${v} % des Bundesbeitrags`)}"><b>${String(v).replace('.', ',')} %</b></i>`).join('')}</div>
      <div class="hl-leg" style="margin-top:6px">${BK.map(([l, v, c]) => `<span><i style="background:${c}"></i>${esc(l)} <b>${String(v).replace('.', ',')} %</b></span>`).join('')}</div>
      <div class="fi-tl">${[['1996–2016', 'FHSG: Bund trägt «einen Drittel» der Kosten, Beiträge pro Studierende'], ['2017', 'HFKG-Grundbeiträge, Kohäsionsbeiträge federn den Wechsel ab (bis 2024)'], ['2020', 'fester Satz: 30 % der Referenzkosten'], ['2025', 'Referenzkosten 7\'991 Mio., Zahlungsrahmen 2\'397 Mio.'], ['2027', 'Entlastungspaket: «höchstens 30 %»']].map(([j, t]) => `<div><b>${j}</b><span>${esc(t)}</span></div>`).join('')}</div>
      <p class="small muted">Gezählt wird der Durchschnitt der zwei Vorjahre; Weiterbildung zählt nicht (Referenzkosten = Kosten der Lehre).</p></div>`; } });

  // ④ how the FH differ: funding mix + Träger/mechanism/fees
  let my = fy; // lean year switch (only years with source data)
  const mixY = (y) => META.orgs.filter((o) => Q.werte && Object.keys(Q.werte).some((k) => k.startsWith(o.id + '|'))).map((o) => ({ o, fr: fundRow(o.id, y) })).filter((d) => d.fr.total > 0).sort((a, b) => b.fr.total - a.fr.total);
  let fhs = mixY(my);
  card($('#fi-mix'), { title: 'Wie sich die Hochschulen unterscheiden', sub: `Finanzierungsmix je Hochschule (Anteile), Trägerschaft und Mechanismus · Maus über einen Balken: Beträge und Vergleich mit allen FH`, kz: ['K-FIN-05'], src: ['bfs-shis-finanzen'], srcline: SRC + ' · Träger und Mechanismus: Rechtsgrundlagen je FH (verlinkt)',
    draw: function d(b) { fhs = mixY(my); const ref = fundRow('', my), T = ref.total, YS = Q.jahre; b.innerHTML = `<div class="hl-leg">${Q.gruppen.map((g) => `<span><i style="background:${GCOL[g.id]}"></i>${esc(g.label)}</span>`).join('')}<span class="ysw"><button type="button" data-d="-1" aria-label="Jahr zurück" ${YS.indexOf(my) <= 0 ? 'disabled' : ''}>‹</button><b>${my}</b><button type="button" data-d="1" aria-label="Jahr vor" ${YS.indexOf(my) >= YS.length - 1 ? 'disabled' : ''}>›</button></span></div>
      <div class="fi-mix"><div class="fi-mr fi-all"><span class="hl-n"><b>Alle FH</b></span><span class="fi-mb">${Q.gruppen.map((g) => { const p = ref.g[g.id] / T; return `<i style="flex:${p};background:${GCOL[g.id]}">${p >= 0.07 ? pct(p, 0) : ''}</i>`; }).join('')}</span><b class="fi-mt">${fmt(T / 1e9, 2)} Mrd.</b><span class="fi-mm"></span></div>
        ${fhs.map(({ o, fr }) => { const m = FIN_FH.find((x) => x[0] === o.id);
        return `<div class="fi-mr"><a class="hl-n" href="#/org/${short(o.id)}">${signetImg(o.id, 52) || esc(o.kurz)}</a>
          <span class="fi-mb" data-tip="${esc(fundTip({ id: o.id, label: o.kurz }, fr, ref, `Finanzierung ${my} nach Geldgeber`))}">${Q.gruppen.map((g) => { const p = fr.g[g.id] / fr.total; return p > 0 ? `<i style="flex:${p};background:${GCOL[g.id]}">${p >= 0.07 ? pct(p, 0) : ''}</i>` : ''; }).join('')}</span>
          <b class="fi-mt">${mio(fr.total, 0)}</b><span class="fi-mm">${m ? `<b>${esc(m[1])}</b> · ${esc(m[2])} <a href="${m[3]}" target="_blank" rel="noopener" title="Rechtsgrundlage">§</a>` : ''}</span></div>`; }).join('')}
</div>`;
      b.querySelectorAll('.ysw button').forEach((x) => { x.onclick = () => { const YS2 = Q.jahre, k = YS2.indexOf(my) + +x.dataset.d; if (k >= 0 && k < YS2.length) { my = YS2[k]; d(b); } }; }); },
    table: () => tableHtml(['Hochschule', ...Q.gruppen.map((g) => `${g.label} CHF`), 'Total CHF'], fhs.map(({ o, fr }) => [o.kurz, ...Q.gruppen.map((g) => fr.g[g.id]), fr.total])) });

  // ⑤ development since 2006 (stacked area by group), all FH or one FH – same order as ④; predecessors (ZFH, FHO) shown for their years
  const yrs = Q.jahre, preds = (id) => META.orgs.filter((x) => (x.nachfolger || []).includes(id)).map((x) => x.id);
  let sel = '';
  const drawTs = () => { const o = sel ? orgById(sel) : null, pr = sel ? preds(sel) : [];
    const rowsY = yrs.map((y) => fundRow(sel, y)), have = rowsY.map((x) => x.total > 0), k0 = have.indexOf(true);
    const prev = sel && pr.length ? yrs.map((y) => pr.reduce((a2, p2) => a2 + fundRow(p2, y).total, 0)) : null;
    const RG = ['traeger', 'fhv', 'bund', 'foerderung', 'gebuehren'], RS = FIN.berichte?.reihen?.[sel] || {};
    const rep = yrs.map((y, k) => (!have[k] && RS[y] ? { ...RS[y], total: RG.reduce((a2, g) => a2 + RS[y][g], 0) } : null)), kr = yrs.map((_, k) => k).filter((k) => rep[k]);
    $('#fi-tsc').innerHTML = '';
    card($('#fi-tsc'), { title: `Entwicklung seit ${yrs[0]}${o ? ` – ${o.kurz}` : ''}`, sub: `Mio. CHF, ${o ? esc(o.name) : 'alle öffentlichen FH'}, nach Geldgeber · Maus über ein Jahr zeigt die Beträge`, kz: ['K-FIN-05'], src: ['bfs-shis-finanzen'], srcline: SRC,
      draw: (b) => { if (k0 < 0) { b.innerHTML = '<p class="note">Keine Finanzdaten.</p>'; return; }
        const W = 1000, H = 280, l = 50, r = 170, t = 16, bt = 26, mx = Math.max(...rowsY.map((x) => x.total), ...(prev || [0]), ...rep.map((x) => x?.total || 0)) * 1.08, X = (k) => l + (W - l - r) * k / (yrs.length - 1), Y = (v) => t + (H - t - bt) * (1 - v / mx);
        const ks = yrs.map((_, k) => k).filter((k) => have[k]); let base = yrs.map(() => 0), sv = '';
        const step = mx > 2e9 ? 500e6 : mx > 800e6 ? 200e6 : mx > 300e6 ? 100e6 : mx > 120e6 ? 25e6 : 10e6;
        for (let v = 0; v <= mx; v += step) sv += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e5e9ee"/><text x="${l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="10.5" fill="var(--muted)">${fmt(v / 1e6)}</text>`;
        if (prev && prev.some((v, k) => v > 0 && !have[k])) { const pk = yrs.map((_, k) => k).filter((k) => prev[k] > 0 && (!have[k] || k === k0));
          sv += `<polyline points="${pk.map((k) => `${X(k)},${Y(have[k] ? rowsY[k].total : prev[k])}`).join(' ')}" fill="none" stroke="#6b7785" stroke-width="1.6" stroke-dasharray="4 3"/><text x="${X(pk[0])}" y="${Y(prev[pk[0]]) - 6}" font-size="10.5" fill="#6b7785">${esc(pr.map((x) => orgById(x)?.kurz).join(', '))} gesamt (Vorgänger)</text>`; }
        Q.gruppen.forEach((g) => { const top = rowsY.map((x, k) => base[k] + x.g[g.id]);
          sv += `<path d="M${ks.map((k) => `${X(k)},${Y(top[k])}`).join(' L')} L${[...ks].reverse().map((k) => `${X(k)},${Y(base[k])}`).join(' L')}Z" fill="${GCOL[g.id]}" opacity=".92"/>`;
          const kl = ks.at(-1); if (rowsY[kl].g[g.id] / rowsY[kl].total > 0.04) sv += `<text x="${X(kl) + 8}" y="${Y((top[kl] + base[kl]) / 2) + 4}" font-size="11.5" fill="var(--ink)">${esc(g.label)} ${mio(rowsY[kl].g[g.id], 0)}</text>`; base = top; });
        if (kr.length) { let rb = yrs.map(() => 0);
          RG.forEach((gid) => { const top = yrs.map((_, k) => rb[k] + (rep[k]?.[gid] || 0));
            sv += `<path d="M${kr.map((k) => `${X(k)},${Y(top[k])}`).join(' L')} L${[...kr].reverse().map((k) => `${X(k)},${Y(rb[k])}`).join(' L')}Z" fill="${GCOL[gid]}" opacity=".5"/>`; rb = top; });
          sv += `<text x="${X(kr[0])}" y="${Y(rep[kr[0]].total) - 8}" font-size="10.5" fill="#1b2a3a">laut Jahresrechnung (ohne Dritte)</text>`;
          kr.forEach((k) => { const x = rep[k], w = (W - l - r) / (yrs.length - 1);
            sv += `<a href="${x.url}#page=${x.seite}" target="_blank" rel="noopener"><rect x="${X(k) - w / 2}" y="${t}" width="${w}" height="${H - t - bt}" fill="transparent" pointer-events="all" data-tip="${esc(`<b>${esc(o.kurz)} · ${yrs[k]} · laut Jahresrechnung</b><br>${[['traeger', 'Kanton Zürich'], ['fhv', 'Andere Kantone (FHV)'], ['bund', 'Bund, Grundbeiträge Lehre'], ['foerderung', 'Bund, Forschung und übrige'], ['gebuehren', 'Studien- und Kursgelder']].map(([g, lb]) => `<span style="color:${GCOL[g]}">■</span> ${lb}: ${mio(x[g], 1)}`).join('<br>')}<br>Summe ${mio(x.total, 0)} · Dritte nicht enthalten<br><span class=tmuted>Abgrenzung der Hochschule, nicht BFS · Klick öffnet den Bericht, S. ${x.seite}</span>`)}"/></a>`; }); }
        if (yrs.includes(2017)) sv += `<line x1="${X(yrs.indexOf(2017))}" x2="${X(yrs.indexOf(2017))}" y1="${t - 6}" y2="${H - bt}" stroke="#1b2a3a" stroke-dasharray="3 3"/><text x="${X(yrs.indexOf(2017)) + 4}" y="${t + 2}" font-size="10.5" fill="#1b2a3a">2017: HFKG</text>`;
        yrs.forEach((y, k) => { if (k % 2 === 0 || k === yrs.length - 1) sv += `<text x="${X(k)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${y}</text>`;
          if (have[k]) sv += `<rect x="${X(k) - (W - l - r) / (yrs.length - 1) / 2}" y="${t}" width="${(W - l - r) / (yrs.length - 1)}" height="${H - t - bt}" fill="transparent" pointer-events="all" data-tip="${esc(`<b>${o ? esc(o.kurz) + ' · ' : ''}${y}</b> · total ${mio(rowsY[k].total, 0)}<br>${Q.gruppen.map((g) => `<span style="color:${GCOL[g.id]}">■</span> ${esc(g.label)}: ${mio(rowsY[k].g[g.id], 1)} (${pct(rowsY[k].g[g.id] / rowsY[k].total, 0)})`).join('<br>')}`)}"/>`; });
        const kl = ks.at(-1), g0 = rowsY[ks[0]].total;
        b.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Finanzierung nach Geldgeber">${sv}</svg><p class="small muted">${o && k0 > 0 && pr.length ? `Die Finanzstatistik weist die ${esc(o.kurz)} erst ab ${yrs[k0]} einzeln aus; davor (gestrichelt) nur die Vorgänger als Ganzes. ` : ''}${kr.length ? `Blasse Flächen ${yrs[kr[0]]}–${yrs[kr.at(-1)]}: Beiträge laut Jahresrechnung der ${esc(o.kurz)} (Bund, Kantone, Studiengelder; ohne Dritte, Abgrenzung der Hochschule). ` : ''}Total ${yrs[ks[0]]}: ${mio(g0, 0)} → ${yrs[kl]}: ${mio(rowsY[kl].total, 0)} (${rowsY[kl].total >= g0 ? '+' : ''}${pct(rowsY[kl].total / g0 - 1, 0)}).</p>`; },
      table: () => tableHtml(['Jahr', ...Q.gruppen.map((g) => `${g.label} CHF`), 'Total CHF'], ks0().map((k) => [yrs[k], ...Q.gruppen.map((g) => rowsY[k].g[g.id]), rowsY[k].total])) });
    function ks0() { return yrs.map((_, k) => k).filter((k) => have[k]); } };
  $('#fi-ts').innerHTML = `<div class="fi-sel" role="group" aria-label="Hochschule wählen"><button data-o="" aria-pressed="true">Alle FH</button>${fhs.map(({ o }) => `<button data-o="${o.id}" aria-pressed="false" title="${esc(o.name)}">${signetImg(o.id, 40) || esc(o.kurz)}</button>`).join('')}</div><div id="fi-tsc"></div>`;
  $('#fi-ts').querySelectorAll('.fi-sel button').forEach((bt) => (bt.onclick = () => { sel = bt.dataset.o; $('#fi-ts').querySelectorAll('.fi-sel button').forEach((x) => x.setAttribute('aria-pressed', x === bt)); drawTs(); }));
  drawTs();
  // clicking an FH row in ④ selects it in ⑤
  $('#fi-mix').querySelectorAll('.fi-mb[data-tip]').forEach((m, k) => { m.style.cursor = 'pointer'; m.onclick = () => { $('#fi-ts').querySelector(`.fi-sel button[data-o="${fhs[k].o.id}"]`)?.click(); $('#fi-ts').scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });

  finReports($('#fi-kt'), $('#fi-chk'), null);
  finStiftungen($('#fi-st'));
  // ⑥ FHV tariffs and fees
  card($('#fi-tarif'), { title: 'FHV-Pauschale pro Studierende und Jahr', sub: 'Studienjahr 2025/26 · CHF · der Wohnsitzkanton zahlt der FH', srcline: 'Quelle: <a href="https://edudoc.ch/record/238091/files/FHV-Tarife_Studienjahre_2025-26_2026-27_d.pdf" target="_blank" rel="noopener">EDK, FHV-Tarife 2025/26–2026/27</a> (Beschluss 25.10.2024)',
    draw: (b) => { b.innerHTML = `<div class="fi-bars">${FHV_TARIF.map(([l, v]) => `<div><span>${esc(l)}</span><i><u style="width:${(100 * v / 30000).toFixed(1)}%;background:${GCOL.fhv}"></u></i><b>${fmt(v)}</b></div>`).join('')}</div>`; } });
  card($('#fi-geb'), { title: 'Studiengebühren pro Semester', sub: 'Bachelor und Master · CHF · Inland / Bildungsausländer:innen', srcline: 'Quelle: Gebührenordnungen der Träger (Recherche 12/2026); FHGR-Auslandtarif nicht amtlich bestätigt',
    draw: (b) => { b.innerHTML = `<div class="fi-bars">${FIN_FH.filter((x, k, a) => a.findIndex((y) => y[4] === x[4] && y[2] === x[2]) === k).map((x) => `<div><span>${x[0] === 'org:zhaw' ? 'ZHAW / ZHdK' : esc(orgById(x[0])?.kurz)}</span><i><u style="width:${(100 * x[4] / 1100).toFixed(1)}%;background:${GCOL.gebuehren}"></u></i><b>${fmt(x[4])}</b><em>${esc(x[5])}</em></div>`).join('')}
      <div><span>HWZ (privat)</span><i><u style="width:100%;background:#cbb59f"></u></i><b>4'750</b><em>keine FHV</em></div></div>`; } });
}

function pageData() {
  const Q = META.quellen;
  main.innerHTML = band('<a href="#/">Start</a> › Daten &amp; Methodik', 'Transparenz', 'Daten und Methodik', 'Woher jede Zahl stammt, wie sie verarbeitet wird und wo ihre Grenzen liegen. Der Hochschulen-Kompass zeigt nur offen verfügbare Daten.')
    + `<div class="wrap page">${Object.values(Q).map((s) => `<div class="src"><p class="eyebrow">Quelle</p><h3><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></h3>
      <p class="small muted">${esc(s.herausgeber)} · ${esc(s.stand)} · abgerufen ${esc((s.abruf || '').slice(0, 10))} · ${esc(s.lizenz)}</p><p class="small" style="margin-top:6px">${esc(s.abdeckung)}</p>
      <div class="grid2" style="margin-top:8px"><div><b class="small">Verarbeitung</b><ol>${[].concat(s.schritte || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div><b class="small">Grenzen</b><ul>${[].concat(s.grenzen || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div></div>`).join('')}
      <div class="src"><h3>Kennzahlen</h3>${Object.entries(META.kennzahlen).filter(([k]) => /K-(STU-0[1235]|PRJ-06)/.test(k)).map(([k, x]) => `<div class="kz"><b>${esc(k)} · ${esc(x.name)}</b><p class="small">${esc(x.berechnung)}</p>${x.einschraenkungen ? `<p class="small muted">Grenzen: ${esc(x.einschraenkungen)}</p>` : ''}</div>`).join('')}</div>
      <div class="src"><h3>Symbole der Fachbereiche</h3><p class="small">Eigenes Liniensymbol-Set (24 × 24, Strichstärke 1.8, Hochschulen-Kompass), frei von Rechten Dritter. Ein Symbol je BFS-Fachbereich, überall gleich verwendet.</p>
        <ul class="icon-sheet">${META.themen.map((t) => `<li>${fbIcon(t.id, 26)}<span>${esc(t.label)}</span></li>`).join('')}</ul></div>
      ${META.orgs.some((o) => o.logo) ? `<div class="src"><h3>Logos</h3><p class="small">Offizielle Logos der Hochschulen, unverändert von deren Websites übernommen und nur zur Identifikation verwendet. Die Logos sind Marken der jeweiligen Hochschule.</p>
        <ul>${META.orgs.filter((o) => o.logo).map((o) => `<li>${esc(o.kurz)}: <a href="${esc(o.logo.quelle)}" target="_blank" rel="noopener">${esc(o.logo.quelle)}</a> (abgerufen ${esc(o.logo.abruf)})</li>`).join('')}</ul>
        <p class="small">In Diagrammen erscheinen <b>Signets</b>: Ausschnitte der offiziellen Logos in einem einheitlichen Rahmen (Seitenverhältnis 2 : 1), Farben und Formen unverändert, nur zugeschnitten – damit die Hochschulen auch in kleinen Grössen erkennbar sind.</p>
        <ul class="signets">${META.orgs.filter((o) => o.signet).map((o) => `<li>${signetImg(o.id, 48)} ${esc(o.kurz)} – ${esc(o.signet.teil)}</li>`).join('')}</ul></div>` : ''}
      <div class="src"><h3>Grundsätze</h3><ul><li>Offizielle Statistik vor eigenen Erhebungen.</li><li>Jede Zahl mit Quelle, Stand und Berechnung (ⓘ).</li><li>Zeitreihen ab 2000; Hochschulen, die fusioniert oder aufgeteilt wurden, bleiben als frühere Hochschulen sichtbar.</li><li>Personendaten: nur berufliche Angaben aus öffentlichen Quellen (Name, Funktion, Organisation, Projekte, Link zum offiziellen Profil); nie E-Mail, Telefon, Adresse oder Foto.</li></ul></div>
      ${window.HKT?.aktiv ? `<div class="src" id="statistik"><h3>Nutzungsstatistik</h3><p class="small">Die App zählt ohne Cookies, wie sie genutzt wird (Umami Cloud, Umami Software Inc.). Erfasst werden aufgerufene Seiten, die Art geöffneter Seitenfenster, gewählte Filter, zusammengestellte Berichte, Klicks auf andere Websites, die Verweildauer, die verweisende Website sowie Gerätetyp, Browser, Sprache und ungefähre Region.</p>
        <p class="small">Nicht übermittelt werden Suchtexte und die Namen von Personen, deren Profil geöffnet wird. Die Statistik dient nur dazu, die App zu verbessern. Browser mit «Do Not Track» werden nicht gezählt. <a href="?notrack#/daten">In diesem Browser nicht mehr zählen</a></p></div>` : ''}
      <div class="src" id="personen-korrektur"><h3>Personen: Korrektur oder Entfernung</h3><p class="small">Bei einem Projekt stehen die Personen, die ARAMIS, der SNF, die Projektseite der Hochschule oder der Projektbericht nennt – auch Personen von Firmen und Ämtern. Bei der ETH Zürich kommen Funktion, Einheit und Profil-Link aus den öffentlichen Personenlisten der Departemente dazu, auch bei Doktorierenden. Einträge werden auf Wunsch korrigiert oder entfernt; entfernte Namen bleiben auch bei künftigen Aktualisierungen weg.</p>
        <p class="small"><a href="https://github.com/mibolla/hochschulen-kompass/issues/new?title=Personeneintrag" target="_blank" rel="noopener">Korrektur oder Entfernung verlangen ↗</a> (öffentliches Formular auf GitHub: bitte nur die Projektnummer und das Anliegen nennen, keine privaten Angaben)</p></div></div>`;
}
// ---------- persons (ADR-017, UC-FO-01, UC-PR-01): who works where – and on which projects
let PX = null; const PXF = {};
// lecturers and heads in the offer card: person side card when the person is known at the FH, else the official page
document.addEventListener('click', async (e) => {
  const b = e.target.closest?.('.an-pp'); if (!b) return; e.preventDefault();
  await pxLoad(); const p = pkFind(b.dataset.f, b.dataset.n);
  if (p) personDrawer(p.fh, p.k, b); else if (b.dataset.u) window.open(b.dataset.u, '_blank', 'noopener');
});
const PFHN = { hslu: 'HSLU', zhaw: 'ZHAW', fhnw: 'FHNW', bfh: 'BFH', ost: 'OST', supsi: 'SUPSI', hesso: 'HES-SO', fhgr: 'FHGR', zhdk: 'ZHdK', ffhs: 'FFHS', hwz: 'HWZ', csem: 'CSEM' };
const PSRC = { profil: 'Profil', belege: 'Belege', projektseiten: 'Projektseiten' };
// open a project of the person card in the app's drawer (FH page, ARAMIS, SNF, EU); external page only if the FH has no entry
// side panel of a publication (UC-FO-02): record of the FH repository; authors by name and role (P-09);
// an author with a profile in the person index links to the person panel
async function openPub(z, li) {
  const [titel, jahr, , url, , , fh] = z, x = z[9] || {}, o = orgById(`org:${fh}`), d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.tk-it li.sel').forEach((y) => y.classList.remove('sel')); li?.classList.add('sel');
  d._from = li; tip.hidden = true; d.hidden = false; $('#drawer-bg').hidden = false; d.scrollTop = 0;
  await pxLoad().catch(() => {});
  const nk = (n) => { const [a, b = ''] = n.split(',').map((t) => t.trim().toLowerCase()); return `${a}|${b.split(/\s+/)[0]}`; };
  const PK = new Set((PX?.P || []).filter((p) => p.fh === fh).map((p) => p.k));
  const vn = (n) => { const [a, b] = n.split(','); return b ? `${b.trim()} ${a.trim()}` : n; };
  const ROL = { author: 'Autor:in', editor: 'Hrsg.', advisor: 'Betreuung', contributor: 'Mitwirkung' };
  const au = (x.autoren || []).map(([n, r]) => { const k = nk(n), hit = PK.has(k);
    return `<li>${r ? `<span class="pb-tags"><span class="pb-t">${esc(ROL[r] || r)}</span></span>` : '<span></span>'}${hit ? `<span><a href="#/personen/${fh}/${encodeURIComponent(k)}">${esc(vn(n))}</a> <span class="pub-fh">${esc(o?.kurz || '')}</span></span>` : `<span>${esc(vn(n))}</span>`}</li>`; }).join('');
  const F = [['Jahr', jahr || '–'], ['Art', esc(x.art || 'Publikation')],
    ['Hochschule', `<a href="#/org/${fh}">${esc(o?.kurz || fh.toUpperCase())}</a>${x.einheit ? ` › ${esc(x.einheit)}` : ''}`, 'w'],
    ...(x.doi?.length ? [['DOI', x.doi.map((v) => `<a href="https://doi.org/${esc(v)}" target="_blank" rel="noopener">${esc(v)} ↗</a>`).join('<br>'), 'w']] : [])];
  body.innerHTML = `<p class="eyebrow">Publikation · ${esc(o?.kurz || fh)}</p><h2 id="drawer-h">${esc(titel || '(ohne Titel)')}</h2>
    <p class="pmeta"><span class="pm-c">${esc(x.art || 'Publikation')}</span>${jahr ? `<span class="pm-c">${jahr}</span>` : ''}${url ? `<a class="arl" href="${esc(url)}" target="_blank" rel="noopener">Eintrag im Repositorium ↗</a>` : ''}</p>
    <dl class="facts2">${F.map(([a, b, w]) => `<div class="${w || ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <h3>Zusammenfassung</h3>${x.abstract ? `<div class="pabs-w"><p class="pabs">${esc(x.abstract)}</p></div>` : '<p class="muted">Keine Zusammenfassung im Repositorium.</p>'}
    ${au ? `<h3>Autorinnen und Autoren <span class="small muted">(${x.autoren_n})</span></h3><ul class="pbet2 pbet-fh">${au}</ul>${x.autoren_n > x.autoren.length ? `<p class="small muted">und ${x.autoren_n - x.autoren.length} weitere</p>` : ''}` : ''}
    <p class="srcline">Quelle: Repositorium der FH${x.abruf ? `, abgerufen ${dat(x.abruf)}` : ''} · Personen nur mit Name und Rolle · verlinkt, wo ein Profil der FH vorliegt</p>`;
  $('.dclose', d).focus({ preventScroll: true, focusVisible: false });
}
async function openPersonProject(z, fh, li) {
  const [titel, , src, url, , key] = z, oid = `org:${fh}`, o = orgById(oid), k = fh, ext = () => url && window.open(url, '_blank', 'noopener');
  if (src === 'Stiftung') { openStiProject(key, li); return; }
  if (!o || !key) { ext(); return; }
  try {
    if (src === 'FH-Seite') { openFhProject(o, key, li); return; }
    if (src === 'ARAMIS') { ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json(); const p = ARP[k].find((x) => x.nr === key); if (p) { openProject(o, p, li); return; } }
    if (src === 'SNF' || src === 'EU') {
      const x = src === 'SNF' ? 's' : 'e', E = src === 'SNF' ? 'snf' : 'cordis';
      EXTD[E + k] ??= await (await fetch(`data/${E}/${k}.json`)).json();
      const r = EXTD[E + k].find((y) => String(y[0]) === String(key));
      if (r) { const [nr, t, start, ende, chf, instr, rolle, konf, st, dep, geb, eur] = r;
        const p = { _ext: x, nr, titel: t || titel, start, ende, chf, eur, rolle, konf, geb, _dep: dep || 'nicht zuordenbar', _s: st === 'laufend' ? 'laufend' : 'abgeschlossen', instr: x === 'e' ? `${geb} · ${instr}` : instr };
        if (x === 'e') openEuProject(o, p, li); else openExtProject(o, p, li); return; }
    }
  } catch { /* fall back to the source page */ }
  ext();
}
// units of an FH in a topic as a tree Departement › Institut › Kompetenzzentrum: the topic data name a unit at its own level
// (often only the CC); the person index gives its parents. Each row: hover = unit card, click = unit side panel.
async function tkUnitsFill(el) {
  el.dataset.done = '1'; await pxLoad(); const f = el.dataset.uf, U = JSON.parse(el.dataset.u || '[]'), P = PX.P.filter((p) => p.fh === f);
  const T = {}, node = (dep) => (T[dep] ??= { n: 0, own: false, I: {} });
  U.forEach(([name, n]) => {
    let p = P.find((x) => x.dep === name); if (p) { const t = node(name); t.n += n; t.own = true; return; }
    p = P.find((x) => x.inst === name); if (p) { const t = node(p.dep || '–'); (t.I[name] ??= { n: 0, own: false, C: [] }); t.I[name].n += n; t.I[name].own = true; return; }
    p = P.find((x) => x.cc === name); if (p) { const t = node(p.dep || '–'); const i = (t.I[p.inst || '–'] ??= { n: 0, own: false, C: [] }); i.C.push([name, n]); return; }
    const t = node('–'); (t.I[name] ??= { n, own: true, C: [], free: true });
  });
  // a parent without its own count shows the sum of its children
  Object.values(T).forEach((t) => { Object.values(t.I).forEach((i) => { if (!i.own) i.n = i.C.reduce((a, c) => a + c[1], 0); }); if (!t.own) t.n = Object.values(t.I).reduce((a, i) => a + i.n, 0); });
  const mx = Math.max(1, ...Object.values(T).map((t) => t.n));
  const row = (lv, name, n, d, own) => `<button type="button" class="pv-u tku tku-${lv}" data-lv="${lv}" data-v="${esc(name)}" style="--d:${d}"><span>${esc(name)}</span><i><b style="width:${(100 * n / mx).toFixed(0)}%"></b></i><em>${fmt(n)}${own ? '' : '<small title="Summe der Einheiten darunter">Σ</small>'}</em></button>`;
  el.innerHTML = Object.entries(T).sort((a, b) => b[1].n - a[1].n).map(([dep, t]) => (dep !== '–' ? row('dep', dep, t.n, 0, t.own) : '')
    + Object.entries(t.I).sort((a, b) => b[1].n - a[1].n).map(([inst, i]) => (inst !== '–' ? row(i.free ? 'inst' : 'inst', inst, i.n, dep !== '–' ? 1 : 0, i.own) : '') + i.C.sort((a, b) => b[1] - a[1]).map(([c, n]) => row('cc', c, n, 2, true)).join('')).join('')).join('')
    + '<p class="small muted" style="margin-top:4px">Objekte im Thema; Departement und Institut zählen eigene Zuordnungen, Σ = Summe der Einheiten darunter. Hover zeigt die Einheit, Klick öffnet sie.</p>';
}
new MutationObserver(() => document.querySelectorAll('.tk-units:not([data-done])').forEach(tkUnitsFill)).observe(document.body, { childList: true, subtree: true });
// FH people of a project (P-09: name, function, role, link to the person card) – placeholder filled once the person data is loaded
const pjPP = (fhs, keys) => `<div class="st-rv" data-k="${esc(JSON.stringify(keys.filter(Boolean).map(String)))}"></div><div class="pj-pp" data-f="${esc(fhs.map((f) => short(f)).join(','))}" data-k="${esc(JSON.stringify(keys.filter(Boolean).map(String)))}"></div>`;
const PJIX = {};
async function pjFill(el) {
  el.dataset.done = '1'; const keys = new Set(JSON.parse(el.dataset.k || '[]')); if (!keys.size) return; await pxLoad();
  const RL = { leitung: 'Leitung', 'stv-leitung': 'Stv. Leitung', mitarbeit: 'Mitarbeit', kontakt: 'Kontakt' }, out = [];
  for (const f of el.dataset.f.split(',').filter(Boolean)) {
    PXF[f] ??= await fetch(`data/personen/${f}.json`).then((r) => r.json()).catch(() => ({ p: {}, pr: [] }));
    if (!PJIX[f]) { const PR = PXF[f].pr, ix = {};  // project key → [person key, role]
      Object.entries(PXF[f].p).forEach(([k, x]) => (x[10] || []).forEach((e) => [e[0], ...(e[5] || []).map((a) => a[0])].forEach((i) => { const r = PR[i]; if (!r) return;
        [...new Set([r[4], r[5], r[5] && String(r[5]).split('#')[0]].filter(Boolean).map(String))].forEach((id) => { (ix[id] ??= []).push([k, e[1]]); }); })));
      PJIX[f] = ix; }
    const seen = new Set();
    keys.forEach((id) => (PJIX[f][id] || []).forEach(([k, r]) => { if (seen.has(k)) return; seen.add(k); const p = PX.P.find((y) => y.fh === f && y.k === k); if (p) out.push({ f, k, p, fn: PXF[f].p[k]?.[3], r }); }));
  }
  if (!out.length) return;
  const ord = { leitung: 0, 'stv-leitung': 1, kontakt: 2, mitarbeit: 3 }; out.sort((a, b) => (ord[a.r] ?? 3) - (ord[b.r] ?? 3) || a.p.name.localeCompare(b.p.name));
  const ini = (n) => n.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).slice(0, 2).join('');
  el.innerHTML = `<h3 class="an-h3">Personen der Fachhochschule <span class="sp-n">${out.length}</span></h3><ul class="pj-pl">${out.map((x) => `<li><a href="#/personen/${x.f}/${encodeURIComponent(x.k)}"><span class="un-av">${esc(ini(x.p.name))}</span><span><b>${esc(x.p.name)}</b><small>${esc([x.fn, x.p.inst || x.p.dep].filter(Boolean).join(' · '))}</small></span>${x.r ? `<em class="pj-rl r-${x.r}">${RL[x.r] || esc(x.r)}</em>` : ''}</a></li>`).join('')}</ul>`;
}
// topics of one project (R-ONT-09) as links to the topic page: as many as its text covers, fill = fit; hover on «Themen» = why
const pjTH = (x) => (x?.th && !x.th.length ? '<p class="pj-th" data-done="1"><span class="pj-th-l" tabindex="0" data-tip="Zu keinem Thema des Verzeichnisses passen Titel und Beschreibung gut genug.">Themen ⓘ</span><span class="pj-th-n">keines passt gut genug</span></p>' : x?.th?.length ? `<div class="pj-th" data-t="${esc(JSON.stringify(x.th))}"></div>` : '');
async function thFill(el) {
  el.dataset.done = '1'; const T = await gsTopics(), N = Object.fromEntries(T.nodes.map((n) => [n.id, n])), th = JSON.parse(el.dataset.t).filter((t) => N[t[0]]);
  if (!th.length) return el.remove();
  const fb = [...new Set(th.filter((t) => t[1] > 0).map((t) => N[t[0]].fb).filter(Boolean))];
  const why = th.map(([id, p, ev]) => `<b>${esc(N[id].l)}</b> · Passung ${Math.abs(p)} %${ev ? `<br><span class=tmuted>${esc(ev)}</span>` : ''}`).join('<br>');
  el.innerHTML = `<span class="pj-th-l" tabindex="0" data-tip="${esc(`${why}<br><span class=tmuted>Automatisch aus Titel und Beschreibung. ${th[0][1] < 0 ? 'Gestrichelt = nur vermutet, zählt nicht auf der Themenkarte.' : 'So viele Themen, wie der Text abdeckt (1 bis 5).'}</span>`)}">Themen ⓘ</span><span class="an-th">${th.map(([id, p]) =>
    `<a href="#/themenkarte/${esc(id)}" style="--p:${Math.abs(p)}%"${p < 0 ? ' class="uns"' : ''}>${esc(N[id].l)}<i>${Math.abs(p)}</i></a>`).join('')}</span>${fb.length ? `<span class="pj-th-f">Fachbereich: ${esc(fb.map(fbLabel).join(' · '))}</span>` : ''}`;
}
// topic profile of a person (K-PER-05): five largest topics of the own projects and publications; short name where the full one does not fit
const pvTH = (x) => (x[11]?.length ? `<div class="pv-th" data-t="${esc(JSON.stringify([x[11], x[12]]))}"></div>` : '');
const thKurz = new ResizeObserver((es) => es.forEach(({ target: el }) => el.querySelectorAll('.pv-th-r span').forEach((s) => { s.textContent = s.dataset.l; if (s.scrollWidth > s.clientWidth + 1) s.textContent = s.dataset.k; })));
// topic profile of a FH, Departement, Institut or Kompetenzzentrum (K-ORG-08): eight largest topics over all its objects
let ETH = null; const ethLoad = () => (ETH ??= fetch('data/personen/einheit_thema.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
const evTH = (f, lv, v) => `<div class="pv-th ev-th" data-e="${esc(JSON.stringify([f, lv, v]))}"></div>`;
async function evThFill(el) {
  el.dataset.done = '1'; const [f, lv, v] = JSON.parse(el.dataset.e), [E, T] = await Promise.all([ethLoad(), gsTopics()]), z = E[f]?.[lv]?.[v], N = Object.fromEntries(T.nodes.map((n) => [n.id, n]));
  const L = (z?.[0] || []).filter((t) => N[t[0]]); if (!L.length) return el.remove();
  const mx = L[0][1], aus = ['Projekt|e', 'Publikation|en', 'Abschlussarbeit|en', 'Angebot|e'].map((w, i) => z[1][i] && `${fmt(z[1][i])} ${w.split('|')[0]}${z[1][i] === 1 ? '' : w.split('|')[1]}`).filter(Boolean).join(' · '), rest = 100 - L.reduce((a, t) => a + t[1], 0);
  const wie = z[1][0] + z[1][1] + z[1][2] ? 'Gewicht wie beim Themenindex: Projekte 40 %, Publikationen 20 %, Abschlussarbeiten 10 %, Studiengänge 15 %, Weiterbildung 15 % (auf vorhandene Arten umgerechnet; Arten mit wenigen Objekten zählen weniger). Projekte aus ARAMIS, SNF und CORDIS zählen dreifach, solche von Stiftungen doppelt.' : 'Nur Studien- und Weiterbildungsangebote in den Daten. Bachelor und MAS zählen doppelt, Kurse halb.';
  el.innerHTML = `<h3 class="an-h3">Wichtigste Themen</h3><p class="ev-src"><span data-tip="${esc(`${wie}<br>Jedes Objekt verteilt sich nach Passung auf seine Themen; bei ${fmt(z[2])} Objekten ist das Thema sicher genug.<br><span class=tmuted>Zugeordnet über die Einheit in der Quelle oder über beteiligte Personen; alle Jahre ab 2000. Übrige Themen: ${fmt(rest)} % · K-ORG-08</span>`)}" tabindex="0">aus ${aus} ⓘ</span></p>${L.map(([id, p, m]) =>
    `<a class="pv-th-r" href="#/themenkarte/${esc(id)}" data-tip="${esc(`<b>${esc(N[id].l)}</b><br>${fmt(p, 1)} % Gewicht · ${fmt(m)} ${m === 1 ? 'Objekt' : 'Objekte'}`)}"><span data-l="${esc(N[id].l)}" data-k="${esc(N[id].k || N[id].l)}">${esc(N[id].l)}</span><i><em style="width:${(100 * p / mx).toFixed(0)}%"></em></i><b>${fmt(p, mx < 10 ? 1 : 0)} %</b></a>`).join('')}`;
  thKurz.observe(el); const sp = el.closest('.sp'); if (sp) spToc?.(sp);
}
async function pvThFill(el) {
  if (el.dataset.e) return evThFill(el);
  el.dataset.done = '1'; const T = await gsTopics(), N = Object.fromEntries(T.nodes.map((n) => [n.id, n])), [th, [n, np, npu]] = JSON.parse(el.dataset.t), L = th.filter((t) => N[t[0]]);
  if (!L.length) return el.remove();
  const mx = Math.max(...L.map((t) => t[1]), 1), rest = 100 - L.reduce((a, t) => a + t[1], 0), aus = [np && `${fmt(np)} ${np === 1 ? 'Projekt' : 'Projekten'}`, npu && `${fmt(npu)} ${npu === 1 ? 'Publikation' : 'Publikationen'}`].filter(Boolean).join(' und ');
  el.innerHTML = `<div class="pv-th-h"><b>Themenprofil</b><span data-tip="${esc(`Aus ${aus} dieser Person; bei ${fmt(n)} davon ist das Thema sicher genug. Jedes Objekt zählt 1 und verteilt sich nach Passung auf seine Themen.${rest > 0 ? `<br>Übrige Themen: ${rest} %` : ''}`)}" tabindex="0">aus ${aus} ⓘ</span></div>${L.map(([id, p, m]) =>
    `<a class="pv-th-r" href="#/themenkarte/${esc(id)}"><span data-l="${esc(N[id].l)}" data-k="${esc(N[id].k || N[id].l)}">${esc(N[id].l)}</span><i><em style="width:${(100 * p / mx).toFixed(0)}%"></em></i><b>${p} %</b></a>`).join('')}`;
  thKurz.observe(el);
}
new MutationObserver(() => document.querySelectorAll('.pv-th:not([data-done])').forEach(pvThFill)).observe(document.body, { childList: true, subtree: true });
new MutationObserver(() => document.querySelectorAll('.pj-th:not([data-done])').forEach(thFill)).observe(document.body, { childList: true, subtree: true });
new MutationObserver(() => document.querySelectorAll('.pj-pp:not([data-done])').forEach(pjFill)).observe(document.body, { childList: true, subtree: true });
// visual person card (people page and person side panel): avatar, unit steps, tiles, projects per year by role, list
function pvCard(p, x, PR, f) {
    const [depC, instQ, ccQ, fn, campQ, seit, seitR, von, bis, url, LL] = x;
    // ── header, unit steps (hover = unit card, click = unit in the tree below / FH page), fact tiles, project year chart + list
    const ini = p.name.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]); const av = (ini[0] || '') + (ini.length > 1 ? ini.at(-1) : '');
    const tagI = (q, t) => (q ? `<span class="pv-q${q === 'profil' ? ' pr' : ''}" data-tip="${esc(t || (PSRC[q] ? `Herkunft: ${PSRC[q]}` : `Herkunft: ${q}`))}">${q === 'profil' ? pkIc('ok') : 'ⓘ'}</span>` : '');
    const steps = [['fh', 'Fachhochschule', orgById(`org:${f}`)?.kurz || PFHN[f] || f, ''], ['dep', 'Departement', p.dep, depC ? tagI(String(depC), `Konfidenz der Zuordnung ${depC}`) : ''], ['inst', 'Institut', p.inst, tagI(instQ)], ['cc', 'Kompetenzzentrum', p.cc, tagI(ccQ)]].filter((z) => z[2]);
    const RG = (r) => (/leitung|gesuchsteller/i.test(r || '') ? 'lead' : /kontakt/i.test(r || '') ? 'kont' : 'mit');
    const RGL = { lead: 'Leitung', mit: 'Mitarbeit', kont: 'Kontakt' };
    const L = LL.map((l) => ({ i: l[0], pr: PR[l[0]], rolle: l[1], g: RG(l[1]), weg: l[2], k: l[3], rule: l[4], mehr: (l[5] || []).map((z) => ({ i: z[0], pr: PR[z[0]], k: z[1], rule: z[2] })) }))
      .sort((a, b) => (b.pr[1] || 0) - (a.pr[1] || 0) || ['lead', 'kont', 'mit'].indexOf(a.g) - ['lead', 'kont', 'mit'].indexOf(b.g));
    const by = {}; L.forEach((l) => [l, ...l.mehr].forEach((z) => { by[z.pr[2]] = (by[z.pr[2]] || 0) + 1; }));
    const ng = { lead: 0, mit: 0, kont: 0 }; L.forEach((l) => ng[l.g]++);
    const qd = (z) => `<span class="ps-q q-${z.pr[2].replace(/\W/g, '')}">${esc(z.pr[2] === 'FH-Seite' ? 'FH' : z.pr[2])}</span>`;
    const ptip = (l) => esc(JSON.stringify([f, l.i, l.mehr.map((z) => z.i), l.g, l.rolle || '', l.weg, l.k]));
    const agOf = (z) => z.pr[6] || { SNF: 'SNF', EU: 'EU-Programme' }[z.pr[2]] || '', ags = (l) => { const g = [...new Set([l, ...l.mehr].map(agOf).filter(Boolean).map((x) => AGN[x] || x))]; return g.length ? g : ['ohne Angabe']; };
    const att = (l) => `data-gg="${esc(ags(l).join('|'))}" data-p="${l.i}" data-alt="${l.mehr.map((z) => z.i).join(',')}"`;
    const ys = L.map((l) => +l.pr[1]).filter(Boolean), Ya = ys.length ? Math.min(...ys, von || 9999) : 0, Yb = ys.length ? Math.max(...ys, bis || 0) : 0;
    const col = {}; L.forEach((l) => { if (+l.pr[1]) (col[+l.pr[1]] ||= []).push(l); }); const noY = L.filter((l) => !+l.pr[1]).length;
    const chart = ys.length ? `<div class="pv-yr" role="img" aria-label="Projekte je Startjahr">${Array.from({ length: Yb - Ya + 1 }, (_, k) => { const y = Ya + k, xs = col[y] || [];
      return `<div class="pv-c${seit === y ? ' seit' : ''}"><div class="pv-st">${xs.map((l) => `<button type="button" class="ps-open pv-sq g-${l.g}${l.mehr.length ? ' multi' : ''}" ${att(l)} data-pjp="${ptip(l)}" aria-label="${esc(l.pr[0] || '')}"></button>`).join('')}</div><span class="pv-y">${(y === Ya || y === Yb || y % 5 === 0) ? `’${String(y).slice(2)}` : ''}</span></div>`; }).join('')}</div>` : '';
    const list = L.map((l) => `<li class="g-${l.g}" ${att(l)}><span class="pv-dot" data-tip="${esc(RGL[l.g] + (l.rolle ? ` (${l.rolle})` : ''))}"></span><span class="pv-yy">${l.pr[1] || '–'}</span>
      <button type="button" class="ps-open pv-t" ${att(l)} data-pjp="${ptip(l)}">${esc(l.pr[0] || '(ohne Titel)')}</button><span class="pv-src">${[l, ...l.mehr].map(qd).join('')}</span>${l.pr[3] ? `<a class="pv-ext" href="${esc(l.pr[3])}" target="_blank" rel="noopener" data-tip="Projektseite der Quelle öffnen">↗</a>` : '<span></span>'}</li>`).join('');
    const tile = (ic, v, l, t = '') => `<div class="pv-k">${pkIc(ic)}<span><b>${v}</b><small>${l}${t}</small></span></div>`;
    return `<div class="pv-h"><span class="pkc-av pv-av">${esc(av)}</span><div class="pv-nm"><h3>${esc(p.name)}</h3><span>${esc(fn || 'Funktion nicht angegeben')}${fn ? tagI('profil', 'Funktion laut offiziellem Profil') : ''}</span></div>
        ${url ? `<a class="pv-prof" href="${esc(url)}" target="_blank" rel="noopener">${pkIc('ok')}Profil ↗</a>` : '<span class="pv-prof off" data-tip="Kein offizielles Profil gefunden">kein Profil</span>'}</div>
      <ol class="pv-steps">${steps.map(([lv, lb, v, tg], n) => `<li><button type="button" class="pv-u" data-lv="${lv}" data-v="${esc(v)}" style="--n:${n}">${pkIc(lv)}<span><small>${lb}</small><b>${esc(v)}</b></span></button>${tg}</li>`).join('')}</ol>
      <div class="pv-ks">${tile('cc', fmt(L.length), 'Projekte')}${tile('cal', von ? `${von}${bis && bis !== von ? `–${String(bis).slice(2)}` : ''}` : '–', 'belegt', ' ⓘ'.replace('ⓘ', `<span class="pv-q" data-tip="Jahre mit Projekt oder Publikation">ⓘ</span>`))}${seit ? '' : '<!--'}${tile('fh', seit || '–', 'an der FH seit', seit ? tagI('profil', `Lebenslauf im offiziellen Profil${seitR ? ` · ${seitR}` : ''}`) : '')}${seit ? '' : '-->'}${tile('pin', esc(p.campus || '–'), 'Campus', campQ ? (campQ === 'profil' ? tagI('profil', 'PLZ und Ort im offiziellen Profil') : `<span class="pv-q" data-tip="${esc(`abgeleitet aus den Profilen derselben Einheit (${campQ.split(':')[0]})`)}">ⓘ</span>`) : '')}</div>${pvTH(x)}
      ${L.length ? `<div class="pv-pr"><div class="pv-ph"><b>Projekte je Startjahr</b><span class="pv-f">${[['', `alle ${L.length}`], ...['lead', 'mit', 'kont'].filter((g) => ng[g]).map((g) => [g, `${RGL[g]} ${ng[g]}`])].map(([g, t]) => `<button type="button" data-g="${g}" class="${g ? `g-${g}` : ''}${g === '' ? ' on' : ''}">${g ? '<i></i>' : ''}${t}</button>`).join('')}</span></div>
        ${L.length > 1 ? '<div class="pd-gg pv-ag"></div>' : ''}${chart}${noY ? `<p class="muted small">${noY} ohne Jahr</p>` : ''}
        <p class="pv-lg">${Object.entries(by).map(([s_, v]) => `<span class="ps-q q-${s_.replace(/\W/g, '')}">${esc(s_)} ${v}</span>`).join('')}<span class="muted">Einträge je Quelle · ◦ = in mehreren Quellen</span></p>
        <ul class="pv-l">${list}</ul></div>` : '<p class="muted">Keine Projekte verknüpft.</p>'}`;
}
function pvAg(pr) {
  const box = pr?.querySelector('.pv-ag'); if (!box) return; const lis = [...pr.querySelectorAll('.pv-l li')], gg = (x) => x.dataset.gg.split('|');
  const go = (k) => { pr.querySelectorAll('.pv-l li, .pv-sq').forEach((x) => x.classList.toggle('agoff', !!k && !gg(x).includes(k))); agFilter(box, lis, gg, k, go); }; go(null);
}
// current members of a unit (K-PER): people with an official profile = proxy for today's staff; FH without a profile
// directory in the data (e.g. SUPSI, HES-SO) fall back to everyone found in project data, and the cards say so
const PXPROF = {};
const pxHasProf = (P, f) => (PXPROF[f] ??= P.some((x) => x.fh === f && x.prof));
const pxCur = (P, f, ps) => (pxHasProf(P, f) ? ps.filter((x) => x.prof) : ps);
const pxCurLb = (P, f) => (pxHasProf(P, f) ? 'mit Profil (aktuell)' : 'aus Projektdaten (kein Profilverzeichnis)');
// hover card of an organisational unit (FH, Departement, Institut, Kompetenzzentrum) from the person index
let PUT = null; const putLoad = () => (PUT ? Promise.resolve() : Promise.all([ethLoad(), gsTopics()]).then(([E, T]) => { PUT = [E, Object.fromEntries(T.nodes.map((n) => [n.id, n]))]; }).catch(() => {}));
// five largest topics of the unit (K-ORG-08; the side card shows eight)
const puTh = (f, lv, v) => { const L = (PUT?.[0][f]?.[lv]?.[v]?.[0] || []).filter((t) => PUT[1][t[0]]).slice(0, 5), mx = L[0]?.[1] || 1;
  return L.length ? `<div class="puc-t">Wichtigste Themen</div>${L.map(([id, p]) => `<div class="puc-b th"><span>${esc(PUT[1][id].l)}</span><i><em style="width:${(100 * p / mx).toFixed(0)}%"></em></i><b>${fmt(p, mx < 10 ? 1 : 0)} %</b></div>`).join('')}` : ''; };
// projects of a unit by funder, each project once (K-ORG-09); order as GG in tools/build_einheit_themen.py
const PUG = [['Innosuisse', '#3d7bbf'], ['Bund', '#2f8a57'], ['SNF', '#d07a35'], ['EU', '#8a5cc4'], ['Kantone, Gemeinden', '#c9a227'], ['Stiftungen, Firmen', '#c04f7d'], ['Hochschule intern', '#7d8790'], ['ohne Angabe', '#d9dee3']];
const puGg = (f, lv, v) => { const c = PUT?.[0][f]?.[lv]?.[v]?.[3] || [], n = c.reduce((a, x) => a + x, 0); if (!n) return '';
  const L = c.map((k, i) => [k, i]).filter((z) => z[0]).sort((a, b) => (a[1] === 7) - (b[1] === 7) || b[0] - a[0]);
  return `<div class="puc-t">${fmt(n)} ${n === 1 ? 'Projekt' : 'Projekte'} nach Geldgeber</div><span class="pkc-bar">${L.map(([k, i]) => `<i style="flex:${k};background:${PUG[i][1]}"></i>`).join('')}</span><span class="pkc-lg">${L.map(([k, i]) => `<span><i style="background:${PUG[i][1]}"></i>${PUG[i][0]} ${fmt(k)}</span>`).join('')}</span>`; };
function puCard(P, f, lv, v) {
  const all = P.filter((x) => x.fh === f && (lv === 'fh' || (lv === 'dep' ? x.dep === v : lv === 'inst' ? x.inst === v : x.cc === v))), ps = pxCur(P, f, all), hp = pxHasProf(P, f);
  const one = ps[0] || {}, path = lv === 'inst' ? [one.dep] : lv === 'cc' ? [one.dep, one.inst] : lv === 'dep' ? [PFHN[f]] : [];
  const sub = lv === 'fh' ? 'dep' : lv === 'dep' ? 'inst' : lv === 'inst' ? 'cc' : null, cnt = {};
  const zaehl = (L) => L.forEach((x) => { const k = sub ? x[sub] : x.name; if (k) cnt[k] = (cnt[k] || 0) + (sub ? 1 : x.n); });
  zaehl(ps); const nurPrj = sub && !Object.keys(cnt).length; if (nurPrj) zaehl(all); // sub-units known only from project data
  const nSub = Object.keys(cnt).length, top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = top[0]?.[1] || 1;
  const cm = {}; ps.forEach((x) => { const c = x.campus && !/ %|mehrere/.test(x.campus) ? x.campus : ''; cm[c] = (cm[c] || 0) + 1; });
  const cs = Object.entries(cm).filter((z) => z[0]).sort((a, b) => b[1] - a[1]), CP = ['#1f5fa8', '#c2410c', '#14683a', '#7c3aed', '#64748b'];
  const lb = { fh: 'Fachhochschule', dep: 'Departement', inst: 'Institut', cc: 'Kompetenzzentrum' }[lv];
  return `<div class="puc-h"><span class="puc-ic">${pkIc(lv)}</span><div><small>${lb}</small><b>${esc(lv === 'fh' ? orgById(`org:${f}`)?.name || PFHN[f] : v)}</b>${path.filter(Boolean).length ? `<span>${path.filter(Boolean).map(esc).join(' › ')}</span>` : ''}</div></div>
    <div class="puc-k"><div><b>${fmt(ps.length)}</b><span>Personen ${hp ? 'mit Profil' : '(Projektdaten)'}</span></div><div><b>${hp ? fmt(all.length - ps.length) : '–'}</b><span>${hp ? 'nur aus Projekten (früher)' : 'kein Profilverzeichnis'}</span></div><div><b>${fmt(all.reduce((a, x) => a + x.n, 0))}</b><span>Projekt­beteiligungen seit 2000</span></div></div>
    ${cs.length ? `<div class="puc-t">Campus</div><span class="pkc-bar">${cs.slice(0, 5).map(([c, n], k) => `<i style="flex:${n};background:${CP[k]}"></i>`).join('')}${cm[''] ? `<i style="flex:${cm['']};background:#e6eaee"></i>` : ''}</span><span class="pkc-lg">${cs.slice(0, 3).map(([c, n], k) => `<span><i style="background:${CP[k]}"></i>${esc(c)} ${n}</span>`).join('')}</span>` : ''}
    ${puGg(f, lv, lv === 'fh' ? f : v)}
    ${puTh(f, lv, lv === 'fh' ? f : v)}
    ${top.length ? `<div class="puc-t">${sub ? { dep: 'Departemente', inst: 'Institute', cc: 'Kompetenzzentren' }[sub] + ` · Personen ${nurPrj ? 'aus Projektdaten' : hp ? 'mit Profil' : ''}` : 'Personen mit den meisten Projekten'}</div>${top.map(([k, n]) => `<div class="puc-b"><span>${esc(sub && sub !== 'dep' ? uKurz(top.map((x) => x[0]))[k] : k)}</span><i><em style="width:${(100 * n / mx).toFixed(0)}%"></em></i><b>${n}</b></div>`).join('')}${sub && nSub > 5 ? `<div class="puc-m">und ${nSub - 5} weitere</div>` : ''}` : ''}
    <div class="puc-go">Klick: ${lv === 'fh' ? 'Hochschule' : { dep: 'Departement', inst: 'Institut', cc: 'Kompetenzzentrum' }[lv]} im Seitenfenster →</div>`;
}

// short unit names for lists whose heading already says «Institute» or «Kompetenzzentren»: the topic first, without code, «&» (N-06);
// names that would become the same stay complete; the full name is in the title and the unit card
const uKurz1 = (n) => {
  let t = String(n || '').trim();
  const m = t.replace(/\s*\([^()]{2,14}\)$/, '').replace(/\s+FHNW$/, '').match(/^(?:\p{Ll}?\p{Lu}[\p{Lu}\d-]{1,7}\s+(?:-\s+)?)?(?:Institut|Institute|Istituto|Kompetenzzentrum|Centro competenze|CC)\s+(?:de recherche\s+|(?:für|of|for|de|des|di|per)\s+|d['’])?(?!und |\/)(\S.*)$/u);
  if (m && !/Institut|Center/.test(m[1])) t = m[1].replace(/(\p{Ll}{2,})\s+\p{Lu}[\p{Lu}\d]{1,5}$/u, '$1'); else t = t.replace(/^Zentrum für\s+/, 'Zentrum ').replace(/\s*\([^()]{2,14}\)$/, '');
  t = t.replace(/ (?:und|and|et|e) /g, ' & ').replace(/^\p{Ll}(?=\p{Ll}{2})/u, (c) => c.toUpperCase());
  return t.length > 2 ? t : String(n || '');
};
const uKurz = (names) => { const K = names.map(uKurz1); return Object.fromEntries(names.map((n, i) => [n, K.filter((k) => k === K[i]).length > 1 ? n : K[i]])); };
async function pxLoad() {
  if (!PX) {
    const d = await fetch('data/personen/index.json').then((r) => r.json());
    // [key, fh, name, dep_id, dep, inst, cc, nProj, nAramis, profil, campus, seit]
    PX = { stand: d.stand, P: d.p.map((p) => { if (/\|/.test(p[2] || '')) p[2] = String(p[2]).split('|').reverse().join(' ').replace(/(^|[\s'-])\p{Ll}/gu, (m) => m.toUpperCase()); return p; }).map((p) => ({ k: p[0], fh: p[1], name: p[2] || '', dep_id: p[3], dep: p[4], inst: p[5], cc: p[6], n: p[7], nA: p[8], prof: p[9], campus: p[10], seit: p[11], s: `${p[2] || ''} ${p[5] || ''} ${p[6] || ''}`.toLowerCase() })) };
  }
  return PX;
}
// unit side panel (M-11b): Departement, Institut or Kompetenzzentrum – key figures, units below, people (P-09: name, function, link)
async function unitDrawer(f, lv, v, from) {
  await pxLoad(); const P = PX.P, d = drawer(), body = $('.dbody', d); d._from = from; d._partner = null; tip.hidden = true;
  const all = P.filter((x) => x.fh === f && (lv === 'dep' ? x.dep === v : lv === 'inst' ? x.inst === v : x.cc === v)), ps = pxCur(P, f, all), hp = pxHasProf(P, f), one = all[0] || {};
  const LB = { dep: 'Departement', inst: 'Institut', cc: 'Kompetenzzentrum' }, sub = lv === 'dep' ? 'inst' : lv === 'inst' ? 'cc' : null;
  const path = [['fh', orgById(`org:${f}`)?.kurz || f], lv !== 'dep' && one.dep && ['dep', one.dep], lv === 'cc' && one.inst && ['inst', one.inst]].filter(Boolean);
  const cnt = {}; if (sub) ps.forEach((x) => { if (x[sub]) { cnt[x[sub]] ??= [0, 0]; cnt[x[sub]][0]++; cnt[x[sub]][1] += x.n; } });
  const subs = Object.entries(cnt).sort((a, b) => b[1][0] - a[1][0]), smx = subs[0]?.[1][0] || 1;
  const uK = uKurz(subs.map((x) => x[0]));
  const pp = ps.slice().sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), nP = all.reduce((a, x) => a + x.n, 0);
  body.dataset.uf = f;
  body.innerHTML = `<p class="eyebrow">${LB[lv]} <span>· ${esc(orgById(`org:${f}`)?.kurz || f)}</span></p>
    <div class="pd-h"><span class="puc-ic">${pkIc(lv)}</span><h2 id="drawer-h">${esc(v)}</h2></div>
    <p class="pd-reg">${path.map(([l, t]) => `<button type="button" class="pv-u un-up" data-lv="${l}" data-v="${esc(t)}">${esc(t)}</button>`).join(' › ')}</p>
    <div class="pd-k"><span><b>${fmt(ps.length)}</b>Personen ${hp ? 'mit Profil' : '(Projektdaten)'}</span>${hp ? `<span><b>${fmt(all.length - ps.length)}</b>nur aus Projekten</span>` : ''}<span><b>${fmt(nP)}</b>Projekt­beteiligungen seit 2000</span>
      <a class="pd-prof sp-go" href="#/personen/${f}/${encodeURIComponent(one.k || '')}">Organigramm →</a></div>
    ${evTH(f, lv, v)}
    ${subs.length ? `<h3 class="an-h3">${{ inst: 'Institute', cc: 'Kompetenzzentren' }[sub]} <span class="sp-n">${subs.length}</span></h3><ul class="un-sub">${subs.map(([k, [n, np]]) => `<li><button type="button" class="pv-u" data-lv="${sub}" data-v="${esc(k)}" aria-label="${esc(k)}"><span>${esc(uK[k])}</span><i><em style="width:${(100 * n / smx).toFixed(0)}%"></em></i><b>${n}</b><small>${fmt(np)} Proj.</small></button></li>`).join('')}</ul>` : ''}
    <h3 class="an-h3">Personen <span class="sp-n">${ps.length}</span> <small class="sp-q">${pxCurLb(P, f)}</small></h3><ul class="un-pp">${pp.slice(0, 40).map((x) => `<li><a href="#/personen/${f}/${encodeURIComponent(x.k)}"><span class="un-av">${esc(x.name.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).slice(0, 2).join(''))}</span><span>${esc(x.name)}${sub && x[sub] ? `<small>${esc(x[sub])}</small>` : ''}</span><b>${x.n || ''}</b></a></li>`).join('')}</ul>
    ${pp.length > 40 ? `<p class="small muted">… und ${pp.length - 40} weitere – vollständig im Organigramm.</p>` : ''}
    <p class="srcline">${hp ? 'Gezählt sind Personen mit offiziellem Profil der Hochschule – Näherung für den heutigen Stand; Personen nur aus Projektdaten (frühere Mitarbeitende) zählen nicht, ihre Projekte schon.' : 'Diese Hochschule hat in den Daten kein Profilverzeichnis: gezählt sind alle Personen aus Projektdaten.'} Projekte aus ARAMIS, SNF, EU, FH-Seiten und Listen der Stiftungen (P-09).</p>`;
  d.hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false });
}
// unit steps in side panels: hover = unit card, click = FH or unit side panel
{
  let uT = null; const fOf = (b) => b.closest('[data-uf]')?.dataset.uf || b.closest('.sp')?.querySelector('[data-uf]')?.dataset.uf;
  const SEL = '.sp .pv-u, .pv-u.tk-unb';
  // unit names differ between sources («Institut für Pflege (IPF)», «IGW - Inst. f. Gesundheitswissenschaften»): match on a normalised form
  const uNorm = (x) => String(x || '').replace(/^[A-Z0-9&]{2,6}\s*[-–]?\s+(?=\S)/, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\binst\.\s*/g, 'institut ').replace(/\bf\.\s*/g, 'für ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const uRes = (b, f) => { const v = b.dataset.v, lv0 = b.dataset.lv; if (b._ur) return b._ur; const P = (PX?.P || []).filter((p) => p.fh === f);
    const lvs = lv0 === 'auto' ? ['dep', 'inst', 'cc'] : [lv0];
    if (lv0 === 'fh') return (b._ur = [lv0, v]);
    // all spellings with the same normalised name; the one carrying the most persons wins (a single project-only entry may match exactly)
    const n = uNorm(v), C = new Map();
    for (const p of P) for (const l of lvs) if (p[l] && (p[l] === v || uNorm(p[l]) === n)) { const k = `${l}\u0001${p[l]}`; C.set(k, (C.get(k) || 0) + 1 + (p.prof ? 2 : 0)); }
    if (C.size) { const [k] = [...C].sort((a, c) => c[1] - a[1])[0]; return (b._ur = k.split('\u0001')); }
    return (b._ur = [lv0 === 'auto' ? 'inst' : lv0, v]); };
  const lvOf = (b, f) => uRes(b, f)[0], vOf = (b, f) => uRes(b, f)[1];
  document.addEventListener('mouseover', async (e) => { const b = e.target.closest?.(SEL); if (!b) return; clearTimeout(uT); const f = fOf(b); if (!f) return; await Promise.all([pxLoad(), putLoad()]); if (!b.matches(':hover')) return; clearTimeout(uT);
    uT = setTimeout(() => { const ub = PUC(); ub.innerHTML = puCard(PX.P, f, lvOf(b, f), vOf(b, f)); ub.hidden = false; const r = b.getBoundingClientRect();
      pucPos(ub, r); ub.classList.add('in'); }, 180); });
  document.addEventListener('mouseout', (e) => { const b = e.target.closest?.(SEL); if (b && !b.contains(e.relatedTarget)) { clearTimeout(uT); PUC().hidden = true; PUC().classList.remove('in'); } });
  document.addEventListener('click', async (e) => { const b = e.target.closest?.(SEL); if (!b) return; const f = fOf(b); if (!f) return; e.preventDefault(); clearTimeout(uT); PUC().hidden = true;
    if (b.dataset.lv === 'fh') { fhDrawer(`org:${f}`, b); return; } await pxLoad(); unitDrawer(f, lvOf(b, f), vOf(b, f), b); });
}
// person side panel (M-11, P-09: name, function, unit, profile link, projects – nothing else)
async function personDrawer(f, k, from) {
  const d = drawer(), body = $('.dbody', d); d._from = from; d._partner = null; tip.hidden = true;
  body.innerHTML = '<p class="eyebrow">Person</p><p class="muted small">Lädt …</p>'; d.hidden = false;
  await pxLoad(); PXF[f] ??= await fetch(`data/personen/${f}.json`).then((r) => r.json()).catch(() => ({ p: {}, pr: [] }));
  const p = PX.P.find((x) => x.fh === f && x.k === k), x = PXF[f].p[k], PR = PXF[f].pr;
  if (!p || !x) { body.innerHTML = '<p class="eyebrow">Person</p><p class="muted">Keine Angaben in den Daten.</p>'; return; }
  body.innerHTML = `<p class="eyebrow">Person <span>· ${esc(orgById(`org:${f}`)?.kurz || f)}</span></p><h2 id="drawer-h" class="pe-h2">${esc(p.name)}</h2>
    <div class="pe-card" data-uf="${f}" id="pe-c-${d.dataset.l}">${pvCard(p, x, PR, f)}</div>
    <p class="pd-go" style="margin:10px 0 0"><a class="pd-prof sp-go" href="#/personen/${f}/${encodeURIComponent(k)}">Personenseite mit Organigramm →</a></p>
    <p class="srcline">Name, Funktion und Einheit laut offiziellem Profil der Hochschule; Projekte aus ARAMIS, SNF, EU, FH-Seiten und Listen der Stiftungen (P-09: keine Kontaktdaten).</p>`;
  const pr = body.querySelector('.pv-pr');
  pr?.querySelectorAll('.pv-f button').forEach((b2) => (b2.onclick = () => { pr.querySelectorAll('.pv-f button').forEach((y) => y.classList.toggle('on', y === b2)); pr.dataset.g = b2.dataset.g; })); pvAg(pr);
  body.addEventListener('mouseover', (e) => { const t = e.target.closest('[data-p]'); body.querySelectorAll('.hl').forEach((y) => y.classList.remove('hl')); if (t) body.querySelectorAll(`.pv-sq[data-p="${t.dataset.p}"], .pv-l li[data-p="${t.dataset.p}"]`).forEach((y) => y.classList.add('hl')); });
  body.addEventListener('click', (e) => { const b2 = e.target.closest('button.ps-open'); if (!b2) return; const PRf = PXF[f].pr, main_ = PRf[+b2.dataset.p], alt = (b2.dataset.alt || '').split(',').filter(Boolean).map((i) => PRf[+i]);
    openPersonProject(main_[2] === 'FH-Seite' && !main_[5] && alt.length ? alt[0] : main_, f, b2.closest('li') || b2); });
  const ys = [1];
  if (ys.length) $('.dclose', d).focus({ preventScroll: true, focusVisible: false });
}
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#/personen/"]'); if (!a || a.classList.contains('sp-go') || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (location.hash.startsWith('#/personen') && !a.closest('.sp')) return; // on the persons page itself the page shows the person
  const [f, ...rest] = a.getAttribute('href').slice('#/personen/'.length).split('/'); if (!f || !rest.length) return;
  e.preventDefault(); e.stopPropagation(); personDrawer(f, decodeURIComponent(rest.join('/')), a); }, true);
async function pagePersons(fh, key) {
  await pxLoad();
  const P = PX.P, pct = (a, b) => (b ? `${Math.round(100 * a / b)} %` : '–');
  const fhs = [...new Set(P.map((p) => p.fh))].sort((a, b) => P.filter((p) => p.fh === b).length - P.filter((p) => p.fh === a).length);
  const nL = P.reduce((a, p) => a + p.n, 0);
  main.innerHTML = band('<a href="#/">Start</a> › Personen', 'Personen', 'Wer arbeitet wo – und an welchen Projekten?',
    `Alle Personen der Fachhochschulen mit Departement, Institut, Kompetenzzentrum, Campus, Funktion und Einstiegsjahr – und den Projekten, an denen sie beteiligt sind: auf der Projektseite der FH, über die damit verknüpften ARAMIS-, SNF- und EU-Projekte oder als Kontaktperson in ARAMIS. Jede Angabe nennt ihre Herkunft. Stand ${esc(PX.stand.split('-').reverse().join('.'))}.`)
    + `<div class="wrap page ps">
    <div class="ps-tiles">${[[fmt(P.length), 'Personen (je FH)'], [fmt(P.filter((p) => p.prof).length), 'mit offiziellem Profil'], [pct(P.filter((p) => p.dep).length, P.length), 'mit Departement'], [pct(P.filter((p) => p.inst).length, P.length), 'mit Institut'], [pct(P.filter((p) => p.campus).length, P.length), 'mit Campus'], [fmt(nL), 'Verknüpfungen Person–Projekt']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
    <section class="ps-s" id="ps-such"><h2>Person suchen</h2>
      <div class="ps-ctl"><input id="ps-q" type="search" placeholder="Name, Institut oder Kompetenzzentrum …" aria-label="Suche">
        <select id="ps-fh" aria-label="Fachhochschule"><option value="">alle FH</option>${fhs.map((f) => `<option value="${f}">${PFHN[f] || f}</option>`).join('')}</select>
        <select id="ps-dep" aria-label="Departement"></select>
        <select id="ps-src" aria-label="Auswahl"><option value="">alle Personen</option><option value="profil">mit offiziellem Profil</option><option value="proj">mit Projekten</option><option value="aramis">mit ARAMIS-Projekten</option></select>
        <span class="muted small" id="ps-hits"></span></div>
      <div class="ps-split"><div class="ps-list" id="ps-list" role="listbox" aria-label="Personen"></div><div class="ps-card" id="ps-card"><p class="muted">Person links wählen.</p></div></div></section>
    <section class="ps-s" id="ps-einh"><h2>Departement → Institut → Kompetenzzentrum</h2>
      <p class="muted small">Zahl = Personen der Einheit. Der Balken zeigt, auf welche Campus sie sich verteilen (Profilangabe oder abgeleitet). Klick auf eine Einheit zeigt ihre Personen.</p>
      <div class="ps-ctl"><select id="ps-ufh" aria-label="Fachhochschule">${fhs.map((f) => `<option value="${f}">${PFHN[f] || f}</option>`).join('')}</select></div>
      <div class="ps-leg" id="ps-leg"></div><div class="ps-tree" id="ps-tree"></div></section>
    <section class="ps-s"><h2>Wie vollständig ist das Netz je FH?</h2><div id="ps-cov"></div></section>
    <section class="ps-s"><h2>Woher die Angaben kommen</h2><ul class="small">
      <li><b>Einheit und Funktion:</b> offizielle Profilseite der FH zuerst (Personensuche HSLU, ZHAW, FHNW, BFH, OST), sonst Abstimmung über Projektseiten, Repositorien und ARAMIS-Kontaktadressen. Das Institut muss zum Departement gehören. Kompetenzzentrum = Einheit unter einem Institut laut Organigramm aus den Profilen.</li>
      <li><b>Campus:</b> PLZ und Ort des Arbeitsorts im Profil. Ohne Profil: Campus-Mix der Personen mit Profil in derselben Einheit (ab 3 Profilen; ab 60 % eindeutig, sonst «mehrere»).</li>
      <li><b>Seit:</b> Startjahr an dieser FH aus dem Lebenslauf im Profil (Einträge mit der FH oder ihrer Vorgängerin und einer Rolle). «Belegt» = Jahre mit Projekt oder Publikation.</li>
      <li><b>Projekte:</b> Projektseite der FH (Konfidenz 1.0) · über die FH-Seite verknüpfte ARAMIS-, SNF- und EU-Projekte (Konfidenz der Verknüpfung) · Kontaktperson oder Beteiligte in ARAMIS (0.9) · Person in den SNF-Daten (0.9) · Person auf der Projektseite einer Stiftung (0.9) · über Publikationen.</li>
      <li><b>Namen</b> werden je FH über Familienname und Vorname abgeglichen, mit Varianten für mehrteilige Namen, Doppelvornamen und die Reihenfolge «Nachname Vorname». Personen nur mit Initiale werden nur zugeordnet, wenn die Initiale an der FH eindeutig ist.</li>
      <li><b>Nicht übernommen:</b> E-Mail, Telefon, Raum, Strasse, Foto und der übrige Lebenslauf. «Personen» umfasst alle, die in Projektseiten, Publikationen, ARAMIS oder Profilen einer FH vorkommen – auch frühere Mitarbeitende.</li></ul></section></div>`;
  const q = $('#ps-q'), fFH = $('#ps-fh'), fDep = $('#ps-dep'), fSrc = $('#ps-src');
  let unit = null, cur = fh && key ? `${fh}|${decodeURIComponent(key)}` : null;
  const fillDep = () => { const f = fFH.value, ds = new Map(); P.forEach((p) => { if ((!f || p.fh === f) && p.dep_id) ds.set(p.dep_id, (f ? '' : `${PFHN[p.fh] || p.fh} · `) + p.dep); });
    fDep.innerHTML = '<option value="">alle Departemente</option>' + [...ds].sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join(''); };
  const render = () => {
    const t = q.value.trim().toLowerCase(), f = fFH.value, d = fDep.value, s = fSrc.value;
    let r = P.filter((p) => (!f || p.fh === f) && (!d || p.dep_id === d) && (!s || (s === 'profil' ? p.prof : s === 'proj' ? p.n : p.nA))
      && (!unit || (p.fh === unit[0] && (unit[1] === 'inst' ? p.inst === unit[2] : p.cc === unit[2]))));
    if (t) r = r.filter((p) => p.s.includes(t));
    r.sort((a, b) => (b.prof - a.prof) || (b.n - a.n) || a.name.localeCompare(b.name));
    $('#ps-hits').innerHTML = `${fmt(r.length)} Personen${unit ? ` · Einheit «${esc(unit[2])}» <button class="ps-x" id="ps-ux">✕ Einheit</button>` : ''}${r.length > 300 ? ' · erste 300' : ''}`;
    $('#ps-ux')?.addEventListener('click', () => { unit = null; render(); });
    $('#ps-list').innerHTML = r.slice(0, 300).map((p) => `<button data-id="${esc(`${p.fh}|${p.k}`)}" aria-current="${cur === `${p.fh}|${p.k}`}">${esc(p.name)} <span class="muted small">· ${PFHN[p.fh] || p.fh}${p.prof ? ' ✓' : ''}</span><span class="sub">${esc([p.inst, p.cc].filter(Boolean).join(' · ') || p.dep || '')} · ${p.n} Projekt${p.n === 1 ? '' : 'e'}</span></button>`).join('');
  };
  const srcTag = (s, t) => (s ? `<span class="ps-src${s === 'profil' ? ' pr' : ''}" data-tip="${esc(t || '')}">${esc(PSRC[s] || s)}</span>` : '');
  const campusTag = (c) => { if (!c) return ''; if (c === 'profil') return srcTag('profil', 'PLZ und Ort im offiziellen Profil'); const [l, k] = c.split(':');
    return `<span class="ps-src" data-tip="${esc(`abgeleitet aus den Profilen der Personen derselben Einheit (${l})`)}">${k === 'mehrere' ? 'mehrere Campus' : 'abgeleitet'} · ${esc(l)}</span>`; };
  const show = async (id) => {
    cur = id; const [f, k] = [id.slice(0, id.indexOf('|')), id.slice(id.indexOf('|') + 1)];
    const p = P.find((x) => x.fh === f && x.k === k); if (!p) return;
    if (location.hash !== `#/personen/${f}/${encodeURIComponent(k)}`) { history.replaceState(null, '', `#/personen/${f}/${encodeURIComponent(k)}`); window.HKT?.person(); }
    document.querySelectorAll('#ps-list button').forEach((b) => b.setAttribute('aria-current', b.dataset.id === id));
    const card = $('#ps-card'); card.innerHTML = '<p class="muted">lädt …</p>';
    PXF[f] ??= await fetch(`data/personen/${f}.json`).then((r) => r.json());
    const x = PXF[f].p[k], PR = PXF[f].pr; if (!x) { card.innerHTML = '<p class="muted">Keine Angaben.</p>'; return; }
    card.innerHTML = pvCard(p, x, PR, f);
    const pr = $('.pv-pr', card);
    pr?.querySelectorAll('.pv-f button').forEach((b) => (b.onclick = () => { pr.querySelectorAll('.pv-f button').forEach((x) => x.classList.toggle('on', x === b)); pr.dataset.g = b.dataset.g; })); pvAg(pr);
  };
  // hover sync chart ↔ list
  $('#ps-card').addEventListener('mouseover', (e) => { const t = e.target.closest('[data-p]'); const c = $('#ps-card');
    c.querySelectorAll('.hl').forEach((x) => x.classList.remove('hl')); if (t) c.querySelectorAll(`.pv-sq[data-p="${t.dataset.p}"], .pv-l li[data-p="${t.dataset.p}"]`).forEach((x) => x.classList.add('hl')); });
  // unit card on hover, click: FH page or the unit opened in the tree below
  const ub = PUC();
  putLoad(); const unitCard = (f, lv, v) => puCard(P, f, lv, v);
  let uT = null;
  $('#ps-card').addEventListener('mouseover', (e) => { const b = e.target.closest('.pv-u'); if (!b || !cur) return; clearTimeout(uT);
    uT = setTimeout(() => { ub.innerHTML = unitCard(cur.slice(0, cur.indexOf('|')), b.dataset.lv, b.dataset.v); ub.hidden = false; const r = b.getBoundingClientRect();
      pucPos(ub, r); ub.classList.add('in'); }, 180); });
  $('#ps-card').addEventListener('mouseout', (e) => { const b = e.target.closest('.pv-u'); if (b && !b.contains(e.relatedTarget)) { clearTimeout(uT); ub.hidden = true; ub.classList.remove('in'); } });
  $('#ps-card').addEventListener('click', (e) => { const b = e.target.closest('.pv-u'); if (!b || !cur) return; ub.hidden = true; const f = cur.slice(0, cur.indexOf('|'));
    if (b.dataset.lv === 'fh') { fhDrawer(`org:${f}`, b); return; }
    unitDrawer(f, b.dataset.lv, b.dataset.v, b);
    const uFH_ = $('#ps-ufh'); if (uFH_.value !== f) { uFH_.value = f; uFH_.dispatchEvent(new Event('change')); }
    const tr = $('#ps-tree'); let el = null;
    if (b.dataset.lv === 'dep') el = [...tr.querySelectorAll(':scope > details > summary')].find((sm) => sm.querySelector('b')?.textContent === b.dataset.v);
    else el = [...tr.querySelectorAll(`a[data-u="${b.dataset.lv}"]`)].find((a) => a.dataset.v === b.dataset.v && (b.dataset.lv !== 'cc' || true))?.closest('summary, .ps-cc');
    if (!el) { $('#ps-einh').scrollIntoView({ behavior: 'smooth' }); return; }
    for (let d = el.parentElement; d && d !== tr; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
    tr.querySelectorAll('.ps-hl').forEach((x) => x.classList.remove('ps-hl')); el.classList.add('ps-hl');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  $('#ps-list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.id); });
  $('#ps-card').addEventListener('click', (e) => { const b = e.target.closest('button.ps-open'); if (!b || !cur) return; const f = cur.slice(0, cur.indexOf('|'));
    const PRf = PXF[f].pr, main_ = PRf[+b.dataset.p], alt = (b.dataset.alt || '').split(',').filter(Boolean).map((i) => PRf[+i]);
    // an FH page already shown in the app as its linked ARAMIS/SNF/EU project has no entry of its own → open that one
    openPersonProject(main_[2] === 'FH-Seite' && !main_[5] && alt.length ? alt[0] : main_, f, b.closest('tr, li')); });
  [q, fSrc].forEach((x) => x.addEventListener('input', render)); fFH.addEventListener('change', () => { fillDep(); render(); }); fDep.addEventListener('change', render);
  fillDep();
  if (cur) { const [f] = cur.split('|'); fFH.value = f; fillDep(); const p = P.find((x) => `${x.fh}|${x.k}` === cur); if (p) q.value = p.name; }
  render(); if (cur) show(cur);
  // units tree with campus mix
  const uFH = $('#ps-ufh'); if (cur) uFH.value = cur.split('|')[0];
  const PAL = ['#1f5fa8', '#c2410c', '#14683a', '#7c3aed', '#b45309', '#0e7490', '#be185d', '#4d7c0f', '#64748b'];
  const tree = () => {
    const f = uFH.value, ps = pxCur(P, f, P.filter((p) => p.fh === f)), camp = {};
    ps.forEach((p) => { if (p.campus && !/ %/.test(p.campus)) camp[p.campus] = (camp[p.campus] || 0) + 1; });
    const cs = Object.entries(camp).sort((a, b) => b[1] - a[1]).map((x) => x[0]), col = (c) => { const i = cs.indexOf(c); return i >= 0 && i < 8 ? PAL[i] : PAL[8]; };
    $('#ps-leg').innerHTML = `<span class="ps-curn">Zahlen: Personen ${esc(pxCurLb(P, f))}</span>` + (cs.length ? cs.slice(0, 8).map((c) => `<span><i style="background:${col(c)}"></i>${esc(c)}</span>`).join('') + (cs.length > 8 ? `<span><i style="background:${PAL[8]}"></i>weitere</span>` : '') + '<span><i style="background:#eef1f3"></i>Campus unbekannt</span>' : '<span>Für diese FH sind noch keine Profile mit Campus geladen.</span>');
    const bar = (arr) => { const n = arr.length, m = {}; arr.forEach((p) => { const c = p.campus && !/ %/.test(p.campus) ? p.campus : ''; m[c] = (m[c] || 0) + 1; });
      const parts = Object.entries(m).filter((x) => x[0]).sort((a, b) => b[1] - a[1]);
      return `<span class="ps-bar" data-tip="${esc(parts.map(([c, v]) => `${c}: ${v}`).join(' · ') + (m[''] ? ` · unbekannt: ${m['']}` : ''))}">${parts.map(([c, v]) => `<i style="width:${100 * v / n}%;background:${col(c)}"></i>`).join('')}</span>`; };
    const deps = {}; ps.forEach((p) => { const d = p.dep || '(Departement unbekannt)'; (deps[d] = deps[d] || []).push(p); });
    $('#ps-tree').innerHTML = Object.entries(deps).sort((a, b) => b[1].length - a[1].length).map(([d, arr]) => {
      const ins = {}; arr.forEach((p) => { const i = p.inst || '(Institut unbekannt)'; (ins[i] = ins[i] || []).push(p); });
      return `<details><summary><b>${esc(d)}</b><span class="cnt">${fmt(arr.length)}</span>${bar(arr)}</summary>${Object.entries(ins).sort((a, b) => b[1].length - a[1].length).map(([i, ia]) => {
        const ccs = {}; ia.forEach((p) => { if (p.cc) (ccs[p.cc] = ccs[p.cc] || []).push(p); });
        return `<details><summary><a href="#ps-such" data-u="inst" data-v="${esc(i)}">${esc(i)}</a><span class="cnt">${fmt(ia.length)}</span>${bar(ia)}</summary>${Object.entries(ccs).sort((a, b) => b[1].length - a[1].length).map(([c, ca]) => `<div class="ps-cc"><a href="#ps-such" data-u="cc" data-v="${esc(c)}">${esc(c)}</a><span class="cnt">${fmt(ca.length)}</span>${bar(ca)}</div>`).join('')}</details>`; }).join('')}</details>`; }).join('');
  };
  uFH.addEventListener('change', tree); tree();
  $('#ps-tree').addEventListener('click', (e) => { const a = e.target.closest('a[data-u]'); if (!a) return; e.preventDefault(); unit = [uFH.value, a.dataset.u, a.dataset.v]; fFH.value = ''; fillDep(); fDep.value = ''; q.value = ''; render(); $('#ps-such').scrollIntoView({ behavior: 'smooth' }); });
  // coverage
  const cov = fhs.map((f) => { const ps = P.filter((p) => p.fh === f); return [f, ps.length, ps.filter((p) => p.prof).length, ps.filter((p) => p.dep).length, ps.filter((p) => p.inst).length, ps.filter((p) => p.cc).length, ps.filter((p) => p.campus).length, ps.filter((p) => p.seit).length, ps.filter((p) => p.n).length, ps.filter((p) => p.nA).length]; });
  $('#ps-cov').innerHTML = `<div class="ps-tw"><table class="ps-t"><thead><tr><th>FH</th><th class="n">Personen</th><th class="n">mit Profil</th><th class="n">Departement</th><th class="n">Institut</th><th class="n">Kompetenzzentrum</th><th class="n">Campus</th><th class="n">seit</th><th class="n">mit Projekten</th><th class="n">mit ARAMIS</th></tr></thead><tbody>${cov.map((c) => `<tr><td>${PFHN[c[0]] || c[0]}</td><td class="n">${fmt(c[1])}</td>${c.slice(2).map((v) => `<td class="n">${fmt(v)} <span class="muted small">${pct(v, c[1])}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ---------- Strategien (UC-HL-03): what Bund, cantons and FH want – and what became of it. Data: data/strategien.json (manual analysis, quote + page per item)
let STR = null, PLOTLY = null;
// Plotly (MIT, js/vendor) is loaded only where an interactive chart needs it
const loadPlotly = () => PLOTLY || (PLOTLY = new Promise((res, rej) => { if (window.Plotly) return res(window.Plotly);
  const s = document.createElement('script'); s.src = 'js/vendor/plotly-3.4.0.min.js'; s.onload = () => res(window.Plotly); s.onerror = () => { PLOTLY = null; rej(new Error('plotly')); }; document.head.appendChild(s); }));
const SE_COL = { Bund: '#0b3a6e', Kanton: '#d9822b', FH: '#1f5fa8' };
const BEW = [['erreicht', '#2f8a57', '✓'], ['teilweise', '#d9a21b', '◐'], ['nicht erreicht', '#b5341c', '✕'], ['nicht beurteilbar', '#8b97a1', '?']];
const SR_LAB = { studierende_fh: 'FH-Studierende (Bachelor und Master)', eintritte_fh: 'FH-Eintritte (Bachelor)', abschluesse_ba_fh: 'FH-Bachelorabschlüsse', abschluesse_ma_fh: 'FH-Masterabschlüsse',
  studierende_uh: 'UH-Studierende (Bachelor und Master)', eintritte_uh: 'UH-Eintritte', abschluesse_ba_uh: 'UH-Bachelorabschlüsse', abschluesse_ma_uh: 'UH-Masterabschlüsse',
  maturitaeten_bm: 'Berufsmaturitäten', maturitaeten_gym: 'Gymnasiale Maturitäten', maturitaeten_fm: 'Fachmaturitäten' };
const SR_FB = { eintritte_fh: 'Eintritte', studierende_fh_ba: 'Studierende', abschluesse_ba_fh: 'Bachelor-Abschlüsse' };
const FBS = { 'angewandte-linguistik': 'Linguistik', 'angewandte-psychologie': 'Psychologie', 'architektur-bau-planung': 'Architektur, Bau', 'chemie-life-sciences': 'Chemie, Life Sc.', design: 'Design', gesundheit: 'Gesundheit', 'land-forstwirtschaft': 'Land-, Forstw.', 'musik-theater-kuenste': 'Musik, Künste', 'soziale-arbeit': 'Soziale Arbeit', sport: 'Sport', 'technik-it': 'Technik, IT', 'wirtschaft-dienstleistungen': 'Wirtschaft' };
const FHP = { bfh: 'BFH', fhnw: 'FHNW', fho: 'FHO (heute OST + FHGR)', hslu: 'HSLU (damals FHZ)', hesso: 'HES-SO', supsi: 'SUPSI', zfh: 'ZFH (ZHAW, ZHdK, HWZ)' };
const srLab = (r) => { if (SR_LAB[r]) return SR_LAB[r];
  const f = String(r).match(/^fhs_([a-z]+)(?:_(.+))?$/);
  if (f) return `${FHP[f[1]] || f[1]}: Studierende Bachelor/Diplom${f[2] ? ` · ${(META.themen.find((t) => t.id === f[2]) || { label: f[2] }).label}` : ''}`; const m = String(r).match(/^(eintritte_fh|studierende_fh_ba|abschluesse_ba_fh)_(.+)$/);
  return m ? `${(META.themen.find((t) => t.id === m[2]) || { label: m[2] }).label}: FH-${SR_FB[m[1]]} (Bachelor)` : r; };
const fhRoot = (f) => (f ? f.split(':').slice(0, 2).join(':') : null);
async function pageStrategies(sel) {
  if (!STR) { try { STR = await fetch('data/strategien.json').then((r) => r.json()); } catch (e) { return notFound(); } }
  const S = STR, D = Object.fromEntries(S.docs.map((d) => [d.id, d]));
  const FHS = [...new Set(S.docs.filter((d) => d.fh).map((d) => fhRoot(d.fh)))].filter((f) => orgById(f))
    .sort((a, b) => S.docs.filter((d) => fhRoot(d.fh) === b).length - S.docs.filter((d) => fhRoot(d.fh) === a).length);
  const fh = sel && FHS.includes(`org:${sel}`) ? `org:${sel}` : '';
  const kurz = (f) => orgById(f)?.kurz || (f || '').replace('org:', '').toUpperCase();
  const inSel = (f) => !fh || fhRoot(f) === fh;
  const SRC = 'Quelle: eigene Auswertung der veröffentlichten Dokumente von Bund, swissuniversities, Kantonen und Fachhochschulen (Zitat und Fundstelle je Eintrag)';
  // headline numbers
  const qz = (lv) => { const ds = S.docs.filter((d) => d.ebene === lv && !d.nicht_oeffentlich), z = ds.reduce((a, d) => a + (d.form.anzahl_ziele || 0), 0), q = ds.reduce((a, d) => a + (d.form.anzahl_quantifizierte_ziele || 0), 0); return [q, z]; };
  const nb = (lv) => S.bt.filter((b) => !lv || b.ebene === lv);
  const reached = (arr) => arr.filter((b) => b.bewertung === 'erreicht').length, judged = (arr) => arr.filter((b) => b.bewertung !== 'nicht beurteilbar').length;
  const g = S.prog?.grp?.studierende_fh?.['5–9'];
  main.innerHTML = band('<a href="#/">Start</a> › Strategien', 'Strategien', 'Was wollen Bund, Kantone und Fachhochschulen – und was wird daraus?',
    `Bund, Kantone und Fachhochschulen schreiben Strategien, Leistungsaufträge und Ziele. Hier stehen sie nebeneinander: wer wen steuert, welche Ziele eine Zahl haben, was aus den Zielen früherer Perioden wurde und wie gut die BFS-Szenarien die Zahl der Studierenden vorausgesagt haben. Jeder Eintrag nennt Dokument und Fundstelle. Stand der Auswertung ${esc(S.stand.split('-').reverse().join('.'))}.`)
    + `<div class="wrap page st">
    <div class="ps-tiles">${[
      [fmt(S.docs.length), 'Dokumente ausgewertet', `${S.docs.filter((d) => d.nicht_oeffentlich).length} davon nicht öffentlich`],
      [pct(qz('FH')[0] / Math.max(1, qz('FH')[1]), 0), 'der FH-Ziele mit Zahl', `Kantone ${pct(qz('Kanton')[0] / Math.max(1, qz('Kanton')[1]), 0)} · Bund ${pct(qz('Bund')[0] / Math.max(1, qz('Bund')[1]), 0)}`],
      [fmt(S.bt.length), 'frühere Ziele geprüft', `${reached(S.bt)} erreicht, ${S.bt.filter((b) => b.bewertung === 'nicht erreicht').length} verfehlt`],
      [pct(reached(nb()) / Math.max(1, judged(nb())), 0), 'erreicht', 'von den beurteilbaren Zielen'],
      [g ? `${g[0] > 0 ? '+' : '−'}${fmt(Math.abs(g[0]) * 100, 1)} %` : '–', 'BFS-Prognose FH-Studierende', 'mittlere Abweichung nach 5–9 Jahren'],
      [S.prog ? fmt(S.prog.vintages.length) : '–', 'BFS-Szenario-Ausgaben', S.prog ? `${S.prog.vintages[0]}–${S.prog.vintages.at(-1)} gegen das Ist` : '']]
      .map(([a, b, c]) => `<div><b>${a}</b><span>${b}</span>${c ? `<small>${c}</small>` : ''}</div>`).join('')}</div>
    <div class="st-beob">${(S.beob || []).map((b, k) => `<div class="st-b" style="--c:${b.farbe || '#1f5fa8'}"><span class="st-bn">${k + 1}</span><b>${esc(b.titel)}</b><p>${esc(b.text)}</p></div>`).join('')}</div>
    <div class="st-fh" role="group" aria-label="Fachhochschule wählen"><span class="muted small">Blick auf</span>
      <a class="st-chip ${fh ? '' : 'on'}" href="#/strategien">alle</a>${FHS.map((f) => `<a class="st-chip ${f === fh ? 'on' : ''}" href="#/strategien/${f.replace('org:', '')}">${esc(kurz(f))}</a>`).join('')}</div>
    <div id="st-kas"></div><div id="st-zahl"></div><div id="st-bt"></div><div class="sp-sec" id="st-progsec"></div><div class="grid2 st-g2"><div id="st-pov"></div><div id="st-prog"></div></div><div class="grid2 st-g2"><div id="st-pfb"></div><div id="st-pfh"></div></div><div id="st-docs"></div></div>`;

  // ① cascade Bund → Kanton → FH
  const docCard = (d) => { const f = d.form || {}, z = f.anzahl_ziele || 0, q = f.anzahl_quantifizierte_ziele || 0, np = d.nicht_oeffentlich;
    return `<div class="st-d ${np ? 'np' : ''}" style="--c:${SE_COL[d.ebene] || '#5b6872'}">
      <div class="st-dt">${np ? esc(d.titel) : `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.titel)} ↗</a>`}</div>
      <div class="st-dm">${esc(d.akteur || '')}${d.periode ? ` · ${esc(d.periode)}` : ''}${f.umfang_seiten ? ` · ${fmt(f.umfang_seiten)} S.` : ''}</div>
      ${np ? `<div class="st-np" data-tip="${esc(esc(d.nicht_oeffentlich))}">Text nicht öffentlich</div>` : z ? `<div class="st-q" data-tip="${esc(`${q} von ${z} Zielen mit Zahl (K-STR-01)`)}"><u><i style="width:${(100 * q / z).toFixed(0)}%"></i></u><span>${q} / ${z} Ziele mit Zahl</span></div>` : ''}
    </div>`; };
  card($('#st-kas'), { title: fh ? `Wer steuert ${kurz(fh)}?` : 'Wer steuert wen?', sub: 'Von links nach rechts: Bund und swissuniversities → Trägerkantone → Fachhochschule. Balken = Anteil der Ziele mit Zahl. Klick auf den Titel öffnet das Dokument.',
    kz: ['K-STR-01'], src: ['strategien'], srcline: SRC,
    draw: (el) => {
      const col = (lv) => S.docs.filter((d) => d.ebene === lv && (lv === 'Bund' || inSel(d.fh))).sort((a, b) => String(b.periode).localeCompare(String(a.periode)));
      const posi = S.pos.filter((p) => inSel(p.fh));
      el.innerHTML = `<div class="st-kas">${['Bund', 'Kanton', 'FH'].map((lv, k) => `<div class="st-col"><h3 style="--c:${SE_COL[lv]}">${['Bund und swissuniversities', 'Kantone', 'Fachhochschule'][k]} <span class="muted">${col(lv).length}</span></h3>
        <div class="st-ds">${col(lv).slice(0, fh || lv === 'Bund' ? 99 : 8).map(docCard).join('')}${!fh && lv !== 'Bund' && col(lv).length > 8 ? `<p class="muted small">… und ${col(lv).length - 8} weitere – Hochschule oben wählen</p>` : ''}</div></div>`).join('<div class="st-arr" aria-hidden="true">→</div>')}</div>
        ${posi.length ? `<h3 class="st-h3">Positionierung in eigenen Worten</h3><div class="st-pos">${posi.slice(0, fh ? 9 : 4).map((p) => `<div><b>${esc(kurz(fhRoot(p.fh)))}</b> <q>${esc(p.claim)}</q>${(p.schwerpunkte || []).length ? `<div class="st-tags">${p.schwerpunkte.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}<small class="muted">${esc(p.fundstelle || '')}</small></div>`).join('')}</div>` : ''}`;
    } });

  // ② goals with a number
  const ZQ = S.comps.filter((c) => c[6] === 'Kennzahl/Ziel mit Zahl' && D[c[0]] && (D[c[0]].ebene === 'Bund' ? !fh : inSel(D[c[0]].fh)));
  card($('#st-zahl'), { title: 'Welche Ziele eine Zahl haben', sub: `${fmt(ZQ.length)} Ziele mit Sollwert, Quote oder Betrag${fh ? ` für ${esc(kurz(fh))}` : ''}. Zahlen stehen vor allem in den Leistungsaufträgen der Kantone, kaum in den Strategien der FH. Fahren Sie über ein Ziel für das Zitat.`,
    kz: ['K-STR-01'], src: ['strategien'], srcline: SRC,
    table: () => tableHtml(['Ebene', 'Ziel', 'Zahl', 'Zieljahr', 'Dokument', 'Fundstelle'], ZQ.map((c) => [D[c[0]].ebene, c[1], c[7] == null ? '' : `${c[7]} ${c[8] || ''}`, c[9] || '', D[c[0]].titel, c[3] || ''])),
    draw: (el) => {
      let lv = '', all = false;
      const paint = () => { const R = ZQ.filter((c) => !lv || D[c[0]].ebene === lv), show = all ? R : R.slice(0, 14);
        el.innerHTML = `<div class="st-seg">${[['', 'alle'], ['Bund', 'Bund'], ['Kanton', 'Kantone'], ['FH', 'FH']].map(([v, l]) => `<button type="button" data-v="${v}" class="${v === lv ? 'on' : ''}">${l} <span>${ZQ.filter((c) => !v || D[c[0]].ebene === v).length}</span></button>`).join('')}</div>
        <ul class="st-zl">${show.map((c) => { const d = D[c[0]]; return `<li data-tip="${esc(`<b>${esc(d.titel)}</b><br>«${esc(c[2] || '')}»<br><span class='muted'>${esc(c[3] || '')}</span>`)}">
          <span class="st-lv" style="--c:${SE_COL[d.ebene]}">${esc(d.ebene === 'FH' || d.ebene === 'Kanton' ? kurz(fhRoot(d.fh)) : 'Bund')}</span>
          <span class="st-zt">${esc(c[1])}</span><b class="st-zv">${c[7] == null ? '' : esc(`${typeof c[7] === 'number' ? fmt(c[7], c[7] % 1 ? 1 : 0) : c[7]}${c[8] ? ` ${c[8]}` : ''}`)}</b><span class="muted st-zy">${c[9] ? esc(c[9]) : ''}</span>
          <span class="muted st-zd">${esc(d.ebene === 'Kanton' ? 'Leistungsauftrag/Kanton' : d.ebene === 'FH' ? 'Strategie FH' : d.akteur || '')} · ${esc(d.periode || '')}</span></li>`; }).join('')}</ul>
        ${R.length > 14 ? `<button type="button" class="st-more">${all ? 'weniger zeigen' : `alle ${R.length} zeigen`}</button>` : ''}`;
        el.querySelectorAll('.st-seg button').forEach((b) => (b.onclick = () => { lv = b.dataset.v; all = false; paint(); }));
        const m = $('.st-more', el); if (m) m.onclick = () => { all = !all; paint(); }; };
      paint();
    } });

  // ③ backtest of earlier goals
  const BT = S.bt.filter((b) => (b.ebene === 'Bund' ? !fh : inSel(b.fh)));
  card($('#st-bt'), { title: 'Was aus den Zielen früherer Perioden wurde', sub: 'Ziele abgeschlossener Perioden, geprüft am Bericht des Akteurs oder an öffentlichen Zahlen. Jede Bewertung nennt ihren Beleg.',
    kz: ['K-STR-02'], src: ['strategien'], srcline: SRC,
    table: () => tableHtml(['Ebene', 'FH', 'Periode', 'Ziel', 'Bewertung', 'Ergebnis laut Quelle', 'Beleg'], BT.map((b) => [b.ebene, b.fh ? kurz(fhRoot(b.fh)) : '', b.periode || '', b.ziel || '', b.bewertung || '', b.ergebnis_laut_quelle || '', b.beleg || ''])),
    draw: (el) => {
      let f = '';
      const bar = (arr, lab) => { const n = arr.length || 1; return `<div class="st-bar"><span class="st-bl">${lab} <span class="muted">${arr.length}</span></span><div class="st-bs">${BEW.map(([k, c]) => { const v = arr.filter((b) => b.bewertung === k).length; return v ? `<i style="flex:${v};background:${c}" data-tip="${esc(`${lab}: ${v} ${k}`)}">${v / n >= 0.09 ? v : ''}</i>` : ''; }).join('')}</div></div>`; };
      const paint = () => { const R = BT.filter((b) => !f || b.bewertung === f);
        el.innerHTML = `<div class="st-bars">${(fh ? [['FH', 'Fachhochschule'], ['Kanton', 'Kantone']] : [['Bund', 'Bund'], ['Kanton', 'Kantone'], ['FH', 'Fachhochschulen']]).map(([lv, l]) => bar(BT.filter((b) => b.ebene === lv), l)).join('')}</div>
        <div class="st-leg">${BEW.map(([k, c, ic]) => `<button type="button" data-v="${k}" class="${f === k ? 'on' : ''}"><i style="background:${c}">${ic}</i>${k} <span class="muted">${BT.filter((b) => b.bewertung === k).length}</span></button>`).join('')}${f ? '<button type="button" data-v="">alle zeigen</button>' : ''}</div>
        <ul class="st-btl">${R.map((b) => { const [, c, ic] = BEW.find((x) => x[0] === b.bewertung) || BEW[3]; return `<li><span class="st-bw" style="--c:${c}" title="${esc(b.bewertung)}">${ic}</span>
          <div><b>${esc(b.ziel || '')}</b> <span class="muted small">${esc(b.ebene === 'Bund' ? 'Bund' : kurz(fhRoot(b.fh)))} · ${esc(b.periode || '')}</span>
          <p>${esc(b.ergebnis_laut_quelle || '')}</p><small class="muted">${esc(b.bewertung || '')} · Beleg: ${b.beleg_url ? `<a href="${esc(b.beleg_url)}" target="_blank" rel="noopener">${esc(b.beleg || 'Quelle')} ↗</a>` : esc(b.beleg || '–')}</small></div></li>`; }).join('') || '<li class="muted">Keine geprüften Ziele für diese Auswahl.</li>'}</ul>`;
        el.querySelectorAll('.st-leg button').forEach((b) => (b.onclick = () => { f = f === b.dataset.v ? '' : b.dataset.v; paint(); })); };
      paint();
    } });

  // ④ BFS scenarios vs actual (Plotly, loaded on this page only). Row 1: overview table (= picker) | swarm of editions vs actual
  // with horizon strip; row 2: by Fachbereich | by FH. One selection drives the swarm.
  const P = S.prog;
  if (P) {
    const IC = {  // small line icons (currentColor)
      FH: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"/></svg>',
      UH: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M3 21h18M4 10h16M12 3 3 8h18zM6 10v9M10 10v9M14 10v9M18 10v9"/></svg>',
      Matura: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="m2 9 10-5 10 5-10 5zM6 11v5c2 2 10 2 12 0v-5M22 9v6"/></svg>',
      FB: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>',
      ORG: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
      UP: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
      DOWN: '<svg viewBox="0 0 24 24" class="sp-ic"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
      TARGET: '<svg viewBox="0 0 24 24" class="sp-ic"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>' };
    const GR = [['FH', 'Fachhochschulen', [['studierende_fh', 'Studierende'], ['eintritte_fh', 'Eintritte'], ['abschluesse_ba_fh', 'Bachelor-Abschlüsse'], ['abschluesse_ma_fh', 'Master-Abschlüsse']]],
      ['UH', 'Universitäre Hochschulen', [['studierende_uh', 'Studierende'], ['eintritte_uh', 'Eintritte'], ['abschluesse_ba_uh', 'Bachelor-Abschlüsse'], ['abschluesse_ma_uh', 'Master-Abschlüsse']]],
      ['Matura', 'Maturitäten', [['maturitaeten_gym', 'Gymnasiale'], ['maturitaeten_bm', 'Berufsmaturität'], ['maturitaeten_fm', 'Fachmaturität']]]]
      .map(([k, g, xs]) => [k, g, xs.filter(([r]) => P.reihen.includes(r) && P.linien.some((x) => x[0] === r))]).filter(([, , xs]) => xs.length);
    const H = ['0–1', '2–4', '5–9'];
    const sgn = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v) * 100, d)} %`;
    // diverging: orange = scenario below the actual value (growth underestimated), teal = above; grey near 0 (no good/bad colours)
    const UNDER = '#c4631b', OVER = '#1d7f8c', MID = '#eef1f4';
    const mix = (a, b, t) => { const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const A = h(a), B = h(b);
      return `rgb(${A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',')})`; };
    const cellCol = (v, lim = 0.2) => (v == null ? '#fff' : mix(MID, v < 0 ? UNDER : OVER, Math.min(1, Math.abs(v) / lim)));
    const ink = (v, lim = 0.2) => (v != null && Math.abs(v) / lim > 0.55 ? '#fff' : '#1b2a3a');
    const ecol = (v) => (v == null ? '#8b97a1' : v < -0.03 ? UNDER : v > 0.03 ? OVER : '#5b6872');
    const font = () => ({ family: getComputedStyle(document.body).fontFamily, size: 12, color: '#3d4b57' });
    const base = () => ({ paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: font(), separators: ".'", hoverlabel: { bgcolor: '#fff', bordercolor: '#d5dde4', font: { ...font(), color: '#1b2a3a' } } });
    const cfg = { displayModeBar: false, responsive: true };
    const SRC2 = 'Quelle: BFS, Szenarien für das Bildungssystem und für die Hochschulen (Ausgaben 2015–2026 aus den Tabellen, 2002–2014 aus den PDF-Publikationen); Ist aus den Vergangenheitsspalten derselben Tabellen';
    const SRCFH = 'Quelle: BFS, Szenarien 2015–2024, 2016–2025 und 2018–2027 für die Hochschulen, Tabellen je FH (Referenzszenario); Ist: BFS SHIS, Studierende Diplom + Bachelor, summiert auf die damaligen FH (FHO = OST + FHGR, ZFH = ZHAW + ZHdK + HWZ)';
    const FBK = [['eintritte_fh', 'Eintritte'], ['studierende_fh_ba', 'Studierende'], ['abschluesse_ba_fh', 'Abschlüsse']];
    const thLab = (id) => (META.themen.find((t) => t.id === id) || { label: id }).label;
    // what a series is, as a breadcrumb: [icon, level 1, level 2, …]
    const crumbs = (r) => {
      for (const [k, g, xs] of GR) { const x = xs.find(([q]) => q === r); if (x) return { ic: IC[k], parts: [g, x[1]] }; }
      let m = String(r).match(/^(eintritte_fh|studierende_fh_ba|abschluesse_ba_fh)_(.+)$/);
      if (m) return { ic: IC.FB, parts: ['Fachhochschulen', thLab(m[2]), `${FBK.find((x) => x[0] === m[1])[1]} (Bachelor)`] };
      m = String(r).match(/^fhs_([a-z]+)(?:_(.+))?$/);
      if (m) return { ic: IC.ORG, parts: [FHP[m[1]] || m[1], ...(m[2] ? [thLab(m[2])] : []), 'Studierende (Bachelor/Diplom)'] };
      return { ic: '', parts: [r] };
    };
    const crumbHtml = (r) => { const c = crumbs(r); return `<span class="sp-cr">${c.ic}${c.parts.map((x, i) => `<span${i === c.parts.length - 1 ? ' class="on"' : ''}>${esc(x)}</span>`).join('<i>›</i>')}</span>`; };
    const cells = (r, lim) => H.map((h) => { const g = P.grp[r]?.[h]; const v = g ? g[0] : null;
      return `<td class="sp-c" style="background:${cellCol(v, lim)};color:${ink(v, lim)}" data-tip="${esc(g ? `nach ${h} Jahren: ${sgn(v)} im Mittel · Ø Betrag ${fmt(g[1] * 100, 1)} % · ${g[2]} Vergleiche` : 'keine Vergleiche')}">${v == null ? '–' : sgn(v, Math.abs(v) < 0.1 ? 1 : 0)}</td>`; }).join('');
    const legend = `<p class="sp-lg"><span><i style="background:${UNDER}"></i>${IC.DOWN}unterschätzt</span><span><i style="background:${MID}"></i>±0</span><span><i style="background:${OVER}"></i>${IC.UP}überschätzt</span><span class="muted">Prognose − Ist, in % des Ist</span></p>`;
    let sel = 'studierende_fh';
    const listeners = [];
    const select = (r, scroll) => { sel = r; listeners.forEach((f) => f(r)); if (scroll) $('#st-prog').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    const mark = (root) => root.querySelectorAll('tr[data-r]').forEach((tr) => tr.classList.toggle('on', tr.dataset.r === sel));

    // section intro: what the four cards show
    $('#st-progsec').innerHTML = `<h3>${IC.TARGET} BFS-Prognosen im Rückblick</h3><p class="muted">Das BFS schätzt alle zwei Jahre, wie sich Studierende, Eintritte, Abschlüsse und Maturitäten entwickeln. Hier: wie weit das Referenzszenario neben dem lag, was später eintrat – nach 0–1, 2–4 und 5–9 Jahren. Eine Zeile anklicken zeigt ihre Prognose-Linien.</p>`;

    // A · overview table (= picker)
    card($('#st-pov'), { title: 'Treffsicherheit auf einen Blick', sub: 'Mittlere Abweichung je Kennzahl und Prognosehorizont.',
      kz: ['K-STR-03'], src: ['strategien'], srcline: SRC2,
      table: () => tableHtml(['Kennzahl', 'nach 0–1 J.', 'nach 2–4 J.', 'nach 5–9 J.', 'Vergleiche'], GR.flatMap(([k, g, xs]) => xs.map(([r, l]) => [`${g} · ${l}`, ...H.map((h) => (P.grp[r]?.[h] ? sgn(P.grp[r][h][0]) : '–')), H.reduce((a, h) => a + (P.grp[r]?.[h]?.[2] || 0), 0)]))),
      draw: (el) => {
        const all = GR.flatMap(([k, g, xs]) => xs.map(([r, l]) => ({ r, l, k, g }))).filter((a) => P.grp[a.r]?.['5–9']).map((a) => ({ ...a, v: P.grp[a.r]['5–9'][1] })).sort((a, b) => a.v - b.v);
        el.innerHTML = `${all.length ? `<div class="sp-best"><div>${IC.TARGET}<span>am genausten</span><b>${esc(all[0].k)} · ${esc(all[0].l)}</b><small>Ø ${fmt(all[0].v * 100, 1)} % daneben nach 5–9 J.</small></div>
          <div>${IC.DOWN}<span>am weitesten daneben</span><b>${esc(all.at(-1).k)} · ${esc(all.at(-1).l)}</b><small>Ø ${fmt(all.at(-1).v * 100, 1)} % daneben nach 5–9 J.</small></div></div>` : ''}
          <table class="sp-tab"><thead><tr><th></th>${H.map((h) => `<th>nach ${h} J.</th>`).join('')}</tr></thead><tbody>${GR.map(([k, g, xs]) => `<tr class="sp-gh"><th colspan="4">${IC[k]}${esc(g)}</th></tr>${xs.map(([r, l]) => `<tr data-r="${r}" tabindex="0"><th>${esc(l)}</th>${cells(r)}</tr>`).join('')}`).join('')}</tbody></table>${legend}`;
        el.querySelectorAll('tr[data-r]').forEach((tr) => { tr.onclick = () => select(tr.dataset.r); tr.onkeydown = (e) => { if (e.key === 'Enter') select(tr.dataset.r); }; });
        listeners.push(() => mark(el)); mark(el);
      } });

    // B · swarm of editions vs actual for the selection, with horizon strip (replaces the separate horizon card)
    card($('#st-prog'), { title: 'Prognose-Ausgaben gegen das Ist', sub: 'Jede blaue Linie ist eine BFS-Ausgabe (Punkt = ihr erstes Prognosejahr, je dunkler, desto neuer); schwarz das tatsächliche Ist.',
      kz: ['K-STR-03'], src: ['strategien'], srcline: SRC2,
      draw: (el) => {
        el.innerHTML = '<p class="sp-sel"></p><div class="sp-main" aria-label="BFS-Szenarien und Ist"></div><div class="sp-hz"></div><p class="sp-bd2 muted small"></p>';
        const main0 = $('.sp-main', el);
        const paint = async (r) => {
          $('.sp-sel', el).innerHTML = crumbHtml(r);
          const gg = P.grp[r] || {};
          $('.sp-hz', el).innerHTML = H.map((h) => { const g = gg[h]; const v = g ? g[0] : null; const w = v == null ? 0 : Math.min(50, Math.abs(v) * 250);
            return `<div class="sp-hzc" data-tip="${esc(g ? `Ø Betrag ${fmt(g[1] * 100, 1)} % · ${g[2]} Vergleiche` : '')}"><span>nach ${h} J.</span><b style="color:${ecol(v)}">${v == null ? '–' : `${v < -0.005 ? IC.DOWN : v > 0.005 ? IC.UP : ''}${sgn(v)}`}</b><i class="sp-hzb"><em style="${v < 0 ? `right:50%` : `left:50%`};width:${w}%;background:${ecol(v)}"></em></i></div>`; }).join('');
          const bd = P.band[r];
          $('.sp-bd2', el).innerHTML = bd ? `${IC.UP} In <b>${bd[1]} von ${bd[0]}</b> Vergleichen lag das Ist sogar über dem Szenario «hoch»${bd[2] ? `, ${bd[2]}-mal unter «tief»` : ''}.` : '';
          let Pl; try { Pl = await loadPlotly(); } catch (e) { main0.innerHTML = '<p class="muted">Diagramm konnte nicht geladen werden.</p>'; return; }
          const L = P.linien.filter((x) => x[0] === r).sort((a, b) => a[1] - b[1]); if (!L.length) { main0.innerHTML = '<p class="muted">Keine Prognosen für diese Auswahl.</p>'; return; }
          const vy0 = Math.min(...L.map((x) => x[1])) - 2;
          const I = (P.ist.find((x) => x[0] === r) || [, []])[1].filter((p) => p[0] >= vy0), B = (P.band26.find((x) => x[0] === r) || [, []])[1];
          const ist = Object.fromEntries(I.map((p) => [p[0], p[1]])), n = L.length;
          const vc = (k) => `hsl(212, ${40 + 30 * k / Math.max(1, n - 1)}%, ${74 - 44 * k / Math.max(1, n - 1)}%)`;
          const tr = [];
          if (B.length) {
            tr.push({ x: B.map((p) => p[0]), y: B.map((p) => p[1]), mode: 'lines', line: { width: 0 }, hoverinfo: 'skip', showlegend: false });
            tr.push({ x: B.map((p) => p[0]), y: B.map((p) => p[2]), mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(31,95,168,.09)', hoverinfo: 'skip', name: 'Band' });
          }
          L.forEach((x, k) => { const pts = x[2];
            tr.push({ x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), mode: 'lines+markers', name: `Ausgabe ${x[1]}`,
              line: { color: vc(k), width: 1.8, shape: 'spline', smoothing: 0.4 },
              marker: { size: pts.map((_, i) => (i === 0 ? 10 : 0)), color: vc(k), line: { color: '#fff', width: 2 } },
              customdata: pts.map((p) => [x[1], ist[p[0]] == null ? '–' : fmt(ist[p[0]]), ist[p[0]] == null ? '' : `Abweichung ${sgn(p[1] / ist[p[0]] - 1)}`]),
              hovertemplate: '<b>Ausgabe %{customdata[0]}</b> · %{x}<br>Prognose %{y:,.0f}<br>Ist %{customdata[1]} · %{customdata[2]}<extra></extra>' }); });
          tr.push({ x: I.map((p) => p[0]), y: I.map((p) => p[1]), mode: 'lines+markers', name: 'Ist', line: { color: '#1b2a3a', width: 3 }, marker: { size: 5, color: '#1b2a3a' }, hovertemplate: '<b>Ist</b> %{x}: %{y:,.0f}<extra></extra>' });
          const last = I.at(-1), fo = font();
          await Pl.react(main0, tr, { ...base(), height: 330, margin: { l: 56, r: 10, t: 8, b: 30 }, showlegend: false, hovermode: 'closest',
            xaxis: { showgrid: false, zeroline: false, tickformat: 'd', dtick: 5, ticks: 'outside', ticklen: 4, tickcolor: '#c9d2da', linecolor: '#c9d2da' },
            yaxis: { gridcolor: '#eef1f4', zeroline: false, tickformat: ',d' },
            annotations: last ? [{ x: last[0], y: last[1], text: `<b>Ist ${fmt(last[1])}</b>`, showarrow: false, xanchor: 'right', yanchor: 'bottom', yshift: 8, font: { ...fo, color: '#1b2a3a', size: 12 } }] : [] }, cfg);
          main0.removeAllListeners?.('plotly_hover'); main0.removeAllListeners?.('plotly_unhover');
          const off = B.length ? 2 : 0;
          main0.on('plotly_hover', (ev) => { const c = ev.points[0].curveNumber - off; if (c < 0 || c >= n) return;
            Pl.restyle(main0, { 'line.width': L.map((_, k) => (k === c ? 3.4 : 1.4)), opacity: L.map((_, k) => (k === c ? 1 : 0.35)) }, L.map((_, k) => k + off)); });
          main0.on('plotly_unhover', () => Pl.restyle(main0, { 'line.width': 1.8, opacity: 1 }, L.map((_, k) => k + off)));
        };
        listeners.push(paint);
      } });

    // C · by Fachbereich (FH Bachelor), sorted by the 5–9-year deviation
    const fbRows = (k) => META.themen.filter((t) => P.grp[`${k}_${t.id}`]).map((t) => ({ r: `${k}_${t.id}`, id: t.id, l: t.label }));
    if (fbRows('eintritte_fh').length) card($('#st-pfb'), { title: 'Nach Fachbereich', sub: 'Fachhochschulen, Bachelor, Ausgaben ab 2015 – sortiert nach der Abweichung nach 5–9 Jahren.',
      kz: ['K-STR-03'], src: ['strategien'], srcline: SRC2,
      table: () => tableHtml(['Fachbereich', 'Kennzahl', 'nach 0–1 J.', 'nach 2–4 J.', 'nach 5–9 J.'], FBK.flatMap(([k, kl]) => fbRows(k).map((a) => [a.l, kl, ...H.map((h) => (P.grp[a.r]?.[h] ? sgn(P.grp[a.r][h][0]) : '–'))]))),
      draw: (el) => {
        let k = 'eintritte_fh';
        const paint = () => {
          const rows = fbRows(k).sort((a, b) => (P.grp[a.r]?.['5–9']?.[0] ?? 0) - (P.grp[b.r]?.['5–9']?.[0] ?? 0));
          el.innerHTML = `<div class="st-seg sp-fbk">${FBK.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            <table class="sp-tab"><thead><tr><th></th>${H.map((h) => `<th>nach ${h} J.</th>`).join('')}</tr></thead><tbody>${rows.map((a) => `<tr data-r="${a.r}" tabindex="0"><th>${IC.FB}${esc(FBS[a.id] || a.l)}</th>${cells(a.r, 0.4)}</tr>`).join('')}</tbody></table>${legend}`;
          el.querySelectorAll('.sp-fbk button').forEach((b) => (b.onclick = () => { k = b.dataset.v; paint(); }));
          el.querySelectorAll('tr[data-r]').forEach((tr) => { tr.onclick = () => select(tr.dataset.r, true); tr.onkeydown = (e) => { if (e.key === 'Enter') select(tr.dataset.r, true); }; });
          mark(el);
        };
        listeners.push(() => mark(el)); paint();
      } });

    // D · by FH (editions 2015/2016/2018): FH × horizon; a click opens its Fachbereiche (5–9 years) inline
    const fhKeys = Object.keys(FHP).filter((f) => P.grp[`fhs_${f}`]);
    if (fhKeys.length) card($('#st-pfh'), { title: 'Nach Fachhochschule', sub: 'Studierende Bachelor/Diplom, Ausgaben 2015, 2016 und 2018 (nur diese haben Tabellen je FH), FH in den Grenzen von damals. Klick öffnet die Fachbereiche.',
      kz: ['K-STR-03'], src: ['strategien'], srcline: SRCFH,
      table: () => tableHtml(['FH', 'nach 0–1 J.', 'nach 2–4 J.', 'nach 5–9 J.'], fhKeys.map((f) => [FHP[f], ...H.map((h) => (P.grp[`fhs_${f}`]?.[h] ? sgn(P.grp[`fhs_${f}`][h][0]) : '–'))])),
      draw: (el) => {
        let open = null;
        const paint = () => {
          const fk = [...fhKeys].sort((a, b) => (P.grp[`fhs_${a}`]['5–9']?.[0] ?? 0) - (P.grp[`fhs_${b}`]['5–9']?.[0] ?? 0));
          el.innerHTML = `<table class="sp-tab"><thead><tr><th></th>${H.map((h) => `<th>nach ${h} J.</th>`).join('')}</tr></thead><tbody>${fk.map((f) => {
            const fb = META.themen.map((t) => ({ t, g: P.grp[`fhs_${f}_${t.id}`]?.['5–9'] })).filter((x) => x.g).sort((a, b) => a.g[0] - b.g[0]);
            const mx = Math.max(0.1, ...fb.map((x) => Math.abs(x.g[0])));
            return `<tr data-r="fhs_${f}" data-f="${f}" tabindex="0"><th><span class="sp-tw">${open === f ? '▾' : '▸'}</span>${IC.ORG}${esc(FHP[f])}</th>${cells(`fhs_${f}`)}</tr>${open === f ? `<tr class="sp-sub"><td colspan="4"><p class="muted small">Fachbereiche nach 5–9 Jahren (Klick zeigt die Linien)</p>${fb.map((x) => `<button type="button" class="sp-fbb" data-r="fhs_${f}_${x.t.id}" data-tip="${esc(`${x.t.label}: ${sgn(x.g[0])} · ${x.g[2]} Vergleiche`)}"><span>${esc(FBS[x.t.id] || x.t.label)}</span><i><em style="${x.g[0] < 0 ? 'right:50%' : 'left:50%'};width:${Math.min(50, 50 * Math.abs(x.g[0]) / mx)}%;background:${ecol(x.g[0])}"></em></i><b style="color:${ecol(x.g[0])}">${sgn(x.g[0], 0)}</b></button>`).join('')}</td></tr>` : ''}`; }).join('')}</tbody></table>${legend}`;
          el.querySelectorAll('tr[data-f]').forEach((tr) => { const go = () => { open = open === tr.dataset.f ? null : tr.dataset.f; paint(); select(tr.dataset.r, true); };
            tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
          el.querySelectorAll('.sp-fbb').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); select(b.dataset.r, true); }));
          mark(el);
        };
        listeners.push(() => mark(el)); paint();
      } });
    select(sel);
  }

  // ⑤ all documents
  const DS = S.docs.filter((d) => (d.ebene === 'Bund' ? true : inSel(d.fh)));
  card($('#st-docs'), { title: 'Alle ausgewerteten Dokumente', sub: `${fmt(DS.length)} Dokumente${fh ? ` zu ${esc(kurz(fh))} und vom Bund` : ''}. Nicht öffentliche Dokumente sind aufgeführt, weil ihr Fehlen selbst eine Aussage ist.`,
    kz: ['K-STR-01'], src: ['strategien'], srcline: SRC,
    draw: (el) => { el.innerHTML = `<div class="st-tw st-dscroll" tabindex="0" aria-label="Dokumentliste, scrollbar"><table class="tbl st-dt2"><thead><tr><th>Ebene</th><th>Dokument</th><th>Periode</th><th class="r">Seiten</th><th class="r">Ziele</th><th class="r">mit Zahl</th></tr></thead><tbody>
      ${DS.sort((a, b) => ['Bund', 'Kanton', 'FH'].indexOf(a.ebene) - ['Bund', 'Kanton', 'FH'].indexOf(b.ebene) || String(a.fh).localeCompare(String(b.fh)) || String(b.periode).localeCompare(String(a.periode))).map((d) => `<tr>
        <td><span class="st-lv" style="--c:${SE_COL[d.ebene]}">${esc(d.ebene === 'Bund' ? 'Bund' : kurz(fhRoot(d.fh)))}</span></td>
        <td>${d.nicht_oeffentlich ? `${esc(d.titel)} <span class="st-np" data-tip="${esc(esc(d.nicht_oeffentlich))}">nicht öffentlich</span>` : `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.titel)} ↗</a>`}<div class="muted small">${esc(d.akteur || '')}</div></td>
        <td>${esc(d.periode || '')}</td><td class="r">${d.form.umfang_seiten ? fmt(d.form.umfang_seiten) : '–'}</td><td class="r">${d.form.anzahl_ziele ?? '–'}</td><td class="r">${d.form.anzahl_quantifizierte_ziele ?? '–'}</td></tr>`).join('')}</tbody></table></div>`; } });
}
function notFound() { main.innerHTML = band('<a href="#/">Start</a>', 'Nicht gefunden', 'Diese Seite gibt es nicht', '<a href="#/">Zur Startseite</a>'); }

// ---------- router (M-03: every state in the URL)
// ---------- organisation: how the FH are structured (UC-PO-01, P-13)
let ORG = null;
const loadOrg = async () => (ORG ??= await fetch('data/organisation.json').then((r) => (r.ok ? r.json() : { einheiten: [], struktur: {} })));
const ORG_SRC = 'Quelle: Organisationsseiten und Organigramme der Fachhochschulen (je Einheit verlinkt), abgerufen 19.12.2026 · Fachbereich-Zuordnung meist abgeleitet · Studierende: BFS SHIS-studex';
const FB_EXTRA = { lehrkraefteausbildung: 'Lehrkräfteausbildung (PH)' };
const fbLabel = (id) => META.themen.find((t) => t.id === id)?.label || FB_EXTRA[id] || id;
const abbr = (s) => (s.length <= 13 ? s : s.split(/[\s,&/–-]+/).filter((w) => /^[A-ZÄÖÜ]/.test(w)).map((w) => w[0]).join('') || s.slice(0, 12) + '…');
// current level-1 units of an FH; HES-SO: the 6 domaines (its schools are shown separately)
const unitsOf = (fh) => ORG.einheiten.filter((u) => u.fh === fh && !u.hist && u.parent === fh && (fh !== 'org:hesso' || u.hierarchie === 'domaine'));
const unitTip = (u, o, extra = '') => `<b>${esc(u.name)}</b><br>${esc(u.typ)}${u.institute ? ` · ${u.institute} Institute` : ''}${u.standorte.length ? ` · ${esc(u.standorte.join(', '))}` : ''}<br><span class="tmuted">Fachbereiche: ${esc(u.fb.map(fbLabel).join(', ') || '–')} (${u.zuordnung === 'offiziell' ? 'laut FH' : 'abgeleitet'})</span>${extra}`;

function cellTip(f, c, us, i) {
  // FH × Fachbereich: students and trend, share of the FH and of the Fachbereich nationally, women, revenue by Leistung, responsible units
  const y = STU.jahre[i], s = series({ org: f.o.id, thema: c }), v = s[i] || 0, w = series({ org: f.o.id, thema: c, frauen: true })[i] || 0, nat = series({ thema: c })[i] || 0;
  const all = currentOrgs().map((o) => ({ id: o.id, v: series({ org: o.id, thema: c })[i] })).filter((d) => d.v > 0).sort((a, b) => b.v - a.v), rk = all.findIndex((d) => d.id === f.o.id) + 1;
  const j = i - 10, c10 = j >= 0 && s[j] ? v / s[j] - 1 : null, first = s.findIndex((x) => x > 0);
  let spark = '';
  if (first >= 0 && i - first >= 2) { const W = 300, H = 46, mx = Math.max(...s.slice(0, i + 1), 1), X = (k) => W * k / (STU.jahre.length - 1), Yv = (x) => H - 2 - (H - 8) * x / mx;
    const pts = s.slice(0, i + 1).map((x, k) => (k < first ? null : `${X(k).toFixed(1)},${Yv(x).toFixed(1)}`)).filter(Boolean);
    spark = `<svg class="tv-area" viewBox="0 0 ${W} ${H + 12}"><path d="M${X(first)},${H} L${pts.join(' L')} L${X(i)},${H}Z" fill="rgba(31,95,168,.15)"/><polyline points="${pts.join(' ')}" fill="none" stroke="#1f5fa8" stroke-width="2"/><text x="0" y="${H + 11}" font-size="9.5" fill="#6b7785">${STU.jahre[first]}</text><text x="${W}" y="${H + 11}" font-size="9.5" fill="#6b7785" text-anchor="end">${y}</text></svg>`; }
  const fy = Math.min(y, FIN.jahre.at(-1)), fl = FIN.leistungen.map((l) => ({ ...l, v: finVal(f.o.id, c, l.id, fy) })), ft = fl.reduce((a, l) => a + l.v, 0);
  const fin = ft ? `<div class="tv-t">Erlöse ${fy} nach Leistung · ${mio(ft, 1)} CHF</div><div class="lt-stack">${fl.map((l) => (l.v > 0 ? `<i style="width:${(100 * l.v / ft).toFixed(2)}%;background:${LCOL[l.id]}">${l.v / ft >= 0.12 ? pct(l.v / ft, 0) : ''}</i>` : '')).join('')}</div>
    <div class="tv-spl" style="flex-wrap:wrap;gap:2px 10px">${fl.map((l) => `<span><i style="background:${LCOL[l.id]}"></i>${esc(l.label)} ${pct(l.v / ft, 0)}</span>`).join('')}</div>` : '';
  const units = us.length ? us.map((u) => `<div class="ct-u"><b>${esc(u.kurz && u.kurz !== u.name ? `${u.kurz} – ${u.name}` : u.name)}</b><span>${esc(u.typ)}${u.institute ? ` · ${u.institute} Institute` : ''}${u.standorte?.length ? ` · ${esc(u.standorte.join(', '))}` : ''}${u.fb.length > 1 ? ` · ${u.fb.length} Fachbereiche` : ''}</span></div>`).join('')
    : '<div class="tv-more">keine Einheit zugeordnet</div>';
  const stud = c !== 'lehrkraefteausbildung';
  return `<div class="ttv"><div class="tv-h">${signetImg(f.o.id, 44) || ''}${fbIcon(c, 24)}<div><b>${esc(f.o.kurz)} · ${esc(fbLabel(c))}</b><span>${stud && rk ? `Rang ${rk} von ${all.length} FH in diesem Fachbereich` : 'Lehrkräfteausbildung: Studierende in der PH-Statistik'}</span></div></div>
    ${stud ? `<div class="tv-k"><div><b>${fmt(v)}</b><span>Studierende ${sy(y)}</span></div><div><b>${pct(f.tot ? v / f.tot : null, 0)}</b><span>der FH · ${pct(nat ? v / nat : null, 0)} des Fachbereichs</span></div><div><b class="${(c10 || 0) >= 0 ? 'up' : 'dn'}">${c10 == null ? '–' : (c10 >= 0 ? '+' : '') + pct(c10, 0)}</b><span>in 10 Jahren</span></div></div>
    ${v ? `<div class="tv-g"><div><div class="tv-t">Frauen</div><div class="tv-sp"><div class="tv-spb"><i style="width:${(100 * w / v).toFixed(1)}%;background:#e8701a"></i><i style="width:${(100 - 100 * w / v).toFixed(1)}%;background:#9db4ca"></i></div><div class="tv-spl"><span><i style="background:#e8701a"></i>Frauen ${pct(w / v, 0)}</span></div></div></div><div><div class="tv-t">Fachbereich gesamt</div><div class="tv-sp"><div class="tv-spb"><i style="width:${(100 * v / nat).toFixed(1)}%;background:#1f5fa8"></i><i style="width:${(100 - 100 * v / nat).toFixed(1)}%;background:#dfe6ee"></i></div><div class="tv-spl"><span>${fmt(nat)} an allen FH</span></div></div></div></div>` : ''}
    ${spark ? `<div class="tv-t">Entwicklung</div>${spark}` : ''}${fin}` : ''}
    <div class="tv-t">Zuständige Einheit${us.length > 1 ? 'en' : ''}</div>${units}</div>`;
}
function stTip(f) {
  const us = f.us;
  return `<div class="ttv"><div class="tv-h">${signetImg(f.o.id, 44) || ''}<div><b>${esc(f.o.name || f.o.kurz)}</b><span>${esc(f.st.typ)} · Träger: ${esc(f.st.traeger || '–')}</span></div></div>
    <div class="tv-t">${us.length} Einheiten der ersten Ebene</div>${us.map((u) => `<div class="ct-u ct-i"><span class="ct-ic">${u.fb.map((x) => fbIcon(x, 14)).join('')}</span><div><b>${esc(u.kurz && u.kurz !== u.name ? `${u.kurz} – ${u.name}` : u.name)}</b><span>${esc(u.standorte?.join(', ') || '')}${u.institute ? ` · ${u.institute} Institute` : ''}</span></div></div>`).join('')}</div>`;
}
async function pageOrgStructure() {
  main.innerHTML = band('<a href="#/">Start</a> › Organisation', 'Organisation', 'Wie sind die Fachhochschulen organisiert?',
    'Jede Fachhochschule gliedert sich anders: in Departemente, eigenständige Hochschulen unter einem Dach oder – wie die HES-SO – in ein Netz von Schulen. Die Matrix zeigt, welche Einheit welchen Fachbereich abdeckt.')
    + '<div class="wrap page"><div id="otiles"></div><div id="omat"></div></div>';
  await loadOrg();
  const y = lastYear(), i = yi(y), mine = store.mine;
  const fhs = currentOrgs().filter((o) => ORG.struktur[o.id]).map((o) => {
    const us = unitsOf(o.id), tot = series({ org: o.id, stufen: GRUND })[i];
    return { o, us, tot, mixed: us.filter((u) => u.fb.length > 1).length, st: ORG.struktur[o.id] };
  }).sort((a, b) => b.tot - a.tot);
  const cols = [...new Set(META.themen.filter((t) => t.id !== 'nicht-zuteilbar').map((t) => t.id).concat(['lehrkraefteausbildung']))]
    .filter((c) => fhs.some((f) => f.us.some((u) => u.fb.includes(c))))
    .sort((a, b) => series({ thema: b, stufen: GRUND })[i] - series({ thema: a, stufen: GRUND })[i]);
  const one = fhs.filter((f) => f.us.length && f.mixed === 0).length, allU = fhs.reduce((a, f) => a + f.us.length, 0), mixU = fhs.reduce((a, f) => a + f.mixed, 0);
  $('#otiles').innerHTML = `<div class="tiles">
    <div class="tile"><div class="v">${fmt(allU)}</div><div class="l">Einheiten der ersten Ebene</div><div class="d">in ${fhs.length} Fachhochschulen (HES-SO: 6 Domaines)</div></div>
    <div class="tile"><div class="v">${one}</div><div class="l">FH mit «ein Fachbereich – eine Einheit»</div><div class="d">jede Einheit deckt genau einen Fachbereich ab</div></div>
    <div class="tile"><div class="v">${pct(mixU / allU, 0)}</div><div class="l">gemischte Einheiten</div><div class="d">${mixU} Einheiten decken mehrere Fachbereiche ab</div></div>
    <div class="tile"><div class="v">${fmt(ORG.einheiten.filter((u) => u.fh === 'org:hesso' && u.hierarchie === 'ecole').length)}</div><div class="l">Schulen der HES-SO</div><div class="d">in 7 Kantonen – das einzige Netzwerk-Modell</div></div></div>`;
  const shade = (v, t) => (t && v ? Math.min(1, 0.12 + 0.88 * Math.sqrt(v / t)) : 0);
  card($('#omat'), {
    title: 'Welche Einheit deckt welchen Fachbereich ab?', sub: `Zeilen: Fachhochschulen nach Grösse · Spalten: Fachbereiche nach Grösse · Feld: zuständige Einheit(en), Farbe = Anteil der Studierenden der FH in diesem Fachbereich ${sy(y)}`,
    kz: ['K-ORG-01'], src: ['fh-organisation', 'bfs-shis-studierende'], srcline: ORG_SRC,
    draw: (b) => {
      b.innerHTML = `<div class="omx-wrap"><table class="omx"><thead><tr><th class="fh">Hochschule</th>${cols.map((c) => `<th title="${esc(fbLabel(c))}"><div class="mxh"><span>${esc(shortTheme(fbLabel(c)).replace('Lehrkräfteausbildung (PH)', 'Lehrkräfte (PH)'))}</span>${fbIcon(c, 18, 'mx')}</div></th>`).join('')}<th class="stt">Aufbau</th></tr></thead><tbody>
        ${fhs.map((f) => { const me = f.o.id === mine;
          return `<tr class="${me ? 'me' : ''}"><th class="fh" data-tip="${esc(orgTip(f.o, 0, 0))}"><a href="#/org/${short(f.o.id)}" aria-label="${esc(f.o.kurz)}">${signetImg(f.o.id, 64) || `<span>${esc(f.o.kurz)}</span>`}</a></th>${cols.map((c) => {
            const us = f.us.filter((u) => u.fb.includes(c)), v = series({ org: f.o.id, thema: c, stufen: GRUND })[i] || 0, a = shade(v, f.tot);
            const tipStud = c === 'lehrkraefteausbildung' ? '' : `<br>${fmt(v)} Studierende ${sy(y)} (${pct(f.tot ? v / f.tot : null, 0)} der FH)`;
            return `<td style="--a:${a.toFixed(2)}" data-tip="${esc(cellTip(f, c, us, i))}">${((chip) => us.length >= 4 ? `<div class="uc-r">${us.slice(0, Math.floor(us.length / 2)).map(chip).join('')}</div><div class="uc-r">${us.slice(Math.floor(us.length / 2)).map(chip).join('')}</div>` : us.map(chip).join(''))((u) => `<span class="uc ${u.fb.length > 1 ? 'mix' : ''}">${esc(abbr(u.kurz))}</span>`)}</td>`; }).join('')}
            <td class="stt" data-tip="${esc(stTip(f))}"><b>${f.us.length || '–'}</b> ${esc(f.st.typ.split(' (')[0].replace(' ohne Departemente', ''))}</td></tr>`; }).join('')}
        </tbody></table></div>
        <p class="small muted omx-leg"><span class="uc">Kürzel</span> Einheit für einen Fachbereich · <span class="uc mix">Kürzel</span> Einheit für mehrere Fachbereiche (dieselbe Einheit taucht in mehreren Spalten auf) · Hintergrund: <span class="sw" style="--a:.15"></span> wenige bis <span class="sw" style="--a:1"></span> viele Studierende der FH in diesem Fachbereich. Maus über ein Feld für Namen und Zahlen.</p>`;
    },
    table: () => tableHtml(['Hochschule', 'Einheit', 'Typ', 'Fachbereiche', 'Zuordnung', 'Institute', 'Standorte'],
      fhs.flatMap((f) => f.us.map((u) => [f.o.kurz, u.name, u.typ, u.fb.map(fbLabel).join(', '), u.zuordnung, u.institute ?? '–', u.standorte.join(', ')]))),
  });
}

let GEO = null;
// canton centre (bbox of the canton outline) as fallback position, labelled with the canton
const ktCenter = (ab) => { const c = GEO.kantone.find((k) => KT_NR[+k.id - 1] === ab); if (!c) return null;
  const n = c.d.match(/-?[\d.]+/g).map(Number), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, name: `Kanton ${ab}`, kt: ab }; };
const loadGeo = async () => (GEO ??= await fetch('data/geo_ch.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));
const KT_NR = ['ZH', 'BE', 'LU', 'UR', 'SZ', 'OW', 'NW', 'GL', 'ZG', 'FR', 'SO', 'BS', 'BL', 'SH', 'AR', 'AI', 'SG', 'GR', 'AG', 'TG', 'TI', 'VD', 'VS', 'NE', 'GE', 'JU'];
const PIN = '<svg class="pin" width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" fill="currentColor"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>';

// campus map: Switzerland with canton borders and lakes, zoomed to the campuses, sponsor cantons tinted, inset for orientation
function campusMap(el, places, traegerKt, onHover) {
  const g = GEO; if (!g || !places.length) { el.innerHTML = ''; return; }
  const xs = places.map((p) => p.x), ys = places.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const minW = 170, ar = 1.15; // minimum window and width/height ratio
  let w = Math.max(minW, (x1 - x0) * 1.35 + 60), h = Math.max(w / ar, (y1 - y0) * 1.35 + 60); w = Math.max(w, h * ar);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - w / 2; y0 = cy - h / 2;
  const k = w / 400, maxN = Math.max(...places.map((p) => p.n));
  const lab = (p) => { const right = p.x < cx + w * 0.25; return `<text x="${p.x + (right ? 1 : -1) * (6 + 5 * Math.sqrt(p.n / maxN)) * k}" y="${p.y + 3.5 * k}" text-anchor="${right ? 'start' : 'end'}" style="font-size:${11 * k}px">${esc(p.name)}</text>`; };
  const tr = new Set(traegerKt);
  const inset = `<svg class="cm-inset" viewBox="-10 -10 ${g.breite + 20} ${g.hoehe + 20}" aria-hidden="true">${g.land.map((c) => `<path d="${c.d}" fill="#dfe6ec"/>`).join('')}
      <rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="rgba(232,112,26,.15)" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  el.innerHTML = `<svg class="cmap" viewBox="${x0.toFixed(1)} ${y0.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="Karte der Standorte">
    <rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f7f9fa"/>
    ${g.kantone.map((c) => { const ab = KT_NR[+c.id - 1]; return `<path d="${c.d}" class="kt ${tr.has(ab) ? 'tr' : ''}" stroke-width="${0.8 * k}"><title>${ab}${tr.has(ab) ? ' · Trägerkanton' : ''}</title></path>`; }).join('')}
    ${g.seen.map((c) => `<path d="${c.d}" class="lake"/>`).join('')}
    ${g.land.map((c) => `<path d="${c.d}" fill="none" stroke="#9aa7b1" stroke-width="${1.1 * k}"/>`).join('')}
    ${places.map((p, i) => `<g class="cm-p" data-i="${i}" data-tip="${esc(`<b>${esc(p.name)}</b> (${p.kt})<br>${p.units.map((u) => '→ ' + esc(u.name)).join('<br>')}`)}">
      <circle cx="${p.x}" cy="${p.y}" r="${(4 + 5 * Math.sqrt(p.n / maxN)) * k}" class="dot"/>${lab(p)}</g>`).join('')}
    </svg>
    <p class="cm-leg small muted">${w < g.breite * 0.8 ? inset : ''}<span class="lg"><span class="sw tr"></span>Trägerkanton${traegerKt.length > 1 ? 'e' : ''}</span><span class="lg"><span class="sw dot"></span>Standort · Grösse = Anzahl Einheiten</span></p>`;
  el.querySelectorAll('.cm-p').forEach((n) => { n.onmouseenter = () => onHover(places[+n.dataset.i].units); n.onmouseleave = () => onHover([]); });
}

async function orgChart(el, o) {
  await Promise.all([loadOrg(), loadGeo()]);
  const st = ORG.struktur[o.id]; if (!st) { el.innerHTML = ''; return; }
  const cur = ORG.einheiten.filter((u) => u.fh === o.id && !u.hist), hist = ORG.einheiten.filter((u) => u.fh === o.id && u.hist);
  const lvl1 = cur.filter((u) => u.parent === o.id && (o.id !== 'org:hesso' || u.hierarchie === 'domaine'));
  const schools = o.id === 'org:hesso' ? cur.filter((u) => u.hierarchie === 'ecole') : [];
  // students per unit: each Fachbereich of the FH split evenly over the units that cover it (estimate, marked ≈)
  const li = yi(lastYear()), cover = {};
  lvl1.forEach((u) => u.fb.forEach((f) => (cover[f] = (cover[f] || 0) + 1)));
  const stu = (u) => u.fb.reduce((a, f) => a + (series({ org: o.id, thema: f, stufen: GRUND })[li] || 0) / cover[f], 0);
  const sv = lvl1.map(stu), maxS = Math.max(1, ...sv);
  const nInst = lvl1.reduce((a, u) => a + (u.institute || 0), 0);
  // places
  const P = {}, add = (g, u) => { (P[g.name] ??= { ...g, units: [] }).units.includes(u) || P[g.name].units.push(u); };
  (schools.length ? schools : lvl1).concat(schools.length ? [] : cur.filter((u) => u.parent !== o.id)).forEach((u) => {
    const gs = u.standorte.map((s) => GEO?.orte[s]).filter(Boolean);
    if (gs.length) gs.forEach((g) => add(g, u)); });
  // units without a known location: put them at a known campus in the same canton, else at the canton centre
  (schools.length ? schools : lvl1).filter((u) => !u.standorte.some((s) => GEO?.orte[s]) && u.kantone?.[0] && GEO).forEach((u) => {
    const ab = u.kantone[0], known = Object.values(P).find((p) => p.kt === ab); const c = known || ktCenter(ab); if (c) add(c, u); });
  const places = Object.values(P).map((p) => ({ ...p, n: p.units.length }));
  const traegerKt = [...new Set((st.traeger || '').match(/\b[A-Z]{2}\b/g) || [])].filter((x) => KT_NR.includes(x));
  if (!traegerKt.length) { const m = { 'org:bfh': 'BE', 'org:zhaw': 'ZH', 'org:zhdk': 'ZH', 'org:fhgr': 'GR', 'org:supsi': 'TI' }[o.id]; if (m) traegerKt.push(m); }
  const unitCard = (u, i) => { const s = sv[i], dots = Math.min(u.institute || 0, 14);
    return `<div class="ouc ${u.fb.length > 1 ? 'mix' : ''}" data-u="${esc(u.id)}" data-tip="${esc(unitTip(u, o))}">
      <div class="ouc-i">${u.fb.map((f) => `<span title="${esc(fbLabel(f))}">${fbIcon(f, 18)}</span>`).join('')}${u.fb.length > 1 ? '<em>mehrere Fachbereiche</em>' : ''}</div>
      <b>${esc(u.name.replace(/^Departement\s+/, ''))}</b>
      ${s ? `<div class="ouc-s"><i style="width:${(100 * s / maxS).toFixed(0)}%"></i></div><div class="ouc-n">${u.fb.some((f) => cover[f] > 1) ? '≈ ' : ''}${fmt(Math.round(s / 10) * 10)} Studierende</div>` : ''}
      <div class="ouc-f">${u.institute ? `<span class="idots" title="${u.institute} Institute">${'<i></i>'.repeat(dots)}${u.institute > 14 ? '+' : ''}</span><span>${u.institute} Institute</span>` : ''}
        ${u.standorte.length ? `<span class="loc">${PIN}${esc(u.standorte.map((x) => GEO?.orte[x]?.name || x).filter((v, k, a) => a.indexOf(v) === k).join(', '))}</span>` : ''}</div></div>`; };
  const hy = Object.entries(hist.reduce((a, u) => ((a[u.stand || '–'] ??= []).push(u), a), {})).sort();
  const words = { Departemente: 'Departemente', Hochschulen: 'Hochschulen' };
  card(el, {
    title: `Wie ist die ${o.kurz} organisiert?`, sub: `${st.typ} · Träger: ${st.traeger || 'nicht angegeben'}${st.gegruendet ? ` · seit ${st.gegruendet}` : ''}`,
    kz: ['K-ORG-01', 'K-STU-01'], src: ['fh-organisation', 'bfs-shis-studierende'],
    srcline: `Quelle: <a href="${esc(st.quelle)}" target="_blank" rel="noopener">Organisationsseite der ${esc(o.kurz)}</a>, abgerufen ${esc(st.abruf.split('-').reverse().join('.'))} · Fachbereiche meist abgeleitet · Studierende je Einheit geschätzt (BFS ${sy(lastYear())}, Fachbereich gleichmässig auf die zuständigen Einheiten verteilt) · Karte: swisstopo`,
    draw: (b) => {
      b.innerHTML = `<div class="oc2"><div>
        <div class="okpi"><div><b>${lvl1.length || '–'}</b><span>${o.id === 'org:hesso' ? 'Domaines' : esc(st.typ.split(' (')[0])}</span></div>${nInst ? `<div><b>${nInst}</b><span>Institute</span></div>` : ''}
          <div><b>${places.length}</b><span>Standort${places.length === 1 ? '' : 'e'}</span></div>${schools.length ? `<div><b>${schools.length}</b><span>Schulen</span></div>` : ''}
          <div><b>${traegerKt.length || '–'}</b><span>Trägerkanton${traegerKt.length === 1 ? '' : 'e'}</span></div></div>
        <div class="otree"><div class="oroot2">${signetImg(o.id, 34)}<span>${esc(o.name || o.kurz)}</span></div>
          <div class="obranch">${lvl1.map(unitCard).join('') || '<p class="muted small">Keine formellen Einheiten unterhalb der Hochschule.</p>'}</div></div>
        ${schools.length ? `<div class="oschools"><h4 class="osub">${schools.length} Schulen der HES-SO</h4>${schools.map((u) => `<span class="uc ${u.fb.length > 1 ? 'mix' : ''}" data-u="${esc(u.id)}" data-tip="${esc(unitTip(u, o))}">${esc(u.kurz)}</span>`).join('')}</div>` : ''}
        ${hy.length ? `<div class="otl"><span class="otl-l">Entwicklung</span>${hy.map(([yr, us]) => `<div class="otl-s"><b>${esc(yr)}</b><span>${us.map((u) => `<span class="uc old" data-tip="${esc(unitTip(u, o))}">${esc(u.kurz)}</span>`).join('')}</span></div>`).join('<span class="otl-a">→</span>')}<span class="otl-a">→</span><div class="otl-s now"><b>heute</b><span>${lvl1.length} ${o.id === 'org:hesso' ? 'Domaines' : esc(st.typ.split(' (')[0])}</span></div></div>` : ''}
        </div><div class="ocmap"></div></div>`;
      const hl = (us) => { const ids = new Set(us.map((u) => u.id)); b.querySelectorAll('[data-u]').forEach((n) => n.classList.toggle('hl', ids.has(n.dataset.u))); b.querySelector('.oc2').classList.toggle('hl-on', ids.size > 0); };
      campusMap($('.ocmap', b), places, traegerKt, hl);
      b.querySelectorAll('[data-u]').forEach((n) => { n.onmouseenter = () => { const u = cur.find((x) => x.id === n.dataset.u); const names = new Set(u.standorte.map((s) => GEO?.orte[s]?.name));
        b.querySelectorAll('.cm-p').forEach((p) => p.classList.toggle('on', names.has(places[+p.dataset.i].name))); };
        n.onmouseleave = () => b.querySelectorAll('.cm-p').forEach((p) => p.classList.remove('on')); });
    },
    table: () => tableHtml(['Einheit', 'Typ', 'Fachbereiche', 'Studierende (geschätzt)', 'Institute', 'Standorte', 'Quelle'], [...lvl1.map((u, i) => [u.name, u.typ, u.fb.map(fbLabel).join(', '), Math.round(sv[i]), u.institute ?? '–', u.standorte.join(', '), u.quelle]),
      ...[...schools, ...hist].map((u) => [u.name + (u.hist ? ` (Stand ${u.stand})` : ''), u.typ, u.fb.map(fbLabel).join(', '), '', u.institute ?? '–', u.standorte.join(', '), u.quelle])]),
  });
}

// ---------- project landscape (UC-FO-02): all FH projects in ARAMIS, linked filters, lean visuals
let PRJ = null, PRJT = null;
// ---------- Partner (UC-PA-01): which organisations do research with the FH – per ARAMIS participants, companies identified by UID
let PART;
// partner lookup by name, for lists that carry only a name (topic partners, FH project pages): exact name first, then without legal form
const pNorm = (v) => String(v || '').toLowerCase().replace(/&amp;/g, '&').replace(/\b(ag|sa|gmbh|sàrl|sarl|ltd|inc|kg|genossenschaft|stiftung)\b\.?/g, ' ').replace(/[^a-z0-9äöüéèàçâêôî]+/g, ' ').trim();
async function partIdx() {
  PART ??= await fetch('data/partner.json').then((r) => r.json()).catch(() => ({ orgs: [], projekte: [] }));
  PART._byN ??= (() => { const m = new Map(), m2 = new Map(); PART.orgs.forEach((o) => { const a = String(o.n).toLowerCase(), b = pNorm(o.n);
    if (!m.has(a)) m.set(a, o); if (b) m2.set(b, m2.has(b) && m2.get(b) !== o ? null : o); }); return { m, m2 }; })();
  return PART._byN;
}
const partByName = (n) => { const I = PART?._byN; if (!I) return null; const a = String(n || '').replace(/&amp;/g, '&').toLowerCase(); return I.m.get(a) || I.m2.get(pNorm(n)) || null; };
const partLogo = (o, h = 16) => (o?.logo ? `<img class="pa-logo pl-i${o.logo_hell ? ' dark' : ''}" src="${esc(o.logo)}" alt="" style="max-height:${h}px;max-width:${Math.round(h * 3.2)}px">` : '');
// chip for a partner name: logo when known, click opens the partner panel
const partChip = (n, extra = '', tag = 'span') => { const o = partByName(n);
  return o ? `<a href="#/partner/${encodeURIComponent(o.id)}" class="pchip" data-po="${esc(o.id)}">${partLogo(o)}${esc(String(n).replace(/&amp;/g, '&'))}${extra}</a>` : `<${tag}>${esc(String(n).replace(/&amp;/g, '&'))}${extra}</${tag}>`; };
document.addEventListener('click', (e) => { const c = e.target.closest('[data-po]'); if (!c || e.metaKey || e.ctrlKey || !PART) return;
  const o = PART.orgs.find((x) => x.id === c.dataset.po); if (!o) return; e.preventDefault(); e.stopPropagation(); tip.hidden = true; paDrawer(o, PART.projekte, c); });
// facts box of a partner: register data (UID-Register, Wikidata) and what the ARAMIS projects show about the collaboration
// legal forms the UID register delivers as eCH-0097 code
const RF_CODE = { '0117': 'Institut des öffentlichen Rechts', '0151': 'Schweizerische Zweigniederlassung', '0220': 'Verwaltung des Bundes', '0221': 'Verwaltung des Kantons', '0222': 'Verwaltung des Bezirks', '0223': 'Verwaltung der Gemeinde', '0224': 'Öffentlich-rechtliche Körperschaft', '0233': 'Unternehmen der Gemeinde', '0234': 'Unternehmen einer Körperschaft', '0302': 'Einfache Gesellschaft' };
function paFacts(o, ps) {
  const uidF = o.uid ? o.uid.replace(/^CHE(\d{3})(\d{3})(\d{3})$/, 'CHE-$1.$2.$3') : null;
  const yrs = ps.map((q) => +q[4]).filter(Boolean), y0 = yrs.length ? Math.min(...yrs) : null, y1 = yrs.length ? Math.max(...yrs) : null;
  const cnt = (k) => { const m = {}; ps.forEach((q) => { const v = q[k]; if (v) m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const top = (arr, n = 4) => arr.slice(0, n).map(([k, v]) => `${esc(k.replace(/^\d+\s+/, ''))} <span class="muted">${v}</span>`).join(' · ');
  const roles = Object.entries(o.rn || {}).sort((a, b) => b[1] - a[1]);
  const row = (k, v, tip) => (v ? `<dt>${k}${tip ? ` <span class="muted" data-tip="${esc(tip)}">ⓘ</span>` : ''}</dt><dd>${v}</dd>` : '');
  const reg = [
    row('Rechtsform', o.rf ? esc(RF_CODE[o.rf] || (/^\d+$/.test(o.rf) ? 'nicht angegeben' : o.rf)) : ''),
    row('Sitz', o.ort ? `${esc(o.ort)}${o.kt && !o.ort.endsWith(' ' + o.kt) ? ` (${esc(o.kt)})` : ''}${o.land && o.land !== 'CH' && o.land !== 'Schweiz' ? ` · ${esc(o.land)}` : ''}` : '',
      o.ort_q === 'ARAMIS' ? 'Ort laut Angaben in ARAMIS' : 'Rechtssitz laut UID-Register'),
    row('UID', uidF ? `<a href="https://www.uid.admin.ch/Detail.aspx?uid_id=${esc(o.uid)}" target="_blank" rel="noopener">${esc(uidF)} ↗</a>` : ''),
    row('Status', [o.us, o.hr].filter(Boolean).map(esc).join(' · '), 'Status im UID-Register und im Handelsregister'),
    row('Mitarbeitende', o.ma ? `${fmt(o.ma)} weltweit` : '', `laut Wikidata${o.ma_j ? ` (${o.ma_j})` : ''}`),
    row('Website', o.web ? `<a href="${esc(o.web)}" target="_blank" rel="noopener">${esc(o.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))} ↗</a>` : ''),
  ].join('');
  const co = [
    row('Zusammenarbeit', y0 ? (y0 === y1 ? `${y0}` : `${y0}–${y1}`) : '', 'Startjahre der gemeinsamen Projekte mit Fachhochschulen'),
    row('Rolle in den Projekten', roles.map(([k, v]) => `${esc(k)} <span class="muted">${v}</span>`).join(' · '), 'Rolle der Organisation laut Beteiligtenliste in ARAMIS'),
    row('Themen (ARAMIS-Bereich)', top(cnt(7))),
    row('Geldgeber', top(cnt(6), 3)),
  ].join('');
  return `<div class="pa-facts"><dl>${reg || '<dt>Register</dt><dd class="muted">kein Eintrag im UID-Register gefunden</dd>'}</dl><dl>${co}</dl></div>`;
}

let PQN = null; // projects per Hochschule, source and start year (K-PRJ-09)
async function pagePartner(id) {
  const pq = PQN ? null : fetch('data/projekt_quellen.json').then((r) => r.json()).catch(() => null);
  PART ??= await fetch('data/partner.json').then((r) => r.json()); if (pq) PQN = await pq;
  const O = PART.orgs, PR = PART.projekte, byId = Object.fromEntries(O.map((o) => [o.id, o]));
  const TY = { Firma: 'Firma · UID', 'Hochschule/Forschung': 'Hochschule / Forschung', Andere: 'Organisation' };
  const ini = (o) => `<span class="pa-ini">${esc((o.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2))}</span>`;
  const logo = (o, h = 26) => (o.logo ? `<img class="pa-logo${o.logo_hell ? ' dark' : ''}" src="${o.logo}" alt="${esc(o.n)}" style="max-height:${h}px">` : ini(o));
  const fhs = (ids) => ids.map((x) => (orgById(x) ? `<a href="#/org/${short(x)}" title="${esc(orgById(x).kurz)}">${signetImg(x, 18) || esc(orgById(x).kurz)}</a>` : '')).join('');
  const fhsPlain = (ids) => ids.map((x) => (orgById(x) ? `<span title="${esc(orgById(x).kurz)}">${signetImg(x, 18) || esc(orgById(x).kurz)}</span>` : '')).join(''); // inside a row link: no nested links
  const st = PART.stand;
  main.innerHTML = band('<a href="#/">Start</a> › Partner', 'Partner', 'Mit wem forschen die Hochschulen?',
    `Firmen, Hochschulen, Ämter und weitere Organisationen in Forschungsprojekten der Fachhochschulen, Universitäten und des ETH-Bereichs, laut ARAMIS. Firmen sind über ihre UID (UID-Register) eindeutig bestimmt. Beteiligte für ${fmt(st.projekte_mit_beteiligten)} von ${fmt(st.hs_projekte || st.fh_projekte)} Projekten.`)
    + `<div class="wrap page"><div id="pa-main"></div></div>`;
  const el = $('#pa-main');
  if (id && byId[decodeURIComponent(id)]) {
    const o = byId[decodeURIComponent(id)], ps = o.p.map((i) => PR[i]).sort((a, b) => (b[4] || 0) - (a[4] || 0));
    const self = o.id.replace('org:hs:', 'org:'), isHs = !!PART.hs?.[self], mine = new Set(o.p); // a Hochschule is not its own partner; the others stand under «Hochschulen»
    const fhc = {}; ps.forEach((q) => q[3].forEach((f) => { if (f !== self) fhc[f] = (fhc[f] || 0) + 1; }));
    const co = {}; O.forEach((x) => { if (x.id !== o.id && !(x.id.startsWith('org:hs:') && PART.hs?.[x.id.replace('org:hs:', 'org:')])) { const n = x.p.filter((i) => mine.has(i)).length; if (n) co[x.id] = n; } });
    const coL = Object.entries(co).sort((a, b) => b[1] - a[1]).slice(0, 15);
    const sum = ps.reduce((a, q) => a + (q[5] || 0), 0);
    el.innerHTML = `<p class="small"><a href="#/partner">← alle Partner</a></p>
      <div class="pa-head">${logo(o, 56)}<div><h2>${esc(o.n)}</h2><p class="small muted">${esc(TY[o.t] || o.t)}${o.rf ? ` · ${esc(o.rf)}` : ''}${o.ort ? ` · ${esc(o.ort)}` : ''}</p></div></div>
      ${paFacts(o, ps)}
      <div class="tiles3"><div class="tile"><b>${fmt(ps.length)}</b><span>Projekte${isHs ? '' : ' mit Hochschulen'}</span></div><div class="tile"><b>${Object.keys(fhc).length}</b><span>${isHs ? 'andere ' : ''}Hochschulen</span></div><div class="tile"><b>${chfR(sum)}</b><span>bewilligt (Projekt total)</span></div></div>
      <div class="pa-2col"><div class="pa-mainc"><div id="pa-fh"></div><div id="pa-pr"></div></div><aside class="pa-side"><div id="pa-co"></div></aside></div>`;
    card($('#pa-fh'), { title: `Mit welchen ${isHs ? 'anderen ' : ''}Hochschulen?`, sub: 'Anzahl gemeinsamer Projekte', src: ['aramis'], srcline: AR_SRC,
      draw: (b) => { const mx = Math.max(1, ...Object.values(fhc)); b.innerHTML = `<div class="pa-bars">${Object.entries(fhc).sort((a, c) => c[1] - a[1]).map(([f, n]) => `<a class="pa-br" href="#/org/${short(f)}"><span>${signetImg(f, 22) || esc(orgById(f)?.kurz || f)}</span><i style="width:${(100 * n / mx).toFixed(1)}%"></i><b>${n}</b></a>`).join('')}</div>`; },
      table: () => tableHtml(['Hochschule', 'Projekte'], Object.entries(fhc).map(([f, n]) => [orgById(f)?.kurz || f, n])) });
    card($('#pa-co'), { title: 'Mit welchen weiteren Partnern?', sub: 'Organisationen in denselben Projekten', src: ['aramis'], srcline: AR_SRC,
      draw: (b) => { b.innerHTML = coL.length ? `<ul class="pa-list sm">${coL.map(([x, n]) => `<li><a href="#/partner/${encodeURIComponent(x)}">${logo(byId[x], 20)}<span>${esc(byId[x].n)}</span><b>${n}</b></a></li>`).join('')}</ul>` : '<p class="muted small">Keine weiteren Partner in denselben Projekten.</p>'; },
      table: () => tableHtml(['Partner', 'gemeinsame Projekte'], coL.map(([x, n]) => [byId[x].n, n])) });
    card($('#pa-pr'), { title: 'Projekte', sub: 'neueste zuerst · Klick auf den Titel öffnet die Projektdetails', src: ['aramis'], srcline: AR_SRC,
      draw: (b) => { b.innerHTML = `<ul class="pa-prl">${ps.map((q, j) => `<li><span class="pa-y">${q[4] || '–'}</span><span class="pa-fhs">${fhs(q[3])}</span><span><button class="pa-open" data-j="${j}">${esc(q[2] || q[0])}</button><br><span class="small muted">${esc(q[6] || '')}${q[5] ? ` · <span data-tip="${esc(`Von ${q[6] || 'der Förderstelle'} bewilligter Beitrag für das ganze Projekt (alle Beteiligten), laut ARAMIS`)}"><b class="pa-chf">CHF ${fmt(q[5])}</b></span>` : ''} · ${arLink({ nr: q[0], aid: q[1] })}</span></span></li>`).join('')}</ul>`;
        b.querySelectorAll('.pa-open').forEach((x) => (x.onclick = async () => { // classic project panel on the side, like on the Projekte page
          const q = ps[+x.dataset.j], fh = q[3].find((f) => orgById(f)); if (!fh) return;
          const k = short(fh); ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json();
          const p = ARP[k].find((y) => y.nr === q[0]); if (p) openProject(orgById(fh), p, x.closest('li')); })); },
      table: () => tableHtml(['Jahr', 'Projekt', 'Nummer', 'FH', 'CHF'], ps.map((q) => [q[4], q[2], q[0], q[3].map((f) => orgById(f)?.kurz).join(', '), q[5]])) });
    return;
  }
  const miss = id ? '<p class="note">Dieser Partner wird nicht namentlich aufgeführt (z. B. Einzelunternehmen, P-09) oder hat noch keine abgerufenen Projekte.</p>' : '';
  const HSG = PART.hs || {};
  const K = await fetch('data/partner_karte.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const PERY = Object.fromEntries((K?.perioden || []).map(([k, , y]) => [k, y])), FBL = Object.fromEntries((K?.fachbereiche || []).map(([k, l]) => [k, l]));
  const OE = await fetch('data/partner_oeffentlich.json').then((r) => (r.ok ? r.json() : null)).catch(() => null); // Bund, Kantone, Gemeinden laut FH-Webseiten (K-PAR-05)
  const F = { hs: GS.fh && HSG[`org:${GS.fh}`] ? `org:${GS.fh}` : 'g:FH', fb: '', per: '', q: '', k: '', reg: null, src: '' };
  // region filter from a click on a map group: Grossregion, Kanton, Bezirk or Gemeinde of the partner's seat
  const SEATS = new Map((K?.p || []).map(([id, , , , gm, bz, kt]) => [id, { gm: String(gm), bz: String(bz), kt: String(kt) }]));
  const GRK = {}; Object.entries(K?.reg?.gr || {}).forEach(([k, v]) => v[3].forEach((n) => { GRK[n] = k; }));
  const inReg = (id) => { const r = F.reg, p = SEATS.get(id); if (!r) return true; if (!p) return false; return r.key === 'gr' ? GRK[p.kt] === r.rk : p[r.key] === r.rk; };
  const regLab = (r) => (r.key === 'gr' ? r.name : r.key === 'kt' ? `Kanton ${KTL[r.ka] || r.name}` : r.key === 'bz' ? `Bezirk ${r.name}${r.ka ? ` ${r.ka}` : ''}` : `${r.name}${r.ka ? ` ${r.ka}` : ''}`);
  // global selection: Thema via the projects (projekte_themen.json), Region via the partner's seat
  { const ks = gsKts(); if (ks) await loadGeo();
    const PT = GS.th ? await (PRJT ??= fetch('data/projekte_themen.json').then((r) => r.json())) : null, ti = PT ? PT.ids.indexOf(GS.th) : -1;
    F.po = ks ? (o) => { const k = o.kt ? new Set([o.kt]) : gsPlaceKt(o.ort); return !!k && [...k].some((x) => ks.has(x)); } : null;
    F.pq = PT ? (q) => (PT.p[q[0]] || []).includes(ti) : null; }
  const grpOf = (h) => (h.startsWith('g:') ? h.slice(2) : HSG[h]);
  const hsOf = (g) => Object.keys(HSG).filter((h) => (g === 'ALL' || HSG[h] === g) && orgById(h)).sort((a, b) => (orgById(a).kurz > orgById(b).kurz ? 1 : -1));
  const hsName = (h) => ({ 'g:FH': 'Fachhochschulen', 'g:UH': 'Universitäten', 'g:ETH': 'ETH-Bereich', 'g:ALL': 'Hochschulen' })[h] || orgById(h)?.kurz || h;
  const hsTitel = (h) => ({ 'g:FH': 'Partner der Fachhochschulen', 'g:UH': 'Partner der Universitäten', 'g:ETH': 'Partner des ETH-Bereichs', 'g:ALL': 'Partner aller Hochschulen' })[h] || `Partner von ${orgById(h)?.kurz || h}`;
  const hostOk = (h) => (F.hs === 'g:ALL' ? !!HSG[h] : F.hs.startsWith('g:') ? HSG[h] === F.hs.slice(2) : h === F.hs);
  el.innerHTML = miss + `<section class="pa-uni" aria-label="Partner: Filter, Karte und Liste"><div class="pa-bar">
      <div class="pa-f"><span class="pa-fl">Hochschule</span><span class="seg" id="pa-g" role="group" aria-label="Hochschultyp">${['FH', 'UH', 'ETH', 'ALL'].map((g) => `<button type="button" data-g="${g}">${{ FH: 'Fachhochschulen', UH: 'Universitäten', ETH: 'ETH-Bereich', ALL: 'alle' }[g]}</button>`).join('')}</span>
        <select id="pa-hs" aria-label="einzelne Hochschule"></select></div>
      <div class="pa-f"><span class="pa-fl">Fachbereich</span><select id="pa-fb"><option value="">alle</option>${(K?.fachbereiche || []).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
      <div class="pa-f"><span class="pa-fl">Zeitraum</span><span class="seg" id="pa-per" role="group" aria-label="Zeitraum">${(K?.perioden || [['', 'alle Jahre', 0]]).map(([k, l]) => `<button type="button" data-per="${k}">${esc(l.replace('letzte ', ''))}</button>`).join('')}</span></div>
      <label class="search sm pa-q"><input id="pa-q" type="search" placeholder="Partner suchen …" aria-label="Partner suchen: Name oder UID"></label>
      <div class="pa-act" id="pa-act"></div></div>
    ${OE ? `<div class="pa-src"><span class="pa-fl">Quelle</span><span class="seg" id="pa-src" role="group" aria-label="Quelle der Partner"><button type="button" data-s="">Projektpartner (ARAMIS)</button><button type="button" data-s="oe">Bund, Kantone, Gemeinden (FH-Webseiten)</button></span></div>` : ''}
    <div class="pa-kl" id="pa-kl" role="group" aria-label="Art der Partner"></div>
    <div class="pa-grid"><div id="pa-map"></div><div id="pa-l"></div></div></section>`;
  const map = await pmMap($('#pa-map'), K, byId, PR, { region: (r) => { F.reg = r; sync(); draw(); }, pick: (h) => { F.hs = F.hs === h ? `g:${HSG[h]}` : h; sync(); draw(); }, flt: () => ({ fh: F.hs.startsWith('g:') ? null : F.hs, fb: F.fb, fbl: FBL[F.fb], y0: F.per ? PERY[F.per] : 0 }) });
  let okP = new Uint8Array(PR.length);
  // a Hochschule among the participants (org:hs:ethz) is the twin of the selectable one (org:ethz): its own projects are not partnerships
  const TW = Object.fromEntries(O.filter((o) => o.id.startsWith('org:hs:') && HSG[o.id.replace('org:hs:', 'org:')]).map((o) => [o.id, o.id.replace('org:hs:', 'org:')]));
  const nOf = (o, ok = okP, hk = hostOk) => { let n = 0; const t = TW[o.id];
    if (t) { for (const i of o.p) if (ok[i] && PR[i][3].some((h) => h !== t && hk(h))) n++; return n; }
    for (const i of o.p) n += ok[i]; return n; };
  // projects (indices) in which at least one of the listed partners takes part
  const mitP = (L, ok) => { const S = new Set(); L.forEach(([o]) => { const t = TW[o.id]; o.p.forEach((i) => { if (ok[i] && (!t || PR[i][3].some((h) => h !== t))) S.add(i); }); }); return S; };
  const sync = () => { // controls show the state; the global FH choice follows a chosen FH
    const g = grpOf(F.hs);
    $('#pa-g').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.g === g));
    $('#pa-hs').innerHTML = `<option value="g:${g}">${g === 'ETH' ? 'ganzer ETH-Bereich' : `alle ${esc(hsName(`g:${g}`))}`}</option>${hsOf(g).map((h) => `<option value="${h}"${h === F.hs ? ' selected' : ''}>${esc(orgById(h).kurz)}</option>`).join('')}`;
    $('#pa-fb').value = F.fb; $('#pa-per').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.per === F.per));

    gsSet({ fh: HSG[F.hs] === 'FH' ? short(F.hs) : '' }, { silent: true });
  };
  // second source: public funders and clients named on the project pages of the FH, never mixed with the ARAMIS partners (K-PAR-05)
  const drawOe = () => {
    const y0 = F.per ? PERY[F.per] : 0, q = F.q.toLowerCase().trim(), ks = F.po ? gsKts() : null, by = new Map();
    OE.projekte.forEach((p) => { if (!hostOk(p[1]) || (y0 && +p[2] < y0)) return; p[4].forEach((i) => { const g = OE.geber[i];
      if ((q && !g[1].toLowerCase().includes(q)) || (ks && !ks.has(g[4]))) return; if (!by.has(i)) by.set(i, []); by.get(i).push(p); }); });
    const L = [...by].map(([i, ps]) => ({ i, g: OE.geber[i], ps })).sort((a, b) => b.ps.length - a.ps.length || (a.g[1] > b.g[1] ? 1 : -1));
    const places = new Map(); L.forEach((x) => { const k = x.g[3]; if (!places.has(k)) places.set(k, []); places.get(k).push(x); });
    const nP = new Set(L.flatMap((x) => x.ps)).size, who = hsTitel(F.hs).replace(/^Partner (der |des |von )?/, '');
    $('#pa-act').innerHTML = `<span class="pa-fl">Hochschule, Zeitraum und Suche gelten auch hier; Fachbereich, Art und Region nicht.</span>`;
    $('#pa-kl').innerHTML = Object.entries(OE_K).map(([k, [l, c]]) => `<span class="pa-kt st" style="--c:${c}"><i style="background:${c}"></i><b>${fmt(new Set(L.filter((x) => x.g[2] === k).flatMap((x) => x.ps)).size)}</b> Projekte mit ${esc(l)}</span>`).join('');
    map?.update([], { hostOk, okP: new Uint8Array(PR.length), flt: [['Hochschule', who], ['Zeitraum', y0 ? `ab ${y0}` : 'alle Jahre'], ...(q ? [['Suche', `«${F.q}»`]] : [])], stat: null, inReg: null, sel: F.hs.startsWith('g:') ? null : F.hs, txt: `${fmt(L.length)} öffentliche Stellen in ${fmt(nP)} Projekten · ${esc(who)}`,
      oe: [...places].map(([k, xs]) => ({ name: OE.orte[k][0], kt: OE.orte[k][3], x: OE.orte[k][1], y: OE.orte[k][2], xs, n: new Set(xs.flatMap((x) => x.ps)).size })), pickOe: (o, from) => oeDrawer(o.name, o.xs, from, OE.geber) });
    $('#pa-l').innerHTML = '';
    card($('#pa-l'), { title: `Bund, Kantone, Gemeinden · ${who}`, sub: `${fmt(L.length)} Stellen in ${fmt(nP)} Projekten · nach Projekten`, kz: ['K-PAR-05'],
      srcline: `Quelle: Projektseiten der Fachhochschulen, Abruf ${dat(OE.stand.abruf)} · ohne ${fmt(OE.stand.auch_aramis)} Projekte, die schon in ARAMIS stehen`,
      draw: (b) => { b.innerHTML = `<ul class="pa-list pa-scroll">${L.map((x, j) => `<li><a href="#/partner" data-oe="${j}"><i class="oe-sq" style="background:${OE_K[x.g[2]][1]}"></i><span><b>${esc(x.g[1])}</b><br><span class="small muted">${esc(OE_K[x.g[2]][2])}</span></span><b class="pa-n">${fmt(x.ps.length)}</b></a></li>`).join('') || '<li class="small muted pa-more">Für diese Auswahl nennt keine Projektseite eine öffentliche Stelle. Die Quelle deckt nur Fachhochschulen ab.</li>'}</ul>`;
        b.querySelectorAll('[data-oe]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const x = L[+a.dataset.oe]; oeDrawer(x.g[1], [x], a, OE.geber); })); },
      table: () => tableHtml(['Stelle', 'Ebene', 'Ort', 'Projekte'], L.map((x) => [x.g[1], OE_K[x.g[2]][2], OE.orte[x.g[3]][0], x.ps.length])) });
  };
  const draw = () => {
    if (OE) $('#pa-src').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === F.src));
    $('.pa-uni', el).classList.toggle('oe', !!F.src); if (F.src) { drawOe(); return; }
    okP = new Uint8Array(PR.length);
    const y0 = F.per ? PERY[F.per] : 0;
    const okB = (q) => (!F.fb || pmFB(q[7]) === F.fb) && (!y0 || +q[4] >= y0) && (!F.pq || F.pq(q));
    PR.forEach((q, i) => { okP[i] = q[3].some(hostOk) && okB(q) ? 1 : 0; });
    const qs = F.q.toLowerCase().replace(/[-.\s]/g, '');
    const inQ = O.filter((o) => (!F.po || F.po(o)) && (!qs || (o.n || '').toLowerCase().replace(/[-.\s]/g, '').includes(qs) || (o.uid || '').toLowerCase().includes(qs)));
    const base = inQ.map((o) => [o, nOf(o)]).filter(([, n]) => n);
    // one Hochschule under the current filters, counted exactly like the list after a click on it (map hover)
    const stat = (h) => { const ok = new Uint8Array(PR.length), pj = []; PR.forEach((q, i) => { if (q[3].includes(h) && okB(q)) { ok[i] = 1; pj.push(i); } });
      const L = inQ.filter((o) => (!F.k || paK(o) === F.k) && inReg(o.id)).map((o) => [o, nOf(o, ok, (x) => x === h)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
      const co = {}; pj.forEach((i) => PR[i][3].forEach((x) => { if (x !== h && orgById(x)) co[x] = (co[x] || 0) + 1; }));
      return { pj: [...mitP(L, ok)], L, co: Object.entries(co).sort((a, b) => b[1] - a[1]), typ: HSG[h], y0, fbOn: !!(F.fb || F.pq) }; };
    const cnt = { F: 0, H: 0, A: 0, O: 0 }; base.forEach(([o]) => { if (inReg(o.id)) cnt[paK(o)]++; }); const nAll = base.filter(([o]) => inReg(o.id)).length;
    const L = (F.k ? base.filter(([o]) => paK(o) === F.k) : base).filter(([o]) => inReg(o.id)).sort((a, b) => b[1] - a[1]);
    // classification panel: one tile per class, also the legend of the map colours; click = only this class
    $('#pa-kl').innerHTML = `<button type="button" class="pa-kt all" data-k="" aria-pressed="${!F.k}"><b>${fmt(nAll)}</b> alle Partner</button>${Object.entries(PA_K).map(([k, [l, c, d]]) =>
      `<button type="button" class="pa-kt" data-k="${k}" aria-pressed="${F.k === k}" style="--c:${c}" title="${esc(d)}"><svg viewBox="0 0 24 24" aria-hidden="true">${PA_ICON[k]}</svg><b>${fmt(cnt[k])}</b> ${esc(l)}</button>`).join('')}`;
    const ctx = [F.fb ? FBL[F.fb] : '', F.per ? `Projekte ab ${PERY[F.per]}` : ''].filter(Boolean).join(' · ');
    const flt = [['Hochschule', hsTitel(F.hs).replace(/^Partner (der |des |von )?/, '')], ['Fachbereich', F.fb ? FBL[F.fb] : 'alle'], ['Zeitraum', F.per ? `ab ${PERY[F.per]}` : 'alle Jahre'],
      ...(F.k ? [['Art', PA_K[F.k][0]]] : []), ...(F.reg ? [['Region', regLab(F.reg)]] : []), ...(F.q ? [['Suche', `«${F.q}»`]] : [])];
    // one line of active filters for both cards; each chip removes its filter, the region chip carries the coat of arms
    const act = [[!F.hs.startsWith('g:') || F.hs !== 'g:FH', 'hs', 'Hochschule', hsTitel(F.hs).replace(/^Partner (der |des |von )?/, ''), F.hs.startsWith('g:') ? '' : signetImg(F.hs, 14)],
      [F.fb, 'fb', 'Fachbereich', FBL[F.fb]], [F.per, 'per', 'Zeitraum', F.per && `ab ${PERY[F.per]}`], [F.k, 'k', 'Art', F.k && PA_K[F.k][0], F.k ? `<i class="pac-k" style="background:${PA_K[F.k][1]}"></i>` : ''],
      [F.reg, 'reg', 'Region', F.reg && regLab(F.reg), F.reg?.ka ? `<img class="wap" src="img/wappen/${F.reg.ka}.svg" alt="" height="15">` : ''], [F.q, 'q', 'Suche', `«${F.q}»`]].filter((a) => a[0]);
    $('#pa-act').innerHTML = act.length ? `<span class="pa-fl">Aktiv · gilt für Karte und Liste</span>${act.map(([, k, l, v, ic]) => `<span class="tk-chip pa-ch${k === 'reg' ? ' r' : ''}">${ic || ''}<small>${l}</small><b>${esc(v)}</b><button type="button" data-x="${k}" aria-label="${l} entfernen" title="${l} entfernen">×</button></span>`).join('')}${act.length > 1 ? tkReset(act.length, 'alle Filter der Partnerseite entfernen').replace('data-x="all"', 'data-x="pall"') : ''}`
      : '<span class="pa-fl">Keine weiteren Filter · Klick auf einen Kreis der Karte filtert nach Region</span>';
    map?.update((F.k ? base.filter(([o]) => paK(o) === F.k) : base).map(([o, n]) => ({ o, n })), { hostOk, okP, flt, stat, inReg: F.reg ? inReg : null, sel: F.hs.startsWith('g:') ? null : F.hs, txt: `${fmt(L.length)} ${esc(hsTitel(F.hs))}${F.reg ? ` · <b>${esc(regLab(F.reg))}</b> (übrige Regionen blass)` : ''}${ctx ? ` · ${esc(ctx)}` : ''}` });
    // co-operating Hochschulen of a chosen one: other FH, universities, ETH domain in the same projects
    const co = {}; if (!F.hs.startsWith('g:')) PR.forEach((q, i) => { if (okP[i]) q[3].forEach((h) => { if (h !== F.hs && orgById(h)) co[h] = (co[h] || 0) + 1; }); });
    const coL = Object.entries(co).sort((a, b) => b[1] - a[1]).slice(0, 12);
    $('#pa-l').innerHTML = ''; // card() appends: clear the previous list first
    card($('#pa-l'), { title: `${hsTitel(F.hs)}${F.reg ? ` · ${regLab(F.reg)}` : ''}`, sub: `${fmt(L.length)}${F.k ? ` ${esc(PA_K[F.k][0])}` : ' Organisationen'} in ${fmt(mitP(L, okP).size)} Projekten · nach gemeinsamen Projekten${ctx ? ` · ${esc(ctx)}` : ''}`, src: ['aramis', 'uid-register'],
      srcline: `${AR_SRC} · Firmen: <a href="https://www.uid.admin.ch" target="_blank" rel="noopener">UID-Register (BFS)</a> · Einzelunternehmen erscheinen nicht namentlich`,
      draw: (b) => { b.innerHTML = `${coL.length ? `<div class="pa-co"><span class="small muted">mit Hochschulen</span>${coL.map(([h, n]) => `<button type="button" data-h="${h}" title="${esc(orgById(h).kurz)}: ${n} gemeinsame Projekte">${signetImg(h, 30) || esc(orgById(h).kurz)}<b>${n}</b></button>`).join('')}</div>` : ''}
        <ul class="pa-list pa-scroll">${L.slice(0, 200).map(([o, n]) => `<li><a href="#/partner/${encodeURIComponent(o.id)}">${logo(o, 22)}<span><b>${esc(o.n)}</b><br><span class="small muted"><i class="pa-dot" style="background:${PA_K[paK(o)][1]}"></i>${esc(PA_K[paK(o)][0])}${o.ort ? ` · ${esc(o.ort)}` : ''}</span></span><b class="pa-n">${n}</b></a></li>`).join('')}
        ${L.length > 200 ? `<li class="small muted pa-more">${fmt(L.length - 200)} weitere – Suche verwenden</li>` : ''}${L.length ? '' : '<li class="small muted pa-more">Keine Partner für diese Auswahl.</li>'}</ul>`;
        b.querySelectorAll('.pa-co button').forEach((x) => (x.onclick = () => { F.hs = x.dataset.h; sync(); draw(); })); },
      table: () => tableHtml(['Partner', 'Art', 'UID', 'Sitz', 'gemeinsame Projekte'], L.map(([o, n]) => [o.n, PA_K[paK(o)][0], o.uid || '', o.ort || '', n])) });
  };
  // click on a partner in the list: side panel first (as on the map), the company page via its button
  const idOf = (a) => decodeURIComponent(a.getAttribute('href').slice('#/partner/'.length));
  $('#pa-l').addEventListener('mouseover', (e) => { const a = e.target.closest('.pa-list a[href^="#/partner/"]'); map?.hover(a ? idOf(a) : null); });
  $('#pa-l').addEventListener('mouseleave', () => map?.hover(null));
  $('#pa-l').addEventListener('click', (e) => { const a = e.target.closest('a[href^="#/partner/"]'); if (!a || e.metaKey || e.ctrlKey) return;
    const o = byId[idOf(a)]; if (!o) return; e.preventDefault(); map?.pin(o.id);
    $('#pa-l').querySelectorAll('.pa-list a.on').forEach((x) => x.classList.remove('on')); a.classList.add('on');
    paDrawer(o, PR, a, { fh: F.hs.startsWith('g:') ? null : F.hs, fb: F.fb, fbl: FBL[F.fb], y0: F.per ? PERY[F.per] : 0 }); });
  let qt; $('#pa-q').oninput = (e) => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; sync(); draw(); }, 150); };
  $('#pa-g').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; F.hs = `g:${b.dataset.g}`; sync(); draw(); };
  $('#pa-hs').onchange = (e) => { F.hs = e.target.value; sync(); draw(); };
  $('#pa-fb').onchange = (e) => { F.fb = e.target.value; sync(); draw(); };
  $('#pa-per').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; F.per = b.dataset.per; sync(); draw(); };
  if (OE) $('#pa-src').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; F.src = b.dataset.s; sync(); draw(); };
  $('#pa-kl').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; F.k = F.k === b.dataset.k ? '' : b.dataset.k; sync(); draw(); };
  $('#pa-act').onclick = (e) => { const b = e.target.closest('[data-x]'); if (!b) return; e.stopPropagation(); const x = b.dataset.x;
    if (x === 'pall') Object.assign(F, { hs: 'g:FH', fb: '', per: '', q: '', k: '', reg: null }); else if (x === 'hs') F.hs = 'g:FH'; else F[x] = x === 'reg' ? null : '';
    if (x === 'q' || x === 'pall') $('#pa-q').value = ''; sync(); draw(); };
  sync(); draw();
}

// projects per start year as bars (2000 – today); with an FH chosen its projects dark, the others light
function pdYears(ps, hit, fdesc) {
  const ys = ps.map((q) => +q[4]).filter(Boolean); if (!ys.length) return '';
  const Y1 = Math.max(new Date().getFullYear(), ...ys), Y0 = Math.min(2000, ...ys), n = Y1 - Y0 + 1, by = {}, byF = {};
  ps.forEach((q) => { const y = +q[4]; if (!y) return; by[y] = (by[y] || 0) + 1; if (hit && hit(q)) byF[y] = (byF[y] || 0) + 1; });
  const mx = Math.max(...Object.values(by)), W = 460, H = 34, bw = W / n;
  const bars = Object.entries(by).map(([y, v]) => { const x = (y - Y0) * bw + 1, h = Math.max(4, (H - 4) * v / mx), f = byF[y] || 0, hf = f ? Math.max(4, (H - 4) * f / mx) : 0;
    return `<g><title>${y}: ${v} ${v === 1 ? 'Projekt' : 'Projekte'}${hit ? ` (davon ${f} ${fdesc})` : ''}</title><rect x="${x.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="2" class="${hit ? 'pd-yb lt' : 'pd-yb'}"/>${hf ? `<rect x="${x.toFixed(1)}" y="${(H - hf).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${hf.toFixed(1)}" rx="2" class="pd-yb"/>` : ''}</g>`; }).join('');
  const ticks = [Y0, ...[2005, 2010, 2015, 2020].filter((y) => y > Y0 + 2 && y < Y1 - 2), Y1];
  return `<div class="pd-yr"><div class="pd-lb">Projekte je Startjahr${hit ? ` · dunkel: ${fdesc}` : ''} <span class="pd-mx">· höchster Balken ${mx}</span></div>
    <svg viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="Projekte je Startjahr"><line x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}" class="pd-ax"/>${bars}
    ${ticks.map((y) => `<text x="${((y - Y0) * bw + bw / 2).toFixed(1)}" y="${H + 13}" text-anchor="${y === Y0 ? 'start' : y === Y1 ? 'end' : 'middle'}" class="pd-tx">${y}</text>`).join('')}
    </svg></div>`;
}

// «mit wem»: FH (bars with signet) and further partners in the same projects – compact version of the company page
function pdWith(o, ps, fh) {
  const self = o.id.replace('org:hs:', 'org:'), fhc = {}; ps.forEach((q) => q[3].forEach((f) => { if (f !== self) fhc[f] = (fhc[f] || 0) + 1; })); // a Hochschule is not its own partner
  const fl = Object.entries(fhc).sort((a, b) => b[1] - a[1]), mx = fl[0]?.[1] || 1;
  const mine = new Set(ps), PRJ_ = PART?.projekte || [], co = []; // only the projects shown in the panel
  (PART?.orgs || []).forEach((x) => { if (x.id === o.id || (x.id.startsWith('org:hs:') && PART.hs?.[x.id.replace('org:hs:', 'org:')])) return; let n = 0; for (const i of x.p) if (mine.has(PRJ_[i])) n++; if (n) co.push([x, n]); });
  co.sort((a, b) => b[1] - a[1] || (a[0].n > b[0].n ? 1 : -1));
  const ini = (x) => esc((x.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2));
  const lg = (x) => (x.logo ? `<img class="pa-logo${x.logo_hell ? ' dark' : ''}" src="${esc(x.logo)}" alt="">` : `<span class="pa-ini">${ini(x)}</span>`);
  const TY = { Firma: 'Firma', 'Hochschule/Forschung': 'Hochschule', Andere: 'Organisation' }, N0 = 10;
  return `${fl.length ? `<h3 class="an-h3">${PART?.hs?.[self] ? 'Andere Hochschulen' : 'Hochschulen'} <span class="sp-n">${fl.length}</span></h3>` : ''}
    <div class="pd-fhg">${fl.map(([f, n]) => `<a class="pd-fc${fh === f ? ' on' : ''}" href="#/org/${short(f)}" title="${esc(orgById(f)?.kurz || f)}: ${n} ${n === 1 ? 'Projekt' : 'Projekte'}"><span>${signetImg(f, 18) || esc(orgById(f)?.kurz || f)}</span><b>${fmt(n)}</b><i style="width:${(100 * n / mx).toFixed(0)}%"></i></a>`).join('')}</div>
    ${co.length ? `<h3 class="an-h3">Weitere Partner <span class="sp-n">${fmt(co.length)}</span></h3><ul class="pd-co pd-cog">${co.map(([x, n], i) => `<li${i >= N0 ? ' hidden' : ''}><a href="#/partner/${encodeURIComponent(x.id)}" title="${esc(x.n)} · ${esc(TY[x.t] || '')}${x.ort ? ` · ${esc(x.ort)}` : ''} · ${n} gemeinsame${n === 1 ? 's Projekt' : ' Projekte'}">${lg(x)}<span>${esc(x.n.replace(/&amp;/g, '&'))}</span><b>${n}</b></a></li>`).join('')}</ul>
      ${co.length > N0 ? `<button type="button" class="sp-more" data-more="pd-cog">alle ${fmt(co.length)} zeigen ▾</button>` : ''}` : ''}`;
}

// logo box inside a unit circle (r = 1) from the aspect ratio: square logos ≈ 85 % of the diameter, wide logos as tall as
// possible up to 2.3 wide (the circle clips their sides), tall logos up to 1.8 high
function pmBox(ar) {
  const a = +ar || 1;
  let w, h;
  if (a >= 1.25) { h = Math.min(1.12, 2.3 / a); w = h * a; }
  else if (a <= 0.8) { h = 1.75; w = h * a; }
  else { w = 1.7 * Math.sqrt(a); h = 1.7 / Math.sqrt(a); }
  return `x="${(-w / 2).toFixed(3)}" y="${(-h / 2).toFixed(3)}" width="${w.toFixed(3)}" height="${h.toFixed(3)}"`;
}

// side panel of a partner firm (UC-PA-01): projects with FH, newest first; the chosen FH first; button to the company page
// project area (Innosuisse/ARAMIS funding area) → Fachbereich key, same groups as tools/build_partnerkarte.py
function pmFB(b) {
  b = (b || '').toLowerCase();
  for (const [k, rx] of [['nano', /nano|mikroelektronik/], ['ict', /\bict\b|softnet/], ['energie', /energy|energie/], ['life', /life sciences|pflanzen|obstbau/],
    ['sozial', /social sciences|business/], ['enabling', /enabling/], ['eng', /engineering/]]) if (rx.test(b)) return k;
  return 'andere';
}
// flt: FH id (string) or { fh, fb, fbl, y0 } from the map; with a filter only the matching projects, «alle zeigen» shows all
// FH side panel (M-11): an FH link inside any side panel opens this instead of leaving for the FH page.
// From a partner panel it starts with the projects this FH runs with that partner.
function fhDrawer(id, from, partner) {
  const o = orgById(id); if (!o) { location.hash = `#/org/${short(id)}`; return; }
  const d = drawer(), body = $('.dbody', d); d._from = from; d._partner = null; tip.hidden = true;
  const t = orgTip(o) || '', sub = (t.match(/<div class="tv-h">[\s\S]*?<span>([\s\S]*?)<\/span><\/div><\/div>/) || [])[1] || '';
  const inner = t.replace(/^<div class="ttv"><div class="tv-h">[\s\S]*?<\/div><\/div>/, '<div class="ttv sp-ttv">');
  const PR = PART?.projekte || [], mine = partner ? partner.p.filter((i) => PR[i]?.[3].includes(o.id)).sort((a, b) => (+PR[b][4] || 0) - (+PR[a][4] || 0)) : [];
  const nAr = AR?.org?.[o.id]?.n?.reduce((a, x) => a + x, 0);
  body.innerHTML = `<p class="eyebrow">${o.typ === 'ETH-Bereich' ? 'ETH-Bereich' : o.typ === 'UH' ? 'Universität' : 'Fachhochschule'}${o.traeger ? ` <span>· ${esc(o.traeger)}</span>` : ''}</p>
    <div class="pd-h">${signetImg(o.id, 30) || ''}<h2 id="drawer-h">${esc(o.name)}</h2></div>
    <p class="pd-reg">${sub}${nAr ? ` · ${fmt(nAr)} ARAMIS-Projekte` : ''}</p>
    <div class="pd-k sp-keep" style="margin-top:0"><a class="pd-prof sp-go" href="#/org/${short(o.id)}">Hochschulseite öffnen →</a></div>
    ${partner ? `<h3 class="an-h3">Gemeinsam mit ${esc(partner.n.replace(/&amp;/g, '&'))} <span class="sp-n">${fmt(mine.length)}</span></h3>${mine.length > 1 ? '<div class="pd-gg"></div>' : ''}
      <ul class="pd-pl">${mine.map((i) => { const q = PR[i]; return `<li class="pd-pj" data-prj="${i}" tabindex="0" role="button"><span class="pd-y">${esc(q[4] || '–')}</span><div><b>${esc(q[2] || q[0])}</b><span class="pd-m">${q[6] ? `<span>${esc(q[6])}</span>` : ''}${q[5] ? `<span>${chfR(+q[5])}</span>` : ''}</span></div></li>`; }).join('') || '<li class="muted small">Keine gemeinsamen Projekte in den Daten.</li>'}</ul>` : ''}
    ${evTH(short(o.id), 'fh', short(o.id))}
    ${isUH(o) ? `<h3 class="an-h3">Projekte seit 2000</h3><dl class="facts2">${[['SNF, mit Beteiligung', META.uh_snf?.[o.id]], ['EU-Programme', META.uh_cordis?.[o.id]], ['ARAMIS (Bund)', META.uh_aramis?.[o.id]]].map(([a, n]) => `<div><dt>${a}</dt><dd>${fmt(n || 0)}</dd></div>`).join('')}</dl>${uhBfsLine(o)}` : `<h3 class="an-h3">Studierende</h3>${inner}`}
    <p class="srcline">Quellen: ${isUH(o) ? 'SNF-Datenportal, CORDIS, ARAMIS, BFS' : 'BFS (Studierende, Finanzen), ARAMIS'} · Details und alle Zeitreihen auf der Hochschulseite</p>`;
  { const lis = [...body.querySelectorAll('.pd-pj')], cnt = body.querySelector('.sp-n'), qs = mine.map((i) => PR[i]);
    const go = (k) => { let n = 0; lis.forEach((li, j) => { li.hidden = !!k && agK(qs[j]) !== k; if (!li.hidden) n++; }); if (cnt && partner) cnt.textContent = k ? `${fmt(n)} von ${fmt(qs.length)}` : fmt(n); agFilter($('.pd-gg', body), qs, agK, k, go); };
    if (mine.length > 1) go(partner._ag && qs.some((q) => agK(q) === partner._ag) ? partner._ag : null); }
  // the card's own parts open further side cards (M-11): Fachbereich at this FH, the FH's study offer
  body.querySelectorAll('.sp-ttv [data-fb]').forEach((el) => { el.classList.add('sp-cl'); el.onclick = () => { tip.hidden = true; fhFbDrawer(o.id, el.dataset.fb, el); }; });
  body.querySelectorAll('.sp-ttv .tv-wb').forEach((el) => { el.classList.add('sp-cl'); el.onclick = () => { tip.hidden = true; anLoad().then((D) => anOrgOpen(D, short(o.id), () => { location.hash = `#/angebote/${short(o.id)}`; }, el)); }; });
  body.querySelectorAll('.pd-pj').forEach((li) => { li.onclick = () => { body.querySelectorAll('.pd-pj.sel').forEach((y) => y.classList.remove('sel')); li.classList.add('sel'); openPaProject(+li.dataset.prj); };
    li.onkeydown = (e) => { if (e.key === 'Enter') li.onclick(); }; });
  d.hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0;
}
// Fachbereich at one FH (M-11, UC-HL-01): students over time, share of the FH and of the Fachbereich, composition, revenue by Leistung
function fhFbDrawer(oid, th, from) {
  const o = orgById(oid), t = META.themen.find((x) => x.id === th); if (!o || !t) return;
  const d = drawer(), body = $('.dbody', d); d._from = from; d._partner = null;
  const s = series({ org: oid, thema: th }), first = s.findIndex((x) => x > 0), i = o.bis ? yi(+o.bis.slice(0, 4)) : yi(lastYear()), y = STU.jahre[i], v = s[i] || 0;
  const vo = series({ org: oid })[i] || 1, vt = series({ thema: th })[i] || 1, w = series({ org: oid, thema: th, frauen: true })[i] || 0, m = series({ org: oid, thema: th, stufen: ['master'] })[i] || 0;
  const rk = currentOrgs().map((x) => [x.id, series({ org: x.id, thema: th })[i] || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]), r = rk.findIndex((x) => x[0] === oid) + 1;
  const b10 = i - 10 >= first && s[i - 10] ? v / s[i - 10] - 1 : null;
  const aW = 300, aH = 64, sub = s.slice(0, i + 1), amx = Math.max(...sub, 1), aX = (k) => aW * k / (STU.jahre.length - 1), aY = (x) => aH - 2 - (aH - 10) * x / amx;
  const ap = first < 0 ? [] : sub.map((x, k) => (k < first ? null : `${aX(k).toFixed(1)},${aY(x).toFixed(1)}`)).filter(Boolean);
  const area = ap.length > 2 ? `<svg class="tv-area" viewBox="0 0 ${aW} ${aH + 12}"><path d="M${aX(first)},${aH} L${ap.join(' L')} L${aX(i)},${aH}Z" fill="rgba(31,95,168,.15)"/><polyline points="${ap.join(' ')}" fill="none" stroke="#1f5fa8" stroke-width="2"/>
    <text x="0" y="${aH + 11}" font-size="9.5" fill="#6b7785">${STU.jahre[first]}</text><text x="${aW}" y="${aH + 11}" font-size="9.5" fill="#6b7785" text-anchor="end">${y}</text></svg>` : '';
  const fy = Math.min(y, FIN.jahre.at(-1)), fl = FIN.leistungen.map((l) => ({ ...l, v: finVal(oid, th, l.id, fy) })), ft = fl.reduce((a, l) => a + l.v, 0);
  const split = (l1, p1, l2, c1, c2) => `<div class="tv-sp"><div class="tv-spb"><i style="width:${(100 * p1).toFixed(1)}%;background:${c1}"></i><i style="width:${(100 - 100 * p1).toFixed(1)}%;background:${c2}"></i></div><div class="tv-spl"><span><i style="background:${c1}"></i>${l1} ${pct(p1, 0)}</span><span><i style="background:${c2}"></i>${l2} ${pct(1 - p1, 0)}</span></div></div>`;
  body.innerHTML = `<p class="eyebrow">Fachbereich an der Hochschule <span>· ${esc(o.kurz || o.name)}</span></p>
    <div class="pd-h">${fbIcon(th, 26)}<h2 id="drawer-h">${esc(t.label)}</h2></div>
    <div class="pd-k sp-keep"><span><b>${fmt(v)}</b>Studierende ${sy(y)}</span><span><b>${pct(v / vo, 0)}</b>der ${esc(o.kurz || 'Hochschule')}</span><span title="Anteil an allen Studierenden des Fachbereichs an Fachhochschulen"><b>${pct(v / vt, 1)}</b>des Fachbereichs${r ? ` · Rang ${r}/${rk.length}` : ''}</span><span><b class="${(b10 || 0) >= 0 ? 'up' : 'dn'}">${b10 == null ? '–' : `${b10 >= 0 ? '+' : ''}${pct(b10, 0)}`}</b>in 10 Jahren</span></div>
    <div class="ttv sp-ttv">${area ? `<div class="tv-t">Entwicklung seit ${sy(STU.jahre[first])}</div>${area}` : ''}
      ${v ? `<div class="tv-t">Zusammensetzung</div>${split('Frauen', w / v, 'Männer', '#e8701a', '#9db4ca')}${split('Bachelor', 1 - m / v, 'Master', '#1f5fa8', '#9db4ca')}` : ''}
      ${ft ? `<div class="tv-t">Erlöse ${fy} nach Leistung · ${mio(ft, 0)} CHF</div><div class="lt-stack" style="height:18px">${fl.map((l) => (l.v > 0 ? `<i style="width:${(100 * l.v / ft).toFixed(2)}%;background:${LCOL[l.id]}" data-tip="${esc(`${l.label}: ${mio(l.v, 1)} CHF – ${pct(l.v / ft, 0)}`)}">${l.v / ft >= 0.12 ? pct(l.v / ft, 0) : ''}</i>` : '')).join('')}</div>
        <div class="tv-spl" style="flex-wrap:wrap;gap:2px 10px">${fl.map((l) => `<span><i style="background:${LCOL[l.id]}"></i>${esc(l.label)} ${mio(l.v, 0)}</span>`).join('')}</div>` : '<div class="tv-more">Keine Finanzdaten für diesen Fachbereich an der Hochschule (BFS).</div>'}</div>
    <h3 class="an-h3">Alle Fachhochschulen im Fachbereich</h3><div class="ffh-l">${rk.slice(0, 8).map(([id, n]) => `<a class="ffh-r${id === oid ? ' me' : ''}" href="#/org/${short(id)}" data-tip="${esc(`${orgById(id)?.kurz || id}: ${fmt(n)} Studierende im Fachbereich ${sy(y)}`)}">${signetImg(id, 22) || ''}<span>${esc(orgById(id)?.kurz || short(id))}</span><i><b style="width:${(100 * n / rk[0][1]).toFixed(0)}%"></b></i><em>${fmt(n)}</em></a>`).join('')}</div>
    <p class="srcline">Quellen: BFS (Studierende ${sy(y)}, Finanzen ${fy}) · Grundstudium; Klick auf eine Hochschule öffnet ihre Karte</p>`;
  d.hidden = false; $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0;
}
// any link to an FH (logo, name, chart label) opens the FH side card; the page itself via «Hochschulseite öffnen →»,
// the top navigation, breadcrumbs or Cmd/Ctrl-click
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#/org/"]'); if (!a || a.classList.contains('sp-go') || a.closest('.topbar, .band-t, .crumbs, .org-sub, nav, .results') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const rest = decodeURIComponent(a.getAttribute('href').slice(6)).split(/[/?]/); const slug = rest[0]; if (rest.length > 1 && rest[1] || !orgById(`org:${slug}`)) return;
  e.preventDefault(); e.stopPropagation(); fhDrawer(`org:${slug}`, a, a.closest('.sp')?._partner || null); }, true);

function paDrawer(o, PR, from, flt, showAll = false, lvl = 0) {
  const f = typeof flt === 'string' || !flt ? { fh: flt || null } : flt, fh = f.fh;
  const d = drawer(lvl), body = $('.dbody', d);
  document.querySelector('div.pkc[role=tooltip]')?.setAttribute('hidden', '');
  d._from = from; d._partner = o;
  const QI = new Map(o.p.map((i) => [PR[i], i])); o._ag = f.ag || null; // an FH opened from here starts with the same funder
  const all = o.p.map((i) => PR[i]).filter(Boolean).sort((a, b) => (+b[4] || 0) - (+a[4] || 0));
  const hit = (q) => (!fh || q[3].includes(fh)) && (!f.fb || pmFB(q[7]) === f.fb) && (!f.y0 || +q[4] >= f.y0);
  const active = !!(fh || f.fb || f.y0), sel = active ? all.filter(hit) : all, base = showAll || !sel.length ? all : sel;
  const ag = f.ag && base.some((q) => agK(q) === f.ag) ? f.ag : null, ps = ag ? base.filter((q) => agK(q) === ag) : base;
  const fdesc = [fh ? `mit ${esc(orgById(fh)?.kurz || fh)}` : '', f.fb ? `im Fachbereich ${esc(f.fbl || f.fb)}` : '', f.y0 ? `ab ${f.y0}` : ''].filter(Boolean).join(', '), agd = [fdesc, ag ? `gefördert von ${esc(ag)}` : ''].filter(Boolean).join(', ');
  const self = o.id.replace('org:hs:', 'org:'), isHs = !!PART?.hs?.[self], nfh = new Set(ps.flatMap((q) => q[3]).filter((f) => f !== self)).size, sum = ps.reduce((a, q) => a + (+q[5] || 0), 0);
  const ini = esc((o.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2));
  const head = o.logo ? `<img class="pa-logo${o.logo_hell ? ' dark' : ''}" src="${esc(o.logo)}" alt="" style="max-height:48px;max-width:150px">` : `<span class="pa-ini" style="width:48px;height:48px;font-size:1rem">${ini}</span>`;
  const fhs = (ids) => ids.map((x) => (orgById(x) ? `<span title="${esc(orgById(x).kurz)}">${signetImg(x, 22) || esc(orgById(x).kurz)}</span>` : '')).join('');
  const kind = o.t === 'Firma' ? 'Partnerfirma' : o.t === 'Hochschule/Forschung' ? 'Hochschule / Forschung' : 'Partnerorganisation';
  const uidF = o.uid ? o.uid.replace(/^CHE(\d{3})(\d{3})(\d{3})$/, 'CHE-$1.$2.$3') : '';
  body.innerHTML = `<p class="eyebrow sp-kind">${kind}${o.ort ? ` <span>· ${esc(o.ort)}${o.kt && !o.ort.endsWith(' ' + o.kt) ? ` ${esc(o.kt)}` : ''}</span>` : ''}</p>
    <div class="pd-h">${head}<h2 id="drawer-h">${esc(o.n)}</h2></div>
    <p class="pd-reg">${esc([o.rf, uidF ? `UID ${uidF}` : ''].filter(Boolean).join(' · '))}${o.uid ? ` · <a href="https://www.zefix.ch/de/search/entity/list?name=${uidF}&amp;searchType=exact" target="_blank" rel="noopener" title="Eintrag im Handelsregister (Zefix)">Handelsregister ↗</a> · <a href="https://www.uid.admin.ch/Detail.aspx?uid_id=${esc(o.uid)}" target="_blank" rel="noopener" title="Eintrag im UID-Register (BFS)">UID ↗</a>` : ''}${o.web ? ` · <a href="${esc(o.web)}" target="_blank" rel="noopener" title="Website (${esc(o.web_q || '')})">${esc(o.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))} ↗</a>` : ''}</p>
    ${active ? `<p class="pd-flt">${showAll || !sel.length ? `Alle ${fmt(all.length)} Projekte · <button type="button" data-all="0">nur ${fmt(sel.length)} ${fdesc}</button>` : `${fmt(sel.length)} von ${fmt(all.length)} Projekten ${fdesc} · <button type="button" data-all="1">alle zeigen</button>`}</p>` : ''}
    <div class="pd-k sp-keep"><span><b>${fmt(ps.length)}</b>${ag ? `von ${fmt(base.length)} Projekten` : `${ps.length === 1 ? 'Projekt' : 'Projekte'}${isHs ? '' : ' mit Hochschulen'}`}</span><span><b>${fmt(nfh)}</b>${isHs ? 'andere ' : ''}${nfh === 1 ? 'Hochschule' : 'Hochschulen'}</span>${sum ? `<span><b>${chfR(sum).replace('CHF ', '')}</b>CHF bewilligt</span>` : ''}<a class="pd-prof sp-go" href="#/partner/${encodeURIComponent(o.id)}">${o.t === 'Firma' ? 'Firmenprofil' : 'Profil'} →</a></div>
    <h3 class="an-h3">Überblick</h3>
    <div class="pd-ov">${pdYears(all, active || ag ? (q) => (!active || hit(q)) && (!ag || agK(q) === ag) : null, agd)}
      <div class="pd-gg"></div></div>
    ${isHs ? '<p class="small muted pd-mit"></p>' : ''}${pdWith(o, ps, fh)}
    <h3 class="an-h3">Projekte <span class="sp-n">${fmt(ps.length)}</span>${(active && !showAll && sel.length) || ag ? ` <span class="sp-q">${active && !showAll && sel.length ? agd : `gefördert von ${esc(ag)}`}</span>` : ''}</h3>
    <ul class="pd-pl">${ps.map((q) => `<li class="pd-pj${active && !hit(q) ? ' pd-o' : ''}" data-prj="${QI.get(q)}" tabindex="0" role="button" aria-label="Projekt öffnen: ${esc(q[2] || q[0])}"><span class="pd-y">${esc(q[4] || '–')}<span class="pd-f">${fhs(q[3])}</span></span><div><b title="${esc(q[2] || q[0])}">${esc(q[2] || q[0])}</b>
      <span class="pd-m">${q[6] ? `<span>${esc(q[6])}</span>` : ''}${q[5] ? `<span>${chfR(+q[5])}</span>` : ''}${q[7] ? `<span>${esc(q[7])}</span>` : ''}<span>${arLink({ nr: q[0], aid: q[1] })}</span></span></div></li>`).join('')}</ul>
    <p class="srcline">Quelle: <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS</a>; bewilligter Betrag für das ganze Projekt (alle Beteiligten). Firma: UID-Register (BFS).</p>`;
  // a Hochschule: how many of its projects name a partner organisation – the number of the list on the partner page
  { const m = $('.pd-mit', body); if (m) { const mine = new Set(ps), S = new Set(); (PART?.orgs || []).forEach((x) => { if (x.id === o.id) return; const t = x.id.startsWith('org:hs:') && x.id.replace('org:hs:', 'org:'); x.p.forEach((i) => { if (mine.has(PR[i]) && t !== self) S.add(i); }); });
    m.innerHTML = `<b>${fmt(S.size)}</b> der ${fmt(ps.length)} Projekte nennen Partnerorganisationen, bei ${fmt(ps.length - S.size)} steht in ARAMIS keine.`; } }
  body.querySelectorAll('.sp-more').forEach((b) => (b.onclick = () => { body.querySelectorAll(`.${b.dataset.more} li[hidden]`).forEach((x) => { x.hidden = false; }); b.remove(); }));
  body.querySelectorAll('.pd-flt button').forEach((x) => (x.onclick = () => paDrawer(o, PR, from, f, x.dataset.all === '1', +d.dataset.l)));
  agFilter($('.pd-gg', body), base, agK, ag, (k) => { const y = d.scrollTop; paDrawer(o, PR, from, { ...f, ag: k }, showAll, +d.dataset.l); d.scrollTop = y; });
  // a co-partner opens its own side panel one level deeper (same filter); a project opens the project panel
  body.querySelectorAll('.pd-co a').forEach((x) => (x.onclick = (e) => { if (e.metaKey || e.ctrlKey) return;
    const id = decodeURIComponent(x.getAttribute('href').slice('#/partner/'.length)), n = (PART?.orgs || []).find((y) => y.id === id); if (!n) return;
    e.preventDefault(); e.stopPropagation(); paDrawer(n, PR, x, { ...f, ag }); }));
  body.querySelectorAll('.pd-pj').forEach((li) => { const go = (e) => { if (e.target.closest('a')) return;
    body.querySelectorAll('.pd-pj.sel').forEach((y) => y.classList.remove('sel')); li.classList.add('sel'); openPaProject(+li.dataset.prj); };
    li.onclick = go; li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } }; });
  d.hidden = false; $('#drawer-bg').hidden = false; if (!showAll) { $('.dclose', d).focus({ preventScroll: true, focusVisible: false }); d.scrollTop = 0; }
}

// Partnerkarte (UC-PA-01, K-PAR-01): partners grouped by official region – Grossregion, Kanton, Bezirk, Gemeinde – depending on the
// zoom; each group sits at the centre of its region and shows the number of partners, a ring the share of each class (K-PAR-02).
// Deep zoom: single partners with their logo around their municipality. Hochschulen (FH, universities, ETH domain): logo plates
// on the frame of the map, outside Switzerland in the full view, with a line to their seat – a click selects one.
// reset button of a selection bar: circular arrow, «Zurücksetzen», number of active choices; the tooltip names what is cleared
const RESET_IC = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const tkReset = (n, what) => `<button type="button" class="tk-reset" data-x="all" title="${esc(what)}" aria-label="${esc(what)}">${RESET_IC}<span>Zurücksetzen</span>${n > 1 ? `<i>${n}</i>` : ''}</button>`;
const PA_K = { F: ['Firmen (UID)', '#257de0', 'Firmen und Organisationen mit Eintrag im UID-Register'],
  H: ['Hochschulen / Forschung', '#f47230', 'Universitäten, ETH-Bereich, Universitätsspitäler und weitere Forschungsinstitute'],
  A: ['Ämter', '#00b894', 'Bund, Kantone, Gemeinden, Zweckverbände und ihre Verwaltungen'],
  O: ['Andere', '#9aa5ad', 'Verbände, Vereine, Stiftungen und Firmen ohne Treffer im UID-Register'] };
const OE_K = { Bund: ['Bund', '#c0392b', 'Bund'], Kanton: ['Kantonen', '#00806a', 'Kanton'], Gemeinde: ['Gemeinden', '#5b6fb5', 'Stadt oder Gemeinde'] };
// projects of one public office or of all offices at one place, as named on the FH project pages (K-PAR-05)
function oeDrawer(name, xs, from, geber) {
  const d = drawer(), body = $('.dbody', d); document.querySelector('div.pkc[role=tooltip]')?.setAttribute('hidden', ''); d._from = from;
  let ps = [...new Set(xs.flatMap((x) => x.ps))].sort((a, b) => (+b[2] || 0) - (+a[2] || 0)), fh = {}; let N = 40, all = ps, ag = null;
  const own = xs.length > 1 ? [] : [xs[0].g[1]], keys = (p) => p[4].map((g) => geber[g][1]).filter((n) => !own.includes(n));
  const paint = () => { ps = ag ? all.filter((p) => keys(p).includes(ag)) : all; fh = {}; ps.forEach((p) => { fh[p[1]] = (fh[p[1]] || 0) + 1; }); body.innerHTML = `<p class="eyebrow sp-kind">Öffentliche Stellen laut Projektseiten der FH</p><h2 id="drawer-h">${esc(name)}</h2>
    <div class="pd-k sp-keep"><span><b>${fmt(ps.length)}</b>${ag ? `von ${fmt(all.length)} Projekten` : ps.length === 1 ? 'Projekt' : 'Projekte'}</span><span><b>${fmt(Object.keys(fh).length)}</b>FH</span></div>
    <div class="pd-gg"></div>
    <h3 class="an-h3">Fachhochschulen</h3><div class="pd-fhg">${Object.entries(fh).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<a class="pd-fc" href="#/org/${short(f)}" title="${esc(orgById(f)?.kurz || f)}: ${n}"><span>${signetImg(f, 18) || esc(orgById(f)?.kurz || f)}</span><b>${fmt(n)}</b></a>`).join('')}</div>
    <h3 class="an-h3">Projekte <span class="sp-n">${fmt(ps.length)}</span></h3><ul class="pd-pl">${ps.slice(0, N).map((p, i) => `<li class="pd-pj" data-i="${i}" data-fhp="${esc(`${p[1]}|${p[3]}`)}" tabindex="0" role="button" aria-label="Projekt öffnen: ${esc(p[0])}"><span class="pd-y">${esc(p[2] || '–')}<span class="pd-f">${signetImg(p[1], 22) || esc(orgById(p[1])?.kurz || '')}</span></span><div><b>${esc(p[0])}</b><span class="pd-m">${p[4].slice(0, 3).map((g) => `<span>${esc(geber[g][1])}</span>`).join('')}${p[4].length > 3 ? `<span>+ ${p[4].length - 3}</span>` : ''}</span></div></li>`).join('')}</ul>
    ${ps.length > N ? `<button type="button" class="btn sm oe-m">Weitere zeigen (${fmt(ps.length - N)})</button>` : ''}
    <p class="note">Die FH nennen diese Stellen als Geld- oder Auftraggeber. Beträge stehen auf den Projektseiten nicht.</p>`;
    agFilter($('.pd-gg', body), all, keys, ag, (k) => { const y = d.scrollTop; ag = k; N = 40; paint(); d.scrollTop = y; }, xs.length > 1 ? 'Stellen am Ort und weitere Geldgeber' : 'Weitere genannte Stellen'); };
  paint(); d.hidden = false; $('#drawer-bg').hidden = false; d.scrollTop = 0;
  body.onclick = (e) => { if (e.target.closest('.oe-m')) { N += 200; paint(); return; } const b = e.target.closest('.pd-pj'); if (b) { const p = ps[+b.dataset.i];
    body.querySelectorAll('.pd-pj.sel').forEach((y) => y.classList.remove('sel')); b.classList.add('sel'); document.querySelector('div.pkc[role=tooltip]')?.setAttribute('hidden', ''); openFhProject(orgById(p[1]), p[3], b); } };
  body.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.pd-pj')) { e.preventDefault(); e.target.click(); } };
}
const PA_ICON = { F: '<path d="M3 21V10l5 3v-3l5 3v-3l5 3V4h3v17z"/>', H: '<path d="M1.5 9 12 4l10.5 5L12 14z"/><path d="M6 11.5v4.5c3.5 2.5 8.5 2.5 12 0v-4.5"/>',
  A: '<path d="M3 20.5h18M4.5 9.5h15M12 3.5l8.5 4.5h-17z"/><path d="M6.5 10v8M10.5 10v8M13.5 10v8M17.5 10v8"/>', O: '<circle cx="7" cy="9" r="3"/><circle cx="17" cy="9" r="3"/><path d="M2 20c.5-3.5 2.5-5.5 5-5.5s4.5 2 5 5.5M12 20c.5-3.5 2.5-5.5 5-5.5s4.5 2 5 5.5"/>' };
const paK = (o) => o.k || (o.t === 'Firma' ? 'F' : o.t === 'Hochschule/Forschung' ? 'H' : 'O');
// who funds a set of projects: up to four funding bodies by number of projects, the rest as «weitere» (ARAMIS names one body per project)
const AGN = { INNOSUISSE: 'Innosuisse', 'EU FRP': 'EU-Rahmenprogramme', 'ASTRA SBT': 'ASTRA', 'ACW (ina)': 'Agroscope', MCH: 'MeteoSchweiz', SWISSTOPO: 'swisstopo' };
const AGC = { Innosuisse: '#3d7bbf', SNF: '#c2563a', 'EU-Programme': '#8a5cc4', 'EU-Rahmenprogramme': '#8a5cc4', COST: '#b79bdc' }, AGB = ['#2f8a57', '#6fb58c', '#a9d3bb', '#1d5c39'];
const agK = (q) => (q[6] ? AGN[q[6]] || q[6] : 'ohne Angabe');
// funder filter of the side cards (M-13): bar and legend as buttons; one click filters the whole card, a second one clears it.
// qs: projects · key(q): one name or a list of names · sel: chosen funder or null · onSel(name|null)
function agFilter(box, qs, key, sel, onSel, label = 'Fördernde Stelle') {
  if (!box) return; const by = {}; qs.forEach((q) => { new Set([].concat(key(q))).forEach((k) => { if (k) by[k] = (by[k] || 0) + 1; }); });
  const L = Object.entries(by).sort((a, b) => (a[0] === 'ohne Angabe') - (b[0] === 'ohne Angabe') || b[1] - a[1]); if (!L.length) { box.innerHTML = ''; return; } const one = L.length === 1;
  const N = L.length > 5 ? 4 : L.length, open = box._open || L.findIndex(([k]) => k === sel) >= N; let b = 0;
  const S = L.map(([k, v], i) => [k, v, AGC[k] || (k === 'ohne Angabe' ? '#d9dee3' : i < N ? AGB[b++ % 4] : '#aab3bb')]), nR = L.length - N, vR = S.slice(N).reduce((a, x) => a + x[1], 0);
  const seg = ([k, v, c]) => `<i style="flex:${v};background:${c}" class="${sel && sel !== k ? 'off' : ''}" data-ag="${esc(k)}" title="${esc(`${k}: ${fmt(v)} ${v === 1 ? 'Projekt' : 'Projekte'}`)}"></i>`;
  box.innerHTML = `<div class="pd-lb">${label} · Projekte <span class="pd-mx">${sel || one ? '' : '· Klick filtert'}</span>${sel ? '<button type="button" class="agf-x" data-ag="">Filter aufheben ×</button>' : ''}</div>
    <span class="pkc-bar">${S.slice(0, N).map(seg).join('')}${nR ? (open ? S.slice(N).map(seg).join('') : `<i style="flex:${vR};background:#aab3bb" class="${sel ? 'off' : ''}"></i>`) : ''}</span>
    <span class="agf-l">${S.slice(0, open ? S.length : N).map(([k, v, c]) => `<button type="button" data-ag="${esc(k)}" ${one ? 'disabled' : `aria-pressed="${sel === k}"`}><i style="background:${c}"></i>${esc(k)} <b>${fmt(v)}</b></button>`).join('')}${nR ? `<button type="button" class="agf-m">${open ? 'weniger' : `${nR} weitere ${fmt(vR)}`} ${open ? '▴' : '▾'}</button>` : ''}</span>`;
  box.classList.add('agf');
  box.onclick = one ? null : (e) => { if (e.target.closest('.agf-m')) { box._open = !open; if (open && L.findIndex(([k]) => k === sel) >= N) { onSel(null); return; } agFilter(box, qs, key, sel, onSel, label); return; }
    const t = e.target.closest('[data-ag]'); if (!t) return; e.stopPropagation(); const k = t.dataset.ag; onSel(k && k !== sel ? k : null); };
}
function agBar(qs) {
  const by = {}; qs.forEach((q) => { const g = q[6], k = g ? AGN[g] || g : 'ohne Angabe'; by[k] = (by[k] || 0) + 1; });
  const L = Object.entries(by).sort((a, b) => b[1] - a[1]), top = L.length > 5 ? L.slice(0, 4) : L, rest = L.slice(top.length).reduce((a, [, v]) => a + v, 0); let b = 0;
  const S = top.map(([k, v]) => [k, v, AGC[k] || (k === 'ohne Angabe' ? '#d9dee3' : AGB[b++ % 4])]); if (rest) S.push([`${L.length - top.length} weitere`, rest, '#aab3bb']);
  return `<span class="pkc-bar">${S.map(([, v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('')}</span><span class="pkc-lg">${S.map(([k, v, c]) => `<span><i style="background:${c}"></i>${esc(k)} ${fmt(v)}</span>`).join('')}</span>`;
}
async function pmMap(el, K, byId, PR, api) {
  const g = K ? await loadGeo() : null;
  if (!K || !g || !K.reg) return null;
  const SEAT = new Map(K.p.map(([id, x, y, , gm, bz, kt]) => [id, { x, y, gm, bz, kt }]));
  const GR_OF = {}; Object.entries(K.reg.gr).forEach(([k, v]) => v[3].forEach((kt) => { GR_OF[kt] = k; }));
  const HS = (K.hs || []).filter(([h]) => orgById(h));
  const hsLogo = (h) => { const o = orgById(h), u = META?.uni_logos?.[short(h)]; return o?.signet ? { src: o.signet.datei, dark: false } : u ? { src: u.datei, dark: !!u.hell } : null; };
  const B0 = [-150, -105, 1300, 1300 * K.h / K.w]; // full view with a frame around Switzerland for the plates
  let VB = [...B0], items = [], st = { sel: null, hostOk: () => true, txt: '' }, svg, lay, hsl, raf = 0, anim = 0, hov = null, pin = null;
  const LV = [['gr', 'Grossregion'], ['kt', 'Kanton'], ['bz', 'Bezirk'], ['gm', 'Gemeinde']];
  const level = () => (VB[2] > B0[2] * 0.62 ? 0 : VB[2] > B0[2] * 0.3 ? 1 : VB[2] > B0[2] * 0.12 ? 2 : VB[2] > B0[2] * 0.045 ? 3 : 4);
  card(el, { title: 'Wo sitzen die Partner?', sub: '<span class="pm-sub"></span>', kz: ['K-PAR-01', 'K-PAR-02', 'K-PAR-05'], src: ['aramis', 'uid-register'],
    srcline: `${AR_SRC} · Sitz: <a href="https://www.uid.admin.ch" target="_blank" rel="noopener">UID-Register (BFS)</a>, sonst Ort laut ARAMIS · Regionen: Grossregionen (BFS), Kantone, Bezirke und Gemeinden laut <a href="https://www.swisstopo.admin.ch" target="_blank" rel="noopener">swisstopo</a> swissBOUNDARIES3D (Stand 2024) · Hochschulen am Hauptsitz · Logos von den Websites der Organisationen · ${fmt(K.stand.ohne_ort + (K.stand.ohne_ort_aramis || 0))} Partner ohne Ort fehlen · Bund, Kantone, Gemeinden: Projektseiten der FH, am Ort der Verwaltung`,
    draw: (b) => {
      b.innerHTML = `<div class="pm-wrap"><div class="pm-lvl" aria-live="polite"></div><div class="pm-zoom"><button type="button" data-z="1.5" aria-label="hineinzoomen">+</button><button type="button" data-z="0.667" aria-label="herauszoomen">−</button><button type="button" data-z="0" aria-label="ganze Schweiz">⤢</button></div>
        <svg class="pm" viewBox="${VB.join(' ')}" role="img" aria-label="Karte der Partner der Hochschulen, nach Regionen zusammengefasst"><defs><clipPath id="pmclip"><circle r=".9"/></clipPath></defs>
        ${g.kantone.map((c) => `<path d="${c.d}" class="pm-kt"/>`).join('')}${g.seen.map((c) => `<path d="${c.d}" class="pm-lake"/>`).join('')}
        ${g.land.map((c) => `<path d="${c.d}" class="pm-land"/>`).join('')}<g class="pm-dl"></g><g class="pm-lay"></g><g class="pm-hll"></g><g class="pm-hsl"></g></svg>
        <p class="pm-hint">Kreis = Anzahl Partner in der Region (Grossregion → Kanton → Bezirk → Gemeinde, je nach Zoom) · Ring = Anteil je Art · Klick auf einen Kreis filtert die Liste auf die Region und zoomt hinein · Schild am Rand = Hochschule mit Linie zum Sitz, Klick wählt sie</p></div>`;
      svg = $('svg.pm', b); lay = $('.pm-lay', svg); hsl = $('.pm-hsl', svg);
      const pt = (e) => { const r = svg.getBoundingClientRect(); return [VB[0] + (e.clientX - r.left) / r.width * VB[2], VB[1] + (e.clientY - r.top) / r.height * VB[3]]; };
      $('.pm-zoom', b).onclick = (e) => { const z = e.target.closest('button'); if (z) zoomTo(+z.dataset.z ? fit(VB[0] + VB[2] / 2, VB[1] + VB[3] / 2, VB[2] / +z.dataset.z) : [...B0]); };
      // gradual wheel zoom: proportional to the wheel/trackpad distance (a trackpad fires many small events), at most ±12 % per event
      svg.addEventListener('wheel', (e) => { e.preventDefault(); const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, [x, y] = pt(e), w = clampW(VB[2] * Math.min(1.12, Math.max(0.89, Math.exp(dy * 0.0012))));
        VB = clampVB([x - (x - VB[0]) * w / VB[2], y - (y - VB[1]) * w / VB[2], w, w * K.h / K.w]); paint(); }, { passive: false });
      svg.addEventListener('mouseover', (e) => { const h = e.target.closest('.pm-hs, .pm-hsd'); if (h && st.stat && !h._t) { h._t = 1; h.dataset.tip = hsTip(h.dataset.h); } });
      let drag = null;
      svg.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, vb: [...VB], m: false }; });
      addEventListener('pointermove', (e) => { if (!drag) return; const r = svg.getBoundingClientRect();
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.m = true;
        if (drag.m) { VB = clampVB([drag.vb[0] - (e.clientX - drag.x) / r.width * VB[2], drag.vb[1] - (e.clientY - drag.y) / r.height * VB[3], VB[2], VB[3]]); paint(); } });
      addEventListener('pointerup', () => { if (drag?.m) svg.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }); drag = null; });
      svg.addEventListener('click', (e) => {
        const h = e.target.closest('.pm-hs, .pm-hsd'); if (h) { api.pick(h.dataset.h); return; }
        const c = e.target.closest('.pm-cl'); if (c) { const cc = lay._C[+c.dataset.c], lk = LV[Math.min(level(), 3)][0]; api.region?.({ key: lk, rk: String(cc.rk), name: cc.name, ka: lk === 'gr' ? '' : K.reg.kt[cc.m[0].kt]?.[2] || '' }); const m = cc.m, xs = m.map((t) => t.x), ys = m.map((t) => t.y);
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), lv = level();
          // into the region: at least one level deeper, at most so far that its partners fill the view
          const nextW = [B0[2] * 0.5, B0[2] * 0.22, B0[2] * 0.09, B0[2] * 0.035][lv] || VB[2] / 2;
          zoomTo(fit((x0 + x1) / 2, (y0 + y1) / 2, Math.min(nextW, Math.max((x1 - x0) * 1.6, (y1 - y0) * 1.6 * K.w / K.h, B0[2] * 0.03)))); return; }
        const oe = e.target.closest('.pm-oe'); if (oe) { st.pickOe?.(st.oe[+oe.dataset.o], oe); return; }
        const a = e.target.closest('.pm-b'); if (a) { e.preventDefault(); const o = byId[a.dataset.id]; if (o) { pin = o.id; mark(); paDrawer(o, PR, a, api.flt()); } } });
      new ResizeObserver(() => paint()).observe(svg);
    } });
  const clampW = (w) => Math.min(B0[2], Math.max(B0[2] / 70, w));
  const clampVB = ([x, y, w, h]) => [Math.min(Math.max(x, B0[0]), B0[0] + B0[2] - w), Math.min(Math.max(y, B0[1]), B0[1] + B0[3] - h), w, h];
  const fit = (cx, cy, w) => { w = clampW(w); const h = w * K.h / K.w; return clampVB([cx - w / 2, cy - h / 2, w, h]); };
  function zoomTo(T) { // smooth viewBox animation; the region level changes on the way
    const S = [...VB], t0 = performance.now(), D = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750; cancelAnimationFrame(anim);
    const step = (t) => { const k = D ? Math.min(1, (t - t0) / D) : 1, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      VB = S.map((v, i) => v + (T[i] - v) * e); render(); if (k < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step); }
  function paint() { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }
  function bubble(t, x, y, r) { const o = t.o, col = PA_K[paK(o)][1];
    return `<g class="pm-b${st.inReg && !st.inReg(o.id) ? ' out' : ''}" data-id="${esc(o.id)}" data-pa="${esc(o.id)}" data-pan="${t.n}" transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${r.toFixed(3)})" tabindex="0" aria-label="${esc(o.n)}">${o.logo
      ? `<circle class="pm-bg${o.logo_hell ? ' dark' : ''}" r="1"/><image href="${esc(o.logo)}" ${pmBox(o.logo_ar)} preserveAspectRatio="xMidYMid meet" clip-path="url(#pmclip)"/>`
      : `<circle class="pm-c" r="1" style="fill:${col}"/><text class="pm-t" y=".3">${esc((o.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2))}</text>`}<circle class="pm-ring" r="1" style="stroke:${col}" vector-effect="non-scaling-stroke"/></g>`; }
  // hover of a group: partners, distinct projects and CHF volume in the selection, share per class, the five most active partners
  let TIPS = new Map();
  // projects per start year as thin columns, 2000 → today; the busiest year is named
  const yrs = (pj, ys) => { const by = {}; (ys || [...pj].map((i) => PR[i][4])).forEach((v) => { const y = +v; if (y) by[y] = (by[y] || 0) + 1; }); const ks = Object.keys(by); if (!ks.length) return '';
    const Y1 = Math.max(new Date().getFullYear(), ...ks.map(Number)), Y0 = Math.min(2000, ...ks.map(Number)), W = 300, H = 30, bw = W / (Y1 - Y0 + 1), mx = Math.max(...Object.values(by));
    const top = ks.reduce((a, b) => (by[b] > by[a] ? b : a));
    return `<div class="tv-t">Projekte nach Startjahr${mx > 1 ? ` <span class="pm-yn">am meisten ${top}: ${by[top]}</span>` : ''}</div><svg class="pm-yr" viewBox="0 0 ${W} ${H + 12}" width="${W}" height="${H + 12}" aria-hidden="true">
      ${Object.entries(by).map(([y, v]) => { const h = Math.max(2, H * v / mx); return `<rect x="${((y - Y0) * bw + 0.5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1.5, bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1"${mx > 1 && +y === +top ? ' class="mx"' : ''}/>`; }).join('')}
      <line x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}"/><text x="0" y="${H + 11}">${Y0}</text><text x="${W}" y="${H + 11}" text-anchor="end">${Y1}</text></svg>`; };
  const ags = (pj) => { const L = [...pj].map((i) => PR[i]); return L.length ? `<div class="tv-t">Fördernde Stelle <span class="pm-yn">Projekte mit Partnern, laut ARAMIS</span></div>${agBar(L)}` : ''; };
  // all projects of the Hochschule by source: SNF, EU and foundations name no partners we can place on the map, so they are not in the figures above
  const qus = (h, D) => { const N = PQN?.n[short(h)]; if (!N || D.fbOn) return ''; const v = N.map((c) => Object.entries(c).reduce((a, [y, k]) => a + (!D.y0 || +y >= D.y0 ? k : 0), 0)); if (!v.some(Boolean)) return ''; const C = [...PKSRC5.map((x) => x[1]), '#b8901f'];
    return `<div class="tv-t">Alle Projekte nach Quelle <span class="pm-yn">auch ohne Partner</span></div><span class="pkc-bar">${v.map((k, i) => (k ? `<i style="flex:${k};background:${C[i]}"></i>` : '')).join('')}</span><span class="pkc-lg">${v.map((k, i) => (k ? `<span><i style="background:${C[i]}"></i>${['FH-Seite', 'ARAMIS', 'SNF', 'EU', 'Stiftungen', 'Aufträge (simap)'][i]} ${fmt(k)}</span>` : '')).join('')}</span>`; };
  // hover over the plate of a Hochschule: who it is, how much, with whom; built on first hover, same count as the list after a click
  const HTY = { FH: 'Fachhochschule', UH: 'Universität', ETH: 'ETH-Bereich' };
  function hsTip(h) {
    const ck = `hs|${h}`; if (TIPS.has(ck)) return TIPS.get(ck);
    const o = orgById(h), D = st.stat(h), n = D.L.length, np = D.pj.length, sel = st.sel === h, lg = hsLogo(h), chf = D.pj.reduce((a, i) => a + (+PR[i][5] || 0), 0);
    const cnt = { F: 0, H: 0, A: 0, O: 0 }; D.L.forEach(([x]) => { cnt[paK(x)]++; }); const ks = Object.keys(PA_K).filter((k) => cnt[k]);
    const nh = D.L.filter(([x]) => !(x.id.startsWith('org:hs:') && orgById(x.id.replace('org:hs:', 'org:')))), top = nh.slice(0, 4), tmx = top[0]?.[1] || 1;
    const fl = (st.flt || []).filter(([k, v]) => k !== 'Hochschule' && !/^alle/.test(v));
    const plg = (x) => (x.logo ? `<img class="pac-logo${x.logo_hell ? ' dark' : ''}" src="${esc(x.logo)}" alt="" style="width:34px;height:18px;object-fit:contain">` : `<i class="pac-k" style="background:${PA_K[paK(x)][1]};margin:0 13px"></i>`);
    const html = `<div class="ttv pm-tt pm-ht2"><div class="pm-hh">${lg ? `<span class="pm-hl${lg.dark ? ' dark' : ''}"><img src="${esc(lg.src)}" alt=""></span>` : ''}<div><b>${esc(o.name || o.kurz)}</b><span>${HTY[D.typ] || 'Hochschule'}${o.name && o.name !== o.kurz ? ` · ${esc(o.kurz)}` : ''}</span></div></div>
      ${fl.length ? `<div class="pm-flt">${fl.map(([k, v]) => `<span><small>${esc(k)}</small> ${esc(v)}</span>`).join('')}</div>` : ''}
      ${np ? `<div class="pm-kpi"><div><b>${fmt(n)}</b><span>Partner</span></div><div><b>${fmt(np)}</b><span>Projekte mit Partnern</span></div><div><b>${chf >= 1e6 ? `${fmt(chf / 1e6, 1)} Mio.` : `${fmt(Math.round(chf / 1e3))}'000`}</b><span>CHF bewilligt</span></div></div>
      ${yrs(D.pj)}
      ${ags(D.pj)}
      ${qus(h, D)}
      ${n ? `<div class="tv-t">Art der Partner</div><span class="pkc-bar">${ks.map((k) => `<i style="flex:${cnt[k]};background:${PA_K[k][1]}"></i>`).join('')}</span><span class="pkc-lg">${ks.map((k) => `<span><i style="background:${PA_K[k][1]}"></i>${esc(PA_K[k][0])} ${fmt(cnt[k])}</span>`).join('')}</span>` : ''}
      ${D.co.length ? `<div class="tv-t">Andere Hochschulen <span class="pm-yn">gemeinsame Projekte</span></div><div class="pm-co">${D.co.slice(0, 6).map(([x, v]) => `<span>${signetImg(x, 30) || esc(orgById(x).kurz)}<b>${fmt(v)}</b></span>`).join('')}${D.co.length > 6 ? `<span class="m">+${D.co.length - 6}</span>` : ''}</div>` : ''}
      ${top.length ? `<div class="tv-t">Aktivste weitere Partner <span class="pm-yn">gemeinsame Projekte</span></div>${top.map(([x, v]) => `<div class="tv-fh ofb"><span class="tv-lg">${plg(x)}<small>${esc(x.n)}</small></span><div class="tv-fb"><i style="width:${(100 * v / tmx).toFixed(0)}%;background:${PA_K[paK(x)][1]}"></i></div><b>${fmt(v)}</b><em></em></div>`).join('')}` : ''}` : '<p class="pkc-none">Keine Projekte für diese Filter.</p>'}
      <div class="pkc-f"><span class="pkc-go">${sel ? 'Gewählt – Klick hebt die Wahl auf' : 'Klick: Partner dieser Hochschule zeigen →'}</span></div></div>`;
    TIPS.set(ck, html); return html;
  }
  // public offices at one place: coat of arms, projects per year, offices, FH and the latest projects (same layout as the region card)
  function oeTip(o) {
    const ck = `oe|${o.name}`; if (TIPS.has(ck)) return TIPS.get(ck);
    const ps = [...new Set(o.xs.flatMap((x) => x.ps))].sort((a, b) => (+b[2] || 0) - (+a[2] || 0)), fh = {}; ps.forEach((p) => { fh[p[1]] = (fh[p[1]] || 0) + 1; });
    const fl = Object.entries(fh).sort((a, b) => b[1] - a[1]), xs = o.xs.slice().sort((a, b) => b.ps.length - a.ps.length), mx = xs[0].ps.length, ly = +ps[0][2] || 0;
    const nm = (x) => (x.g[2] === 'Gemeinde' ? `Stadt oder Gemeinde ${x.g[1]}` : x.g[1]);
    const html = `<div class="ttv pm-tt"><div class="pm-rh">${o.kt ? `<img class="wap" src="img/wappen/${esc(o.kt)}.svg" alt="Wappen ${esc(o.kt)}">` : ''}<b>${esc(o.name)}</b>${o.kt ? `<span>${esc(o.kt)}</span>` : ''}</div>
      ${st.flt?.length ? `<div class="pm-flt">${st.flt.map(([k, v]) => `<span><small>${esc(k)}</small> ${esc(v)}</span>`).join('')}</div>` : ''}
      <div class="pm-kpi"><div><b>${fmt(ps.length)}</b><span>${ps.length === 1 ? 'Projekt' : 'Projekte'}</span></div><div><b>${fmt(xs.length)}</b><span>${xs.length === 1 ? 'Stelle' : 'Stellen'}</span></div>${ly ? `<div><b>${ly}</b><span>${ps.length === 1 ? 'Start' : 'letzter Start'}</span></div>` : ''}</div>
      ${ps.length > 1 ? yrs(null, ps.map((p) => p[2])) : ''}
      <div class="tv-t">Öffentliche Stellen <span class="pm-yn">Projekte</span></div>${xs.slice(0, 5).map((x) => `<div class="tv-fh ofb oe-r"><span class="tv-lg"><small>${esc(nm(x))}</small></span><div class="tv-fb"><i style="width:${(100 * x.ps.length / mx).toFixed(0)}%;background:${OE_K[x.g[2]][1]}"></i></div><b>${fmt(x.ps.length)}</b><em></em></div>`).join('')}${xs.length > 5 ? `<div class="tv-more">und ${fmt(xs.length - 5)} weitere</div>` : ''}
      <div class="tv-t">Fachhochschulen <span class="pm-yn">Projekte</span></div><div class="pm-co">${fl.map(([x, v]) => `<span>${signetImg(x, 30) || esc(orgById(x)?.kurz || x)}<b>${fmt(v)}</b></span>`).join('')}</div>
      <div class="tv-t">${ps.length > 3 ? 'Neueste Projekte' : ps.length === 1 ? 'Projekt' : 'Projekte'}</div>${ps.slice(0, 3).map((p) => `<div class="oe-t"><small>${esc(p[2] || '–')}</small><span>${esc(p[0])}</span></div>`).join('')}
      <div class="pkc-f"><span class="pkc-go">Klick: alle Projekte in der Seitenkarte →</span></div></div>`;
    TIPS.set(ck, html); return html;
  }
  function clTip(c, where, key, cnt) {
    const ck = `${key}|${c.rk}`; if (TIPS.has(ck)) return TIPS.get(ck);
    const n = c.m.length, pj = new Set(); c.m.forEach((t) => (t.o.p || []).forEach((i) => { if (!st.okP || st.okP[i]) pj.add(i); }));
    let chf = 0; pj.forEach((i) => { chf += +PR[i][5] || 0; });
    const lvl = { gr: 'Grossregion', kt: 'Kanton', bz: 'Bezirk', gm: 'Gemeinde' }[key], ka = key === 'gr' ? '' : K.reg.kt[c.m[0].kt]?.[2] || ''; // canton abbreviation → coat of arms
    const top = c.m.slice(0, 5), tmx = top[0]?.n || 1;
    const lg = (o) => (o.logo ? `<img class="pac-logo${o.logo_hell ? ' dark' : ''}" src="${esc(o.logo)}" alt="" style="width:34px;height:18px;object-fit:contain">` : `<i class="pac-k" style="background:${PA_K[paK(o)][1]};margin:0 13px"></i>`);
    const html = `<div class="ttv pm-tt"><div class="pm-rh">${ka ? `<img class="wap" src="img/wappen/${ka}.svg" alt="Wappen ${esc(ka)}">` : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'}<b>${esc(key === 'kt' ? ka : where)}</b>${key === 'kt' ? '' : `<span>${lvl}${ka ? ` · ${esc(ka)}` : ''}</span>`}</div>
      ${st.flt ? `<div class="pm-flt">${st.flt.map(([k, v]) => `<span><small>${esc(k)}</small> ${esc(v)}</span>`).join('')}</div>` : ''}
      <div class="pm-kpi"><div><b>${fmt(n)}</b><span>Partner</span></div><div><b>${fmt(pj.size)}</b><span>Projekte</span></div><div><b>${chf >= 1e6 ? `${fmt(chf / 1e6, 1)} Mio.` : `${fmt(Math.round(chf / 1e3))}'000`}</b><span>CHF bewilligt</span></div></div>
      ${yrs(pj)}
      ${ags(pj)}
      <div class="tv-t">Art der Partner</div><span class="pkc-bar">${Object.keys(PA_K).filter((k) => cnt[k]).map((k) => `<i style="flex:${cnt[k]};background:${PA_K[k][1]}"></i>`).join('')}</span>
      <span class="pkc-lg">${Object.keys(PA_K).filter((k) => cnt[k]).map((k) => `<span><i style="background:${PA_K[k][1]}"></i>${esc(PA_K[k][0])} ${fmt(cnt[k])}</span>`).join('')}</span>
      <div class="tv-t">aktivste Partner · gemeinsame Projekte</div>${top.map((t) => `<div class="tv-fh ofb"><span class="tv-lg">${lg(t.o)}<small>${esc(t.o.n)}</small></span><div class="tv-fb"><i style="width:${(100 * t.n / tmx).toFixed(0)}%;background:${PA_K[paK(t.o)][1]}"></i></div><b>${fmt(t.n)}</b><em></em></div>`).join('')}
      ${n > 5 ? `<div class="tv-more">und ${fmt(n - 5)} weitere</div>` : ''}<div class="pkc-f"><span class="pkc-go">Klick: Liste auf diese Region filtern und hineinzoomen →</span></div></div>`;
    TIPS.set(ck, html); return html;
  }
  function render() {
    if (!svg) return;
    svg.setAttribute('viewBox', VB.map((v) => v.toFixed(2)).join(' '));
    const R = svg.getBoundingClientRect(), s = (R.width || 700) / VB[2], u = (px) => px / s, lv = level();
    const inV = (x, y, r) => x + r > VB[0] && x - r < VB[0] + VB[2] && y + r > VB[1] && y - r < VB[1] + VB[3];
    // groups: one per region of the current level, at the region's centre
    const C = [], byR = new Map(), key = LV[Math.min(lv, 3)][0];
    for (const t of items) { const rk = key === 'gr' ? GR_OF[t.kt] : t[key]; let c = byR.get(rk);
      if (!c) { const ce = K.reg[key][rk] || [t.x, t.y, '']; c = { x: ce[0], y: ce[1], name: ce[2], rk, m: [] }; byR.set(rk, c); C.push(c); } c.m.push(t); }
    let out = '';
    const singles = [], groups = [];
    C.forEach((c, ci) => { if (lv >= 4 || (lv === 3 && c.m.length <= 3)) singles.push(c); else if (inV(c.x, c.y, u(40))) groups.push([c, ci]); });
    // keep group circles apart (neighbouring small cantons, districts): push overlapping ones, a few rounds in screen space
    // circle size grows with the zoom (k: 1 in the full view, up to 1.9 deep inside), and relative to the largest group in view,
    // so that the few groups of a small region stay as visible as the big ones of the full view
    const zk = Math.min(1.9, 1 + 0.22 * Math.log2(B0[2] / VB[2])), nmax = Math.max(1, ...groups.map(([c]) => c.m.length));
    const G = groups.map(([c, ci]) => ({ c, ci, x: c.x, y: c.y, r: u(zk * (13 + 19 * Math.sqrt(c.m.length / nmax))) }));
    for (let it = 0; it < 40; it++) { let mv = 0; for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) { const a = G[i], b = G[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, m = a.r + b.r + u(3) - d; if (m > 0) { mv++; const ux = dx / d, uy = dy / d; a.x -= ux * m / 2; a.y -= uy * m / 2; b.x += ux * m / 2; b.y += uy * m / 2; } } if (!mv) break; }
    const gOf = new Map(); G.forEach(({ c, ci }) => c.m.forEach((t) => gOf.set(t.o.id, ci)));
    G.forEach(({ c, ci, x, y, r }) => { const n = c.m.length, cnt = { F: 0, H: 0, A: 0, O: 0 }; c.m.forEach((t) => { cnt[paK(t.o)]++; });
      let acc = 0; const segs = Object.keys(PA_K).filter((k) => cnt[k]).map((k) => { const p = 100 * cnt[k] / n, sg = `<circle r=".84" pathLength="100" stroke="${PA_K[k][1]}" stroke-dasharray="${p.toFixed(2)} ${(100 - p).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}" class="pm-seg"/>`; acc += p; return sg; }).join('');
      const where = key === 'gr' ? c.name : key === 'kt' ? `Kanton ${c.name}` : key === 'bz' ? `Bezirk mit ${c.name}` : `Gemeinde ${c.name}`;
      const tip = clTip(c, where, key, cnt);
      const fs = n >= 1000 ? 0.46 : n >= 100 ? 0.56 : 0.66;
      const outR = st.inReg && !c.m.some((t) => st.inReg(t.o.id));
      out += `<g class="pm-cl${outR ? ' out' : ''}" data-c="${ci}" transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${r.toFixed(3)})" data-tip="${esc(tip)}" tabindex="0"><circle r="1" class="pm-clbg"/><g transform="rotate(-90)">${segs}</g><text class="pm-cn" y="${(fs * 0.36).toFixed(2)}" style="font-size:${fs}px">${fmt(n)}</text></g>`; });
    // single partners: logo circles packed around the centre of their municipality
    const rs = (n) => zk * Math.min(24, 10 + 2.2 * Math.sqrt(n)); // single partners: logo circle, larger when zoomed in
    // packed around the municipality centre: biggest first, each at the first point of a fine spiral where it touches no other
    singles.forEach((c) => { const placed = [];
      c.m.forEach((t) => { const r = u(rs(t.n)); let x = c.x, y = c.y;
        for (let k = 0; k < 4000; k++) { const rr = u(1.5) * Math.sqrt(k) * 2.2, an = k * 2.399963; x = c.x + rr * Math.cos(an); y = c.y + rr * Math.sin(an);
          if (placed.every((q) => Math.hypot(q[0] - x, q[1] - y) >= q[2] + r + u(2))) break; }
        placed.push([x, y, r]); if (inV(x, y, r)) out += bubble(t, x, y, r); }); });
    // public offices (second source): one square per place, area = projects; drawn from big to small
    if (st.oe) { let lab = ''; const mx = Math.max(1, ...st.oe.map((o) => o.n)); st.oe.map((o, i) => [o, i]).sort((a, b) => b[0].n - a[0].n).forEach(([o, i]) => {
      const a = u(zk * (7 + 33 * Math.sqrt(o.n / mx))), by = {}; o.xs.forEach((x) => { by[x.g[2]] = (by[x.g[2]] || 0) + x.ps.length; }); const col = OE_K[Object.entries(by).sort((p, q) => q[1] - p[1])[0][0]][1];
      const tip = oeTip(o);
      if (inV(o.x, o.y, a)) out += `<g class="pm-oe" data-o="${i}" data-tip="${esc(tip)}" tabindex="0"><rect x="${(o.x - a / 2).toFixed(2)}" y="${(o.y - a / 2).toFixed(2)}" width="${a.toFixed(2)}" height="${a.toFixed(2)}" rx="${(a * 0.14).toFixed(2)}" style="fill:${col}" vector-effect="non-scaling-stroke"/></g>`; if (a * s > 28 && inV(o.x, o.y, a)) lab += `<text class="pm-oet" x="${o.x}" y="${(o.y - a / 2 + u(12)).toFixed(2)}" style="font-size:${u(11).toFixed(2)}px">${fmt(o.n)}</text>`; }); out += lab; }
    lay.innerHTML = out; lay._C = C; lay._gOf = gOf; mark();
    const lvl = el.querySelector('.pm-lvl'); if (lvl) lvl.textContent = st.oe ? 'Quadrat = Ort der Verwaltung, Fläche = Projekte' : lv >= 4 ? 'einzelne Partner' : `gruppiert nach ${LV[lv][1]}${lv === 3 ? ' (bis 3 Partner einzeln)' : ''}`;
    // Hochschulen: plates on the frame of the view, each with a line to its seat; in the full view the frame lies outside Switzerland
    const W = 62, H = 26, vw = R.width || 700, vh = R.height || 450, mx = W / 2 + 10, my = H / 2 + 8; // room for the larger selected plate
    const near = VB[2] <= B0[2] / 2.4;
    const show = HS.filter(([h, x, y]) => (near || st.hostOk(h) || st.sel === h) && inV(x, y, 0));
    const per = 2 * (vw - 2 * mx) + 2 * (vh - 2 * my), cx = vw / 2, cy = vh / 2;
    const toT = (px, py) => { // ray from the centre through the seat → point on the inner frame → position along the frame
      const dx = px - cx || 1e-6, dy = py - cy || 1e-6, k = Math.min(Math.abs((vw / 2 - mx) / dx), Math.abs((vh / 2 - my) / dy)), X = cx + dx * k, Y = cy + dy * k;
      const L = vw - 2 * mx, Hh = vh - 2 * my;
      if (Math.abs(Y - my) < 0.5) return X - mx; if (Math.abs(X - (vw - mx)) < 0.5) return L + (Y - my); if (Math.abs(Y - (vh - my)) < 0.5) return L + Hh + (vw - mx - X); return 2 * L + Hh + (vh - my - Y); };
    const fromT = (t) => { const L = vw - 2 * mx, Hh = vh - 2 * my; t = ((t % per) + per) % per;
      if (t < L) return [mx + t, my, 0]; if (t < L + Hh) return [vw - mx, my + t - L, 1]; if (t < 2 * L + Hh) return [vw - mx - (t - L - Hh), vh - my, 0]; return [mx, vh - my - (t - 2 * L - Hh), 1]; };
    const Pl = show.map(([h, x, y]) => ({ h, x, y, t: toT((x - VB[0]) * s, (y - VB[1]) * s) })).sort((a, b) => a.t - b.t);
    for (let it = 0; it < 120 && Pl.length > 1; it++) { let mv = 0; // spread along the frame: plates on top/bottom need their width, on the sides their height
      for (let i = 0; i < Pl.length; i++) { const a = Pl[i], b = Pl[(i + 1) % Pl.length], bt = b.t + (i + 1 === Pl.length ? per : 0);
        const big = (q) => (st.sel === q.h ? 1.3 : 1), gap = (fromT(a.t)[2] && fromT(b.t)[2] ? H * (big(a) + big(b)) / 2 : W * (big(a) + big(b)) / 2) + 6, m = gap - (bt - a.t); if (m > 0) { mv++; a.t -= m / 2; b.t += m / 2; } } if (!mv) break; }
    hsl.innerHTML = Pl.slice().sort((a, b) => (a.h === st.sel) - (b.h === st.sel)).map(({ h, x, y, t }) => { const [px, py] = fromT(t), X = VB[0] + u(px), Y = VB[1] + u(py), sel = st.sel === h, dim = !st.hostOk(h), lg = hsLogo(h), o = orgById(h);
      const W = sel ? 82 : 62, H = sel ? 34 : 26; // the selected Hochschule: larger plate, orange frame
      // line from the plate edge towards the seat
      const dx = x - X, dy = y - Y, k = Math.min(Math.abs(u(W / 2) / (dx || 1e-6)), Math.abs(u(H / 2) / (dy || 1e-6)), 1), ex = X + dx * k, ey = Y + dy * k;
      return `<g class="pm-hs${sel ? ' sel' : ''}${dim ? ' dim' : ''}" data-h="${h}" data-tip="${esc(`<b>${esc(o.kurz)}</b>`)}" tabindex="0">
        <line x1="${ex.toFixed(2)}" y1="${ey.toFixed(2)}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" class="pm-pin pm-pin-c"/><line x1="${ex.toFixed(2)}" y1="${ey.toFixed(2)}" x2="${x.toFixed(2)}" y2="${y.toFixed(2)}" class="pm-pin"/>
        <circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${u(4.5).toFixed(3)}" class="pm-seat" vector-effect="non-scaling-stroke"/>
        <rect x="${(X - u(W / 2)).toFixed(2)}" y="${(Y - u(H / 2)).toFixed(2)}" width="${u(W).toFixed(2)}" height="${u(H).toFixed(2)}" rx="${u(5).toFixed(2)}" class="pm-plate${lg?.dark ? ' dark' : ''}" vector-effect="non-scaling-stroke"/>
        ${lg ? `<image href="${esc(lg.src)}" x="${(X - u(W / 2 - 5)).toFixed(2)}" y="${(Y - u(H / 2 - 4)).toFixed(2)}" width="${u(W - 10).toFixed(2)}" height="${u(H - 8).toFixed(2)}" preserveAspectRatio="xMidYMid meet"/>`
          : `<text x="${X.toFixed(2)}" y="${(Y + u(4)).toFixed(2)}" class="pm-ht" style="font-size:${u(11).toFixed(2)}px;stroke-width:${u(3).toFixed(2)}px">${esc(o.kurz)}</text>`}</g>`; }).join('');
    $('.pm-dl', svg).innerHTML = HS.filter(([h, x, y]) => !Pl.some((q) => q.h === h) && inV(x, y, 0)).map(([h, x, y]) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${u(4).toFixed(3)}" class="pm-hsd" data-h="${h}" data-tip="${esc(`<b>${esc(orgById(h).kurz)}</b><br>Klick zeigt die Partner dieser Hochschule`)}"/>`).join('');
    const sb = el.querySelector('.pm-sub'); if (sb) sb.innerHTML = st.txt;
  }
  // highlight of one partner (hover in the list, or the one clicked): its own circle, or the group it is counted in plus a pin at its seat
  function mark() {
    if (!svg) return; const id = hov || pin, hl = $('.pm-hll', svg);
    svg.querySelectorAll('.pm-cl.hl, .pm-b.hl').forEach((e) => e.classList.remove('hl'));
    if (!id) { hl.innerHTML = ''; return; }
    const t = items.find((x) => x.o.id === id); if (!t) { hl.innerHTML = ''; return; }
    const s = (svg.getBoundingClientRect().width || 700) / VB[2], u = (px) => px / s;
    const b = svg.querySelector(`.pm-b[data-id="${CSS.escape(id)}"]`);
    if (b) { b.classList.add('hl'); hl.innerHTML = ''; return; }
    const ci = lay._gOf?.get(id); if (ci != null) svg.querySelector(`.pm-cl[data-c="${ci}"]`)?.classList.add('hl');
    hl.innerHTML = `<circle cx="${t.x}" cy="${t.y}" r="${u(6).toFixed(3)}" class="pm-hlp" vector-effect="non-scaling-stroke"/>
      <text x="${t.x}" y="${(t.y - u(11)).toFixed(2)}" class="pm-hlt" style="font-size:${u(12).toFixed(2)}px;stroke-width:${u(3.5).toFixed(2)}px">${esc(t.o.n.length > 40 ? `${t.o.n.slice(0, 38)}…` : t.o.n)}</text>`;
  }
  return { hover(id) { hov = id; mark(); }, pin(id) { pin = id; mark(); },
    update(list, s) { st = s; TIPS = new Map(); items = list.map((t) => { const p = SEAT.get(t.o.id); return p ? { o: t.o, n: t.n, ...p } : null; }).filter(Boolean).sort((a, b) => b.n - a.n); paint(); } };
}

// «Schweiz in EU-Programmen» (UC-FO-01): CORDIS, all Swiss participations as context, FH highlighted; independent of the filters above
const EU_G = { FH: ['Fachhochschulen', '#1f5fa8'], CSEM: ['CSEM', '#178f7c'], 'Hochschulen & Forschung': ['übrige Hochschulen & Forschung', '#5d6b75'],
  Unternehmen: ['Unternehmen', '#8f9ba3'], andere: ['öffentliche Hand & andere', '#b9c2c8'], 'ohne Typ': ['ohne Typangabe (v. a. FP5/FP6)', '#dde2e6'] };
const EU_R = [['koord', 'Koordination', '#5b3fa6'], ['partner', 'Partner', '#8b6fd1'], ['assoz', 'assoziierter Partner', '#c9bcec']];
async function euOverview(el) {
  let U;
  try { U = await (await fetch('data/cordis/uebersicht.json')).json(); } catch (e) { return; }
  const eurF = (v) => (v >= 1e6 ? `${fmt(v / 1e6, 1)} Mio.` : fmt(v));
  const src = `Quelle: CORDIS, Europäische Kommission (© Europäische Union, CC BY 4.0), Export abgerufen ${dat(U.stand)} · nur Beteiligte mit Sitz in der Schweiz · Programme FP5 bis Horizon Europe`;
  const T = U.total;
  el.innerHTML = `<h2 class="sec">Schweiz in EU-Programmen</h2>
    <p class="small muted sec-lead">Alle Beteiligungen von Organisationen in der Schweiz an EU-Forschungsprojekten seit FP5 (1998): ${fmt(T.teilnahmen)} Beteiligungen in ${fmt(T.projekte)} Projekten, davon ${fmt(T.fh_teilnahmen)} der Fachhochschulen (${fmt(100 * T.fh_teilnahmen / T.teilnahmen, 1)} %). Unabhängig von den Filtern oben.</p>
    <div id="eu-y"></div><div class="grid2"><div id="eu-r"></div><div id="eu-e"></div></div>`;
  const Y = U.jahre; let euAll = true;
  const euYcfg = { title: 'Wer aus der Schweiz ist an EU-Projekten beteiligt?', sub: 'Beteiligungen nach Startjahr des Projekts · Fachhochschulen unten, übrige Akteure grau zum Vergleich · 2021–2024 war die Schweiz bei Horizon Europe nicht assoziiert', src: [], srcline: src,
    draw: (b) => {
      const G = euAll ? U.gruppen : ['FH', 'CSEM'];
      const W = widthOf(b, 900), H = 250, pl = 46, pr = 8, pt = 10, pb = 24, n = Y.length;
      const tot = Y.map((_, i) => G.reduce((a, g) => a + U.jy[g][i], 0)), tk = ticksFor(Math.max(...tot, 1)), top = tk.at(-1);
      const bw = (W - pl - pr) / n, yv = (v) => (H - pb) - (H - pt - pb) * v / top;
      b.innerHTML = `<div class="eu-top"><div class="seg" role="group" aria-label="Akteure"><button type="button" aria-pressed="${euAll}" data-a="1">alle Akteure</button><button type="button" aria-pressed="${!euAll}" data-a="0">nur Fachhochschulen &amp; CSEM</button></div>
        <div class="hist-leg">${G.map((g) => `<span><i style="background:${EU_G[g][1]}"></i>${esc(EU_G[g][0])}</span>`).join('')}</div></div>
        <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gestapelte Säulen: Schweizer Beteiligungen an EU-Projekten nach Jahr und Akteur">
        ${tk.map((t) => `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${yv(t)}" y2="${yv(t)}"/><text class="ax" x="${pl - 6}" y="${yv(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')}
        ${Y.map((y, i) => { let acc = 0; const x = pl + i * bw + 1;
          const segs = G.map((g) => { const v = U.jy[g][i]; if (!v) return ''; const y1 = yv(acc), y0 = yv(acc + v); acc += v;
            return `<rect x="${x}" y="${y0}" width="${Math.max(1, bw - 2)}" height="${Math.max(0, y1 - y0 - (acc < tot[i] ? 1.5 : 0))}" fill="${EU_G[g][1]}" ${g === 'FH' && acc === v ? '' : ''}/>`; }).join('');
          const tip = `<b>${y}</b>: ${fmt(tot[i])} Beteiligungen<br>${G.filter((g) => U.jy[g][i]).map((g) => `${esc(EU_G[g][0])}: ${fmt(U.jy[g][i])}`).join('<br>')}`;
          return `<g data-tip="${esc(tip)}"><rect x="${x - 1}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>${segs}${y % 5 === 0 ? `<text class="ax" x="${x + bw / 2 - 1}" y="${H - 6}" text-anchor="middle">${y}</text>` : ''}</g>`; }).join('')}
        </svg>`;
      b.querySelectorAll('.seg button').forEach((x) => (x.onclick = () => { euAll = x.dataset.a === '1'; $('#eu-y').innerHTML = ''; card($('#eu-y'), euYcfg); }));
    },
    table: () => tableHtml(['Startjahr', ...U.gruppen.map((g) => EU_G[g][0]), 'Total'], Y.map((y, i) => [y, ...U.gruppen.map((g) => U.jy[g][i]), U.gruppen.reduce((a, g) => a + U.jy[g][i], 0)])) };
  card($('#eu-y'), euYcfg);
  const mx = Math.max(1, ...U.fh.map((f) => f.n));
  card($('#eu-r'), { title: 'Welche Hochschulen – in welcher Rolle?', sub: 'EU-Projekte je Hochschule nach Rolle · assoziiert: 2021–2024 meist vom Bund (SBFI) statt der EU finanziert', src: [], srcline: src,
    draw: (b) => {
      b.innerHTML = `<div class="hist-leg">${EU_R.map(([, l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>
        <div class="eu-rows">${U.fh.map((f) => { const o = orgById(f.id);
          const tip = `<b>${esc(o?.kurz || f.id)}</b>: ${fmt(f.n)} EU-Projekte<br>${EU_R.map(([k, l]) => `${l}: ${fmt(f[k])}`).join('<br>')}<br>${U.programme.filter((p) => f.prog[p]).map((p) => `${p}: ${f.prog[p]}`).join(' · ')}`;
          return `<a class="eu-row" href="#/org/${short(f.id)}" data-tip="${esc(tip)}"><span class="eu-l">${signetImg(f.id, 52) || `<span>${esc(o?.kurz || f.id)}</span>`}<span class="sr-only">${esc(o?.kurz || f.id)}</span></span>
            <span class="eu-b">${EU_R.map(([k, , c]) => (f[k] ? `<i style="width:${(100 * f[k] / mx).toFixed(2)}%;background:${c}"></i>` : '')).join('')}</span><span class="eu-v">${fmt(f.n)}</span></a>`; }).join('')}</div>`;
    },
    table: () => tableHtml(['Hochschule', 'EU-Projekte', ...EU_R.map(([, l]) => l), ...U.programme], U.fh.map((f) => [orgById(f.id)?.kurz || f.id, f.n, ...EU_R.map(([k]) => f[k]), ...U.programme.map((p) => f.prog[p] || 0)])) });
  const eu = U.fh.filter((f) => f.eur > 0).sort((a, b) => b.eur - a.eur);
  card($('#eu-e'), { title: 'Wie viel EU-Geld?', sub: 'EU-Beitrag an die Hochschule, Summe aller Projekte seit FP5, EUR (nicht umgerechnet) · ohne die Bundesfinanzierung 2021–2024', src: [], srcline: src,
    draw: (b) => barsH(b, eu.map((f) => ({ id: f.id, label: orgById(f.id)?.kurz || f.id, value: f.eur, href: `#/org/${short(f.id)}`, extra: `${fmt(f.n)} Projekte` })), { unit: 'EUR', valueFmt: eurF }),
    table: () => tableHtml(['Hochschule', 'EU-Beitrag EUR', 'Projekte'], eu.map((f) => [orgById(f.id)?.kurz || f.id, f.eur, f.n])) });
}
async function pageProjects() {
  main.innerHTML = band('<a href="#/">Start</a> › Projekte', 'Projekte', 'Welche Forschungsprojekte machen die Fachhochschulen?',
    'Alle Projekte mit FH-Beteiligung in ARAMIS, der Forschungsdatenbank des Bundes, dazu die weiteren Projekte aus den Projektdatenbanken der Fachhochschulen. Jedes Diagramm ist auch ein Filter: Klick auf einen Balken grenzt alle anderen Ansichten ein.')
    + `<div class="wrap page"><div class="pj-bar" id="pjbar"></div><div id="pjtiles"></div>
      <div class="grid2"><div id="pjyear"></div><div id="pjsz"></div></div>
      <div class="grid2"><div id="pjorg"></div><div id="pjins"></div></div>
      <div class="grid2"><div id="pjth"></div><div id="pjag"></div></div>
      <div id="pjmap"></div><div id="pjlist"></div>
      <p class="note">Projektpartner (Firmen, weitere Hochschulen): siehe <a href="#/partner">Partner</a>. Die Beteiligten werden schrittweise von den ARAMIS-Projektseiten abgerufen.</p>
      <section id="pjeu"></section></div>`;
  euOverview($('#pjeu'));
  PRJ ??= await fetch('data/projekte.json').then((r) => r.json());
  const W = PRJ.werte, Z = PRJ.zeilen, I = Object.fromEntries(PRJ.felder.map((f, i) => [f, i]));
  const F = { org: null, ag: null, ins: null, fb: null, th: null, sz: null, src: null, y0: null, y1: null, q: '', lauf: null };
  if (GS.fh) { const i = W.org.indexOf(`org:${GS.fh}`); F.org = i >= 0 ? i : null; }
  // global selection: Thema (Kompass ontology, projekte_themen.json) and Region (canton of the department, else of the FH)
  let GOK = null;
  if (GS.th || GS.rg) {
    const PT = GS.th ? await (PRJT ??= fetch('data/projekte_themen.json').then((r) => r.json())) : null, ti = PT ? PT.ids.indexOf(GS.th) : -1, ks = gsKts();
    let UK = {}, FK = {}; if (ks) { FK = await gsFhKt(); (ORG?.einheiten || []).forEach((u) => { if (!u.hist && u.kantone?.length) UK[u.name] = u.kantone; }); }
    GOK = new Set(Z.filter((z) => { if (PT) { const t = PT.p[String(z[I.nr]).replace(/#\d+$/, '')]; if (!t || !t.includes(ti)) return false; }
      if (ks) { const d = W.dep[z[I.dep]], k = (d && UK[d]) || [...(FK[short(W.org[z[I.org]])] || [])]; if (!k.some((x) => ks.has(x))) return false; }
      return true; }));
  }
  let M = 'n', lastY = null;
  const KEYS = ['org', 'ag', 'ins', 'fb', 'th', 'sz', 'src'];
  const LAB = { org: 'Hochschule', ag: 'Geldgeber', ins: 'Instrument', fb: 'Innosuisse-Förderbereich', th: 'Thema', sz: 'Bewilligt CHF', src: 'Quelle' };
  const name = (k, i) => (k === 'org' ? (orgById(W.org[i])?.kurz || W.org[i]) : W[k][i] || 'ohne Angabe');
  const pass = (z, skip) => (!GOK || GOK.has(z)) && KEYS.every((k) => skip === k || F[k] == null || z[I[k]] === F[k])
    && (skip === 'y' || F.y0 == null || (z[I.jahr] >= F.y0 && z[I.jahr] <= F.y1))
    && (F.lauf == null || z[I.laufend] === F.lauf) && (!F.q || `${z[I.titel]} ${z[I.nr]}`.toLowerCase().includes(F.q));
  const val = (z) => (M === 'n' ? 1 : z[I.chf] || 0);
  const fmtM = (v) => (M === 'n' ? fmt(v) : v >= 1e6 ? `${fmt(v / 1e6, v >= 1e8 ? 0 : 1)} Mio.` : fmt(v));
  const agg = (k, skip = k) => { const a = new Map(); Z.forEach((z) => { if (pass(z, skip)) a.set(z[I[k]], (a.get(z[I[k]]) || 0) + val(z)); }); return a; };
  const unitL = () => (M === 'n' ? 'Projekte' : 'CHF bewilligt');
  const PSRC = `Quelle: <a href="https://www.aramis.admin.ch" target="_blank" rel="noopener">ARAMIS – www.aramis.admin.ch</a>, Full Export ${esc(PRJ.stand.split('-').reverse().join('.'))} · FH-Zuordnung über Kontaktadresse · ab 2023 untererfasst · weitere Projekte: Projektdatenbanken und Forschungsportale der FH (ohne Beträge; schon mit ARAMIS verknüpfte nicht doppelt)`;
  const set = (k, v) => { F[k] = F[k] === v ? null : v; if (k === 'org') gsSet({ fh: F.org == null ? '' : short(W.org[F.org]) }, { silent: true }); draw(); };

  function bars(el, k, title, sub, { order = null, limit = 0, signet = false, arOnly = false } = {}) {
    const a = agg(k); let rows = [...a.entries()].filter(([i, v]) => v > 0 && !(arOnly && /Projektseite der FH/.test(W[k][i] || '')));
    rows.sort((x, y) => (order ? order.indexOf(W[k][x[0]]) - order.indexOf(W[k][y[0]]) : y[1] - x[1]));
    const total = rows.reduce((s, r) => s + r[1], 0), max = Math.max(1, ...rows.map((r) => r[1]));
    let rest = [];
    if (limit && rows.length > limit) { rest = rows.slice(limit); rows = rows.slice(0, limit); }
    const sel = F[k];
    card(el, { title, sub: `${sub} · ${unitL()}`, kz: ['K-PRJ-07'], src: ['aramis'], srcline: PSRC,
      draw: (b) => {
        b.innerHTML = `<div class="fbars ${sel != null ? 'has-sel' : ''} ${signet ? 'sig' : ''}">${rows.map(([i, v]) => `<button type="button" class="fb-row ${sel === i ? 'on' : ''}" data-i="${i}"
            data-tip="${esc(`<b>${esc(name(k, i))}</b><br>${fmtM(v)} ${unitL()} · ${pct(v / total, 0)}<br><span class=tmuted>Klick filtert alle Ansichten</span>`)}">
            <span class="fb-l">${signet && orgById(W.org[i])?.signet ? `${signetImg(W.org[i], 52)}<span class="sr-only">${esc(name(k, i))}</span>` : `${k === 'th' ? thIcon(W.th[i], 16, 'fbl') : ''}<span>${esc(name(k, i))}</span>`}</span>
            <span class="fb-t"><i style="width:${(100 * v / max).toFixed(1)}%"></i></span><span class="fb-v">${fmtM(v)}</span></button>`).join('')}
          ${rest.length ? `<p class="small muted">+ ${rest.length} weitere mit zusammen ${fmtM(rest.reduce((s, r) => s + r[1], 0))} ${unitL()} – in der Tabelle</p>` : ''}</div>`;
        b.querySelectorAll('.fb-row').forEach((r) => (r.onclick = () => set(k, +r.dataset.i)));
      },
      table: () => tableHtml([LAB[k], unitL(), 'Anteil %'], [...a.entries()].sort((x, y) => y[1] - x[1]).map(([i, v]) => [name(k, i), v, fmt(100 * v / total, 1)])) });
  }

  function years(el) {
    const ys = [...new Set(Z.map((z) => z[I.jahr]))].sort((a, b) => a - b).filter((y) => y >= 2000);
    const c = Object.fromEntries(ys.map((y) => [y, 0])); Z.forEach((z) => { if (pass(z, 'y') && z[I.jahr] in c) c[z[I.jahr]] += val(z); });
    const mx = Math.max(1, ...Object.values(c)), tk = ticksFor(mx), top = tk.at(-1);
    card(el, { title: 'Wann starteten die Projekte?', sub: `${unitL()} nach Startjahr · Klick = Jahr, Shift+Klick = Zeitraum · schraffiert: ab 2023 untererfasst`, kz: ['K-PRJ-07'], src: ['aramis'], srcline: PSRC,
      draw: (b) => {
        b.innerHTML = `<div class="ycols">${ys.map((y) => { const on = F.y0 == null || (y >= F.y0 && y <= F.y1);
          return `<button type="button" data-y="${y}" class="${on ? '' : 'off'} ${y >= 2023 ? 'hatch' : ''}" data-tip="${esc(`<b>${y}</b>: ${fmtM(c[y])} ${unitL()}`)}"><i style="height:${(100 * c[y] / top).toFixed(1)}%"></i>${y % 5 === 0 ? `<span>${y}</span>` : ''}</button>`; }).join('')}
          <div class="ygrid">${tk.slice(1).map((t) => `<em style="bottom:${(100 * t / top).toFixed(1)}%">${fmtM(t)}</em>`).join('')}</div></div>`;
        b.querySelector('.ycols').onclick = (e) => { const bt = e.target.closest('button[data-y]'); if (!bt) return; const y = +bt.dataset.y;
          if (e.shiftKey && lastY != null) { F.y0 = Math.min(lastY, y); F.y1 = Math.max(lastY, y); } else if (F.y0 === y && F.y1 === y) { F.y0 = F.y1 = null; } else { F.y0 = F.y1 = y; lastY = y; }
          draw(); };
      },
      table: () => tableHtml(['Startjahr', unitL()], ys.map((y) => [y, c[y]])) });
  }

  let LM = null; // landscape metric (own switch on the card; defaults to the page metric)
  function landscape(el) {
    el.innerHTML = '';
    // Hochschule × Thema heatmap; own Anzahl/CHF switch; tooltip = breakdown by project size
    const lm = LM ?? M, v1 = (z) => (lm === 'n' ? 1 : z[I.chf] || 0), f1 = (v) => (lm === 'n' ? fmt(v) : v < 5e4 ? '< 0.1' : fmt(v / 1e6, 1));
    const cell = new Map(), tt = new Map(), to = new Map(), br = new Map();
    const fhTh = W.th.findIndex((t) => /Projektseite der FH/.test(t || '')); // FH pages name no topic: left out of the topic map
    Z.forEach((z) => { if (!pass(z, 'th') || !pass(z, 'org') || z[I.th] === fhTh) return; const k = `${z[I.org]}|${z[I.th]}`, v = v1(z);
      cell.set(k, (cell.get(k) || 0) + v); tt.set(z[I.th], (tt.get(z[I.th]) || 0) + v); to.set(z[I.org], (to.get(z[I.org]) || 0) + v);
      const b = br.get(k) || {}; const sz = b[z[I.sz]] ||= [0, 0]; sz[0]++; sz[1] += z[I.chf] || 0; br.set(k, b); });
    const ths = [...tt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]), os = [...to.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const mx = Math.max(1, ...cell.values()), SZO = ["< 20'000", "20'000–100'000", "100'000–300'000", "300'000–1 Mio.", '> 1 Mio.', 'ohne Betrag'];
    const tip = (o, t) => { const k = `${o}|${t}`, b = br.get(k) || {}, n = Object.values(b).reduce((a, x) => a + x[0], 0), c = Object.values(b).reduce((a, x) => a + x[1], 0);
      const rows = SZO.map((lab) => [lab, b[W.sz.indexOf(lab)]]).filter(([, x]) => x), mxr = Math.max(1, ...rows.map(([, x]) => (lm === 'n' ? x[0] : x[1])));
      return `<b>${esc(name('org', o))} · ${esc(W.th[t])}</b><br>${fmt(n)} Projekte · CHF ${c >= 1e6 ? fmt(c / 1e6, 1) + ' Mio.' : fmt(c)}<table class="ttb"><tr><th>nach Grösse (CHF)</th><th>Proj.</th><th>CHF</th></tr>${rows.map(([lab, x]) =>
        `<tr><td>${esc(lab)}<i style="width:${(60 * (lm === 'n' ? x[0] : x[1]) / mxr).toFixed(0)}px"></i></td><td>${fmt(x[0])}</td><td>${x[1] >= 1e5 ? fmt(x[1] / 1e6, 1) + ' Mio.' : fmt(x[1])}</td></tr>`).join('')}</table>`; };
    const ul = lm === 'n' ? 'Anzahl Projekte' : 'bewilligte Gesamtkosten in Mio. CHF';
    card(el, { title: 'Projektlandschaft: welche Hochschule in welchem Thema?', sub: `${ul} je Hochschule und Thema (10 grösste Themen, nur ARAMIS-Projekte) · dunkler = mehr · Maus darüber: Aufteilung nach Projektgrösse · Klick filtert beides`, kz: ['K-PRJ-07'], src: ['aramis'], srcline: PSRC,
      draw: (b) => {
        b.innerHTML = `<div class="pjmap-top"><span class="seg" role="group" aria-label="Messgrösse"><button type="button" data-lm="n" aria-pressed="${lm === 'n'}">Anzahl Projekte</button><button type="button" data-lm="chf" aria-pressed="${lm === 'chf'}">Volumen CHF</button></span></div>
          <div class="omx-wrap"><table class="pjmap"><thead><tr><th></th>${ths.map((t) => `<th title="${esc(W.th[t])}"><div class="mxh"><span>${esc(W.th[t])}</span>${thIcon(W.th[t], 18, 'mx')}</div></th>`).join('')}</tr></thead><tbody>
          ${os.map((o) => `<tr><th class="fh" title="${esc(name('org', o))}" scope="row">${signetImg(W.org[o], 48) ? `${signetImg(W.org[o], 48)}<span class="sr-only">${esc(name('org', o))}</span>` : `<span>${esc(name('org', o))}</span>`}</th>${ths.map((t) => { const v = cell.get(`${o}|${t}`) || 0, a = v ? 0.08 + 0.92 * Math.sqrt(v / mx) : 0;
            return `<td style="--a:${a.toFixed(2)}" class="${a > 0.55 ? 'dk' : ''} ${F.org === o && F.th === t ? 'on' : ''}" data-o="${o}" data-t="${t}" ${v ? `data-tip="${esc(tip(o, t))}"` : ''}>${v ? f1(v) : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
        b.querySelectorAll('[data-lm]').forEach((x) => (x.onclick = () => { LM = x.dataset.lm; landscape(el); }));
        b.querySelectorAll('td[data-o]').forEach((td) => (td.onclick = () => { const o = +td.dataset.o, t = +td.dataset.t; const same = F.org === o && F.th === t; F.org = same ? null : o; F.th = same ? null : t; draw(); }));
      },
      table: () => tableHtml(['Hochschule', 'Thema', 'Projekte', 'CHF bewilligt', ...SZO.map((l) => `Projekte ${l}`)], os.flatMap((o) => ths.map((t) => { const b = br.get(`${o}|${t}`); if (!b) return null;
        const n = Object.values(b).reduce((a, x) => a + x[0], 0), c = Object.values(b).reduce((a, x) => a + x[1], 0); return [name('org', o), W.th[t], n, c, ...SZO.map((l) => b[W.sz.indexOf(l)]?.[0] || 0)]; }).filter(Boolean))) });
  }

  function list(el) {
    const f = Z.filter((z) => pass(z)); let shown = 0;
    card(el, { title: 'Die Projekte', sub: `${fmt(f.length)} Projekte der aktuellen Auswahl, neueste zuerst · Klick öffnet Details`, kz: ['K-PRJ-06'], src: ['aramis'], srcline: PSRC,
      draw: (b) => {
        b.innerHTML = `<div class="pf-top"><input type="search" placeholder="In Titeln und Nummern suchen …" value="${esc(F.q)}" aria-label="Projekte durchsuchen"></div><ul class="plist pscroll"></ul>`;
        const ul = $('.plist', b), inp = $('input', b);
        const item = (z, i) => z[I.src] === 1
          ? `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(`<b>${esc(z[I.titel])}</b><br><span class=tmuted>${esc(name('org', z[I.org]))} · Projektseite der FH</span><br>${z[I.start] ? dat(z[I.start]) : '–'} – ${z[I.ende] ? dat(z[I.ende]) : '–'} · ${esc(W.ag[z[I.ag]])}<br><span class=tmuted>Klicken für Details</span>`)}">
          <div class="pt"><b>${signetImg(W.org[z[I.org]], 32)} ${esc(z[I.titel] || '(ohne Titel)')}</b><span class="pl-src">FH-Seite</span></div>
          <span>${esc(W.ag[z[I.ag]])} · ${z[I.start] ? dat(z[I.start]) : '–'} – ${z[I.ende] ? dat(z[I.ende]) : '–'}${z[I.laufend] ? ' · laufend' : ''}</span></li>`
          : `<li tabindex="0" role="button" data-i="${i}" data-tip="${esc(`<b>${esc(z[I.titel])}</b><br><span class=tmuted>${esc(z[I.nr])} · ${esc(name('org', z[I.org]))}</span><br>${dat(z[I.start])} – ${dat(z[I.ende])} · ${z[I.chf] ? 'CHF ' + fmt(z[I.chf]) : 'Betrag nicht angegeben'}<br>${esc(W.ins[z[I.ins]])}${W.fb[z[I.fb]] ? ' · ' + esc(W.fb[z[I.fb]]) : ''} · ${esc(W.th[z[I.th]])}<br><span class=tmuted>Klicken für Details</span>`)}">
          <div class="pt"><b>${signetImg(W.org[z[I.org]], 32)} ${esc(z[I.titel] || '(ohne Titel)')}</b>${arLink({ nr: z[I.nr] })}</div>
          <span>${esc(W.ins[z[I.ins]])} · ${dat(z[I.start])} – ${dat(z[I.ende])}${z[I.chf] ? ` · <b class="pa-chf">${chf(z[I.chf])}</b>` : ''}${z[I.laufend] ? ' · laufend' : ''}</span></li>`;
        const more = () => { if (shown >= f.length) return; ul.insertAdjacentHTML('beforeend', f.slice(shown, shown + 40).map((z, j) => item(z, shown + j)).join('')); shown = Math.min(f.length, shown + 40); };
        ul.innerHTML = f.length ? '' : '<li class="muted">Keine Projekte für diese Auswahl</li>'; more();
        ul.onscroll = () => { if (ul.scrollTop + ul.clientHeight > ul.scrollHeight - 200) more(); };
        let tm; inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { F.q = inp.value.toLowerCase(); draw(); $('#pjlist input')?.focus(); }, 250); };
        const pick = async (e) => { const li = e.target.closest('li[data-i]'); if (!li || e.target.closest('a')) return; const z = f[+li.dataset.i], oid = W.org[z[I.org]], k = short(oid);
          if (z[I.src] === 1) { openFhProject(orgById(oid), z[I.nr], li); return; }
          ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json(); const p = ARP[k].find((x) => x.nr === z[I.nr]); if (p) openProject(orgById(oid), p, li); };
        ul.onclick = pick; ul.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
      },
      table: () => tableHtml(['Quelle', 'Nr.', 'Titel', 'Hochschule', 'Start', 'CHF', 'Instrument', 'Thema'], f.map((z) => [W.src[z[I.src]], z[I.src] === 1 ? '' : z[I.nr], z[I.titel], name('org', z[I.org]), z[I.start], z[I.chf] ?? '', W.ins[z[I.ins]], W.th[z[I.th]]])) });
  }

  function draw() {
    const f = Z.filter((z) => pass(z)), sum = f.reduce((s, z) => s + (z[I.chf] || 0), 0), withC = f.filter((z) => z[I.chf]).map((z) => z[I.chf]).sort((a, b) => a - b);
    const med = withC.length ? withC[Math.floor(withC.length / 2)] : null, lauf = f.filter((z) => z[I.laufend]).length;
    const act = [...KEYS.filter((k) => F[k] != null).map((k) => [k, `${LAB[k]}: ${name(k, F[k])}`]), ...(F.y0 != null ? [['y', `Start ${F.y0 === F.y1 ? F.y0 : `${F.y0}–${F.y1}`}`]] : []),
      ...(F.lauf != null ? [['lauf', 'nur laufende']] : []), ...(F.q ? [['q', `Suche «${F.q}»`]] : [])];
    const nS = [0, 1].map((v) => Z.filter((z) => z[I.src] === v && pass(z, 'src')).length);
    $('#pjbar').innerHTML = `<span class="seg" role="group" aria-label="Quelle"><button type="button" data-src="" aria-pressed="${F.src == null}">alle Projekte</button><button type="button" data-src="0" aria-pressed="${F.src === 0}" data-tip="Forschungsdatenbank des Bundes: vom Bund geförderte Projekte, mit Beträgen">ARAMIS (Bund) <small>${fmt(nS[0])}</small></button><button type="button" data-src="1" aria-pressed="${F.src === 1}" data-tip="Weitere Projekte aus den Projektdatenbanken der FH: Auftrags-, Dienstleistungs- und intern finanzierte Projekte; ohne Beträge">Projektseiten der FH <small>${fmt(nS[1])}</small></button></span>
      <span class="seg" role="group" aria-label="Messgrösse"><button type="button" data-m="n" aria-pressed="${M === 'n'}">Anzahl Projekte</button><button type="button" data-m="chf" aria-pressed="${M === 'chf'}">Bewilligte CHF</button></span>
      <span class="pj-act">${act.length ? act.map(([k, l]) => `<button type="button" class="chipf on" data-k="${k}">${esc(l)} ×</button>`).join('') + '<button type="button" class="pf-reset" data-k="all">alle Filter löschen</button>' : '<span class="small muted">Kein Filter aktiv – Klick auf Balken, Jahre oder Felder filtert.</span>'}</span>`;
    $('#pjbar').querySelectorAll('[data-m]').forEach((x) => (x.onclick = () => { M = x.dataset.m; LM = null; draw(); }));
    $('#pjbar').querySelectorAll('[data-src]').forEach((x) => (x.onclick = () => { F.src = x.dataset.src === '' ? null : +x.dataset.src; draw(); }));
    $('#pjbar').querySelectorAll('[data-k]').forEach((x) => (x.onclick = () => { const k = x.dataset.k;
      if (k === 'all') { Object.keys(F).forEach((y) => (F[y] = y === 'q' ? '' : null)); } else if (k === 'y') { F.y0 = F.y1 = null; } else if (k === 'q') F.q = ''; else F[k] = null; draw(); }));
    $('#pjtiles').innerHTML = `<div class="tiles">
      <div class="tile"><div class="v">${fmt(f.length)}</div><div class="l">Projekte</div><div class="d">seit 2000, mit FH-Beteiligung${F.org == null ? ' (inkl. CSEM)' : ''}</div></div>
      <div class="tile"><div class="v">${fmt(sum / 1e6, sum >= 1e8 ? 0 : 1)} Mio.</div><div class="l">bewilligte Gesamtkosten CHF</div><div class="d">ganzes Projekt, nicht nur Anteil der FH · nur ARAMIS</div></div>
      <div class="tile"><div class="v">${med ? fmt(med) : '–'}</div><div class="l">typisches Projekt (Median CHF)</div><div class="d">die Hälfte ist kleiner, die Hälfte grösser</div></div>
      <button type="button" class="tile tbtn ${F.lauf ? 'on' : ''}" id="pjlauf"><div class="v">${fmt(lauf)}</div><div class="l">laufende Projekte</div><div class="d">${F.lauf ? 'Klick: wieder alle zeigen' : 'Klick: nur laufende zeigen'}</div></button></div>`;
    $('#pjlauf').onclick = () => { F.lauf = F.lauf ? null : 1; draw(); };
    ['#pjyear', '#pjorg', '#pjins', '#pjth', '#pjag', '#pjsz', '#pjmap', '#pjlist'].forEach((x) => ($(x).innerHTML = ''));
    years($('#pjyear'));
    bars($('#pjorg'), 'org', 'Welche Hochschulen?', 'Projekte nach Hochschule · CSEM: Forschungsorganisation, keine FH', { signet: true });
    bars($('#pjins'), 'ins', 'Wer fördert – mit welchem Instrument?', 'Innosuisse-Instrumente (aus der Projektnummer) und weitere Geldgeber · nur ARAMIS-Projekte', { limit: 9, arOnly: true });
    bars($('#pjth'), 'th', 'Welche Themen?', 'Innosuisse-Förderbereich aus der Projektnummer, sonst ARAMIS-Bereich · nur ARAMIS-Projekte (die Projektseiten der FH nennen keinen Bereich)', { limit: 10, arOnly: true });
    bars($('#pjag'), 'ag', 'Wer finanziert?', 'ARAMIS: fördernde Bundesstelle · Projektseiten der FH: genannte Geldgeber, gruppiert', { limit: 10 });
    bars($('#pjsz'), 'sz', 'Wie gross sind die Projekte?', 'bewilligte Gesamtkosten', { order: ["< 20'000", "20'000–100'000", "100'000–300'000", "300'000–1 Mio.", '> 1 Mio.', 'ohne Betrag'] });
    landscape($('#pjmap'));
    list($('#pjlist'));
  }
  draw();
}

// ---------- pictogram navigation (header + start page), hover = brief visual explanation
const PI = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const NAV = [
  { id: '', href: '#/', l: 'Start', c: '#1b2a3a', ic: PI('<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'), d: 'Alles auf einen Blick: Karte der Standorte, Wachstum seit 2000, Fachbereiche und Finanzen.' },
  { id: 'hochschulen', href: '#/hochschulen', l: 'Hochschulen', c: '#1f5fa8', ic: PI('<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>'), d: 'Steckbrief jeder Fachhochschule: Studierende, Entwicklung, Fachbereiche, Erlöse.' },
  { id: 'regionen', href: '#/regionen', l: 'Regionen', c: '#0f8a7a', ic: PI('<path d="M12 19.5s-6-5.2-6-9.8a6 6 0 0 1 12 0c0 4.6-6 9.8-6 9.8z"/><circle cx="12" cy="9.8" r="2.2"/><path d="M6.5 16.5C4.4 17 3 17.8 3 18.7 3 20.5 7 21.5 12 21.5s9-1 9-2.8c0-.9-1.4-1.7-3.5-2.2"/>'), d: 'Regionaler Fussabdruck jeder Fachhochschule: Woher kommen Studierende, Projektpartner und Geld, und wo begegnet sie anderen?' },
  { id: 'themen', href: '#/themen', l: 'Fachbereiche', c: '#2f8a57', ic: PI('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'), d: 'Die zwölf Fachbereiche im Vergleich – heute und vor zehn Jahren.' },
  { id: 'portfolio', href: '#/portfolio', l: 'Portfolio', c: '#4a6a1f', ic: PI('<rect x="3.5" y="7.5" width="17" height="12.5" rx="2"/><path d="M9 7.5V5.8A1.8 1.8 0 0 1 10.8 4h2.4A1.8 1.8 0 0 1 15 5.8v1.7"/><path d="M8 16.5v-3M12 16.5v-5M16 16.5v-2"/>'), d: 'Lehre, Weiterbildung, Forschung und Arbeitsmarkt einer Fachhochschule nebeneinander, je Fachbereich und im Vergleich mit den anderen.' },
  { id: 'nachwuchs', href: '#/nachwuchs', l: 'Nachwuchs', c: '#0a7ea4', ic: PI('<path d="M12 21v-8"/><path d="M12 13c0-4-3-6.5-7.5-6.5 0 4 3 6.5 7.5 6.5z"/><path d="M12 11c0-4 3-6.5 7.5-6.5 0 4-3 6.5-7.5 6.5z"/>'), d: 'Wer kommt an die FH? Maturitäten und Lehre je Kanton, Übergänge, Herkunft der Studierenden und BFS-Szenarien bis 2035.' },
  { id: 'themenkarte', href: '#/themenkarte', l: 'Themen', c: '#8a3b8f', ic: PI('<circle cx="12" cy="12" r="2.2"/><circle cx="5" cy="6" r="1.8"/><circle cx="19" cy="6" r="1.8"/><circle cx="5" cy="18" r="1.8"/><circle cx="19" cy="18" r="1.8"/><path d="M6.4 7.2 10.3 10.6M17.6 7.2 13.7 10.6M6.4 16.8 10.3 13.4M17.6 16.8 13.7 13.4"/>'), d: 'Woran die FH arbeiten: Karte von 124 Themen in 16 Feldern – je Thema ein Radar mit Trend, Fachhochschulen, Geldgebern, Instituten und Projekten.' },
  { id: 'angebote', href: '#/angebote', l: 'Angebot', c: '#3d6fb0', ic: PI('<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.5c1.5 1.5 3.4 2.2 5.5 2.2s4-.7 5.5-2.2V11"/><path d="M21.5 9v5"/>'), d: 'Was man an den Fachhochschulen studieren kann: Bachelor, Master, MAS, DAS, CAS und Kurse je Hochschule, Departement und Thema – mit Link zur offiziellen Seite.' },
  { id: 'projekte', href: '#/projekte', l: 'Projekte', c: '#e8701a', ic: PI('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'), d: 'Forschungsprojekte mit Bundesförderung laut ARAMIS: Themen, Grössen, Partner.' },
  { id: 'partner', href: '#/partner', l: 'Partner', c: '#b5476b', ic: PI('<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 19c.5-3.2 2.8-5 5.5-5s5 1.8 5.5 5"/><path d="M13 14.4c.9-.3 1.9-.4 3-.4 2.7 0 5 1.8 5.5 5"/>'), d: 'Mit wem die FH forschen: Firmen (mit UID), Hochschulen und weitere Partner aus ARAMIS – je Partner Projekte, Fachhochschulen und weitere Partner.' },
  { id: 'personen', href: '#/personen', l: 'Personen', c: '#5b6b2f', ic: PI('<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c.6-4 3.4-6.5 7-6.5s6.4 2.5 7 6.5"/>'), d: 'Wer an den Fachhochschulen arbeitet: Departement, Institut, Kompetenzzentrum, Campus – und an welchen Projekten.' },
  { id: 'strategien', href: '#/strategien', l: 'Strategien', c: '#7a5c1e', ic: PI('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>'), d: 'Was Bund, Kantone und Fachhochschulen erreichen wollen – Ziele mit Zahl, was aus früheren Zielen wurde, wie gut die BFS-Szenarien trafen.' },
  { id: 'finanzierung', href: '#/finanzierung', l: 'Finanzierung', c: '#0f5e57', ic: PI('<ellipse cx="9" cy="7" rx="5.5" ry="2.5"/><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V7"/><path d="M9.5 15.4c.9 1.3 3.1 2.1 5.5 2.1 3 0 5.5-1.1 5.5-2.5v-4c0-1.2-1.8-2.2-4.3-2.4"/><path d="M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5"/>'), d: 'Wer die Fachhochschulen bezahlt – und wofür das Geld eingesetzt wird.' },
  { id: 'organisation', href: '#/organisation', l: 'Organisation', c: '#8a63c7', ic: PI('<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>'), d: 'Wie die Hochschulen aufgebaut sind: Departemente, Schulen, Standorte.' },
];
// header order: who · teaching · research · steering; Start is the logo
const NAVG = [['hochschulen', 'organisation', 'personen', 'regionen'], ['themen', 'portfolio', 'angebote', 'nachwuchs'], ['themenkarte', 'projekte', 'partner'], ['finanzierung', 'strategien']];
function navPop(n) {
  // small visual per section, computed from the loaded data
  const y = lastYear(), i = yi(y), bar = (v, mx, c) => `<i style="width:${(100 * v / mx).toFixed(1)}%;background:${c}"></i>`;
  let v = '';
  if (n.id === '') { const nAr = arFH().reduce((a, o) => a + o.n.reduce((s2, x) => s2 + x, 0), 0), fin = FIN?.quellen?.jahre ? fundRow('', FIN.quellen.jahre.at(-1)).total : 0;
    v = `<div class="pp-k">${[[fmt(series()[i]), 'Studierende'], [currentOrgs().length, 'Hochschulen'], [fmt(nAr), 'Projekte'], [fin ? `${fmt(fin / 1e9, 2)} Mrd.` : '–', 'CHF Erlöse']].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>`; }
  if (n.id === 'hochschulen') { const r = currentOrgs().map((o) => ({ o, v: series({ org: o.id })[i] })).filter((d) => d.v).sort((a, b) => b.v - a.v).slice(0, 5);
    v = `<div class="pp-b">${r.map((d) => `<div><span>${signetImg(d.o.id, 36) || esc(d.o.kurz)}</span><u>${bar(d.v, r[0].v, n.c)}</u><b>${fmt(d.v)}</b></div>`).join('')}</div><p class="pp-n">Studierende ${sy(y)} · ${currentOrgs().length} Hochschulen</p>`; }
  if (n.id === 'themen') { const t = META.themen.filter((x) => x.id !== 'nicht-zuteilbar').map((x) => ({ x, v: series({ thema: x.id })[i] })).sort((a, b) => b.v - a.v);
    v = `<div class="pp-ic">${t.map((d) => `<span title="${esc(d.x.label)}" style="--s:${(0.45 + 0.55 * Math.sqrt(d.v / t[0].v)).toFixed(2)}">${fbIcon(d.x.id, 18)}</span>`).join('')}</div><p class="pp-n">Grösster: ${esc(t[0].x.label)} (${fmt(t[0].v)})</p>`; }
  if (n.id === 'projekte') { const yrs = AR.jahre || [], tot = yrs.map((_, k) => arFH().reduce((a, o) => a + (o.n[k] || 0), 0)), mx = Math.max(...tot, 1);
    v = `<div class="pp-sp">${tot.map((x) => `<i style="height:${(100 * x / mx).toFixed(0)}%;background:${n.c}"></i>`).join('')}</div><p class="pp-n">${fmt(tot.reduce((a, x) => a + x, 0))} Projekte nach Startjahr ${yrs[0] || ''}–${yrs.at(-1) || ''} · Quelle ARAMIS</p>`; }
  if (n.id === 'finanzierung' && FIN?.quellen?.jahre) { const fy = FIN.quellen.jahre.at(-1), r = fundRow('', fy);
    v = `<div class="pp-st">${FIN.quellen.gruppen.map((g) => `<i style="flex:${r.g[g.id]};background:${GCOL[g.id]}" title="${esc(g.label)}"></i>`).join('')}</div><div class="pp-lg">${FIN.quellen.gruppen.map((g) => `<span><i style="background:${GCOL[g.id]}"></i>${esc(g.label)} ${pct(r.g[g.id] / r.total, 0)}</span>`).join('')}</div><p class="pp-n">${fmt(r.total / 1e9, 2)} Mrd. CHF ${fy}</p>`; }
  if (n.id === 'nachwuchs') v = `<div class="pp-nw"><span>Lehre</span><i>→</i><span>Matura</span><i>→</i><span>FH</span><i>→</i><span>2035</span></div><p class="pp-n">Maturitäten, Lehre und Übergänge je Kanton · BFS-Szenarien</p>`;
  if (n.id === 'organisation') { v = `<div class="pp-mx">${Array.from({ length: 36 }, (_, k) => `<i style="opacity:${[1, .35, .7, .15, .55, .9][(k * 7) % 6]}"></i>`).join('')}</div><p class="pp-n">Matrix Hochschule × Fachbereich: welche Einheit ist wofür zuständig</p>`; }
  if (!v && NAVV[n.id]) v = `<div class="pp-v" data-v="${n.id}"><p class="pp-n">Lädt …</p></div>`;
  return `<div class="pp"><div class="pp-h"><span class="pn-ic" style="--c:${n.c}">${n.ic}</span><b>${esc(n.l)}</b></div><p>${esc(n.d)}</p>${v}</div>`;
}
// visuals that need more data: loaded on the first hover of the header item, then kept
const NAVJ = {}, navJ = (u) => (NAVJ[u] ??= fetch(u).then((r) => r.json()).catch(() => null));
const NAVV = {
  async themenkarte(c) { const T = await navJ('data/themen/index.json'); if (!T) return '';
    // the landing map in miniature (same circular layout as tkGraph): fields inside, topics on the ring, colour = trend
    const N = T.nodes, F = N.filter((x) => x.e === 'F'), Tp = N.filter((x) => x.e === 'T');
    const kids = Object.fromEntries(F.map((f) => [f.id, Tp.filter((t) => t.f === f.id).sort((a, b) => b.n - a.n)]));
    const tot = F.reduce((a, f) => a + Math.max(2, kids[f.id].length) + 1.2, 0), R1 = 185, R2 = 300, pos = {};
    let a0 = -Math.PI / 2;
    F.forEach((f) => { const span = 2 * Math.PI * (Math.max(2, kids[f.id].length) + 1.2) / tot, mid = a0 + span / 2; pos[f.id] = [R1 * Math.cos(mid), R1 * Math.sin(mid)];
      kids[f.id].forEach((t, i) => { const an = a0 + span * (0.6 + i) / (kids[f.id].length + 0.2); pos[t.id] = [R2 * Math.cos(an), R2 * Math.sin(an)]; }); a0 += span; });
    const mx = Math.max(...Tp.map((t) => t.n)), mxF = Math.max(...F.map((f) => f.n)), wmx = Math.max(...(T.edges || []).map((x) => x[2]), 1);
    const ed = (T.edges || []).filter(([x, y]) => pos[x] && pos[y]).sort((p, q) => q[2] - p[2]).slice(0, 80).map(([x, y, w]) => { const p = pos[x], q = pos[y];
      return `<path d="M${p[0].toFixed(0)},${p[1].toFixed(0)} Q${((p[0] + q[0]) * 0.18).toFixed(0)},${((p[1] + q[1]) * 0.18).toFixed(0)} ${q[0].toFixed(0)},${q[1].toFixed(0)}" stroke-opacity="${(0.05 + 0.2 * w / wmx).toFixed(2)}"/>`; }).join('');
    const sp = Tp.filter((t) => pos[t.f]).map((t) => `<line x1="${pos[t.f][0].toFixed(0)}" y1="${pos[t.f][1].toFixed(0)}" x2="${pos[t.id][0].toFixed(0)}" y2="${pos[t.id][1].toFixed(0)}"/>`).join('');
    const dots = Tp.map((t) => `<circle cx="${pos[t.id][0].toFixed(0)}" cy="${pos[t.id][1].toFixed(0)}" r="${(4 + 14 * Math.sqrt(t.n / mx)).toFixed(1)}" fill="${tkCol(t.m)}"/>`).join('');
    const fd = F.map((f) => `<circle cx="${pos[f.id][0].toFixed(0)}" cy="${pos[f.id][1].toFixed(0)}" r="${(12 + 22 * Math.sqrt(f.n / mxF)).toFixed(1)}" fill="${tkCol(f.m)}" stroke="#fff" stroke-width="3"/>`).join('');
    return `<svg class="pp-tk" viewBox="-330 -330 660 660" aria-hidden="true"><g class="pp-tk-e">${ed}</g><g class="pp-tk-s">${sp}</g>${dots}${fd}</svg>
      <p class="pp-n">${F.length} Themenfelder (innen) · ${Tp.length} Themen (Ring) · Kreis = Aktivität, <span style="color:#d0581a">orange</span> wächst, <span style="color:#2a6db5">blau</span> schrumpft</p>`; },
  async angebote(c) { const H = await navJ('data/hub.json'); if (!H) return '';
    const st = { S: ['Bachelor, Master', '#3d6fb0'], W: ['Weiterbildung (CAS, DAS, MAS)', '#8fb0dc'], K: ['Kurse', '#d5e1f0'] }, cnt = { S: 0, W: 0, K: 0 }, fh = {};
    H.off.forEach((o) => { cnt[o[3]] = (cnt[o[3]] || 0) + 1; fh[o[0]] = (fh[o[0]] || 0) + 1; });
    const tot = H.off.length, r = Object.entries(fh).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = r[0]?.[1] || 1;
    return `<div class="pp-st">${Object.entries(st).map(([k, [l, col]]) => `<i style="flex:${cnt[k]};background:${col}" title="${l}: ${fmt(cnt[k])}"></i>`).join('')}</div>
      <div class="pp-lg">${Object.entries(st).map(([k, [l, col]]) => `<span><i style="background:${col}"></i>${l} ${fmt(cnt[k])}</span>`).join('')}</div>
      <div class="pp-b">${r.map(([f, v]) => `<div><span>${signetImg(`org:${f}`, 36) || esc(f)}</span><u><i style="width:${(100 * v / mx).toFixed(1)}%;background:${c}"></i></u><b>${fmt(v)}</b></div>`).join('')}</div><p class="pp-n">${fmt(tot)} Angebote im aktuellen Katalog</p>`; },
  async partner(c) { const K = await navJ('data/partner_karte.json'); if (!K) return '';
    const W = 300, Hh = Math.round(300 * K.h / K.w);
    return `<svg class="pp-map" viewBox="0 0 ${K.w} ${K.h}" width="${W}" height="${Hh}">${K.p.map(([, x, y, n]) => `<circle cx="${x}" cy="${y}" r="${Math.max(1.6, (1 + 1.3 * Math.sqrt(n)) * 0.55).toFixed(2)}" fill="${c}" fill-opacity=".35"/>`).join('')}</svg>
      <p class="pp-n">${fmt(K.p.length)} Partner am Sitz · Kreis = Projekte mit Hochschulen</p>`; },
  async personen(c) { const H = await navJ('data/hub.json'); if (!H?.pers) return '';
    const r = Object.entries(H.pers.fh).filter(([, a]) => a[2]).map(([f, a]) => [f, a[2], false]).sort((a, b) => b[1] - a[1]), mx = r[0]?.[1] || 1;
    const no = Object.entries(H.pers.fh).filter(([, a]) => !a[2] && a[0] >= 100).map(([f]) => orgById(`org:${f}`)?.kurz || f);
    return `<div class="pp-b">${r.map(([f, v, noP]) => `<div><span>${signetImg(`org:${f}`, 36) || esc(f)}</span><u><i style="width:${(100 * v / mx).toFixed(1)}%;background:${c};opacity:${noP ? 0.45 : 1}"></i></u><b>${fmt(v)}</b></div>`).join('')}</div>
      <p class="pp-n">${fmt(r.reduce((a, x) => a + x[1], 0))} Personen mit offiziellem Profil (heutiger Stand)${no.length ? ` · ohne Profilverzeichnis, nur aus Projektdaten: ${esc(no.join(', '))}` : ''}</p>`; },
  async strategien(c) { const S = await navJ('data/strategien.json'); if (!S) return '';
    const lv = {}; S.docs.forEach((d) => { lv[d.ebene] = (lv[d.ebene] || 0) + 1; });
    const th = {}; Object.values(S.th || {}).forEach((m) => Object.entries(m).forEach(([k, v]) => { th[k] = (th[k] || 0) + v; }));
    const top = Object.entries(th).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = top[0]?.[1] || 1, LC = { Bund: '#7a5c1e', Kanton: '#b08a3e', Hochschule: '#d9c08a', FH: '#d9c08a' };
    return `<div class="pp-st">${Object.entries(lv).map(([k, v]) => `<i style="flex:${v};background:${LC[k] || '#cbb88f'}" title="${esc(k)}: ${v}"></i>`).join('')}</div>
      <div class="pp-lg">${Object.entries(lv).map(([k, v]) => `<span><i style="background:${LC[k] || '#cbb88f'}"></i>${esc(k)} ${v} Dokumente</span>`).join('')}</div>
      <div class="pp-tb">${top.map(([k, v]) => `<div><span>${esc(k)}</span><u><i style="width:${(100 * v / mx).toFixed(1)}%;background:${c}"></i></u><b>${v}</b></div>`).join('')}</div>
      <p class="pp-n">${fmt((S.bt || []).length)} Ziele mit Zahl · häufigste Themen in Strategien</p>`; },
};
document.addEventListener('mouseover', async (e) => { const a = e.target.closest?.('.pnav .pn'); if (!a) return; const el = a.querySelector('.pp-v:not([data-done])'); if (!el) return;
  el.dataset.done = '1'; const n = NAV.find((x) => x.id === el.dataset.v); try { el.innerHTML = (await NAVV[n.id](n.c)) || ''; } catch { el.innerHTML = ''; } });
// home hub (UC-HOME): the Hochschule in the centre, all perspectives of the header around it, each linked by a verb.
// Connectors are measured from the real layout; they draw in on load, flow continuously, and a guided tour highlights one perspective after another.
const HX = [ // id, row (t = top, b = bottom), verb, inward flow, teaser
  ['nachwuchs', 't', 'zieht an', true, 'Woher kommen die Studierenden von morgen? Maturitäten, Lehre und Übergänge je Kanton – und was das BFS bis 2035 erwartet.'],
  ['themen', 't', 'lehrt in', false, 'Zwölf Fachbereiche von Technik bis Gesundheit: Wo wächst die Nachfrage, welche Hochschule ist wo stark?'],
  ['themenkarte', 't', 'arbeitet an', false, 'Von KI bis Pflege: Welche Themen bearbeiten die Fachhochschulen in Projekten, Studium und Weiterbildung – und wer arbeitet woran?'],
  ['projekte', 't', 'forscht in', false, 'Tausende Bundesprojekte mit FH-Beteiligung seit 2000 – mit Geldgebern, Partnern und Ergebnissen.'],
  ['personen', 'b', 'beschäftigt', false, 'Wer arbeitet wo? Personen mit Departement, Institut, Kompetenzzentrum und Campus – und den Projekten, an denen sie beteiligt sind.'],
  ['organisation', 'b', 'gliedert sich in', false, 'Departemente, Schulen und Institute: Wie ist jede Fachhochschule aufgebaut?'],
  ['finanzierung', 'b', 'wird bezahlt von', false, 'Kantone, Bund und Dritte: Wer bezahlt Lehre, Forschung und Weiterbildung – und wie viel?'],
  ['partner', 'b', 'arbeitet mit', false, 'Firmen und Institutionen, mit denen die Fachhochschulen forschen und ihre Ergebnisse umsetzen.'],
  ['angebote', 'b', 'bietet an', false, 'Bachelor, Master und Weiterbildung: Was kann man wo studieren – nach Hochschule, Departement und Thema, mit Link zur offiziellen Seite.'],
  ['strategien', 't', 'verfolgt', true, 'Was wollen Bund, Kantone und Fachhochschulen erreichen? Ziele mit Zahl, was daraus wurde – und wie gut die BFS-Prognosen trafen.']];
// cross-links between perspectives (shown faintly, lit when one of the two is active): the data are linked with each other
const HXR = [['themenkarte', 'projekte'], ['themenkarte', 'angebote'], ['themenkarte', 'themen'], ['projekte', 'partner'], ['projekte', 'personen'], ['personen', 'organisation'], ['projekte', 'finanzierung'], ['themen', 'projekte'], ['nachwuchs', 'themen'], ['partner', 'personen'], ['organisation', 'finanzierung'], ['strategien', 'finanzierung'], ['strategien', 'nachwuchs'], ['angebote', 'themen'], ['angebote', 'nachwuchs']];
// ---------- Landing page prototypes (UC-EI-01, M-01, M-11, navigation.html «Folgerungen»):
// #/start2 «Wer – Was – Worüber»: actors → activities → lenses, bands with real counts, a lens (Thema, Kanton, Zeitraum)
// recomputes every number, and a rotating real example (project or partner) lights up its path through the columns.
// #/start3 question-led entry: questions from the use cases, each with a live answer and its path in the same schematic.
let HUB = null; const WXT = {};
async function hubData() {
  await Promise.all([loadOrg(), loadGeo()]);
  HUB ??= await fetch('data/hub.json').then((r) => r.json());
  PART ??= await fetch('data/partner.json').then((r) => r.json());
  if (!HUB._byP) {
    const m = PART.projekte.map(() => []); PART.orgs.forEach((o) => o.p.forEach((i) => m[i]?.push(o))); HUB._byP = m;
    HUB._ti = Object.fromEntries(HUB.t.map((x, i) => [x[0], i]));
    const kt = {}; ORG.einheiten.filter((u) => !u.hist).forEach((u) => (u.standorte || []).forEach((s) => { const k = GEO?.orte?.[s]?.kt; if (k) (kt[u.fh] ??= new Set()).add(k); })); HUB._fhKt = kt;
  }
  return HUB;
}
const wxY = () => new Date().getFullYear();
// subset for a lens L = { t: topic index or -1, kt: canton or '', per: 0 | 5 | 10 (last years), fh: FH id or '' }
function wxSub(L) {
  const H = HUB, P = PART.projekte, fhs = new Set(currentOrgs().map((o) => o.id)), y0 = L.per ? wxY() - L.per + 1 : 0;
  const pi = [];
  P.forEach((q, i) => {
    if (L.t >= 0 && !H.pt[i].includes(L.t)) return; if (y0 && +q[4] < y0) return; if (L.fh && !q[3].includes(L.fh)) return;
    if (L.kt && !(H._byP[i].some((o) => o.kt === L.kt) || q[3].some((f) => H._fhKt[f]?.has(L.kt)))) return; pi.push(i);
  });
  const fh = new Map(), pa = new Map(), gg = new Map(); let chf = 0, fhL = 0, paL = 0;
  pi.forEach((i) => { const q = P[i]; chf += +q[5] || 0;
    q[3].forEach((f) => { if (fhs.has(f)) { fh.set(f, (fh.get(f) || 0) + 1); fhL++; } });
    H._byP[i].forEach((o) => { pa.set(o, (pa.get(o) || 0) + 1); paL++; });
    const g = q[6] || 'unbekannt', x = gg.get(g) || [0, 0]; x[0]++; x[1] += +q[5] || 0; gg.set(g, x); });
  const off = H.off.filter((o) => (L.t < 0 || o[2].includes(L.t)) && (!L.kt || o[1] === L.kt) && (!L.fh || `org:${o[0]}` === L.fh));
  const tc = new Map(); pi.forEach((i) => H.pt[i].forEach((t) => { if (H.t[t][2] >= 0) tc.set(t, (tc.get(t) || 0) + 1); }));
  const kc = new Map(); pa.forEach((n, o) => { if (o.kt) kc.set(o.kt, (kc.get(o.kt) || 0) + 1); });
  const yc = {}; pi.forEach((i) => { const y = +P[i][4]; if (y >= 2000) yc[y] = (yc[y] || 0) + 1; });
  const units = ORG.einheiten.filter((u) => !u.hist && fhs.has(u.fh) && (!L.fh || u.fh === L.fh) && (!L.kt || (u.standorte || []).some((s) => GEO?.orte?.[s]?.kt === L.kt))).length;
  const PF = H.pers.fh, sumP = (k) => Object.entries(PF).filter(([f]) => !L.fh || `org:${f}` === L.fh).reduce((a, [, x]) => a + x[k], 0);
  const pers = L.t >= 0 || L.per ? null : L.kt ? (H.pers.kt[L.kt] || 0) : sumP(0), persP = L.t >= 0 || L.kt || L.per ? null : sumP(1);
  return { pi, fh, pa, gg, chf, fhL, paL, off, tc, kc, yc, units, pers, persP };
}
const WXN = { // node → [NAV id for icon/colour, label, href]
  fh: ['hochschulen', 'Hochschulen', '#/hochschulen'], unit: ['organisation', 'Departemente und Institute', '#/organisation'], pers: ['personen', 'Personen', '#/personen'],
  pa: ['partner', 'Partner', '#/partner'], gg: ['finanzierung', 'Geldgeber', '#/finanzierung'],
  pj: ['projekte', 'Forschungsprojekte', '#/projekte'], an: ['angebote', 'Angebot: Studium und Weiterbildung', '#/angebote'], chf: ['finanzierung', 'Bewilligte Projektmittel', '#/finanzierung'],
  th: ['themenkarte', 'Themen', '#/themenkarte'], kt: ['nachwuchs', 'Kantone', '#/partner'], zt: ['strategien', 'Zeit', '#/projekte'],
};
const WXB = [['fh', 'pj'], ['fh', 'an'], ['unit', 'an'], ['pers', 'pj'], ['pa', 'pj'], ['gg', 'pj'], ['gg', 'chf'], ['pj', 'th'], ['pj', 'kt'], ['pj', 'zt'], ['an', 'th'], ['an', 'kt']];
function wxCard(k) { const N = Object.fromEntries(NAV.map((n) => [n.id, n])), [nid, l, h] = WXN[k];
  return `<a class="wx-n" data-n="${k}" href="${h}" style="--c:${N[nid]?.c || '#1f5fa8'}"><span class="hx-ic">${N[nid]?.ic || ''}</span><span class="wx-tx"><b class="wx-v">…</b><span class="wx-l">${l}</span><small class="wx-s"></small></span></a>`; }
function wxSchema(mini) {
  return `<div class="wx-g${mini ? ' mini' : ''}"><svg class="wx-svg" aria-hidden="true"></svg>
    <div class="wx-col"><h4>Wer <small>Akteure</small></h4>${['fh', 'unit', 'pers', 'pa', 'gg'].map(wxCard).join('')}</div>
    <div class="wx-col"><h4>Was <small>Tätigkeiten</small></h4>${['pj', 'an', 'chf'].map(wxCard).join('')}</div>
    <div class="wx-col"><h4>Worüber <small>Linsen</small></h4>${['th', 'kt', 'zt'].map(wxCard).join('')}</div></div>`;
}
function wxTopicOpts(sel, allLabel = 'alle Themen') {
  const T = HUB.t; return `<option value="-1">${allLabel}</option>${T.map((x, i) => [x, i]).filter(([x]) => x[2] < 0).map(([f, fi]) => `<optgroup label="${esc(f[1])}"><option value="${fi}"${sel === fi ? ' selected' : ''}>${esc(f[1])} (ganzes Feld)</option>${T.map((x, i) => [x, i]).filter(([x]) => x[2] === fi).sort((a, b) => a[0][1].localeCompare(b[0][1], 'de')).map(([x, i]) => `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(x[1])}</option>`).join('')}</optgroup>`).join('')}`;
}
const wxKtOpts = (sel, allLabel = 'alle Kantone') => `<option value="">${allLabel}</option>${[...KT_NR].sort().map((k) => `<option${sel === k ? ' selected' : ''}>${k}</option>`).join('')}`;
// numbers, sublines and bands of the schematic for a subset S
function wxFill(root, S, L) {
  const set = (k, v, sub) => { const n = root.querySelector(`[data-n="${k}"]`); if (!n) return; const b = $('.wx-v', n), to = v == null ? null : +v;
    const tok = (b._tok = {});
    if (to == null) { b.textContent = '–'; b.dataset.v = 0; } else { const from = +(b.dataset.v || 0), t0 = performance.now(); b.dataset.v = to;
      const st = (t) => { if (b._tok !== tok) return; const e = Math.min(1, (t - t0) / 600), x = from + (to - from) * (1 - Math.pow(1 - e, 3)); b.textContent = k === 'chf' ? chfR(x).replace('CHF ', '') : fmt(Math.round(x)); if (e < 1 && b.isConnected) requestAnimationFrame(st); }; requestAnimationFrame(st); }
    $('.wx-s', n).innerHTML = sub || ''; };
  const firms = [...S.pa.keys()].filter((o) => o.t === 'Firma').length, ggTop = [...S.gg].sort((a, b) => b[1][1] - a[1][1]).slice(0, 2).map(([g]) => g).join(', ');
  const offG = (g) => S.off.filter((o) => o[3] === g).length;
  set('fh', S.fh.size, `${fmt(S.fhL)} Projektbeteiligungen`);
  set('unit', S.units, L.t >= 0 ? 'nicht nach Thema' : 'aktuelle Struktur');
  set('pers', S.pers, S.pers == null ? (L.per ? 'Stand heute' : 'nicht nach Thema') : S.persP != null ? `${fmt(S.persP)} mit Bundesprojekten` : 'nach Campus');
  set('pa', S.pa.size, `${fmt(firms)} Firmen`);
  set('gg', S.gg.size, ggTop);
  set('pj', S.pi.length, 'ARAMIS, mit Partnern');
  set('an', S.off.length, `${fmt(offG('S'))} Studium · ${fmt(offG('W'))} Weiterbildung`);
  set('chf', S.chf, 'CHF, ganze Projekte');
  const chip = (attr, v, l, n) => `<button type="button" class="wx-chip" data-${attr}="${v}">${esc(l)} <i>${fmt(n)}</i></button>`;
  const tN = root.querySelector('[data-n="th"]'), kN = root.querySelector('[data-n="kt"]'), zN = root.querySelector('[data-n="zt"]');
  if (tN) { $('.wx-v', tN).textContent = fmt(S.tc.size); $('.wx-s', tN).innerHTML = [...S.tc].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => chip('t', t, HUB.t[t][1], n)).join(''); }
  if (kN) { $('.wx-v', kN).textContent = fmt(S.kc.size); $('.wx-s', kN).innerHTML = [...S.kc].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => chip('kt', k, k, n)).join(''); }
  if (zN) { const Y = wxY(), ys = Array.from({ length: Y - 2000 + 1 }, (_, i) => 2000 + i), mx = Math.max(1, ...ys.map((y) => S.yc[y] || 0));
    $('.wx-v', zN).textContent = '2000–' + String(Y).slice(2);
    $('.wx-s', zN).innerHTML = `<span class="wx-spark">${ys.map((y) => `<i style="height:${(100 * (S.yc[y] || 0) / mx).toFixed(0)}%" title="${y}: ${fmt(S.yc[y] || 0)} Projekte"></i>`).join('')}</span>`; }
  root._bands = { 'fh>pj': [S.fhL, `${fmt(S.fhL)} Beteiligungen von Hochschulen an Projekten`], 'fh>an': [S.off.length, `${fmt(S.off.length)} Angebote`],
    'unit>an': [S.off.filter((o) => o[4]).length, `${fmt(S.off.filter((o) => o[4]).length)} Angebote mit Departement`],
    'pers>pj': [S.persP || 0, S.persP ? `${fmt(S.persP)} Personen mit Bundesprojekten (ARAMIS)` : 'nach dieser Linse nicht verfügbar'],
    'pa>pj': [S.paL, `${fmt(S.paL)} Beteiligungen von Partnern`], 'gg>pj': [S.pi.length, `${fmt(S.pi.length)} Projekte, je ein Geldgeber`],
    'gg>chf': [S.pi.length, `${chfR(S.chf)} bewilligt`] };
  wxBands(root);
}
function wxBands(root) {
  const g = $('.wx-g', root), svg = $('.wx-svg', root); if (!g || !svg) return; const R = g.getBoundingClientRect();
  const B = root._bands || {}, mx = Math.max(1, ...Object.values(B).map((x) => x[0])), c = (k) => getComputedStyle(root.querySelector(`[data-n="${k}"]`)).getPropertyValue('--c');
  svg.setAttribute('viewBox', `0 0 ${R.width} ${R.height}`); svg.setAttribute('width', R.width); svg.setAttribute('height', R.height);
  const box = (k) => root.querySelector(`[data-n="${k}"]`).getBoundingClientRect(), slot = (list, k, me) => { const L2 = list.filter((x) => x !== undefined), i = L2.indexOf(me); return L2.length < 2 ? 0.5 : 0.25 + 0.5 * i / (L2.length - 1); };
  const inc = (k) => WXB.filter(([, b]) => b === k).map(([a]) => a).sort((x, y) => box(x).top - box(y).top), out = (k) => WXB.filter(([a]) => a === k).map(([, b]) => b).sort((x, y) => box(x).top - box(y).top);
  svg.innerHTML = WXB.map(([a, b]) => { const A = box(a), Bb = box(b);
    const x1 = A.right - R.left, y1 = A.top + A.height * slot(out(a), a, b) - R.top, x2 = Bb.left - R.left, y2 = Bb.top + Bb.height * slot(inc(b), b, a) - R.top, dx = (x2 - x1) / 2, d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
    const v = B[`${a}>${b}`]; if (!v) return `<path class="wx-lk" data-a="${a}" data-b="${b}" d="${d}"/>`;
    const w = v[0] ? 2 + 16 * Math.sqrt(v[0] / mx) : 1; return `<path class="wx-bd${v[0] ? '' : ' off'}" data-a="${a}" data-b="${b}" d="${d}" style="stroke:${c(a)};stroke-width:${w.toFixed(1)}px"><title>${esc(v[1])}</title></path>`; }).join('');
}
function wxLight(root, ks) {
  const on = new Set(ks || []); root.classList.toggle('lit', on.size > 0);
  root.querySelectorAll('.wx-n').forEach((n) => n.classList.toggle('on', on.has(n.dataset.n)));
  root.querySelectorAll('.wx-svg path').forEach((p) => p.classList.toggle('on', on.has(p.dataset.a) && on.has(p.dataset.b)));
}
// ---- A + B: page #/start2
async function pageStart2() {
  pageHome();
  const host = $('.hx')?.parentElement; if (!host) return;
  $('.hx-tease')?.remove(); $('.hx').outerHTML = '<div id="wx" class="wx"><p class="muted small">Lädt …</p></div>';
  $('.h2o-l h1').textContent = 'Wer macht was – und worüber?';
  $('.h2o-l .lead').innerHTML = 'Hochschulen, Personen und Partner <b>tun</b> etwas: forschen, lehren, weiterbilden. Jede Linse – Thema, Kanton, Zeitraum – zeigt dasselbe Netz aus einem anderen Blickwinkel.';
  await hubData(); const root = $('#wx'); if (!root) return;
  const L = { t: -1, kt: '', per: 0, fh: '' };
  root.innerHTML = `<div class="wx-lens"><span class="wx-ll">Linse</span>
      <label>Thema <select data-k="t">${wxTopicOpts(-1)}</select></label>
      <label>Kanton <select data-k="kt">${wxKtOpts('')}</select></label>
      <span class="seg" role="group" aria-label="Zeitraum">${[[0, 'seit 2000'], [10, '10 Jahre'], [5, '5 Jahre']].map(([v, l]) => `<button type="button" data-per="${v}" aria-pressed="${!v}">${l}</button>`).join('')}</span>
      <button type="button" class="wx-reset" hidden>× Linse aufheben</button></div>
    ${wxSchema(false)}
    <div class="wx-ex"><div class="wx-ex-h"><span class="eyebrow">Ein Beispiel aus den Daten</span><span class="wx-ex-nav"><button type="button" data-ex="-1" aria-label="voriges Beispiel">‹</button><button type="button" data-ex="1" aria-label="nächstes Beispiel">›</button></span></div><div class="wx-ex-b"></div></div>`;
  let S, ex = [], ei = 0, timer = null, paused = false;
  const update = () => {
    S = wxSub(L); wxFill(root, S, L);
    $('.wx-reset', root).hidden = L.t < 0 && !L.kt && !L.per;
    root.querySelectorAll('[data-per]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.per === L.per));
    $('[data-k="t"]', root).value = L.t; $('[data-k="kt"]', root).value = L.kt;
    // examples: big projects with partners and a funder, alternating with the most active partner companies
    const pj = S.pi.filter((i) => HUB._byP[i].length >= 2 && PART.projekte[i][6]).sort((a, b) => (+PART.projekte[b][5] || 0) - (+PART.projekte[a][5] || 0)).slice(0, 24);
    const fi = [...S.pa].filter(([o]) => o.t === 'Firma').sort((a, b) => b[1] - a[1]).slice(0, 12).map(([o]) => o);
    ex = []; for (let k = 0; k < Math.max(pj.length, fi.length); k++) { if (pj[k] != null) ex.push(['p', pj[k]]); if (k % 2 === 1 && fi[k >> 1]) ex.push(['f', fi[k >> 1]]); }
    ei = 0; showEx();
  };
  const sat = (html, ang, r, cls = '') => { const x = 50 + r * Math.cos(ang), y = 50 + r * 1.05 * Math.sin(ang); return [`<span class="wx-sat ${cls}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">${html}</span>`, x, y]; };
  const star = (center, sats) => { const pts = sats.map((s, i) => sat(s[0], -Math.PI / 2 + (2 * Math.PI * i) / sats.length, 40, s[1]));
    return `<div class="wx-star"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${pts.map(([, x, y]) => `<line x1="50" y1="50" x2="${x}" y2="${y}"/>`).join('')}</svg>${pts.map((p) => p[0]).join('')}<span class="wx-ctr">${center}</span></div>`; };
  const lg = (o) => (o.logo ? `<img src="${esc(o.logo)}" alt="" class="${o.logo_hell ? 'dark' : ''}">` : `<b>${esc((o.n || '').slice(0, 2))}</b>`);
  function showEx() {
    const b = $('.wx-ex-b', root); if (!b) return; const e = ex[ei % Math.max(1, ex.length)];
    if (!e) { b.innerHTML = '<p class="muted small">Für diese Linse gibt es kein Beispiel mit Partnern.</p>'; wxLight(root, []); return; }
    if (e[0] === 'p') { const i = e[1], q = PART.projekte[i], ps = HUB._byP[i].slice(0, 3), t = HUB.pt[i].find((x) => HUB.t[x][2] >= 0), fhs = q[3].filter((f) => orgById(f));
      b.innerHTML = `${star(`<b>Projekt</b>${esc((q[2] || '').split(/\s[-–:]\s/)[0].slice(0, 34))}`, [...fhs.slice(0, 2).map((f) => [signetImg(f, 30) || esc(orgById(f).kurz), 'fh']), ...ps.map((o) => [lg(o), 'pa']), [esc(q[6] || '–'), 'gg'], [q[4], 'zt'], ...(t != null ? [[esc(HUB.t[t][1]), 'th']] : [])])}
        <div class="wx-ex-t"><b>${esc(q[2])}</b><p>${esc(fhs.map((f) => orgById(f).kurz).join(' und '))} forschen ${q[4] ? `seit ${q[4]} ` : ''}mit ${esc(HUB._byP[i].slice(0, 3).map((o) => (o.n || '').replace(/&amp;/g, '&')).join(', '))}${HUB._byP[i].length > 3 ? ` und ${HUB._byP[i].length - 3} weiteren` : ''}. ${q[6] ? `Geldgeber: ${esc(q[6])}${q[5] ? `, ${chfR(+q[5])}` : ''}${/\.$/.test(chfR(+q[5] || 0)) && q[5] ? '' : '.'}` : ''}${t != null ? ` Thema: ${esc(HUB.t[t][1])}.` : ''}</p>
        <p class="wx-ex-go"><button type="button" class="btn" data-open-p="${i}">Projekt ansehen</button><span class="small muted">So läuft der Weg: Hochschule → Projekt → Partner, Geldgeber, Thema, Jahr</span></p></div>`;
      wxLight(root, ['fh', 'pj', 'pa', 'gg', 'chf', 'zt', ...(t != null ? ['th'] : [])]);
    } else { const o = e[1], P = o.p.map((i) => PART.projekte[i]), F = new Map(), G = new Map(), T = new Map();
      P.forEach((q) => { q[3].forEach((f) => F.set(f, (F.get(f) || 0) + 1)); if (q[6]) G.set(q[6], (G.get(q[6]) || 0) + 1); });
      o.p.forEach((i) => HUB.pt[i].forEach((t) => { if (HUB.t[t][2] >= 0) T.set(t, (T.get(t) || 0) + 1); }));
      const fh = [...F].sort((a, b) => b[1] - a[1]).map(([f]) => f).filter((f) => orgById(f)), tt = [...T].sort((a, b) => b[1] - a[1])[0]?.[0], gg = [...G].sort((a, b) => b[1] - a[1])[0]?.[0];
      b.innerHTML = `${star(`${lg(o)}<span>${esc((o.n || '').replace(/&amp;/g, '&').slice(0, 30))}</span>`, [...fh.slice(0, 3).map((f) => [signetImg(f, 30) || esc(orgById(f).kurz), 'fh']), [`${fmt(o.p.length)} Projekte`, 'pj'], ...(o.kt ? [[o.kt, 'kt']] : []), ...(gg ? [[esc(gg), 'gg']] : []), ...(tt != null ? [[esc(HUB.t[tt][1]), 'th']] : [])])}
        <div class="wx-ex-t"><b>${esc((o.n || '').replace(/&amp;/g, '&'))}</b><p>${o.ort ? `Sitz ${esc(o.ort)}${o.kt ? ` ${o.kt}` : ''}. ` : ''}${fmt(o.p.length)} Projekte mit ${esc(fh.slice(0, 4).map((f) => orgById(f).kurz).join(', '))}${gg ? `, meist finanziert von ${esc(gg)}` : ''}.${tt != null ? ` Häufigstes Thema: ${esc(HUB.t[tt][1])}.` : ''}</p>
        <p class="wx-ex-go"><a class="btn" href="#/partner/${encodeURIComponent(o.id)}">Partner ansehen</a><span class="small muted">So läuft der Weg: Partner → Projekte → Hochschulen, Geldgeber, Thema, Kanton</span></p></div>`;
      wxLight(root, ['pa', 'pj', 'fh', 'gg', ...(o.kt ? ['kt'] : []), ...(tt != null ? ['th'] : [])]);
    }
  }
  const tick = () => { clearInterval(timer); if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; timer = setInterval(() => { if (!root.isConnected) { clearInterval(timer); return; } if (!paused) { ei = (ei + 1) % Math.max(1, ex.length); showEx(); } }, 7000); };
  root.addEventListener('change', (e) => { const k = e.target.dataset.k; if (!k) return; L[k] = k === 't' ? +e.target.value : e.target.value; update(); tick(); });
  root.addEventListener('click', (e) => {
    const p = e.target.closest('[data-per]'), c = e.target.closest('.wx-chip'), x = e.target.closest('[data-ex]'), op = e.target.closest('[data-open-p]');
    if (p) { L.per = +p.dataset.per; update(); tick(); }
    else if (c) { e.preventDefault(); if (c.dataset.t) L.t = +c.dataset.t; if (c.dataset.kt) L.kt = c.dataset.kt; update(); tick(); }
    else if (x) { ei = (ei + (+x.dataset.ex) + ex.length) % Math.max(1, ex.length); showEx(); tick(); }
    else if (op) openPaProject(+op.dataset.openP);
    else if (e.target.closest('.wx-reset')) { Object.assign(L, { t: -1, kt: '', per: 0 }); update(); tick(); }
  });
  const exEl = $('.wx-ex', root); exEl.addEventListener('mouseenter', () => { paused = true; }); exEl.addEventListener('mouseleave', () => { paused = false; });
  // hovering a card lights its bands
  root.addEventListener('mouseover', (e) => { const n = e.target.closest('.wx-n'); if (!n || e.target.closest('.wx-ex')) return; const k = n.dataset.n; wxLight(root, [k, ...WXB.filter((b) => b.includes(k)).flat()]); paused = true; });
  $('.wx-g', root).addEventListener('mouseleave', () => { paused = false; showEx(); });
  addEventListener('resize', () => root.isConnected && wxBands(root));
  update(); tick();
}
// ---- D: page #/start3, question-led entry
const WQ = [
  { q: 'Welche Firmen forschen mit den Fachhochschulen zu', sel: 't', def: 'ko-ki-machine-learning', path: ['th', 'pj', 'pa'],
    a: (S) => { const F = [...S.pa].filter(([o]) => o.t === 'Firma').sort((a, b) => b[1] - a[1]); return `<b>${fmt(F.length)} Firmen</b> in ${fmt(S.pi.length)} Projekten – am häufigsten ${F.slice(0, 3).map(([o]) => `<span class="wq-pn">${partLogo(o, 14)}${esc((o.n || '').replace(/&amp;/g, '&'))}</span>`).join(', ')}`; },
    go: (v) => `#/themenkarte/${HUB.t[v]?.[0] || ''}`, gl: 'Zum Thema' },
  { q: 'Was kann man studieren im Kanton', sel: 'kt', def: 'LU', path: ['kt', 'an', 'th'],
    a: (S) => { const T = new Map(); S.off.forEach((o) => o[2].forEach((t) => { if (HUB.t[t][2] >= 0) T.set(t, (T.get(t) || 0) + 1); })); const g = (x) => S.off.filter((o) => o[3] === x).length;
      return `<b>${fmt(S.off.length)} Angebote</b> (${fmt(g('S'))} Studiengänge, ${fmt(g('W'))} Weiterbildungen) – Themen: ${esc([...T].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => HUB.t[t][1]).join(', '))}`; },
    go: () => '#/angebote', gl: 'Zu den Angeboten' },
  { q: 'Wer bezahlt die Forschung der FH zu', sel: 't', def: -1, path: ['gg', 'pj', 'chf', 'th'],
    a: (S) => `<b>${chfR(S.chf)}</b> in ${fmt(S.pi.length)} Projekten – ${esc([...S.gg].sort((a, b) => b[1][1] - a[1][1]).slice(0, 3).map(([g, x]) => `${g} ${chfR(x[1]).replace('CHF ', '')}`).join(', '))}`,
    go: () => '#/finanzierung', gl: 'Zur Finanzierung' },
  { q: 'Welche Hochschule ist führend beim Thema', sel: 't', def: 'ko-pflege', path: ['th', 'pj', 'fh'],
    a: (S) => `${[...S.fh].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n], i) => `${i ? '' : '<b>'}${esc(orgById(f)?.kurz || f)} ${fmt(n)}${i ? '' : '</b>'}`).join(' · ')} Projekte`,
    go: (v) => `#/themenkarte/${HUB.t[v]?.[0] || ''}`, gl: 'Zum Thema' },
  { q: 'Mit wem arbeitet zusammen:', sel: 'fh', def: 'org:hslu', path: ['fh', 'pj', 'pa'],
    a: (S) => { const F = [...S.pa].sort((a, b) => b[1] - a[1]); return `<b>${fmt(S.pa.size)} Partner</b> in ${fmt(S.pi.length)} Projekten – am häufigsten ${F.slice(0, 3).map(([o]) => `<span class="wq-pn">${partLogo(o, 14)}${esc((o.n || '').replace(/&amp;/g, '&'))}</span>`).join(', ')}`; },
    go: (v) => `#/org/${short(v)}`, gl: 'Zur Hochschule' },
  { q: 'Welche Themen wachsen in der Forschung?', sel: '', path: ['zt', 'pj', 'th'],
    a: () => { const Y = wxY(), a = wxSub({ t: -1, kt: '', per: 5, fh: '' }), all = wxSub({ t: -1, kt: '', per: 10, fh: '' }), n0 = all.pi.length - a.pi.length;
      const R = [...a.tc].map(([t, n]) => [t, n, (all.tc.get(t) || 0) - n]).filter((x) => x[1] >= 15 && x[2] >= 5).map((x) => [x[0], (x[1] / a.pi.length) / (x[2] / n0) - 1]).sort((p, q) => q[1] - p[1]);
      return `${R.slice(0, 3).map(([t, r], i) => `${i ? '' : '<b>'}${esc(HUB.t[t][1])} ${r >= 0 ? '+' : ''}${fmt(r * 100)} %${i ? '' : '</b>'}`).join(' · ')} <span class="muted">(Anteil an Projekten ${Y - 4}–${Y} gegenüber den 5 Jahren davor)</span>`; },
    go: () => '#/themenkarte', gl: 'Zur Themenkarte' },
  { q: 'Wer arbeitet an', sel: 'fh', def: 'org:zhaw', path: ['fh', 'unit', 'pers', 'pj'],
    a: (S) => `<b>${fmt(S.pers || 0)} Personen</b> in ${fmt(S.units)} Einheiten – ${fmt(S.persP || 0)} davon in Bundesprojekten (ARAMIS)`,
    go: () => '#/personen', gl: 'Zu den Personen' },
];
async function pageStart3() {
  pageHome();
  const hx = $('.hx'); if (!hx) return; $('.hx-tease')?.remove();
  $('.h2o-l h1').textContent = 'Was möchten Sie über die Fachhochschulen wissen?';
  $('.h2o-l .lead').innerHTML = 'Wählen Sie eine Frage – die Antwort kommt direkt aus den Daten, der Weg dahin leuchtet rechts im Netz auf.';
  hx.outerHTML = '<div id="wq" class="wq"><p class="muted small">Lädt …</p></div>';
  // the map on the right becomes the schematic
  const r = $('.h2o-r'); r.innerHTML = `<div id="wqs" class="wx wqs"><p class="eyebrow">Wer – Was – Worüber</p>${'<div class="wx-g mini"></div>'}<p class="small muted wqs-c">Hover über eine Frage zeigt ihren Weg durch die Daten.</p></div>`;
  await hubData(); const root = $('#wq'), sch = $('#wqs'); if (!root || !sch) return;
  $('.wx-g', sch).outerHTML = wxSchema(true);
  wxFill(sch, wxSub({ t: -1, kt: '', per: 0, fh: '' }), { t: -1, kt: '', per: 0 });
  const fhOpts = (sel) => currentOrgs().map((o) => `<option value="${o.id}"${o.id === sel ? ' selected' : ''}>${esc(o.kurz)}</option>`).join('');
  const val = (Q, v) => (Q.sel === 't' ? (typeof v === 'string' ? HUB._ti[v] ?? -1 : v) : v);
  root.innerHTML = WQ.map((Q, i) => { const v = val(Q, Q.def);
    const ctl = Q.sel === 't' ? `<select data-q="${i}">${wxTopicOpts(v, 'allen Themen')}</select>` : Q.sel === 'kt' ? `<select data-q="${i}">${wxKtOpts(v, 'ganze Schweiz')}</select>` : Q.sel === 'fh' ? `<select data-q="${i}">${fhOpts(v)}</select>` : '';
    return `<article class="wq-c" data-i="${i}" tabindex="0"><h3>${esc(Q.q)} ${ctl}${Q.sel && !/[?:]$/.test(Q.q) ? '?' : ''}</h3><p class="wq-a"></p>
      <p class="wq-p">${Q.path.map((k) => `<span style="--c:${getComputedStyle(sch.querySelector(`[data-n="${k}"]`)).getPropertyValue('--c')}">${esc(WXN[k][1])}</span>`).join('<i>→</i>')}<a class="wq-go" href="#">${esc(Q.gl)} →</a></p></article>`; }).join('');
  const answer = (i) => { const Q = WQ[i], c = root.querySelector(`.wq-c[data-i="${i}"]`), s = $('select', c), v = s ? (Q.sel === 't' ? +s.value : s.value) : null;
    const L = { t: Q.sel === 't' ? v : -1, kt: Q.sel === 'kt' ? v : '', per: 0, fh: Q.sel === 'fh' ? v : '' };
    $('.wq-a', c).innerHTML = Q.a(wxSub(L)); $('.wq-go', c).href = Q.go(v); return L; };
  WQ.forEach((_, i) => answer(i));
  root.addEventListener('change', (e) => { const s = e.target.closest('select[data-q]'); if (!s) return; const L = answer(+s.dataset.q); wxFill(sch, wxSub(L), L); wxLight(sch, WQ[+s.dataset.q].path); });
  const hi = (c) => { if (!c) return; root.querySelectorAll('.wq-c.on').forEach((x) => x.classList.remove('on')); c.classList.add('on'); const Q = WQ[+c.dataset.i], s = $('select', c);
    const L = { t: Q.sel === 't' && s ? +s.value : -1, kt: Q.sel === 'kt' && s ? s.value : '', per: Q.path[0] === 'zt' ? 5 : 0, fh: Q.sel === 'fh' && s ? s.value : '' };
    wxFill(sch, wxSub(L), L); wxLight(sch, Q.path); $('.wqs-c', sch).textContent = `Weg: ${Q.path.map((k) => WXN[k][1]).join(' → ')}`; };
  root.addEventListener('mouseover', (e) => { const c = e.target.closest('.wq-c'); if (c && !c.classList.contains('on')) hi(c); });
  root.addEventListener('focusin', (e) => hi(e.target.closest('.wq-c')));
  addEventListener('resize', () => sch.isConnected && wxBands(sch));
  hi(root.querySelector('.wq-c'));
}
function homeHub() {
  const N = Object.fromEntries(NAV.map((n) => [n.id, n]));
  const nAr = arFH().reduce((a, o) => a + o.n.reduce((s2, x) => s2 + x, 0), 0), fin = FIN?.quellen?.jahre ? fundRow('', FIN.quellen.jahre.at(-1)).total : 0;
  const SUB = { nachwuchs: 'Matura, Lehre, 2035', themen: '12 Fachbereiche', themenkarte: 'Themen und Felder', projekte: `${fmt(nAr)} Projekte`, personen: 'Einheiten, Projekte', organisation: 'Departemente', finanzierung: fin ? `${fmt(fin / 1e9, 2)} Mrd. CHF` : 'Geldgeber', partner: 'Firmen, Institutionen', strategien: 'Ziele, Prognosen', angebote: 'Studiengänge, CAS, MAS' };
  const node = (id, cls, sub, i) => { const n = N[id]; return `<a class="hx-n ${cls}" data-id="${id}" href="${n.href}" style="--c:${n.c};--i:${i}"><span class="hx-ic">${n.ic}</span><span class="hx-t">${esc(n.l)}</span><small>${sub}</small></a>`; };
  return `<div class="hx hx-o" aria-label="So hängen die Perspektiven zusammen">
    <svg class="hx-l" aria-hidden="true"></svg>
    ${node('hochschulen', 'hx-c', `${currentOrgs().length} Fachhochschulen`, 0)}
    ${HX.map((h, i) => node(h[0], '', SUB[h[0]], i + 1)).join('')}
    ${HX.map((h) => `<span class="hx-v" data-to="${h[0]}">${h[2]}</span>`).join('')}
  </div>
  <a class="hx-tease" href="#/nachwuchs"><span class="hx-tease-ic"></span><span class="hx-tease-tx"><b></b><span></span></span><span class="hx-go">entdecken →</span></a>`;
}
function wireHub() {
  const hub = $('.hx'); if (!hub || hub.dataset.wired) return; hub.dataset.wired = 1;
  const svg = $('.hx-l', hub), C = $('.hx-c', hub), tease = $('.hx-tease'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = Object.fromEntries(NAV.map((n) => [n.id, n])), TZ = Object.fromEntries(HX.map((h) => [h[0], h[4]]));
  const col = (id) => N[id]?.c || '#1f5fa8', f1 = (v) => v.toFixed(1);
  let P = {};
  const draw = (first) => {
    if (!hub.isConnected) return;
    const W = hub.clientWidth, H = hub.clientHeight, cx = W / 2, cy = H / 2;
    const nw = Math.max(...[...hub.querySelectorAll('.hx-n:not(.hx-c)')].map((n) => n.offsetWidth)), nh = 44;
    const rx = Math.max(90, cx - nw / 2 - 4), ry = Math.max(80, cy - nh / 2 - 4), n = HX.length;
    P = { hochschulen: [cx, cy] };
    HX.forEach(([id], k) => { const a = -Math.PI / 2 + (2 * Math.PI * k) / n; P[id] = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
      const el = $(`.hx-n[data-id="${id}"]`, hub); el.style.left = `${P[id][0]}px`; el.style.top = `${P[id][1]}px`; });
    C.style.left = `${cx}px`; C.style.top = `${cy}px`;
    const cr = C.offsetWidth / 2;
    let g = `<ellipse class="hx-orbit${first ? ' draw' : ''}" cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}"/>
      <circle class="hx-ping" cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(cr)}"/><circle class="hx-ping p2" cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(cr)}"/>`;
    // cross-links: gentle curves bent towards the centre
    HXR.forEach(([a, b], j) => { const [x1, y1] = P[a], [x2, y2] = P[b], mx = (x1 + x2) / 2, my = (y1 + y2) / 2, qx = mx + (cx - mx) * 0.45, qy = my + (cy - my) * 0.45;
      g += `<path class="hx-x" data-a="${a}" data-b="${b}" id="hxx${j}" d="M${f1(x1)} ${f1(y1)} Q${f1(qx)} ${f1(qy)} ${f1(x2)} ${f1(y2)}" style="--c:${col(a)}"/>`;
      if (!still) g += `<circle class="hx-xd" data-a="${a}" data-b="${b}" r="2.4" style="--c:${col(b)}"><animateMotion dur="${(3.4 + (j % 3) * 0.5).toFixed(1)}s" repeatCount="indefinite" ${j % 2 ? 'keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}><mpath href="#hxx${j}"/></animateMotion></circle>`; });
    // spokes centre → perspective
    HX.forEach(([id, , , inward], k) => { const [x, y] = P[id], d0 = Math.hypot(x - cx, y - cy), ux = (x - cx) / d0, uy = (y - cy) / d0;
      const sx = cx + ux * (cr + 6), sy = cy + uy * (cr + 6), ex = x - ux * 26, ey = y - uy * 26;
      const d = inward ? `M${f1(ex)} ${f1(ey)} L${f1(sx)} ${f1(sy)}` : `M${f1(sx)} ${f1(sy)} L${f1(ex)} ${f1(ey)}`;
      g += `<g class="hx-ln${first ? ' draw' : ''}" data-to="${id}" style="--c:${col(id)};--k:${k}"><path class="hx-base" d="${d}" pathLength="100"/><path class="hx-flow" id="hxp${k}" d="${d}"/>
        ${still ? '' : `<circle class="hx-dot" r="3"><animateMotion dur="${(2.4 + (k % 3) * 0.3).toFixed(2)}s" begin="${(1 + k * 0.25).toFixed(2)}s" repeatCount="indefinite"><mpath href="#hxp${k}"/></animateMotion></circle>`}</g>`;
      const v = $(`.hx-v[data-to="${id}"]`, hub); Object.assign(v.style, { left: `${f1((sx + ex) / 2)}px`, top: `${f1((sy + ey) / 2)}px` }); v.style.setProperty('--c', col(id)); });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
  };
  const on = (id) => {
    hub.dataset.on = id || '';
    hub.querySelectorAll('[data-to], .hx-n[data-id]').forEach((x) => x.classList.toggle('on', !!id && (id === 'hochschulen' || (x.dataset.to || x.dataset.id) === id)));
    hub.querySelectorAll('.hx-x, .hx-xd').forEach((x) => x.classList.toggle('on', !!id && (x.dataset.a === id || x.dataset.b === id)));
    hub.querySelectorAll('.hx-n[data-id]').forEach((x) => x.classList.toggle('rel', !!id && HXR.some(([a, b]) => (a === id && b === x.dataset.id) || (b === id && a === x.dataset.id))));
    const t = id && id !== 'hochschulen' ? id : null; if (!tease || !t) return;
    tease.classList.remove('in'); void tease.offsetWidth;
    tease.href = N[t].href; tease.style.setProperty('--c', N[t].c); $('.hx-tease-ic', tease).innerHTML = N[t].ic; $('b', tease).textContent = N[t].l; $('.hx-tease-tx span', tease).textContent = TZ[t]; tease.classList.add('in');
  };
  let k = 0, timer = null, paused = false;
  const tour = () => { if (paused || !hub.isConnected) return; on(HX[k % HX.length][0]); k++; };
  const start = () => { if (still) return; clearInterval(timer); timer = setInterval(() => { if (!hub.isConnected) { clearInterval(timer); return; } tour(); }, 3400); };
  hub.querySelectorAll('.hx-n, .hx-v').forEach((x) => { const id = x.dataset.id || x.dataset.to;
    x.addEventListener('mouseenter', () => { paused = true; on(id); }); x.addEventListener('focus', () => { paused = true; on(id); });
    x.addEventListener('mouseleave', () => { paused = false; k = HX.findIndex((h) => h[0] === id) + 1; }); x.addEventListener('blur', () => { paused = false; }); });
  tease?.addEventListener('mouseenter', () => { paused = true; }); tease?.addEventListener('mouseleave', () => { paused = false; });
  draw(true); requestAnimationFrame(() => { draw(true); hub.classList.add('ready'); });
  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => draw(false), 60); }).observe(hub);
  setTimeout(() => { on(HX[0][0]); k = 1; start(); }, still ? 0 : 2000);
}
function buildNav() {
  $('#pnav').innerHTML = NAVG.map((g) => g.map((id) => NAV.find((n) => n.id === id)).map((n, i) => `<a class="pn${i ? '' : ' pn-g'}" href="${n.href}" data-id="${n.id}" style="--c:${n.c}" aria-label="${esc(n.l)}"><span class="pn-ic">${n.ic}</span><span class="pn-t">${esc(n.l)}</span><span class="pn-pop">${navPop(n)}</span></a>`).join('')).join('');
}

// ---------- origin of students by canton of residence before studies (K-STU-06, BFS T 15.2.4.2.2)
let HK = null;
const loadHK = async () => (HK ??= await fetch('data/herkunft.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));
const ZFHG = 'ZFH (ZHAW, ZHdK, HWZ)';
const HK_FH = { 'org:bfh': 'BFH', 'org:hesso': 'HES-SO', 'org:fhnw': 'FHNW', 'org:hslu': 'HSLU', 'org:supsi': 'SUPSI', 'org:ost': 'OST', 'org:fho': 'OST', 'org:fhgr': 'FHGR',
  'org:zhaw': ZFHG, 'org:zhdk': ZFHG, 'org:hwz': ZFHG, 'org:zfh': ZFHG, 'org:kalaidos': 'Kalaidos', 'org:ehsm': 'EHSM' };
const KTL = { ZH: 'Zürich', BE: 'Bern', LU: 'Luzern', UR: 'Uri', SZ: 'Schwyz', OW: 'Obwalden', NW: 'Nidwalden', GL: 'Glarus', ZG: 'Zug', FR: 'Freiburg', SO: 'Solothurn', BS: 'Basel-Stadt', BL: 'Basel-Landschaft', SH: 'Schaffhausen',
  AR: 'Appenzell A. Rh.', AI: 'Appenzell I. Rh.', SG: 'St. Gallen', GR: 'Graubünden', AG: 'Aargau', TG: 'Thurgau', TI: 'Tessin', VD: 'Waadt', VS: 'Wallis', NE: 'Neuenburg', GE: 'Genf', JU: 'Jura', AUS: 'Ausland' };
const wapImg = (k, h = 14) => (k === 'AUS' ? '<span class="wap-aus">🌐</span>' : `<img class="wap" src="img/wappen/${k}.svg" alt="" height="${h}">`);
const ktLab = (k) => `<span class="ktlab" title="${esc(KTL[k] || k)}">${k === 'AUS' ? 'Ausland' : k}${wapImg(k)}</span>`;
const syH = (y) => `${y}/${String(y + 1).slice(2)}`;
const HK_SRC = 'Quelle: <a href="https://www.bfs.admin.ch/asset/de/31185424" target="_blank" rel="noopener">BFS, Studierende nach Wohnkanton vor Studienbeginn und Hochschule (T 15.2.4.2.2)</a> · alle Stufen, ohne PH · Wappen: <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a>, gemeinfrei';
function traegerKt(id) { // canton codes of the sponsoring cantons (org_struktur.csv «traeger»)
  const t = ORG?.struktur?.[id]?.traeger || '', one = t.match(/^Kanton (\S[^(]*?)\s*$/);
  return one ? [NW_KTN[one[1]]].filter(Boolean) : /^(Kanton|Konkordat)/.test(t) ? (t.match(/\b[A-Z]{2}\b/g) || []).filter((k) => KT_NR.includes(k)) : [];
}
const HBL = ['#deebf7', '#9ecae1', '#6baed6', '#3182bd', '#08519c'];
// class breaks by natural breaks (Jenks/Fisher): boundaries at the biggest gaps, so a single outlier (TI for SUPSI) gets its own class
function jenks(v, k) {
  const n = v.length; if (n <= k) return v.slice(0, -1);
  const L = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(0)), V = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(Infinity));
  for (let j = 1; j <= k; j++) { L[1][j] = 1; V[1][j] = 0; }
  for (let l = 2; l <= n; l++) { let s1 = 0, s2 = 0, w = 0, va = 0;
    for (let m = 1; m <= l; m++) { const i3 = l - m + 1, x = v[i3 - 1]; s2 += x * x; s1 += x; w++; va = s2 - (s1 * s1) / w; const i4 = i3 - 1;
      if (i4) for (let j = 2; j <= k; j++) if (V[l][j] >= va + V[i4][j - 1]) { L[l][j] = i3; V[l][j] = va + V[i4][j - 1]; } }
    L[l][1] = 1; V[l][1] = va; }
  const br = []; let kk = n; for (let j = k; j >= 2; j--) { const id = L[kk][j] - 2; br.unshift(v[id]); kk = L[kk][j] - 1; }
  return br;
}
function quint(vals) { const v = vals.filter((x) => x > 0).sort((a, b) => a - b); const br = jenks(v, Math.min(5, v.length));
  return { br, ed: [v[0], ...br, v.at(-1)], cls: (x) => (x > 0 ? br.filter((b) => x > b).length : -1) }; }
// FH page: map + ranking + tiles
function drawHerkunft(el, o) {
  const g = HK_FH[o.id]; if (!HK || !GEO || !g) { el.innerHTML = ''; return; }
  const Y = HK.jahre.filter((y) => Object.values(HK.d[y] || {}).some((r) => r[g])); if (!Y.length) { el.innerHTML = ''; return; }
  let y = Y.at(-1); const tr = traegerKt(o.id), kurz = g === ZFHG ? 'Zürcher Fachhochschule' : o.kurz;
  card(el, { title: `Woher kommen die Studierenden der ${kurz}?`, kz: ['K-STU-06'], src: ['bfs-shis-wohnkanton', 'wappen'],
    sub: `Wohnkanton vor Studienbeginn · alle Stufen ohne PH${g === ZFHG ? ' · das BFS weist ZHAW, ZHdK und HWZ nur gemeinsam aus' : ''}${tr.length ? ' · Trägerkantone umrandet' : ''}`,
    srcline: HK_SRC,
    draw: (b) => {
      b.innerHTML = '<div class="controls"><div class="ysw-host hz-y"></div></div><div class="hz-tiles"></div><div class="hz-g"><div class="hz-map"></div><div class="hz-rank"></div></div>';
      const paint = () => {
        const d = HK.d[y] || {}, val = (k, yy = y) => HK.d[yy]?.[k]?.[g] || 0, T = (yy = y) => [...KT_NR, 'AUS'].reduce((a, k) => a + val(k, yy), 0);
        const tot = T(), y0 = Y.includes(y - 10) ? y - 10 : Y[0], t0 = T(y0), sh = (ks, yy) => ks.reduce((a, k) => a + val(k, yy), 0);
        const parts = (tr.length ? [['aus den Trägerkantonen', tr], ['aus anderen Kantonen', KT_NR.filter((k) => !tr.includes(k))]] : [['aus der Schweiz', KT_NR]]).concat([['aus dem Ausland', ['AUS']]]);
        $('.hz-tiles', b).innerHTML = `<div class="tiles">${[[`${fmt(tot)}`, `Studierende ${syH(y)}`, 'nach Wohnkanton vor Studienbeginn'], ...parts.map(([l, ks]) => { const a = sh(ks, y) / tot, a0 = t0 ? sh(ks, y0) / t0 : null;
          return [pct(a, 0), l, a0 == null || y0 === y ? '' : `${a >= a0 ? '+' : '−'}${fmt(Math.abs(a - a0) * 100, 0)} Prozentpunkte seit ${syH(y0)}`]; })].map(([v, l, dd]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div><div class="d">${dd}</div></div>`).join('')}</div>`;
        // map: share of the FH's students per canton, quintile classes
        const sv = KT_NR.map((k) => val(k) / tot), Q = quint(sv), mkt = (k) => { const all = Object.values(d[k] || {}).reduce((a, x) => a + x, 0); return all ? val(k) / all : null; };
        const tipK = (k) => esc(`<b>${KTL[k]}</b><br>${fmt(val(k))} Studierende der ${kurz} (${pct(val(k) / tot, 1)})<br>${pct(mkt(k), 0)} aller FH-Studierenden aus ${KTL[k]} studieren hier${tr.includes(k) ? '<br><i>Trägerkanton</i>' : ''}`);
        $('.hz-map', b).innerHTML = `<div class="qleg2">${HBL.map((c, i) => `<span><i style="background:${c}"></i>${fmt(Q.ed[i] * 100, 1)}–${fmt(Q.ed[i + 1] * 100, 1)} %</span>`).join('')}</div>
          <svg viewBox="0 0 ${GEO.breite} ${GEO.hoehe}" class="hz-svg">${GEO.kantone.map((c) => { const k = KT_NR[+c.id - 1], v = val(k) / tot, ci = Q.cls(v);
            return `<path d="${c.d}" data-k="${k}" class="hz-k${tr.includes(k) ? ' tr' : ''}" fill="${ci < 0 ? '#f3f5f7' : HBL[ci]}" data-tip="${tipK(k)}"/>`; }).join('')}${(GEO.seen || []).map((c) => `<path d="${c.d}" fill="#dbe7f3" pointer-events="none"/>`).join('')}
          ${GEO.kantone.filter((c) => tr.includes(KT_NR[+c.id - 1])).map((c) => `<path d="${c.d}" class="hz-tro"/>`).join('')}</svg>`;
        // ranking: top cantons + abroad
        const rows = [...KT_NR, 'AUS'].map((k) => ({ k, v: val(k) })).filter((r) => r.v).sort((a, b2) => b2.v - a.v), mx = rows[0]?.v || 1, top = rows.slice(0, 14), rest = rows.slice(14);
        $('.hz-rank', b).innerHTML = top.map((r) => `<div class="hz-r${tr.includes(r.k) ? ' tr' : ''}" data-k="${r.k}" data-tip="${r.k === 'AUS' ? esc(`<b>Ausland</b><br>${fmt(r.v)} Studierende (${pct(r.v / tot, 1)})`) : tipK(r.k)}">${ktLab(r.k)}<span class="hz-b"><i style="width:${(100 * r.v / mx).toFixed(1)}%"></i></span><b>${pct(r.v / tot, 0)}</b><span class="muted">${fmt(r.v)}</span></div>`).join('')
          + (rest.length ? `<p class="small muted" style="margin:6px 0 0">übrige ${rest.length} Kantone zusammen: ${pct(rest.reduce((a, r) => a + r.v, 0) / tot, 0)}</p>` : '');
        const hl = (k) => b.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x.dataset.k === k));
        b.querySelectorAll('[data-k]').forEach((x) => { x.onmouseenter = () => hl(x.dataset.k); x.onmouseleave = () => hl(null); if (x.dataset.k !== 'AUS') { x.style.cursor = 'pointer'; x.onclick = () => { location.hash = `#/nachwuchs/kantone/${x.dataset.k}`; }; } });
      };
      yearSwitch($('.hz-y', b), Y, y, (v) => { y = v; paint(); }, { label: syH });
      paint();
    },
    table: () => tableHtml(['Wohnkanton', ...Y.map(syH)], [...KT_NR, 'AUS'].map((k) => [KTL[k], ...Y.map((yy) => HK.d[yy]?.[k]?.[g] || 0)])) });
}
// overview page: matrix FH × canton
function drawHerkunftMatrix(el) {
  if (!HK) return; const Y = HK.jahre; let y = Y.at(-1);
  const groups = [['BFH', 'org:bfh'], ['HES-SO', 'org:hesso'], ['FHNW', 'org:fhnw'], ['HSLU', 'org:hslu'], ['SUPSI', 'org:supsi'], ['OST', 'org:ost'], ['FHGR', 'org:fhgr'], [ZFHG, 'org:zhaw'], ['Kalaidos', 'org:kalaidos'], ['EHSM', 'org:ehsm']];
  card(el, { title: 'Woher kommen die Studierenden?', kz: ['K-STU-06'], src: ['bfs-shis-wohnkanton', 'wappen'],
    sub: 'Anteil der Studierenden jeder Fachhochschule nach Wohnkanton vor Studienbeginn (Zeile = 100 %) · Trägerkantone umrandet · Klick auf eine Zeile öffnet die Hochschule, auf einen Kanton die Seite Nachwuchs',
    srcline: HK_SRC + ' · ZHAW, ZHdK und HWZ nur gemeinsam (ZFH)',
    draw: (b) => {
      b.innerHTML = '<div class="controls"><div class="ysw-host hz-y"></div></div><div class="hz-mx"></div>';
      const paint = () => {
        const d = HK.d[y] || {}, cols = [...KT_NR, 'AUS'], gs = groups.filter(([gg]) => cols.some((k) => d[k]?.[gg]));
        const tot = (gg) => cols.reduce((a, k) => a + (d[k]?.[gg] || 0), 0), Q = quint(gs.flatMap(([gg]) => cols.map((k) => (d[k]?.[gg] || 0) / tot(gg))));
        const W = 1180, lw = 110, rw = 64, cw = (W - lw - rw) / cols.length, rh = 26, top = 40;
        let s2 = cols.map((k, j) => { const cx = lw + j * cw + cw / 2; return `<g class="hz-col" data-c="${k}" style="cursor:${k === 'AUS' ? 'default' : 'pointer'}"><title>${esc(KTL[k])}</title><text x="${cx}" y="11" text-anchor="middle" font-size="10.5">${k === 'AUS' ? 'Ausl.' : k}</text>${k === 'AUS' ? '' : `<image href="img/wappen/${k}.svg" x="${cx - 6.5}" y="16" width="13" height="15"/>`}</g>`; }).join('');
        s2 += `<text x="${W - 4}" y="11" text-anchor="end" font-size="10.5" fill="#5d6b78">Total</text>`;
        gs.forEach(([gg, oid], i) => { const yy = top + i * (rh + 3), T = tot(gg), tr = traegerKt(oid), lab = gg === ZFHG ? 'ZFH' : gg;
          s2 += `<g class="hz-row" data-o="${oid}" style="cursor:pointer"><text x="${lw - 8}" y="${yy + 17}" text-anchor="end" font-size="12" font-weight="600">${esc(lab)}</text>`;
          cols.forEach((k, j) => { const v = d[k]?.[gg] || 0, sh = T ? v / T : 0, ci = Q.cls(sh), c = ci < 0 ? '#f6f7f9' : HBL[ci];
            s2 += `<g data-tip="${esc(`<b>${esc(lab)} · ${KTL[k]}</b><br>${fmt(v)} Studierende (${pct(sh, 1)})${tr.includes(k) ? '<br><i>Trägerkanton</i>' : ''}`)}"><rect x="${lw + j * cw + 0.5}" y="${yy}" width="${cw - 1}" height="${rh}" rx="3" fill="${c}"${tr.includes(k) ? ' stroke="#1b2a3a" stroke-width="1.6"' : ''}/>${sh >= 0.005 ? `<text x="${lw + j * cw + cw / 2}" y="${yy + 17}" text-anchor="middle" font-size="10" fill="${ci >= 3 ? '#fff' : '#1b2a3a'}" pointer-events="none">${fmt(sh * 100, 0)}</text>` : ''}</g>`; });
          s2 += `<text x="${W - 4}" y="${yy + 17}" text-anchor="end" font-size="11" fill="#5d6b78">${fmt(T)}</text></g>`; });
        $('.hz-mx', b).innerHTML = `<div class="qleg2">${HBL.map((c, i) => `<span><i style="background:${c}"></i>${fmt(Q.ed[i] * 100, 1)}–${fmt(Q.ed[i + 1] * 100, 1)} %</span>`).join('')}<span class="muted">Zahl = Anteil in %</span></div>
          <div class="hz-scroll"><svg viewBox="0 0 ${W} ${top + gs.length * (rh + 3)}" class="hz-msvg">${s2}</svg></div>`;
        b.querySelectorAll('.hz-row').forEach((r) => (r.onclick = () => { location.hash = `#/org/${short(r.dataset.o)}`; }));
        b.querySelectorAll('.hz-col').forEach((c) => { if (c.dataset.c !== 'AUS') c.onclick = () => { location.hash = `#/nachwuchs/kantone/${c.dataset.c}`; }; });
      };
      yearSwitch($('.hz-y', b), Y, y, (v) => { y = v; paint(); }, { label: syH });
      paint();
    },
    table: () => { const d = HK.d[y] || {}, cols = [...KT_NR, 'AUS']; return tableHtml(['Hochschule', ...cols, 'Total'], groups.map(([gg]) => [gg, ...cols.map((k) => d[k]?.[gg] || 0), cols.reduce((a, k) => a + (d[k]?.[gg] || 0), 0)])); } });
}

// ---------- Nachwuchs (UC-FP-01): the analysis module js/nachwuchs.js (generated by tools/build_sek2.py), data loaded on first visit
let NWD, NWI;
async function pageNachwuchs(sec, par) {
  main.innerHTML = band('<a href="#/">Start</a> › Nachwuchs', 'Nachwuchs', 'Wer kommt in Zukunft an die Fachhochschulen?',
    'Fast alle Studierenden der Fachhochschulen kommen über einen Abschluss der Sekundarstufe II: eine Lehre mit Berufsmaturität, eine Fachmaturität oder eine gymnasiale Maturität. Hier lassen sich die Ströme nach Kanton und Fachrichtung seit 2005 verfolgen – und was das BFS bis 2035 erwartet.')
    + '<div class="wrap page"><div class="nw" id="nwroot"><p class="muted" style="padding:30px 0">Daten werden geladen …</p></div></div>';
  NWI = null;
  try { NWD ??= await fetch('data/nachwuchs.json').then((r) => r.json()); } catch (e) { $('#nwroot').innerHTML = '<p class="note">Die Daten konnten nicht geladen werden.</p>'; return; }
  const root = $('#nwroot'); if (!root || !window.NW) return; // user navigated away meanwhile
  { const g = document.getElementById('gsel'), set = () => root.style.setProperty('--nw-top', `${($('.topbar')?.offsetHeight || 64) + (g?.hidden ? 0 : g?.offsetHeight || 0)}px`); set(); if (g) new ResizeObserver(set).observe(g); }
  root.innerHTML = `<div class="nw-in">${NW.html}</div>`;
  await gsTopics(); if (!root.isConnected) return;
  NWI = NW.mount(NWD, root, { k: (k) => { nwHash(); gsSet({ rg: k === 'CH' ? '' : k }, { silent: true }); }, fh: (n) => { nwHash(); gsSet({ fh: n ? short(Object.keys(NW_FH).find((o) => NW_FH[o] === n) || '') : '' }, { silent: true }); } });
  nwApply(); NWI.go(sec, par);
}
// global selection → page (M-12): region = canton, Thema = its BFS Fachbereich; a value in the address that no longer holds is dropped
const NW_FHW = { ehsm: 'EHSM' };
const nwFb = () => { const fb = gsTI?.nodes?.find((x) => x.id === GS.th)?.fb; return fb && fb !== 'nicht-zuteilbar' ? fb : ''; };
const nwHash = () => { const m = location.hash.match(/^(#\/nachwuchs\/[^/]+)\/./); if (m) history.replaceState(null, '', m[1]); };
function nwApply() { const ks = GS.rg ? [...gsKts()] : []; NWI?.apply({ k: !GS.rg ? 'CH' : ks.length === 1 ? ks[0] : GS.rg, fh: NW_FH[`org:${GS.fh}`] || '', fhw: NW_FHW[GS.fh] || '', fb: nwFb() }); }
const NW_FH = { 'org:bfh': 'BFH', 'org:hesso': 'HES-SO', 'org:fhnw': 'FHNW', 'org:hslu': 'HSLU', 'org:supsi': 'SUPSI', 'org:ost': 'OST', 'org:zhaw': 'ZHAW', 'org:zhdk': 'ZHdK', 'org:hwz': 'HWZ', 'org:fhgr': 'FHGR', 'org:kalaidos': 'Kalaidos u. a.' };
const NW_KTN = { Zürich: 'ZH', Bern: 'BE', Luzern: 'LU', Graubünden: 'GR', Tessin: 'TI', Aargau: 'AG', 'St. Gallen': 'SG', Wallis: 'VS', Waadt: 'VD', Freiburg: 'FR' };
const nwIcon = () => NAV.find((n) => n.id === 'nachwuchs').ic;
const nwBox = (title, links) => `<div class="nwlk"><span class="nwlk-ic">${nwIcon()}</span><div><b>Nachwuchs</b> <span class="muted">· ${title}</span><p>${links.filter(Boolean).join('<i>·</i>')}</p></div></div>`;
function nwOrgBox(o) {
  const kts = traegerKt(o.id);
  return nwBox(`Wer kommt an die ${esc(o.kurz)}?`, [NW_FH[o.id] ? `<a href="#/nachwuchs/szenarien/fh-${encodeURIComponent(NW_FH[o.id])}">BFS-Szenario bis 2035 für die ${esc(o.kurz)}</a>` : '',
    '<a href="#/nachwuchs/stroeme">Woher kommen die Studierenden? (Wohnkanton → FH)</a>',
    kts.length ? `Maturitätsquote und Lehre ${kts.length > 1 ? 'in den Trägerkantonen' : 'im Trägerkanton'}: ${kts.map((k) => `<a href="#/nachwuchs/kantone/${k}">${k}</a>`).join(' ')}` : '']);
}
const nwThemeBox = (t) => t.id === 'nicht-zuteilbar' ? '' : nwBox(`Wer kommt in ${esc(t.label)}?`, [`<a href="#/nachwuchs/fachbereiche/fb-${t.id}">Pipeline: Lehrbeginne, Maturitäten und FH-Eintritte</a>`, `<a href="#/nachwuchs/szenarien/fb-${t.id}">BFS-Szenario bis 2035 nach Hochschule</a>`]);

// ===== global selection «Auswahl» (ADR-019, M-12): Hochschule, Thema/Themenfeld, Region. Persists across pages (sessionStorage);
// every page says per chip whether it applies; a chip that does not apply is greyed out with a hint, never silently ignored.
const GS = Object.assign({ fh: '', th: '', rg: '' }, (() => { try { return JSON.parse(sessionStorage.getItem('gs') || '{}'); } catch { return {}; } })());
const GS_REG = { 'Genferseeregion': ['GE', 'VD', 'VS'], 'Espace Mittelland': ['BE', 'FR', 'JU', 'NE', 'SO'], 'Nordwestschweiz': ['AG', 'BL', 'BS'], 'Zürich': ['ZH'],
  'Ostschweiz': ['AI', 'AR', 'GL', 'GR', 'SG', 'SH', 'TG'], 'Zentralschweiz': ['LU', 'NW', 'OW', 'SZ', 'UR', 'ZG'], 'Tessin': ['TI'] };
const GS_KTN = { AG: 'Aargau', AI: 'Appenzell I. Rh.', AR: 'Appenzell A. Rh.', BE: 'Bern', BL: 'Basel-Landschaft', BS: 'Basel-Stadt', FR: 'Freiburg', GE: 'Genf', GL: 'Glarus', GR: 'Graubünden', JU: 'Jura', LU: 'Luzern', NE: 'Neuenburg', NW: 'Nidwalden', OW: 'Obwalden', SG: 'St. Gallen', SH: 'Schaffhausen', SO: 'Solothurn', SZ: 'Schwyz', TG: 'Thurgau', TI: 'Tessin', UR: 'Uri', VD: 'Waadt', VS: 'Wallis', ZG: 'Zug', ZH: 'Zürich' };
// which chips apply on which page: true; '+note' = applies, note says how; '-reason' = does not apply (greyed, reason as hint)
const GS_NA = 'Auf dieser Seite wird die Auswahl noch nicht angewendet.', GS_NA_S = 'Hier noch nicht angewendet';
const GS_PAGES = {
  portfolio: { fh: () => (!GS.fh || HKPort.FHS.includes(GS.fh) ? true : '-Für diese Hochschule gibt es keine Kosten je Fachbereich.'), rg: '-Die Zahlen gelten je Hochschule, nicht je Region.', th: '-Diese Seite vergleicht Fachbereiche, nicht einzelne Themen.' },
  regionen: { fh: () => (!GS.fh || HKFuss.FHS.includes(GS.fh) ? true : '-Für diese Hochschule reichen die Daten nicht für einen regionalen Fussabdruck.'), rg: '+Kanton in der Rangliste der Hochschulen', th: '-Diese Seite zeigt die Region unabhängig vom Thema.' },
  themenkarte: { fh: true, th: true, rg: '-Die Themenkarte zählt die Aktivität der ganzen Schweiz; nach Region filtert sie nicht.' },
  angebote: { fh: true, th: true, rg: '+Ort des Angebots, ohne Ortsangabe Standorte der Hochschule' },
  projekte: { fh: true, th: '+Themen der Kompass-Ontologie (ADR-014)', rg: '+Standort des Departements, sonst Standorte der Hochschule' },
  nachwuchs: { rg: '+Kanton oder Region; Pipeline-Bild, erste Weiche und FH-Szenarien gibt es nur für die ganze Schweiz',
    fh: () => (!GS.fh ? true : NW_FH[`org:${GS.fh}`] ? '+FH-Szenarien und Ströme; Maturitäten und Lehre sind nicht nach Hochschule verfügbar' : NW_FHW[GS.fh] ? '+nur in den Strömen hervorgehoben; eigene BFS-Szenarien gibt es nicht' : '-Das BFS weist diese Hochschule weder in den Szenarien noch nach Wohnkanton einzeln aus.'),
    th: () => { if (!GS.th) return true; const n = gsTI?.nodes?.find((x) => x.id === GS.th), fb = nwFb();
      return fb ? `+über den Fachbereich «${fbLabel(fb)}»: Pipeline je Fachbereich und FH-Szenarien` : n?.e === 'F' ? '-Ein Themenfeld umfasst mehrere Fachbereiche. Ein einzelnes Thema gilt über seinen Fachbereich.' : '-Diesem Thema ist kein Fachbereich der BFS-Statistik zugeordnet.'; } },
  partner: { fh: true, th: '+Partner mit mindestens einem Projekt im Thema', rg: '+Sitz des Partners (UID-Register)' },
};
let gsOn = null, gsTI = null; // page callback on change; topic index
const gsKts = (rg = GS.rg) => (!rg ? null : new Set(rg.startsWith('R:') ? GS_REG[rg.slice(2)] || [] : [rg]));
const gsRgLab = (rg = GS.rg) => (rg.startsWith('R:') ? rg.slice(2) : GS_KTN[rg] || rg);
const gsSave = () => sessionStorage.setItem('gs', JSON.stringify(GS));
function gsSet(patch, { silent = false } = {}) {
  const ch = Object.keys(patch).some((k) => (patch[k] || '') !== GS[k]); if (!ch) return;
  Object.entries(patch).forEach(([k, v]) => { GS[k] = v || ''; }); window.HKT?.auswahl(patch); gsSave(); gsBar(); if (!silent) gsOn?.(patch);
}
// place name → canton: (ZG)-style suffix, the place list of the map, a few aliases; else null
const GS_ALIAS = { lausanne: 'VD', lucerne: 'LU', luzern: 'LU', zurich: 'ZH', 'zürich': 'ZH', genève: 'GE', geneva: 'GE', genf: 'GE', 'st. gallen': 'SG', 'st.gallen': 'SG', windisch: 'AG', brugg: 'AG', olten: 'SO', muttenz: 'BL', basel: 'BS', bern: 'BE', biel: 'BE', bienne: 'BE', lugano: 'TI', viganello: 'TI', manno: 'TI', mendrisio: 'TI', locarno: 'TI', carouge: 'GE', 'yverdon-les-bains': 'VD', fribourg: 'FR', freiburg: 'FR', sion: 'VS', sitten: 'VS', brig: 'VS', chur: 'GR', zug: 'ZG', rotkreuz: 'ZG', emmenbrücke: 'LU', horw: 'LU', winterthur: 'ZH', wädenswil: 'ZH', 'rapperswil-jona': 'SG', buchs: 'SG', neuchâtel: 'NE', delémont: 'JU', 'la chaux-de-fonds': 'NE', aarau: 'AG', 'eth zürich': 'ZH', 'eth zurich': 'ZH', epfl: 'VD', unil: 'VD', 'universität luzern': 'LU' };
function gsPlaceKt(o) {
  if (!o) return null; const s = new Set((o.match(/\(([A-Z]{2})\)/g) || []).map((x) => x.slice(1, 3)));
  const L = {}; Object.values(GEO?.orte || {}).forEach((g) => { L[(g.name || '').toLowerCase()] = g.kt; });
  String(o).split(/[|,;/]| und | and | e /).forEach((t) => { t = t.replace(/\(.*?\)/g, '').trim().toLowerCase().replace(/^(campus|standort|site|sede)\s+/, '');
    const k = GS_ALIAS[t] || L[t] || t.split(/\s+|-/).map((w) => GS_ALIAS[w] || L[w]).find(Boolean); if (k) s.add(k); });
  return s.size ? s : null;
}
// cantons where an FH has units (organisation.json), as fallback location
let GS_FHKT = null;
async function gsFhKt() { if (GS_FHKT) return GS_FHKT; await loadOrg(); GS_FHKT = {};
  (ORG?.einheiten || []).forEach((u) => { if (u.hist) return; const f = String(u.fh || '').replace(/^org:/, ''); (GS_FHKT[f] ??= new Set()); (u.kantone || []).forEach((k) => GS_FHKT[f].add(k)); });
  return GS_FHKT; }
async function gsTopics() { return (gsTI ??= await fetch('data/themen/index.json').then((r) => r.json()).catch(() => ({ nodes: [] }))); }
function gsThLab() { const n = gsTI?.nodes?.find((x) => x.id === GS.th); return n ? [n.e === 'F' ? 'Themenfeld' : 'Thema', n.l] : ['Thema', GS.th]; }
// the bar itself: under the header on every page where it applies or where a selection is active
async function gsBar() {
  let el = document.getElementById('gsel');
  if (!el) { el = document.createElement('div'); el.id = 'gsel'; el.className = 'gsel'; el.setAttribute('aria-label', 'Globale Auswahl'); document.querySelector('.topbar')?.after(el); }
  const page = document.documentElement.dataset.page || 'start', A = GS_PAGES[page] || null, any = GS.fh || GS.th || GS.rg;
  el.hidden = !A && !any; document.documentElement.classList.toggle('gs-on', !el.hidden); if (el.hidden) return;
  if (GS.th || A?.th) await gsTopics();
  const ok = (k) => (A ? (typeof A[k] === 'function' ? A[k]() : A[k]) : `-${GS_NA}`), FHS = (META?.orgs || []).filter((o) => !o.bis && o.signet && !/andere|zfh|fho/.test(o.id));
  const chip = (k, cls, lab, val, logo, pick) => { const a = ok(k), na = typeof a === 'string' && a.startsWith('-'), hint = typeof a === 'string' ? a.slice(1) : '';
    if (!val) return `<label class="tk-chip off gs-pick${na ? ' na' : ''}"${na && hint ? ` data-tip="${esc(hint)}"` : ''}>${pick}</label>`;
    return `<span class="tk-chip ${cls}${na ? ' na' : ''}"${hint ? ` data-tip="${esc((na ? 'Gilt hier nicht: ' : 'Hier: ') + hint)}"` : ''}>${logo || ''}<small>${lab}</small><b>${esc(val)}</b>${na ? '<em class="gs-na">gilt hier nicht</em>' : ''}<button type="button" data-x="${k}" aria-label="${lab} abwählen">×</button></span>`; };
  const opt = (v, l, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(l)}</option>`;
  const pFh = `<select data-k="fh" aria-label="Hochschule wählen"><option value="">+ Hochschule</option>${FHS.map((o) => opt(short(o.id), o.kurz)).join('')}</select>`;
  const F = (gsTI?.nodes || []).filter((n) => n.e === 'F').sort((a, b) => a.l.localeCompare(b.l, 'de'));
  const pTh = `<select data-k="th" aria-label="Thema wählen"><option value="">+ Thema</option>${F.map((f) => `<optgroup label="${esc(f.l)}">${opt(f.id, `${f.l} (ganzes Feld)`)}${gsTI.nodes.filter((n) => n.f === f.id).sort((a, b) => a.l.localeCompare(b.l, 'de')).map((n) => opt(n.id, n.l)).join('')}</optgroup>`).join('')}</select>`;
  const pRg = `<select data-k="rg" aria-label="Region wählen"><option value="">+ Region</option>${Object.entries(GS_REG).map(([r, ks]) => `<optgroup label="${esc(r)}">${opt(`R:${r}`, `${r} (ganze Region)`)}${ks.length > 1 ? ks.map((k) => opt(k, GS_KTN[k])).join('') : ''}</optgroup>`).join('')}</select>`;
  const [tl, tv] = gsThLab();
  el.innerHTML = `<div class="gsel-in"><span class="tks-lab">Auswahl</span>
    ${chip('fh', 'h', 'Hochschule', GS.fh && (orgById(`org:${GS.fh}`)?.kurz || GS.fh.toUpperCase()), GS.fh && signetImg(`org:${GS.fh}`, 16), pFh)}
    ${chip('th', 't', tl, GS.th && tv, '', pTh)}
    ${chip('rg', 'r', GS.rg.startsWith('R:') ? 'Region' : 'Kanton', GS.rg && gsRgLab(), '', pRg)}
    ${!A && any ? `<span class="gs-note">${GS_NA_S}</span>` : ''}
    ${any ? tkReset([GS.fh, GS.th, GS.rg].filter(Boolean).length, 'Hochschule, Thema und Region abwählen') : ''}</div>`;
}
document.addEventListener('change', (e) => { const s = e.target.closest?.('#gsel select'); if (s) gsSet({ [s.dataset.k]: s.value }); });
document.addEventListener('click', (e) => { const b = e.target.closest?.('#gsel [data-x]'); if (!b) return; const x = b.dataset.x;
  gsSet(x === 'all' ? { fh: '', th: '', rg: '' } : { [x]: '' }); });
// default reaction: re-render the page, keep the scroll position
let gsKeepY = null;
const gsTk = (patch) => { if ('th' in patch) location.hash = GS.th ? `#/themenkarte/${GS.th}` : '#/themenkarte'; if ('fh' in patch) TK?._fhSet?.(GS.fh); if ('rg' in patch) gsBar(); };
const gsNw = () => { nwHash(); nwApply(); };
const gsRerender = () => { gsKeepY = scrollY; route(); };

function route() {
  if (location.hash === '#/stories/geld') history.replaceState(null, '', '#/stories/finanzierung'); // former name of the category
  const zm = location.hash.match(/^(.+)~([\w-]+)$/); if (zm) { history.replaceState(null, '', zm[1]); zielGo(zm[2]); }
  const [, p, a, b2] = (location.hash || '#/').replace(/^#\//, '/').split('/');
  const cur = p === 'org' ? 'hochschulen' : p === 'thema' ? 'themen' : p || '';
  const area = !cur || /^start\d/.test(cur) ? '' : cur === 'stories' ? 'stories' : cur === 'bericht' ? 'bericht' : 'daten'; document.documentElement.dataset.area = area;
  document.querySelectorAll('#anav a').forEach((x) => { const on = x.dataset.a === area; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
  document.querySelectorAll('.pnav .pn').forEach((x) => x.classList.toggle('on', x.dataset.id === cur));
  { const nv = $('#pnav'), on = nv?.querySelector('.pn.on'); if (nv && nv.scrollWidth > nv.clientWidth + 2) nv.scrollLeft = on ? on.offsetLeft - nv.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2 : 0; }
  document.documentElement.dataset.page = cur || 'start'; window.HKT?.view();
  tip.hidden = true; gsOn = p === 'themenkarte' ? gsTk : p === 'nachwuchs' ? gsNw : p === 'regionen' ? HKFuss.auswahl : p === 'portfolio' ? HKPort.auswahl : GS_PAGES[p] ? gsRerender : null; gsBar();
  if (p === 'stories' && stPage && a && HKStories.index(STO, a) != null) { stPage.jump(HKStories.index(STO, a)); return; } // another story on the open page
  if (p === 'stories' && stPage && HKStories.SL[a]) { stPage.gruppe(a); return; }
  stOff?.(); stOff = null;
  if (p === 'themenkarte' && !a && GS.th && !main.querySelector('#tk-root')) { location.replace(`#/themenkarte/${GS.th}`); return; }
  if (p === 'nachwuchs' && NWI && main.querySelector('#nwroot .nw-in')) { NWI.go(a, b2); return; } // section jump inside the loaded page
  if (p === 'themenkarte' && main.querySelector('#tk-root')) { pageThemenkarte(a); return; } // keep the graph, swap the radar
  // «Bericht erstellen» starts with the FH or topic of the open page
  { const f = p === 'org' ? a : '', t = p === 'themenkarte' ? a : ''; $('#ab').href = f ? `#/bericht/fh/${f}` : t ? `#/bericht/thema/${t}` : '#/bericht'; }
  ({ '': pageHome, bericht: pageBericht, regionen: () => pageRegionen(a), portfolio: () => pagePortfolio(a, b2), erkunden: pageErkunden, start2: pageStart2, start3: pageStart3, hochschulen: () => pageOrgs(a), org: () => pageOrg(a), organisation: pageOrgStructure, projekte: pageProjects, partner: () => pagePartner(a), personen: () => pagePersons(a, b2), strategien: () => pageStrategies(a), nachwuchs: () => pageNachwuchs(a, b2), themen: pageThemes, thema: () => pageTheme(a), finanzierung: pageFinance, daten: pageData, stories: () => pageStories(a), themenkarte: () => pageThemenkarte(a), angebote: () => pageAngebote(a, b2) }[p || ''] || notFound)();
  if ($('.hx')) requestAnimationFrame(wireHub);
  main.focus({ preventScroll: true });
  if (gsKeepY != null) { const y = gsKeepY; gsKeepY = null; [50, 300, 900].forEach((t) => setTimeout(() => window.scrollTo(0, y), t)); } else window.scrollTo(0, 0);
}

(async function init() {
  [META, STU, AR, FIN] = await Promise.all(['meta', 'studierende', 'aramis', 'finanzen'].map((f) => fetch(`data/${f}.json`).then((r) => (r.ok ? r.json() : null))));
  $('#built').textContent = META.built.slice(0, 10).split('-').reverse().join('.');
  buildNav();
  stsP = fetch('data/stories_start.json').then((r) => (r.ok ? r.json() : null)).then((d) => { STS = d?.stories; const b = $('.band-st'); if (b) b.innerHTML = stDazu(); }).catch(() => {});
  // logo: on hover the compass needle plays one of ten movements (CSS .mv0–.mv9), all ending at north
  const nd = document.querySelector('.brand-mark .needle'), br = document.querySelector('.brand');
  if (nd && br) { let last = -1;
    const play = () => { if (nd.getAttribute('class').includes('mv')) return; let k; do k = Math.floor(Math.random() * 10); while (k === last); last = k; nd.setAttribute('class', `needle mv${k}`); };
    br.addEventListener('mouseenter', play); br.addEventListener('focus', play); nd.addEventListener('animationend', () => nd.setAttribute('class', 'needle')); }
  addEventListener('hashchange', route); route();
})();

// ── person hover card (UC-PR-01): a visual profile when the pointer rests on a person name. Data: data/personen/karte/<fh>.json,
// loaded on the first hover per FH. Only what the person page shows (ADR-017; no photo, e-mail or phone, P-09).
const PK = {};
const pkNorm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const pkLoad = (f) => (PK[f] ??= fetch(`data/personen/karte/${f}.json`).then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (d) { d.nm = new Map(); Object.entries(d.p).forEach(([k, x]) => d.nm.set(pkNorm(x[0]), k)); } return d; }).catch(() => null));
const PKI = {
  fh: '<path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"/>',
  dep: '<path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  inst: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7 15h10"/>',
  cc: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>' };
const pkIc = (k) => `<svg viewBox="0 0 24 24" class="pkc-ic">${PKI[k]}</svg>`;
const PKSRC = [['FH-Seite', '#7d8790'], ['ARAMIS', '#3d7bbf'], ['SNF', '#d07a35'], ['EU', '#8a5cc4']], PKSRC5 = [...PKSRC, ['Stiftung', '#2f7a6e']];
function pkCard(f, k, d) {
  const x = d.p[k]; if (!x) return '';
  const S_ = (i) => (i >= 0 ? d.s[i] : '');
  const [name, , , , , campus, seit, prof, yrs, src, thp] = x, dep = S_(x[1]), inst = S_(x[2]), cc = S_(x[3]), fn = S_(x[4]);
  const ini = name.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]); const av = (ini[0] || '') + (ini.length > 1 ? ini.at(-1) : '');
  const lv = [['fh', 'Fachhochschule', orgById(`org:${f}`)?.name || PFHN[f] || f], ['dep', 'Departement', dep], ['inst', 'Institut', inst], ['cc', 'Kompetenzzentrum · Gruppe', cc]].filter((l) => l[2]);
  const n = yrs.reduce((a, y) => a + y[1], 0), Y1 = new Date().getFullYear(), Y0 = Math.min(2000, ...yrs.map((y) => y[0]));
  const mx = Math.max(1, ...yrs.map((y) => y[1])), W = 196, H = 34, bw = W / (Y1 - Y0 + 1), by = Object.fromEntries(yrs);
  const bars = Array.from({ length: Y1 - Y0 + 1 }, (_, i) => { const v = by[Y0 + i] || 0; const h = v ? Math.max(3, (H - 2) * v / mx) : 0;
    return v ? `<rect x="${(i * bw + 0.5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5"><title>${Y0 + i}: ${v} ${v === 1 ? 'Projekt' : 'Projekte'}</title></rect>` : ''; }).join('');
  const sx = seit && seit >= Y0 ? (seit - Y0) * bw : null;
  const tot = src.reduce((a, b) => a + b, 0);
  return `<div class="pkc-h"><span class="pkc-av">${esc(av)}</span><div class="pkc-nm"><b>${esc(name)}</b>${fn ? `<span>${esc(fn)}</span>` : ''}</div>${signetImg(`org:${f}`, 40)}</div>
    <ol class="pkc-org">${lv.map(([ic, l, v], i) => `<li style="--i:${i}">${pkIc(ic)}<span><small>${l}</small>${esc(v)}</span></li>`).join('')}</ol>
    ${n ? `<div class="pkc-act"><div class="pkc-n"><b>${fmt(n)}</b><span>${n === 1 ? 'Projekt' : 'Projekte'}</span></div><div class="pkc-sp"><svg viewBox="0 0 ${W} ${H + 1}" width="${W}" height="${H + 1}" role="img" aria-label="Projekte je Startjahr"><line x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}" class="pkc-base"/>${sx != null ? `<line x1="${sx.toFixed(1)}" x2="${sx.toFixed(1)}" y1="0" y2="${H}" class="pkc-seit"/>` : ''}${bars}</svg><span class="pkc-ax"><i>${Y0}</i>${sx != null ? `<i class="pkc-sl" style="left:${(100 * sx / W).toFixed(1)}%">an der FH seit ${seit}</i>` : ''}<i>${Y1}</i></span></div></div>
    <div class="pkc-src"><span class="pkc-bar">${PKSRC5.map(([l, c], i) => (src[i] ? `<i style="flex:${src[i]};background:${c}" title="${l}: ${src[i]}"></i>` : '')).join('')}</span>
      <span class="pkc-lg">${PKSRC5.map(([l, c], i) => (src[i] ? `<span><i style="background:${c}"></i>${l} ${src[i]}</span>` : '')).join('')}</span></div>` : '<p class="pkc-none">Keine Projekte verknüpft.</p>'}
    ${thp?.length ? `<div class="pkc-th"><small>Themen</small><span class="pkc-bar">${thp.map(([, p], i) => `<i style="flex:${p};opacity:${1 - i * 0.17}"></i>`).join('')}${thp.reduce((a, z) => a + z[1], 0) < 100 ? `<i class="r" style="flex:${100 - thp.reduce((a, z) => a + z[1], 0)}"></i>` : ''}</span><span class="pkc-lg">${thp.map(([t, p], i) => `<span><i style="opacity:${1 - i * 0.17}"></i>${esc(S_(t))} ${p} %</span>`).join('')}</span></div>` : ''}
    <div class="pkc-f">${campus ? `<span>${pkIc('pin')}${esc(campus)}</span>` : ''}${seit ? `<span>${pkIc('cal')}seit ${seit}</span>` : ''}${prof ? `<span class="pkc-ok">${pkIc('ok')}offizielles Profil</span>` : ''}<span class="pkc-go">Klick: alle Projekte →</span></div>`;
}
{
  let timer = null, hideT = null, cur = null;
  const box = document.createElement('div'); box.className = 'pkc'; box.hidden = true; box.setAttribute('role', 'tooltip'); document.body.append(box);
  const target = (el) => { if (el?.closest?.('.results, .ein-3')) return null; const t = el?.closest?.('a[href^="#/personen/"], [data-pn], [data-pa], a[href^="#/partner/org"], [data-prj], [data-fhp], [data-stp], [data-pjp], a[href^="#/org/"], a[href^="#/themenkarte/"], a[href^="#/thema/"]');
    // elements that bring their own hover (data-tip), the top navigation and big tiles keep theirs
    if (!t || (t.matches('a[href^="#/org/"], a[href^="#/themenkarte/"], a[href^="#/thema/"]') && (t.closest('[data-tip], .topbar, .tk-n, .theme.t2, .tkp-pick, .hover-zone, .tk-tip, #tip') || t.querySelector('[data-tip]')))) return null; return t; };
  const resolve = async (t) => {
    if (t.dataset.prj != null) return PART?.projekte?.[+t.dataset.prj] ? ['projekt-fh', await prCard(+t.dataset.prj)] : null;
    if (t.dataset.pjp) { const h = await ppCard(t); return h ? ['projekt-fh', h] : null; }
    if (t.dataset.stp) { const h = await stiCard(t.dataset.stp); return h ? ['projekt-fh', h] : null; }
    if (t.dataset.fhp) { const [o, key] = t.dataset.fhp.split('|'), h = await fhpCard(o, key); return h ? ['projekt-fh', h] : null; }
    if (t.dataset.pa) { PART ??= await fetch('data/partner.json').then((r) => r.json()).catch(() => ({ orgs: [], projekte: [] }));
      PART._by ??= Object.fromEntries(PART.orgs.map((o) => [o.id, o])); const o = PART._by[t.dataset.pa]; return o ? ['partner', o, +t.dataset.pan || 0] : null; }
    const h = t.getAttribute('href');
    if (h && h.startsWith('#/org/')) { const o = orgById(`org:${h.slice(6).split(/[/?]/)[0]}`); const c = o && orgTip(o); return c ? ['html', `<div class="ttv">${c.replace(/^<div class="ttv">/, '')}`] : null; }
    if (h && h.startsWith('#/themenkarte/')) { const html = await hvTopic(decodeURIComponent(h.slice(14).split(/[/?]/)[0])); return html ? ['html', html] : null; }
    if (h && h.startsWith('#/thema/')) { const html = hvFb(h.slice(8).split(/[/?]/)[0]); return html ? ['html', html] : null; }
    if (h && h.startsWith('#/partner/')) { const id = decodeURIComponent(h.slice('#/partner/'.length)); PART ??= await fetch('data/partner.json').then((r) => r.json()).catch(() => ({ orgs: [], projekte: [] }));
      PART._by ??= Object.fromEntries(PART.orgs.map((o) => [o.id, o])); return PART._by[id] ? ['partner', PART._by[id]] : null; }
    if (h) { const [f, ...r] = h.slice('#/personen/'.length).split('/'); const k = decodeURIComponent(r.join('/')); const d = await pkLoad(f); return d && d.p[k] ? [f, k, d] : null; }
    const [f, ...nm] = t.dataset.pn.split('|'); const d = await pkLoad(f); const k = d?.nm.get(pkNorm(nm.join('|'))); return k ? [f, k, d] : null;
  };
  const place = (t) => pucPos(box, t.getBoundingClientRect());
  const show = async (t) => { const res = await resolve(t); if (cur !== t) return;
    if (!res) { t.classList.add('pk-none'); return; }
    t.classList.add('pk-hit'); if (!t.matches('a') && res[0] !== 'projekt-fh' && res[0] !== 'html' && res[0] !== 'partner') { t.tabIndex = 0; t.setAttribute('role', 'link'); t.dataset.go = `#/personen/${res[0]}/${encodeURIComponent(res[1])}`; }
    box.classList.toggle('pkc-w', res[0] === 'html');
    box.innerHTML = res[0] === 'html' || res[0] === 'projekt-fh' ? res[1] : res[0] === 'partner' ? paCard(res[1], res[2]) : pkCard(...res); box.hidden = false; box.classList.remove('in'); { const hg = t.closest('.sp') && !t.classList.contains('sp-go') && box.querySelector('.hv-go'); if (hg) hg.textContent = 'Klick: Seitenkarte öffnen'; } place(t); requestAnimationFrame(() => box.classList.add('in')); };
  const hide = () => { clearTimeout(timer); cur = null; box.hidden = true; box.classList.remove('in'); };
  document.addEventListener('mouseover', (e) => {
    if (e.target.closest?.('.pkc')) { clearTimeout(hideT); return; }
    const t = target(e.target); if (!t || t === cur || t.classList.contains('pk-none') || matchMedia('(hover: none)').matches) return;
    clearTimeout(hideT); clearTimeout(timer); cur = t; timer = setTimeout(() => show(t), 220); });
  document.addEventListener('mouseout', (e) => { const t = target(e.target) || e.target.closest?.('.pkc'); if (!t) return;
    if (e.relatedTarget && (t.contains(e.relatedTarget) || box.contains(e.relatedTarget) || (cur && cur.contains(e.relatedTarget)))) return;
    clearTimeout(timer); clearTimeout(hideT); hideT = setTimeout(hide, 180); });
  document.addEventListener('focusin', (e) => { const t = target(e.target); if (t && t !== cur) { cur = t; show(t); } });
  document.addEventListener('focusout', () => { hideT = setTimeout(hide, 180); });
  // a person name without its own link (data-pn, e.g. the people of an FH project) behaves like a person link: side card,
  // on the persons page itself (outside a side panel) the page; other targets go to their page
  const goTo = (t) => { hide(); const g = t.dataset.go;
    if (g.startsWith('#/personen/') && !(location.hash.startsWith('#/personen') && !t.closest('.sp'))) {
      const [f, ...r] = g.slice('#/personen/'.length).split('/'); if (f && r.length) { personDrawer(f, decodeURIComponent(r.join('/')), t); return; } }
    if (t.closest('.sp') && spOpen(g, t)) return;
    location.hash = g; };
  document.addEventListener('click', (e) => { const t = e.target.closest?.('[data-go]'); if (t && t.dataset.go.startsWith('#')) { e.preventDefault(); goTo(t); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); else if (e.key === 'Enter' && e.target.dataset?.go?.startsWith('#')) goTo(e.target); });
  addEventListener('hashchange', hide); addEventListener('scroll', () => { if (!box.hidden) hide(); }, { passive: true, capture: true });
}

// hover card for a topic or field of the Themenkarte (from the index: size, trend, share over time, FH, level below)
let TKI_ = null;
async function hvTopic(id) {
  TKI_ ??= TK || await fetch('data/themen/index.json').then((r) => r.json()).catch(() => null); if (!TKI_) return '';
  TKI_._by ??= Object.fromEntries(TKI_.nodes.map((n) => [n.id, n])); const n = TKI_._by[id]; if (!n) return '';
  const f = n.f && TKI_._by[n.f], kids = TKI_.nodes.filter((k) => k.f === n.id).sort((a, c) => c.n - a.n);
  const sp = n.sp || [], mx = Math.max(...sp, 1e-9), W = 290, H = 46, X = (i) => 6 + (W - 12) * i / Math.max(1, sp.length - 1), Y = (v) => H - 4 - (H - 12) * v / mx;
  const per = (TKI_.per || []).map((p) => (Array.isArray(p) ? p.join('–') : String(p)));
  const line = sp.length > 1 ? `<svg viewBox="0 0 ${W} ${H + 12}" class="hv-sp"><path d="M${X(0)},${H} L${sp.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' L')} L${X(sp.length - 1)},${H}Z" fill="${tkCol(n.m)}" opacity=".18"/><polyline points="${sp.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${tkInk(n.m)}" stroke-width="2"/>${sp.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6" fill="${tkCol(n.m)}"/>`).join('')}
    ${per.length === sp.length ? `<text x="${X(0)}" y="${H + 11}" font-size="9" fill="#7b8792">${esc(per[0])}</text><text x="${X(sp.length - 1)}" y="${H + 11}" font-size="9" fill="#7b8792" text-anchor="end">${esc(per.at(-1))}</text>` : ''}</svg>` : '';
  return `<div class="ttv hv"><div class="tv-h"><i class="hv-dot" style="background:${tkCol(n.m)}"></i><div><b>${esc(n.l)}</b><span>${n.e === 'F' ? `Themenfeld · ${kids.length} Themen` : `Thema${f ? ` im Feld ${esc(f.l)}` : ''}`}</span></div></div>
    <div class="tv-k"><div><b>${fmt(n.n)}</b><span>Objekte</span></div><div><b>${fmt(n.np)}</b><span>Projekte</span></div><div><b class="${(n.m || 0) >= 0 ? 'up' : 'dn'}">${n.m == null ? '–' : `${n.m >= 0 ? '+' : '−'}${fmt(Math.abs(n.m) * 100)} %`}</b><span>Trend</span></div></div>
    ${line ? `<div class="tv-t">Anteil an der Tätigkeit der FH (je 3 Jahre)</div>${line}` : ''}
    ${kids.length ? `<div class="tv-t">Grösste Themen</div><div class="hv-ch">${kids.slice(0, 5).map((k) => `<span><i style="background:${tkCol(k.m)}"></i>${esc(k.l)} <small>${fmt(k.n)}</small></span>`).join('')}</div>` : ''}
    <div class="hv-go">Klick: Themenkarte öffnen →</div></div>`;
}
// hover card for a Fachbereich (BFS students): size, change, share of women, curve, largest FH
function hvFb(id) {
  const t = META.themen.find((x) => x.id === id); if (!t) return '';
  const s = series({ thema: id }), i = s.reduce((a, v, k) => (v > 0 ? k : a), -1); if (i < 0) return '';
  const w = series({ thema: id, frauen: true }), tot = series()[i], j = i - 10, d10 = j >= 0 && s[j] ? s[i] / s[j] - 1 : null;
  const first = s.findIndex((x) => x > 0), mx = Math.max(...s.slice(first), 1), W = 290, H = 46, X = (k) => W * (k - first) / Math.max(1, i - first), Y = (v) => H - 3 - (H - 8) * v / mx;
  const pts = s.slice(first, i + 1).map((v, k) => `${X(k + first).toFixed(1)},${Y(v || 0).toFixed(1)}`).join(' ');
  const fh = META.orgs.map((o) => ({ o, v: series({ org: o.id, thema: id })[i] || 0 })).filter((x) => x.v > 0).sort((a, c) => c.v - a.v), fmx = fh[0]?.v || 1;
  return `<div class="ttv hv"><div class="tv-h">${fbIcon(id, 24)}<div><b>${esc(t.label)}</b><span>Fachbereich · ${fh.length} Hochschulen</span></div></div>
    <div class="tv-k"><div><b>${fmt(s[i])}</b><span>Studierende ${sy(STU.jahre[i])}</span></div><div><b>${pct(s[i] / tot, 1)}</b><span>aller FH</span></div><div><b class="${(d10 || 0) >= 0 ? 'up' : 'dn'}">${d10 == null ? '–' : `${d10 >= 0 ? '+' : ''}${pct(d10, 0)}`}</b><span>in 10 Jahren</span></div></div>
    <div class="tv-t">Studierende seit ${sy(STU.jahre[first])} · Frauen ${pct(w[i] / s[i], 0)}</div><svg viewBox="0 0 ${W} ${H}" class="hv-sp"><path d="M0,${H} L${pts.replaceAll(' ', ' L')} L${W},${H}Z" fill="rgba(31,95,168,.15)"/><polyline points="${pts}" fill="none" stroke="#1f5fa8" stroke-width="2"/></svg>
    <div class="tv-t">Grösste Hochschulen</div>${fh.slice(0, 4).map((x) => `<div class="tv-fh"><span class="tv-lg">${signetImg(x.o.id, 40) || `<b>${esc(x.o.kurz)}</b>`}</span><div class="tv-fb"><i style="width:${(100 * x.v / fmx).toFixed(1)}%"></i></div><b>${fmt(x.v)}</b><em>${pct(x.v / s[i], 0)}</em></div>`).join('')}
    <div class="hv-go">Klick: Fachbereich öffnen →</div></div>`;
}
// native title tooltips (slow, grey, plain) become the app's instant hover; text stays available to screen readers
document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('[title]'); if (!t || t.dataset.tip || t.closest('svg') || !t.title.trim()) return;
  if (t.closest('[data-prj], [data-fhp], [data-stp], [data-pjp]') && t.textContent.trim() === t.title.trim()) { t.removeAttribute('title'); return; } // the project card shows it
  // inside a link that gets a rich card, or a bare logo label: the title would only compete with it
  if (/^Signet /.test(t.title) || (t !== e.target.closest('a') && t.closest('a[href^="#/org/"], a[href^="#/themenkarte/"], a[href^="#/thema/"], a[href^="#/personen/"], a[href^="#/partner/"]'))) { if (!t.getAttribute('alt') && t.tagName === 'IMG') t.alt = t.title; t.removeAttribute('title'); return; }
  if (!t.getAttribute('aria-label') && !t.textContent.trim()) t.setAttribute('aria-label', t.title);
  t.dataset.tip = esc(t.title).replace(/ · | – /, (m) => `${m}`); t.removeAttribute('title'); }, true);

// unit hover card box (person page)
// below the link, else above, else beside it: the card never covers the link
const pucPos = (c, r) => { const w = c.offsetWidth, h = c.offsetHeight, x = Math.min(Math.max(8, r.left), innerWidth - w - 8), un = r.bottom + h + 8 <= innerHeight, ob = r.top - h - 8 >= 0;
  c.style.left = `${un || ob ? x : r.right + w + 16 <= innerWidth ? r.right + 8 : Math.max(8, r.left - w - 8)}px`; c.style.top = `${un ? r.bottom + 8 : ob ? r.top - h - 8 : Math.max(8, Math.min(r.top - 40, innerHeight - h - 8))}px`; };
let PUC_ = null; const PUC = () => { if (!PUC_) { PUC_ = document.createElement('div'); PUC_.className = 'pkc puc'; PUC_.hidden = true; document.body.append(PUC_); addEventListener('hashchange', () => { PUC_.hidden = true; }); } return PUC_; };

// project hover card (UC-KO-01): title, year, funder, amount, area, FH, partners; a click opens the project panel
async function prCard(qi) {
  const q = PART.projekte[qi], fhs = q[3].filter((f) => orgById(f));
  PART._byP ??= (() => { const m = {}; PART.orgs.forEach((o) => o.p.forEach((i) => { (m[i] ??= []).push(o); })); return m; })();
  const ps = (PART._byP[qi] || []).slice().sort((a, b) => b.p.length - a.p.length).map((x) => (x.n || '').replace(/&amp;/g, '&'));
  const I = fhs.length ? await pjInfo([q[2], q[4], 'ARAMIS', '', '', q[0]], short(fhs[0])) : {};
  return pjTip([{ ...I, titel: q[2] || q[0], jahr: q[4], chf: +q[5] || I.chf, chfL: 'ganzes Projekt', geld: [q[6]].filter(Boolean), pa: ps }], { fhs });
}
// the same card for a project from an FH project page (UC-KO-01)
async function fhpCard(oid, key) { const I = await pjInfo(['', null, 'FH-Seite', '', '', key], short(oid)); return I.titel ? pjTip([I], { fhs: [oid] }) : ''; }
// one project of one source for the hover card, from the files the side cards also use; {} when a file is missing
async function pjInfo([titel, jahr, src, , , key], k) {
  const B = { titel, jahr, src };
  try {
    if (src === 'FH-Seite') { const [rec, sh] = String(key).split('#'), f = `${k}_${sh}`; FHD[f] ??= await (await fetch(`data/fhprojekte/${f}.json`)).json(); const q = FHD[f][rec]; if (!q) return B;
      return { ...B, titel: q.titel || titel || '(ohne Titel)', start: q.start, ende: q.ende, chf: q.aramis?.[2], chfL: 'ganzes Projekt, laut ARAMIS', geld: q.geldgeber || [], ab: q.abstract, th: q.th, pa: q.partner || [], dep: (q.pfad || []).map(([, n]) => n).slice(0, 2) }; }
    if (src === 'Stiftung') { const S = await stiLoad(), z = S?.by[key], x = S?.d[key] || []; if (!z) return B;
      return { ...B, titel: z[2], jahr: z[3], start: x[2], ende: x[3], chf: z[4], chfL: 'Beitrag der Stiftung', geld: [z[0]], ab: x[0], th: x[7], fhs: z[5].map(([o]) => o).filter(orgById) }; }
    if (src === 'ARAMIS') { ARP[k] ??= await (await fetch(`data/aramis/${k}.json`)).json(); const p = ARP[k].find((x) => x.nr === key), x = await pjDet('aramis', k, key); if (!p) return B;
      const pa = [...new Set((x.bet || []).filter((b) => /partner/i.test(b[0]) && b[1] && !String(b[5]).startsWith(`org:${k}`)).map((b) => b[1]))];
      return { ...B, titel: p.titel || titel, start: p.start, ende: p.ende, chf: p.chf, chfL: 'ganzes Projekt', geld: [AGN[p.geldgeber] || p.geldgeber].filter(Boolean), ab: x.abstract, th: x.th, pa, dep: p.dep ? [p.dep] : [] }; }
    const E = src === 'SNF' ? 'snf' : 'cordis'; EXTD[E + k] ??= await (await fetch(`data/${E}/${k}.json`)).json();
    const r = EXTD[E + k].find((y) => String(y[0]) === String(key)), x = await pjDet(E, k, key); if (!r) return B;
    return { ...B, titel: r[1] || titel, start: r[2], ende: r[3], ...(src === 'SNF' ? { chf: r[4], chfL: 'ganzes Projekt' } : { eur: r[11], chfL: `Beitrag an die ${orgById(`org:${k}`)?.kurz || 'Hochschule'}` }),
      geld: [src === 'SNF' ? `SNF · ${r[5]}` : `EU · ${x.programm || r[10]}`], ab: x.abstract, th: x.th, dep: r[9] ? [r[9]] : [] };
  } catch { return B; }
}
// project hover card, the same everywhere: school, sources, amount, period on a time line, role, funder, topics, text, partners.
// I = the project in one or more sources (first = the one shown); a gap is filled from the next source.
async function pjTip(I, { fhs = [], g = '', rolle = '', fuss = '' } = {}) {
  const G = (k) => I.map((x) => x[k]).find((v) => (Array.isArray(v) ? v.length : v)), m = I.find((x) => x.chf || x.eur) || {}, z = I.find((x) => x.start) || {}, Y = (d) => +String(d || '').slice(0, 4) || 0;
  const a = Y(z.start) || +G('jahr') || 0, b = Y(z.ende) || 0, now = new Date().getFullYear(), hi = Math.max(now + 1, b + 1), lo = Math.min(2000, a || 2000), X = (y) => 100 * (y - lo) / (hi - lo), on = z.ende && z.ende >= new Date().toISOString().slice(0, 10);
  const N = Object.fromEntries((await gsTopics()).nodes.map((n) => [n.id, n])), th = (G('th') || []).filter((t) => t[1] > 0 && N[t[0]]).slice(0, 3), pa = G('pa') || [], gl = [...new Set(G('geld') || [])], dep = G('dep') || [], tw = new Set(String(G('titel') || '').toLowerCase().match(/[a-zà-ÿ0-9]{3,}/g) || []);
  const ab = I.map((x) => String(x.ab || '').trim()).find((t) => t && !(t.length < 200 && (t.toLowerCase().match(/[a-zà-ÿ0-9]{3,}/g) || []).every((w) => tw.has(w)))) || ''; // a text that only repeats the title says nothing
  const S = [...new Set(I.map((x) => x.src).filter(Boolean))], L = G('fhs') || fhs, RG = { lead: 'Leitung', mit: 'Mitarbeit', kont: 'Kontakt' }, ro = { 'stv-leitung': 'stellvertretend' }[rolle] || rolle;
  return `<div class="pkc-h"><div class="pkc-nm pjc-n"><b>${esc(G('titel') || '(ohne Titel)')}</b><div class="pjc-s">${S.map((q) => `<span class="ps-q q-${q.replace(/\W/g, '')}">${esc(q === 'FH-Seite' ? 'FH' : q)}</span>`).join('')}</div></div>${L.length === 1 ? signetImg(L[0], 40) || '' : ''}</div>
    ${L.length > 1 ? `<div class="pj-fh pjc-fh">${L.slice(0, 5).map((o) => signetImg(o, 20) || `<b>${esc(orgById(o)?.kurz || '')}</b>`).join('')}${L.length > 5 ? `<span class="muted">+ ${L.length - 5}</span>` : ''}</div>` : ''}
    ${m.chf || m.eur || g ? `<div class="pjc-k">${m.chf || m.eur ? `<div><b>${m.chf ? chfR(m.chf) : `EUR ${fmt(m.eur)}`}</b><span>${esc(m.chfL || '')}</span></div>` : ''}${g ? `<div class="g-${g}"><b><i></i>${RG[g]}</b><span>${esc(ro && ro.toLowerCase() !== RG[g].toLowerCase() ? ro : 'Rolle im Projekt')}</span></div>` : ''}</div>` : ''}
    ${a ? `<div class="puc-t">${z.start ? 'Laufzeit' : 'Jahr'}</div><div class="pjc-t"><i style="left:${X(a).toFixed(1)}%;width:${Math.max(2.5, X(Math.max(a, b) + 1) - X(a)).toFixed(1)}%"${on ? ' class="on"' : ''}></i></div><div class="pjc-x"><span>${lo}</span><b>${b && b !== a ? `${a}–${b}` : a}${z.ende ? ` · ${on ? 'laufend' : 'abgeschlossen'}` : ''}</b><span>${hi - 1}</span></div>` : ''}
    ${gl.length || dep.length ? `<div class="pjc-2">${gl.length ? `<div><div class="puc-t">Finanzierung</div><div class="pjc-l">${gl.slice(0, 3).map(esc).join('<br>')}${gl.length > 3 ? ` <span class="muted">+ ${gl.length - 3}</span>` : ''}</div></div>` : ''}${dep.length ? `<div><div class="puc-t">Einheit</div><div class="pjc-l">${dep.map(esc).join(' › ')}</div></div>` : ''}</div>` : ''}
    ${th.length ? `<div class="puc-t">Themen · Passung</div>${th.map(([t, p]) => `<div class="puc-b th"><span>${esc(N[t].l)}</span><i><em style="width:${p}%"></em></i><b>${p} %</b></div>`).join('')}` : ''}
    ${ab ? `<div class="fhp-ab pjc-ab">${esc(ab.slice(0, 300))}</div>` : ''}
    ${pa.length ? `<div class="puc-t">Partner (${fmt(pa.length)})</div><div class="pjc-l">${pa.slice(0, 3).map(esc).join('<br>')}${pa.length > 3 ? ` <span class="muted">+ ${fmt(pa.length - 3)} weitere</span>` : ''}</div>` : ''}
    <div class="pkc-f">${fuss ? `<span class="muted">${esc(fuss)}</span>` : ''}<span class="pkc-go">Klick: Projekt öffnen →</span></div>`;
}
async function ppCard(t) {
  const [f, i, alt, g, rolle, weg, k] = JSON.parse(t.dataset.pjp), PR = PXF[f]?.pr; if (!PR?.[i]) return null;
  return pjTip(await Promise.all([i, ...alt].map((n) => pjInfo(PR[n], f))), { fhs: [`org:${f}`], g, rolle, fuss: `Zuordnung: ${weg}, Konfidenz ${k}` });
}

// partner hover card (UC-KO-01): logo, type, place, register, projects per year, FH, roles, funders
function paCard(o, nSel) {
  const P = (o.p || []).map((i) => PART.projekte[i]).filter(Boolean); // [nr, aid, titel, fhs, jahr, chf, geldgeber, bereich]
  const n = P.length, chf = P.reduce((a, q) => a + (+q[5] || 0), 0), ys = P.map((q) => +q[4]).filter(Boolean);
  const Y1 = new Date().getFullYear(), Y0 = Math.min(2000, ...ys), W = 196, H = 34, by = {}; ys.forEach((y) => { by[y] = (by[y] || 0) + 1; });
  const mx = Math.max(1, ...Object.values(by)), bw = W / (Y1 - Y0 + 1);
  const bars = Object.entries(by).map(([y, v]) => { const h = Math.max(3, (H - 2) * v / mx); return `<rect x="${((y - Y0) * bw + 0.5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5"><title>${y}: ${v}</title></rect>`; }).join('');
  const self = o.id.replace('org:hs:', 'org:'), fh = {}; P.forEach((q) => (q[3] || []).forEach((f) => { if (f !== self) fh[f] = (fh[f] || 0) + 1; }));
  const fhs = Object.entries(fh).sort((a, b) => b[1] - a[1]).slice(0, 5), fmx = fhs[0]?.[1] || 1;
  const gg = {}; P.forEach((q) => { const g = q[6] || 'unbekannt'; gg[g] = (gg[g] || 0) + 1; });
  const GC = ['#3d7bbf', '#d07a35', '#8a5cc4', '#2f8a57', '#7d8790'], gl = Object.entries(gg).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const ini = (o.n || '?').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 2);
  const kl = PA_K[paK(o)], typ = `<i class="pac-k" style="background:${kl[1]}"></i>${esc(kl[0])}`;
  const reg = o.uid ? `<span class="pkc-ok">${pkIc('ok')}UID ${esc(o.uid.replace(/^CHE(\d{3})(\d{3})(\d{3})$/, 'CHE-$1.$2.$3'))}</span>` : '';
  return `<div class="pkc-h">${o.logo ? `<img class="pac-logo${o.logo_hell ? ' dark' : ''}" src="${esc(o.logo)}" alt="">` : `<span class="pkc-av pac-av">${esc(ini)}</span>`}<div class="pkc-nm"><b>${esc(o.n)}</b><span>${typ}${o.rf ? ` · ${esc(o.rf)}` : ''}</span></div></div>
    <div class="pac-tags">${o.ort ? `<span>${pkIc('pin')}${esc(o.ort)}${o.kt ? ` ${esc(o.kt)}` : ''}${o.land && o.land !== 'CH' ? ` · ${esc(o.land)}` : ''}</span>` : ''}${reg}${o.us && o.us !== 'aktiv' ? `<span class="pac-warn">${esc(o.us)}</span>` : ''}${o.ma ? `<span>${fmt(o.ma)} Mitarbeitende${o.ma_j ? ` (${o.ma_j})` : ''}</span>` : ''}</div>
    ${n ? `<div class="pkc-act"><div class="pkc-n"><b>${fmt(n)}</b><span>${n === 1 ? 'Projekt' : 'Projekte'} mit Hochschulen${nSel && nSel !== n ? ` · <b class="pac-sel">${fmt(nSel)}</b> in der Auswahl` : ''}</span>${chf ? `<span class="pac-chf">${chf >= 1e6 ? `${fmt(chf / 1e6, 1)} Mio.` : `${fmt(Math.round(chf / 1e3))}'000`} CHF</span>` : ''}</div><div class="pkc-sp"><svg viewBox="0 0 ${W} ${H + 1}" width="${W}" height="${H + 1}" role="img" aria-label="Projekte je Startjahr"><line x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}" class="pkc-base"/>${bars}</svg><span class="pkc-ax"><i>${Y0}</i><i>${Y1}</i></span></div></div>
    <div class="puc-t">mit welchen Hochschulen</div>${fhs.map(([f, v]) => `<div class="puc-b pac-fh"><span>${signetImg(f, 18) || ''}${esc(orgById(f)?.kurz || f)}</span><i><em style="width:${(100 * v / fmx).toFixed(0)}%"></em></i><b>${v}</b></div>`).join('')}
    <div class="puc-t">Geldgeber der Projekte</div><span class="pkc-bar">${gl.map(([g, v], i) => `<i style="flex:${v};background:${GC[i]}"></i>`).join('')}</span><span class="pkc-lg">${gl.map(([g, v], i) => `<span><i style="background:${GC[i]}"></i>${esc(g)} ${v}</span>`).join('')}</span>
    ${o.rn ? `<div class="pac-roles">${Object.entries(o.rn).sort((a, b) => b[1] - a[1]).map(([r, v]) => `<span>${esc(r)} <b>${v}</b></span>`).join('')}</div>` : ''}` : '<p class="pkc-none">Keine Projekte verknüpft.</p>'}
    <div class="pkc-f">${o.web ? `<span>${esc(o.web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</span>` : ''}<span class="pkc-go">${nSel ? 'Klick: Projekte in der Seitenkarte →' : 'Klick: Partnerseite →'}</span></div>`;
}

// ---------- Themen: ontology graph + topic radar (UC-FO-01, UC-FO-02; ADR-014; K-THM-01..04)
let TK = null; const TKD = {};
// project size × funder in a Schwerpunkt (UC-FO-02, V-05): five size classes, each column stacked by funder; legend = funder shares of all projects
// first date of a start text, month shortened: «18. Februar 2027 bis 28. August 2027 · …» → «18. Feb. 2027»
const anStartKurz = (s) => { const m = s.match(/\d{1,2}\.\s*([A-Za-zÄÖÜäöüéû]+)\s+(\d{4})/); if (m) { const mo = m[1].length > 4 ? `${m[1].slice(0, 3)}.` : m[1]; return `${m[0].match(/^\d{1,2}\./)[0]} ${mo} ${m[2]}`; }
  return s.length > 16 ? `${s.slice(0, 15)}…` : s; };
// person by name at one FH (P-09): key as in the pipeline (accents folded, «Vorname Nachname» or «Nachname, Vorname», both orders tried)
const pkFold = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function pkFind(f, name) {
  const n = String(name || '').replace(/\b(Prof|Dr|PD|Dipl|Ing|MSc|BSc|lic|phil)\b\.?/gi, ' ').trim();
  const [a, b] = n.includes(',') ? n.split(',').map((t) => t.trim()) : [n.split(/\s+/).slice(-1)[0], n.split(/\s+/).slice(0, -1).join(' ')];
  const fam = pkFold(a || ''), first = pkFold(b || '').split(' ')[0] || '';
  if (!fam || !first) return null;
  const keys = [`${fam}|${first}`, `${first}|${fam}`];
  return keys.map((k) => PX?.P?.find((x) => x.fh === f && x.k === k)).find(Boolean) || null;
}
const TKS_SZ = ['< 25k', '25–100k', '100–300k', '0.3–1 Mio', '> 1 Mio'];
function tksSize(p) {
  const sz = p.sz || [], tot = sz.map((c) => Object.values(c).reduce((a, v) => a + v, 0)), mx = Math.max(1, ...tot);
  if (!tot.some((v) => v)) return '<p class="muted small">Keine Beträge bekannt.</p>';
  return `<div class="tks-sz" role="img" aria-label="Projekte nach Grösse und Geldgeber">${sz.map((c, k) => {
    const segs = TK_FUND.filter(([g]) => c[g]).map(([g, col]) => [g, c[g], col]).concat(Object.entries(c).filter(([g]) => !TK_FUND.some((f) => f[0] === g)).map(([g, v]) => [g, v, '#c3cad1']));
    return `<div class="tks-szc" data-tip="${esc(`${TKS_SZ[k]} CHF: ${fmt(tot[k])} Projekte${segs.length ? ` – ${segs.map(([g, v]) => `${g} ${fmt(v)}`).join(', ')}` : ''}`)}"><span class="tks-szb"><em>${tot[k] || ''}</em><span style="height:${(100 * tot[k] / mx).toFixed(0)}%">${segs.map(([, v, col]) => `<i style="flex:${v};background:${col}"></i>`).join('')}</span></span><small>${TKS_SZ[k]}</small></div>`; }).join('')}</div>`;
}
const TK_FUND = [['Innosuisse', '#3d7bbf'], ['SNF', '#d07a35'], ['EU', '#8a5cc4'], ['Bund', '#2f8a57'], ['Kantone, Gemeinden', '#b5476b'], ['Stiftungen, Private', '#c9a227'], ['Wirtschaft, Dritte', '#0a7ea4'], ['intern', '#6b4f3a'], ['andere', '#aab3bb'], ['unbekannt', '#d9dee3']];
// trend colour: diverging, shrinking blue – grey – growing orange (K-THM-02)
// trend colour in steps (user decision 21.12.2026): falling blue, rising orange to red; the breaks −40/−20/0/+20/+40/+80 %
const TK_STEPS = [[-0.4, '#1f4e8c', '< −40 %'], [-0.2, '#4a83c4', '−40 bis −20 %'], [0, '#a7c4e5', '−20 bis 0 %'], [0.2, '#f5c59b', '0 bis +20 %'], [0.4, '#ec9150', '+20 bis +40 %'], [0.8, '#d4561f', '+40 bis +80 %'], [Infinity, '#9c2f12', '> +80 %']];
const tkCol = (m) => (m == null ? '#c3cad1' : TK_STEPS.find(([u]) => m < u)[1]);
// map trend window (M-13 idea: see waves): index into node.mw (trend of window k+1 against window k); null = latest window
let TK_WIN = null;
const tkMv = (n) => (TK_WIN == null || !n?.mw ? n?.m : n.mw[TK_WIN]);
const tkWinLab = () => { const P = TK?.per || [], k = TK_WIN == null ? P.length - 2 : TK_WIN; return P.length ? `${tkY2(P[k + 1])} ggü. ${tkY2(P[k])}` : tkTP(); };
// same steps for text and thin lines: the two light classes get a darker ink so they stay readable
const tkInk = (m) => { const c = tkCol(m); return { '#a7c4e5': '#3f78b8', '#f5c59b': '#c06a2c', '#c3cad1': '#8b97a1' }[c] || c; };
// trend windows from the topic index (three-year windows counted back from 2026; the last one is provisional)
const tkY2 = (p) => String(p || '').replace(/^(\d{4})–\d\d(\d\d)$/, '$1–$2');
const tkTP = () => `${tkY2(TK?.trend?.b || '2024–2026')} ggü. ${tkY2(TK?.trend?.a || '2021–2023')}`;
const tkTrend = (m) => (m == null ? 'zu wenig Daten für einen Trend' : `${m >= 0 ? '+' : '−'}${fmt(Math.abs(m) * 100)} % Anteil ${tkTP()} (je Objektart; ${TK?.trend?.vorlaeufig || 2026} vorläufig)`);
// trend per object type, plus the share of the current offer (no trend yet: one catalogue date)
function tkTypeRow(n, dark = false) {
  if (!n) return ''; const T = [['Projekt', 'Projekte', '#3d7bbf'], ['Publikation', 'Publikationen', '#2f8a57'], ['Abschlussarbeit', 'Abschlussarbeiten', '#c9a227']];
  const v = (m) => (m == null ? '<span class="muted">–</span>' : `<b style="color:${tkInk(m)}">${m >= 0 ? '+' : '−'}${fmt(Math.abs(m) * 100)} %</b>`);
  return `<div class="tk-tt${dark ? ' dk' : ''}">${T.map(([k, l, c]) => `<span><i style="background:${c}"></i>${l} ${v(n.m_t?.[k])}</span>`).join('')}<span><i style="background:#8a3b8f"></i>Angebot <b>${n.s_ang == null ? '–' : `${fmt(100 * n.s_ang, 1)} %`}</b> <small data-tip="Der Katalog liegt erst für einen Stand vor (Dezember 2026); ein Verlauf entsteht mit dem nächsten Abruf.">aller Angebote · noch kein Verlauf</small></span></div>`;
}
const tkShort = (s, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function pageThemenkarte(sel) {
  TK ??= await fetch('data/themen/index.json').then((r) => r.json());
  const N = TK.nodes, byId = Object.fromEntries(N.map((n) => [n.id, n]));
  if (!main.querySelector('#tk-root')) {
    const nT = N.filter((n) => n.e === 'T').length, nF = N.filter((n) => n.e === 'F').length;
    main.innerHTML = band('<a href="#/">Start</a> › Themen', 'Themen', 'Woran arbeiten die Fachhochschulen?',
      `${nF} Themenfelder und ${nT} Themen aus Projekten, Publikationen und Abschlussarbeiten seit 2000 sowie dem heutigen Studien- und Weiterbildungsangebot. Grösse = Themenindex (60 % Forschung, 40 % Lehre und Weiterbildung), Farbe = Trend. Klick auf ein Thema öffnet sein Radar.`)
      + `<div class="wrap page" id="tk-root"><div id="tk-state" class="tk-state" aria-live="polite"></div><div id="tk-g"></div><div id="tk-p"></div><div id="tk-d" tabindex="-1"></div></div>`;
    card($('#tk-g'), { title: 'Themenkarte', sub: 'Innen die Themenfelder, aussen ihre Themen. Linien verbinden Themen, die oft gemeinsam vorkommen. Hover zeigt die Nachbarn. Mausrad oder +/− zoomt, Ziehen verschiebt.',
      kz: ['K-THM-01', 'K-THM-02'], src: ['aramis'], srcline: `Ontologie der Hochschulen-Kompass (ADR-014): FH-Projektseiten, ARAMIS, SNF, CORDIS, Repositorien · Stand ${esc((TK.stand || '').slice(0, 10).split('-').reverse().join('.'))}`,
      draw: (b) => tkGraph(b, N, byId),
      table: () => tableHtml(['Thema', 'Themenfeld', 'Objekte', 'Projekte', 'Trend %'], N.filter((n) => n.e === 'T').sort((a, b) => b.n - a.n).map((n) => [n.l, byId[n.f]?.l || '', n.n, n.np, n.m == null ? '–' : fmt(n.m * 100)])) });
  }
  if (!$('#tk-p').childElementCount) {
    const P = await fetch('data/themen/fh_profil.json').then((r) => r.json()).catch(() => null);
    if (P) card($('#tk-p'), { title: 'Spezialisierungsprofil einer Fachhochschule', sub: 'Welche Themen haben an einer FH mehr Gewicht als bei den anderen? Forschung zählt 60 %, Lehre und Weiterbildung 40 %. Punkt = Thema, Grösse = Anzahl Objekte, rechts der Linie = mehr Gewicht. Klick öffnet die Schwerpunkte.',
      kz: ['K-THM-03'], src: ['aramis'], srcline: 'Ontologie (ADR-014), Gewicht des Themas an der FH geteilt durch das Gewicht bei den anderen acht FH',
      draw: (b) => tkProfile(b, P, byId), table: () => tableHtml(['Thema', 'Themenfeld', ...P.fhs.map((f) => f[1])], P.themen.map((t) => [t[1], byId[t[2]]?.l || '', ...P.fhs.map((f) => (t[3].alle[f[0]] ? fmt(t[3].alle[f[0]][1], 2) : '–'))])) });
  }
  tkSelect(sel && byId[sel] ? sel : null);
  TK._selN = sel && byId[sel] ? byId[sel] : null; tkState();
  if (sel && byId[sel]) { await tkDetail(sel, byId); requestAnimationFrame(() => $('#tk-d').scrollIntoView({ behavior: 'smooth', block: 'start' })); }
  else $('#tk-d').innerHTML = `<div class="tk-empty"><b>Thema wählen</b><span>Klick auf einen Punkt der Karte oder suche oben ein Thema. Beliebt: ${N.filter((n) => n.e === 'T').sort((a, b) => (b.m ?? -9) * Math.sqrt(b.np) - (a.m ?? -9) * Math.sqrt(a.np)).slice(0, 6).map((n) => `<a href="#/themenkarte/${n.id}">${esc(n.l)}</a>`).join(' · ')}</span></div>`;
}

// interactive zoom for an SVG: mouse wheel at the pointer, +/− and reset buttons, drag to pan; a drag never counts as a click
function svgZoom(svg, vb0, wrap, maxZoom = 10) {
  let VB = [...vb0];
  wrap.style.position = 'relative';
  wrap.insertAdjacentHTML('afterbegin', '<div class="pm-zoom"><button type="button" data-z="1.6" aria-label="hineinzoomen">+</button><button type="button" data-z="0.625" aria-label="herauszoomen">−</button><button type="button" data-z="0" aria-label="ganze Karte">⤢</button></div>');
  const set = () => { svg.setAttribute('viewBox', VB.map((v) => v.toFixed(2)).join(' ')); svg.style.setProperty('--zk', (VB[2] / vb0[2]).toFixed(3)); };
  const zoom = (f, cx = VB[0] + VB[2] / 2, cy = VB[1] + VB[3] / 2) => {
    if (!f) { VB = [...vb0]; set(); return; }
    const w = Math.min(vb0[2], Math.max(vb0[2] / maxZoom, VB[2] / f)), h = w * vb0[3] / vb0[2];
    VB = [Math.min(Math.max(cx - (cx - VB[0]) * w / VB[2], vb0[0] - vb0[2] * 0.1), vb0[0] + vb0[2] * 1.1 - w),
      Math.min(Math.max(cy - (cy - VB[1]) * h / VB[3], vb0[1] - vb0[3] * 0.1), vb0[1] + vb0[3] * 1.1 - h), w, h]; set(); };
  const pt = (e) => { const r = svg.getBoundingClientRect(); return [VB[0] + (e.clientX - r.left) / r.width * VB[2], VB[1] + (e.clientY - r.top) / r.height * VB[3]]; };
  wrap.querySelector('.pm-zoom').onclick = (e) => { const z = e.target.closest('button'); if (z) zoom(+z.dataset.z); };
  svg.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = pt(e); zoom(e.deltaY < 0 ? 1.25 : 0.8, x, y); }, { passive: false });
  let drag = null;
  svg.style.cursor = 'grab'; svg.style.touchAction = 'none';
  svg.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, vb: [...VB], m: false }; });
  addEventListener('pointermove', (e) => { if (!drag) return; const r = svg.getBoundingClientRect();
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) drag.m = true;
    if (drag.m) { VB[0] = drag.vb[0] - (e.clientX - drag.x) / r.width * VB[2]; VB[1] = drag.vb[1] - (e.clientY - drag.y) / r.height * VB[3]; set(); } });
  addEventListener('pointerup', () => { if (drag?.m) svg.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }); drag = null; });
  set();
  return { zoom, reset: () => zoom(0) };
}

function tkGraph(b, N, byId) {
  const F = N.filter((n) => n.e === 'F'), T = N.filter((n) => n.e === 'T');
  const kids = Object.fromEntries(F.map((f) => [f.id, T.filter((t) => t.f === f.id).sort((a, c) => c.n - a.n)]));
  const tot = F.reduce((a, f) => a + Math.max(2, kids[f.id].length) + 1.2, 0), R1 = 185, R2 = 272, pos = {};
  let a0 = -Math.PI / 2;
  F.forEach((f) => { const span = 2 * Math.PI * (Math.max(2, kids[f.id].length) + 1.2) / tot, k = kids[f.id];
    const mid = a0 + span / 2; pos[f.id] = [R1 * Math.cos(mid), R1 * Math.sin(mid), mid];
    k.forEach((t, i) => { const an = a0 + span * (0.6 + i) / (k.length + 0.2); pos[t.id] = [R2 * Math.cos(an), R2 * Math.sin(an), an]; });
    f._a = [a0, a0 + span]; a0 += span; });
  // field labels (up to 3 lines, centred on the node) must not overlap: measure their real widths (canvas, same font),
  // then push overlapping nodes apart along the line between them, staying inside the topic ring
  const fLines = (l) => { const L = []; l.split(/\s+/).forEach((s) => { if (L.length && (L.at(-1) + ' ' + s).length <= 14) L[L.length - 1] += ` ${s}`; else L.push(s); }); return L.slice(0, 3); };
  const cx2 = document.createElement('canvas').getContext('2d');
  cx2.font = `600 11.5px ${getComputedStyle(document.body).getPropertyValue('--fd') || getComputedStyle(document.body).fontFamily}`;
  const dim = Object.fromEntries(F.map((f) => { const L = fLines(f.l); return [f.id, [Math.max(...L.map((x) => cx2.measureText(x).width)) + 20, L.length * 13 + 8]]; }));
  for (let it = 0; it < 400; it++) { let hit = false;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      const p = pos[F[i].id], q = pos[F[j].id], [wa, ha] = dim[F[i].id], [wc, hc] = dim[F[j].id];
      const ox = (wa + wc) / 2 - Math.abs(p[0] - q[0]), oy = (ha + hc) / 2 - Math.abs(p[1] - q[1]);
      if (ox > 0 && oy > 0) { hit = true; const vert = oy < ox, sx = Math.sign(q[0] - p[0]) || 1, sy = Math.sign(q[1] - p[1]) || 1, m = (vert ? oy : ox) / 2 + 0.5;
        if (vert) { p[1] -= sy * m; q[1] += sy * m; } else { p[0] -= sx * m; q[0] += sx * m; } } }
    for (const f of F) { const p = pos[f.id], r = Math.hypot(p[0], p[1]), rm = R2 - 48; if (r > rm) { p[0] *= rm / r; p[1] *= rm / r; } }
    if (!hit) break; }
  const mx = Math.max(...T.map((t) => t.ix)), rT = (n) => 2.5 + 10 * Math.sqrt(n / mx), mxF = Math.max(...F.map((f) => f.ix)), rF = (n) => 7 + 15 * Math.sqrt(n / mxF);
  const nb = {}; TK.edges.forEach(([x, y]) => { (nb[x] ??= new Set()).add(y); (nb[y] ??= new Set()).add(x); });
  const wmx = Math.max(...TK.edges.map((e) => e[2]));
  const path = (p, q) => { const cx = (p[0] + q[0]) * 0.18, cy = (p[1] + q[1]) * 0.18; return `M${p[0].toFixed(1)},${p[1].toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`; };
  const arcs = F.map((f) => { const [s, e] = f._a, r = R2 - 22, g = 0.012, p1 = [r * Math.cos(s + g), r * Math.sin(s + g)], p2 = [r * Math.cos(e - g), r * Math.sin(e - g)];
    return `<path class="tk-arc" d="M${p1[0].toFixed(1)},${p1[1].toFixed(1)} A${r},${r} 0 ${e - s > Math.PI ? 1 : 0} 1 ${p2[0].toFixed(1)},${p2[1].toFixed(1)}"/>`; }).join('');
  const edges = TK.edges.map(([x, y, w]) => (pos[x] && pos[y] ? `<path class="tk-e" data-a="${x}" data-b="${y}" d="${path(pos[x], pos[y])}" style="stroke-opacity:${(0.08 + 0.3 * w / wmx).toFixed(2)}"/>` : '')).join('');
  const spokes = T.map((t) => (pos[t.f] ? `<line class="tk-s" data-a="${t.id}" data-b="${t.f}" x1="${pos[t.f][0].toFixed(1)}" y1="${pos[t.f][1].toFixed(1)}" x2="${pos[t.id][0].toFixed(1)}" y2="${pos[t.id][1].toFixed(1)}"/>` : '')).join('');
  const tnodes = T.map((t) => { const [x, y, an] = pos[t.id], deg = an * 180 / Math.PI, left = Math.cos(an) < 0, r = rT(t.ix);
    return `<g class="tk-n tk-t" data-id="${t.id}" tabindex="0" role="link" aria-label="${esc(t.l)}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${tkCol(tkMv(t))}"/>
      <text transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${(left ? deg + 180 : deg).toFixed(1)})" x="${left ? -(r + 5) : r + 5}" dy=".33em" text-anchor="${left ? 'end' : 'start'}">${esc(tkShort(t.l, 30))}</text></g>`; }).join('');
  const fnodes = F.map((f) => { const [x, y] = pos[f.id], r = rF(f.ix), w = f.l.split(/\s+/), L = []; w.forEach((s) => { if (L.length && (L.at(-1) + ' ' + s).length <= 14) L[L.length - 1] += ` ${s}`; else L.push(s); });
    const ls = L.slice(0, 3);
    return `<g class="tk-n tk-f" data-id="${f.id}" tabindex="0" role="link" aria-label="Themenfeld ${esc(f.l)}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${tkCol(tkMv(f))}"/>
      <text x="${x.toFixed(1)}" y="${(y - (ls.length - 1) * 7.5).toFixed(1)}" text-anchor="middle">${ls.map((s, i) => `<tspan x="${x.toFixed(1)}" dy="${i ? 15 : 0.33 * 15}">${esc(s)}</tspan>`).join('')}</text></g>`; }).join('');
  const lg = `<span class="tk-steps">${TK_STEPS.map(([, c, l]) => `<i style="background:${c}" data-tip="${esc(`Trend ${l}`)}"></i>`).join('')}${['−40', '−20', '0', '+20', '+40', '+80 %'].map((t, k) => `<em style="left:${(k + 1) * 32 - 1}px">${t}</em>`).join('')}</span>`;
  b.innerHTML = `<div class="tk-bar"><input type="search" class="tk-q" placeholder="Thema suchen (de, fr, it, en) …" aria-label="Thema suchen"><span class="tk-sel" hidden></span><div class="tk-lg"><b>Trend</b>${lg}<span><i style="background:#c3cad1"></i>zu wenig Daten</span></div>
    <div class="tk-win" title="Trend: Anteil eines Dreijahresfensters gegenüber dem vorherigen, je Objektart"><button type="button" class="tk-play" aria-label="Zeitraum abspielen">▶</button>
      <input type="range" class="tk-wr" min="0" max="${TK.per.length - 2}" step="1" value="${TK_WIN == null ? TK.per.length - 2 : TK_WIN}" aria-label="Zeitraum des Trends">
      <span class="tk-wl">${tkWinLab()}</span>${TK_WIN != null && TK_WIN !== TK.per.length - 2 ? '' : `<small class="tk-wv">${TK?.trend?.vorlaeufig || 2026} vorläufig</small>`}</div></div>
    <div class="tk-svgw hover-zone"><svg class="tk-svg" viewBox="-560 -470 1120 940" role="img" aria-label="Themenkarte: ${N.length} Knoten">${arcs}<g class="tk-es">${edges}${spokes}</g><g>${tnodes}</g><g>${fnodes}</g></svg></div>`;
  const svg = $('.tk-svg', b), q = $('.tk-q', b);
  // trend window: slider recolours the nodes; play steps through all windows (waves)
  { const wr = $('.tk-wr', b), wl = $('.tk-wl', b), pl = $('.tk-play', b), last = TK.per.length - 2; let tm = null;
    const paint = () => { svg.querySelectorAll('.tk-n').forEach((g) => { const c = g.querySelector('circle'); if (c) c.setAttribute('fill', tkCol(tkMv(byId[g.dataset.id]))); });
      wl.textContent = tkWinLab(); const v = $('.tk-wv', b); if (v) v.hidden = TK_WIN != null && TK_WIN !== last; };
    const set = (k) => { TK_WIN = k === last ? null : k; wr.value = k; paint(); };
    const stop = () => { clearInterval(tm); tm = null; pl.textContent = '▶'; pl.setAttribute('aria-label', 'Zeitraum abspielen'); };
    wr.addEventListener('input', () => { stop(); set(+wr.value); });
    pl.addEventListener('click', () => { if (tm) { stop(); return; } let k = +wr.value >= last ? 0 : +wr.value; set(k); pl.textContent = '❚❚'; pl.setAttribute('aria-label', 'Anhalten');
      tm = setInterval(() => { k += 1; if (k > last) { stop(); return; } set(k); }, 1100); }); }
  // fit the drawing area to the content (labels included); the margin makes up for the smaller ring, so markers and labels keep their size on screen
  const bb = svg.getBBox(), pad = 8 + 300 - R2, vb = bb.width ? [bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad] : [-560, -470, 1120, 940];
  svg.setAttribute('viewBox', vb.join(' '));
  svgZoom(svg, vb, $('.tk-svgw', b), 12); // wheel, +/−, drag (UC-FO-01)
  const hl = (id) => { svg.classList.toggle('hov', !!id); if (!id) { svg.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); return; }
    const s = new Set([id, ...(nb[id] || []), ...(byId[id].e === 'F' ? T.filter((t) => t.f === id).map((t) => t.id) : [byId[id].f])]);
    svg.querySelectorAll('.tk-n').forEach((g) => g.classList.toggle('on', s.has(g.dataset.id)));
    svg.querySelectorAll('.tk-e, .tk-s').forEach((e) => e.classList.toggle('on', e.dataset.a === id || e.dataset.b === id)); };
  // rich hover (dark tip): key figures, mix of object types, share curve, largest topics (field) or field and neighbours (topic)
  const tipHtml = (n) => { if (!n) return '';
    const kids = n.e === 'F' ? TK.nodes.filter((k) => k.f === n.id).sort((a, c) => c.n - a.n) : [], kmx = Math.max(1, ...kids.map((k) => k.n));
    const mix = [['Projekte', n.np || 0, '#3d7bbf'], ['Publikationen', n.npub || 0, '#2f8a57'], ['Abschlussarbeiten', n.nab || 0, '#c9a227']].filter((x) => x[1]);
    const sp = n.sp || [], mx = Math.max(...sp, 1e-9), W = 250, H = 38, X = (i) => 4 + (W - 8) * i / Math.max(1, sp.length - 1), Y = (v) => H - 3 - (H - 8) * v / mx, mv = tkMv(n), col = tkCol(mv), lc = '#8fb6e3';
    const per = TK.per || [];
    const curve = sp.length > 1 ? `<svg viewBox="0 0 ${W} ${H + 11}" width="100%" style="display:block;margin:2px 0 4px"><path d="M${X(0)},${H} L${sp.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' L')} L${X(sp.length - 1)},${H}Z" fill="${lc}" opacity=".25"/>
      <polyline points="${sp.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${lc}" stroke-width="2"/>${sp.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.2" fill="${lc}"/>`).join('')}
      ${per.length === sp.length ? `<text x="${X(0)}" y="${H + 10}" font-size="9" fill="#a9b4bf">${esc(per[0])}</text><text x="${X(sp.length - 1)}" y="${H + 10}" font-size="9" fill="#a9b4bf" text-anchor="end">${esc(per.at(-1))}</text>` : ''}</svg>` : '';
    const nbs = n.e === 'T' && nb[n.id] ? [...nb[n.id]].map((id) => byId[id]).filter(Boolean).sort((a, c) => c.n - a.n).slice(0, 4) : [];
    return `<div class="tk-tip tkm-tip"><div class="tk-tip-h"><i class="hv-dot" style="background:${col}"></i><span><b>${esc(n.l)}</b><br><small style="opacity:.75">${n.e === 'F' ? `Themenfeld · ${kids.length} Themen` : `Thema im Feld ${esc(byId[n.f]?.l || '')}`}</small></span></div>
      <div class="tkm-k"><span><b>${fmt(n.n)}</b>Objekte</span><span><b style="color:${tkInk(mv)}">${mv == null ? '–' : `${mv >= 0 ? '+' : '−'}${fmt(Math.abs(mv) * 100)} %`}</b>Trend ${tkWinLab()}</span><span><b>${fmt(n.na || 0)}</b>Angebote</span></div>
      ${mix.length ? `<span class="tk-tip-bar">${mix.map(([, v, c]) => `<i style="flex:${v};background:${c}"></i>`).join('')}</span><div class="tk-tip-lg">${mix.map(([l, v, c]) => `<span><i style="background:${c}"></i>${l} <b>${fmt(v)}</b></span>`).join('')}</div>` : ''}
      ${curve ? `<div class="tk-tip-t">Anteil an der Tätigkeit der FH (je 3 Jahre)</div>${curve}` : ''}
      <div class="tk-tip-t">Trend ${tkTP()} je Objektart</div>${tkTypeRow(n, true)}
      ${kids.length ? `<div class="tk-tip-t">Grösste Themen</div>${kids.slice(0, 5).map((k) => `<div class="tk-tip-sp"><span><i class="hv-dot sm" style="background:${tkCol(k.m)}"></i>${esc(k.l)}</span><i><b style="width:${(100 * k.n / kmx).toFixed(0)}%;background:${tkCol(k.m)}"></b></i><em>${fmt(k.n)}</em></div>`).join('')}` : ''}
      ${nbs.length ? `<div class="tk-tip-t">Häufig zusammen mit (${nb[n.id].size})</div><div class="tkm-nb">${nbs.map((k) => `<span><i class="hv-dot sm" style="background:${tkCol(k.m)}"></i>${esc(k.l)}</span>`).join('')}</div>` : ''}
      <div class="tk-tip-s" style="margin-top:6px">Klick: ${n.e === 'F' ? 'Themenfeld' : 'Thema'} öffnen</div></div>`; };
  svg.addEventListener('mouseover', (e) => { const g = e.target.closest('.tk-n'); if (!g) return; hl(g.dataset.id); showTip(tipHtml(byId[g.dataset.id]), e); });
  svg.addEventListener('mousemove', (e) => { const g = e.target.closest('.tk-n'); if (g) showTip(tipHtml(byId[g.dataset.id]), e); });
  svg.addEventListener('mouseout', (e) => { if (!e.relatedTarget?.closest?.('.tk-n')) { hl(svg.dataset.sel || null); tip.hidden = true; } });
  const go = (id) => { location.hash = `#/themenkarte/${id}`; };
  // deselect: chip «× Auswahl aufheben», a click on an empty spot of the map (not after dragging), or Escape
  let p0 = null; svg.addEventListener('pointerdown', (e) => { p0 = [e.clientX, e.clientY]; });
  const off = () => { if (svg.dataset.sel) location.hash = '#/themenkarte'; };
  svg.addEventListener('click', (e) => { const g = e.target.closest('.tk-n'); if (g) { go(g.dataset.id); return; }
    if (p0 && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) < 5) off(); });
  $('.tk-sel', b).addEventListener('click', (e) => { if (e.target.closest('button')) off(); });
  if (!TK._esc) { TK._esc = 1; document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && location.hash.startsWith('#/themenkarte/') && !document.querySelector('.sp')) location.hash = '#/themenkarte'; }); }
  svg.addEventListener('keydown', (e) => { const g = e.target.closest('.tk-n'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(g.dataset.id); } });
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const match = () => { const v = fold(q.value.trim()); svg.classList.toggle('srch', !!v); const hits = [];
    svg.querySelectorAll('.tk-n').forEach((g) => { const n = byId[g.dataset.id], ok = v && fold(n.l).includes(v); g.classList.toggle('hit', !!ok); if (ok) hits.push(n); });
    return hits; };
  q.addEventListener('input', match);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const h = match().sort((a, c) => c.n - a.n); if (h[0]) go(h[0].id); } });
  TK._hl = hl; TK._svg = svg;
}
// selection bar (sticky): what is selected on this page and how to remove it – topic and FH (profile), each with ×
function tkState() {
  gsSet({ th: TK?._selN?.id || '' }, { silent: true });
  const el = document.getElementById('tk-state'); if (!el) return;
  const n = TK?._selN, f = TK?._fh, fk = f ? (orgById(`org:${f}`)?.kurz || f) : '';
  el.innerHTML = `<span class="tks-lab">Auswahl</span>
    ${n ? `<span class="tk-chip t"><small>${n.e === 'F' ? 'Themenfeld' : 'Thema'}</small><b>${esc(n.l)}</b><button type="button" data-x="t" aria-label="Thema abwählen" title="Thema abwählen">×</button></span>` : '<span class="tk-chip off">kein Thema – Klick auf einen Punkt der Karte</span>'}
    ${f ? `<span class="tk-chip h">${signetImg(`org:${f}`, 16) || ''}<small>Hochschule im Profil</small><b>${esc(fk)}</b><button type="button" data-x="f" aria-label="Hochschule abwählen" title="Hochschule abwählen">×</button></span>` : '<span class="tk-chip off">keine Hochschule im Profil</span>'}
    ${n || f ? tkReset([n, f].filter(Boolean).length, 'Thema und Hochschule abwählen') : ''}`;
  el.onclick = (e) => { const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x;
    if (x === 'f' || x === 'all') TK._fhSet?.('');
    if ((x === 't' || x === 'all') && location.hash !== '#/themenkarte') location.hash = '#/themenkarte'; };
}
function tkSelect(id) { if (!TK?._svg) return; TK._svg.dataset.sel = id || '';
  const ch = TK._svg.closest('.card, section, div')?.parentElement?.querySelector('.tk-sel') || document.querySelector('.tk-sel'), n = id && TK.nodes.find((x) => x.id === id);
  if (ch) { ch.hidden = !n; ch.innerHTML = n ? `<span>${n.e === 'F' ? 'Themenfeld' : 'Thema'}: <b>${esc(n.l)}</b></span><button type="button" title="Auswahl aufheben (auch: Klick auf eine leere Stelle der Karte oder Esc)">× Auswahl aufheben</button>` : ''; }
  TK._svg.classList.toggle('has-sel', !!n); TK._svg.querySelectorAll('.tk-n').forEach((g) => g.classList.toggle('sel', g.dataset.id === id)); TK._hl(id); }

async function tkDetail(id, byId) {
  const box = $('#tk-d'); box.innerHTML = '<p class="muted" style="padding:20px">Lädt …</p>';
  await partIdx();
  const d = TKD[id] ??= await fetch(`data/themen/t/${id}.json`).then((r) => r.json());
  const Y = d.jahre, typ = d.typ || {}, chf = d.chf_y.reduce((a, v) => a + v, 0), feld = d.f && byId[d.f];
  const sdg = (d.sdg || []).map((s) => `<span class="tk-sdg" title="Ziel ${s} für nachhaltige Entwicklung der UNO">SDG ${s}</span>`).join('');
  const kpi = (v, l, s = '') => `<div class="tk-k"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const HI = { trend: '↗', fh: '◎', neu: '✦', einheit: '⇄', nachbar: '⋈', geld: '¤' };
  box.innerHTML = `<section class="tk-head"><div><p class="eyebrow">${d.e === 'F' ? 'Themenfeld' : `Thema${feld ? ` · <a href="#/themenkarte/${feld.id}">${esc(feld.l)}</a>` : ''}`} · <span data-tip="${esc(`<b>Themenindex ${fmt(d.ix, 2)} %</b><br>Anteil des Themas je Art, gewichtet 60 % Forschung, 40 % Lehre und Weiterbildung:${[['Projekte', 40], ['Publikationen', 20], ['Abschlussarbeiten', 10], ['Studiengänge', 15], ['Weiterbildung', 15]].map(([l, g], i) => `<br>${l} <b>${fmt(d.ixt[i], 2)} %</b> · Gewicht ${g} %`).join('')}<br><span class=tmuted>2021–26; Studiengänge und Weiterbildung laut heutigem Angebot. Projekte aus ARAMIS, SNF und EU zählen dreifach, von Stiftungen geförderte doppelt. K-THM-05</span>`)}">Rang ${d.rang[0]} von ${d.rang[1]} nach Themenindex ⓘ</span></p>
      <h2>${esc(d.l)}</h2>${tkAbout(d, byId, feld)}<p class="tk-lang">${['fr', 'it', 'en'].map((k) => d.lang?.[k] ? `<span>${k.toUpperCase()} ${esc(d.lang[k])}</span>` : '').join('')}${sdg}</p></div>
      <div class="tk-ks">${kpi(fmt(typ.Projekt || 0), 'Projekte')}${kpi(fmt(typ.Publikation || 0), 'Publikationen')}${kpi(fmt(typ.Abschlussarbeit || 0), 'Abschlussarbeiten')}${kpi(fmt(tkAngN(d)[0]), 'Studiengänge', 'heutiges Angebot')}${kpi(fmt(tkAngN(d)[1]), 'Weiterbildungen', 'MAS, DAS, CAS, Kurse')}
      ${kpi(d.m == null ? '–' : `${d.m >= 0 ? '+' : '−'}${fmt(Math.abs(d.m) * 100)} %`, 'Trend', `Anteil ${tkTP()} · je Objektart`)}${kpi(chf ? `${fmt(chf / 1e6, chf >= 1e8 ? 0 : 1)} Mio.` : '–', 'CHF bewilligt', 'nur Projekte mit Betrag')}</div></section>
    ${tkRel(d, byId, feld)}
    ${d.hints?.length ? `<section class="tk-hints"><h3>Auffälligkeiten</h3><ul>${d.hints.map(([k, t]) => `<li class="h-${k}"><i>${HI[k] || '•'}</i><span>${esc(t)}</span></li>`).join('')}</ul></section>` : ''}
    <div class="grid2" id="tk-r1"></div><div class="grid2" id="tk-r2"></div><div class="grid2 tk-one" id="tk-r3"></div><div class="grid2 tk-one" id="tk-r3b"></div><div class="grid2 tk-one" id="tk-r3c"></div><div class="grid2" id="tk-r4"></div>`;
  const srcl = 'Ontologie (ADR-014), Zuordnung mit Konfidenz ≥ 0.7, je Objekt einmal gezählt';
  // ① activity per year by source
  card($('#tk-r1'), { title: 'Aktivität seit 2000', sub: 'Projekte je Startjahr nach Quelle, Publikationen und studentische Abschlussarbeiten je Jahr', kz: ['K-THM-01'], src: ['aramis'], srcline: srcl,
    draw: (b) => tkYears(b, d), table: () => tableHtml(['Jahr', ...PKSRC5.map((s) => s[0]), 'Publikationen', 'Abschlussarbeiten'], Y.map((y, i) => [String(y), ...PKSRC5.map((s) => d.y_src[s[0]]?.[i] || 0), d.y_typ.Publikation?.[i] || 0, d.y_typ.Abschlussarbeit?.[i] || 0])) });
  // ② share of all FH projects
  card($('#tk-r1'), { title: 'Anteil an der Tätigkeit der FH', sub: 'Projekte, Publikationen und Abschlussarbeiten, je Objektart; gleitender Dreijahresschnitt – wächst das Thema schneller als die FH insgesamt?', kz: ['K-THM-02'], src: ['aramis'], srcline: srcl,
    draw: (b) => tkShare(b, d), table: () => tableHtml(['Jahr', 'Anteil % (je Objektart)', 'Anteil % nur Projekte'], Y.map((y, i) => [String(y), fmt(100 * (d.share_w || d.share)[i], 2), fmt(100 * d.share[i], 2)])) });
  // ③ FH presence and specialisation
  card($('#tk-r2'), { title: 'Fachhochschulen im Thema', sub: 'Projekte, Publikationen und Abschlussarbeiten je Zeitraum; rechts die Spezialisierung 2022–2026 (1 = gleich viel Gewicht wie bei den anderen FH, mit Lehre und Weiterbildung)', kz: ['K-THM-03'], src: ['aramis'], srcline: srcl,
    draw: (b) => tkFh(b, d), table: () => tableHtml(['FH', ...d.per, 'Spezialisierung'], d.fhs.map((f) => [f.k, ...f.per, f.lq == null ? '–' : fmt(f.lq, 2)])) });
  // ④ funders by period
  card($('#tk-r2'), { title: 'Wer finanziert das Thema?', sub: 'Anteil der Projekte je Geldgeber-Klasse und Zeitraum', kz: ['K-THM-04'], src: ['aramis'], srcline: srcl,
    draw: (b) => tkFund(b, d), table: () => tableHtml(['Geldgeber', ...d.per], Object.entries(d.fund).map(([k, v]) => [k, ...v])) });
  // ④b sub-level: Schwerpunkte of a topic
  if (d.e === 'T' && d.sub?.length) { const r = document.createElement('div'); r.className = 'grid2 tk-one'; $('#tk-r3').before(r);
    card(r, { title: 'Schwerpunkte im Thema', sub: `Teilthemen nach Aktivität: wer sie trägt, woraus sie bestehen, wie sie sich entwickeln. Farbe = Trend innerhalb des Themas (Anteil ${tkTP()}, je Objektart). Klick öffnet Details.`, kz: ['K-THM-01', 'K-THM-02'], src: ['aramis'], srcline: `${srcl}; Schwerpunkt nur, wenn das Objekt zum Thema gehört und ein Begriff im Titel oder zweimal im Text steht`,
      draw: (b) => tkSub(b, d), table: () => tableHtml(['Schwerpunkt', 'Objekte', ...d.per, 'Trend %'], d.sub.map((x) => [x[1], x[2], ...x[3], x[4] == null ? '–' : fmt(x[4] * 100)])) }); }
  // ⑤ units
  card($('#tk-r3'), { title: 'Departemente und Institute', sub: 'Wo das Thema bearbeitet wird; markiert: ausserhalb des erwarteten Fachbereichs', kz: ['K-THM-01'], src: ['fh-organisation'], srcline: srcl,
    draw: (b) => tkUnits(b, d), table: () => tableHtml(['Einheit', 'FH', 'Objekte'], [...d.deps, ...d.insts].map((u) => [u.name || u.id, orgById(`org:${u.fh}`)?.kurz || u.fh, u.n])) });
  // ⑥ neighbours and partners (or the topics of a field)
  card($('#tk-r3b'), d.e === 'F'
    ? { title: 'Partner im Themenfeld', sub: 'Häufigste Partner aus Wirtschaft und Gesellschaft; die Themen des Feldes stehen oben', kz: ['K-THM-01'], src: ['aramis'], srcline: srcl, draw: (b) => tkNb(b, d, byId) }
    : { title: 'Nachbarthemen und Partner', sub: 'Themen, die oft gemeinsam vorkommen; Verbindungen, die seit 2020 stark wachsen; Partner aus Wirtschaft und Gesellschaft', kz: ['K-THM-01'], src: ['aramis'], srcline: srcl, draw: (b) => tkNb(b, d, byId) });
  // ⑥b study programmes and continuing education in the topic (UC-ST-01)
  if (d.ang?.total) card($('#tk-r3c'), { title: 'Studium und Weiterbildung im Thema', sub: `${fmt(d.ang.total)} Studiengänge, Weiterbildungen und Kurse an Fachhochschulen, die das Thema behandeln (aktueller Katalog)`, kz: ['K-ANG-02'], src: ['studyprogrammes', 'sdbb-weiterbildung'],
    srcline: 'Quellen: studyprogrammes.ch (swissuniversities), berufsberatung.ch (SDBB) · Themen: Ontologie (ADR-014)', draw: (b) => tkAng(b, d),
    table: () => tableHtml(['Angebot', 'Stufe', 'FH', 'Departement', 'Ort'], d.ang.list.map((z) => [z[0], z[1], anKurz(z[2]), z[3] || '', z[6] || ''])) });
  // ⑦ items
  const r4 = $('#tk-r4'); r4.classList.add('tk-one');
  card(r4, { title: 'Projekte und Publikationen', sub: 'Klick auf ein Projekt oder eine Publikation öffnet die Details', kz: ['K-THM-01'], src: ['aramis'], srcline: srcl, draw: (b) => tkItems(b, d) });
  setTimeout(() => { if (box.isConnected) tkTopicPanel(d, byId); }, 0); // after the hashchange has closed the old panels
}

// up to n offers, taken in turn from each level (Bachelor, Master, MAS, …) so the short list shows the range
function tkAngMix(L, n) {
  const by = {}; L.forEach((z) => (by[z[1]] ??= []).push(z));
  const ks = AN_ST.map((x) => x[0]).filter((k) => by[k]), out = [];
  for (let i = 0; out.length < n && ks.some((k) => by[k][i]); i++) ks.forEach((k) => { if (by[k][i] && out.length < n) out.push(by[k][i]); });
  const ord = Object.fromEntries(AN_ST.map(([k], i) => [k, i]));
  return out.sort((x, y) => ord[x[1]] - ord[y[1]]);
}
// context panel of the selected topic (UC-FO-02, M-11): stays open at level 1 while the user works on the page below;
// clicks there (a cell of «Fachhochschulen im Thema», an offer, a project) open at level 2 under it
// offers in the topic: [degree programmes, continuing education]
const tkAngN = (d) => { const n = d.ang?.n || {}, g = ['Bachelor', 'Master', 'Lehrdiplom', 'Doktorat'].reduce((a, k) => a + (n[k] || 0), 0); return [g, (d.ang?.total || 0) - g]; };
function tkTopicPanel(d, byId, side) {
  if (!side) spClick = null; const dr = side || drawer(1), body = $('.dbody', dr), lv = +dr.dataset.l + 1; if (!side) dr._ctx = `thema:${d.id}`;
  const typ = d.typ || {}, chf = d.chf_y.reduce((a, v) => a + v, 0), feld = d.f && byId[d.f];
  const fhs = d.fhs.slice().sort((a, c) => c.n - a.n).slice(0, 6), fmx = Math.max(1, ...fhs.map((f) => f.n));
  const fund = Object.entries(d.fund || {}).map(([k, v]) => [k, v.reduce((a, x) => a + x, 0)]).filter((x) => x[1]).sort((a, c) => c[1] - a[1]).slice(0, 5), gmx = Math.max(1, ...fund.map((x) => x[1]));
  const sub = (d.sub || []).slice(0, 6), kids = (d.kinder || []).map((k) => byId[k]).filter(Boolean).sort((a, c) => c.n - a.n).slice(0, 8);
  const sp = d.share || [], smx = Math.max(1e-9, ...sp);
  const sec = [['tk-r1', 'Aktivität seit 2000'], ['tk-r2', 'Fachhochschulen im Thema'], ['tk-r3', 'Departemente und Institute'], ['tk-r3c', 'Studium und Weiterbildung'], ['tk-r4', 'Projekte und Publikationen']].filter(([id]) => !side && document.getElementById(id)?.children.length);
  body.innerHTML = `<p class="eyebrow">${d.e === 'F' ? 'Themenfeld' : `Thema${feld ? ` <span>· <a href="#/themenkarte/${esc(feld.id)}">${esc(feld.l)}</a></span>` : ''}`}</p><h2 id="drawer-h">${esc(d.l)}</h2>
    <p class="pmeta"><span class="pm-c">Rang ${d.rang[0]} von ${d.rang[1]}</span>${d.m != null ? `<span class="pm-c ${d.m > 0.2 ? 'on' : ''}">Trend ${d.m >= 0 ? '+' : '−'}${fmt(Math.abs(d.m) * 100)} %</span>` : ''}</p>
    <div class="pd-k"><span><b>${fmt(typ.Projekt || 0)}</b>Projekte</span><span><b>${fmt(typ.Publikation || 0)}</b>Publikationen</span><span><b>${fmt(typ.Abschlussarbeit || 0)}</b>Abschlussarbeiten</span><span><b>${fmt(tkAngN(d)[0])}</b>Studiengänge</span><span><b>${fmt(tkAngN(d)[1])}</b>Weiterbildungen</span><span><b>${chf ? `${fmt(chf / 1e6, chf >= 1e8 ? 0 : 1)} Mio.` : '–'}</b>CHF bewilligt</span></div>
    ${side ? `<p class="pd-go sp-keep" style="margin:8px 0 0"><a class="pd-prof sp-go" href="#/themenkarte/${esc(d.id)}">Themenseite öffnen →</a></p>` : `<p class="sp-keep tkp-ctx">Diese Seite zeigt das Thema <b>${esc(d.l)}</b>. Was Sie darunter anklicken, öffnet sich unter diesem Fenster.</p>`}
    <h3 class="an-h3">Anteil an der Tätigkeit der FH</h3><p class="small muted" style="margin:-2px 0 4px">je Objektart, gleitender Dreijahresschnitt – wächst das Thema schneller als die Forschung insgesamt?</p>
    <div class="tkp-share">${sp.length ? '' : '<p class="small muted">Keine Zeitreihe.</p>'}</div>
    <h3 class="an-h3">Fachhochschulen im Thema</h3><p class="small muted" style="margin:-2px 0 4px">Objekte je Zeitraum (hell bis dunkel) und Spezialisierung 2022–2026 (Punkt rechts der Linie = mehr Gewicht als bei den anderen; grau = kein belegter Unterschied)</p>
    <div class="tkp-fh"></div>
    ${fund.length ? `<h3 class="an-h3">Geldgeber (Projekte)</h3><div class="an-pb">${fund.map(([k, v]) => `<button type="button" class="tk-tip-sp sp-row" data-fund="${esc(k)}"><span>${esc(k)}</span><i><b style="width:${(100 * v / gmx).toFixed(0)}%;background:#2f7a6e"></b></i><em>${fmt(v)}</em></button>`).join('')}</div>` : ''}
    ${d.partners?.length ? `<h3 class="an-h3">Häufigste Partner</h3><div class="tkq-chips">${d.partners.slice(0, 8).map(([n, k]) => partChip(n, ` <i>${fmt(k)}</i>`)).join('')}</div>` : ''}
    ${sub.length ? `<h3 class="an-h3">${d.sub_typ === 'Thema' ? 'Themen' : 'Schwerpunkte'}</h3><div class="tkq-chips">${sub.map((x) => tkSubChip(x, byId)).join('')}</div>` : ''}
    ${kids.length && d.sub_typ !== 'Thema' ? `<h3 class="an-h3">Themen im Feld</h3><div class="tkq-chips">${kids.map((k) => `<a href="#/themenkarte/${esc(k.id)}">${esc(k.l)} <i>${fmt(k.n)}</i></a>`).join('')}</div>` : ''}
    ${d.ang?.total ? `<h3 class="an-h3">Studium und Weiterbildung im Thema</h3><p class="small muted" style="margin:-2px 0 4px">${fmt(d.ang.total)} Angebote an Fachhochschulen (aktueller Katalog)</p><div class="tkp-ang"></div>` : ''}
    ${sec.length ? `<h3 class="an-h3">Auf dieser Seite</h3><p class="tkp-nav">${sec.map(([id, l]) => `<button type="button" data-go="${id}">${esc(l)} ↓</button>`).join('')}</p>` : ''}
    <p class="srcline">Ontologie (ADR-014), Zuordnung mit Konfidenz ≥ 0.7; Quellen: ARAMIS, SNF, CORDIS, Websites und Repositorien der FH, Studienangebote.</p>`;
  if (sp.length) tkShare(body.querySelector('.tkp-share'), d);
  tkFhMini(body.querySelector('.tkp-fh'), d, dr);
  body.querySelectorAll('[data-fund]').forEach((b) => (b.onclick = () => tkSrcOpen(d, null, b, lv, b.dataset.fund)));
  tkSubWire(body, d);
  if (d.ang?.total) tkAngMini(body.querySelector('.tkp-ang'), d);  // same chart as the page card
  body.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => document.getElementById(b.dataset.go)?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
}
// ---------- inside a side card every component opens its own side card, never the page (M-11, UC-FO-02); the page itself is
// reached only over the pill «… öffnen →» (class sp-go) or Cmd/Ctrl-click
async function topicDrawer(id, from) {
  const d = drawer(), body = $('.dbody', d), key = d._key = `thema:${id}`; d._from = from; d._partner = null; tip.hidden = true;
  body.innerHTML = '<p class="eyebrow">Thema</p><p class="muted small">Lädt …</p>'; d.hidden = false;
  TK ??= await fetch('data/themen/index.json').then((r) => r.json()); await partIdx();
  const t = TKD[id] ??= await fetch(`data/themen/t/${id}.json`).then((r) => (r.ok ? r.json() : undefined)).catch(() => undefined);
  if (!d.isConnected || d._key !== key || $('.eyebrow', body)?.nextElementSibling?.textContent !== 'Lädt …') return; // another card took this place
  if (!t) { body.innerHTML = '<p class="eyebrow">Thema</p><p class="muted">Keine Angaben in den Daten.</p>'; return; }
  tkTopicPanel(t, Object.fromEntries(TK.nodes.map((n) => [n.id, n])), d);
}
const tkSubChip = (x, byId) => (byId[x[0]] ? `<a href="#/themenkarte/${esc(x[0])}">${esc(x[1])} <i>${fmt(x[2])}</i></a>` : `<button type="button" data-sub="${esc(x[0])}">${esc(x[1])} <i>${fmt(x[2])}</i></button>`);
const tkSubWire = (body, d) => body.querySelectorAll('[data-sub]').forEach((b) => (b.onclick = () => { const x = (d.sub || []).find((y) => y[0] === b.dataset.sub); if (!x) return; if (/^(ko|kompass)-/.test(x[0])) topicDrawer(x[0], b); else subDrawer(d, x, b); }));
// Schwerpunkt of a topic: the detail of the page row «Schwerpunkte im Thema» as a side card
function subDrawer(d, x, from) {
  const dr = drawer(), body = $('.dbody', dr), p = x[5] || {}, m = p.mix || [0, 0, 0], tot = d.n || 1; dr._from = from; dr._partner = null; tip.hidden = true;
  const MIX = [['Projekte', '#3d7bbf'], ['Publikationen', '#2f8a57'], ['Abschlussarbeiten', '#c9a227']], fk = (f) => orgById(`org:${f}`)?.kurz || f.toUpperCase();
  const mx = (L, k) => Math.max(1, ...L.map((z) => z[k])), fh = p.fh || [], un = p.units || [], fu = p.fund || [], nw = p.new || [], pm = Math.max(1, ...x[3]);
  body.innerHTML = `<p class="eyebrow">Schwerpunkt <span>· <a href="#/themenkarte/${esc(d.id)}">${esc(d.l)}</a></span></p><h2 id="drawer-h">${esc(x[1])}</h2>
    <div class="pd-k sp-keep"><span><b>${fmt(x[2])}</b>Objekte</span><span><b>${fmt(100 * x[2] / tot)} %</b>des Themas</span><span><b>${x[4] == null ? '–' : `${x[4] >= 0 ? '+' : '−'}${fmt(Math.abs(x[4]) * 100)} %`}</b>Trend im Thema</span>${p.chf?.[0] ? `<span><b>${chfR(p.chf[0]).replace('CHF ', '')}</b>CHF bewilligt</span>` : ''}</div>
    <h3 class="an-h3">Woraus er besteht</h3><span class="tk-tip-bar" style="height:10px">${MIX.map(([, c], i) => (m[i] ? `<i style="flex:${m[i]};background:${c}"></i>` : '')).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0">${MIX.map(([l, c], i) => (m[i] ? `<span><i style="background:${c}"></i>${l} <b>${fmt(m[i])}</b></span>` : '')).join('')}</div>
    <h3 class="an-h3">Verlauf</h3><div class="sub-tl">${x[3].map((v, i) => `<span data-tip="${esc(`${d.per[i]}: ${fmt(v)} Objekte`)}"><i style="height:${(100 * v / pm).toFixed(0)}%"></i><small>${esc((d.per[i].match(/\d{4}/g) || []).map((y) => y.slice(2)).join('–'))}</small></span>`).join('')}</div>
    ${fh.length ? `<h3 class="an-h3">Hochschulen</h3><div class="an-pb">${fh.map((f) => `<a class="tk-tip-sp sp-row" href="#/org/${esc(f[0])}"><span>${signetImg(`org:${f[0]}`, 28) || ''} ${esc(fk(f[0]))}${f[2] ? ` <small style="color:${tkLqCol(f[2])}">${fmt(f[2], 1)}×</small>` : ''}</span><i><b style="width:${(100 * f[1] / mx(fh, 1)).toFixed(0)}%"></b></i><em>${fmt(f[1])}</em></a>`).join('')}</div><p class="small muted" style="margin:2px 0 0">× = Gewicht im Vergleich mit den anderen Fachhochschulen, 2022–2026</p>` : ''}
    ${un.length ? `<h3 class="an-h3">Institute</h3><div class="an-pb">${un.map((u) => `<div class="tk-tip-sp" data-uf="${esc(u[2])}"><span>${signetImg(`org:${u[2]}`, 28) || ''} <button type="button" class="pv-u" data-lv="auto" data-v="${esc(u[1] || u[0])}" aria-label="${esc(u[1] || u[0])}">${esc(uKurz1(u[1] || u[0]))}</button></span><i><b style="width:${(100 * u[3] / mx(un, 3)).toFixed(0)}%;background:#2f8a57"></b></i><em>${fmt(u[3])}</em></div>`).join('')}</div>` : ''}
    ${fu.length ? `<h3 class="an-h3">Geldgeber (Projekte)</h3><div class="an-pb">${fu.map(([k, v]) => `<div class="tk-tip-sp"><span>${esc(k)}</span><i><b style="width:${(100 * v / mx(fu, 1)).toFixed(0)}%;background:#2f7a6e"></b></i><em>${fmt(v)}</em></div>`).join('')}</div>` : ''}
    ${nw.length ? `<h3 class="an-h3">Neueste Projekte</h3><ul class="tkc-ex">${nw.map((z, i) => `<li><button type="button" class="tkc-exb" data-x="${i}">${esc(z[0])}</button> <span class="small muted">${z[1] || ''} · ${esc(fk(z[6]))}${z[7] ? ` · ${chfR(z[7])}` : ''}</span></li>`).join('')}</ul>` : ''}
    <p class="srcline">Ontologie (ADR-014): Ein Objekt zählt zum Schwerpunkt, wenn es zum Thema gehört und ein Begriff im Titel oder zweimal im Text steht. Quellen: ARAMIS, SNF, CORDIS, Websites und Repositorien der FH.</p>`;
  body.querySelectorAll('.tkc-exb').forEach((b) => (b.onclick = () => { const z = nw[+b.dataset.x]; if (z[5]) openPersonProject(z, z[6], b.closest('li')); else if (z[3]) window.open(z[3], '_blank', 'noopener'); }));
}
// offers of a topic or field, narrowed by stage and FH (buttons switch the filter in the same card)
async function anThOpen(id, f0, from) {
  const d = drawer(), body = $('.dbody', d), F = { st: '', fh: '', n: 150, ...f0 }, key = d._key = `ang:${id}`; d._from = from; d._partner = null; tip.hidden = true;
  body.innerHTML = '<p class="muted small">Lädt …</p>'; const D = await anLoad(); if (!d.isConnected || d._key !== key) return;
  const fbk = id.startsWith('fb:') ? id.slice(3) : '', name = fbk ? fbLabel(fbk) : id ? D.themen[id]?.[0] || D.themenfelder[id] || id : '', all = D.rows.map((r, i) => [r, i]).filter(([r]) => !!r.uh === !!F.uh && (fbk ? r.fb === fbk : !id || r.th.includes(id) || r.felder.includes(id))), ord = Object.fromEntries(AN_ST.map(([k], i) => [k, i]));
  all.sort((a, b) => (ord[a[0].stufe] ?? 99) - (ord[b[0].stufe] ?? 99) || a[0].titel.localeCompare(b[0].titel, 'de'));
  const draw = () => { const L = all.filter(([r]) => (!F.st || r.stufe === F.st) && (!F.fh || r.org === F.fh));
    const cSt = AN_ST.map(([k, c]) => [k, c, all.filter(([r]) => r.stufe === k && (!F.fh || r.org === F.fh)).length]).filter((x) => x[2] || x[0] === F.st), cF = {}; all.forEach(([r]) => { if (!F.st || r.stufe === F.st) cF[r.org] = (cF[r.org] || 0) + 1; }); if (F.fh) cF[F.fh] ??= 0;
    body.innerHTML = `<p class="eyebrow">Studienangebot · ${fbk ? 'im Fachbereich' : id ? 'im Thema' : 'nach Stufe'}</p><h2 id="drawer-h">${esc([F.fh && anKurz(F.fh), F.st, name].filter(Boolean).join(' · ') || (F.uh ? 'Universitäre Hochschulen' : 'Fachhochschulen'))}</h2>
      <div class="pd-k sp-keep"><span><b>${fmt(L.length)}</b>${F.st || F.fh ? `von ${fmt(F.fh && F.st ? all.filter(([r]) => r.org === F.fh).length : all.length)} Angeboten${F.fh && F.st ? ` der ${esc(anKurz(F.fh))}` : ''}` : 'Angebote'}</span>${F.apply && !fbk && !F.uh ? '<button type="button" class="pd-prof an-flt">In der Liste filtern ↓</button>' : F.uh ? '' : `<a class="pd-prof sp-go" href="#/angebote/${esc(F.fh || '-')}${id ? `/${esc(id)}` : ''}">Im Katalog öffnen →</a>`}</div>
      <h3 class="an-h3">Stufe</h3><div class="tkq-f">${cSt.map(([k, c, n]) => `<button type="button" data-st="${esc(k)}" aria-pressed="${F.st === k}"><i class="tk-dot" style="background:${c}"></i>${esc(k)}<em>${fmt(n)}</em></button>`).join('')}</div>
      <h3 class="an-h3">Hochschulen</h3><div class="tkq-f">${Object.entries(cF).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<button type="button" data-f="${esc(k)}" aria-pressed="${F.fh === k}" title="${esc(anKurz(k))}: ${fmt(n)}">${signetImg(`org:${k}`, 30) || esc(anKurz(k))}<em>${fmt(n)}</em></button>`).join('')}</div>
      <h3 class="an-h3">Angebote (${fmt(L.length)})</h3><ul class="an-pl">${L.slice(0, F.n).map(([r, i]) => `${anLi(D, r, i)}`).join('')}</ul>${L.length > F.n ? `<button type="button" class="btn an-more">weitere zeigen (${fmt(L.length - F.n)} übrig)</button>` : ''}
      <p class="srcline">Quelle: studyprogrammes.ch (swissuniversities) und berufsberatung.ch (SDBB); Zuordnung zu Themen über die Ontologie (ADR-014).</p>`;
    body.querySelectorAll('.tkq-f button').forEach((b) => (b.onclick = () => { const k = b.dataset.st ? 'st' : 'fh', v = b.dataset.st || b.dataset.f; F[k] = F[k] === v ? '' : v; F.n = 150; draw(); }));
    { const m = $('.an-more', body), g = $('.an-flt', body); if (m) m.onclick = () => { F.n += 300; draw(); }; if (g) g.onclick = () => F.apply({ org: F.fh, stufe: F.st, grp: '', feld: D.themenfelder[id] ? id : '', th: D.themen[id] ? id : '' }); }
    body.querySelectorAll('.an-pl li[data-i]').forEach((li) => { const go = () => { body.querySelectorAll('.an-pl li.sel').forEach((y) => y.classList.remove('sel')); li.classList.add('sel'); anOpen(D, D.rows[+li.dataset.i], li); }; li.onclick = go; li.onkeydown = (e) => { if (e.key === 'Enter') go(); }; }); };
  draw();
}
// Fachbereich: the card of the Fachbereiche page when it exists, else the same facts from the hover card plus all FH
function fbDrawer(id, from) {
  const t = META.themen.find((x) => x.id === id), d = drawer(), body = $('.dbody', d); d._from = from; d._partner = null; tip.hidden = true;
  if (FBP[id]) body.innerHTML = FBP[id];
  else { const s = series({ thema: id }), i = s.reduce((a, v, k) => (v > 0 ? k : a), 0), fh = currentOrgs().map((o) => [o, series({ org: o.id, thema: id })[i] || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]), mx = fh[0]?.[1] || 1;
    body.innerHTML = `<p class="eyebrow">Fachbereich</p><div class="pd-h">${fbIcon(id, 26)}<h2 id="drawer-h">${esc(t.label)}</h2></div>
      <p class="pd-go sp-keep" style="margin:8px 0 0"><a class="pd-prof sp-go" href="#/thema/${esc(id)}">Fachbereich-Seite öffnen →</a></p>
      <h3 class="an-h3">Studierende</h3>${hvFb(id).replace(/<div class="tv-h">[\s\S]*?<\/div><\/div>/, '').replace(/<div class="tv-t">Grösste Hochschulen[\s\S]*$/, '</div>').replace('class="ttv hv"', 'class="ttv sp-ttv"')}
      <h3 class="an-h3">Hochschulen <span class="sp-n">${fh.length}</span></h3><div class="an-pb">${fh.map(([o, v]) => `<a class="tk-tip-sp sp-row" href="#/org/${short(o.id)}"><span>${signetImg(o.id, 28) || ''} ${esc(o.kurz)}</span><i><b style="width:${(100 * v / mx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></a>`).join('')}</div>
      <p class="srcline">${STU_SRC} · Grundstudium (Bachelor, Master, Diplom)</p>`; }
  d.hidden = false;
  anLoad().then((D) => { const sl = body.querySelector('.srcline'); if (sl && !body.querySelector('.fb-ang')) sl.insertAdjacentHTML('beforebegin', `<div class="fb-ang"><h3 class="an-h3">Angebot</h3>${anFbBlock(D, id)}</div>`); });
}
// which side card belongs to an in-app address; false = none (then the link works as usual)
function spOpen(href, from) {
  const [p, a, b] = href.replace(/^#\//, '').split('?')[0].split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  if (p === 'themenkarte' && a) { topicDrawer(a, from); return true; }
  if (p === 'thema' && META.themen.some((t) => t.id === a)) { fbDrawer(a, from); return true; }
  if (p === 'org' && a && !b && orgById(`org:${a}`)) { fhDrawer(`org:${a}`, from); return true; }
  if (p === 'partner' && a) { const c = spClick; partIdx().then(() => { spClick = c; const o = PART?.orgs?.find((x) => x.id === a); if (o) paDrawer(o, PART.projekte, from); else location.hash = href; }); return true; }
  if (p === 'angebote' && b?.startsWith('fb:')) { const c = spClick; anLoad().then((D) => { spClick = c; anFbOpen(D, b.slice(3), () => { location.hash = href; }, from); }); return true; }
  if (p === 'angebote' && b) { anThOpen(b, { fh: a === '-' ? '' : a }, from); return true; }
  if (p === 'angebote' && a && a !== '-') { const c = spClick; anLoad().then((D) => { spClick = c; anOrgOpen(D, a, () => { location.hash = href; }, from); }); return true; }
  return false;
}
document.addEventListener('click', (e) => { const a = e.target.closest?.('.sp a[href^="#/"]'); if (!a || e.defaultPrevented || a.classList.contains('sp-go') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  if (spOpen(a.getAttribute('href'), a)) e.preventDefault(); });
// compact «Fachhochschulen im Thema» for the topic panel: logo, one small cell per period, specialisation;
// hover on a cell = the same breakdown as on the page, click = cell panel under the topic panel (level 2)
function tkFhMini(b, d, dr) {
  if (!b) return;
  const F = d.fhs.filter((f) => f.n >= 3).slice(0, 10), mx = Math.max(1, ...F.flatMap((f) => f.per)), byF = Object.fromEntries(d.fhs.map((f) => [f.f, f]));
  const shade = (v) => (v ? `rgba(31,95,168,${(0.1 + 0.85 * Math.sqrt(v / mx)).toFixed(2)})` : '#f1f3f6');
  const lq = (q, un) => (q == null ? '<span></span>' : `<span class="tk-lq tkm-lq" data-tip="Spezialisierung ${fmt(q, 1)}×${un ? '<br>kein belegter Unterschied zu den anderen' : ''}"><i style="left:${(100 / 3).toFixed(1)}%"></i><em style="left:${Math.min(100, 100 * q / 3).toFixed(1)}%;background:${un ? '#8b97a1' : q >= 1.2 ? '#c4521c' : q <= 0.8 ? '#3d6fb0' : '#8b97a1'}"></em></span>`);
  b.innerHTML = `<div class="tkm" style="--np:${d.per.length}"><div class="tkm-h"><span></span>${d.per.map((p) => { const y = p.match(/\d{4}/g) || []; return `<span>${y.map((v) => v.slice(2)).join('–')}</span>`; }).join('')}<span>Spez.</span></div>
    ${F.map((f) => `<div class="tkm-r"><a href="#/org/${f.f}" class="tkm-n">${signetImg(`org:${f.f}`, 28) || ''}<span>${esc(f.k)}</span></a>${f.per.map((v, i) => `<i class="tk-cell" data-f="${f.f}" data-p="${i}" style="background:${shade(v)}"></i>`).join('')}${lq(f.lq ?? f.spec ?? null, f.lu)}</div>`).join('')}</div>`;
  b.addEventListener('mousemove', (e) => { const c = e.target.closest('.tk-cell'); if (!c) { tip.hidden = true; return; } const f = byF[c.dataset.f], i = +c.dataset.p; if (!f?.per[i]) { tip.hidden = true; return; } showTip(tkCellTip(d, f, i), e); });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
  b.addEventListener('click', (e) => { const c = e.target.closest('.tk-cell'); if (!c) return; const f = byF[c.dataset.f], i = +c.dataset.p; if (!f?.per[i]) return;
    tip.hidden = true; b.querySelectorAll('.tk-cell.sel').forEach((x) => x.classList.remove('sel')); c.classList.add('sel'); tkCellOpen(d, f, i, c, (+dr.dataset.l || 1) + 1); });
}
// compact «Studium und Weiterbildung im Thema» (left plot of the page card): stage bar + FH bars; click = offers of that FH
function tkAngMini(b, d) {
  if (!b) return;
  const A = d.ang, mx = Math.max(1, ...A.fh.map((x) => x[1] + x[2])), tot = Object.values(A.n).reduce((a, v) => a + v, 0) || 1;
  b.innerHTML = `<span class="tk-tip-bar tka-bar">${Object.entries(A.n).filter(([, v]) => v).map(([k, v]) => `<i style="flex:${v};background:${AN_COL[k] || '#c3cad1'}" data-tip="${esc(`${k}: ${fmt(v)} (${fmt(100 * v / tot)} %)`)}"></i>`).join('')}</span>
    <div class="an-lg tka-lg">${Object.entries(A.n).filter(([, v]) => v).map(([k, v]) => `<button type="button" class="tka-st" data-st="${esc(k)}"><i style="background:${AN_COL[k] || '#c3cad1'}"></i>${esc(k)} <b>${fmt(v)}</b></button>`).join('')}</div>
    ${A.fh.slice(0, 8).map(([f, s1, w, lq]) => `<a class="tka-fh" data-f="${f}" href="#/angebote/${f}/${d.id}"><span class="tka-n">${signetImg(`org:${f}`, 28) || `<b>${esc(anKurz(f))}</b>`}</span>
      <span class="tka-b"><i style="width:${(100 * s1 / mx).toFixed(1)}%;background:#1f5fa8"></i><i style="width:${(100 * w / mx).toFixed(1)}%;background:#8a3b8f"></i></span><em>${fmt(s1 + w)}</em>${lq ? `<small style="color:${tkLqCol(lq)}">${fmt(lq, 1)}×</small>` : '<small></small>'}</a>`).join('')}
    <p class="an-lg tka-k"><span><i style="background:#1f5fa8"></i>Studiengänge</span><span><i style="background:#8a3b8f"></i>Weiterbildung und Kurse</span></p>`;
  b.querySelectorAll('.tka-st').forEach((x) => (x.onclick = () => anThOpen(d.id, { st: x.dataset.st }, x)));
}
function tkAng(b, d) {
  b.classList.add('hover-zone');
  const A = d.ang, mx = Math.max(1, ...A.fh.map((x) => x[1] + x[2])), S = { st: '', fh: '' };
  const dep = (z) => (z[3] ? z[3].replace(/^(Departement|Dipartimento|Département)\s+/, '') : '');
  // same row format as the project lists: logo · stage · title with place/department · ECTS; hover = card, click = side panel
  const li = (z) => `<li class="tka-r" data-ai="${A.list.indexOf(z)}" tabindex="0" role="button"><span class="tk-fh">${signetImg(`org:${z[2]}`, 44) || `<b>${esc(anKurz(z[2]))}</b>`}</span><span class="an-st" style="background:${AN_COL[z[1]] || '#c3cad1'}">${esc(z[1])}</span>
      <span class="tka-t"><b>${esc(z[0])}</b><small>${esc([dep(z), z[6]].filter(Boolean).join(' · '))}</small></span><span class="tk-y">${z[9] ? `${fmt(z[9])} ECTS` : ''}</span></li>`;
  const draw = () => {
    const nSt = S.fh ? Object.fromEntries(Object.keys(A.n).map((k) => [k, A.list.filter((z) => z[2] === S.fh && z[1] === k).length])) : A.n;
    const L = A.list.filter((z) => (!S.st || z[1] === S.st) && (!S.fh || z[2] === S.fh)), act = S.st || S.fh;
    const ord = Object.fromEntries(AN_ST.map(([k], i) => [k, i]));
    const shown = L.slice().sort((x, y) => ord[x[1]] - ord[y[1]] || x[0].localeCompare(y[0], 'de'));
    b.innerHTML = `<div class="tka"><div><h4>Nach Stufe${S.fh ? ` · ${esc(anKurz(S.fh))}` : ''} <span class="tka-hint">Klick wählt aus</span></h4>
        <span class="tk-tip-bar tka-bar">${Object.entries(nSt).filter(([, v]) => v).map(([k, v]) => `<i class="tka-s${S.st === k ? ' on' : ''}${S.st && S.st !== k ? ' off' : ''}" data-st="${esc(k)}" style="flex:${v};background:${AN_COL[k] || '#c3cad1'}" data-tip="${esc(`${k}: ${fmt(v)} – Klick zeigt nur diese Stufe`)}"></i>`).join('')}</span>
        <div class="an-lg tka-lg">${Object.entries(nSt).filter(([, v]) => v).map(([k, v]) => `<button type="button" class="tka-s${S.st === k ? ' on' : ''}" data-st="${esc(k)}"><i style="background:${AN_COL[k] || '#c3cad1'}"></i>${esc(k)} <b>${fmt(v)}</b></button>`).join('')}</div>
        <h4>Hochschulen <span class="tka-hint">Hover: Details · Klick: Angebote der Hochschule</span></h4>${A.fh.slice(0, 12).map(([f, s1, w, lq]) => `<a class="tka-fh${S.fh === f ? ' on' : ''}${S.fh && S.fh !== f ? ' off' : ''}" data-f="${f}" href="#/angebote/${f}/${d.id}"><span>${signetImg(`org:${f}`, 36) || ''}${esc(anKurz(f))}</span>
          <span class="tka-b"><i style="width:${(100 * s1 / mx).toFixed(1)}%;background:#1f5fa8"></i><i style="width:${(100 * w / mx).toFixed(1)}%;background:#8a3b8f"></i></span>
          <em>${fmt(s1 + w)}</em>${lq ? `<small style="color:${tkLqCol(lq)}">${fmt(lq, 1)}×</small>` : '<small></small>'}</a>`).join('')}
        <p class="an-lg tka-k"><span><i style="background:#1f5fa8"></i>Studiengänge</span><span><i style="background:#8a3b8f"></i>Weiterbildung und Kurse</span><span class="muted">× = Spezialisierung im Angebot</span></p></div>
      <div><h4>Angebote${act ? ` · ${esc([S.st, S.fh && anKurz(S.fh)].filter(Boolean).join(' · '))}` : ''} (${fmt(L.length)})${act ? ' <button type="button" class="tka-x">× Auswahl aufheben</button>' : ''}</h4>
        <ul class="tka-l tka-scroll">${shown.map(li).join('') || '<li class="muted small">Keine Angebote mit dieser Auswahl.</li>'}</ul>
        ${A.list.length < A.total ? `<p class="small muted" style="margin:4px 0 0">Liste: ${fmt(A.list.length)} von ${fmt(A.total)} Angeboten (die übrigen im Katalog).</p>` : ''}
        <a class="tka-all" href="#/angebote/${S.fh || '-'}/${d.id}">Alle ${fmt(A.total)} Angebote im Thema filtern →</a></div></div>`;
    b.querySelector('.tka-l li')?.closest('ul');
  };
  draw();
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('.tka-r')) e.target.click(); });
  const fhTip = (f) => { const row = A.fh.find((x) => x[0] === f) || [f, 0, 0, null], L = A.list.filter((z) => z[2] === f);
    const st = AN_ST.map(([k, c]) => [k, c, L.filter((z) => z[1] === k).length]).filter((x) => x[2]);
    const cnt = (fn) => { const m = {}; L.forEach((z) => { const k = fn(z); if (k) m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((x, y) => y[1] - x[1]); };
    const deps = cnt(dep).slice(0, 5), dmx = Math.max(1, ...deps.map((x) => x[1])), orte = cnt((z) => (z[6] || '').split(/[;,]/)[0].trim()).slice(0, 4);
    const lq = row[3];
    return `<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${f}`, 40) || ''}<span><b>${esc(anKurz(f))}</b> · ${esc(d.l)}</span><em>${fmt(row[1] + row[2])}</em></div>
      <div class="tk-tip-s">${fmt(row[1])} Studiengänge · ${fmt(row[2])} Weiterbildungen und Kurse${lq ? ` · Spezialisierung ${fmt(lq, 1)}× <span style="color:${tkLqCol(lq)}">(${lq >= 1.2 ? 'stärker' : lq <= 0.8 ? 'schwächer' : 'etwa so stark'} als im gesamten Angebot der Hochschule)</span>` : ''}</div>
      ${st.length ? `<span class="tk-tip-bar">${st.map(([, c, n]) => `<i style="flex:${n};background:${c}"></i>`).join('')}</span><div class="tk-tip-lg">${st.map(([k, c, n]) => `<span><i style="background:${c}"></i>${esc(k)} <b>${fmt(n)}</b></span>`).join('')}</div>` : ''}
      ${deps.length ? `<div class="tk-tip-t">Departemente</div>${deps.map(([k, n]) => `<div class="tk-tip-sp"><span>${esc(k)}</span><i><b style="width:${(100 * n / dmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}` : ''}
      ${orte.length ? `<div class="tk-tip-s">Orte: ${esc(orte.map(([k]) => k).join(', '))}</div>` : ''}
      ${L.length ? `<div class="tk-tip-t">Beispiele</div>${tkAngMix(L, 3).map((z) => `<div class="tk-tip-s">${esc(z[1])} · ${esc(z[0])}</div>`).join('')}` : ''}
      <div class="tk-tip-s" style="margin-top:6px;opacity:.8">Klick: nur Angebote dieser Hochschule, Seitenfenster mit ihrem ganzen Angebot</div></div>`; };
  let D0 = null; const rowOf = (z) => D0 && (D0.rows.find((y) => y.url === z[4] && y.titel === z[0]) || D0.rows.find((y) => y.url === z[4] && y.org === z[2]));
  const offTip = (z) => { const r = rowOf(z), t = r && AN_TXT[r.org]?.[r.id];
    if (r && !AN_TXT[r.org]) fetch(`data/angebote/${r.org}.json`).then((x) => x.json()).then((v) => { AN_TXT[r.org] = v; }).catch(() => { AN_TXT[r.org] = {}; });
    const facts = [['Hochschule', anKurz(z[2])], ['Departement', z[3] || ''], ['Ort', z[6] || r?.ort || ''], ['Sprache', (r?.spr || z[7] || []).map((x) => AN_LANG[x] || x).join(', ')],
      ['Form', (r?.form || []).join(', ')], ['Zeit', (r?.zeit || []).join(', ')], ['Umfang', [z[9] ? `${fmt(z[9])} ECTS` : '', t?.[3] && !/^\d+$/.test(t[3]) ? t[3] : ''].filter(Boolean).join(' · ')],
      ['Kosten', t?.[11] || t?.[4] || (r?.chf ? `CHF ${fmt(r.chf)}` : '')], ['Start', (t?.[8] || []).find((x) => x[0] === 'start')?.[1] || '']].filter((x) => x[1]);
    const ab = (t?.[0] || '').slice(0, 260);
    return `<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${z[2]}`, 40) || ''}<span><b>${esc(z[0])}</b></span><em><span class="an-st" style="background:${AN_COL[z[1]] || '#c3cad1'}">${esc(z[1])}</span></em></div>
      <div class="tka-tf">${facts.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>
      ${ab ? `<div class="tk-tip-s" style="margin-top:6px">${esc(ab)}${ab.length >= 260 ? ' …' : ''}</div>` : ''}
      ${(t?.[9] || []).length ? `<div class="tk-tip-s">Leitung und Dozierende: ${fmt(t[9].length)}</div>` : ''}
      <div class="tk-tip-s" style="margin-top:6px;opacity:.8">Klick: Seitenfenster mit allen Angaben</div></div>`; };
  b.addEventListener('mousemove', (e) => { const h = e.target.closest('.tka-fh'); if (h) { showTip(fhTip(h.dataset.f), e); return; }
    const r = e.target.closest('.tka-r'); if (r) { if (!D0) anLoad().then((v) => { D0 = v; }); showTip(offTip(A.list[+r.dataset.ai]), e); return; }
    const t = e.target.closest('[data-tip]'); if (t) showTip(esc(t.dataset.tip), e); else tip.hidden = true; });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
  b.addEventListener('click', async (e) => {
    const s2 = e.target.closest('.tka-s'), x = e.target.closest('.tka-x');
    if (s2) { S.st = S.st === s2.dataset.st ? '' : s2.dataset.st; draw(); return; }
    if (x) { S.st = ''; S.fh = ''; draw(); return; }
    if (e.metaKey || e.ctrlKey) return;
    const a = e.target.closest('.tka-r'), h = e.target.closest('.tka-fh'); if (!a && !h) return; e.preventDefault(); tip.hidden = true;
    const D = D0 = await anLoad();
    if (a) { const z = A.list[+a.dataset.ai], r = rowOf(z);
      if (r) { b.querySelectorAll('.tka-l li.sel').forEach((y) => y.classList.remove('sel')); a.classList.add('sel'); anOpen(D, r, a); } else if (z[4]) window.open(z[4], '_blank', 'noopener'); }
    else { const f = h.dataset.f; S.fh = S.fh === f ? '' : f; draw(); if (S.fh) anOrgOpen(D, f, () => { location.hash = `#/angebote/${f}/${d.id}`; }, b.querySelector(`.tka-fh[data-f="${f}"]`)); } });
}
// activity per year (UC-FO-01): one panel per kind of object under a shared time axis, each with its own scale (V-02: never two
// y-axes in one chart), so that many publications do not flatten the projects
const PKSRC_ALL = PKSRC5;
function tkYears(b, d, sel = '') {
  b.classList.add('hover-zone'); const PKSRC = PKSRC_ALL.filter((s) => !sel || s[0] === sel); // one kind of project selected: only this one, on its own scale
  const Y = d.jahre, W = 560, L = 42, n = Y.length, bw = (W - L) / n, col = (t) => Y.map((_, i) => d.y_typ[t]?.[i] || 0);
  const st = Y.map((_, i) => PKSRC.map((s) => d.y_src[s[0]]?.[i] || 0));
  const P = [['Projekte', st, PKSRC.map((s) => s[1]), 112], ['Publikationen', col('Publikation').map((v) => [v]), ['#2f8a57'], 58], ['Abschlussarbeiten', col('Abschlussarbeit').map((v) => [v]), ['#c9a227'], 58]]
    .map(([l, r, c, h]) => ({ l, r, c, h, tot: r.map((x) => x.reduce((u, v) => u + v, 0)) })).filter((p) => p.tot.some((v) => v));
  let top = 0, g = '';
  P.forEach((p) => { const mx = Math.max(...p.tot), tk0 = ticksFor(mx, true), tk = p.h > 80 ? tk0 : [0, tk0.at(-1)], T = top + 24, y = (v) => T + p.h * (1 - v / tk0.at(-1)), hi = p.tot.lastIndexOf(mx);
    g += `<text class="ax tk-pt" x="${L}" y="${T - 9}">${p.l}<tspan class="tk-pm" dx="7">höchster Wert ${fmt(mx)} (${Y[hi]})</tspan></text>${tk.map((v) => `<line class="gr" x1="${L}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(v) + 4.5).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`).join('')}`;
    p.r.forEach((r, i) => { let acc = 0; r.forEach((v, k) => { if (!v) return; const y1 = y(acc + v), y0 = y(acc); g += `<rect x="${(L + i * bw + 1).toFixed(1)}" y="${y1.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(0.5, y0 - y1 - (acc ? 1 : 0)).toFixed(1)}" fill="${p.c[k]}"/>`; acc += v; }); });
    top = T + p.h + 8; });
  const H = top + 16;
  b.innerHTML = `<div class="tk-lgs"><span>Projekte:</span>${PKSRC_ALL.map(([l, c]) => { const nn = (d.y_src[l] || []).reduce((a, v) => a + v, 0); return `<button type="button" class="tk-sb" data-s="${l}" aria-pressed="${sel === l}" ${nn ? '' : 'disabled'} data-tip="${esc(sel === l ? 'Klick: wieder alle Projekte zeigen' : `${fmt(nn)} Projekte · Klick: nur diese zeigen und als Liste öffnen`)}"><i style="background:${c}"></i>${l} <em>${fmt(nn)}</em></button>`; }).join('')}</div>
    <svg viewBox="0 0 ${W} ${H}" class="tk-ch" role="img" aria-label="${esc(P.map((p) => p.l).join(', '))} je Jahr, jede Grafik mit eigener Skala"><rect class="tk-hc" y="0" width="${bw.toFixed(1)}" height="${H - 18}" visibility="hidden"/>${g}
    ${Y.map((yy, i) => ((yy % 5 === 0 && i < n - 3) || i === n - 1 ? `<text class="ax" x="${(i === n - 1 ? W : L + i * bw + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${yy}</text>` : '')).join('')}
    ${Y.map((yy, i) => `<rect class="tk-hit" x="${(L + i * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H - 16}" data-i="${i}"/>`).join('')}</svg>
    ${P.length > 1 ? '<p class="tk-note">Jede Grafik hat ihre eigene Skala: Vergleichen Sie den Verlauf, nicht die Höhe der Balken.</p>' : ''}`;
  b.querySelectorAll('.tk-sb').forEach((x) => (x.onclick = () => { const on = sel !== x.dataset.s; tip.hidden = true; tkYears(b, d, on ? x.dataset.s : '');
    b.querySelector(`.tk-sb[data-s="${x.dataset.s}"]`)?.focus({ preventScroll: true });
    if (on) tkSrcOpen(d, x.dataset.s, b); else { const w = [...document.querySelectorAll('.sp-col>.sp')].find((y) => y.querySelector('.tkq')); w?.querySelector('.dclose')?.click(); } }));
  const svg = b.querySelector('svg'), hc = b.querySelector('.tk-hc'), off = () => { tip.hidden = true; hc.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('mousemove', (e) => { const h = e.target.closest('.tk-hit'); if (!h) { off(); return; } const i = +h.dataset.i;
    hc.setAttribute('x', (L + i * bw).toFixed(1)); hc.setAttribute('visibility', 'visible');
    showTip(`<b>${Y[i]}</b><br>${P.map((p) => `${p.l}: <b>${fmt(p.tot[i])}</b>${p.l === 'Projekte' ? PKSRC.map(([l, c], k) => (st[i][k] ? `<br>&nbsp;&nbsp;<i class="tk-dot" style="background:${c}"></i>${l}: ${fmt(st[i][k])}` : '')).join('') : ''}`).join('<br>')}`, e); });
  svg.addEventListener('mouseleave', off);
}
// all projects of one kind (FH-Seite, ARAMIS, SNF, EU, Stiftung) in a topic as a side card (UC-FO-01, M-11); the FH buttons filter the list
async function tkSrcOpen(d, src, from, lvl = 2, fund = null, per = '') {
  const dr = drawer(lvl), body = $('.dbody', dr), c = fund ? '#2f7a6e' : PKSRC5.find((s) => s[0] === src)[1]; dr._from = from; dr.hidden = false;
  const NAME = { 'FH-Seite': 'von den Projektseiten der FH', ARAMIS: 'aus ARAMIS (Bund, Innosuisse)', SNF: 'des SNF', EU: 'der EU (CORDIS)', Stiftung: 'von Stiftungen, die in keiner anderen Quelle stehen' };
  body.innerHTML = '<p class="muted">Lädt …</p>';
  const PL = (d._prj ??= await fetch(`data/themen/p/${d.id}.json`).then((r) => r.json()).catch(() => null)) || {};
  const all = fund ? (Object.keys(PL).length ? PKSRC5.flatMap(([s]) => (PL[s] || []).filter((z) => String(z[6] || '').split('|').includes(fund) && (!per || (z[1] >= +per.slice(0, 4) && z[1] <= +per.slice(-4)))).map((z) => [...z.slice(0, 7), s])).sort((a, b2) => b2[1] - a[1]) : null) : PL[src];
  if (!all) { body.innerHTML = '<p class="muted">Projektliste nicht verfügbar.</p>'; return; }
  const byF = {}; all.forEach((z) => (byF[z[4]] = (byF[z[4]] || 0) + 1)); const fs = Object.entries(byF).sort((a, b2) => b2[1] - a[1]); let fh = '', n = 40;
  const draw = () => { const L = all.filter((z) => !fh || z[4] === fh), chf = L.reduce((a, z) => a + (z[5] || 0), 0), ys = L.map((z) => z[1]);
    body.innerHTML = `<p class="eyebrow">Projekte im Thema · ${esc(fund || src)}${per ? ` · ${esc(per)}` : ''}</p><div class="tkq" style="--c:${c}"><h2 id="drawer-h">${esc(d.l)}</h2></div><p class="small muted">Projekte ${esc(fund ? (fund === 'unbekannt' ? 'ohne bekannten Geldgeber' : fund === 'andere' ? 'mit anderen Geldgebern' : fund === 'intern' ? 'mit interner Finanzierung' : `mit Geldgeber ${fund}`) : NAME[src])}${per ? `, Start ${esc(per)}` : ''}, neueste zuerst</p>
      <div class="pd-k"><span><b>${fmt(L.length)}</b>${fh ? `von ${fmt(all.length)} Projekten` : 'Projekte'}</span><span><b>${ys.length ? `${Math.min(...ys)}–${String(Math.max(...ys)).slice(2)}` : '–'}</b>Startjahre</span>${chf ? `<span><b>${chfR(chf).replace('CHF ', '')}</b>CHF bewilligt</span>` : ''}</div>
      <h3 class="an-h3">Hochschulen</h3><div class="tkq-f">${fs.map(([f, v]) => `<button type="button" data-f="${esc(f)}" aria-pressed="${fh === f}" title="${esc(orgById(`org:${f}`)?.kurz || f)}: ${fmt(v)} Projekte">${signetImg(`org:${f}`, 30) || esc(orgById(`org:${f}`)?.kurz || f)}<em>${fmt(v)}</em></button>`).join('')}</div>
      <h3 class="an-h3">Projekte</h3><ul class="tkc-ex">${L.slice(0, n).map((z, i) => `<li><button type="button" class="tkc-exb" data-x="${i}">${esc(z[0] || '(ohne Titel)')}</button> <span class="small muted">${z[1]} · ${esc(orgById(`org:${z[4]}`)?.kurz || z[4])}${z[5] ? ` · ${chfR(z[5])}` : ''}</span></li>`).join('')}</ul>
      ${L.length > n ? `<button type="button" class="btn tkq-m">${fmt(Math.min(40, L.length - n))} weitere zeigen (${fmt(L.length - n)} übrig)</button>` : ''}
      <p class="srcline">Ontologie (ADR-014), Zuordnung mit Konfidenz ≥ 0.7. Ein Projekt, das in mehreren Quellen steht, zählt einmal, Stiftungsprojekte dann bei der anderen Quelle; ein Projekt kann zu mehreren Themen gehören. Projekte ohne Startjahr fehlen.${chf ? ' Beträge: ganzes Projekt.' : ''}</p>`;
    body.querySelectorAll('.tkq-f button').forEach((x) => (x.onclick = () => { fh = fh === x.dataset.f ? '' : x.dataset.f; n = 40; draw(); }));
    const m = body.querySelector('.tkq-m'); if (m) m.onclick = () => { n += 40; draw(); };
    body.querySelectorAll('.tkc-exb').forEach((x) => (x.onclick = () => { const z = L[+x.dataset.x]; if (z[3]) openPersonProject([z[0], z[1], z[7] || src, z[2], '', z[3], z[4]], z[4], x.closest('li')); else if (z[2]) window.open(z[2], '_blank', 'noopener'); })); };
  draw();
}
function tkShare(b, d) {
  b.classList.add('hover-zone');
  const SH = d.share_w || d.share, Y = d.jahre, s = SH.map((_, i) => { const w = SH.slice(Math.max(0, i - 1), i + 2); return 100 * w.reduce((a, v) => a + v, 0) / w.length; });
  const i0 = Y.indexOf(2005), xs = Y.slice(i0), v = s.slice(i0), SPX = !!b.closest('.sp'), W = 560, H = 210, L = SPX ? 58 : 46, B = SPX ? 28 : 26, T0 = SPX ? 30 : 26, mx = Math.max(...v, 0.1), tk = ticksFor(mx), top = tk.at(-1);
  const x = (i) => L + (W - L - 10) * i / (xs.length - 1), y = (u) => T0 + (H - T0 - B) * (1 - u / top);
  const pth = v.map((u, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(u).toFixed(1)}`).join(''), area = `${pth}L${x(v.length - 1).toFixed(1)},${y(0)}L${x(0)},${y(0)}Z`;
  const [a0, a1] = (TK?.trend?.a || '2021–2023').split('–').map(Number), [b0, b1] = (TK?.trend?.b || '2024–2026').split('–').map(Number), vy = TK?.trend?.vorlaeufig || b1;
  const ia = xs.indexOf(a0), ib = xs.indexOf(b0), iv = xs.indexOf(vy);
  b.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="tk-ch" role="img" aria-label="Anteil an allen Projekten">
    <rect x="${x(ia) - 4}" y="${T0}" width="${x(ib) - x(ia)}" height="${H - T0 - B}" class="tk-pa"/><rect x="${x(ib) - 4}" y="${T0}" width="${x(xs.length - 1) - x(ib) + 8}" height="${H - T0 - B}" class="tk-pb"/>
    <text class="ax" x="${(x(ia) + x(ib)) / 2 - 4}" y="${T0 - 8}" text-anchor="middle">${SPX ? String(a0).slice(2) : a0}–${String(a1).slice(2)}</text><text class="ax" x="${(x(ib) + x(xs.length - 1)) / 2}" y="${T0 - 8}" text-anchor="middle">${SPX ? String(b0).slice(2) : b0}–${String(b1).slice(2)}</text>
    ${iv >= 0 && false ? `<text class="ax" x="${x(iv)}" y="${T0 + (SPX ? 31 : 22)}" text-anchor="end" style="font-style:italic">${vy} vorläufig</text>` : ''}
    ${tk.map((u) => `<line class="gr" x1="${L}" x2="${W}" y1="${y(u).toFixed(1)}" y2="${y(u).toFixed(1)}"/><text class="ax" x="${L - 6}" y="${(y(u) + (SPX ? 5.5 : 4.5)).toFixed(1)}" text-anchor="end">${fmt(u, tk.some((t) => t % 1) ? 1 : 0)} %</text>`).join('')}
    <path d="${area}" class="tk-sa" style="fill:${tkCol(d.m)}"/><path d="${pth}" class="tk-sl" style="stroke:${tkInk(d.m)}"/>
    ${xs.map((yy, i) => ((yy % 5 === 0 && i < xs.length - 3) || i === xs.length - 1 ? `<text class="ax" x="${x(i).toFixed(1)}" y="${H - (SPX ? 7 : 6)}" text-anchor="${i === xs.length - 1 ? 'end' : 'middle'}">${yy}</text>` : '')).join('')}
    ${xs.map((yy, i) => `<circle class="tk-sp" cx="${x(i).toFixed(1)}" cy="${y(v[i]).toFixed(1)}" r="9" data-i="${i}"/>`).join('')}</svg>
    ${tkTypeRow(TK?.nodes?.find((n) => n.id === d.id))}
    <p class="tk-note">${esc(tkTrend(d.m))}. Anteil je Objektart (Projekte, Publikationen, Abschlussarbeiten), gewichtet nach dem Mix des Themas; so gleicht er aus, dass die Quellen über die Zeit mehr erfassen und ${vy} noch nicht vollständig ist.</p>`;
  b.querySelector('svg').addEventListener('mousemove', (e) => { const c = e.target.closest('.tk-sp'); if (!c) { tip.hidden = true; return; } const i = +c.dataset.i; showTip(`<b>${xs[i]}${xs[i] === vy ? ' (vorläufig)' : ''}</b><br>${fmt(v[i], 2)} % der Tätigkeit der FH (Dreijahresschnitt, je Objektart)`, e); });
  b.querySelector('svg').addEventListener('mouseleave', () => { tip.hidden = true; });
}
function tkFh(b, d) {
  b.classList.add('hover-zone');
  const F = d.fhs.filter((f) => f.n >= 3).slice(0, 12), mx = Math.max(1, ...F.flatMap((f) => f.per));
  const shade = (v) => (v ? `rgba(31,95,168,${(0.1 + 0.85 * Math.sqrt(v / mx)).toFixed(2)})` : '#f4f6f8');
  const lq = (q, un) => { if (q == null) return '<span class="muted small">–</span>'; const p = Math.min(100, 100 * q / 3); return `<span class="tk-lq" data-tip="Spezialisierung ${fmt(q, 1)}×${un ? '<br>kein belegter Unterschied zu den anderen' : ''}"><i style="left:${(100 / 3).toFixed(1)}%"></i><em style="left:${p.toFixed(1)}%;background:${un ? '#8b97a1' : q >= 1.3 ? '#d0581a' : q <= 0.7 ? '#2a6db5' : '#8b97a1'}"></em></span><b>${fmt(q, 1)}</b>`; };
  b.innerHTML = `<div class="tk-hmw"><table class="tk-hm"><thead><tr><th></th>${d.per.map((p) => `<th>${esc(p.replace('–', '–\u200b'))}</th>`).join('')}<th>Speziali&shy;sierung</th></tr></thead><tbody>
    ${F.map((f) => `<tr><th><a href="#/org/${f.f}" aria-label="${esc(f.k)}">${signetImg(`org:${f.f}`, 32) || ''}<span>${esc(f.k)}</span></a></th>${f.per.map((v, i) => `<td class="tk-cell" data-f="${f.f}" data-p="${i}" style="background:${shade(v)};color:${v / mx > 0.45 ? '#fff' : '#1b2a3a'}">${v ? fmt(v) : ''}</td>`).join('')}<td class="tk-lqc">${lq(f.lq, f.lu)}</td></tr>`).join('')}</tbody></table></div>
    <p class="tk-note">Hell bis dunkel = wenige bis viele Objekte; Hover auf eine Zelle zeigt die Aufteilung, Klick öffnet das Seitenfenster. Spezialisierung 2022–2026: Punkt rechts der Linie = mehr Gewicht als bei den anderen; grau = kein belegter Unterschied.</p>`;
  const byF = Object.fromEntries(d.fhs.map((f) => [f.f, f]));
  b.addEventListener('mousemove', (e) => { const c = e.target.closest('.tk-cell'); if (!c) { tip.hidden = true; return; } const f = byF[c.dataset.f], i = +c.dataset.p; if (!f?.per[i]) { tip.hidden = true; return; } showTip(tkCellTip(d, f, i), e); });
  b.addEventListener('click', (e) => { const c = e.target.closest('.tk-cell'); if (!c) return; const f = byF[c.dataset.f], i = +c.dataset.p; if (!f?.per[i]) return;
    tip.hidden = true; b.querySelectorAll('.tk-cell.sel').forEach((x) => x.classList.remove('sel')); c.classList.add('sel'); tkCellOpen(d, f, i, c); });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
}
// side panel for one cell «FH × topic × period» (UC-FO-02, M-11): what the FH does in the topic, with examples and units
function tkCellOpen(d, f, i, from, lvl) {
  const dr = drawer(lvl), body = $('.dbody', dr); dr._from = from;
  const n = f.per[i], bd = f.bd?.[i] || [], C = d.cat || Object.keys(TK_CAT), all = d.fhs.reduce((a, x) => a + (x.per[i] || 0), 0);
  const segs = C.map((k, j) => [k, bd[j] || 0]).filter(([, v]) => v), proj = segs.filter(([k]) => ['FH-Seite', 'ARAMIS', 'SNF', 'EU'].includes(k)).reduce((a, x) => a + x[1], 0);
  const [y0, y1] = (d.per[i].match(/\d{4}/g) || []).map(Number), inP = (y) => y >= y0 && y <= (y1 || y0);
  const sp = Object.entries(f.sp?.[i] || {}).map(([j, v]) => [d.sub?.[+j], v]).filter(([x]) => x).sort((a, c) => c[1] - a[1]).slice(0, 8), smx = Math.max(1, ...sp.map((x) => x[1]));
  const ex = [...(d.big || []), ...(d.newest || []), ...(d.pubs || [])].filter((x) => x[6] === f.f && inP(+x[1]));
  const seen = new Set(), exU = ex.filter((x) => (seen.has(x[0]) ? false : seen.add(x[0]))).slice(0, 8);
  const units = [...(d.deps || []), ...(d.insts || [])].filter((u) => u.fh === f.f).sort((a, c) => c.n - a.n).slice(0, 8), umx = Math.max(1, ...units.map((u) => u.n));
  const pmx = Math.max(1, ...f.per);
  body.innerHTML = `<p class="eyebrow">Hochschule im Thema · Zeitraum</p>
    <div class="pd-h">${signetImg(`org:${f.f}`, 48) || ''}<h2 id="drawer-h">${esc(f.k)} · ${esc(d.l)}</h2></div>
    <p class="pmeta"><span class="pm-c">${esc(d.per[i])}</span>${f.lq != null ? `<span class="pm-c ${f.lq >= 1.3 && !f.lu ? 'on' : ''}">Spezialisierung ${fmt(f.lq, 1)}×${f.lu ? ' (nicht belegt)' : ''}</span>` : ''}</p>
    <div class="pd-k"><span><b>${fmt(n)}</b>Objekte</span><span><b>${fmt(proj)}</b>Projekte</span><span><b>${fmt(100 * n / Math.max(1, all))} %</b>Anteil im Thema</span><span><b>${fmt(f.n)}</b>seit 2000</span></div>
    <h3 class="an-h3">Woraus es besteht</h3><span class="tk-tip-bar" style="height:10px">${segs.map(([k, v]) => `<i style="flex:${v};background:${TK_CAT[k][1]}"></i>`).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0">${segs.map(([k, v]) => `<span><i style="background:${TK_CAT[k][1]}"></i>${esc(TK_CAT[k][0])} <b>${fmt(v)}</b></span>`).join('')}</div>
    <h3 class="an-h3">Verlauf bei ${esc(f.k)}</h3>
    <div class="tkc-tl">${f.per.map((v, j) => `<button type="button" class="tkc-p${j === i ? ' on' : ''}" data-p="${j}" ${v ? '' : 'disabled'} title="${esc(d.per[j])}: ${fmt(v)}"><i style="height:${(100 * v / pmx).toFixed(0)}%"></i><span>${esc(d.per[j].replace(/(\d{2})(\d{2})–\d{2}(\d{2})/, '$2–$3'))}</span></button>`).join('')}</div>
    ${sp.length ? `<h3 class="an-h3">${d.sub_typ === 'Thema' ? 'Themen' : 'Schwerpunkte'}</h3><div class="an-pb">${sp.map(([x, v]) => `<button type="button" class="tk-tip-sp sp-row" data-sub="${esc(x[0])}"><span>${esc(x[1])}</span><i><b style="width:${(100 * v / smx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></button>`).join('')}</div>` : ''}
    ${units.length ? `<h3 class="an-h3">Departemente und Institute (seit 2000)</h3><div class="tk-units" data-uf="${esc(f.f)}" data-u="${esc(JSON.stringify([...(d.deps || []), ...(d.insts || [])].filter((u) => u.fh === f.f).map((u) => [u.name || u.id, u.n])))}"><p class="small muted">Lädt …</p></div>` : ''}
    <h3 class="an-h3">Beispiele ${esc(d.per[i])}</h3>${exU.length ? `<ul class="tkc-ex">${exU.map((x) => `<li><span class="tkc-k" style="--c:${(TK_CAT[x[2] === 'repo' ? 'Publikation' : x[8] === 'Publikation' ? 'Publikation' : x[2]] || TK_CAT.andere)[1]}">${esc(x[8] || x[2])}</span>${(x[8] === 'Projekt' && x[5]) || x[8] === 'Publikation' || x[3] ? `<button type="button" class="tkc-exb" data-x="${exU.indexOf(x)}">${esc(x[0])}</button>` : esc(x[0])} <span class="small muted">${x[1]}${x[7] ? ` · ${chfR(x[7])}` : ''}</span></li>`).join('')}</ul>` : '<p class="small muted">Unter den grössten und neusten Objekten des Themas ist keines aus diesem Zeitraum – die Themenkarte zeigt alle.</p>'}
    ${f.ang && f.ang[0] + f.ang[1] ? `<h3 class="an-h3">Im aktuellen Angebot</h3><p class="small">${fmt(f.ang[0])} Studiengänge, ${fmt(f.ang[1])} Weiterbildungen und Kurse zum Thema · <a href="#/angebote/${f.f}/${d.id}">Angebote →</a></p>` : ''}
    <div class="pd-go"><a class="btn" href="#/org/${f.f}">${esc(f.k)} · Hochschule →</a></div>
    <p class="srcline">Ontologie (ADR-014), Zuordnung mit Konfidenz ≥ 0.7; Quellen: ARAMIS, SNF, CORDIS, Websites und Repositorien der FH. Ein Objekt kann zu mehreren Themen gehören.</p>`;
  tkSubWire(body, d);
  body.querySelectorAll('.tkc-p').forEach((bt) => (bt.onclick = () => tkCellOpen(d, f, +bt.dataset.p, from, +dr.dataset.l)));
  // examples open their side card (project, publication) like on the topic page; only other objects go to the source page
  body.querySelectorAll('.tkc-exb').forEach((bt) => (bt.onclick = () => { const z = exU[+bt.dataset.x], li = bt.closest('li');
    if (z[8] === 'Projekt' && z[5]) openPersonProject(z, z[6], li); else if (z[8] === 'Publikation') openPub(z, li); else if (z[3]) window.open(z[3], '_blank', 'noopener'); }));
}
const TK_CAT = { 'FH-Seite': ['Projekt (FH-Seite)', '#7d8790'], ARAMIS: ['Projekt (ARAMIS)', '#3d7bbf'], SNF: ['Projekt (SNF)', '#d07a35'], EU: ['Projekt (EU)', '#8a5cc4'], Stiftung: ['Projekt (Stiftung)', '#2f7a6e'], Publikation: ['Publikation', '#2f8a57'], Abschlussarbeit: ['Abschlussarbeit', '#c9a227'], andere: ['andere', '#c3cad1'] };
function tkCellTip(d, f, i) {
  const n = f.per[i], bd = f.bd?.[i] || [], C = d.cat || Object.keys(TK_CAT), all = d.fhs.reduce((a, x) => a + (x.per[i] || 0), 0);
  const segs = C.map((k, j) => [k, bd[j] || 0]).filter(([, v]) => v);
  const sp = Object.entries(f.sp?.[i] || {}).map(([j, v]) => [d.sub[+j], v]).filter(([x]) => x).sort((a, c) => c[1] - a[1]).slice(0, 5), smx = Math.max(1, ...sp.map((x) => x[1]));
  const proj = segs.filter(([k]) => ['FH-Seite', 'ARAMIS', 'SNF', 'EU'].includes(k)).reduce((a, x) => a + x[1], 0);
  return `<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${f.f}`, 40) || ''}<span><b>${esc(f.k)}</b> · ${esc(d.per[i])}</span><em>${fmt(n)}</em></div>
    <div class="tk-tip-s">${fmt(100 * n / Math.max(1, all))} % aller Objekte im Thema in diesem Zeitraum · ${fmt(proj)} Projekte</div>
    <span class="tk-tip-bar">${segs.map(([k, v]) => `<i style="flex:${v};background:${TK_CAT[k][1]}"></i>`).join('')}</span>
    <div class="tk-tip-lg">${segs.map(([k, v]) => `<span><i style="background:${TK_CAT[k][1]}"></i>${esc(TK_CAT[k][0])} <b>${fmt(v)}</b></span>`).join('')}</div>
    ${f.ang && f.ang[0] + f.ang[1] ? `<div class="tk-tip-s tk-tip-ang">Im aktuellen Angebot: ${fmt(f.ang[0])} Studiengänge, ${fmt(f.ang[1])} Weiterbildungen und Kurse</div>` : ''}
    ${sp.length ? `<div class="tk-tip-t">${d.sub_typ === 'Thema' ? 'Themen' : 'Schwerpunkte'}</div>${sp.map(([x, v]) => `<div class="tk-tip-sp"><span>${esc(x[1])}</span><i><b style="width:${(100 * v / smx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></div>`).join('')}` : ''}</div>`;
}
function tkFund(b, d, sel = null) { // click on a funder class = its projects as a list; on a bar segment = only this period (UC-FO-01, M-11)
  const P = d.per.map((p, i) => ({ p, v: TK_FUND.map(([k]) => d.fund[k]?.[i] || 0) })).filter((r) => r.v.reduce((a, x) => a + x, 0) >= 3);
  const on = (k, p) => sel && sel[0] === k && (!sel[1] || sel[1] === p);
  b.innerHTML = `<div class="tk-lgs">${TK_FUND.filter(([k]) => d.fund[k]).map(([k, c]) => { const act = sel?.[0] === k && !sel[1]; return `<button type="button" class="tk-sb" data-g="${esc(k)}" aria-pressed="${act}" data-tip="${esc(act ? 'Klick: Auswahl aufheben' : `<b>${esc(k)}</b><br>Klick: Projekte als Liste öffnen`)}"><i style="background:${c}"></i>${esc(k)} <em>${fmt(d.fund[k].reduce((a, x) => a + x, 0))}</em></button>`; }).join('')}</div>
    <div class="tk-fu${sel ? ' sel' : ''}">${P.map((r) => { const t = r.v.reduce((a, x) => a + x, 0); return `<div class="tk-fr"><span>${esc(r.p)}</span><span class="tk-fb">${r.v.map((v, k) => (v ? `<button type="button" data-g="${esc(TK_FUND[k][0])}" data-p="${esc(r.p)}" class="${on(TK_FUND[k][0], r.p) ? 'on' : ''}" style="flex:${v};background:${TK_FUND[k][1]}" aria-label="${esc(`${TK_FUND[k][0]} ${r.p}: ${fmt(v)} Projekte`)}" data-tip="${esc(`<b>${esc(TK_FUND[k][0])}</b> ${r.p}<br>${fmt(v)} Projekte (${fmt(100 * v / t)} %)<br><span class=tmuted>Klick: diese Projekte als Liste</span>`)}"></button>` : '')).join('')}</span><b>${fmt(t)}</b></div>`; }).join('')}</div>
    <p class="tk-note">Ein Projekt mit mehreren Geldgebern zählt bei jedem. Rechts: Anzahl Nennungen. Klick auf Geldgeber oder Balken zeigt die Projekte.</p>`;
  b.onmousemove = (e) => { const t = e.target.closest('[data-tip]'); if (t) showTip(t.dataset.tip, e); else tip.hidden = true; };
  b.onmouseleave = () => { tip.hidden = true; };
  b.onclick = (e) => { const t = e.target.closest('[data-g]'); if (!t) return; const g = t.dataset.g, p = t.dataset.p || '', off = sel && sel[0] === g && (sel[1] || '') === p; tip.hidden = true;
    tkFund(b, d, off ? null : [g, p]); b.querySelector(`[data-g="${g}"]${p ? `[data-p="${p}"]` : ':not([data-p])'}`)?.focus({ preventScroll: true });
    if (off) [...document.querySelectorAll('.sp-col>.sp')].find((y) => y.querySelector('.tkq'))?.querySelector('.dclose')?.click(); else tkSrcOpen(d, null, b, 2, g, p); };
}
function tkUnits(b, d) {
  // unit name: hover = unit card, click = unit side panel (level resolved from the person index: Departement, Institut or CC)
  const row = (u, mx, dep) => `<li data-uf="${esc(u.fh)}"><span class="tk-un"><a href="#/org/${u.fh}" class="tk-unf">${signetImg(`org:${u.fh}`, 40) || ''}</a><span class="tk-unl"><button type="button" class="pv-u tk-unb" data-lv="${dep ? 'dep' : 'auto'}" data-v="${esc(u.name || u.id)}" aria-label="${esc(u.name || u.id)}">${esc(dep ? u.name || u.id : uKurz1(u.name || u.id))}</button>${dep && u.aus ? '<em class="tk-aus" title="Departement ausserhalb des Fachbereichs, zu dem das Thema gehört">ausserhalb Fachbereich</em>' : ''}</span></span><i><b style="width:${(100 * u.n / mx).toFixed(1)}%"></b></i><span class="tk-uv">${fmt(u.n)}</span></li>`;
  const md = Math.max(1, ...d.deps.map((u) => u.n)), mi = Math.max(1, ...d.insts.map((u) => u.n));
  b.innerHTML = `<div class="tk-u2"><div><h4>Departemente</h4><ul class="tk-ul">${d.deps.slice(0, 10).map((u) => row(u, md, true)).join('')}</ul></div>
    <div><h4>Institute</h4><ul class="tk-ul">${d.insts.slice(0, 10).map((u) => row(u, mi, false)).join('') || '<li class="muted small">keine Institute zugeordnet</li>'}</ul></div></div>`;
}
function tkNb(b, d, byId) {
  const mx = Math.max(1, ...d.nb.map((x) => x[2]));
  b.innerHTML = `<div class="tk-nbw"><div><h4>Oft gemeinsam mit</h4><ul class="tk-nb">${d.nb.slice(0, 8).map(([id, l, w]) => `<li><a href="#/themenkarte/${id}"><i style="background:${tkCol(byId[id]?.m)}"></i>${esc(l)}</a><span><b style="width:${(100 * w / mx).toFixed(0)}%"></b></span></li>`).join('')}</ul>
</div><div>${d.rising.length ? `<h4>Seit 2020 stark wachsende Verbindung</h4><ul class="tk-ri">${d.rising.map(([id, l, r, n]) => `<li><a href="#/themenkarte/${id}">${esc(l)}</a><span>${r ? `×${fmt(r, 1)}` : 'neu'} · ${fmt(n)} gemeinsame Objekte</span></li>`).join('')}</ul>` : ''}
    ${d.partners.length ? `<h4>Häufigste Partner</h4><p class="tk-pa2">${d.partners.map(([nm, n]) => partChip(nm, ` <b>${n}</b>`)).join('')}</p>` : ''}</div></div>`;
}
// directly under the header: the level below (field → its topics, topic → its Schwerpunkte), same visual language as «Themen in diesem Feld»
// one sentence: what the topic is about, from the data (components, level below, who carries it)
function tkAbout(d, byId, feld) {
  const typ = d.typ || {}, fh = (d.fhs || []).slice().sort((a, c) => c.n - a.n).slice(0, 3).map((x) => x.k);
  const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} und ${a.at(-1)}` : a[0] || '');
  const below = d.e === 'F' ? (d.kinder || []).map((k) => byId[k]).filter(Boolean).sort((a, c) => c.n - a.n).slice(0, 3).map((k) => `«${k.l}»`) : (d.sub || []).slice(0, 3).map((x) => `«${x[1]}»`);
  return `<p class="tk-about"><b>Worum geht es?</b> ${d.e === 'F' ? `Das Themenfeld fasst ${fmt((d.kinder || []).length)} Themen zusammen` : `Ein Thema${feld ? ` im Feld «${esc(feld.l)}»` : ''}`} mit ${fmt(typ.Projekt || 0)} Projekten, ${fmt(typ.Publikation || 0)} Publikationen und ${fmt(typ.Abschlussarbeit || 0)} Abschlussarbeiten seit 2000.
    ${below.length ? `${d.e === 'F' ? 'Grösste Themen' : 'Wichtigste Schwerpunkte'}: ${esc(list(below))}.` : ''} ${fh.length ? `Am aktivsten: ${esc(list(fh))}.` : ''}</p>`;
}
function tkRel(d, byId, feld) {
  if (d.e === 'F') { const K = (d.kinder || []).map((k) => byId[k]).filter(Boolean).sort((a, c) => c.n - a.n), mx = Math.max(1, ...K.map((k) => k.n)); if (!K.length) return '';
    return `<section class="tk-rel"><h3>Themen in diesem Feld <span class="sp-n">${K.length}</span> <small>Kreis = Aktivität, Farbe = Trend · Klick öffnet das Thema</small></h3><ul class="tk-kids">${K.map((k) => `<li><a href="#/themenkarte/${k.id}"><i style="width:${(8 + 22 * Math.sqrt(k.n / mx)).toFixed(0)}px;height:${(8 + 22 * Math.sqrt(k.n / mx)).toFixed(0)}px;background:${tkCol(k.m)}"></i><span><b>${esc(k.l)}</b><small>${fmt(k.np)} Projekte · ${k.m == null ? 'Trend –' : `${k.m >= 0 ? '+' : '−'}${fmt(Math.abs(k.m) * 100)} %`}</small></span></a></li>`).join('')}</ul></section>`; }
  const S = d.sub || []; if (!S.length && !feld) return '';
  const mx = Math.max(1, ...S.map((x) => x[2])), tot = d.n || 1;
  return `<section class="tk-rel"><h3>${feld ? `<a class="tk-up" href="#/themenkarte/${feld.id}" title="Zum Themenfeld">↑ ${esc(feld.l)}</a> › ` : ''}Schwerpunkte in diesem Thema <span class="sp-n">${S.length}</span> <small>Kreis = Aktivität, Farbe = Trend im Thema · Klick klappt den Schwerpunkt unten auf</small></h3>
    ${S.length ? `<ul class="tk-kids">${S.map((x, i) => `<li><a href="#" data-sub="${i}" data-tip="${esc(`${x[1]}: ${fmt(x[2])} Objekte (${fmt(100 * x[2] / tot)} % des Themas) · ${x[4] == null ? 'zu wenig Daten für einen Trend' : `Anteil ${tkTP()} ${x[4] >= 0 ? '+' : '−'}${fmt(Math.abs(x[4]) * 100)} %`}`)}"><i style="width:${(8 + 22 * Math.sqrt(x[2] / mx)).toFixed(0)}px;height:${(8 + 22 * Math.sqrt(x[2] / mx)).toFixed(0)}px;background:${tkCol(x[4])}"></i><span><b>${esc(x[1])}</b><small>${fmt(x[2])} Objekte · ${x[4] == null ? 'Trend –' : `${x[4] >= 0 ? '+' : '−'}${fmt(Math.abs(x[4]) * 100)} %`}</small></span></a></li>`).join('')}</ul>` : '<p class="small muted">Für dieses Thema sind keine Schwerpunkte erkannt.</p>'}</section>`;
}
document.addEventListener('click', (e) => { const a = e.target.closest('.tk-rel a[data-sub]'); if (!a) return; e.preventDefault();
  const r = document.querySelector(`.tks-r[data-i="${a.dataset.sub}"]`); if (!r) return;
  if (r.getAttribute('aria-expanded') !== 'true') r.click(); r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('tks-flash'); setTimeout(() => r.classList.remove('tks-flash'), 1400); });
function tkKids(b, d, byId) {
  const K = d.kinder.map((k) => byId[k]).filter(Boolean).sort((a, c) => c.n - a.n), mx = Math.max(1, ...K.map((k) => k.n));
  b.innerHTML = `<ul class="tk-kids">${K.map((k) => `<li><a href="#/themenkarte/${k.id}"><i style="width:${(8 + 22 * Math.sqrt(k.n / mx)).toFixed(0)}px;height:${(8 + 22 * Math.sqrt(k.n / mx)).toFixed(0)}px;background:${tkCol(k.m)}"></i><span><b>${esc(k.l)}</b><small>${fmt(k.np)} Projekte · ${esc(tkTrend(k.m))}</small></span></a></li>`).join('')}</ul>`;
}
function tkItems(b, d) {
  const tabs = [['newest', 'Neueste Projekte'], ['big', 'Grösste Projekte'], ['pubs', 'Neueste Publikationen']].filter(([k]) => d[k]?.length);
  const row = (z, i, k) => `<li data-k="${k}" data-i="${i}"><span class="tk-fh">${signetImg(`org:${z[6]}`, 44) || esc(z[6] || '')}</span><span class="tk-y">${z[1] || ''}</span><span class="tk-src" style="--c:${(PKSRC5.find((s) => s[0] === z[2]) || [, '#5b6b2f'])[1]}">${esc(z[2] === 'repo' ? 'Publikation' : z[2])}</span><span class="tk-ti">${esc(z[0])}</span><span class="tk-chf">${z[7] ? (z[7] >= 1e6 ? `${fmt(z[7] / 1e6, 2)} Mio.` : `${fmt(Math.round(z[7] / 1e3))}'000`) : ''}</span></li>`;
  b.innerHTML = `<div class="tk-tabs" role="tablist">${tabs.map(([k, l], i) => `<button type="button" role="tab" data-t="${k}" aria-selected="${!i}">${l}</button>`).join('')}</div><ul class="tk-it"></ul>`;
  const ul = $('.tk-it', b), show = (k) => { ul.innerHTML = d[k].map((z, i) => row(z, i, k)).join(''); b.querySelectorAll('.tk-tabs button').forEach((x) => x.setAttribute('aria-selected', x.dataset.t === k)); };
  b.querySelector('.tk-tabs').onclick = (e) => { const t = e.target.closest('button'); if (t) show(t.dataset.t); };
  ul.onclick = (e) => { const li = e.target.closest('li'); if (!li) return; const z = d[li.dataset.k][+li.dataset.i];
    if (z[8] === 'Projekt' && z[5]) openPersonProject(z, z[6], li); else if (z[8] === 'Publikation') openPub(z, li); else if (z[3]) window.open(z[3], '_blank', 'noopener'); };
  show(tabs[0]?.[0]);
}

function tkSub(b, d) {
  b.classList.add('hover-zone');
  const S = d.sub, mx = Math.max(1, ...S.map((x) => x[2])), pm = Math.max(1, ...S.flatMap((x) => x[3])), tot = d.n || 1;
  const MIX = [['Projekte', '#3d7bbf'], ['Publikationen', '#2f8a57'], ['Abschlussarbeiten', '#c9a227']], fk = (f) => orgById(`org:${f}`)?.kurz || f.toUpperCase();
  const share = (x, k) => { const m = x[5]?.mix || [0, 0, 0], t = m[0] + m[1] + m[2]; return t ? m[k] / t : 0; };
  // insights across the Schwerpunkte: visual tiles (big figure + mini visual + Schwerpunkt); a click opens that Schwerpunkt
  const big = S.filter((x) => x[2] >= 30), H = [], ix = (x) => S.indexOf(x);
  const bar = (v, c, bg = '#eceff2') => `<span class="tki-bar" style="background:${bg}"><i style="width:${Math.max(3, Math.min(100, 100 * v)).toFixed(0)}%;background:${c}"></i></span>`;
  const gr = big.filter((x) => x[4] != null).sort((a, c) => c[4] - a[4]);
  if (gr[0] && gr[0][4] > 0.15) { const lo = gr.at(-1), pm2 = Math.max(...gr[0][3], 1);
    H.push({ k: 'trend', i: ix(gr[0]), big: `+${fmt(gr[0][4] * 100)} %`, lab: 'wächst am stärksten', nm: gr[0][1],
      vis: `<span class="tki-sp">${gr[0][3].map((v) => `<i style="height:${(3 + 19 * v / pm2).toFixed(0)}px"></i>`).join('')}</span>`,
      sub: lo[4] < -0.15 && lo !== gr[0] ? `am stärksten zurück: «${lo[1]}» −${fmt(Math.abs(lo[4]) * 100)} %` : `Anteil im Thema ${tkTP()}` }); }
  const dom = big.map((x) => { const f2 = x[5]?.fh?.[0]; return f2 ? [x, f2, f2[1] / x[2]] : null; }).filter((z) => z && z[2] >= 0.4).sort((a, c) => c[2] - a[2]);
  if (dom[0]) H.push({ k: 'fh', i: ix(dom[0][0]), big: `${fmt(dom[0][2] * 100)} %`, lab: `${fk(dom[0][1][0])} prägt den Schwerpunkt`, nm: dom[0][0][1], logo: dom[0][1][0],
    vis: bar(dom[0][2], '#3d6fb0'), sub: 'Anteil der FH an allen Objekten' });
  const spec = big.flatMap((x) => (x[5]?.fh || []).filter((f2) => f2[2] && f2[1] >= 10).map((f2) => [x, f2])).sort((a, c) => c[1][2] - a[1][2]);
  if (spec[0] && spec[0][1][2] >= 1.8) H.push({ k: 'spec', i: ix(spec[0][0]), big: `${fmt(spec[0][1][2], 1)}×`, lab: `${fk(spec[0][1][0])} auffällig spezialisiert`, nm: spec[0][0][1], logo: spec[0][1][0],
    vis: `<span class="tki-lq"><i style="left:${(100 * Math.min(1, Math.log2(spec[0][1][2]) / 3) / 2 + 50).toFixed(0)}%"></i><u></u></span>`, sub: 'so viel Gewicht wie bei den anderen FH, 2022–2026' });
  const lehre = big.filter((x) => share(x, 2) >= 0.2).sort((a, c) => share(c, 2) - share(a, 2));
  if (lehre[0]) { const m = lehre[0][5].mix; H.push({ k: 'lehre', i: ix(lehre[0]), big: `${fmt(share(lehre[0], 2) * 100)} %`, lab: 'aus der Lehre getragen', nm: lehre[0][1],
    vis: `<span class="tki-mix">${MIX.map(([, c], j) => (m[j] ? `<i style="flex:${m[j]};background:${c}"></i>` : '')).join('')}</span>`, sub: 'studentische Abschlussarbeiten' }); }
  const proj = big.filter((x) => share(x, 0) >= 0.4).sort((a, c) => share(c, 0) - share(a, 0));
  if (proj[0]) { const m = proj[0][5].mix; H.push({ k: 'geld', i: ix(proj[0]), big: `${fmt(share(proj[0], 0) * 100)} %`, lab: 'am stärksten projektgetrieben', nm: proj[0][1],
    vis: `<span class="tki-mix">${MIX.map(([, c], j) => (m[j] ? `<i style="flex:${m[j]};background:${c}"></i>` : '')).join('')}</span>`, sub: proj[0][5].fund?.[0] ? `Projekte, meist von ${proj[0][5].fund[0][0]}` : 'Anteil Projekte' }); }
  const med = big.filter((x) => x[5]?.chf?.[2] >= 5 && x[5].chf[1]).sort((a, c) => c[5].chf[1] - a[5].chf[1]);
  if (med.length > 1) H.push({ k: 'chf', i: ix(med[0]), big: `${fmt(med[0][5].chf[1] / 1e3)}'000`, lab: 'CHF je Projekt – grösste Projekte', nm: med[0][1],
    vis: `<span class="tki-cmp">${bar(1, '#2f8a57')}${bar(med.at(-1)[5].chf[1] / med[0][5].chf[1], '#9cc8ae')}</span>`, sub: `kleinste: «${med.at(-1)[1]}» ${fmt(med.at(-1)[5].chf[1] / 1e3)}'000 (Median)` });
  const HC = { trend: '#c4561a', fh: '#3d6fb0', spec: '#c4561a', lehre: '#a8861a', geld: '#3d7bbf', chf: '#2f8a57' };
  const row = (x, k) => { const p = x[5] || {}, m = p.mix || [0, 0, 0], mt = Math.max(1, m[0] + m[1] + m[2]);
    return `<div class="tks-r" data-i="${k}" tabindex="0" role="button" aria-expanded="false"><b><span class="tks-cv" aria-hidden="true"></span><span class="tks-nm">${esc(x[1])}</span><span class="tks-more">Details</span></b>
      <span class="tk-sub-n"><i style="width:${(100 * x[2] / mx).toFixed(1)}%;background:${tkCol(x[4])}"></i><em>${fmt(x[2])}</em></span>
      <span class="tks-fh">${(p.fh || []).slice(0, 4).map((f) => `<span data-tip="${esc(`${fk(f[0])}: ${fmt(f[1])} Objekte (${fmt(100 * f[1] / x[2])} %)${f[2] ? ` · Spezialisierung ${fmt(f[2], 1)}` : ''}`)}">${signetImg(`org:${f[0]}`, 32) || esc(fk(f[0]))}<small>${fmt(100 * f[1] / x[2])}%</small></span>`).join('')}</span>
      <span class="tks-mix" data-tip="${esc(MIX.map(([l], i) => `${l} ${fmt(m[i])} (${fmt(100 * m[i] / mt)} %)`).join(' · '))}">${MIX.map(([, c], i) => (m[i] ? `<i style="flex:${m[i]};background:${c}"></i>` : '')).join('')}</span>
      <span class="tk-sub-p">${x[3].map((v, i) => `<i style="height:${(2 + 22 * v / pm).toFixed(1)}px" data-tip="${esc(`${x[1]} ${d.per[i]}: ${fmt(v)}`)}"></i>`).join('')}</span>
      <span class="tk-sub-t" style="color:${x[4] == null ? '#8b97a1' : x[4] >= 0 ? '#b5470f' : '#2a6db5'}">${x[4] == null ? '–' : `${x[4] >= 0 ? '+' : '−'}${fmt(Math.abs(x[4]) * 100)} %`}</span></div><div class="tks-x" hidden></div>`; };
  b.innerHTML = `${H.length ? `<div class="tki">${H.map((h) => `<button type="button" class="tki-c" data-open="${h.i}" style="--hc:${HC[h.k]}" title="Klick öffnet den Schwerpunkt">
      <span class="tki-t">${h.logo ? signetImg(`org:${h.logo}`, 30) || '' : ''}<b>${h.big}</b><span>${esc(h.lab)}</span></span>${h.vis}
      <span class="tki-nm">${esc(h.nm)}</span><small>${esc(h.sub)}</small></button>`).join('')}</div>` : ''}
    <div class="tks-hd"><span class="tks-hd1">Schwerpunkt <button type="button" class="tks-all" aria-pressed="false">alle aufklappen</button></span><span>Objekte</span><span>führende FH</span><span>Projekte · Publ. · Arbeiten</span><span>${d.per.map((p) => `<i>${esc(p.slice(2, 4))}</i>`).join('')}</span><span>Trend</span></div>
    ${S.map(row).join('')}
    <p class="tk-note">▸ Klick auf einen Schwerpunkt (oder «alle aufklappen») zeigt Hochschulen, Geldgeber, Institute und neueste Projekte. Ein Objekt kann zu zwei Schwerpunkten gehören. Ohne Schwerpunkt: ${fmt(d.sub_rest)} Objekte (${fmt(100 * d.sub_rest / tot)} %).</p>`;
  const detail = (x) => { const p = x[5] || {}, fmx = Math.max(1, ...(p.fh || []).map((f) => f[1])), umx = Math.max(1, ...(p.units || []).map((u) => u[3])), fsum = (p.fund || []).reduce((a, f) => a + f[1], 0) || 1;
    return `<div class="tks-d"><div class="tks-fc"><h4>Hochschulen</h4>${(p.fh || []).map((f) => `<div class="tks-b" data-tip="${esc(`${fk(f[0])} im Schwerpunkt «${x[1]}»: ${fmt(f[1])} Objekte (${fmt(100 * f[1] / x[2])} % des Schwerpunkts)${f[2] ? ` · ${fmt(f[2], 1)}× so viel Gewicht wie bei den anderen (2022–2026)` : ''}`)}"><span>${signetImg(`org:${f[0]}`, 28) || ''}${esc(fk(f[0]))}</span><i><b style="width:${(100 * f[1] / fmx).toFixed(0)}%"></b></i><em>${fmt(f[1])}</em>${f[2] ? `<small style="color:${tkLqCol(f[2])}" title="Spezialisierung">${fmt(f[2], 1)}×</small>` : '<small></small>'}</div>`).join('')}</div>
      <div class="tks-ic"><h4>Institute</h4>${(p.units || []).map((u) => `<div class="tks-b" data-uf="${esc(u[2])}"><span>${signetImg(`org:${u[2]}`, 28) || ''}<button type="button" class="pv-u tk-unb" data-lv="auto" data-v="${esc(u[1] || u[0])}" title="${esc(u[1] || u[0])}">${esc(uKurz1(u[1] || u[0]))}</button></span><i data-tip="${esc(`${u[1] || u[0]} (${fk(u[2])}): ${fmt(u[3])} Objekte im Schwerpunkt «${x[1]}»`)}"><b style="width:${(100 * u[3] / umx).toFixed(0)}%;background:#2f8a57"></b></i><em>${fmt(u[3])}</em><small></small></div>`).join('') || '<p class="muted small">keine Institute zugeordnet</p>'}
        <h4 class="tks-nh">Neueste Projekte</h4><ul class="tks-new">${(p.new || []).map((z, i) => `<li data-n="${i}" data-tip="${esc(`${z[1] || ''} · ${fk(z[6])}${z[2] ? ` · ${z[2]}` : ''}
${z[0]}
Klick öffnet das Projekt im Seitenfenster`)}"><span class="tk-y">${z[1] || ''}</span><span>${esc(z[0])}</span>${signetImg(`org:${z[6]}`, 28) || ''}</li>`).join('') || '<li class="muted small">keine Projekte</li>'}</ul>
        <a class="tks-go" href="#/themenkarte/${x[0].replace(/^sp-/, '')}" hidden></a></div>
      <div class="tks-rc"><h4>Geldgeber und Projektgrösse</h4>${tksSize(p)}
        <p class="tks-fl">${(p.fund || []).map(([g, v]) => `<span><i style="background:${(TK_FUND.find((z) => z[0] === g) || [, '#c3cad1'])[1]}"></i>${esc(g)} ${fmt(100 * v / fsum)} %</span>`).join('')}</p>
        ${p.chf?.[2] ? `<p class="tks-chf"><b>${fmt(p.chf[0] / 1e6, 1)} Mio. CHF</b> bewilligt · Median ${fmt(p.chf[1] / 1e3)}'000 CHF <small>· Betrag bekannt für ${fmt(p.chf[2])}${p.np ? ` von ${fmt(p.np)}` : ''} Projekten (v. a. Innosuisse, SNF, EU)</small></p>` : ''}</div></div>`; };
  b.addEventListener('click', (e) => { const oc = e.target.closest('.tki-c'); if (oc) { const r = b.querySelector(`.tks-r[data-i="${oc.dataset.open}"]`);
      if (r.getAttribute('aria-expanded') !== 'true') r.click(); r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('tks-flash'); setTimeout(() => r.classList.remove('tks-flash'), 1400); return; }
    const li = e.target.closest('.tks-new li[data-n]'); if (li) { const x = S[+li.closest('.tks-x').previousElementSibling.dataset.i], z = x[5].new[+li.dataset.n]; openPersonProject(z, z[6], li); return; }
    const r = e.target.closest('.tks-r'); if (!r) return; const x = S[+r.dataset.i], box = r.nextElementSibling, on = box.hidden;
    b.querySelectorAll('.tks-x').forEach((y) => { y.hidden = true; y.previousElementSibling.setAttribute('aria-expanded', 'false'); });
    if (on) { box.innerHTML = detail(x); box.hidden = false; r.setAttribute('aria-expanded', 'true'); } });
  b.addEventListener('keydown', (e) => { const r = e.target.closest('.tks-r'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); } });
  const rowTip = (x) => { const p = x[5] || {}, m = p.mix || [0, 0, 0], mt = Math.max(1, m[0] + m[1] + m[2]), pk = x[3].indexOf(Math.max(...x[3]));
    const fs = (p.fh || []).slice(0, 4), fmx = Math.max(1, ...fs.map((z) => z[1])), fu = (p.fund || [])[0], fsum = (p.fund || []).reduce((a2, z) => a2 + z[1], 0) || 1;
    return `<div class="tk-tip"><div class="tk-tip-h"><span><b>${esc(x[1])}</b> · Schwerpunkt in ${esc(d.l)}</span><em>${fmt(x[2])}</em></div>
      <div class="tk-tip-s">${fmt(100 * x[2] / tot)} % aller Objekte im Thema · ${x[4] == null ? 'zu wenig Daten für einen Trend' : `Anteil ${tkTP()}: <b style="color:${x[4] >= 0 ? '#f0a070' : '#8fb8ea'}">${x[4] >= 0 ? '+' : '−'}${fmt(Math.abs(x[4]) * 100)} %</b>`} · am aktivsten ${esc(d.per[pk] || '')}</div>
      <span class="tk-tip-bar">${MIX.map(([, c], i) => (m[i] ? `<i style="flex:${m[i]};background:${c}"></i>` : '')).join('')}</span>
      <div class="tk-tip-lg">${MIX.map(([l, c], i) => `<span><i style="background:${c}"></i>${l} <b>${fmt(m[i])}</b></span>`).join('')}</div>
      ${fs.length ? `<div class="tk-tip-t">Führende Hochschulen</div>${fs.map((z) => `<div class="tk-tip-sp"><span>${esc(fk(z[0]))}${z[2] ? ` <small style="opacity:.7">${fmt(z[2], 1)}×</small>` : ''}</span><i><b style="width:${(100 * z[1] / fmx).toFixed(0)}%"></b></i><em>${fmt(z[1])}</em></div>`).join('')}` : ''}
      ${fu ? `<div class="tk-tip-s" style="margin-top:6px">Meist finanziert von ${esc(fu[0])} (${fmt(100 * fu[1] / fsum)} % der Projekte)${p.chf?.[2] ? ` · typisch ${fmt(p.chf[1] / 1e3)}'000 CHF je Projekt` : ''}</div>` : ''}
      ${(p.units || [])[0] ? `<div class="tk-tip-s">Aktivstes Institut: ${esc(p.units[0][1] || p.units[0][0])} (${esc(fk(p.units[0][2]))})</div>` : ''}
      <div class="tk-tip-s" style="margin-top:6px;opacity:.8">Klick klappt auf: Hochschulen, Geldgeber, Institute, neueste Projekte</div></div>`; };
  b.addEventListener('mousemove', (e) => { const t = e.target.closest('[data-tip]'); if (t) { showTip(esc(t.dataset.tip).replace(/\n/g, '<br>'), e); return; }
    const r = e.target.closest('.tks-r'); if (r) showTip(rowTip(S[+r.dataset.i]), e); else tip.hidden = true; });
  b.querySelector('.tks-all').onclick = (e) => { e.stopPropagation(); const bt = e.currentTarget, open = bt.getAttribute('aria-pressed') !== 'true';
    b.querySelectorAll('.tks-r').forEach((r) => { const box = r.nextElementSibling; if (open) { box.innerHTML = detail(S[+r.dataset.i]); box.hidden = false; } else box.hidden = true; r.setAttribute('aria-expanded', open); });
    bt.setAttribute('aria-pressed', open); bt.textContent = open ? 'alle zuklappen' : 'alle aufklappen'; };
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
}

// FH specialisation profile (K-THM-03): log scale 1/8 … 8, centre = the other FHs; one data file per period
const TKX = (q, W) => { const v = Math.max(-3, Math.min(3, Math.log2(Math.max(0.01, q)))); return W * (v + 3) / 6; };
const tkLqCol = (q, un) => (un ? '#b4bdc5' : q >= 1.3 ? '#d0581a' : q <= 0.77 ? '#2a6db5' : '#8b97a1');
function tkProfile(b, P, byId) {
  b.classList.add('hover-zone');
  // the profile follows the global selection (Auswahl: Hochschule); no hidden default
  let cur = P.fhs.some((f) => f[0] === GS.fh) ? GS.fh : '';
  const fkOf = (f) => P.fhs.find((x) => x[0] === f);
  let open = null, ind = localStorage.getItem('tk-ind') || 'alle', per = 0; const PP = { 0: P };
  const IND = { alle: ['Alle', 'Objekte'], proj: ['Projekte', 'Projekte'], pub: ['Publikationen', 'Publikationen'], ab: ['Abschlussarbeiten', 'Abschlussarbeiten'], stu: ['Studiengänge', 'Studiengänge (heutiges Angebot)'], wb: ['Weiterbildung', 'Weiterbildungen (heutiges Angebot)'] };
  const H = 26, sMin = 5, spMin = 3;
  const axis = `<div class="tkp-ax"><span></span><span class="tkp-axs">${[0.125, 0.25, 0.5, 1, 2, 4, 8].map((q) => `<i style="left:${(100 * TKX(q, 1)).toFixed(1)}%">${q < 1 ? `1/${1 / q}` : q}${q === 1 ? '<br><small>wie die anderen</small>' : ''}</i>`).join('')}</span><span></span></div>`;
  const strip = (items, cls = '') => { const mx = Math.max(1, ...items.map((x) => x.n));
    return `<svg class="tkp-s ${cls}">${[0.25, 0.5, 2, 4].map((q) => `<line class="g" x1="${TKX(q, 100)}%" x2="${TKX(q, 100)}%" y1="0" y2="${H}"/>`).join('')}<line class="c" x1="${TKX(1, 100)}%" x2="${TKX(1, 100)}%" y1="0" y2="${H}"/>
      ${items.sort((a, c) => c.n - a.n).map((x) => `<circle class="tkp-d${x.on ? ' on' : ''}" data-k="${x.k}" data-id="${x.id}" cx="${TKX(x.q, 100).toFixed(2)}%" cy="${H / 2}" r="${(3 + 8 * Math.sqrt(x.n / mx)).toFixed(1)}" fill="${tkLqCol(x.q, x.un)}"/>`).join('')}</svg>`; };
  let T, S; const use = (p) => { per = p; P = PP[p]; T = Object.fromEntries(P.themen.map((t) => [t[0], t])); S = P.sp; }; use(0);
  const nNow = (k) => PP[0].fhs.find((x) => x[0] === cur)?.[2][k] || 0;  // offers exist only in the newest file
  const setPer = async (p) => { PP[p] ??= await fetch(`data/themen/fh_profil_${p}.json`).then((r) => r.json()).catch(() => null); if (PP[p]) { use(p); draw(); } };
  const draw = () => {
    TK._fh = cur; tkState();
    if (!cur) { b.innerHTML = `<div class="tkp-pick" role="tablist">${P.fhs.map(([f, k]) => `<button type="button" role="tab" data-f="${f}" aria-selected="false">${signetImg(`org:${f}`, 36) || ''}<span>${esc(k)}</span></button>`).join('')}</div>
      <p class="tkp-none">Wählen Sie oben eine Hochschule: Das Profil zeigt dann, in welchen Themen sie mehr oder weniger Gewicht setzt als die anderen.</p>`; return; }
    if (per && (ind === 'stu' || ind === 'wb')) use(0); if (!fkOf(cur)[2][ind]) ind = 'alle'; localStorage.setItem('tk-ind', ind);
    const fk = fkOf(cur);
    const F = P.felder.filter((f) => f[2][ind][cur]).sort((a, c) => c[2][ind][cur][0] - a[2][ind][cur][0]);
    const rows = F.map((f) => { const ts = P.themen.filter((t) => t[2] === f[0] && t[3][ind][cur] && t[3][ind][cur][0] >= sMin).map((t) => ({ k: 't', id: t[0], n: t[3][ind][cur][0], q: t[3][ind][cur][1], un: t[3][ind][cur][2], on: open === t[0] }));
      const fq = f[2][ind][cur][1];
      let r = `<div class="tkp-r"><span class="tkp-l"><a href="#/themenkarte/${f[0]}">${esc(f[1])}</a><b style="color:${tkLqCol(fq)}">${fmt(fq, 1)}</b></span>${strip(ts)}<span class="tkp-n">${fmt(f[2][ind][cur][0])}</span></div>`;
      if (open && T[open]?.[2] === f[0]) { const t = T[open], sp = S.filter((x) => x[2] === open && x[3][ind][cur] && x[3][ind][cur][0] >= spMin).map((x) => ({ k: 's', id: x[0], n: x[3][ind][cur][0], q: x[3][ind][cur][1], un: x[3][ind][cur][2], l: x[1] }));
        r += `<div class="tkp-r tkp-sub"><span class="tkp-l"><a href="#/themenkarte/${t[0]}">↳ ${esc(t[1])}</a><b style="color:${tkLqCol(t[3][ind][cur][1])}">${fmt(t[3][ind][cur][1], 1)}</b></span>${sp.length ? strip(sp.map((x) => ({ ...x })), 'sp') : '<span class="muted small">keine Schwerpunkte für dieses Thema</span>'}<span class="tkp-n">${fmt(t[3][ind][cur][0])}</span></div>
          ${sp.length ? `<div class="tkp-chips">${sp.sort((a, c) => c.q - a.q).map((x) => `<span style="--c:${tkLqCol(x.q, x.un)}"><b>${fmt(x.q, 1)}</b>${esc(x.l)} <small>${fmt(x.n)}</small></span>`).join('')}<a href="#/themenkarte/${t[0]}">Themenradar öffnen →</a></div>` : ''}`; }
      return r; }).join('');
    // strongest specialisations in context of all FH
    const top = P.themen.filter((t) => t[3][ind][cur] && t[3][ind][cur][0] >= 10 && !t[3][ind][cur][2]).sort((a, c) => c[3][ind][cur][1] - a[3][ind][cur][1]).slice(0, 9);
    const ctx = top.map((t) => { const others = Object.entries(t[3][ind]).filter(([f, v]) => v[0] >= sMin);
      return `<li data-id="${t[0]}"><a href="#/themenkarte/${t[0]}">${esc(t[1])}</a><span class="tkp-cx">${[0.5, 2].map((q) => `<i class="g" style="left:${(100 * TKX(q, 1)).toFixed(1)}%"></i>`).join('')}<i class="c" style="left:${(100 * TKX(1, 1)).toFixed(1)}%"></i>${others.map(([f, v]) => `<em class="${f === cur ? 'me' : ''}" style="left:${(100 * TKX(v[1], 1)).toFixed(1)}%" data-tipf="${f}"></em>`).join('')}</span><b>${fmt(t[3][ind][cur][1], 1)}</b></li>`; }).join('');
    b.innerHTML = `<div class="tkp-pick" role="tablist">${P.fhs.map(([f, k]) => `<button type="button" role="tab" data-f="${f}" aria-selected="${f === cur}">${signetImg(`org:${f}`, 36) || ''}<span>${esc(k)}</span></button>`).join('')}</div>
      <div class="tkp-ind" role="group" aria-label="Indikator">${Object.entries(IND).map(([k, v]) => `<button type="button" data-ind="${k}" aria-pressed="${k === ind}" ${(fk[2][k] ?? nNow(k)) ? '' : 'disabled title="Für diese Hochschule keine Daten"'}>${v[0]} <small>${fmt(fk[2][k] ?? nNow(k))}</small></button>`).join('')}</div>
      <div class="tkp-ind tkp-per" role="group" aria-label="Zeitraum">${[5, 3].map((n) => `<span>${n} Jahre</span>${P.per.map(([l, y], i) => (y === n ? `<button type="button" data-per="${i}" aria-pressed="${i === per && ind !== 'stu' && ind !== 'wb'}" ${ind === 'stu' || ind === 'wb' ? 'disabled' : ''}>${l}</button>` : '')).join('')}`).join('')}</div>
      <div class="tkp-g"><div><div class="tkp-head"><b>${esc(fk[1])}</b> · ${fmt(fk[2][ind])} ${IND[ind][1]}${ind === 'stu' || ind === 'wb' ? '' : ` ${P.zeitraum}${ind === 'alle' ? ', mit heutigem Studien- und Weiterbildungsangebot' : ''}`} · grau = kein belegter Unterschied</div>${axis}${rows}</div>
      <aside><h4>Stärkste Spezialisierungen</h4><p class="tk-note" style="margin:0 0 8px">Belegte Unterschiede ab 10 Objekten; grau = die anderen Fachhochschulen, farbig = ${esc(fk[1])}</p><ul class="tkp-top">${ctx}</ul></aside></div>`;
  };
  const tipFor = (k, id) => {
    const row = k === 't' ? T[id] : S.find((x) => x[0] === id); if (!row) return '';
    const all = Object.entries(row[3][ind]).filter(([, v]) => v[0] >= (k === 't' ? sMin : spMin)).sort((a, c) => c[1][1] - a[1][1]);
    const me = row[3][ind][cur], rank = all.findIndex(([f]) => f === cur) + 1;
    const fk = (f) => P.fhs.find((x) => x[0] === f)?.[1] || f;
    const sps = k === 't' ? S.filter((x) => x[2] === id && x[3][ind][cur] && x[3][ind][cur][0] >= spMin).sort((a, c) => c[3][ind][cur][1] - a[3][ind][cur][1]).slice(0, 3) : [];
    return `<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${cur}`, 40) || ''}<span><b>${esc(row[1])}</b></span></div>
      <div class="tk-tip-s">${k === 's' ? 'Schwerpunkt · ' : ''}${fmt(me[0])} Objekte · ${fmt(me[1], 1)}× so viel Gewicht wie bei den anderen${me[2] ? ' (nicht belegt)' : ''}${rank ? ` · Rang ${rank} von ${all.length} FH` : ''}</div>
      ${all.map(([f, v]) => `<div class="tkp-tr${f === cur ? ' me' : ''}"><span>${esc(fk(f))}</span><i><em style="left:${(100 * TKX(v[1], 1)).toFixed(1)}%;background:${tkLqCol(v[1])}"></em><u style="left:${(100 * TKX(1, 1)).toFixed(1)}%"></u></i><b>${fmt(v[1], 1)}</b></div>`).join('')}
      ${sps.length ? `<div class="tk-tip-t">Stärkste Schwerpunkte</div>${sps.map((x) => `<div class="tkp-tr"><span>${esc(x[1])}</span><i><em style="left:${(100 * TKX(x[3][ind][cur][1], 1)).toFixed(1)}%;background:${tkLqCol(x[3][ind][cur][1])}"></em><u style="left:${(100 * TKX(1, 1)).toFixed(1)}%"></u></i><b>${fmt(x[3][ind][cur][1], 1)}</b></div>`).join('')}` : ''}
      <div class="tk-tip-s" style="margin-top:6px">${k === 't' ? 'Klick: Schwerpunkte zeigen' : 'Schwerpunkt im Thema'}</div></div>`;
  };
  b.addEventListener('click', (e) => { const pb = e.target.closest('[data-per]'); if (pb) { if (!pb.disabled) setPer(+pb.dataset.per); return; } const ib = e.target.closest('.tkp-ind button'); if (ib && !ib.disabled) { ind = ib.dataset.ind; open = null; draw(); return; }
    const p = e.target.closest('.tkp-pick button'); if (p) { cur = cur === p.dataset.f ? '' : p.dataset.f; open = null; gsSet({ fh: cur }, { silent: true }); draw(); return; }
    const d = e.target.closest('.tkp-d'); if (d && d.dataset.k === 't') { open = open === d.dataset.id ? null : d.dataset.id; tip.hidden = true; draw(); } });
  b.addEventListener('mousemove', (e) => { const d = e.target.closest('.tkp-d'); if (d) { showTip(tipFor(d.dataset.k, d.dataset.id), e); return; }
    const m = e.target.closest('[data-tipf]'); if (m) { const li = m.closest('li'), t = T[li.dataset.id], v = t[3][ind][m.dataset.tipf]; showTip(`<b>${esc(P.fhs.find((x) => x[0] === m.dataset.tipf)?.[1] || '')}</b> · ${esc(t[1])}<br>${fmt(v[1], 1)}× so viel Gewicht wie bei den anderen${v[2] ? ' (nicht belegt)' : ''} · ${fmt(v[0])} Objekte`, e); return; }
    const li = e.target.closest('.tkp-top li'); if (li) { showTip(tipFor('t', li.dataset.id), e); return; }
    tip.hidden = true; });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
  TK._fhSet = (f) => { cur = P.fhs.some((x) => x[0] === f) ? f : ''; open = null; draw(); };
  draw();
}

// ---------- Studium und Weiterbildung: offers per institution, department and topic (UC-ST-01; K-ANG-01/02)
let AN = null; const AN_TXT = {};
const AN_ST = [['Bachelor', '#1f5fa8', 'S'], ['Master', '#0a7ea4', 'S'], ['Lehrdiplom', '#6aa6d6', 'S'], ['Doktorat', '#9cc2e2', 'S'], ['MAS', '#8a3b8f', 'W'], ['MBA/EMBA', '#b5476b', 'W'], ['DAS', '#c27bc6', 'W'], ['CAS', '#e0a9e0', 'W'], ['Kurs', '#c9a227', 'K'], ['andere', '#c3cad1', 'K']];
const AN_COL = Object.fromEntries(AN_ST.map(([k, c]) => [k, c]));
const AN_GRP = { S: 'Studium', W: 'Weiterbildung', K: 'Kurse und anderes' };
const AN_LANG = { de: 'Deutsch', fr: 'Französisch', it: 'Italienisch', en: 'Englisch' };
const anKurz = (f) => orgById(`org:${f}`)?.kurz || f.toUpperCase();
async function anLoad() {
  if (AN) return AN;
  const d = await fetch('data/angebote.json').then((r) => r.json());
  const F = d.felder, ix = Object.fromEntries(F.map((k, i) => [k, i]));
  d.rows = d.zeilen.map((z) => Object.fromEntries(F.map((k) => [k, z[ix[k]]])));
  d.rows.forEach((r) => { r.uh = isUH(orgById(`org:${r.org}`)); r.felder = [...new Set(r.th.map((t) => d.themen[t]?.[1]).filter(Boolean))]; r.lc = `${r.titel} ${r.ab || ''} ${d.deps[r.dep] || ''} ${r.ort}`.toLowerCase(); });
  AN = d; return d;
}
async function pageAngebote(a, b2) {
  const D0 = await anLoad(); let D = D0;
  if (a && a !== '-') gsSet({ fh: a }, { silent: true }); if (b2 && !b2.startsWith('fb:')) gsSet({ th: b2 }, { silent: true });
  a = a && a !== '-' ? a : GS.fh; b2 = b2 || GS.th;
  const ks = gsKts();
  if (ks) { await loadGeo(); const FK = await gsFhKt();
    D = { ...D0, rows: D0.rows.filter((r) => { if (r._kt === undefined) r._kt = gsPlaceKt(r.ort); const k = r._kt || FK[r.org]; return k && [...k].some((x) => ks.has(x)); }) }; }
  const R = D.rows, FH = R.filter((r) => !r.uh), st = (k) => FH.filter((r) => (AN_ST.find((x) => x[0] === r.stufe) || [])[2] === k).length;
  const nFh = new Set(FH.map((r) => r.org)).size;
  main.innerHTML = band('<a href="#/">Start</a> › Angebot', 'Angebot · Studium und Weiterbildung', 'Was kann man an den Fachhochschulen studieren?',
    `${fmt(FH.length)} Studiengänge, Weiterbildungen und Kurse an ${nFh} Fachhochschulen – nach Stufe, Departement und Thema. Zum Vergleich auch die universitären Hochschulen. Jeder Eintrag verlinkt auf die offizielle Seite.`)
    + `<div class="wrap page" id="an-root"><div class="an-kpis">
      <div><b>${fmt(st('S'))}</b><span>Studiengänge<br><small>Bachelor, Master, Lehrdiplom</small></span></div>
      <div><b>${fmt(st('W'))}</b><span>Weiterbildungen<br><small>MAS, MBA, DAS, CAS</small></span></div>
      <div><b>${fmt(st('K'))}</b><span>Kurse und weitere<br><small>kürzer als ein CAS</small></span></div>
      <div><b>${fmt(100 * FH.filter((r) => r.dep).length / Math.max(1, FH.length))} %</b><span>einem Departement<br><small>zugeordnet</small></span></div>
      <div><b>${fmt(100 * FH.filter((r) => r.th.length).length / Math.max(1, FH.length))} %</b><span>mit Thema<br><small>aus Titel und Beschreibung</small></span></div></div>
      <div id="an-c1"></div><div id="an-c1b"></div><div id="an-c2"></div><div id="an-c3"></div></div>`;
  const fb0 = b2 && b2.startsWith('fb:') ? b2.slice(3) : ''; if (fb0) b2 = GS.th;
  const S = { fb: fb0, org: a && a !== '-' ? a : '', th: b2 && !b2.startsWith('kompass-') ? b2 : '', feld: b2 && b2.startsWith('kompass-') ? b2 : '', stufe: '', grp: '', spr: '', form: '', zeit: '', q: '', n: 40, uh: false };
  const SRCL = `Quellen: swissuniversities (studyprogrammes.ch) und SDBB (berufsberatung.ch) · Katalog vom ${esc((D.stand || '').split('-').reverse().join('.'))}`;
  card($('#an-c1'), { title: 'Angebot je Hochschule', sub: 'Studiengänge, Weiterbildungen und Kurse nach Stufe. Klick auf eine Farbe zeigt die Angebote dieser Stufe, Klick auf die Hochschule das ganze Angebot.', kz: ['K-ANG-01'], src: ['studyprogrammes', 'sdbb-weiterbildung'], srcline: SRCL,
    draw: (b) => anByOrg(b, D, S, apply), table: () => { const O = anOrgs(R, S.uh); return tableHtml(['Hochschule', ...AN_ST.map((x) => x[0]), 'Total'], O.map(([f, L]) => [anKurz(f), ...AN_ST.map(([k]) => L.filter((r) => r.stufe === k).length), L.length])); } });
  card($('#an-c1b'), { title: 'Angebot je Fachbereich', sub: 'Fachbereiche des BFS, wie bei Studierenden und Finanzen. Zuordnung über das Departement, sonst über die Themen des Angebots. Klick auf eine Farbe zeigt die Angebote dieser Stufe, sonst den ganzen Fachbereich.', kz: ['K-ANG-01'], src: ['studyprogrammes', 'sdbb-weiterbildung'], srcline: SRCL,
    draw: (b) => anFbBars(b, D, S, apply), table: () => tableHtml(['Fachbereich', ...AN_ST.map((x) => x[0]), 'Total'], anFbs(D).map(([k]) => { const L = FH.filter((r) => r.fb === k); return [fbLabel(k), ...AN_ST.map(([st]) => L.filter((r) => r.stufe === st).length), L.length]; })) });
  card($('#an-c2'), { title: 'Wo wird welches Themenfeld gelehrt?', sub: 'Angebote je Themenfeld und Fachhochschule. Farbe = Anteil am Angebot der Hochschule (Spalte), so werden Schwerpunkte sichtbar. Klick auf eine Zelle öffnet das Seitenfenster.', kz: ['K-ANG-02'], src: ['studyprogrammes', 'sdbb-weiterbildung'], srcline: `${SRCL} · Themen: Ontologie (ADR-014)`,
    draw: (b) => anMatrix(b, D, S, apply), table: () => { const O = anOrgs(FH, false).slice(0, 12); return tableHtml(['Themenfeld', ...O.map(([f]) => anKurz(f))], Object.entries(D.themenfelder).map(([k, l]) => [l, ...O.map(([, L]) => L.filter((r) => r.felder.includes(k)).length)])); } });
  card($('#an-c3'), { title: 'Angebote finden', sub: '', kz: ['K-ANG-01', 'K-ANG-02'], src: ['studyprogrammes', 'sdbb-weiterbildung'], srcline: SRCL,
    draw: (b) => anList(b, D, S) });
  function apply(patch, scroll = true) { Object.assign(S, patch, { n: 40 }); anGsSync(S); anListRender(D, S); anByOrgMark(S); if (scroll) $('#an-c3').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
// BFS Fachbereich of an offer (pipelines/weiterbildung/angebot_fachbereich.py)
const AN_FBR = { 'R-ANG-03': 'über das Departement', 'R-ANG-04': 'über Departement und Themen', 'R-ANG-05': 'über die Themen', 'R-ANG-06': 'über die Kategorie der Quelle' };
const anFbs = (D) => { const m = {}; D.rows.forEach((r) => { if (!r.uh && r.fb) m[r.fb] = (m[r.fb] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
function anFbBars(b, D, S, apply) {
  b.classList.add('hover-zone');
  const FH = D.rows.filter((r) => !r.uh), G = anFbs(D), mx = Math.max(1, ...G.map((x) => x[1]));
  const none = FH.filter((r) => !r.fb), multi = none.filter((r) => r.fbk?.length > 1).length;
  b.innerHTML = `<div class="an-bars an-fbb">${G.map(([k, n]) => { const L = FH.filter((r) => r.fb === k);
    return `<button type="button" class="an-br an-fbr" data-fb="${esc(k)}"><span class="an-bl">${fbIcon(k, 18)}<span>${esc(fbLabel(k))}</span></span>
      <span class="an-bt" style="width:${(100 * n / mx).toFixed(1)}%">${AN_ST.map(([st, col]) => { const v = L.filter((r) => r.stufe === st).length; return v ? `<i data-st="${esc(st)}" style="flex:${v};background:${col}"></i>` : ''; }).join('')}</span><em>${fmt(n)}</em></button>`; }).join('')}</div>
    <p class="tk-note">${fmt(FH.length - none.length)} von ${fmt(FH.length)} Angeboten (${fmt(100 * (FH.length - none.length) / Math.max(1, FH.length))} %) einem Fachbereich zugeordnet; ${fmt(multi)} passen zu mehreren, ${fmt(none.length - multi)} ohne Hinweis (meist Kurse ohne Departement). Farben = Stufe wie oben.</p>`;
  b.addEventListener('mousemove', (e) => { const r = e.target.closest('.an-fbr'); if (!r) { tip.hidden = true; return; } const k = r.dataset.fb, L = FH.filter((x) => x.fb === k);
    const fh = {}; L.forEach((x) => { fh[x.org] = (fh[x.org] || 0) + 1; }); const fl = Object.entries(fh).sort((a, c) => c[1] - a[1]).slice(0, 6), fmx = fl[0]?.[1] || 1;
    const rg = {}; L.forEach((x) => { rg[x.fbr] = (rg[x.fbr] || 0) + 1; });
    const sc = AN_ST.map(([st, col]) => [st, col, L.filter((x) => x.stufe === st).length]).filter((x) => x[2]);
    showTip(`<div class="tk-tip"><div class="tk-tip-h">${fbIcon(k, 22)}<span><b>${esc(fbLabel(k))}</b></span><em>${fmt(L.length)}</em></div>
      <span class="tk-tip-bar">${sc.map(([, col, n]) => `<i style="flex:${n};background:${col}"></i>`).join('')}</span><div class="tk-tip-lg">${sc.map(([st, col, n]) => `<span><i style="background:${col}"></i>${esc(st)} <b>${fmt(n)}</b></span>`).join('')}</div>
      <div class="tk-tip-t">Fachhochschulen</div>${fl.map(([f, n]) => `<div class="tk-tip-sp"><span>${esc(anKurz(f))}</span><i><b style="width:${(100 * n / fmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}
      <div class="tk-tip-s" style="margin-top:6px">Zuordnung: ${Object.entries(rg).sort((a, c) => c[1] - a[1]).map(([k2, n]) => `${esc(AN_FBR[k2] || k2)} ${fmt(n)}`).join(' · ')}</div>${anSegHint(e, L, fbLabel(k))}</div>`, e); });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
  b.addEventListener('click', (e) => { const r = e.target.closest('.an-fbr'); if (!r) return; tip.hidden = true; b.querySelectorAll('.an-fbr.on').forEach((x) => x.classList.remove('on')); r.classList.add('on'); const st = e.target.closest('[data-st]')?.dataset.st; if (st) anThOpen(`fb:${r.dataset.fb}`, { st, apply }, r); else anFbOpen(D, r.dataset.fb, apply, r); });
}
// what a click does under the pointer: a colour segment opens the offers of that stage, the rest of the row the whole card
const anSegHint = (e, L, wer) => { const st = e.target.closest('[data-st]')?.dataset.st; return `<div class="an-seg">Klick: ${st ? `<i style="background:${AN_COL[st]}"></i><b>${fmt(L.filter((x) => x.stufe === st).length)} × ${esc(st)}</b> · ${esc(wer)}` : `alle Angebote · ${esc(wer)}`}</div>`; };
// side panel of a Fachbereich in the offer: stages, FH, topics fields, offers
function anFbOpen(D, k, apply, from) {
  const d = drawer(), body = $('.dbody', d); d._from = from;
  const L = D.rows.map((r, i) => [r, i]).filter(([r]) => !r.uh && r.fb === k), all = D.rows.filter((r) => !r.uh).length || 1;
  const c = AN_ST.map(([st, col]) => [st, col, L.filter(([r]) => r.stufe === st).length]).filter((x) => x[2]);
  const cnt = (key) => { const m = {}; L.forEach(([r]) => [].concat(key(r) || []).forEach((x) => { if (x) m[x] = (m[x] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const bars = (arr, lab, max = 8) => { const mx = Math.max(1, ...arr.map((x) => x[1])); return arr.slice(0, max).map(([x, v]) => `<div class="tk-tip-sp"><span>${lab(x)}</span><i><b style="width:${(100 * v / mx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></div>`).join(''); };
  const fh = cnt((r) => r.org), fe = cnt((r) => r.felder), rg = cnt((r) => r.fbr), ord = Object.fromEntries(AN_ST.map(([x], i) => [x, i]));
  const rows = L.slice().sort((x, y) => (ord[x[0].stufe] ?? 99) - (ord[y[0].stufe] ?? 99) || x[0].titel.localeCompare(y[0].titel, 'de'));
  body.innerHTML = `<p class="eyebrow">Studienangebot · Fachbereich</p><div class="pd-h">${fbIcon(k, 26)}<h2 id="drawer-h">${esc(fbLabel(k))}</h2></div>
    <div class="pd-k"><span><b>${fmt(L.length)}</b>Angebote</span><span><b>${fmt(100 * L.length / all)} %</b>des FH-Angebots</span><span><b>${fh.length}</b>Fachhochschulen</span></div>
    <div class="pd-go"><button type="button" class="btn an-flt">In der Liste filtern ↓</button><a class="btn" href="#/thema/${esc(k)}">Fachbereich: Studierende und Finanzen →</a></div>
    <h3 class="an-h3">Nach Stufe</h3><span class="tk-tip-bar" style="height:10px">${c.map(([, col, v]) => `<i style="flex:${v};background:${col}"></i>`).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0 4px">${c.map(([st, col, v]) => `<button type="button" class="tka-st" data-st="${esc(st)}"><i style="background:${col}"></i>${esc(st)} <b>${fmt(v)}</b></button>`).join('')}</div>
    <h3 class="an-h3">Fachhochschulen</h3><div class="an-pb">${bars(fh, (f) => `<a href="#/org/${esc(f)}">${signetImg(`org:${f}`, 24) || ''} ${esc(anKurz(f))}</a>`, 12)}</div>
    ${fe.length ? `<h3 class="an-h3">Themenfelder</h3><div class="an-pb">${bars(fe, (x) => `<a href="#/themenkarte/${esc(x)}">${esc(D.themenfelder[x] || x)}</a>`, 6)}</div>` : ''}
    <h3 class="an-h3">Angebote (${fmt(L.length)})</h3>
    <ul class="an-pl">${rows.map(([r, i]) => `${anLi(D, r, i)}`).join('')}</ul>
    <p class="srcline">Quelle: studyprogrammes.ch (swissuniversities) und berufsberatung.ch (SDBB). Fachbereich nach BFS; Zuordnung ${rg.map(([x, v]) => `${esc(AN_FBR[x] || x)} ${fmt(v)}`).join(' · ')} (Regeln R-ANG-03 bis R-ANG-06).</p>`;
  d.hidden = false; $('#drawer-bg').hidden = false; d.scrollTop = 0;
  body.querySelectorAll('.tka-st').forEach((x) => (x.onclick = () => anThOpen(`fb:${k}`, { st: x.dataset.st, apply }, x)));
  $('.an-flt', body).onclick = () => { apply({ fb: k }); document.getElementById('an-c3')?.scrollIntoView({ behavior: 'smooth' }); };
  body.querySelectorAll('.an-pl li[data-i]').forEach((li) => { const go = () => { body.querySelectorAll('.an-pl li.sel').forEach((y) => y.classList.remove('sel')); li.classList.add('sel'); anOpen(D, D.rows[+li.dataset.i], li); };
    li.onclick = go; li.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
}
// offer of a Fachbereich as a compact block (Fachbereiche page and its side panel)
function anFbBlock(D, k) {
  const L = D.rows.filter((r) => !r.uh && r.fb === k); if (!L.length) return '<p class="small muted">Keine Angebote zugeordnet.</p>';
  const c = AN_ST.map(([st, col]) => [st, col, L.filter((r) => r.stufe === st).length]).filter((x) => x[2]);
  const fh = {}; L.forEach((r) => { fh[r.org] = (fh[r.org] || 0) + 1; }); const fl = Object.entries(fh).sort((a, b) => b[1] - a[1]).slice(0, 6), fmx = fl[0]?.[1] || 1;
  return `<p class="small" style="margin:0 0 4px"><b>${fmt(L.length)}</b> Studiengänge, Weiterbildungen und Kurse (aktueller Katalog)</p>
    <span class="tk-tip-bar" style="height:10px">${c.map(([, col, v]) => `<i style="flex:${v};background:${col}"></i>`).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0 4px">${c.map(([st, col, v]) => `<span><i style="background:${col}"></i>${esc(st)} <b>${fmt(v)}</b></span>`).join('')}</div>
    <div class="an-pb">${fl.map(([f, v]) => `<div class="tk-tip-sp"><span>${signetImg(`org:${f}`, 24) || ''} ${esc(anKurz(f))}</span><i><b style="width:${(100 * v / fmx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></div>`).join('')}</div>
    <p style="margin:6px 0 0"><a class="pd-prof" href="#/angebote/-/fb:${esc(k)}">Angebote im Fachbereich →</a></p>`;
}
// local filters of the offer page that are also global (Hochschule, Thema) update the Auswahl bar (no re-render)
const anGsSync = (S) => gsSet({ fh: S.uh ? GS.fh : S.org || '', th: S.th || S.feld || '' }, { silent: true });
function anOrgs(R, uh) {
  const g = {}; R.filter((r) => !!r.uh === !!uh).forEach((r) => (g[r.org] ??= []).push(r));
  return Object.entries(g).sort((x, y) => y[1].length - x[1].length);
}
function anByOrg(b, D, S, apply) {
  b.classList.add('hover-zone');
  const draw = () => {
    const O = anOrgs(D.rows, S.uh), mx = Math.max(1, ...O.map(([, L]) => L.length));
    b.innerHTML = `<div class="an-top"><div class="seg" role="group" aria-label="Hochschultyp"><button type="button" data-uh="0" aria-pressed="${!S.uh}">Fachhochschulen</button><button type="button" data-uh="1" aria-pressed="${S.uh}">Universitäre Hochschulen</button></div>
      <div class="an-lg">${AN_ST.filter(([k]) => O.some(([, L]) => L.some((r) => r.stufe === k))).map(([k, c]) => `<button type="button" class="tka-st" data-lg="${esc(k)}"><i style="background:${c}"></i>${esc(k)}</button>`).join('')}</div></div>
      <div class="an-bars">${O.map(([f, L]) => { const c = Object.fromEntries(AN_ST.map(([k]) => [k, L.filter((r) => r.stufe === k).length]));
        return `<button type="button" class="an-br${S.org === f ? ' on' : ''}" data-f="${f}"><span class="an-bn">${signetImg(`org:${f}`, 40) || ''}<b>${esc(anKurz(f))}</b></span>
          <span class="an-bt" style="width:${(100 * L.length / mx).toFixed(1)}%">${AN_ST.map(([k, col]) => (c[k] ? `<i data-st="${esc(k)}" style="flex:${c[k]};background:${col}"></i>` : '')).join('')}</span><em>${fmt(L.length)}</em></button>`; }).join('')}</div>`;
  };
  draw();
  b.addEventListener('click', (e) => { const u = e.target.closest('[data-uh]'); if (u) { S.uh = u.dataset.uh === '1'; draw(); return; }
    const g = e.target.closest('[data-lg]'); if (g) { anThOpen('', { st: g.dataset.lg, uh: S.uh, apply }, g); return; }
    const r = e.target.closest('.an-br'), st = e.target.closest('[data-st]')?.dataset.st; if (r) { tip.hidden = true; if (st) anThOpen('', { st, fh: r.dataset.f, uh: S.uh, apply }, r); else anOrgOpen(D, r.dataset.f, apply, r); } });
  b.addEventListener('mousemove', (e) => { const r = e.target.closest('.an-br'); if (!r) { tip.hidden = true; return; }
    const L = D.rows.filter((x) => x.org === r.dataset.f), dep = {}; L.forEach((x) => { if (x.dep) dep[x.dep] = (dep[x.dep] || 0) + 1; });
    const dl = Object.entries(dep).sort((x, y) => y[1] - x[1]).slice(0, 7), dmx = Math.max(1, ...dl.map((x) => x[1]));
    const c = AN_ST.map(([k, col]) => [k, col, L.filter((x) => x.stufe === k).length]).filter((x) => x[2]);
    showTip(`<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${r.dataset.f}`, 40) || ''}<span><b>${esc(anKurz(r.dataset.f))}</b></span><em>${fmt(L.length)}</em></div>
      <span class="tk-tip-bar">${c.map(([, col, n]) => `<i style="flex:${n};background:${col}"></i>`).join('')}</span>
      <div class="tk-tip-lg">${c.map(([k, col, n]) => `<span><i style="background:${col}"></i>${esc(k)} <b>${fmt(n)}</b></span>`).join('')}</div>
      ${dl.length ? `<div class="tk-tip-t">Departemente</div>${dl.map(([k, n]) => `<div class="tk-tip-sp"><span>${esc(D.deps[k] || k)}</span><i><b style="width:${(100 * n / dmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}` : ''}
      ${L.length - L.filter((x) => x.dep).length ? `<div class="tk-tip-s">${fmt(L.length - L.filter((x) => x.dep).length)} ohne Departement</div>` : ''}${anSegHint(e, L, anKurz(r.dataset.f))}</div>`, e); });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
}
// side panel for one university (UC-ST-01, M-11): levels, departments, subject areas, all offers; a click on an offer
// opens it one level deeper, «in der Liste filtern» sets the filter of the list below
// side panel of an FH's offer; with ctx = { feld, stufen, lab } narrowed to one Themenfeld (and the stage filter of the matrix)
function anOrgOpen(D, f, apply, from, ctx) {
  const d = drawer(), body = $('.dbody', d); d._from = from;
  const okSt = (r) => !ctx?.stufen || ctx.stufen.has(r.stufe);
  const L = D.rows.map((r, i) => [r, i]).filter(([r]) => r.org === f && okSt(r) && (!ctx?.feld || r.felder.includes(ctx.feld))), n = L.length;
  const allF = D.rows.filter((r) => r.org === f && okSt(r) && r.felder.length).length || 1, allK = ctx?.feld ? D.rows.filter((r) => !r.uh && okSt(r) && r.felder.includes(ctx.feld)).length || 1 : 1;
  const thm = ctx?.feld ? (() => { const m = {}; L.forEach(([r]) => r.th.forEach((t) => { if (D.themen[t]?.[1] === ctx.feld) m[t] = (m[t] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); })() : [];
  const c = AN_ST.map(([k, col]) => [k, col, L.filter(([r]) => r.stufe === k).length]).filter((x) => x[2]);
  const cnt = (key) => { const m = {}; L.forEach(([r]) => [].concat(key(r) || []).forEach((k) => { if (k) m[k] = (m[k] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const dep = cnt((r) => r.dep), fe = cnt((r) => r.felder), sp = cnt((r) => r.spr), orte = cnt((r) => r.ort);
  const bars = (arr, lab, max = 8) => { const mx = Math.max(1, ...arr.map((x) => x[1])); return arr.slice(0, max).map(([k, v]) => `<div class="tk-tip-sp"><span>${lab(k)}</span><i><b style="width:${(100 * v / mx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></div>`).join(''); };
  const ord = Object.fromEntries(AN_ST.map(([k], i) => [k, i]));
  const rows = L.slice().sort((x, y) => (ord[x[0].stufe] ?? 99) - (ord[y[0].stufe] ?? 99) || x[0].titel.localeCompare(y[0].titel, 'de'));
  const org = orgById(`org:${f}`);
  body.innerHTML = ctx?.feld ? `<p class="eyebrow">Studienangebot · Hochschule im Themenfeld${ctx.lab ? ` · ${esc(ctx.lab)}` : ''}</p>
    <div class="pd-h">${signetImg(`org:${f}`, 48) || ''}<h2 id="drawer-h">${esc(anKurz(f))} · ${esc(D.themenfelder[ctx.feld])}</h2></div>
    <div class="pd-k"><span><b>${fmt(n)}</b>Angebote</span><span><b>${fmt(100 * n / allF)} %</b>des Angebots der FH</span><span><b>${fmt(100 * n / allK)} %</b>aller Angebote im Feld</span></div>
    <div class="pd-go"><button type="button" class="btn an-flt">In der Liste filtern ↓</button><a class="btn" href="#/themenkarte/${esc(ctx.feld)}">Themenfeld →</a>${org ? `<a class="btn" href="#/org/${short(`org:${f}`)}">Hochschulseite →</a>` : ''}</div>
    <h3 class="an-h3">Nach Stufe</h3><span class="tk-tip-bar" style="height:10px">${c.map(([, col, v]) => `<i style="flex:${v};background:${col}"></i>`).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0 4px">${c.map(([k, col, v]) => `<button type="button" class="tka-st" data-st="${esc(k)}"><i style="background:${col}"></i>${esc(k)} <b>${fmt(v)}</b></button>`).join('')}</div>
    ${thm.length ? `<h3 class="an-h3">Themen im Feld</h3><div class="an-pb">${(() => { const mx = Math.max(1, ...thm.map((x) => x[1])); return thm.slice(0, 8).map(([t, v]) => `<div class="tk-tip-sp"><span><a href="#/themenkarte/${esc(t)}">${esc(D.themen[t][0])}</a></span><i><b style="width:${(100 * v / mx).toFixed(0)}%"></b></i><em>${fmt(v)}</em></div>`).join(''); })()}</div>` : ''}
    ${dep.length ? `<h3 class="an-h3">Departemente</h3><div class="an-pb" data-uf="${esc(f)}">${bars(dep, (k) => `<button type="button" class="pv-u" data-lv="dep" data-v="${esc(D.deps[k] || k)}">${esc((D.deps[k] || k).replace(/^(Departement|Dipartimento|Département)\s+/, ''))}</button>`)}</div>` : ''}
    <h3 class="an-h3">Angebote (${fmt(n)})</h3>
    <ul class="an-pl">${rows.map(([r, i]) => `${anLi(D, r, i)}`).join('')}</ul>
    <p class="srcline">Quelle: studyprogrammes.ch (swissuniversities) und berufsberatung.ch (SDBB); Zuordnung zu Themenfeldern über die Ontologie (ADR-014). Ein Angebot kann zu mehreren Themenfeldern gehören.</p>`
  : `<p class="eyebrow">Studienangebot · ${org ? 'Hochschule' : 'Universitäre Hochschule'}</p>
    <div class="pd-h">${signetImg(`org:${f}`, 48) || ''}<h2 id="drawer-h">${esc(org?.name || anKurz(f))}</h2></div>
    <div class="pd-k"><span><b>${fmt(n)}</b>Angebote</span><span><b>${fmt(c.filter(([k]) => AN_ST.find((x) => x[0] === k)?.[2] === 'S').reduce((a, x) => a + x[2], 0))}</b>Studium</span><span><b>${fmt(c.filter(([k]) => AN_ST.find((x) => x[0] === k)?.[2] === 'W').reduce((a, x) => a + x[2], 0))}</b>Weiterbildung</span><span><b>${fmt(dep.length)}</b>Departemente</span></div>
    <div class="pd-go"><button type="button" class="btn an-flt">In der Liste filtern ↓</button>${org ? `<a class="btn" href="#/org/${short(`org:${f}`)}">Hochschulseite →</a>` : ''}</div>
    <h3 class="an-h3">Nach Stufe</h3><span class="tk-tip-bar" style="height:10px">${c.map(([, col, v]) => `<i style="flex:${v};background:${col}"></i>`).join('')}</span>
    <div class="tk-tip-lg" style="margin:6px 0 4px">${c.map(([k, col, v]) => `<button type="button" class="tka-st" data-st="${esc(k)}"><i style="background:${col}"></i>${esc(k)} <b>${fmt(v)}</b></button>`).join('')}</div>
    ${dep.length ? `<h3 class="an-h3">Departemente</h3><div class="an-pb" data-uf="${esc(f)}">${bars(dep, (k) => `<button type="button" class="pv-u" data-lv="dep" data-v="${esc(D.deps[k] || k)}">${esc((D.deps[k] || k).replace(/^(Departement|Dipartimento|Département)\s+/, ''))}</button>`)}</div>` : ''}
    ${fe.length ? `<h3 class="an-h3">Themenfelder</h3><div class="an-pb">${bars(fe, (k) => `<a href="#/themenkarte/${esc(k)}">${esc(D.themenfelder[k] || k)}</a>`, 6)}</div>` : ''}
    <p class="small muted" style="margin:8px 0 0">${esc([sp.length ? `Sprachen: ${sp.map(([k, v]) => `${(AN_LANG[k] || k)} ${fmt(v)}`).join(', ')}` : '', orte.length ? `Orte: ${orte.slice(0, 5).map(([k]) => k).join(', ')}${orte.length > 5 ? ' …' : ''}` : ''].filter(Boolean).join(' · '))}</p>
    <h3 class="an-h3">Alle Angebote (${fmt(n)})</h3>
    <ul class="an-pl">${rows.map(([r, i]) => `${anLi(D, r, i, r.spr.map((x) => x.toUpperCase()).join('/'))}`).join('')}</ul>
    <p class="srcline">Quelle: <a href="https://www.studyprogrammes.ch" target="_blank" rel="noopener">studyprogrammes.ch</a> (swissuniversities) und <a href="https://www.berufsberatung.ch" target="_blank" rel="noopener">berufsberatung.ch</a> (SDBB), Stand siehe Methode; Zuordnung zu Departement und Thema abgeleitet.</p>`;
  body.querySelectorAll('.tka-st').forEach((x) => (x.onclick = () => anThOpen(ctx?.feld || '', { st: x.dataset.st, fh: f, uh: !org || !!L[0]?.[0].uh, apply }, x)));
  $('.an-flt', body).onclick = () => { apply(ctx?.feld ? { org: f, feld: ctx.feld, th: '' } : { org: f }); document.getElementById('an-c3')?.scrollIntoView({ behavior: 'smooth' }); };
  body.querySelectorAll('.an-pl li[data-i]').forEach((li) => { const go = () => { body.querySelectorAll('.an-pl li.sel').forEach((y) => y.classList.remove('sel')); li.classList.add('sel'); anOpen(D, D.rows[+li.dataset.i], li); };
    li.onclick = go; li.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
}
function anByOrgMark(S) { document.querySelectorAll('.an-br').forEach((x) => x.classList.toggle('on', x.dataset.f === S.org)); }
function anMatrix(b, D, S, apply) {
  b.classList.add('hover-zone');
  // stage filter (Angebot): all, a group (Studium, Weiterbildung, Kurse) or single stages; colours and numbers follow the selection
  const ALL = D.rows.filter((r) => !r.uh), O0 = anOrgs(ALL, false).filter(([, L]) => L.length >= 30).slice(0, 12).map(([f]) => f), F = Object.entries(D.themenfelder);
  const GR = [['S', 'Studium'], ['W', 'Weiterbildung'], ['K', 'Kurse']], stN = (k) => ALL.filter((r) => r.stufe === k).length;
  let grp = '', stg = ''; // group (S, W, K) and optionally one stage of it
  const sel = () => (stg ? new Set([stg]) : grp ? new Set(AN_ST.filter((x) => x[2] === grp).map((x) => x[0])) : null);
  const cnt = (L, k) => L.filter((r) => r.felder.includes(k));
  let FH, O, tot;
  const nG = (g) => ALL.filter((r) => AN_ST.find((x) => x[0] === r.stufe)?.[2] === g).length;
  const bar = () => `<div class="an-mf"><span class="seg" role="group" aria-label="Angebot">${[['', 'Alle', ALL.length], ...GR.map(([g, l]) => [g, l, nG(g)])].map(([g, l, n]) => `<button type="button" data-g="${g}" aria-pressed="${grp === g}">${l} <small>${fmt(n)}</small></button>`).join('')}</span>
    ${grp ? `<span class="an-mf-s">${AN_ST.filter(([k, , g]) => g === grp && stN(k)).map(([k, col]) => `<button type="button" data-s="${esc(k)}" aria-pressed="${stg === k}" style="--c:${col}" title="${stg === k ? 'Nochmals klicken: ganze Gruppe' : `nur ${esc(k)}`}"><i></i>${esc(k)}</button>`).join('')}</span>` : ''}</div>`;
  const draw = () => {
    const S1 = sel(); FH = S1 ? ALL.filter((r) => S1.has(r.stufe)) : ALL;
    O = O0.map((f) => [f, FH.filter((r) => r.org === f)]);
    tot = Object.fromEntries(O.map(([f, L]) => [f, L.filter((r) => r.felder.length).length || 1]));
    const rows = F.map(([k, l]) => [k, l, FH.filter((r) => r.felder.includes(k)).length]).filter((x) => x[2]).sort((x, y) => y[2] - x[2]);
  b.innerHTML = bar() + `<div class="an-mx" style="grid-template-columns:minmax(150px,1.4fr) repeat(${O.length},minmax(44px,1fr)) 56px"><span></span>${O.map(([f]) => `<span class="an-mh">${signetImg(`org:${f}`, 40) || esc(anKurz(f))}</span>`).join('')}<span class="an-mh r">alle</span>
    ${rows.map(([k, l, n]) => `<a class="an-ml" href="#/themenkarte/${k}">${esc(l)}</a>${O.map(([f, L]) => { const v = cnt(L, k).length, s = v / tot[f];
      return `<button type="button" class="an-mc" data-k="${k}" data-f="${f}" style="background:${v ? `rgba(138,59,143,${Math.min(0.92, 0.08 + s * 2.6).toFixed(2)})` : '#f4f5f7'};color:${s > 0.22 ? '#fff' : '#1b2a3a'}">${v || ''}</button>`; }).join('')}<em class="an-mt">${fmt(n)}</em>`).join('')}</div>
    <p class="tk-note">${grp ? `Gezeigt: ${esc(stg || GR.find((x) => x[0] === grp)[1])} · ${fmt(FH.length)} Angebote. ` : ''}Farbe = Anteil am ausgewählten Angebot der Hochschule. Ein Angebot kann zu mehreren Themenfeldern gehören. Ohne Thema: ${fmt(FH.filter((r) => !r.felder.length).length)} Angebote (knappe Beschreibung).</p>`;
  };
  draw();
  b.addEventListener('click', (e) => {
    const fb = e.target.closest('.an-mf button'); if (fb) { tip.hidden = true;
      if (fb.dataset.g != null) { grp = fb.dataset.g; stg = ''; } else stg = stg === fb.dataset.s ? '' : fb.dataset.s;
      draw(); return; }
    const c = e.target.closest('.an-mc'); if (!c) return; tip.hidden = true;
    b.querySelectorAll('.an-mc.sel').forEach((x) => x.classList.remove('sel')); c.classList.add('sel');
    anOrgOpen(D, c.dataset.f, apply, c, { feld: c.dataset.k, stufen: sel(), lab: stg || (grp && GR.find((x) => x[0] === grp)[1]) || '' }); });
  // row label: the whole Themenfeld – size, stages, which FH, which topics
  const fieldTip = (k) => { const X = cnt(FH, k), th = {}, fh = {};
    X.forEach((r) => { fh[r.org] = (fh[r.org] || 0) + 1; r.th.forEach((t) => { if (D.themen[t]?.[1] === k) th[t] = (th[t] || 0) + 1; }); });
    const sc = AN_ST.map(([s2, col]) => [s2, col, X.filter((r) => r.stufe === s2).length]).filter((x) => x[2]);
    const fl = Object.entries(fh).sort((x, y) => y[1] - x[1]).slice(0, 6), fmx = fl[0]?.[1] || 1, tl = Object.entries(th).sort((x, y) => y[1] - x[1]).slice(0, 5), tmx = Math.max(1, ...tl.map((x) => x[1]));
    return `<div class="tk-tip"><div class="tk-tip-h"><span><b>${esc(D.themenfelder[k])}</b></span><em>${fmt(X.length)}</em></div>
      <div class="tk-tip-s">Angebote im Themenfeld an ${Object.keys(fh).length} Fachhochschulen · ${fmt(100 * X.length / Math.max(1, FH.filter((r) => r.felder.length).length))} % aller Angebote mit Thema</div>
      ${sc.length ? `<span class="tk-tip-bar">${sc.map(([, col, n]) => `<i style="flex:${n};background:${col}"></i>`).join('')}</span><div class="tk-tip-lg">${sc.map(([s2, col, n]) => `<span><i style="background:${col}"></i>${esc(s2)} <b>${fmt(n)}</b></span>`).join('')}</div>` : ''}
      <div class="tk-tip-t">Fachhochschulen</div>${fl.map(([f, n]) => `<div class="tk-tip-sp"><span>${esc(anKurz(f))}</span><i><b style="width:${(100 * n / fmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}
      ${tl.length ? `<div class="tk-tip-t">Häufigste Themen</div>${tl.map(([t, n]) => `<div class="tk-tip-sp"><span>${esc(D.themen[t][0])}</span><i><b style="width:${(100 * n / tmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}` : ''}
      <div class="tk-tip-s" style="margin-top:6px">Klick: Themenfeld in der Themenkarte →</div></div>`; };
  b.addEventListener('mousemove', (e) => { const ml = e.target.closest('.an-ml'); if (ml) { showTip(fieldTip(ml.getAttribute('href').split('/').pop()), e); return; }
    const c = e.target.closest('.an-mc'); if (!c) { tip.hidden = true; return; }
    const L = FH.filter((r) => r.org === c.dataset.f), X = cnt(L, c.dataset.k), th = {};
    X.forEach((r) => r.th.forEach((t) => { if (D.themen[t]?.[1] === c.dataset.k) th[t] = (th[t] || 0) + 1; }));
    const tl = Object.entries(th).sort((x, y) => y[1] - x[1]).slice(0, 5), tmx = Math.max(1, ...tl.map((x) => x[1]));
    const sc = AN_ST.map(([k, col]) => [k, col, X.filter((r) => r.stufe === k).length]).filter((x) => x[2]);
    showTip(`<div class="tk-tip"><div class="tk-tip-h">${signetImg(`org:${c.dataset.f}`, 40) || ''}<span><b>${esc(anKurz(c.dataset.f))}</b> · ${esc(D.themenfelder[c.dataset.k])}</span><em>${fmt(X.length)}</em></div>
      <div class="tk-tip-s">${fmt(100 * X.length / tot[c.dataset.f])} % des Angebots der Hochschule (mit Thema)</div>
      ${sc.length ? `<span class="tk-tip-bar">${sc.map(([, col, n]) => `<i style="flex:${n};background:${col}"></i>`).join('')}</span><div class="tk-tip-lg">${sc.map(([k, col, n]) => `<span><i style="background:${col}"></i>${esc(k)} <b>${fmt(n)}</b></span>`).join('')}</div>` : ''}
      ${tl.length ? `<div class="tk-tip-t">Themen</div>${tl.map(([t, n]) => `<div class="tk-tip-sp"><span>${esc(D.themen[t][0])}</span><i><b style="width:${(100 * n / tmx).toFixed(0)}%"></b></i><em>${fmt(n)}</em></div>`).join('')}` : ''}</div>`, e); });
  b.addEventListener('mouseleave', () => { tip.hidden = true; });
}
function anList(b, D, S) {
  const FHs = anOrgs(D.rows.filter((r) => !r.uh), false).map(([f]) => f), UHs = anOrgs(D.rows, true).map(([f]) => f);
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
  const th = Object.entries(D.themen).sort((x, y) => x[1][0].localeCompare(y[1][0], 'de'));
  b.innerHTML = `<div class="an-res" aria-live="polite"></div><div class="an-f">
    <label class="an-q"><input type="search" placeholder="Titel, Ort …" aria-label="Suche nach Titel, Departement oder Ort" value="${esc(S.q)}"></label>
    <label><select data-k="org" aria-label="Hochschule">${opt('', 'Hochschule', S.org)}<optgroup label="Fachhochschulen">${FHs.map((f) => opt(f, anKurz(f), S.org)).join('')}</optgroup><optgroup label="Universitäre Hochschulen">${UHs.map((f) => opt(f, anKurz(f), S.org)).join('')}</optgroup></select></label>
    <label><select data-k="fb" aria-label="Fachbereich">${opt('', 'Fachbereich', S.fb)}${anFbs(D).map(([k, n]) => opt(k, `${fbLabel(k)} (${fmt(n)})`, S.fb)).join('')}</select></label>
    <label><select data-k="feld" aria-label="Themenfeld">${opt('', 'Themenfeld', S.feld)}${Object.entries(D.themenfelder).map(([k, l]) => opt(k, l, S.feld)).join('')}</select></label>
    <label><select data-k="th" aria-label="Thema">${opt('', 'Thema', S.th)}${th.map(([k, v]) => opt(k, v[0], S.th)).join('')}</select></label>
    <label><select data-k="spr" aria-label="Sprache">${opt('', 'Sprache', S.spr)}${Object.entries(AN_LANG).map(([k, l]) => opt(k, l, S.spr)).join('')}</select></label>
    <label><select data-k="form" aria-label="Form">${opt('', 'Form', S.form)}${['Präsenz', 'Blended', 'Online'].map((k) => opt(k, k, S.form)).join('')}</select></label>
    <label><select data-k="zeit" aria-label="Zeit">${opt('', 'Zeit', S.zeit)}${['Vollzeit', 'Teilzeit', 'berufsbegleitend'].map((k) => opt(k, k, S.zeit)).join('')}</select></label></div>
    <div class="an-chips" role="group" aria-label="Stufe">${Object.entries(AN_GRP).map(([g, l]) => `<span class="an-cg"><button type="button" class="an-chip g" data-grp="${g}" aria-pressed="${S.grp === g}">${esc(l)}</button>${AN_ST.filter((x) => x[2] === g).map(([k, c]) => `<button type="button" class="an-chip" data-st="${esc(k)}" aria-pressed="${S.stufe === k}"><i style="background:${c}"></i>${esc(k)}</button>`).join('')}</span>`).join('')}</div>
    <ul class="an-ul plist"></ul><div class="an-more"></div>`;
  let t0;
  // list scrolls inside its own box; near the end it loads the next 60 (the button stays as fallback)
  const ul = $('.an-ul', b); ul.classList.add('an-scroll');
  ul.addEventListener('scroll', () => { if (ul.scrollTop + ul.clientHeight > ul.scrollHeight - 160 && $('.an-mb', b)) { const t = ul.scrollTop; S.n += 60; anListRender(D, S); ul.scrollTop = t; } }, { passive: true });
  $('input', b).addEventListener('input', (e) => { clearTimeout(t0); t0 = setTimeout(() => { S.q = e.target.value.trim(); S.n = 40; anListRender(D, S); }, 180); });
  b.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => { S[s.dataset.k] = s.value; anGsSync(S); S.n = 40; anListRender(D, S); anByOrgMark(S); }));
  b.addEventListener('click', (e) => {
    const g = e.target.closest('[data-grp]'), s = e.target.closest('[data-st]'), m = e.target.closest('.an-mb'), li = e.target.closest('.an-ul li[data-i]'), x = e.target.closest('.an-x');
    if (g) { S.grp = S.grp === g.dataset.grp ? '' : g.dataset.grp; S.stufe = ''; }
    else if (s) { S.stufe = S.stufe === s.dataset.st ? '' : s.dataset.st; S.grp = ''; }
    else if (m) { S.n += 60; }
    else if (x) { Object.assign(S, { org: '', fb: '', th: '', feld: '', stufe: '', grp: '', spr: '', form: '', zeit: '', q: '' }); $('input', b).value = ''; }
    else if (li && !e.target.closest('a')) { anOpen(D, D.rows[+li.dataset.i], li); return; }
    else return;
    if (!m) S.n = 40; anListRender(D, S); anByOrgMark(S);
  });
  b.addEventListener('keydown', (e) => { const li = e.target.closest('.an-ul li[data-i]'); if (li && e.key === 'Enter') anOpen(D, D.rows[+li.dataset.i], li); });
  anListRender(D, S);
}
function anListRender(D, S) {
  const b = $('#an-c3 .body'); if (!b) return;
  b.querySelectorAll('select').forEach((s) => { s.value = S[s.dataset.k] || ''; s.classList.toggle('on', !!s.value); });
  b.querySelectorAll('[data-grp]').forEach((x) => x.setAttribute('aria-pressed', S.grp === x.dataset.grp));
  b.querySelectorAll('[data-st]').forEach((x) => x.setAttribute('aria-pressed', S.stufe === x.dataset.st));
  const q = S.q.toLowerCase().split(/\s+/).filter(Boolean), grpOf = (st) => (AN_ST.find((x) => x[0] === st) || [])[2];
  const L = D.rows.map((r, i) => [r, i]).filter(([r]) => (!S.org || r.org === S.org) && (S.org || !r.uh) && (!S.fb || r.fb === S.fb) && (!S.th || r.th.includes(S.th)) && (!S.feld || r.felder.includes(S.feld))
    && (!S.stufe || r.stufe === S.stufe) && (!S.grp || grpOf(r.stufe) === S.grp) && (!S.spr || r.spr.includes(S.spr)) && (!S.form || r.form.includes(S.form)) && (!S.zeit || r.zeit.includes(S.zeit)) && q.every((w) => r.lc.includes(w)));
  const ord = Object.fromEntries(AN_ST.map(([k], i) => [k, i]));
  L.sort((x, y) => (ord[x[0].stufe] ?? 99) - (ord[y[0].stufe] ?? 99) || x[0].titel.localeCompare(y[0].titel, 'de'));
  const act = [S.org && anKurz(S.org), S.fb && fbLabel(S.fb), S.feld && D.themenfelder[S.feld], S.th && D.themen[S.th]?.[0], S.grp && AN_GRP[S.grp], S.stufe, S.spr && AN_LANG[S.spr], S.form, S.zeit, S.q && `«${S.q}»`].filter(Boolean);
  $('.an-res', b).innerHTML = `<b>${fmt(L.length)}</b> Angebote${S.org ? '' : ' an Fachhochschulen'}${act.length ? ` · ${act.map(esc).join(' · ')} <button type="button" class="an-x">Filter zurücksetzen</button>` : ''}`;
  if (S.n <= 40) $('.an-ul', b).scrollTop = 0;
  $('.an-ul', b).innerHTML = L.slice(0, S.n).map(([r, i]) => `<li data-i="${i}" tabindex="0" role="button" title="${esc(r.titel)}">
    <span class="an-org">${signetImg(`org:${r.org}`, 44) || `<b>${esc(anKurz(r.org))}</b>`}</span>
    <span class="an-st" style="background:${AN_COL[r.stufe] || '#c3cad1'}">${esc(r.stufe)}</span>
    <span class="an-tt"><b>${esc(r.titel)}</b><small>${esc([D.deps[r.dep] ? D.deps[r.dep].replace(/^(Departement|Dipartimento|Département)\s+/, '') : '', r.ort, r.spr.map((x) => x.toUpperCase()).join('/'), r.zeit.join(', '), r.ects ? `${fmt(r.ects)} ECTS` : '', r.chf ? `CHF ${fmt(r.chf)}` : ''].filter(Boolean).join(' · '))}</small></span>
    <span class="an-th">${r.th.filter((t) => t !== S.th).slice(0, 2).map((t) => (D.themen[t] ? `<a href="#/themenkarte/${t}">${esc(D.themen[t][0])}</a>` : '')).join('')}</span></li>`).join('') || '<li class="muted">Keine Angebote mit diesen Filtern.</li>';
  $('.an-more', b).innerHTML = L.length > S.n ? `<button type="button" class="an-mb">${fmt(Math.min(60, L.length - S.n))} weitere anzeigen (${fmt(L.length - S.n)} übrig)</button>` : '';
}
const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('.') : '');
const AN_TK = { start: 'Start', ende: 'Ende', daten: 'Durchführung', anmeldeschluss: 'Anmeldeschluss' };
// costs, dates, admission and lecturers of one offer (ADR-018, revised 2026-12-21): t = [.., kosten, zulassung, sdbb-url, sdbb-stand, termine, dozierende, seite-stand, seite-kosten]
function anFacts(t, noKost, org = "") {
  const kost = noKost ? '' : t[11] || t[4], kq = t[11] ? 'laut Angebotsseite' : t[4] ? 'laut berufsberatung.ch' : '';
  const T = t[8] || [], P = (t[9] || []).slice().sort((a, b) => (a[3] === 'Leitung' ? 0 : 1) - (b[3] === 'Leitung' ? 0 : 1));
  if (!kost && !T.length && !P.length && !t[5]) return '';
  const T2 = noKost ? T.filter(([k]) => k !== 'start') : T;
  const pl = (x) => `<li><button type="button" class="an-pp" data-f="${esc(org)}" data-n="${esc(x[0])}" data-u="${esc(x[2] || '')}">${esc(x[0])}</button>${x[3] === 'Leitung' ? ' <span class="an-ld">Leitung</span>' : ''}${x[1] ? `<small>${esc(x[1])}</small>` : ''}</li>`;
  return `<div class="an-facts">
    ${kost || T2.length ? `<dl class="an-dl an-kt">${kost ? `<dt>Kosten</dt><dd><b>${esc(kost)}</b> <span class="small muted">${kq}</span></dd>` : ''}${T2.map(([k, v]) => `<dt>${esc(AN_TK[k] || k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
    ${t[5] ? `<details class="an-zul"><summary>Zulassung</summary><p class="small">${esc(t[5]).replace(/\n/g, '<br>')}</p></details>` : ''}
    ${P.length ? `<h3 class="an-h3">Leitung und Dozierende (${fmt(P.length)})</h3><ul class="an-doz">${P.slice(0, 8).map(pl).join('')}</ul>${P.length > 8 ? `<details class="an-more-d"><summary>alle ${fmt(P.length)} zeigen</summary><ul class="an-doz">${P.slice(8).map(pl).join('')}</ul></details>` : ''}` : ''}
  </div>`;
}
async function anOpen(D, r, li) {
  const d = drawer(), body = $('.dbody', d);
  document.querySelectorAll('.plist li.sel').forEach((x) => x.classList.remove('sel')); li?.classList.add('sel'); d._from = li;
  body.innerHTML = '<p class="muted">Lädt …</p>'; d.hidden = false; $('#drawer-bg').hidden = false;
  AN_TXT[r.org] ??= await fetch(`data/angebote/${r.org}.json`).then((x) => x.json()).catch(() => ({}));
  const t = AN_TXT[r.org][r.id] || [], src = D.quellen[r.q] || D.quellen.sdbb;
  // lean layout (M-11b): price, start, scope as key figures; description short with «Weiterlesen»; details on one line
  const kost = t[11] || t[4] || (r.chf ? `CHF ${fmt(r.chf)}` : ''), kq = t[11] ? 'laut Angebotsseite' : t[4] ? 'laut berufsberatung.ch' : r.chf ? 'laut Katalog' : '';
  // amount: the catalog number first, else the first CHF amount with thousands separated by ' ’ space or thin space («CHF 10 800.–»)
  const kNum = r.chf || +(kost.match(/CHF\s*(\d{1,3}(?:[\s'’\u2009\u202f]\d{3})+|\d+)/i)?.[1] || '').replace(/\D/g, '') || 0;
  const kShort = kost ? (kNum ? `CHF ${fmt(kNum)}` : kost.length <= 22 ? kost : '') : '';
  const start = (t[8] || []).find((x) => x[0] === 'start')?.[1] || '', umf = [r.ects ? `${fmt(r.ects)} ECTS` : '', t[3] && !/^\d+$/.test(t[3]) ? t[3] : t[3] ? `${t[3]} Sem.` : ''].filter(Boolean).join(' · ');
  const facts = [['Departement', (D.deps[r.dep] || '').replace(/^(Departement|Dipartimento|Département)\s+/, '')],
    ['Fachbereich', r.fb ? `${fbLabel(r.fb)} (${AN_FBR[r.fbr] || r.fbr})` : r.fbk?.length > 1 ? `mehrere möglich: ${r.fbk.map(fbLabel).join(', ')}` : ''], ['Ort', r.ort], ['Sprache', r.spr.map((x) => AN_LANG[x] || x).join(', ')], ['Form', r.form.join(', ')], ['Zeit', r.zeit.join(', ')]].filter((x) => x[1]);
  const miss = [!kost && 'Kosten', !t[0] && 'Beschreibung', !start && 'Termine'].filter(Boolean);
  body.innerHTML = `<p class="eyebrow">${esc(AN_GRP[(AN_ST.find((x) => x[0] === r.stufe) || [])[2]] || 'Angebot')} <span>· ${esc(anKurz(r.org))}</span></p>
    <div class="pd-h">${signetImg(`org:${r.org}`, 26) || ''}<h2 id="drawer-h">${esc(r.titel)}</h2></div>
    <p class="pd-reg"><span class="an-st an-st-i" style="background:${AN_COL[r.stufe] || '#c3cad1'}">${esc(r.stufe)}</span> ${esc(r.ab && r.ab.toLowerCase() !== r.stufe.toLowerCase() ? r.ab : '')}</p>
    <div class="pd-k sp-keep an-k"><span title="${esc(kost ? `${kost} (${kq})` : 'In den Daten nicht erfasst – siehe offizielle Seite')}"><b>${esc(kShort || (kost ? 'siehe unten' : '–'))}</b>${kost ? 'Kosten' : 'Kosten nicht erfasst'}</span>
      ${start ? `<span title="${esc(start)}"><b>${esc(anStartKurz(start))}</b>Start</span>` : ''}${umf ? `<span><b>${esc(umf)}</b>Umfang</span>` : ''}
      ${r.url ? `<a class="pd-prof sp-go" href="${esc(r.url)}" target="_blank" rel="noopener">Offizielle Seite ↗</a>` : ''}</div>
    <p class="pj-fl">${facts.map(([k, v]) => `<span><i>${esc(k)}</i> ${esc(v)}</span>`).join('')}</p>
    ${t[0] ? `<h3 class="an-h3">Beschreibung</h3><div class="pabs-w an-desc">${t[0].split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join('')}${t[0].length >= 900 ? '<p class="small muted">Gekürzt – ganzer Text auf der offiziellen Seite.</p>' : ''}</div>` : ''}
    ${t[1] ? `<h3 class="an-h3">Vertiefungen</h3><p class="small">${esc(t[1])}</p>` : ''}
    ${anFacts(t, !!kShort, r.org)}
    ${r.th.length ? `<h3 class="an-h3">Themen</h3><p class="an-th">${r.th.map((x) => (D.themen[x] ? `<a href="#/themenkarte/${x}">${esc(D.themen[x][0])}</a>` : '')).join('')}</p>` : ''}
    ${miss.length ? `<p class="an-miss">${esc(miss.join(', '))} ${miss.length === 1 ? 'ist' : 'sind'} für dieses Angebot nicht in den Daten${/\/weiterbildung\/?$|\/studium\/?$/.test(r.url || '') ? ' – der Katalog verlinkt nur die allgemeine Weiterbildungsseite der Hochschule' : ''}.${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">Offizielle Seite ↗</a>` : ''}</p>` : ''}
    <p class="an-links">${t[2] && t[2] !== r.url ? `<a href="${esc(t[2])}" target="_blank" rel="noopener">Eintrag bei ${esc(r.q === 'sdbb' ? 'berufsberatung.ch' : 'studyprogrammes.ch')} ↗</a>` : ''}</p>
    <p class="small muted">Quelle: ${esc(src[0])}, Katalog vom ${esc(dmy(D.stand))}${t[4] || t[5] ? `; Kosten und Zulassung: <a href="${esc(t[6] || 'https://www.berufsberatung.ch')}" target="_blank" rel="noopener">berufsberatung.ch</a> (SDBB), Stand ${esc(dmy(t[7]))}` : ''}${(t[8] || []).length || (t[9] || []).length || t[11] ? `; Termine${(t[9] || []).length ? ' und Dozierende' : ''}: offizielle Angebotsseite, Stand ${esc(dmy(t[10]))}` : ''}. Angaben können sich ändern – verbindlich ist die offizielle Seite.</p>`;
}
