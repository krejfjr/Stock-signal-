// UK shares (FTSE 100 + FTSE 250): prices only, no scores.
// Members come from Wikipedia (refreshed weekly); prices from Yahoo Finance's chart feed (unofficial; may be delayed ~15 minutes).
// Writes data/uk.json: {t, stocks:{"VOD.L":{n,c,pc,dp,d}}}, prices in pence (GBX), as UK brokers show them.
'use strict';
const fs=require('fs'),path=require('path');
const DATA=path.join(__dirname,'..','data');
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'))}catch(e){return d}};
const write=(f,v)=>fs.writeFileSync(path.join(DATA,f),JSON.stringify(v));
const NOW=Date.now(),WEEK=7*864e5;
const UA={headers:{'User-Agent':'tenscore (github.com/krejfjr/Stock-signal-)'}};
const num=v=>{const x=parseFloat(v);return isFinite(x)?x:null};

async function wikiIndex(page){
  const html=await(await fetch('https://en.wikipedia.org/wiki/'+page,UA)).text();
  let best=[];
  for(const tbl of html.split('<table').slice(1)){
    const body=tbl.slice(0,tbl.indexOf('</table>'));
    const rows=body.split('<tr').slice(1).map(r=>r.split(/<t[dh][^>]*>/).slice(1).map(c=>c.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&#160;|&nbsp;/g,' ').replace(/\[\d+\]/g,'').trim()));
    if(rows.length<50)continue;
    const head=rows[0].map(h=>h.toLowerCase());
    const ti=head.findIndex(h=>/ticker|epic|symbol/.test(h)),ni=head.findIndex(h=>/company|name/.test(h));
    if(ti<0||ni<0)continue;
    const list=rows.slice(1).map(r=>[String(r[ti]||'').toUpperCase().replace(/\s+/g,'').replace(/\.$/,''),r[ni]]).filter(([t,n])=>/^[A-Z0-9][A-Z0-9.]{0,6}$/.test(t)&&n);
    if(list.length>best.length)best=list}
  return best}

async function members(){
  const U=read('uk_universe.json',null);
  if(U&&NOW-U.t<WEEK&&U.list&&U.list.length>250)return U.list;
  let a=[],b=[];
  try{a=await wikiIndex('FTSE_100_Index')}catch(e){console.log('FTSE 100 list failed: '+e.message)}
  try{b=await wikiIndex('FTSE_250_Index')}catch(e){console.log('FTSE 250 list failed: '+e.message)}
  console.log(`Wikipedia: FTSE 100 ${a.length}, FTSE 250 ${b.length}`);
  const seen=new Set(),list=[];
  for(const [t,n] of [...a.map(x=>[...x,'100']),...b.map(x=>[...x,'250'])])if(!seen.has(t)){seen.add(t);list.push([t,n,a.length&&a.find(y=>y[0]===t)?'FTSE 100':'FTSE 250'])}
  if(list.length>250){write('uk_universe.json',{t:NOW,list});return list}
  return U&&U.list||list}

// Yahoo Finance's chart feed (unofficial, free): price in pence and the previous close; once a day also a year of daily closes for charts
const ySym=t=>t.replace(/\.$/,'').replace(/\./g,'-')+'.L';   // BT.A -> BT-A.L
// popular index funds (ETFs): [app symbol, name, Yahoo symbol]; London ones end in .L
const FUNDS=[['VUSA.L','Vanguard S&P 500 (dist)','VUSA.L'],['VUAG.L','Vanguard S&P 500 (acc)','VUAG.L'],['CSPX.L','iShares Core S&P 500 (acc)','CSPX.L'],
  ['EQQQ.L','Invesco Nasdaq-100','EQQQ.L'],['ISF.L','iShares Core FTSE 100','ISF.L'],['VUKE.L','Vanguard FTSE 100','VUKE.L'],['VMID.L','Vanguard FTSE 250','VMID.L'],
  ['VWRL.L','Vanguard FTSE All-World (dist)','VWRL.L'],['VWRP.L','Vanguard FTSE All-World (acc)','VWRP.L'],['SWDA.L','iShares Core MSCI World','SWDA.L'],
  ['VEVE.L','Vanguard FTSE Developed World','VEVE.L'],['VFEM.L','Vanguard FTSE Emerging Markets','VFEM.L'],['VHYL.L','Vanguard All-World High Dividend','VHYL.L'],
  ['SGLN.L','iShares Physical Gold','SGLN.L'],['IGLT.L','iShares Core UK Gilts','IGLT.L'],['INRG.L','iShares Global Clean Energy','INRG.L'],
  ['SPY','SPDR S&P 500','SPY'],['VOO','Vanguard S&P 500','VOO'],['IVV','iShares Core S&P 500','IVV'],['QQQ','Invesco QQQ (Nasdaq-100)','QQQ'],
  ['VTI','Vanguard Total US Stock Market','VTI'],['DIA','SPDR Dow Jones Industrial Average','DIA'],['IWM','iShares Russell 2000','IWM'],['VT','Vanguard Total World Stock','VT'],
  ['VXUS','Vanguard Total International Stock','VXUS'],['SCHD','Schwab US Dividend Equity','SCHD'],['VUG','Vanguard Growth','VUG'],['VTV','Vanguard Value','VTV'],
  ['SMH','VanEck Semiconductor','SMH'],['GLD','SPDR Gold Shares','GLD'],['SLV','iShares Silver Trust','SLV'],['TLT','iShares 20+ Year Treasury Bond','TLT'],['BND','Vanguard Total Bond Market','BND']];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function yahoo(t,range,ys){
  for(let i=0;i<3;i++){try{const r=await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ys||ySym(t)}?range=${range}&interval=1d`,UA);
    if(r.status===429){await sleep(4000*(i+1));continue}if(!r.ok)return null;const j=await r.json();return j&&j.chart&&j.chart.result&&j.chart.result[0]}catch(e){await sleep(1500)}}
  return null}
async function quotes(list,hist){
  const out={};let n=0;
  for(const [t,name,ix,ys,key] of list){
    const res=await yahoo(t,hist?'1y':'1d',ys);n++;const K=key||t+'.L';
    if(res&&res.meta){const m=res.meta,c=num(m.regularMarketPrice);let pc=hist?null:num(m.chartPreviousClose)??num(m.previousClose);
      if(hist&&res.timestamp&&res.indicators&&res.indicators.quote&&res.indicators.quote[0]){   // previous close from the daily closes
        const ts=res.timestamp,cl=res.indicators.quote[0].close,day=x=>new Date(x*1000).toLocaleDateString('en-GB',{timeZone:'Europe/London'});
        const idx=ts.map((x,k)=>k).filter(k=>num(cl[k])>0),last=idx[idx.length-1];
        if(last!=null){const k=day(ts[last])===day(m.regularMarketTime)?idx[idx.length-2]:last;pc=k!=null?num(cl[k]):null}}
      if(c>0){const usd=/^USD$/i.test(m.currency),toGBX=/^GBP$/.test(m.currency)?100:1;   // pence, except funds quoted in dollars
        out[K]={n:name,ix,cu:usd?'USD':'GBX',c:+(c*toGBX).toFixed(2),pc:pc>0?+(pc*toGBX).toFixed(2):null,dp:pc>0?+((c/pc-1)*100).toFixed(2):null,tm:m.regularMarketTime||null};
        if(hist&&res.timestamp&&res.indicators&&res.indicators.quote&&res.indicators.quote[0]){const cl=res.indicators.quote[0].close;
          const d=[],v=[];res.timestamp.forEach((x,k)=>{if(num(cl[k])>0){d.push(x);v.push(+(cl[k]*toGBX).toFixed(2))}});
          if(v.length>20){fs.mkdirSync(path.join(DATA,'ukp'),{recursive:true});fs.writeFileSync(path.join(DATA,'ukp',K.replace(/[^A-Za-z0-9.\-]/g,'_')+'.json'),JSON.stringify({t:NOW,d,c:v}))}}}}
    if(n%50===0)console.log(`UK ${n}/${list.length}`);
    await sleep(250)}
  return out}

(async()=>{
  const ld0=new Date(new Date(NOW).toLocaleString('en-US',{timeZone:'Europe/London'})),lm0=ld0.getHours()*60+ld0.getMinutes();
  const london=process.env.UK_SCOPE!=='funds'&&(process.env.UK_HISTORY||(lm0>=7*60+50&&lm0<=17*60+10));
  const members0=london?await members():[];
  const list=[...members0,...FUNDS.map(([k,n,ys])=>[k.replace(/\.L$/,''),n,'ETF',ys,k])];
  // a year of daily closes once a day (after London closes), otherwise just today's price
  const old0=read('uk.json',{}),ld=new Date(new Date(NOW).toLocaleString('en-US',{timeZone:'Europe/London'})),lm=ld.getHours()*60+ld.getMinutes();
  const hist=!!process.env.UK_HISTORY||!old0.histT||(lm>=16*60+40&&NOW-old0.histT>12*36e5);
  const q=await quotes(list,hist),n=Object.keys(q).length;
  console.log(`UK prices: ${n} of ${list.length}`);
  if(n<list.length*0.5){console.log('Too few prices, keeping the previous file.');return}
  const old=read('uk.json',{stocks:{}});
  for(const k in old.stocks)if(!q[k])q[k]=old.stocks[k];   // keep what this run didn't update
  write('uk.json',{t:NOW,histT:hist?NOW:old0.histT,stocks:q});
})().catch(e=>{console.error(e);process.exit(1)});
