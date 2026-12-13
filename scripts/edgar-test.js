// Compares SEC EDGAR + Yahoo metrics with Finnhub's for a sample of companies. Manual check only (edgar-test.yml).
'use strict';
const F = require('./fundamentals.js'), SS = require('../score.js');
const KEY = process.env.FINNHUB_KEY;
const LIST = (process.env.TICKERS || 'AAPL,MSFT,NVDA,GOOGL,META,AMZN,BRK.B,JPM,BAC,WFC,GS,XOM,CVX,JNJ,PG,KO,PEP,WMT,COST,HD,MU,INTC,AMD,TSLA,NFLX,DIS,V,MA,UNH,LLY,ABBV,MRK,PFE,T,VZ,NEE,DUK,O,PLD,AMT,CAT,DE,BA,GE,F,GM,ACI,CMG,BKNG,ORCL').split(',');
const FIELDS = ['pe', 'eps', 'ps', 'pb', 'pfcf', 'margin', 'roe', 'de', 'cr', 'epsG', 'revG', 'div', 'mcap', 'hi', 'lo', 'r52', 'mom', 'beta'];
const fmt = v => (v === null || v === undefined ? '—' : Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2));
(async () => {
  const map = await F.tickerMap();
  const spy = await F.chart('SPY', '1y', '1d');
  const q = await F.quotes(LIST);
  const agree = {}, tot = {};
  for (const sym of LIST) {
    const cik = map[F.secTicker(sym)];
    if (!cik) { console.log(sym, 'no CIK'); continue; }
    const t0 = Date.now();
    const facts = await F.secJSON(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`);
    const c = F.compact(facts), size = JSON.stringify(c).length;
    const [d1y, mon] = await Promise.all([F.chart(sym, '1y', '1d'), F.chart(sym, '10y', '1mo')]);
    const price = q[sym] && q[sym].c;
    const e = F.metrics(c, price, mon), ps = F.priceStats(d1y, spy);
    const mine = { ...e.m, ...ps };
    let fin = {};
    if (KEY) { const r = await fetch(`https://finnhub.io/api/v1/stock/metric?symbol=${encodeURIComponent(sym)}&metric=all&token=${KEY}`); if (r.ok) fin = SS.metr((await r.json()).metric, null); }
    console.log(`\n${sym} (${c.name}) price ${price} · facts ${(size / 1024).toFixed(0)} KB · as of ${e.asOf} · ${Date.now() - t0} ms · tags ${Object.entries(c).filter(([k, v]) => v && v.tag).map(([k, v]) => k + '=' + v.tag).join(' ')}`);
    console.log('  field   edgar/yahoo   finnhub');
    for (const f of FIELDS) {
      const a = mine[f], b = fin[f];
      let mark = '';
      if (num(a) !== null && num(b) !== null) { const ok = Math.abs(a - b) <= Math.max(0.15 * Math.abs(b), f === 'div' || f === 'de' || f === 'cr' ? 0.1 : 1); tot[f] = (tot[f] || 0) + 1; if (ok) agree[f] = (agree[f] || 0) + 1; mark = ok ? '' : '  <-- differs'; }
      else if (num(b) !== null) mark = '  <-- missing';
      console.log('  ' + f.padEnd(7) + fmt(a).padStart(12) + fmt(b).padStart(12) + mark);
    }
    if (e.hist) console.log('  P/E history points:', e.hist.pe.length, 'median', fmt(SS.median(e.hist.pe.map(x => x.v))));
  }
  console.log('\nAgreement within 15% (or small absolute gap):');
  for (const f of FIELDS) if (tot[f]) console.log('  ' + f.padEnd(7) + `${agree[f] || 0}/${tot[f]}`);
})().catch(e => { console.error(e); process.exit(1); });
function num(x) { return typeof x === 'number' && isFinite(x) ? x : null; }
