// Key-free company data for the daily scan.
//  - SEC EDGAR "company facts" (official XBRL data from 10-K / 10-Q filings): revenue, profit, EPS, cash flow, debt, equity...
//  - Yahoo Finance charts: prices, 52-week range, returns, beta, and month-end prices for P/E history.
// SEC requires a contact in the User-Agent: set the SEC_CONTACT secret (e.g. "Tenscore you@example.com").
'use strict';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = x => (typeof x === 'number' && isFinite(x) ? x : null);
const DAY = 864e5;
const UA = (process.env.SEC_CONTACT || '').trim();

// ---------- polite fetching ----------
let secLast = 0;
async function secJSON(url) {
  if (!UA) throw new Error('SEC_CONTACT is not set');
  for (let k = 0; k < 4; k++) {
    const wait = secLast + 125 - Date.now(); if (wait > 0) await sleep(wait); secLast = Date.now(); // ≤ 8 requests a second (SEC allows 10)
    let r; try { r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip, deflate' } }); } catch (e) { await sleep(2000 * (k + 1)); continue; }
    if (r.status === 404) return null;
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (k + 1)); continue; }
    if (!r.ok) throw new Error('SEC ' + r.status + ' ' + url);
    return r.json();
  }
  return null;
}
let yhLast = 0;
async function yahoo(url) {
  for (let k = 0; k < 3; k++) {
    const wait = yhLast + 220 - Date.now(); if (wait > 0) await sleep(wait); yhLast = Date.now();
    let r; try { r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Tenscore/1.0)' } }); } catch (e) { await sleep(1500 * (k + 1)); continue; }
    if (r.status === 404) return null;
    if (r.status === 429 || r.status >= 500) { await sleep(4000 * (k + 1)); continue; }
    if (!r.ok) return null;
    try { return await r.json(); } catch (e) { return null; }
  }
  return null;
}
const yh = s => (/\.L$/.test(s) || s.startsWith('^') ? s : s.replace(/\./g, '-'));

