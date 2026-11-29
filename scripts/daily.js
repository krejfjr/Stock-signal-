// Daily job: scores the market, runs the practice accounts and saves weekly snapshots.
// Runs on GitHub Actions (see .github/workflows/daily.yml). Needs the FINNHUB_KEY secret.
'use strict';
const fs=require('fs'),path=require('path');
const SS=require('../score.js');
const KEY=process.env.FINNHUB_KEY,BASE=process.env.FINNHUB_BASE||'https://finnhub.io/api/v1';
if(!KEY){console.error('FINNHUB_KEY is not set. Add it under Settings > Secrets and variables > Actions.');process.exit(1)}
const DATA=path.join(__dirname,'..','data');fs.mkdirSync(DATA,{recursive:true});
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'))}catch(e){return d}};
const write=(f,v)=>fs.writeFileSync(path.join(DATA,f),JSON.stringify(v,(k,x)=>typeof x==='number'&&!Number.isInteger(x)?+x.toFixed(4):x));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const num=SS.num,NOW=+process.env.NOW_MS||Date.now(),TODAY=new Date(NOW).toISOString().slice(0,10),WEEK=7*864e5;

const calls=[];
async function api(p,params={}){
  for(let attempt=0;attempt<4;attempt++){
    for(;;){const t=Date.now();while(calls.length&&t-calls[0]>60000)calls.shift();if(calls.length<(+process.env.RATE||50)){calls.push(t);break}await sleep(60100-(t-calls[0]))}
    const u=new URL(BASE+'/'+p);for(const k in params)u.searchParams.set(k,params[k]);u.searchParams.set('token',KEY);
    let r;try{r=await fetch(u)}catch(e){await sleep(3000);continue}
    if(r.status===429){await sleep(15000);continue}
    if(r.status===401)throw new Error('Finnhub rejected the API key (401). Check the FINNHUB_KEY secret.');
    if(!r.ok)return null;
    try{return await r.json()}catch(e){return null}}
  return null}
const series=a=>Array.isArray(a)?a.filter(x=>num(x.v)!==null&&x.period).map(x=>({t:+new Date(x.period),v:x.v})).sort((a,b)=>a.t-b.t).slice(-32):[];

