// UK shares (FTSE 100 + FTSE 250): prices only, no scores.
// Members come from Wikipedia (refreshed weekly); prices from Stooq's free quote service (delayed ~15 minutes).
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

// Stooq symbol: ticker with dots removed, lower case, ".uk" (BT.A -> bta.uk)
const stooqSym=t=>t.replace(/\./g,'').toLowerCase()+'.uk';
async function quotes(list){
  const out={};
  for(let i=0;i<list.length;i+=40){
    const part=list.slice(i,i+40),u='https://stooq.com/q/l/?s='+part.map(([t])=>stooqSym(t)).join('+')+'&f=sd2t2ohlcp&h&e=csv';
    try{const txt=await(await fetch(u,UA)).text(),lines=txt.trim().split(/\r?\n/),head=lines[0].toLowerCase().split(',');
      const col=k=>head.indexOf(k);
      for(const line of lines.slice(1)){const c=line.split(',');const sym=(c[col('symbol')]||'').toLowerCase();const m=part.find(([t])=>stooqSym(t)===sym);if(!m)continue;
        const close=num(c[col('close')]),prev=num(c[col('prev')]!==undefined?c[col('prev')]:null);
        if(!(close>0))continue;
        out[m[0]+'.L']={n:m[1],ix:m[2],c:close,pc:prev,dp:prev>0?+((close/prev-1)*100).toFixed(2):null,d:c[col('date')]+' '+c[col('time')]}}
      if(i===0)console.log('Sample: '+lines.slice(0,3).join(' | '))}
    catch(e){console.log('Quotes failed for a batch: '+e.message)}
    await new Promise(r=>setTimeout(r,700))}
  return out}

(async()=>{
  const list=await members();
  if(!list.length){console.log('No UK members.');return}
  const q=await quotes(list),n=Object.keys(q).length;
  console.log(`UK prices: ${n} of ${list.length}`);
  if(n<list.length*0.5){console.log('Too few prices, keeping the previous file.');return}
  const old=read('uk.json',{stocks:{}});
  for(const [t,nm,ix] of list){const k=t+'.L';if(!q[k]&&old.stocks[k])q[k]=old.stocks[k]}
  write('uk.json',{t:NOW,stocks:q});
})().catch(e=>{console.error(e);process.exit(1)});
