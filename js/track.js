// Cookie-free usage statistics with Umami (https://umami.is). Strategy, reports and event catalogue: nutzung.html (local), ADR-029.
// Off unless UMAMI.id is set AND the app runs on its public host. «Do Not Track» is respected; ?notrack excludes this
// browser for good (own visits), ?track undoes it. On localhost ?tracklog prints every event to the console instead.
//
// The Umami reports «Journey» and «Funnel» only see page paths and event NAMES – so the names carry the journey:
//   page views   clean path of every route: /, /thema/<id>, /org/<fh>, /nachwuchs/<teil>, …; persons only as /personen/<fh>/profil
//   karte_<art>  a side card opened: projekt, person, thema, hochschule, einheit, partner, angebot, fachbereich, andere
//                {seite, stufe, objekt} – objekt only for thema, hochschule, einheit, fachbereich, angebot
//   sprung       a change of page {von, nach, via} – via: menue, logo, fuss, karte, auswahl, suche, inhalt, browser
//   auswahl_hochschule | auswahl_thema | auswahl_region {wert, seite} · auswahl_weg {seite}
//   suche {feld, seite} · suche_leer {feld, seite} · filter {was, seite} · tabelle {karte, seite} · methode {karte, seite}
//   extern {host, seite} · fund {art, seite}: the first concrete result of a visit (= the goal)
//   tuer {tuer}: a link in the three ways of the start page (stories, daten, bericht, story, nachschlagen, vergleichen, verbinden, bericht_fh, bericht_thema, bericht_vergleich)
//   einfuehrung {was: daten|bericht, ende: fertig|uebersprungen, schritt: 1–3}: a short introduction was closed
//   bericht_wahl {art, objekt, umfang}: a report that stays in the preview for 5 s; bericht_geladen {art, objekt, umfang, kapitel}: downloaded (= the goal)
//   story {story, schritt}: a step of a story read for at least 2 s
//   verweildauer {seite, sekunden, scroll}: active seconds and depth, on leaving the page or the tab
// Never sent: search text, person names or keys, project titles, anything typed.
(() => {
  const UMAMI = {
    id: '51a1b7d5-d628-4653-bd9b-b75590c76077', // website ID of the Kompass (Umami › Settings › Websites); empty = off
    host: 'mibolla.github.io',
    src: 'https://cloud.umami.is/script.js',
    prefix: '/kompass',                       // the ID is shared with gap-insights: every path starts with /kompass, so the two can be told apart
  };
  const Q = new URLSearchParams(location.search), OUT = 'hk-notrack';
  let excluded = false;
  try {
    if (Q.has('notrack')) localStorage.setItem(OUT, '1');
    if (Q.has('track')) localStorage.removeItem(OUT);
    excluded = localStorage.getItem(OUT) === '1';
  } catch { /* private mode */ }
  const pub = location.hostname === UMAMI.host, log = !pub && Q.has('tracklog');
  const on = log || (!!UMAMI.id && pub && !excluded);
  window.HKT = { aktiv: !!UMAMI.id || log, view() {}, karte() {}, person() {}, auswahl() {}, story() {}, tuer() {}, bericht() {}, log: [] };
  if (!on) return;

  // ---------- sending
  let ready = log; const queue = [];
  const send = (f) => { const run = () => { try { f(); } catch { /* statistics never break the app */ } }; if (ready) run(); else if (queue.length < 200) queue.push(run); };
  if (!log) {
    const s = document.createElement('script');
    Object.assign(s, { defer: true, src: UMAMI.src });
    Object.assign(s.dataset, { websiteId: UMAMI.id, autoTrack: 'false', domains: UMAMI.host, doNotTrack: 'true' });
    s.onload = () => { ready = true; queue.splice(0).forEach((f) => f()); };
    document.head.appendChild(s);
  }
  let path = '/', first = true;
  const short = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : v);
  function track(name, data = {}) {
    const url = UMAMI.prefix + path, d = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, short(v)]));
    if (log) { HKT.log.push([name, url, d]); console.info('[Statistik]', name, url, d); return; }
    send(() => window.umami?.track((p) => ({ ...p, url, referrer: '', name, data: d })));
  }

  // ---------- page views: clean path per route
  const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  function cleanPath() {
    const a = dec(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
    if (a[0] === 'personen') return `/${['personen', a[1], a[2] && 'profil'].filter(Boolean).join('/')}`;
    if (a[0] === 'partner' && a[1]) return `/partner/${/^[\w:.-]{1,40}$/.test(a[1]) ? a[1] : 'profil'}`;
    return `/${a.slice(0, 3).join('/')}`.slice(0, 120);
  }
  const page = (p = path) => p.split('/')[1] || 'start';
  let via = '', viaT = 0, seen = new Map(), searched = new Set(), found = false;
  function view() {
    const p = cleanPath();
    if (!first && p === path) return;          // re-render after a change of the global selection
    leave();
    const from = page(), landing = first; path = p; first = false; seen = new Map(); searched = new Set();
    active = 0; depth = 0; since = document.hidden ? 0 : Date.now(); lastAct = Date.now();
    // UTM parameters and referrer only with the landing view
    const u = new URLSearchParams([...Q].filter(([k]) => /^utm_/.test(k))).toString(), url = UMAMI.prefix + p + (landing && u ? `?${u}` : '');
    if (log) { HKT.log.push(['VIEW', url]); console.info('[Statistik] Seite', url); } else {
      send(() => window.umami?.track((x) => ({ ...x, url, title: page(p), referrer: landing ? x.referrer : '' })));
    }
    if (!landing) track('sprung', { von: from, nach: page(p), via: Date.now() - viaT < 4000 ? via : 'browser' });
  }

  // ---------- active time and scroll depth (idle after 60 s without input)
  let active = 0, depth = 0, since = Date.now(), lastAct = Date.now();
  const IDLE = 60000;
  const tick = () => { if (since) { const end = Math.min(Date.now(), lastAct + IDLE); if (end > since) active += end - since; since = document.hidden ? 0 : Date.now(); } };
  const act = () => { tick(); lastAct = Date.now(); };
  const scr = () => { const h = document.documentElement.scrollHeight - innerHeight; depth = Math.max(depth, h > 40 ? Math.min(100, Math.round(4 * scrollY / h) * 25) : 100); };
  function leave() {
    if (first) return; tick(); const s = Math.round(active / 1000);
    if (s >= 3) { active = 0; track('verweildauer', { seite: page(), sekunden: s, scroll: depth }); }
  }
  ['pointerdown', 'keydown', 'pointermove', 'touchstart'].forEach((t) => addEventListener(t, act, { passive: true, capture: true }));
  addEventListener('scroll', () => { act(); scr(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else { since = lastAct = Date.now(); } });
  addEventListener('pagehide', leave);

  // ---------- side cards: called by app.js whenever the content of a card has changed
  const KIND = [[/^(Them|Schwerpunkt)/, 'thema'], [/^(Projekt|Publikation|Auftrag|Abschlussarbeit)/, 'projekt'], [/^Person/, 'person'], [/^(Partner|Spin-off|Hochschule \/ Forschung|Firma|Stiftung)/, 'partner'],
    [/^Fachbereich/, 'fachbereich'], [/^(Departement|Institut|Kompetenzzentrum|Einheit)/, 'einheit'], [/^(Fachhochschule|Universität|ETH-Bereich|Hochschule)/, 'hochschule'], [/(Studium|Studienangebot|Weiterbildung|Kurs|Angebot|Bachelor|Master)/, 'angebot']];
  const NAMED = new Set(['thema', 'hochschule', 'einheit', 'fachbereich', 'angebot']), CONCRETE = new Set(['projekt', 'person', 'einheit', 'partner', 'angebot']);
  function find(art) { if (found) return; found = true; track('fund', { art, seite: page() }); }
  function karte(d) {
    clearTimeout(d._hkt);
    d._hkt = setTimeout(() => {                // a card fills in steps: wait until it is quiet
      if (!d.isConnected) return;
      const h = d.querySelector('.dbody h2')?.textContent.trim(), eb = (d.querySelector('.dbody .eyebrow')?.textContent || '').trim(); if (!h) return;
      const art = KIND.find(([re]) => re.test(eb))?.[1] || (d.querySelector('.dbody .pk-h, .dbody .pp-h') ? 'person' : 'andere'), L = +d.dataset.l || 1;
      if (seen.get(L) === h) return; seen.set(L, h); // compared on the device only
      track(`karte_${art}`, { seite: page(), stufe: L, objekt: NAMED.has(art) ? h : '' });
      if (CONCRETE.has(art)) find(art);
    }, 500);
  }

  // profile picked on the page «Personen» (shown in the page, not in a side card)
  function person() { track('karte_person', { seite: page(), stufe: 0 }); find('person'); }

  // ---------- clicks, filters, searches (one listener each, nothing to add in the views)
  const setVia = (v) => { via = v; viaT = Date.now(); };
  const cardTitle = (el) => { if (page() === 'personen' || page() === 'partner' || el.closest('.sp')) return ''; return el.closest('.card, article, section')?.querySelector('h2, h3')?.textContent || ''; };
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('a, button, [data-go]') || e.target; if (!t.closest) return;
    setVia(t.closest('.topbar nav') ? 'menue' : t.closest('.brand') ? 'logo' : t.closest('.footer') ? 'fuss' : t.closest('#sstack') ? 'karte' : t.closest('#gsel') ? 'auswahl' : t.closest('.results') ? 'suche' : 'inhalt');
    const a = e.target.closest('a[href^="http"]');
    if (a && a.host !== location.host) { track('extern', { host: a.host, seite: page() }); find('extern'); return; }
    const b = e.target.closest('button, a.ilink'); if (!b) return;
    if (b.matches('.tb')) { if (b.textContent !== 'Tabelle') return; track('tabelle', { karte: cardTitle(b), seite: page() }); } // capture phase: label before the switch
    else if (b.matches('.i, .ilink')) track('methode', { karte: cardTitle(b), seite: page() });
    else if (b.hasAttribute('aria-pressed') && !b.closest('#gsel')) track('filter', { was: b.closest('[aria-label]:not(button)')?.getAttribute('aria-label') || 'Knopf', seite: page() });
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input')) setVia('suche'); }, true);
  document.addEventListener('change', (e) => { const s = e.target;
    if (s.matches?.('select') && !s.closest('#gsel')) track('filter', { was: s.getAttribute('aria-label') || s.closest('label')?.querySelector('span')?.textContent || 'Auswahlliste', seite: page() }); }, true);
  const st = new WeakMap();
  document.addEventListener('input', (e) => { const i = e.target; if (!i.matches?.('input[type=search]')) return;
    clearTimeout(st.get(i)); st.set(i, setTimeout(() => {
      if (i.value.trim().length < 2) return; const feld = i.getAttribute('aria-label') || 'Suche';
      if (!searched.has(feld)) { searched.add(feld); track('suche', { feld, seite: page() }); }
      const r = i.closest('.search, .st-search')?.querySelector('.results') || (i.id === 'q' ? document.getElementById('res') : null);
      if (r && !r.hidden && !r.querySelector('a[href]') && !searched.has(`${feld} leer`)) { searched.add(`${feld} leer`); track('suche_leer', { feld, seite: page() }); }
    }, 1200)); }, true);

  // global selection: called by gsSet() in app.js
  function auswahl(patch) {
    const N = { fh: 'hochschule', th: 'thema', rg: 'region' };
    Object.entries(patch).forEach(([k, v]) => { if (N[k] && v) track(`auswahl_${N[k]}`, { wert: v, seite: page() }); });
    if (Object.values(patch).every((v) => !v)) track('auswahl_weg', { seite: page() });
  }
  // step of a story that stays in view for 2 s: called by pageStories() in app.js
  let stT = 0;
  function story(id, schritt) { clearTimeout(stT); stT = setTimeout(() => { const k = `story ${id} ${schritt}`; if (page() !== 'stories' || seen.has(k) || scrollY < 300) return; seen.set(k, 1); track('story', { story: id, schritt }); }, 2000); }
  const tuer = (t) => track('tuer', { tuer: t }); // start page, called by pageHome() in app.js
  // «Bericht erstellen»: called by bericht.js after each compilation and on download
  let brT = 0, brK = '';
  function bericht(s, geladen) {
    const d = { art: s.art === 'fh' ? 'hochschule' : 'thema', objekt: s.id, umfang: s.umf };
    if (geladen) { track('bericht_geladen', { ...d, kapitel: s.kap.length }); find('bericht'); return; }
    clearTimeout(brT); brT = setTimeout(() => { const k = Object.values(d).join(' '); if (page() !== 'bericht' || k === brK) return; brK = k; track('bericht_wahl', d); }, 5000);
  }
  const tour = (ende, schritt, was) => track('einfuehrung', { was, ende, schritt }); // short introduction closed, called by tour() in app.js
  Object.assign(window.HKT, { view, karte, auswahl, person, story, tuer, bericht, tour });
})();