(async()=>{
  const prev=read('market.json',{stocks:{}}),P0=prev.stocks||{},stocks={};
  let n=0;
  for(const [sym,name] of SS.UNI){
    const old=P0[sym]||{};
    const q=await api('quote',{symbol:sym});
    if(!q||!(num(q.c)>0)){if(old.q)stocks[sym]=old;continue}
    const mt=await api('stock/metric',{symbol:sym,metric:'all'})||{};
    const d={name:old.name||name,ind:old.ind||null,q:{c:num(q.c),dp:num(q.dp)},m:SS.metr(mt.metric,null),
      hist:{pe:series(mt.series&&mt.series.quarterly&&(mt.series.quarterly.peTTM||mt.series.quarterly.pe)),margin:series(mt.series&&mt.series.quarterly&&mt.series.quarterly.netMargin)},
      logo:old.logo||null,rec:old.rec||null,recT:old.recT||0,earn:old.earn||[],earnT:old.earnT||0,shares:old.shares||[],profT:old.profT||0,sh:old.sh||[]};
    if(!d.hist.pe.length&&old.hist)d.hist=old.hist;
    if(NOW-d.profT>WEEK-36e5||!d.logo){const p=await api('stock/profile2',{symbol:sym});if(p&&p.name){d.name=p.name;if(p.logo)d.logo=p.logo;d.ind=p.finnhubIndustry||d.ind;d.m.mcap=num(p.marketCapitalization);
      if(num(p.shareOutstanding)>0){d.shares=d.shares.filter(x=>NOW-x.t<400*864e5);d.shares.push({t:NOW,v:p.shareOutstanding})}d.profT=NOW}}
    else if(old.m)d.m.mcap=old.m.mcap;
    if(NOW-d.recT>WEEK-36e5){const rc=await api('stock/recommendation',{symbol:sym});const r0=Array.isArray(rc)&&rc[0];if(r0){d.rec={sb:r0.strongBuy||0,b:r0.buy||0,h:r0.hold||0,s:r0.sell||0,ss:r0.strongSell||0,period:r0.period};d.recT=NOW}}
    if(NOW-d.earnT>WEEK-36e5){const e=await api('stock/earnings',{symbol:sym,limit:4});if(Array.isArray(e)){d.earn=e.slice(0,4).map(x=>({actual:num(x.actual),estimate:num(x.estimate),period:x.period}));d.earnT=NOW}}
    // yearly rate of share-count change, once there are at least 60 days of history
    const sh=d.shares;if(sh.length>=2){const a=sh[0],b=sh[sh.length-1],yrs=(b.t-a.t)/(365*864e5);if(yrs>=60/365)d.dil=((b.v/a.v)**(1/yrs)-1)*100}
    stocks[sym]=d;n++;
    if(n%10===0)console.log(`Scanned ${n}/${SS.UNI.length}`);
  }
  const ctx=SS.buildCtx(stocks);
  for(const sym in stocks){const d=stocks[sym],sc=SS.scoreOne(sym,d,ctx,null);if(!sc||sc.s==null){d.sc=null;continue}
    const hist=(d.sh||[]).filter(x=>x.d!==TODAY),sm=SS.smooth(hist,sc.s);
    d.sh=[...hist,{d:TODAY,s:Math.round(sc.s*100)/100}].slice(-5);
    d.sc={s:Math.round(sm*100)/100,today:Math.round(sc.s*100)/100,v:SS.verdict(sm),n:sc.n,N:sc.N}}
  const spyQ=await api('quote',{symbol:'SPY'}),spy=spyQ&&num(spyQ.c)>0?num(spyQ.c):(prev.spy&&prev.spy.c)||null;
  write('market.json',{t:NOW,spy:{c:spy,dp:spyQ&&num(spyQ.dp)},stocks});
  console.log(`Saved ${Object.keys(stocks).length} stocks.`);
  // daily price history (about 400 days) for the portfolio chart
  const PR=read('prices.json',{d:[],p:{}});let idx=PR.d.indexOf(TODAY);if(idx<0){PR.d.push(TODAY);idx=PR.d.length-1}
  const putP=(s,c)=>{const arr=PR.p[s]||(PR.p[s]=[]);while(arr.length<PR.d.length)arr.push(null);arr[idx]=c};
  for(const s in stocks)if(stocks[s].q&&stocks[s].q.c)putP(s,stocks[s].q.c);if(spy)putP('SPY',spy);
  for(const s in PR.p)while(PR.p[s].length<PR.d.length)PR.p[s].push(null);
  if(PR.d.length>400){const cut=PR.d.length-400;PR.d=PR.d.slice(cut);for(const s in PR.p)PR.p[s]=PR.p[s].slice(cut)}
  write('prices.json',PR);

  // ranked lists from the smoothed scores; at least 70% of indicators needed to be ranked
  const ok=Object.entries(stocks).filter(([s,d])=>d.sc&&d.sc.n>=d.sc.N*0.7&&d.q&&d.q.c);
  const buys=ok.filter(([s,d])=>d.sc.v==='Buy').sort((a,b)=>b[1].sc.s-a[1].sc.s),sells=ok.filter(([s,d])=>d.sc.v==='Sell').sort((a,b)=>a[1].sc.s-b[1].sc.s);
  const px=s=>stocks[s]&&stocks[s].q.c;

  // practice accounts: $1,000 following the score vs $1,000 in the S&P 500
  let P=read('paper.json',null);
  const buyTop=()=>{const slots=5-Object.keys(P.pos).length;if(slots<=0||P.cash<1)return;const want=buys.map(x=>x[0]).filter(s=>!P.pos[s]).slice(0,slots);if(!want.length)return;const each=P.cash/want.length;
    for(const s of want){const c=px(s),sh=each/c;P.pos[s]={sh,cost:each,last:c};P.cash-=each;P.log.push({t:NOW,k:'Buy',s,sh,px:c,sc:stocks[s].sc.s})}};
  if(spy){
    if(!P){P={t:NOW,cash:1000,pos:{},log:[],hist:[],spy0:spy,spySh:1000/spy,lastD:TODAY};buyTop()}
    else if(P.lastD!==TODAY){
      for(const s of Object.keys(P.pos)){const d=stocks[s];if(d&&d.sc&&d.sc.v==='Sell'&&px(s)){const h=P.pos[s],c=px(s);P.cash+=h.sh*c;P.log.push({t:NOW,k:'Sell',s,sh:h.sh,px:c,pl:h.sh*c-h.cost,sc:d.sc.s});delete P.pos[s]}}
      buyTop();P.lastD=TODAY}
    for(const s in P.pos)if(px(s))P.pos[s].last=px(s);
    const a=P.cash+Object.entries(P.pos).reduce((t,[s,h])=>t+h.sh*(px(s)||h.last),0),b=P.spySh*spy;
    P.hist=P.hist.filter(x=>x.d!==TODAY);P.hist.push({t:NOW,d:TODAY,a,b});
    write('paper.json',P);console.log(`Practice: signal $${a.toFixed(2)} vs S&P $${b.toFixed(2)}`)}

  // weekly snapshot for the track record
  const T=read('track.json',[]),last=T[T.length-1];
  if(spy&&buys.length&&(!last||NOW-last.t>=WEEK-6*36e5)){
    const pick=xs=>xs.slice(0,10).map(([s])=>({s,c:px(s)}));
    const anS=d=>{const r=d.rec,t=r?r.sb+r.b+r.h+r.s+r.ss:0;return t>=5?(2*r.sb+r.b-r.s-2*r.ss)/t:null};
    const an=Object.entries(stocks).filter(([s,d])=>anS(d)!==null).sort((a,b)=>anS(b[1])-anS(a[1]));
    T.push({t:NOW,buys:pick(buys),sells:pick(sells),an:pick(an),all:Object.keys(stocks).map(s=>({s,c:px(s)})),spy});
    write('track.json',T);console.log('Saved weekly snapshot.')}
})().catch(e=>{console.error(e.message||e);process.exit(1)});