// ---------- Yahoo ----------
// batch quotes: { SYM: { c, pc, dp } }
async function quotes(syms) {
  const out = {};
  for (let i = 0; i < syms.length; i += 20) {
    const b = syms.slice(i, i + 20);
    const j = await yahoo('https://query1.finance.yahoo.com/v8/finance/spark?range=1d&interval=1d&symbols=' + b.map(s => encodeURIComponent(yh(s))).join(','));
    if (!j) continue;
    for (const s of b) {
      const x = j[yh(s)]; if (!x) continue;
      const cl = (x.close || []).filter(v => num(v) !== null), c = cl.length ? cl[cl.length - 1] : num(x.fulldayPrice);
      const pc = num(x.chartPreviousClose) ?? num(x.previousClose);
      if (num(c) !== null) out[s] = { c, pc, dp: pc ? (c - pc) / pc * 100 : null };
    }
  }
  return out;
}
// daily or monthly closes: [{ t, c, h, l }]
async function chart(sym, range, interval) {
  const j = await yahoo(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yh(sym))}?range=${range}&interval=${interval}&events=div`);
  const r = j && j.chart && j.chart.result && j.chart.result[0]; if (!r || !r.timestamp) return null;
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {}, adj = r.indicators && r.indicators.adjclose && r.indicators.adjclose[0] && r.indicators.adjclose[0].adjclose;
  const out = [];
  for (let i = 0; i < r.timestamp.length; i++) { const c = num(q.close && q.close[i]); if (c === null) continue; out.push({ t: r.timestamp[i] * 1000, c, a: num(adj && adj[i]) ?? c, h: num(q.high && q.high[i]) ?? c, l: num(q.low && q.low[i]) ?? c }); }
  const dv = r.events && r.events.dividends; out.divs = dv ? Object.values(dv).map(x => ({ t: x.date * 1000, v: num(x.amount) })).filter(x => x.v > 0).sort((a, b) => a.t - b.t) : [];
  return out;
}
// 52-week range, returns and beta from one year of daily prices (beta against the S&P 500 ETF)
function priceStats(d1y, spy1y) {
  if (!d1y || d1y.length < 30) return {};
  const last = d1y[d1y.length - 1], c = last.c, t = last.t;
  const at = ms => { let best = null; for (const x of d1y) { if (x.t <= ms) best = x; else break; } return best; };
  const back = days => at(t - days * DAY);
  const ret = (x) => x && x.c > 0 ? (c / x.c - 1) * 100 : null; // price-only, like the score was built on
  const m0 = new Date(t); const prevMonthEnd = Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth(), 1) - 1;
  const o = { hi: Math.max(...d1y.map(x => x.h)), lo: Math.min(...d1y.map(x => x.l)), r52: ret(back(364) || d1y[0]), rMTD: ret(at(prevMonthEnd)), mom: ret(back(182)) };
  // dividend yield: latest payment x payments in the last year (the usual "indicated" yield); 0 if none paid
  const dv = (d1y.divs || []).filter(x => x.t > t - 380 * DAY);
  o.div = dv.length ? dv[dv.length - 1].v * Math.min(Math.max(dv.length, 1), 12) / c * 100 : 0;
  if (dv.length >= 2 && dv[dv.length - 1].v > 3 * dv[dv.length - 2].v) o.div = dv.slice(0, -1).reduce((a, x) => a + x.v, 0) / c * 100; // one-off special dividend
  if (spy1y && spy1y.length > 30) {
    const sp = new Map(spy1y.map(x => [new Date(x.t).toISOString().slice(0, 10), x.a])), rs = [], rm = [];
    for (let i = 1; i < d1y.length; i++) {
      const k0 = new Date(d1y[i - 1].t).toISOString().slice(0, 10), k1 = new Date(d1y[i].t).toISOString().slice(0, 10);
      if (sp.has(k0) && sp.has(k1)) { rs.push(d1y[i].a / d1y[i - 1].a - 1); rm.push(sp.get(k1) / sp.get(k0) - 1); }
    }
    if (rs.length > 60) { const mr = rm.reduce((a, b) => a + b, 0) / rm.length, ms = rs.reduce((a, b) => a + b, 0) / rs.length; let cov = 0, vr = 0; for (let i = 0; i < rs.length; i++) { cov += (rs[i] - ms) * (rm[i] - mr); vr += (rm[i] - mr) ** 2; } if (vr > 0) o.beta = cov / vr; }
  }
  return o;
}

// ---------- SEC EDGAR ----------
async function tickerMap() {
  const j = await secJSON('https://www.sec.gov/files/company_tickers.json'); const m = {};
  for (const k in j || {}) { const x = j[k]; m[String(x.ticker).toUpperCase()] = x.cik_str; }
  return m;
}
const secTicker = s => s.toUpperCase().replace(/\./g, '-');

// concepts the score needs, best first; a company's newest-reported concept wins
const TAGS = {
  rev: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet', 'SalesRevenueGoodsNet', 'TotalRevenuesAndOtherIncome'],
  ni: ['NetIncomeLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'ProfitLoss'],
  eps: ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'EarningsPerShareBasic'],
  ocf: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsForCapitalImprovements'],
  dps: ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid'],
  eq: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'],
  ltd: ['LongTermDebt', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'DebtLongtermAndShorttermCombinedAmount'],
  ltdNc: ['LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations'],
  ltdCur: ['LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent'],
  std: ['ShortTermBorrowings', 'CommercialPaper', 'DebtCurrent'],
  ca: ['AssetsCurrent'], cl: ['LiabilitiesCurrent'],
  sh: ['WeightedAverageNumberOfDilutedSharesOutstanding'],
};
const UNIT = { eps: 'USD/shares', dps: 'USD/shares', sh: 'shares' };
const FORMS = /^(10-K|10-Q|10-KT|10-QT|20-F|40-F|6-K|8-K)/;

// EPS in old filings isn't adjusted for later stock splits. Share counts implied by profit / EPS jump at a split,
// so scale earlier EPS figures down by that factor.
function splitAdjust(out) {
  if (!out.eps || !out.ni) return;
  const ann = r => r.length === 3 && (Date.parse(r[1]) - Date.parse(r[0])) / 864e5 > 340;
  const ni = new Map(out.ni.r.filter(ann).map(r => [r[1], r[2]]));
  const pts = out.eps.r.filter(ann).filter(r => ni.has(r[1]) && Math.abs(r[2]) > 0.01).map(r => ({ end: r[1], sh: ni.get(r[1]) / r[2] })).filter(x => x.sh > 0).sort((a, b) => (a.end < b.end ? 1 : -1));
  const cuts = []; // { before: date, f: factor }
  for (let k = 1; k < pts.length; k++) {
    const ratio = pts[k - 1].sh / pts[k].sh;
    if (ratio >= 1.8) { const f = [2, 3, 4, 5, 8, 10, 15, 20, 25, 50].reduce((a, b) => (Math.abs(b - ratio) < Math.abs(a - ratio) ? b : a)); if (Math.abs(f - ratio) / f < 0.2) cuts.push({ before: pts[k].end, f }); }
  }
  if (!cuts.length) return;
  out.eps.r = out.eps.r.map(r => { const end = r.length === 3 ? r[1] : r[0]; let f = 1; for (const c of cuts) if (end <= c.before) f *= c.f; if (f === 1) return r; const v = r[r.length - 1] / f; return r.length === 3 ? [r[0], r[1], v] : [r[0], v]; });
  out.split = cuts;
}

// Shrink a company-facts file (megabytes) to the few rows we use (kilobytes), keeping ~11 years.
function compact(facts) {
  const g = (facts && facts.facts && facts.facts['us-gaap']) || {}, since = new Date(Date.now() - 11 * 365 * DAY).toISOString().slice(0, 10);
  const out = { name: facts && facts.entityName, v: 1 };
  for (const key in TAGS) {
    let best = null;
    for (const tag of TAGS[key]) {
      const u = g[tag] && g[tag].units, rows = u && (u[UNIT[key] || 'USD']);
      if (!rows) continue;
      const keep = rows.filter(x => FORMS.test(x.form || '') && num(x.val) !== null && x.end >= since);
      if (!keep.length) continue;
      const lastEnd = keep.reduce((a, x) => (x.end > a ? x.end : a), '');
      if (!best || lastEnd > best.lastEnd) best = { tag, lastEnd, keep };
    }
    if (!best) continue;
    // dedupe by period, keeping the latest filing (restatements win)
    const m = new Map();
    for (const x of best.keep.sort((a, b) => (a.filed < b.filed ? -1 : 1))) m.set((x.start || '') + '|' + x.end, x);
    out[key] = { tag: best.tag, r: [...m.values()].map(x => (x.start ? [x.start, x.end, x.val] : [x.end, x.val])) };
  }
  splitAdjust(out);
  return out;
}

const dt = s => Date.parse(s + 'T00:00:00Z');
const days = (a, b) => (dt(b) - dt(a)) / DAY + 1;
const near = (a, b, tol = 12) => Math.abs(dt(a) - dt(b)) <= tol * DAY;
// trailing-twelve-month value ending at `end`, from annual + year-to-date figures
function ttmAt(rows, end) {
  const dur = rows.filter(r => r.length === 3);
  const fy = dur.find(r => r[1] === end && days(r[0], r[1]) >= 350 && days(r[0], r[1]) <= 380);
  if (fy) return fy[2];
  const ytds = dur.filter(r => r[1] === end && days(r[0], r[1]) >= 80 && days(r[0], r[1]) <= 290).sort((a, b) => days(b[0], b[1]) - days(a[0], a[1]));
  for (const y of ytds) {
    const d = days(y[0], y[1]);
    const prevFy = dur.find(r => days(r[0], r[1]) >= 350 && days(r[0], r[1]) <= 380 && near(r[1], new Date(dt(y[0]) - DAY).toISOString().slice(0, 10), 10));
    const prevY = dur.find(r => Math.abs(days(r[0], r[1]) - d) <= 15 && near(r[1], new Date(dt(end) - 365 * DAY).toISOString().slice(0, 10), 12));
    if (prevFy && prevY) return y[2] + prevFy[2] - prevY[2];
  }
  // four separate quarters
  const qs = dur.filter(r => days(r[0], r[1]) >= 80 && days(r[0], r[1]) <= 100);
  const pick = []; let e = end;
  for (let k = 0; k < 4; k++) { const q = qs.find(r => near(r[1], e, 12)); if (!q) return null; pick.push(q[2]); e = new Date(dt(q[0]) - DAY).toISOString().slice(0, 10); }
  return pick.reduce((a, b) => a + b, 0);
}
function ends(rows) { return [...new Set(rows.filter(r => r.length === 3 && days(r[0], r[1]) >= 80).map(r => r[1]))].sort().reverse(); }
function latestTTM(c, key, maxAgeDays = 500) {
  const s = c[key]; if (!s) return null;
  for (const e of ends(s.r).slice(0, 4)) { if (Date.now() - dt(e) > maxAgeDays * DAY) break; const v = ttmAt(s.r, e); if (v !== null && v !== undefined) return { end: e, v }; }
  return null;
}
function ttmBefore(c, key, end, back = 365) {
  const s = c[key]; if (!s) return null; const target = new Date(dt(end) - back * DAY).toISOString().slice(0, 10);
  const e = ends(s.r).find(x => near(x, target, 20)); return e ? ttmAt(s.r, e) : null;
}
function latestInstant(c, key, maxAgeDays = 400) {
  const s = c[key]; if (!s) return null;
  const r = s.r.filter(x => x.length === 2).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0];
  return r && Date.now() - dt(r[0]) <= maxAgeDays * DAY ? { end: r[0], v: r[1] } : null;
}
function instantNear(c, key, end, tol = 20) { const s = c[key]; if (!s) return null; const r = s.r.find(x => x.length === 2 && near(x[0], end, tol)); return r ? r[1] : null; }
function annuals(c, key) { const s = c[key]; if (!s) return []; return s.r.filter(r => r.length === 3 && days(r[0], r[1]) >= 350 && days(r[0], r[1]) <= 380).sort((a, b) => (a[1] < b[1] ? -1 : 1)); }

// Price-independent figures from the filings (stored in data/edgar.json and refreshed about weekly).
// monthly = month-end prices, used once to build the quarterly P/E history.
function base(c, monthly) {
  if (!c) return null;
  const rev = latestTTM(c, 'rev'), ni = latestTTM(c, 'ni'), eps = latestTTM(c, 'eps'), ocf = latestTTM(c, 'ocf'), cap = latestTTM(c, 'capex'), dps = latestTTM(c, 'dps');
  const eq = latestInstant(c, 'eq'), ca = latestInstant(c, 'ca'), cl = latestInstant(c, 'cl');
  if (!eps && !rev && !ni) return null;
  const B = { asOf: (eps || rev || ni).end, name: c.name };
  // diluted shares implied by profit / EPS (works for any share-class mix); else weighted-average diluted shares
  if (ni && eps && Math.abs(eps.v) > 0.01 && ni.end === eps.end && ni.v / eps.v > 0) B.sh = ni.v / eps.v;
  else { const w = c.sh && c.sh.r.filter(r => r.length === 3).sort((a, b) => (a[1] < b[1] ? 1 : -1))[0]; if (w) B.sh = w[2]; }
  if (eps) B.eps = eps.v;
  if (ni) B.ni = ni.v;
  if (rev && rev.v > 0) { B.rev = rev.v; const r0 = ttmBefore(c, 'rev', rev.end); if (r0 > 0) B.revG = (rev.v / r0 - 1) * 100; if (ni) B.margin = ni.v / rev.v * 100; }
  if (eps) {
    const e0 = ttmBefore(c, 'eps', eps.end), A = annuals(c, 'eps');
    const a5 = A.length >= 6 ? A[A.length - 6] : null, aN = A[A.length - 1];
    if (a5 && aN && a5[2] > 0 && aN[2] > 0 && days(a5[1], aN[1]) > 4 * 365) B.epsG = ((aN[2] / a5[2]) ** (365 / (days(a5[1], aN[1]) - 1)) - 1) * 100;
    else if (e0 > 0 && eps.v > 0) B.epsG = (eps.v / e0 - 1) * 100;
  }
  if (ocf) B.fcf = ocf.v - Math.abs(cap ? cap.v : 0);
  if (eq) {
    B.eq = eq.v;
    if (eq.v > 0 && ni) { const e1 = instantNear(c, 'eq', new Date(dt(eq.end) - 365 * DAY).toISOString().slice(0, 10)); B.roe = ni.v / (e1 > 0 ? (eq.v + e1) / 2 : eq.v) * 100; }
    const ltd = latestInstant(c, 'ltd'), nc = latestInstant(c, 'ltdNc'), cur = latestInstant(c, 'ltdCur'), st = latestInstant(c, 'std');
    if (ltd || nc || cur || st) {
      let debt = ltd && near(ltd.end, eq.end, 40) ? ltd.v : ((nc && near(nc.end, eq.end, 40) ? nc.v : 0) + (cur && near(cur.end, eq.end, 40) ? cur.v : 0));
      if (st && near(st.end, eq.end, 40) && !(ltd && c.ltd.tag === 'DebtLongtermAndShorttermCombinedAmount')) debt += st.v;
      B.debt = debt;
    }
  }
  if (ca && cl && cl.v > 0 && near(ca.end, cl.end, 5)) B.cr = ca.v / cl.v;
  if (dps && dps.v >= 0) B.dps = dps.v; else if (!c.dps) B.dps = 0;
  // quarterly P/E and margin history from TTM EPS and month-end prices
  if (monthly && monthly.length && c.eps) {
    const pAt = e => { const t = dt(e) + DAY; let b = null; for (const x of monthly) { if (x.t <= t + 20 * DAY) b = x; else break; } return b && Math.abs(b.t - t) < 40 * DAY ? b.c : null; };
    const pe = [], mg = [];
    for (const e of ends(c.eps.r).slice(0, 44).reverse()) {
      const ev = ttmAt(c.eps.r, e), p = pAt(e); if (ev > 0 && p) pe.push({ t: dt(e), v: +(p / ev).toFixed(2) });
      if (c.rev && c.ni) { const rv = ttmAt(c.rev.r, e), nv = ttmAt(c.ni.r, e); if (rv > 0 && nv !== null) mg.push({ t: dt(e), v: +(nv / rv * 100).toFixed(2) }); }
    }
    B.hist = { pe: pe.slice(-40), margin: mg.slice(-40) };
  }
  for (const k in B) if (typeof B[k] === 'number' && !isFinite(B[k])) delete B[k];
  return B;
}
// Today's ratios from the stored figures and the current price (same units the score uses).
function ratios(B, price) {
  const m = {};
  if (!B || !(price > 0)) return m;
  const mcap = B.sh > 0 ? price * B.sh : null;
  if (B.eps != null) { m.eps = B.eps; m.pe = B.eps > 0 ? price / B.eps : null; }
  if (mcap && B.rev > 0) m.ps = mcap / B.rev;
  if (B.margin != null) m.margin = B.margin;
  if (B.revG != null) m.revG = B.revG;
  if (B.epsG != null) m.epsG = B.epsG;
  if (mcap && B.fcf != null && B.fcf !== 0) m.pfcf = B.fcf > 0 ? mcap / B.fcf : -1;
  if (B.eq > 0) { if (mcap) m.pb = mcap / B.eq; if (B.roe != null) m.roe = B.roe; if (B.debt != null) m.de = B.debt / B.eq; }
  if (B.cr != null) m.cr = B.cr;
  if (mcap) m.mcap = mcap / 1e6; // millions, like Finnhub
  for (const k in m) if (m[k] !== null && !isFinite(m[k])) m[k] = null;
  return m;
}
function metrics(c, price, monthly) { const B = base(c, monthly); return { m: ratios(B, price), hist: B && B.hist, asOf: B && B.asOf }; }

module.exports = { secJSON, tickerMap, secTicker, compact, base, ratios, metrics, quotes, chart, priceStats, yh, sleep };
