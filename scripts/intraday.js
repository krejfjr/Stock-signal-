// Signal Pro practice account: checks prices every 30 minutes while the US market is open.
// Uses the scores from the daily scan (data/market.json) and adds price rules:
//   up to 8 Buy-rated stocks, money split by score (max 20% of the account in one stock),
//   sell on an 8% stop-loss, a 12% trailing stop from the highest price since buying, or a score below 5.
// No trading fees. Writes data/pro.json. Runs on GitHub Actions (see .github/workflows/intraday.yml).
'use strict';
const fs=require('fs'),path=require('path');
const KEY=process.env.FINNHUB_KEY,BASE=process.env.FINNHUB_BASE||'https://finnhub.io/api/v1';
if(!KEY){console.error('FINNHUB_KEY is not set.');process.exit(1)}
const DATA=path.join(__dirname,'..','data');
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'))}catch(e){return d}};
const write=(f,v)=>fs.writeFileSync(path.join(DATA,f),JSON.stringify(v,(k,x)=>typeof x==='number'&&!Number.isInteger(x)?+x.toFixed(4):x));
const num=v=>typeof v==='number'&&isFinite(v)?v:null;
const NOW=+process.env.NOW_MS||Date.now();
const MAX=8,CAP=0.20,STOP=0.08,TRAIL=0.12,EXIT=5;

async function api(p,params={}){
  const u=new URL(BASE+'/'+p);for(const k in params)u.searchParams.set(k,params[k]);u.searchParams.set('token',KEY);
  for(let i=0;i<3;i++){try{const r=await fetch(u);if(r.status===429){await new Promise(r=>setTimeout(r,5000));continue}if(!r.ok)return null;return await r.json()}catch(e){await new Promise(r=>setTimeout(r,2000))}}
  return null}

function nyOpen(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date(NOW)).map(x=>[x.type,x.value]));
  const m=(+p.hour%24)*60+ +p.minute;return !['Sat','Sun'].includes(p.weekday)&&m>=570&&m<960}

(async()=>{
  if(!process.env.FORCE){const st=await api('stock/market-status',{exchange:'US'});
    const open=st&&typeof st.isOpen==='boolean'?st.isOpen:nyOpen();
    if(!open){console.log('US market closed, nothing to do.');return}}
  const M=read('market.json',null);if(!M||!M.stocks){console.log('No market scan yet.');return}
  const S=M.stocks,scanT=M.t||0;
  const ok=Object.entries(S).filter(([s,d])=>d.sc&&d.sc.n>=d.sc.N*0.7&&d.q&&d.q.c);
  const buys=ok.filter(([s,d])=>d.sc.v==='Buy').sort((a,b)=>b[1].sc.s-a[1].sc.s).map(([s])=>s);

  let P=read('pro.json',null);
  const PP=read('paper.json',null); // the original practice account: only its value is recorded here, it trades once a day
  const held=P?Object.keys(P.pos):[];
  const want=[...new Set([...held,...(PP&&PP.pos?Object.keys(PP.pos):[]),...buys.slice(0,MAX+held.length+4),'SPY'])];
  const px={};
  for(const s of want){const q=await api('quote',{symbol:s});if(q&&num(q.c)>0)px[s]=q.c}
  if(!px.SPY){console.log('No S&P 500 price, trying again next time.');return}
  if(!P)P={t:NOW,cash:1000,pos:{},log:[],hist:[],spy0:px.SPY,spySh:1000/px.SPY,cool:{}};
  P.cool=P.cool||{};
  const sc=s=>S[s]&&S[s].sc?S[s].sc.s:null;
  const value=()=>P.cash+Object.entries(P.pos).reduce((t,[s,h])=>t+h.sh*(px[s]||h.last),0);
  const trades=[];

  // 1. sell checks
  for(const s of Object.keys(P.pos)){const h=P.pos[s],c=px[s];if(!c)continue;
    h.last=c;h.peak=Math.max(h.peak||h.px,c);
    const score=sc(s);let why=null;
    if(c<=h.px*(1-STOP))why='Stop-loss (−8%)';
    else if(c<=h.peak*(1-TRAIL))why='Trailing stop (−12% from high)';
    else if(score!=null&&score<EXIT)why='Score fell to '+score.toFixed(1);
    if(why){const v=h.sh*c;P.cash+=v;P.log.push({t:NOW,k:'Sell',s,sh:h.sh,px:c,pl:v-h.cost,why,sc:score});delete P.pos[s];P.cool[s]=NOW;trades.push('sold '+s+' ('+why+')')}}
  // a stock that was sold isn't bought back until a newer daily scan
  for(const s in P.cool)if(P.cool[s]<scanT)delete P.cool[s];

  // 2. fill empty spots with the best Buy stocks, sized by score
  const slots=MAX-Object.keys(P.pos).length;
  if(slots>0&&P.cash>=1){
    const pick=buys.filter(s=>!P.pos[s]&&!P.cool[s]&&px[s]).slice(0,slots);
    if(pick.length){const V=value(),tot=pick.reduce((t,s)=>t+sc(s),0),cash0=P.cash;
      for(const s of pick){const amt=Math.min(cash0*sc(s)/tot,CAP*V,P.cash);if(amt<1)continue;const c=px[s],sh=amt/c;
        P.pos[s]={sh,cost:amt,px:c,peak:c,last:c,t:NOW};P.cash-=amt;P.log.push({t:NOW,k:'Buy',s,sh,px:c,sc:sc(s)});trades.push('bought '+s)}}}

  // 3. record
  const a=value(),b=P.spySh*px.SPY;
  P.hist.push({t:NOW,a,b});if(P.hist.length>3000)P.hist=P.hist.slice(-3000);
  P.lastT=NOW;P.log=P.log.slice(-500);
  write('pro.json',P);
  if(PP&&PP.pos&&PP.spySh){for(const s in PP.pos)if(px[s])PP.pos[s].last=px[s];
    const pa=PP.cash+Object.entries(PP.pos).reduce((t,[s,h])=>t+h.sh*(px[s]||h.last||0),0),pb=PP.spySh*px.SPY;
    PP.hist.push({t:NOW,a:pa,b:pb});if(PP.hist.length>4000)PP.hist=PP.hist.slice(-4000);write('paper.json',PP)}
  console.log(`Signal Pro $${a.toFixed(2)} vs S&P $${b.toFixed(2)}${trades.length?' · '+trades.join(', '):''}`);
})().catch(e=>{console.error(e);process.exit(1)});
