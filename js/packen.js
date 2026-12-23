// Data files are stored by column with repeated texts once (tools/packen.py). This undoes it when a file is read, so the rest of the app sees plain records.
(() => {
  const dec = (n) => {
    const [t, a, b, c] = n;
    if (t === 0) return a;
    if (t === 1) return b.map((i) => a[i]);
    if (t === 2) return dec(b).map((v) => a + v);
    if (t === 3) { const o = Array.from({ length: n[4] }, () => ({})); a.forEach((k, j) => { const m = b[j]; dec(c[j]).forEach((v, i) => { o[m ? m[i] : i][k] = v; }); }); return o; }
    if (t === 4) { const f = dec(b); let i = 0; return a.map((l) => f.slice(i, i += l)); }
    if (t === 5) { const x = a.map(dec); return x[0].map((_, i) => x.map((y) => y[i])); }
    if (t === 6) { const o = new Array(b).fill(null); dec(c).forEach((v, i) => { o[a[i]] = v; }); return o; }
    const x = b.map(dec), p = b.map(() => 0); return a.map((i) => x[i][p[i]++]);
  };
  const auf = (x) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return x;
    if (x.$) { const v = dec(x.$); if (!x.$s) return v; const o = {}; dec(x.$s).forEach((k, i) => { o[k] = v[i]; }); return o; }
    const o = {}; for (const k in x) o[k] = auf(x[k]); return o;
  };
  const f = window.fetch;
  window.fetch = async (u, o) => {
    const r = await f(u, o);
    if (typeof u === 'string' && /^(\.\/)?data\//.test(u)) { const j = r.json.bind(r); r.json = async () => { const x = await j(); return x?.$k ? auf(x.d) : x; }; }
    return r;
  };
})();
