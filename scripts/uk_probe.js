// one-off: find which free UK price addresses answer from GitHub
const UA={headers:{'User-Agent':'Mozilla/5.0 (tenscore)'}};
const urls=['https://stooq.com/q/l/?s=vod.uk&f=sd2t2ohlcv&h&e=csv','https://stooq.com/q/l/?s=vod.uk+bp.uk&f=sd2t2ohlcv&h&e=csv','https://stooq.pl/q/l/?s=vod.uk&f=sd2t2ohlcv&h&e=csv',
 'https://stooq.com/q/d/l/?s=vod.uk&i=d','https://query1.finance.yahoo.com/v8/finance/chart/VOD.L?range=5d&interval=1d','https://query2.finance.yahoo.com/v8/finance/chart/BP.L?range=1d&interval=5m'];
(async()=>{for(const u of urls){try{const r=await fetch(u,UA);const t=await r.text();console.log('PROBE',r.status,u,'=>',t.slice(0,220).replace(/\s+/g,' '))}catch(e){console.log('PROBE ERR',u,e.message)}}})();
