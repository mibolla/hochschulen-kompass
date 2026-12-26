// «Bericht erstellen» (UC-HL-06, ADR-033): options on the left, the compiled report on the right. Every click compiles the report anew.
// The report is one self-contained HTML file (inline CSS and SVG, logo embedded): the preview shows exactly the file that is downloaded.
// Two kinds: one Fachhochschule in focus (walk through its areas, chosen topics in depth) or one topic in focus (all FH together).
window.HKBericht = (() => {
  let X; // helpers and data of app.js, handed over by page()
  const LS = { lehre: '#1f5fa8', forschung: '#e8701a', weiterbildung: '#2f8a57', dienstleistung: '#8a63c7' };
  const FQ = { traeger: '#1f5fa8', fhv: '#7fb0df', bund: '#2f8a57', foerderung: '#e8701a', gebuehren: '#c9a227', dritte: '#8a63c7' };
  const GREY = '#9aa5ae', W = 640;
  const C = {}; const get = (f) => (C[f] ??= fetch(`data/${f}.json`).then((r) => { if (!r.ok) throw new Error(f); return r.json(); }).catch((e) => { delete C[f]; throw e; }));
  const esc = (s) => X.esc(s), fmt = (v, d) => X.fmt(v, d), sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
  const p0 = (v, d = 0) => `${fmt(100 * v, d)}\u00a0%`, sgn = (v) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(100 * v))}\u00a0%`, mio = (v) => `${fmt(v / 1e6, Math.abs(v) >= 1e8 ? 0 : 1)}\u00a0Mio.`;
  const sh = (id) => id.replace('org:', ''), org = (k) => X.orgById(`org:${k}`), kurz = (k) => org(k)?.kurz || k.toUpperCase();
  const FHS = ['zhaw', 'hesso', 'fhnw', 'hslu', 'bfh', 'supsi', 'ost', 'zhdk', 'fhgr', 'hwz', 'kalaidos'];
  const KTN = {ZH:'Zürich',BE:'Bern',LU:'Luzern',UR:'Uri',SZ:'Schwyz',OW:'Obwalden',NW:'Nidwalden',GL:'Glarus',ZG:'Zug',FR:'Freiburg',SO:'Solothurn',BS:'Basel-Stadt',BL:'Basel-Landschaft',SH:'Schaffhausen',AR:'Appenzell Ausserrhoden',AI:'Appenzell Innerrhoden',SG:'St. Gallen',GR:'Graubünden',AG:'Aargau',TG:'Thurgau',TI:'Tessin',VD:'Waadt',VS:'Wallis',NE:'Neuenburg',GE:'Genf',JU:'Jura'};
  const nurFH = (d) => d.fhs.filter((x) => org(x.f)?.typ !== 'Forschung'); // without CSEM (ADR-011)
  const http = (u) => (/^https?:\/\//.test(u || '') ? u : '');

  // ------------------------------------------------------------------ charts (plain SVG strings, 640 units wide)
  const ticks = (mx) => { const e = 10 ** Math.floor(Math.log10(mx || 1)), s = [0.2, 0.25, 0.5, 1, 2, 2.5].map((x) => x * e).find((x) => mx / x <= 5) || e * 2; const a = []; for (let v = 0; v < mx + s * 0.999; v += s) a.push(+v.toFixed(6)); return a; };
  const yl = (Y) => Y.map((y, i) => (Y.length <= 9 || (+y % 5 === 0 && i < Y.length - 2) || i === Y.length - 1 ? i : -1)).filter((i) => i >= 0);
  const kf = (v) => (v >= 1e6 ? `${fmt(v / 1e6, v % 1e6 ? 1 : 0)} Mio.` : fmt(v, v % 1 ? 1 : 0));
  // lines: ser = [{l, v, c, dash, thin}], names at the line ends
  function lines(Y, ser, { f = kf, h = 250, lab = (y) => y, unit = '' } = {}) {
    ser = ser.filter((s) => s.v.some((x) => x != null)); const L = 52, R = 118, T = 12, B = 26, tk = ticks(Math.max(...ser.flatMap((s) => s.v.filter((x) => x != null)), 1e-9)), top = tk.at(-1);
    const x = (i) => L + (W - L - R) * i / Math.max(1, Y.length - 1), y = (v) => T + (h - T - B) * (1 - v / top);
    const ends = ser.map((s) => { let i = s.v.length - 1; while (i >= 0 && s.v[i] == null) i--; return { s, i, y: y(s.v[i]), ty: y(s.v[i]) }; }).sort((a, b) => a.y - b.y);
    const late = ends.filter((e) => e.i > Y.length - 4); late.forEach((e, k) => { if (k && e.ty < late[k - 1].ty + 15) e.ty = late[k - 1].ty + 15; });
    const over = late.length ? late.at(-1).ty - (h - B) : 0; if (over > 0) for (let k = late.length - 1, m = h - B; k >= 0; k--, m -= 15) late[k].ty = Math.min(late[k].ty, m);
    const path = (v) => { let on = false; return v.map((u, i) => { if (u == null) { on = false; return ''; } const r = `${on ? 'L' : 'M'}${x(i).toFixed(1)},${y(u).toFixed(1)}`; on = true; return r; }).join(''); };
    return `<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Liniendiagramm: ${esc(ser.map((s) => s.l).join(', '))}">${tk.map((t) => `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 7}" y="${y(t) + 4}" text-anchor="end">${f(t)}</text>`).join('')}
      ${yl(Y).map((i) => `<text class="ax" x="${x(i)}" y="${h - 6}" text-anchor="middle">${lab(Y[i])}</text>`).join('')}
      ${ser.map((s) => `<path d="${path(s.v)}" fill="none" stroke="${s.c}" stroke-width="${s.thin ? 1.8 : 2.8}" stroke-linejoin="round"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>`).join('')}
      ${ends.map((e) => `<circle cx="${x(e.i)}" cy="${e.y}" r="3.6" fill="${e.s.c}"/><text x="${x(e.i) + 8}" y="${e.ty + 4}" class="${e.s.thin ? 'lb' : 'lbb'}">${esc(e.s.l)}</text>`).join('')}
      ${Y.map((yy, i) => { const t = ser.filter((s) => s.v[i] != null); return t.length ? `<rect class="hz" x="${x(i) - (W - L - R) / Y.length / 2}" y="${T}" width="${(W - L - R) / Y.length}" height="${h - T - B}" data-t="${esc(`<b>${lab(yy)}</b>${t.map((s) => `<br>${esc(s.l)}: <b>${f(s.v[i])}${unit}</b>`).join('')}`)}"/>` : ''; }).join('')}</svg>`;
  }
  // stacked columns: ser = [{l, v, c}]
  function cols(Y, ser, { f = kf, h = 230, lab = (y) => y, leg = true } = {}) {
    ser = ser.filter((s) => s.v.some((x) => x > 0)); const L = 52, R = 6, T = 12, B = 26, tot = Y.map((_, i) => sum(ser.map((s) => Math.max(0, s.v[i] || 0)))), tk = ticks(Math.max(...tot, 1e-9)), top = tk.at(-1), bw = (W - L - R) / Y.length;
    const y = (v) => T + (h - T - B) * (1 - v / top);
    return `${leg && ser.length > 1 ? legend(ser) : ''}<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Säulendiagramm">${tk.map((t) => `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 7}" y="${y(t) + 4}" text-anchor="end">${f(t)}</text>`).join('')}
      ${yl(Y).map((i) => `<text class="ax" x="${L + bw * (i + 0.5)}" y="${h - 6}" text-anchor="middle">${lab(Y[i])}</text>`).join('')}
      ${Y.map((yy, i) => { let a = 0; return `<g data-t="${esc(`<b>${lab(yy)}</b>: ${f(tot[i])}${ser.length > 1 ? ser.map((s) => (s.v[i] ? `<br>${esc(s.l)}: <b>${f(s.v[i])}</b>` : '')).join('') : ''}`)}">${ser.map((s) => { const v = Math.max(0, s.v[i] || 0); if (!v) return ''; const y1 = y(a), y2 = y(a + v); a += v; return `<rect x="${(L + bw * i + bw * 0.12).toFixed(1)}" y="${y2.toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${Math.max(0.6, y1 - y2 - (ser.length > 1 ? 0.8 : 0)).toFixed(1)}" fill="${s.c}"/>`; }).join('')}<rect class="hz" x="${L + bw * i}" y="${T}" width="${bw}" height="${h - T - B}"/></g>`; }).join('')}</svg>`;
  }
  const hell = (c) => { const n = parseInt(String(c).slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) > 158 ? ';color:#17232c;text-shadow:none' : ''; };
  const legend = (ser) => `<p class="leg">${ser.map((s) => `<span><i style="background:${s.c}"></i>${esc(s.l)}</span>`).join('')}</p>`;
  // horizontal bars: it = [{l, v, c, t (text), a (image html), n (note)}]
  const bars = (it, { f = kf, c = 'var(--c)', mx = Math.max(1e-9, ...it.map((x) => x.v)), w = 210 } = {}) => `<div class="bars" style="--w:${w}px">${it.map((x) => `<div><span>${x.a || ''}${esc(x.l)}${x.n ? `<small>${esc(x.n)}</small>` : ''}</span><u><b style="width:${Math.max(0.6, 100 * x.v / mx).toFixed(1)}%;background:${x.c || c}"></b></u><em>${x.t ?? f(x.v)}</em></div>`).join('')}</div>`;
  // one line split into shares: it = [{l, v, c}]
  const split = (it, f = kf) => { it = it.filter((x) => x.v > 0); const t = sum(it.map((x) => x.v)) || 1;
    return `<div class="split">${it.map((x) => `<i style="flex:${x.v};background:${x.c}${hell(x.c)}" data-t="${esc(`<b>${esc(x.l)}</b><br>${f(x.v)} · ${p0(x.v / t)}`)}">${x.v / t > 0.07 ? p0(x.v / t) : ''}</i>`).join('')}</div>${legend(it)}`; };
  // specialisation: point on a scale around 1 (0 … 3+)
  const lqs = (it) => `<div class="lq"><p><span></span><u><b>weniger</b><b>gleich</b><b>mehr als die anderen FH</b></u><em></em></p>${it.map(([l, q, un, n]) => { const x = Math.min(100, 100 * Math.log2(1 + Math.min(q, 7)) / 3), c = un ? '#8b97a1' : q >= 1 ? '#d0581a' : '#2a6db5', m = 100 / 3; return `<div><span>${esc(l)}</span><u><s></s><i style="left:${Math.min(x, m)}%;width:${Math.abs(x - m)}%;background:${c}"></i><b style="left:${x}%;background:${c}"></b></u><em>${fmt(q, 1)}×${n != null ? `<small>${fmt(n)}</small>` : ''}</em></div>`; }).join('')}</div>`;
  const heat = (head, rows, { f = (v) => fmt(v), mx = Math.max(1, ...rows.flatMap((r) => r.v.filter((x) => x != null))), rgb = '31,95,168', last = '' } = {}) => `<div class="hw"><table class="heat"><thead><tr><th></th>${head.map((h) => `<th>${esc(h)}</th>`).join('')}${last ? `<th>${last}</th>` : ''}</tr></thead><tbody>${rows.map((r) => `<tr><th>${r.a || ''}${esc(r.l)}</th>${r.v.map((v) => { const o = v ? 0.08 + 0.87 * Math.sqrt(Math.min(1, v / mx)) : 0; return `<td style="background:rgba(${rgb},${o.toFixed(2)});color:${o > 0.6 ? '#fff' : '#17232c'}">${v ? f(v) : ''}</td>`; }).join('')}${last ? `<td class="z">${r.z ?? '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  const spark = (v, c = 'var(--c)') => { const a = v.filter((x) => x != null); if (a.length < 3) return ''; const mx = Math.max(...a, 1e-9), x = (i) => 2 + 116 * i / (a.length - 1), y = (u) => 27 - 24 * u / mx; const d = a.map((u, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(u).toFixed(1)}`).join('');
    return `<svg class="spk" viewBox="0 0 122 30" aria-hidden="true"><path d="${d}L118,29L2,29Z" fill="${c}" opacity=".13"/><path d="${d}" fill="none" stroke="${c}" stroke-width="2"/><circle cx="118" cy="${y(a.at(-1)).toFixed(1)}" r="2.8" fill="${c}"/></svg>`; };
  const kpis = (it) => `<div class="kpis">${it.filter(Boolean).map(([v, l, s, sp]) => `<div><b>${v}</b><span>${l}</span>${sp || ''}${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>`;
  const fig = (t, body, src = '', note = '') => `<figure><figcaption>${t}</figcaption>${body}${note ? `<p class="nt">${note}</p>` : ''}${src ? `<p class="src">Quelle: ${src}</p>` : ''}</figure>`;
  const app = (h) => `${location.origin}${location.pathname}#/${h}`;
  const go = (h, l) => `<a class="go" href="${esc(app(h))}" target="_blank" rel="noopener">${l} im Kompass öffnen</a>`;

  // ------------------------------------------------------------------ sources
  const Q = { stu: 'BFS, SHIS-studex, Studierende an den FH (ohne PH)', fin: 'BFS, SHIS-FIN, Betriebserlöse der öffentlichen FH', wk: 'BFS, Studierende nach Wohnkanton vor Studienbeginn (T 15.2.4.2.2)', prj: 'Projektseiten der FH, ARAMIS, SNF Data Portal, CORDIS (EU), Stiftungen',
    ang: 'swissuniversities (studyprogrammes.ch), SDBB (berufsberatung.ch)', thm: 'Kompass-Ontologie; Projekte, Publikationen, Abschlussarbeiten und Angebote der FH', par: 'ARAMIS, Beteiligte der Projekte', orgq: 'Websites der Fachhochschulen' };

  // ------------------------------------------------------------------ chapters: Fachhochschule
  const K_FH = [
    ['studierende', 'Studierende', '<path d="M12 4 2 9l10 5 10-5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5"/>'], ['herkunft', 'Herkunft', '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'],
    ['angebot', 'Studium und Weiterbildung', '<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>'], ['forschung', 'Forschung', '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7 15h10"/>'],
    ['themen', 'Themenprofil', '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="m8.4 6.2 7.1.6M7.2 8.2l3.7 7.6M16.7 9.1l-3.5 6.8"/>'], ['partner', 'Partner', '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c0-4 2.5-6 5.5-6s5.5 2 5.5 6M15 14.5c3.5-.8 6.500 1.500 6.500 5"/>'],
    ['finanzen', 'Finanzierung', '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12v6c0 1.700 3.100 3 7 3s7-1.300 7-3v-6"/>'], ['organisation', 'Organisation', '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>']];
  const K_TH = [
    ['entwicklung', 'Entwicklung', '<path d="M3 20h18M5 16l5-5 4 3 6-8"/>'], ['schwerpunkte', 'Schwerpunkte', '<path d="M4 6h16M4 12h11M4 18h7"/>'], ['hochschulen', 'Wer daran arbeitet', '<path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"/>'],
    ['geld', 'Wer es finanziert', K_FH[6][2]], ['lehre', 'Studium und Weiterbildung', K_FH[2][2]], ['umfeld', 'Nachbarthemen und Partner', K_FH[4][2]], ['einblick', 'Projekte und Publikationen', '<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7"/>']];
  const kap = (s) => (s.art === 'fh' ? K_FH : K_TH);
  const fehlt = (s, k) => s.art === 'fh' && (((k === 'finanzen' || k === 'themen') && ['hwz', 'kalaidos'].includes(s.id)) || (k === 'herkunft' && !X.HK_FH[`org:${s.id}`]));

  const S0 = (id, arg = {}) => X.series({ org: id && `org:${id}`, ...arg });
  const y15 = 2015;
  async function fhKap(s) {
    const id = s.id, oid = `org:${id}`, o = org(id), n = o.kurz, lang = s.umf === 'lang', Y = X.STU.jahre, last = Y.length - 1, out = {}, on = (k) => s.kap.includes(k) && !fehlt(s, k);
    const vid = s.vgl === 'alle' || s.vgl === id ? null : s.vgl, vn = vid ? kurz(vid) : 'alle FH', vdat = vid ? `der ${vn}` : 'allen FH';
    const st = S0(id), fr = S0(id, { frauen: true }), wb = S0(id, { stufen: ['weiterbildung'] }), va = S0(vid), vf = S0(vid, { frauen: true });
    const i0 = st.findIndex((v) => v > 0), cut = (a, z = st) => a.map((v, i) => (z[i] > 0 ? v : null)), b = Math.max(i0, Y.indexOf(y15)), wa = st[last] / st[b] - 1, wv = va[b] ? va[last] / va[b] - 1 : null;
    const pred = X.META.orgs.filter((p) => p.nachfolger?.includes(oid)), bj = X.sy(Y[b]);
    const PQ = await get('projekt_quellen').catch(() => null), PY = Array.from({ length: 27 }, (_, i) => 2000 + i), pq = X.PKSRC5.map(([l, c], k) => ({ l, c, v: PY.map((y) => PQ?.n[id]?.[k]?.[y] || 0) })), pt = PY.map((_, i) => sum(pq.map((q) => q.v[i])));
    const A = await get('angebote'), ai = Object.fromEntries(A.felder.map((f, i) => [f, i])), off = A.zeilen.filter((z) => z[ai.org] === id), stufe = X.AN_ST.map(([l, c, g]) => ({ l, c, g, v: off.filter((z) => z[ai.stufe] === l).length }));
    const F = X.FIN, FY = F.jahre, fl = (x) => F.leistungen.map((l) => ({ l: l.label, c: LS[l.id], id: l.id, v: FY.map((_, i) => sum(Object.entries(F.werte).filter(([k]) => { const [a, , c] = k.split('|'); return (x ? a === `org:${x}` : true) && c === l.id; }).map(([, v]) => v[i]))) }));
    const fi = fehlt(s, 'finanzen') ? null : fl(id), ft = fi && FY.map((_, i) => sum(fi.map((q) => q.v[i]))), f0 = ft ? ft.findIndex((v) => v > 0) : -1, foA = (q) => q.find((z) => z.id === 'forschung').v.at(-1) / sum(q.map((z) => z.v.at(-1)));
    // at a glance
    out.blick = { q: 'Was ist das Wichtigste?', t: 'Auf einen Blick', b: kpis([
      [fmt(st[last]), `Studierende ${X.sy(Y[last])}`, `${sgn(wa)} seit ${bj}${wv == null ? '' : ` · ${vn} ${sgn(wv)}`}`, spark(cut(st))],
      [p0(fr[last] / st[last]), 'Frauenanteil', `${vn} ${p0(vf[last] / va[last])}`, spark(cut(fr.map((v, i) => v / (st[i] || 1))))],
      [fmt(off.length), 'Angebote', `${fmt(sum(stufe.filter((x) => x.g === 'S').map((x) => x.v)))} im Studium, ${fmt(sum(stufe.filter((x) => x.g !== 'S').map((x) => x.v)))} in Weiterbildung und Kursen`],
      sum(pt) && [fmt(sum(pt)), 'Projekte seit 2000', `${fmt(sum(pt.slice(-5)))} davon mit Start seit 2022`, spark(pt.slice(0, -1))],
      ft && [`${mio(ft.at(-1))}`, `CHF Erlöse ${FY.at(-1)}`, `${p0(foA(fi))} aus der Forschung`, spark(ft.slice(f0))],
      [fmt(wb[last]), 'in der Weiterbildung', `Studierende ${X.sy(Y[last])}`, spark(cut(wb))]]) };
    if (on('studierende')) {
      const fb = X.META.themen.map((t) => { const v = S0(id, { thema: t.id }); return { l: t.label, v: v[last], v0: v[b] }; }).filter((x) => x.v > 0).sort((p, q) => q.v - p.v);
      const ser = [...pred.map((p) => { const v = X.series({ org: p.id }); return { l: `${p.kurz} (bis ${X.sy(Y[i0 - 1] ?? Y[0])})`, v: v.map((u, i) => (i < i0 && u > 0 ? u : null)), c: GREY, dash: 1, thin: 1 }; }), { l: 'Studium', v: cut(st), c: 'var(--c)' }, { l: 'Weiterbildung', v: cut(wb), c: GREY, thin: 1 }];
      const idx = (a) => a.map((v, i) => (i >= b && a[b] && v ? 100 * v / a[b] : null));
      out.studierende = { q: 'Wie viele studieren hier, und was?', t: 'Studierende', k: `Die ${n} zählt <b>${fmt(st[last])}</b> Studierende, ${sgn(wa)} seit ${bj}${wv == null ? '' : ` (${vn} ${sgn(wv)})`}. Am grössten ist der Fachbereich <b>${esc(fb[0]?.l)}</b> mit ${p0(fb[0]?.v / st[last])}.`,
        b: fig(`Studierende der ${n} seit ${X.sy(Y[pred.length ? 0 : i0])}`, lines(Y, ser), Q.stu, pred.length ? `Bis ${X.sy(Y[i0 - 1])} weist das BFS nur die ${esc(pred.map((p) => p.name || p.kurz).join(', '))} als Ganzes aus (gestrichelt).` : '')
          + fig(`Fachbereiche ${X.sy(Y[last])}`, bars(fb.slice(0, lang ? 14 : 6).map((x) => ({ ...x, t: `${fmt(x.v)}<small>${p0(x.v / st[last])}</small>` }))), Q.stu)
          + (lang ? fig(`Frauenanteil: ${n} und ${vn}`, lines(Y, [{ l: n, v: cut(fr.map((v, i) => 100 * v / (st[i] || 1))), c: 'var(--c)' }, { l: vn, v: vf.map((v, i) => (va[i] ? 100 * v / va[i] : null)), c: GREY, thin: 1 }], { f: (v) => `${fmt(v, v % 1 ? 1 : 0)}\u00a0%`, h: 210 }), Q.stu)
            + (wv != null && b < last - 2 ? fig(`Wachstum im Vergleich (${bj} = 100)`, lines(Y.slice(b), [{ l: n, v: idx(st).slice(b), c: 'var(--c)' }, { l: vn, v: idx(va).slice(b), c: GREY, thin: 1 }], { f: (v) => fmt(v), h: 210 }), Q.stu) : '') : '') + go(`org/${id}`, `Seite der ${n}`) };
    }
    if (on('herkunft')) {
      const [H, G] = await Promise.all([get('herkunft'), get('geo_ch')]), g = X.HK_FH[oid], hy = H.jahre.at(-1), d = H.d[hy], val = (k) => d[k]?.[g] || 0, tot = sum(Object.keys(d).map(val)), ks = X.KT_NR.map((k) => [k, val(k)]).sort((p, q) => q[1] - p[1]), mx = ks[0][1] / tot, zf = /^ZFH/.test(g);
      const map = `<svg viewBox="0 0 ${G.breite} ${G.hoehe}" class="ch mp" role="img" aria-label="Karte der Wohnkantone">${G.kantone.map((k) => { const c = X.KT_NR[k.id - 1], v = val(c) / tot; return `<path d="${k.d}" fill="var(--c)" fill-opacity="${(0.05 + 0.9 * Math.sqrt(v / mx)).toFixed(2)}" stroke="#fff" stroke-width="1.6" data-t="${esc(`<b>${KTN[c]}</b><br>${fmt(val(c))} Studierende · ${p0(v, 1)}`)}"/>`; }).join('')}${G.seen.map((q) => `<path d="${q.d}" fill="#dfe9f1"/>`).join('')}</svg>`;
      const w = zf ? 'Die Zürcher Fachhochschule (ZHAW, ZHdK, HWZ zusammen)' : `Die ${n}`;
      out.herkunft = { q: 'Woher kommen die Studierenden?', t: 'Herkunft', k: `${w} holt <b>${p0(ks[0][1] / tot)}</b> der Studierenden aus dem Kanton ${KTN[ks[0][0]]}, ${p0(sum(ks.slice(0, 3).map((x) => x[1])) / tot)} aus den drei wichtigsten Kantonen und ${p0(val('AUS') / tot)} aus dem Ausland.`,
        b: fig(`Wohnkanton vor Studienbeginn, ${X.sy(hy)}`, `<div class="two">${map}${bars([...ks.slice(0, lang ? 12 : 7).filter((x) => x[1]).map(([l, v]) => ({ l: KTN[l], v, t: p0(v / tot, 1) })), { l: 'Ausland', v: val('AUS'), t: p0(val('AUS') / tot, 1), c: GREY }], { w: 116 })}</div>`, Q.wk, zf ? 'Das BFS weist ZHAW, ZHdK und HWZ hier nur gemeinsam aus.' : '')
          + (lang ? fig('Anteil aus dem Ausland', lines(H.jahre, [{ l: zf ? 'ZFH' : n, c: 'var(--c)', v: H.jahre.map((y) => { const t = sum(Object.keys(H.d[y] || {}).map((k) => H.d[y][k][g])); return t ? 100 * (H.d[y].AUS?.[g] || 0) / t : null; }) }], { f: (v) => `${fmt(v, v % 1 ? 1 : 0)}\u00a0%`, h: 190 }), Q.wk) : '') };
    }
    if (on('angebot')) {
      const tf = {}, feldVon = Object.fromEntries((await get('themen/index')).nodes.map((x) => [x.id, x.f])); off.forEach((z) => new Set((z[ai.th] || []).map((t) => feldVon[t] || t)).forEach((f) => { if (A.themenfelder[f]) tf[f] = (tf[f] || 0) + 1; }));
      const TF = Object.entries(tf).sort((p, q) => q[1] - p[1]), wbN = sum(stufe.filter((x) => x.g !== 'S').map((x) => x.v));
      out.angebot = { q: 'Was kann man hier lernen?', t: 'Studium und Weiterbildung', k: `Der Katalog nennt <b>${fmt(off.length)}</b> Angebote der ${n}; ${p0(wbN / (off.length || 1))} sind Weiterbildungen und Kurse${TF[0] ? `. Am häufigsten ist das Themenfeld <b>${esc(A.themenfelder[TF[0][0]])}</b>` : ''}.`,
        b: fig('Angebote nach Stufe', lang ? bars(stufe.filter((x) => x.v)) : split(stufe), Q.ang) + (TF.length ? fig('Angebote nach Themenfeld', bars(TF.slice(0, lang ? 16 : 6).map(([k, v]) => ({ l: A.themenfelder[k], v })), { c: '#8a3b8f' }), Q.ang, 'Ein Angebot kann zu mehreren Themenfeldern gehören.') : '') + go(`angebote/${id}`, 'Angebote') };
    }
    if (on('forschung')) {
      const a = X.AR.org[oid], gg = Object.entries(a?.geldgeber || {}).sort((p, q) => q[1] - p[1]).slice(0, lang ? 8 : 5), J = sum(pt.slice(-5)), V = sum(pt.slice(-10, -5)), top = pq.map((q) => [q.l, sum(q.v)]).sort((p, q) => q[1] - p[1])[0];
      out.forschung = { q: 'Wie viel wird geforscht?', t: 'Forschung', k: sum(pt) ? `Seit 2022 starteten <b>${fmt(J)}</b> erfasste Projekte, in den fünf Jahren davor ${fmt(V)}. Hauptquelle: ${top[0] === 'FH-Seite' ? 'Projektseiten der Hochschule' : esc(top[0])}.` : 'Für diese Hochschule sind keine Projekte erfasst.',
        b: (sum(pt) ? fig('Projekte nach Startjahr und Quelle', cols(PY, pq), Q.prj, 'Jedes Projekt zählt einmal. Die Quellen decken die Jahre verschieden gut ab; ein Teil des Anstiegs kommt aus besserer Erfassung. Neueste Jahre sind noch unvollständig.') : '')
          + (gg.length ? fig('Bundesprojekte nach Geldgeber, seit 2000', bars(gg.map(([l, v]) => ({ l: l === 'INNOSUISSE' ? 'Innosuisse' : l, v }))), 'ARAMIS') : '')
          + (lang && a ? fig('Bewilligte Gesamtkosten der Bundesprojekte, CHF', cols(X.AR.jahre, [{ l: 'CHF', v: a.chf, c: 'var(--c)' }]), 'ARAMIS', 'Gesamtkosten der Projekte, nicht der Anteil der Hochschule. Ab 2023 untererfasst.') : '') + go('projekte', 'Projekte') };
    }
    if (on('themen')) {
      const P = await get('themen/fh_profil'), R = P.themen.map((t) => [t[1], ...(t[3].alle[id] || []), t[0]]).filter((r) => r.length > 2), stark = R.filter((r) => !r[3] && r[1] >= 10 && r[2] > 1).sort((p, q) => q[2] - p[2]).slice(0, lang ? 12 : 7), gross = [...R].sort((p, q) => q[1] - p[1]).slice(0, lang ? 12 : 6);
      let ev = ''; if (lang && stark.length) { const [P1, P2] = await Promise.all([get('themen/fh_profil_1'), get('themen/fh_profil_2')]), q = (D, t) => D.themen.find((x) => x[0] === t)?.[3].alle[id]?.[1] || null;
        ev = fig('Wie sich die Spezialisierung entwickelt hat', heat([P2.zeitraum, P1.zeitraum, P.zeitraum], stark.map((r) => ({ l: r[0], v: [q(P2, r[4]), q(P1, r[4]), r[2]] })), { f: (v) => `${fmt(v, 1)}×`, mx: 8, rgb: '208,88,26' }), Q.thm, '1 = gleich viel Gewicht wie bei den anderen FH.')
          + fig('Themenfelder', lqs(P.felder.map((f) => [f[1], f[2].alle[id]?.[1], f[2].alle[id]?.[2], f[2].alle[id]?.[0]]).filter((x) => x[1] != null).sort((p, q2) => q2[1] - p[1])), Q.thm, 'Grau = kein belegter Unterschied zu den anderen. Rechts: Anzahl Objekte.'); }
      out.themen = { q: 'Wofür steht die Hochschule?', t: 'Themenprofil', k: stark[0] ? `Das klarste Profil zeigt die ${n} bei <b>«${esc(stark[0][0])}»</b>: Das Thema hat hier ${fmt(stark[0][2], 1)}-mal so viel Gewicht wie an den anderen FH${stark[1] ? `. Es folgen ${stark.slice(1, 3).map((r) => `«${esc(r[0])}»`).join(' und ')}` : ''}.` : `Am meisten arbeitet die ${n} zu <b>${esc(gross[0]?.[0])}</b>.`,
        b: (stark.length ? fig(`Worauf die ${n} spezialisiert ist, ${P.zeitraum}`, lqs(stark.map((r) => [r[0], r[2], r[3], r[1]])), Q.thm, 'Gewicht des Themas im Vergleich zu den anderen FH; nur Themen mit belegtem Unterschied und mindestens 10 Objekten. Rechts: Anzahl Objekte.') : '')
          + fig(`Die grössten Themen, ${P.zeitraum}`, bars(gross.map((r) => ({ l: r[0], v: r[1] })), { c: '#8a3b8f' }), Q.thm, 'Projekte, Publikationen, Abschlussarbeiten und Angebote.') + ev + go('themenkarte', 'Themen') };
    }
    if (s.th.length) {
      const T = await Promise.all(s.th.map((t) => get(`themen/t/${t}`)));
      out.vertieft = { q: 'Was macht die Hochschule in den gewählten Themen?', t: T.length === 1 ? 'Thema im Detail' : 'Themen im Detail', k: T.map((d) => { const f = d.fhs.find((x) => x.f === id); return `<b>${esc(d.l)}</b>: ${f ? `${p0(f.n / sum(nurFH(d).map((x) => x.n)))} der Arbeiten aller FH` : 'nichts erfasst'}`; }).join(' · '),
        b: T.map((d) => { const f = d.fhs.find((x) => x.f === id), al = d.ang?.fh?.find((x) => x[0] === id), rk = nurFH(d).sort((p, q) => q.n - p.n).findIndex((x) => x.f === id) + 1, U = d.insts.filter((u) => u.fh === id).slice(0, lang ? 6 : 3);
          if (!f) return `<div class="tief"><h3>${esc(d.l)}</h3><p class="nt">Zu diesem Thema ist an der ${n} nichts erfasst.</p></div>`;
          return `<div class="tief"><h3>${esc(d.l)}</h3>${kpis([[fmt(f.n), 'Arbeiten seit 2000', 'Projekte, Publikationen, Abschlussarbeiten'], [`${rk}.`, `Rang unter ${nurFH(d).length} FH`, 'nach Anzahl Arbeiten'], [f.lq == null ? '–' : `${fmt(f.lq, 1)}×`, 'Spezialisierung', f.lq == null ? 'zu wenig Daten' : f.lu ? 'kein belegter Unterschied' : f.lq > 1 ? 'mehr Gewicht als anderswo' : 'weniger Gewicht als anderswo'], [fmt((al?.[1] || 0) + (al?.[2] || 0)), 'Angebote', `${fmt(al?.[1] || 0)} Studium, ${fmt(al?.[2] || 0)} Weiterbildung`]])}
            ${fig(`Arbeiten der ${n} im Thema`, cols(d.per, [{ l: n, v: f.per, c: '#8a3b8f' }], { h: 170 }), Q.thm)}${U.length ? `<p class="un"><b>Institute:</b> ${U.map((u) => `${esc(u.name || u.id)} (${fmt(u.n)})`).join(', ')}</p>` : ''}${lang ? fig('Alle FH im Thema', bars(nurFH(d).sort((p, q) => q.n - p.n).slice(0, 10).map((x) => ({ l: x.k, v: x.n, c: x.f === id ? '#8a3b8f' : '#cfd6dc' })), { w: 90 }), Q.thm) : ''}${go(`themenkarte/${d.id}`, 'Thema')}</div>`; }).join('') };
    }
    if (on('partner')) {
      const D = await get('partner'), mine = D.projekte.map((p) => p[3].includes(oid)), L = D.orgs.filter((x) => x.id !== oid).map((x) => ({ l: x.n, t: x.t, id: x.id, v: x.p.filter((i) => mine[i]).length })).filter((x) => x.v > 0), ext = L.filter((x) => x.t !== 'Hochschule/Forschung').sort((p, q) => q.v - p.v), nF = L.filter((x) => x.t === 'Firma').length;
      const co = {}; D.projekte.forEach((p, i) => { if (mine[i]) p[3].forEach((z) => { if (z !== oid) co[z] = (co[z] || 0) + 1; }); }); const CO = Object.entries(co).sort((p, q) => q[1] - p[1]).slice(0, 8);
      out.partner = { q: 'Mit wem arbeitet die Hochschule zusammen?', t: 'Partner', k: ext.length ? `In den Projekten mit bekannten Beteiligten kommen <b>${fmt(nF)}</b> Firmen vor. Häufigster Partner ausserhalb der Hochschulen: <b>${esc(ext[0].l)}</b> (${fmt(ext[0].v)} ${ext[0].v === 1 ? 'Projekt' : 'Projekte'}).` : 'Zu dieser Hochschule sind keine Partner erfasst.',
        b: (ext.length ? fig('Häufigste Partner aus Wirtschaft und Verwaltung', bars(ext.slice(0, lang ? 15 : 8).map((x) => ({ l: x.l, v: x.v })), { c: '#b5476b', w: 270 }), Q.par, 'Anzahl gemeinsamer Projekte. ARAMIS nennt nicht bei jedem Projekt alle Beteiligten.') : '')
          + (CO.length && lang ? fig('Gemeinsame Projekte mit anderen Hochschulen', bars(CO.map(([k, v]) => ({ l: X.orgById(k)?.kurz || k, v })), { w: 120 }), Q.par) : '') + go('partner', 'Partner') };
    }
    if (on('finanzen') && f0 >= 0) {
      const y = FY.slice(f0), q = F.quellen, gr = q.gruppen.map((g) => ({ l: g.label, c: FQ[g.id], v: sum(q.codes.filter((c) => c.gruppe === g.id).map((c) => q.werte[`${oid}|${c.code}`]?.at(-1))) })), al = fl(vid), hv = sum(al.map((z) => z.v.at(-1))) > 0, w = ft.at(-1) / ft[f0] - 1;
      out.finanzen = { q: 'Woher kommt das Geld, und wofür?', t: 'Finanzierung', k: `Die ${n} nahm ${FY.at(-1)} <b>${mio(ft.at(-1))} CHF</b> ein${ft.length - f0 > 1 ? `, ${sgn(w)} gegenüber ${FY[f0]}` : ''}. ${p0(foA(fi))} entfallen auf die Forschung${hv ? ` (${vn} ${p0(foA(al))})` : ''}.`,
        b: fig('Erlöse nach Leistung, CHF', cols(y, fi.map((z) => ({ ...z, v: z.v.slice(f0) }))), Q.fin, f0 > 0 ? `Einzeln ausgewiesen ab ${FY[f0]}; vorher in der Vorgängerin enthalten.` : 'Nicht teuerungsbereinigt.')
          + fig(`Wer bezahlt, ${FY.at(-1)}`, split(gr, (v) => `${mio(v)} CHF`), Q.fin)
          + (lang && hv ? fig(`Aufteilung nach Leistung: ${n} und ${vn}, ${FY.at(-1)}`, [[n, fi], [vn, al]].map(([l, z]) => `<p class="sl">${l}</p>${split(z.map((u) => ({ ...u, v: u.v.at(-1) })), (v) => `${mio(v)} CHF`)}`).join(''), Q.fin) : '') + go('finanzierung', 'Finanzierung') };
    }
    if (on('organisation')) {
      const O = await get('organisation'), D = O.einheiten.filter((u) => u.parent === oid && !u.hist), z = O.struktur[oid];
      out.organisation = { q: 'Wie ist die Hochschule aufgebaut?', t: 'Organisation', k: `Trägerschaft: ${esc(z?.traeger || o.traeger || '–')}.${D.length ? ` ${fmt(D.length)} Einheiten auf der obersten Ebene.` : ''}`,
        b: D.length ? fig('Departemente und Hochschulen', `<div class="org">${D.map((u) => `<div><b>${esc(u.name)}</b>${lang ? `<small>${esc((u.fb || []).map((f) => X.fbLabel(f)).join(', '))}${u.standorte?.length ? ` · ${esc(u.standorte.join(', '))}` : ''}</small>` : ''}</div>`).join('')}</div>`, Q.orgq) : '<p class="nt">Zu dieser Hochschule ist keine Gliederung erfasst.</p>' };
    }
    return { titel: o.name, art: 'Hochschulbericht', sub: `Studium, Forschung, Themen und Finanzierung der ${n}`, vgl: `Vergleich mit ${vdat}`, logo: o.signet?.datei, out, ord: ['blick', 'studierende', 'herkunft', 'angebot', 'forschung', 'themen', 'vertieft', 'partner', 'finanzen', 'organisation'], app: `org/${id}`, farbe: '#1b67b2' };
  }

  // ------------------------------------------------------------------ chapters: Thema (all FH together)
  async function thKap(s) {
    const [d, IX] = await Promise.all([get(`themen/t/${s.id}`), get('themen/index')]), lang = s.umf === 'lang', out = {}, on = (k) => s.kap.includes(k), TR = IX.trend, typ = d.typ || {}, Y = d.jahre, chf = sum(d.chf_y), an = Object.fromEntries(X.AN_ST.map(([l]) => [l, d.ang?.n?.[l] || 0]));
    const stN = sum(X.AN_ST.filter((x) => x[2] === 'S').map((x) => an[x[0]])), wbN = (d.ang?.total || 0) - stN, sig = (k) => { const g = org(k)?.signet; return g && s._sig?.[k] ? `<img src="${s._sig[k]}" alt="">` : ''; };
    const smo = (t) => { const a = t.share_w || t.share; return a.map((_, i) => { const w = a.slice(Math.max(0, i - 1), i + 2); return 100 * sum(w) / w.length; }); }, i5 = Y.indexOf(2005), pj = Y.map((_, i) => sum(Object.values(d.y_src).map((v) => v[i])));
    const tr = d.m == null ? 'Für einen Trend gibt es zu wenig Daten' : Math.abs(d.m) < 0.05 ? `Der Anteil an der Tätigkeit der FH blieb ${TR.b} gegenüber ${TR.a} etwa gleich` : `Der Anteil an der Tätigkeit der FH ist ${TR.b} um <b>${fmt(Math.abs(d.m) * 100)} %</b> ${d.m > 0 ? 'grösser' : 'kleiner'} als ${TR.a}`;
    const FHn = nurFH(d).sort((p, q) => q.n - p.n), tot = sum(FHn.map((x) => x.n)), feld = IX.nodes.find((x) => x.id === d.f);
    out.blick = { q: 'Was ist das Wichtigste?', t: 'Auf einen Blick', b: kpis([
      [fmt(typ.Projekt || 0), 'Projekte seit 2000', '', spark(pj.slice(0, -1))], [fmt(typ.Publikation || 0), 'Publikationen', '', spark((d.y_typ.Publikation || []).slice(0, -1))], [fmt(typ.Abschlussarbeit || 0), 'Abschlussarbeiten', '', spark((d.y_typ.Abschlussarbeit || []).slice(0, -1))],
      [fmt(d.ang?.total || 0), 'Angebote heute', `${fmt(stN)} im Studium, ${fmt(wbN)} in Weiterbildung und Kursen`], [d.m == null ? '–' : sgn(d.m), 'Trend', `Anteil ${TR.b} gegenüber ${TR.a}`, spark(smo(d).slice(i5))], [chf ? mio(chf) : '–', 'CHF bewilligt', 'nur Projekte mit Betrag']]) };
    if (on('entwicklung')) {
      const V = await Promise.all(s.th.map((t) => get(`themen/t/${t}`))), pal = ['#1f5fa8', '#2f8a57', '#c9a227', '#b5476b'];
      out.entwicklung = { q: 'Wächst das Thema?', t: 'Entwicklung', k: `${tr}.`,
        b: fig(`Anteil an der Tätigkeit der FH${V.length ? ' im Vergleich' : ''}`, lines(Y.slice(i5), [{ l: d.k || d.l, v: smo(d).slice(i5), c: 'var(--c)' }, ...V.map((v, i) => ({ l: v.k || v.l, v: smo(v).slice(i5), c: pal[i % 4], thin: 1 }))], { f: (v) => `${fmt(v, v % 1 ? 1 : 0)} %` }), Q.thm, 'Projekte, Publikationen und Abschlussarbeiten, je Objektart gewichtet; gleitender Dreijahresschnitt.')
          + fig('Projekte nach Startjahr und Quelle', cols(Y, X.PKSRC5.map(([l, c]) => ({ l, c, v: d.y_src[l] || [] }))), Q.prj, 'Die neuesten Jahre sind noch unvollständig.')
          + (lang ? fig('Publikationen und Abschlussarbeiten', cols(Y, [{ l: 'Publikationen', c: '#2f8a57', v: d.y_typ.Publikation || [] }, { l: 'Abschlussarbeiten', c: '#c9a227', v: d.y_typ.Abschlussarbeit || [] }]), 'Repositorien der FH', 'Nicht jede FH veröffentlicht Abschlussarbeiten.') : '') + go(`themenkarte/${d.id}`, 'Thema') };
    }
    if (on('schwerpunkte')) {
      const F = d.e === 'F', L = F ? IX.nodes.filter((x) => x.f === d.id).map((x) => [x.id, x.l, x.n, null, x.m]) : d.sub || [], S = [...L].sort((p, q) => q[2] - p[2]), g = S.filter((x) => x[4] != null && x[2] >= 30).sort((p, q) => q[4] - p[4])[0];
      out.schwerpunkte = { q: 'Woraus besteht das Thema?', t: F ? 'Themen des Feldes' : 'Schwerpunkte', k: S.length ? `Am grössten ist <b>«${esc(S[0][1])}»</b>${g && g[4] > 0.05 ? `, am stärksten wächst <b>«${esc(g[1])}»</b> (${sgn(g[4])})` : ''}.` : 'Dieses Thema ist nicht weiter unterteilt.',
        b: S.length ? fig('Grösse und Trend', bars(S.slice(0, lang ? 20 : 8).map((x) => ({ l: x[1], v: x[2], c: X.tkCol(x[4]), t: `${fmt(x[2])}<small>${x[4] == null ? '–' : sgn(x[4])}</small>` })), { w: 260 }), Q.thm, `Balken = Anzahl Arbeiten seit 2000. Farbe und kleine Zahl = Trend ${TR.b} gegenüber ${TR.a}: orange wächst, blau schrumpft.`)
          + (lang && !F ? fig('Entwicklung der Schwerpunkte', heat(d.per, S.map((x) => ({ l: x[1], v: x[3] })), { rgb: '109,47,114' }), Q.thm) : '') : '' };
    }
    if (on('hochschulen')) {
      const sp = FHn.filter((x) => x.lq != null && !x.lu && x.lq > 1 && x.n >= 10).sort((p, q) => q.lq - p.lq)[0], ns = d.per.length - (lang ? 9 : 5), U = [...d.insts].sort((p, q) => q.n - p.n);
      out.hochschulen = { q: 'Welche Hochschulen arbeiten daran?', t: 'Wer daran arbeitet', k: FHn.length ? `Am meisten erfasst ist an der <b>${esc(FHn[0].k)}</b> (${p0(FHn[0].n / tot)} aller Arbeiten).${sp ? ` Am stärksten spezialisiert ist die <b>${esc(sp.k)}</b>: Das Thema hat dort ${fmt(sp.lq, 1)}-mal so viel Gewicht wie an den anderen FH.` : ''}` : 'Keine Hochschule erfasst.',
        b: fig('Arbeiten je Fachhochschule', heat(d.per.slice(ns), FHn.filter((x) => x.n >= 3).slice(0, 12).map((x) => ({ l: x.k, a: sig(x.f), v: x.per.slice(ns), z: x.lq == null ? '–' : `<b style="color:${x.lu ? '#5b6872' : x.lq >= 1 ? '#b84a12' : '#2a6db5'}">${fmt(x.lq, 1)}×</b>` })), { last: 'Spez.' }), Q.thm, 'Projekte, Publikationen und Abschlussarbeiten. Spez. = Gewicht des Themas 2022–2026 im Vergleich zu den anderen FH; grau = kein belegter Unterschied.')
          + (lang && U.length ? fig('Institute mit den meisten Arbeiten', bars(U.slice(0, 12).map((u) => ({ l: u.name || u.id, n: kurz(u.fh), v: u.n })), { w: 330 }), Q.thm) : '') };
    }
    if (on('geld')) {
      const I = d.per.map((_, i) => i).filter((i) => sum(X.TK_FUND.map(([k]) => d.fund[k]?.[i])) >= 3), ser = X.TK_FUND.filter(([k]) => d.fund[k]).map(([l, c]) => ({ l, c, v: d.fund[l] })), bek = ser.filter((x) => !['unbekannt', 'andere'].includes(x.l)).map((x) => [x.l, sum(x.v.slice(-3))]).sort((p, q) => q[1] - p[1])[0], S2 = I.slice(lang ? 0 : -4);
      out.geld = { q: 'Wer bezahlt die Projekte?', t: 'Wer es finanziert', k: bek?.[1] ? `Häufigster namentlich bekannter Geldgeber seit ${d.per.at(-3).slice(0, 4)}: <b>${esc(bek[0])}</b> (${fmt(bek[1])} Projekte).` : 'Zu den Geldgebern gibt es kaum Angaben.',
        b: fig('Geldgeber je Zeitraum, Anteil der Projekte', `${legend(ser)}<div class="sr">${S2.map((i) => { const t = sum(ser.map((x) => x.v[i])); return `<div><span>${d.per[i]}</span><div class="split">${ser.filter((x) => x.v[i]).map((x) => `<i style="flex:${x.v[i]};background:${x.c}${hell(x.c)}" data-t="${esc(`<b>${esc(x.l)}</b> ${d.per[i]}<br>${fmt(x.v[i])} Projekte · ${p0(x.v[i] / t)}`)}">${x.v[i] / t > 0.09 ? p0(x.v[i] / t) : ''}</i>`).join('')}</div><em>${fmt(t)}</em></div>`; }).join('')}</div>`, Q.prj, 'Ein Projekt mit mehreren Geldgebern zählt bei jedem. Rechts: Anzahl Nennungen.')
          + (lang && chf ? fig('Bewilligte Beträge nach Startjahr, CHF', cols(Y, [{ l: 'CHF', v: d.chf_y, c: '#c9a227' }]), Q.prj, 'Nur Projekte mit Betrag.') : '') };
    }
    if (on('lehre')) {
      const L = d.ang?.list || [], fh = [...(d.ang?.fh || [])].map((x) => ({ k: x[0], v: x[1] + x[2] })).sort((p, q) => q.v - p.v);
      out.lehre = { q: 'Wo kann man das lernen?', t: 'Studium und Weiterbildung', k: L.length ? `<b>${fmt(d.ang.total)}</b> Angebote behandeln das Thema: ${fmt(stN)} im Studium, ${fmt(wbN)} in Weiterbildung und Kursen. Am meisten hat die <b>${esc(kurz(fh[0]?.k || ''))}</b>.` : 'Im aktuellen Katalog behandelt kein Angebot das Thema.',
        b: L.length ? fig('Angebote nach Stufe', split(X.AN_ST.map(([l, c]) => ({ l, c, v: an[l] }))), Q.ang) + fig('Angebote je Fachhochschule', bars(fh.slice(0, lang ? 13 : 6).map((x) => ({ l: kurz(x.k), v: x.v })), { w: 100 }), Q.ang)
          + (lang ? `<h3>Angebote</h3><ul class="ls">${X.AN_ST.flatMap(([k]) => L.filter((z) => z[1] === k).slice(0, 6)).slice(0, 24).map((z) => `<li><span class="bd">${esc(z[1])}</span>${http(z[4]) ? `<a href="${esc(z[4])}" target="_blank" rel="noopener">${esc(z[0])}</a>` : esc(z[0])}<small>${esc(kurz(z[2]))}</small></li>`).join('')}</ul>` : '') + go(`angebote/-/${d.id}`, 'Angebote') : '' };
    }
    if (on('umfeld')) {
      const nb = (d.nb || []).slice(0, lang ? 10 : 6), pa = (d.partners || []).slice(0, lang ? 12 : 6);
      out.umfeld = { q: 'Womit hängt das Thema zusammen?', t: 'Nachbarthemen und Partner', k: nb[0] ? `Am engsten verbunden ist das Thema mit <b>«${esc(nb[0][1])}»</b>${nb[1] ? ` und <b>«${esc(nb[1][1])}»</b>` : ''}.` : 'Partner aus Wirtschaft und Gesellschaft in den erfassten Projekten.',
        b: (nb.length ? fig('Themen, die oft gemeinsam vorkommen', bars(nb.map((x) => ({ l: x[1], v: x[2], t: `${fmt(x[2], 1)}×` })), { w: 260 }), Q.thm, 'So viel häufiger als zufällig kommen beide Themen in derselben Arbeit vor.') : '') + (pa.length ? fig('Häufigste Partner', bars(pa.map((x) => ({ l: x[0], v: x[1] })), { c: '#b5476b', w: 300 }), Q.par, 'Anzahl Projekte.') : '') };
    }
    if (on('einblick')) {
      const ls = (L) => `<ul class="ls">${L.map((x) => `<li><span class="bd">${esc(x[1])}</span>${http(x[3]) ? `<a href="${esc(x[3])}" target="_blank" rel="noopener">${esc(x[0])}</a>` : esc(x[0])}<small>${esc([x[6] && kurz(x[6]), x[2] !== 'repo' && x[2], x[7] && `CHF ${fmt(x[7])}`].filter(Boolean).join(' · '))}</small></li>`).join('')}</ul>`, m = lang ? 14 : 5;
      out.einblick = { q: 'Woran wird konkret gearbeitet?', t: 'Projekte und Publikationen', k: d.newest?.[0] ? `Eine Auswahl der neuesten Arbeiten, darunter «${esc(d.newest[0][0])}».` : '',
        b: `${d.newest?.length ? `<h3>Neueste Projekte</h3>${ls(d.newest.slice(0, m))}` : ''}${d.big?.length ? `<h3>Grösste Projekte</h3>${ls(d.big.slice(0, lang ? 8 : 3))}` : ''}${lang && d.pubs?.length ? `<h3>Neue Publikationen</h3>${ls(d.pubs)}` : ''}<p class="src">Quelle: ${Q.prj}; Repositorien der FH</p>` };
    }
    return { titel: d.l, art: d.e === 'F' ? 'Themenfeldbericht' : 'Themenbericht', sub: `Forschung, Lehre und Weiterbildung an allen Fachhochschulen${feld ? ` · Themenfeld ${feld.l}` : ''}`, vgl: s.th.length ? `Vergleich mit ${s.th.map((t) => IX.nodes.find((x) => x.id === t)?.l).join(', ')}` : '', out, ord: ['blick', ...K_TH.map((k) => k[0])], app: `themenkarte/${d.id}`, farbe: '#7b3b82' };
  }

  // ------------------------------------------------------------------ assembly of the file
  const dataUrl = (u) => (C[`img:${u}`] ??= fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => b && new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); })).catch(() => null));
  const CSS = `*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;background:#f4f6f7;color:#17232c;font:16px/1.55 "Noto Sans","Helvetica Neue",Arial,sans-serif}h1,h2,h3{font-family:Archivo,"Helvetica Neue",Arial,sans-serif;line-height:1.15;margin:0;text-wrap:balance}p,figure{margin:0}a{color:var(--c)}
.kopf{background:#fff;border-bottom:1px solid #dbe1e5}.in{max-width:1060px;margin:0 auto;padding:0 28px}.kopf .in{padding-top:26px;padding-bottom:20px}.mk{display:flex;justify-content:space-between;font:600 .84rem Archivo,sans-serif;color:#5b6872;margin-bottom:26px}.mk a{color:inherit;text-decoration:none}
.eb{font:600 .78rem Archivo,sans-serif;color:var(--c)}.tr{display:flex;align-items:center;gap:18px;margin:6px 0 4px}.tr img{height:46px;max-width:110px;object-fit:contain}h1{font-size:clamp(1.8rem,4.5vw,2.7rem);font-weight:700;letter-spacing:-.02em}.sub{color:#5b6872;font-size:1.05rem}.meta{display:flex;flex-wrap:wrap;gap:2px 20px;margin-top:14px;font-size:.84rem;color:#5b6872}
.lay{display:grid;grid-template-columns:190px minmax(0,1fr);gap:28px;padding-top:22px;padding-bottom:40px;align-items:start}.toc{position:sticky;top:18px;font-size:.88rem}.toc a{display:flex;gap:9px;padding:5px 8px;border-radius:7px;color:#46535f;text-decoration:none;line-height:1.3}.toc a i{font-style:normal;color:#8a969f;min-width:1.1em}.toc a:hover{background:#e9edf0}.toc a.on{background:#fff;color:#17232c;font-weight:600}
section{background:#fff;border:1px solid #dbe1e5;border-radius:12px;padding:24px 28px 26px;margin-bottom:16px;scroll-margin-top:14px}.sh{display:flex;gap:14px;align-items:flex-start;margin-bottom:14px}.sh>i{font:600 1rem/34px Archivo,sans-serif;width:34px;height:34px;border-radius:50%;background:var(--c);color:#fff;text-align:center;flex:none}.sh p{font-size:.88rem;color:#5b6872}.sh h2{font-size:1.45rem;font-weight:600}
.key{background:color-mix(in srgb,var(--c) 10%,#fff);border-radius:9px;padding:12px 16px;font-size:1.04rem;line-height:1.5}figure{margin-top:22px}figcaption,section h3{font:600 1rem/1.3 Archivo,sans-serif;margin:0 0 8px}section>h3{margin-top:22px}.nt{font-size:.82rem;color:#5b6872;margin-top:6px;max-width:72ch}.src{font-size:.76rem;color:#6d7a84;margin-top:4px}
.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 26px}.kpis>div{border-top:3px solid var(--c);padding-top:9px}.kpis b{display:block;font:700 1.6rem/1.1 Archivo,sans-serif;font-variant-numeric:tabular-nums}.kpis span{display:block;font-size:.88rem}.kpis small{display:block;font-size:.78rem;line-height:1.35;color:#5b6872}.spk{display:block;width:100%;max-width:150px;height:auto;margin:5px 0 3px}
.kurz{list-style:none;margin:22px 0 0;padding:0}.kurz li{display:grid;grid-template-columns:150px 1fr;gap:14px;padding:9px 0;border-top:1px solid #e6eaed;font-size:.94rem;line-height:1.45}.kurz a{font-weight:600;text-decoration:none}
.ch{display:block;width:100%;height:auto;overflow:visible}.ch text{font:12px "Noto Sans",Arial,sans-serif;fill:#17232c}.ch .ax{fill:#5b6872}.ch .lbb{font-weight:600}.gr{stroke:#e6eaed}.hz{fill:transparent}.hz:hover,g:hover>.hz{fill:rgba(23,35,44,.05)}.leg{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:.8rem;color:#46535f;margin:0 0 6px}.leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
.bars>div{display:grid;grid-template-columns:var(--w) minmax(0,1fr) 92px;gap:12px;align-items:center;padding:3px 0;font-size:.88rem;line-height:1.25}.bars u{height:15px;text-decoration:none}.bars u b{display:block;height:100%;border-radius:0 4px 4px 0}.bars em,.lq em{font-style:normal;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}.bars small,.lq small{font-weight:400;color:#5b6872;margin-left:7px}
.split{display:flex;gap:2px;height:30px;margin-bottom:8px}.split i{font:600 .78rem/30px "Noto Sans",sans-serif;color:#fff;text-align:center;overflow:hidden;min-width:2px;text-shadow:0 0 2px rgba(0,0,0,.45)}.split i:first-child{border-radius:5px 0 0 5px}.split i:last-child{border-radius:0 5px 5px 0}.sl{font-size:.86rem;font-weight:600;margin:8px 0 3px}.sr>div{display:grid;grid-template-columns:84px 1fr 44px;gap:10px;align-items:center;font-size:.84rem;margin-bottom:4px}.sr .split{height:23px;margin:0}.sr .split i{line-height:23px;font-size:.72rem}.sr em{font-style:normal;text-align:right}
.lq>div,.lq>p{display:grid;grid-template-columns:250px minmax(0,1fr) 92px;gap:12px;align-items:center;font-size:.88rem;line-height:1.25;padding:4px 0}.lq u{position:relative;height:14px;text-decoration:none;background:linear-gradient(#e6eaed,#e6eaed) 0 50%/100% 2px no-repeat}.lq s{position:absolute;left:33.333%;top:-4px;bottom:-4px;border-left:1.5px solid #8a969f}.lq u i{position:absolute;top:5px;height:4px}.lq u b{position:absolute;top:1px;width:12px;height:12px;margin-left:-6px;border-radius:50%}.lq>p u{background:none;height:16px}.lq>p b{all:unset;position:absolute!important;font-size:.74rem;color:#5b6872;white-space:nowrap}.lq>p b:nth-child(1){left:0}.lq>p b:nth-child(2){left:33.333%;transform:translateX(-50%)}.lq>p b:nth-child(3){right:0}
.hw{overflow-x:auto}.heat{border-collapse:separate;border-spacing:2px;width:100%;font-size:.82rem;font-variant-numeric:tabular-nums}.heat tbody th:has(img){white-space:nowrap}.heat th{font-weight:500;text-align:left;padding:2px 6px 2px 0}.heat thead th{text-align:center;color:#5b6872;font-size:.75rem;padding:2px}.heat td{text-align:center;padding:5px 3px;border-radius:4px;min-width:38px}.heat img{height:16px;width:34px;object-fit:contain;object-position:left;vertical-align:-3px;margin-right:7px}
.two{display:grid;grid-template-columns:1.25fr 1fr;gap:22px;align-items:center}.two .bars>div{grid-template-columns:var(--w) 1fr 54px}.tief{border-top:1px solid #dbe1e5;margin-top:22px;padding-top:18px;--c:#7b3b82}.tief .kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.tief h3{font-size:1.2rem;margin-bottom:12px}.un{font-size:.88rem;margin-top:10px}.org{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}.org div{background:#f4f6f7;border-radius:8px;padding:10px 12px;font-size:.9rem;line-height:1.3}.org b{font-weight:600}.org small{display:block;color:#5b6872;margin-top:3px;font-size:.78rem}
.ls{list-style:none;margin:0;padding:0}.ls li{padding:7px 0;border-top:1px solid #e6eaed;font-size:.9rem;line-height:1.4}.ls small{color:#5b6872;margin-left:8px;white-space:nowrap}.bd{display:inline-block;font-size:.74rem;font-weight:600;background:#edf1f4;border-radius:5px;padding:1px 7px;margin-right:9px}.go{display:inline-block;margin-top:16px;font-size:.86rem}dl{margin:0;font-size:.9rem}dt{font-weight:600;margin-top:11px}dd{margin:0;color:#46535f}
#t{position:fixed;z-index:9;background:#17232c;color:#fff;border-radius:7px;padding:7px 10px;font-size:.8rem;line-height:1.4;pointer-events:none;max-width:260px}#t[hidden]{display:none}
@media(max-width:860px){.lay{grid-template-columns:minmax(0,1fr)}.toc{display:none}}@media(max-width:560px){.in{padding:0 14px}section{padding:18px 15px 20px}.bars>div{grid-template-columns:minmax(84px,38%) minmax(0,1fr) 84px;gap:8px}.lq>div,.lq>p{grid-template-columns:38% minmax(0,1fr) 70px;gap:8px}.lq>p b:nth-child(1),.lq>p b:nth-child(3){display:none}.two,.kurz li{grid-template-columns:minmax(0,1fr);gap:3px}.kpis,.tief .kpis{grid-template-columns:1fr 1fr}.sr>div{grid-template-columns:70px 1fr 34px}}
@page{size:A4;margin:14mm 13mm}@media print{body{background:#fff;font-size:10.5pt}.toc,#t,.go{display:none}.in{max-width:none;padding:0}.lay{display:block;padding:10px 0 0}section{border:0;border-top:1px solid #c3ccd2;border-radius:0;padding:14px 0}figure,.kpis>div,.kurz li,.ls li,.key,.sh{break-inside:avoid}.sh,.key,figcaption,section h3{break-after:avoid}figure{margin-top:14px}.bars>div,.lq>div{padding:1px 0;font-size:8.8pt}.bars u{height:11px}.ch{max-width:88%}.mp{max-width:100%}.heat td{padding:3px}.ls li{padding:4px 0}.key{padding:8px 12px;font-size:10.5pt}.mk{margin-bottom:12px}.kpis{grid-template-columns:repeat(3,1fr)}}`;
  const JS = `(function(){var d=document,t=d.getElementById('t'),L=[].slice.call(d.querySelectorAll('.toc a')),S=L.map(function(a){return d.getElementById(a.getAttribute('href').slice(1))});
function mv(e){var x=e.target.closest&&e.target.closest('[data-t]');if(!x){t.hidden=true;return}t.innerHTML=x.getAttribute('data-t');t.hidden=false;t.style.left=Math.min(e.clientX+14,innerWidth-t.offsetWidth-8)+'px';t.style.top=(e.clientY+16+t.offsetHeight>innerHeight?e.clientY-t.offsetHeight-12:e.clientY+16)+'px'}
d.addEventListener('mousemove',mv);d.addEventListener('click',function(e){var a=e.target.closest('a[href^="#"]');if(a){e.preventDefault();var z=d.getElementById(a.getAttribute('href').slice(1));if(z)z.scrollIntoView({behavior:'smooth'})}else mv(e)});d.addEventListener('mouseleave',function(){t.hidden=true});
function sp(){var k=0;S.forEach(function(s,i){if(s.getBoundingClientRect().top<120)k=i});if(innerHeight+scrollY>=d.documentElement.scrollHeight-4)k=S.length-1;L.forEach(function(a,i){a.classList.toggle('on',i===k)})}addEventListener('scroll',function(){t.hidden=true;sp()},{passive:true});sp()})();`;
  const methode = (s) => { const D = [['Quellen', `${s.art === 'fh' ? `${Q.stu}; ${Q.fin}; ${Q.wk}; ` : ''}${Q.prj}; ${Q.ang}. Adressen und Abrufdaten aller Quellen stehen in der App unter «Daten und Methodik».`],
    ['Themen', 'Jedes Projekt, jede Publikation, jede Abschlussarbeit und jedes Angebot ist über Titel und Beschreibung automatisch einem oder mehreren Themen zugeordnet. Einzelne Zuordnungen können falsch sein; Summen und Verhältnisse sind verlässlicher als Einzelfälle.'],
    ['Spezialisierung', 'Gewicht eines Themas in einer Hochschule, geteilt durch das Gewicht des Themas in den anderen FH. 1 heisst gleich viel, 2 doppelt so viel. Forschung zählt 60 %, Lehre und Weiterbildung 40 %.'],
    ['Grenzen', 'Gezeigt wird, was öffentlich erfasst ist. Eine Hochschule mit gut gepflegtem Repositorium erscheint grösser als eine ohne. Das laufende Jahr ist unvollständig.']]; if (s.art === 'fh') D.splice(1, 0, ['Studierende', 'Bachelor, Master und Diplom, ohne Pädagogische Hochschulen. Weiterbildung zählt separat.']);
    return `<dl>${D.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${go('daten', 'Daten und Methodik')}`; };
  async function build(s) {
    if (s.art === 'thema' && s.kap.includes('hochschulen')) { const G = FHS.filter((k) => org(k)?.signet); const U = await Promise.all(G.map((k) => dataUrl(org(k).signet.datei))); s = { ...s, _sig: Object.fromEntries(G.map((k, i) => [k, U[i]])) }; }
    const R = await (s.art === 'fh' ? fhKap(s) : thKap(s)), logo = R.logo && await dataUrl(R.logo), L = R.ord.filter((k) => R.out[k]).map((k) => ({ id: k, ...R.out[k] }));
    const kz = L.filter((c) => c.k); if (kz.length) L[0].b += `<ul class="kurz">${kz.map((c) => `<li><a href="#k-${c.id}">${c.t}</a><span>${c.k}</span></li>`).join('')}</ul>`;
    L.push({ id: 'methode', q: 'Woher stammen die Zahlen?', t: 'Daten und Methode', b: methode(s) });
    const heute = new Date().toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric' });
    return `<!doctype html><html lang="de-CH" style="--c:${R.farbe}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(R.titel)} – Bericht Hochschulen-Kompass</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700&family=Noto+Sans:wght@400;500;600&display=swap"><style>${CSS}</style></head><body>
<header class="kopf"><div class="in"><div class="mk"><a href="${esc(app(''))}" target="_blank" rel="noopener">Hochschulen-Kompass</a><span>${heute}</span></div><p class="eb">${R.art}</p><div class="tr">${logo ? `<img src="${logo}" alt="">` : ''}<h1>${esc(R.titel)}</h1></div><p class="sub">${esc(R.sub)}</p>
<p class="meta"><span>${s.umf === 'lang' ? 'Lange' : 'Kurze'} Fassung</span>${R.vgl ? `<span>${esc(R.vgl)}</span>` : ''}<span>Datenstand ${X.META.built.slice(0, 10).split('-').reverse().join('.')}</span><a href="${esc(app(R.app))}" target="_blank" rel="noopener">Im Kompass öffnen</a></p></div></header>
<div class="in lay"><nav class="toc" aria-label="Inhalt">${L.map((c, i) => `<a href="#k-${c.id}"><i>${i + 1}</i>${c.t}</a>`).join('')}</nav><main>${L.map((c, i) => `<section id="k-${c.id}"><div class="sh"><i>${i + 1}</i><div><p>${c.q}</p><h2>${c.t}</h2></div></div>${c.k ? `<p class="key">${c.k}</p>` : ''}${c.b}</section>`).join('')}</main></div><div id="t" hidden></div><script>${JS}<\/script></body></html>`;
  }

  // ------------------------------------------------------------------ options page
  const MEM = {}; // choices of this visit, per kind
  const frei = (art) => ({ art, id: art === 'fh' ? 'hslu' : 'ko-kuenstliche-intelligenz', umf: 'kurz', kap: (art === 'fh' ? K_FH : K_TH).map((k) => k[0]), th: [], vgl: 'alle' });
  const adr = (s) => `#/bericht/${s.art}/${s.id}/${s.umf}/${s.kap.length === kap(s).length ? 'alle' : s.kap.join('+') || '-'}/${s.th.join('+') || '-'}${s.art === 'fh' && s.vgl !== 'alle' ? `/${s.vgl}` : ''}`;
  async function page(main, ctx) {
    X = ctx; const IX = await get('themen/index'), N = IX.nodes.filter((x) => x.e === 'T' || x.e === 'F'), byId = Object.fromEntries(N.map((x) => [x.id, x])), FE = N.filter((x) => x.e === 'F').sort((a, b) => a.l.localeCompare(b.l, 'de')), TH = N.filter((x) => x.e === 'T').sort((a, b) => a.l.localeCompare(b.l, 'de'));
    if (!TH.some((t) => t.id === 'ko-kuenstliche-intelligenz')) MEM.ki = (TH.find((t) => /^Künstliche Intelligenz/.test(t.l)) || TH[0]).id;
    const [, , a, id, umf, kp, th, vg] = decodeURIComponent(location.hash).split('/'); let s = { ...frei(a === 'thema' ? 'thema' : a === 'fh' ? 'fh' : MEM.art || 'fh') }; if (s.art === 'thema' && MEM.ki) s.id = MEM.ki;
    Object.assign(s, MEM[s.art]);
    if (id && (s.art === 'fh' ? FHS.includes(id) : byId[id])) { if (id !== s.id) s.th = []; s.id = id; } if (umf) s.umf = umf === 'lang' ? 'lang' : 'kurz'; if (kp) s.kap = kp === 'alle' ? kap(s).map((k) => k[0]) : kap(s).map((k) => k[0]).filter((k) => kp.split('+').includes(k)); if (th) s.th = th.split('+').filter((t) => byId[t] && t !== s.id).slice(0, 6); if (FHS.includes(vg)) s.vgl = vg;
    let feld = '', suche = '', nr = 0, html = '', stark = [], pf = null;
    main.innerHTML = `<div class="br"><aside class="br-o" aria-label="Optionen des Berichts"></aside><div class="br-p"><div class="br-b"><span class="br-s" aria-live="polite"></span><button type="button" class="br-pr">Drucken oder PDF</button><button type="button" class="br-dl">Bericht herunterladen</button></div><iframe title="Vorschau des Berichts"></iframe></div></div>`;
    const O = main.querySelector('.br-o'), fr = main.querySelector('iframe'), stat = main.querySelector('.br-s');
    const ic = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`, chip = (t, on, act) => `<button type="button" class="br-c" data-${act}="${t.id}" aria-pressed="${on}">${esc(t.l)}</button>`;
    const picker = (act, on) => { const q = suche.toLowerCase(), base = act === 'id' ? [...FE, ...TH] : TH.filter((t) => t.id !== s.id), L = q ? base.filter((t) => t.l.toLowerCase().includes(q)).slice(0, 24) : feld ? base.filter((t) => t.f === feld || (act === 'id' && t.id === feld)) : act === 'th' ? stark.filter((t) => t.id !== s.id) : [];
      const gew = act === 'th' ? s.th.map((t) => byId[t]) : [byId[s.id]];
      return `${gew.length ? `<div class="br-g">${gew.map((t) => chip(t, true, act)).join('')}</div>` : ''}<input type="search" class="br-q" placeholder="Thema suchen" aria-label="Thema suchen" value="${esc(suche)}"><div class="br-l">${L.filter((t) => !on(t.id)).map((t) => chip(t, false, act)).join('') || (q ? '<p>Kein Thema gefunden.</p>' : '')}</div>
        <label class="br-f">Themenfeld <select><option value="">${act === 'th' ? (s.art === 'fh' ? 'Stärken der Hochschule' : 'Verwandte Themen') : 'wählen'}</option>${FE.map((f) => `<option value="${f.id}"${f.id === feld ? ' selected' : ''}>${esc(f.l)}</option>`).join('')}</select></label>`; };
    const paint = () => {
      const fh = s.art === 'fh', y = O.scrollTop;
      O.innerHTML = `<h1>Bericht erstellen</h1><p class="br-i">Anklicken, was der Bericht zeigen soll. Er passt sich sofort an.</p>
        <div class="br-seg" role="group" aria-label="Art des Berichts"><button type="button" data-art="fh" aria-pressed="${fh}">Eine Hochschule</button><button type="button" data-art="thema" aria-pressed="${!fh}">Ein Thema</button></div>
        ${fh ? `<section><h2>Hochschule</h2><div class="br-fh">${FHS.map((k) => `<button type="button" data-id="${k}" aria-pressed="${k === s.id}" title="${esc(org(k)?.name || k)}"><img src="${esc(org(k)?.signet?.datei || '')}" alt="">${esc(kurz(k))}</button>`).join('')}</div></section>` : `<section class="br-t"><h2>Thema</h2>${picker('id', (t) => t === s.id)}</section>`}
        <section><h2>Umfang</h2><div class="br-u">${[['kurz', 'Kurz', 'Hauptaussagen und die wichtigsten Bilder'], ['lang', 'Lang', 'mit Vergleichen, Listen und mehr Verlauf']].map(([k, l, t]) => `<button type="button" data-umf="${k}" aria-pressed="${s.umf === k}"><b>${l}</b><small>${t}</small></button>`).join('')}</div></section>
        <section><h2>Kapitel <button type="button" class="br-a" data-alle>${s.kap.length === kap(s).length ? 'keine' : 'alle'}</button></h2><div class="br-k">${kap(s).map(([k, l, p]) => { const x = fehlt(s, k); return `<button type="button" data-kap="${k}" aria-pressed="${!x && s.kap.includes(k)}"${x ? ' disabled title="Für diese Hochschule gibt es dazu keine Daten"' : ''}>${ic(p)}<span>${l}</span></button>`; }).join('')}</div></section>
        ${fh ? `<section class="br-t"><h2>Themen vertiefen <small>${s.th.length ? `${s.th.length} von 6` : 'freiwillig'}</small></h2>${picker('th', (t) => s.th.includes(t))}</section>
        <section><h2><label for="br-v">Vergleichen mit</label></h2><select id="br-v" class="br-v"><option value="alle">allen Fachhochschulen</option>${FHS.filter((k) => k !== s.id).map((k) => `<option value="${k}"${k === s.vgl ? ' selected' : ''}>${esc(kurz(k))}</option>`).join('')}</select></section>`
        : `<section class="br-t br-w"><h2>Mit Themen vergleichen <small>${s.th.length ? `${s.th.length} von 4` : 'freiwillig'}</small></h2><div class="br-l">${[...new Set([...s.th, ...stark.map((t) => t.id)])].filter((t) => byId[t] && t !== s.id).map((t) => chip(byId[t], s.th.includes(t), 'th')).join('')}</div></section>`}`;
      O.scrollTop = y;
    };
    // suggestions: strengths of the FH or neighbours of the topic
    const vor = async () => { const key = `${s.art}/${s.id}`; if (pf === key) return; pf = key; let L = [];
      try { if (s.art === 'fh') L = (await get('themen/fh_profil')).themen.map((t) => [t[0], ...(t[3].alle[s.id] || [])]).filter((r) => r.length > 1 && !r[3] && r[1] >= 10).sort((p, q) => q[2] - p[2]).slice(0, 8).map((r) => r[0]); else { const d = await get(`themen/t/${s.id}`); L = d.e === 'F' ? FE.filter((f) => f.id !== s.id).slice(0, 8).map((f) => f.id) : (d.nb || []).slice(0, 8).map((x) => x[0]); } } catch { /* no suggestions */ }
      if (pf !== key) return; stark = L.map((t) => byId[t]).filter(Boolean); if (document.activeElement?.classList.contains('br-q')) return; paint(); };
    const compile = async (ziel) => {
      const me = ++nr; MEM.art = s.art; MEM[s.art] = { ...s }; if (!location.hash.startsWith('#/bericht')) return; history.replaceState(null, '', adr(s)); stat.textContent = 'Der Bericht wird zusammengestellt …'; main.querySelector('.br').classList.add('lad');
      let h; try { h = await build({ ...s, kap: [...s.kap], th: [...s.th] }); } catch (e) { console.error(e); if (me === nr) { stat.textContent = 'Der Bericht konnte nicht erstellt werden. Bitte die Seite neu laden.'; main.querySelector('.br').classList.remove('lad'); } return; }
      if (me !== nr || !fr.isConnected) return; html = h; const w = fr.contentWindow, y = w.scrollY || 0, d = w.document; d.open(); d.write(h); d.close();
      const set = () => { const e = ziel && d.getElementById(`k-${ziel}`); w.scrollTo({ top: e ? e.offsetTop - 12 : ziel === 0 ? 0 : y, behavior: 'instant' }); }; set(); requestAnimationFrame(set);
      const c = d.querySelectorAll('section').length; stat.textContent = `${c} Kapitel, gedruckt rund ${Math.max(2, Math.round(d.documentElement.scrollHeight / 1150))} Seiten`; main.querySelector('.br').classList.remove('lad');
    };
    O.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const D = b.dataset; let z;
      if (D.art) { if (D.art === s.art) return; MEM[s.art] = { ...s }; s = { ...frei(D.art), ...(D.art === 'thema' && MEM.ki ? { id: MEM.ki } : {}), ...MEM[D.art] }; feld = suche = ''; stark = []; z = 0; }
      else if (D.id) { if (D.id === s.id) return; s.id = D.id; if (s.art === 'thema') { s.th = []; suche = ''; } if (s.vgl === s.id) s.vgl = 'alle'; stark = []; z = 0; }
      else if (D.umf) s.umf = D.umf;
      else if (D.kap) { const on = s.kap.includes(D.kap); s.kap = kap(s).map((k) => k[0]).filter((k) => (k === D.kap ? !on : s.kap.includes(k))); if (!on) z = D.kap; }
      else if ('alle' in D) s.kap = s.kap.length === kap(s).length ? [] : kap(s).map((k) => k[0]);
      else if (D.th) { const on = s.th.includes(D.th); if (!on && s.th.length >= (s.art === 'fh' ? 6 : 4)) { stat.textContent = `Höchstens ${s.art === 'fh' ? 6 : 4} Themen: bitte zuerst eines entfernen.`; return; } s.th = on ? s.th.filter((t) => t !== D.th) : [...s.th, D.th]; if (!on) z = s.art === 'fh' ? 'vertieft' : 'entwicklung'; if (s.art === 'thema' && !on && !s.kap.includes('entwicklung')) s.kap = K_TH.map((k) => k[0]).filter((k) => k === 'entwicklung' || s.kap.includes(k)); }
      else return;
      const sel = Object.entries(D)[0], f = `[data-${sel[0]}${sel[1] ? `="${CSS_(sel[1])}"` : ''}]`; paint(); O.querySelector(f)?.focus({ preventScroll: true }); vor(); compile(z); });
    const CSS_ = (v) => window.CSS.escape(v);
    O.addEventListener('change', (e) => { if (e.target.id === 'br-v') { s.vgl = e.target.value; compile(); } else if (e.target.closest('.br-f')) { feld = e.target.value; suche = ''; paint(); } });
    O.addEventListener('input', (e) => { if (!e.target.classList.contains('br-q')) return; suche = e.target.value; paint(); const q = O.querySelector('.br-q'); q.focus({ preventScroll: true }); q.setSelectionRange(suche.length, suche.length); });
    main.querySelector('.br-dl').onclick = () => { if (!html) return; const u = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })), a = document.createElement('a'); a.href = u; a.download = `Hochschulen-Kompass_Bericht_${(s.art === 'fh' ? kurz(s.id) : byId[s.id].l).replace(/[^\p{L}\p{N}]+/gu, '-')}_${s.umf}.html`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    main.querySelector('.br-pr').onclick = () => { if (html) { fr.contentWindow.focus(); fr.contentWindow.print(); } };
    paint(); vor(); compile(0);
  }
  return { page, build };
})();
