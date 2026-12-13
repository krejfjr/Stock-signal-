// Daily job: scores the S&P 500, S&P 400 and big foreign companies, runs the practice accounts, saves snapshots, price history and alerts.
// Runs on GitHub Actions (see .github/workflows/daily.yml).
// Data: prices from Yahoo Finance and company financials from SEC EDGAR (key-free); Finnhub fills gaps (foreign companies, analysts, earnings, logos).
// Secrets: SEC_CONTACT ("Name email" for SEC), FINNHUB_KEY (optional), NTFY_TOPIC (optional, for phone alerts). Variable: ALERT_TICKERS (optional).
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const SS=require('../score.js'),F=require('./fundamentals.js');
const SEC=!!(process.env.SEC_CONTACT||'').trim();
const KEY=process.env.FINNHUB_KEY,BASE=process.env.FINNHUB_BASE||'https://finnhub.io/api/v1';
const TOPIC=(process.env.NTFY_TOPIC||'').trim(),NTFY=process.env.NTFY_BASE||'https://ntfy.sh';
const ALERT=(process.env.ALERT_TICKERS||'').toUpperCase().split(/[^A-Z0-9.\-]+/).filter(Boolean);
const APP_URL=process.env.APP_URL||'https://krejfjr.github.io/Stock-signal-/';
if(!KEY&&!SEC){console.error('Set SEC_CONTACT (and optionally FINNHUB_KEY) under Settings > Secrets and variables > Actions.');process.exit(1)}
if(!KEY)console.log('No FINNHUB_KEY: running key-free (Yahoo + SEC EDGAR only).');
const DATA=path.join(__dirname,'..','data');fs.mkdirSync(path.join(DATA,'p'),{recursive:true});
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'))}catch(e){return d}};
const HIST=read('hist.json',{}); // full P/E and margin history, kept on the server only
const write=(f,v)=>fs.writeFileSync(path.join(DATA,f),JSON.stringify(v,(k,x)=>typeof x==='number'&&!Number.isInteger(x)?+x.toFixed(4):x));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// the US trading day whose closing prices this run uses: today in New York after 4pm on a weekday, otherwise the previous weekday,
// so a late or repeated run never counts as a new day
function sessionDate(t){const ny=new Date(new Date(t).toLocaleString('en-US',{timeZone:'America/New_York'}));
  if(!(ny.getDay()>=1&&ny.getDay()<=5&&ny.getHours()>=16))do{ny.setDate(ny.getDate()-1)}while(ny.getDay()===0||ny.getDay()===6);
  return ny.getFullYear()+'-'+String(ny.getMonth()+1).padStart(2,'0')+'-'+String(ny.getDate()).padStart(2,'0')}
const num=SS.num,NOW=+process.env.NOW_MS||Date.now(),TODAY=sessionDate(NOW),DAY=864e5,WEEK=7*DAY;
const safeName=s=>s.replace(/[^A-Z0-9.\-]/gi,'_');

const calls=[];
async function api(p,params={}){
  if(!KEY)return null;
  for(let attempt=0;attempt<4;attempt++){
    for(;;){const t=Date.now();while(calls.length&&t-calls[0]>60000)calls.shift();if(calls.length<(+process.env.RATE||50)){calls.push(t);break}await sleep(60100-(t-calls[0]))}
    const u=new URL(BASE+'/'+p);for(const k in params)u.searchParams.set(k,params[k]);u.searchParams.set('token',KEY);
    let r;try{r=await fetch(u)}catch(e){await sleep(3000);continue}
    if(r.status===429){await sleep(15000);continue}
    if(r.status===401)throw new Error('Finnhub rejected the API key (401). Check the FINNHUB_KEY secret.');
    if(!r.ok)return null;
    try{return await r.json()}catch(e){return null}}
  return null}
const series=a=>Array.isArray(a)?a.filter(x=>num(x.v)!==null&&x.period).map(x=>({t:+new Date(x.period),v:x.v})).sort((a,b)=>a.t-b.t).slice(-24):[];

// Universe: S&P 500 + S&P 400 mid-caps from Wikipedia (refreshed weekly) + big foreign companies listed in the US.
// The original built-in list is always included.
const FOREIGN=[['TSM','Taiwan Semiconductor'],['ASML','ASML'],['NVO','Novo Nordisk'],['SAP','SAP'],['AZN','AstraZeneca'],['SHEL','Shell'],['TM','Toyota'],['NVS','Novartis'],
  ['HSBC','HSBC'],['UL','Unilever'],['BHP','BHP'],['RIO','Rio Tinto'],['TTE','TotalEnergies'],['BP','BP'],['SONY','Sony'],['BABA','Alibaba'],['PDD','PDD Holdings'],['JD','JD.com'],
  ['BIDU','Baidu'],['NTES','NetEase'],['TCOM','Trip.com'],['ARM','Arm Holdings'],['SHOP','Shopify'],['SPOT','Spotify'],['MELI','MercadoLibre'],['SE','Sea Limited'],['NU','Nu Holdings'],
  ['CPNG','Coupang'],['INFY','Infosys'],['HDB','HDFC Bank'],['IBN','ICICI Bank'],['RY','Royal Bank of Canada'],['TD','Toronto-Dominion Bank'],['BMO','Bank of Montreal'],
  ['BNS','Bank of Nova Scotia'],['CM','CIBC'],['ENB','Enbridge'],['CNQ','Canadian Natural Resources'],['SU','Suncor Energy'],['CP','Canadian Pacific Kansas City'],['CNI','Canadian National Railway'],
  ['TRI','Thomson Reuters'],['BCS','Barclays'],['LYG','Lloyds Banking Group'],['UBS','UBS'],['DEO','Diageo'],['BUD','AB InBev'],['BTI','British American Tobacco'],['GSK','GSK'],
  ['SNY','Sanofi'],['NGG','National Grid'],['RELX','RELX'],['ING','ING'],['SAN','Banco Santander'],['BBVA','BBVA'],['MUFG','Mitsubishi UFJ'],['SMFG','Sumitomo Mitsui'],['MFG','Mizuho'],
  ['HMC','Honda'],['STLA','Stellantis'],['RACE','Ferrari'],['E','Eni'],['EQNR','Equinor'],['ERIC','Ericsson'],['NOK','Nokia'],['PHG','Philips'],['LOGI','Logitech'],['STM','STMicroelectronics'],
  ['UMC','United Microelectronics'],['ASX','ASE Technology'],['VALE','Vale'],['PBR','Petrobras'],['ITUB','Itaú Unibanco'],['BBD','Banco Bradesco'],['ABEV','Ambev'],['AMX','América Móvil'],
  ['FMX','FEMSA'],['CHKP','Check Point Software'],['CYBR','CyberArk'],['WIX','Wix.com'],['MNDY','monday.com'],['TEVA','Teva'],['GRAB','Grab'],['BNTX','BioNTech'],['MFC','Manulife'],['SLF','Sun Life']];
const FTITLE={TSM:'TSMC',ASML:'ASML_Holding',NVO:'Novo_Nordisk',SAP:'SAP',AZN:'AstraZeneca',SHEL:'Shell_plc',TM:'Toyota',NVS:'Novartis',HSBC:'HSBC',UL:'Unilever',BHP:'BHP',
  RIO:'Rio_Tinto',TTE:'TotalEnergies',BP:'BP',SONY:'Sony',BABA:'Alibaba_Group',PDD:'PDD_Holdings',JD:'JD.com',BIDU:'Baidu',NTES:'NetEase',TCOM:'Trip.com_Group',ARM:'Arm_Holdings',
  SHOP:'Shopify',SPOT:'Spotify',MELI:'Mercado_Libre',SE:'Sea_Limited',NU:'Nubank',CPNG:'Coupang',INFY:'Infosys',HDB:'HDFC_Bank',IBN:'ICICI_Bank',RY:'Royal_Bank_of_Canada',
  TD:'Toronto-Dominion_Bank',BMO:'Bank_of_Montreal',BNS:'Scotiabank',CM:'Canadian_Imperial_Bank_of_Commerce',ENB:'Enbridge',CNQ:'Canadian_Natural_Resources',SU:'Suncor_Energy',
  CP:'Canadian_Pacific_Kansas_City',CNI:'Canadian_National_Railway',TRI:'Thomson_Reuters',BCS:'Barclays',LYG:'Lloyds_Banking_Group',UBS:'UBS',DEO:'Diageo',BUD:'AB_InBev',
  BTI:'British_American_Tobacco',GSK:'GSK',SNY:'Sanofi',NGG:'National_Grid_plc',RELX:'RELX',ING:'ING_Group',SAN:'Banco_Santander',BBVA:'BBVA',MUFG:'Mitsubishi_UFJ_Financial_Group',
  SMFG:'Sumitomo_Mitsui_Financial_Group',MFG:'Mizuho_Financial_Group',HMC:'Honda',STLA:'Stellantis',RACE:'Ferrari',E:'Eni',EQNR:'Equinor',ERIC:'Ericsson',NOK:'Nokia',PHG:'Philips',
  LOGI:'Logitech',STM:'STMicroelectronics',UMC:'United_Microelectronics_Corporation',ASX:'ASE_Technology_Holding',VALE:'Vale_(company)',PBR:'Petrobras',ITUB:'Itaú_Unibanco',
  BBD:'Banco_Bradesco',ABEV:'Ambev',AMX:'América_Movil',FMX:'FEMSA',CHKP:'Check_Point',CYBR:'CyberArk',WIX:'Wix.com',MNDY:'Monday.com',TEVA:'Teva_Pharmaceuticals',
  GRAB:'Grab_Holdings',BNTX:'BioNTech',MFC:'Manulife',SLF:'Sun_Life_Financial'};

// Short company descriptions from Wikipedia (first two sentences), refreshed every 30 days, at most 12 minutes a day
async function wikiAbout(U){
  const A=read('about.json',{}),todo=U.filter(([s])=>!A[s]||NOW-A[s].t>30*DAY),t0=Date.now();let n=0;
  const H={headers:{'User-Agent':'stock-signal (github.com/krejfjr/Stock-signal-)'}};
  const short=x=>{const parts=(x||'').replace(/\s+/g,' ').trim().split(/(?<=[a-z0-9\)]{2}\.)\s+(?=[A-Z])/);let out='';for(const p of parts){if(out&&(out+' '+p).length>340)break;out=out?out+' '+p:p;if(out.length>160)break}return out};
  const get=async u=>{for(let i=0;i<4;i++){const r=await fetch(u,H);if(r.status===429||r.status>=500){await sleep(3000*(i+1));continue}return r}return null};
  let fail=0,why='';
  const one=async([s,name,title,sub])=>{
    try{
      const sum=async t=>{const r=await get('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(decodeURIComponent(t).replace(/ /g,'_')));if(!r||!r.ok)return null;const j=await r.json();return j&&j.extract&&j.type!=='disambiguation'?j:null};
      // the page named in the index table, or the company's own name (most are the article title or redirect to it), then a search
      let j=null;for(const t of [title,FTITLE[s],name,name&&name.replace(/,? (Inc\.?|Corp\.?|Corporation|Company|Co\.|plc|Ltd\.?|Holdings?|Group|Incorporated)$/i,'')].filter((x,i,a)=>x&&a.indexOf(x)===i)){j=await sum(t);if(j)break}
      if(!j){const r=await get('https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch='+encodeURIComponent(name+' company'));const q=r&&r.ok?await r.json():null;const t=q&&q.query&&q.query.search[0]&&q.query.search[0].title;if(t)j=await sum(t)}
      if(!j){fail++;why=why||'no page for '+s;return}
      const d=short(j.extract);if(!d)return;
      A[s]={t:NOW,d,u:j.content_urls&&j.content_urls.desktop&&j.content_urls.desktop.page,sub:sub||(A[s]&&A[s].sub)||null};n++}catch(e){}};
  for(let i=0;i<todo.length&&Date.now()-t0<12*60e3;i+=2){await Promise.all(todo.slice(i,i+2).map(one));await sleep(250)}
  write('about.json',A);console.log(`Company descriptions: ${n} updated, ${fail} failed${why?' (first: '+why+')':''}, ${Object.keys(A).length} saved`)}

// official GICS sector names from the S&P lists, in the app's naming
const GICS={'Information Technology':'Technology','Health Care':'Health Care','Financials':'Financials','Consumer Discretionary':'Consumer Discretionary','Consumer Staples':'Consumer Staples','Industrials':'Industrials','Energy':'Energy','Utilities':'Utilities','Materials':'Materials','Real Estate':'Real Estate','Communication Services':'Communication Services'};
const gics=x=>GICS[(x||'').trim()]||null;
async function wikiList(page,min){
  const html=await(await fetch('https://en.wikipedia.org/wiki/'+page,{headers:{'User-Agent':'stock-signal (github.com/krejfjr/Stock-signal-)'}})).text();
  let best=[];
  for(const tbl of html.split('<table').slice(1)){const body=tbl.slice(0,tbl.indexOf('</table>')),list=[];
    for(const row of body.split('<tr')){const raw=row.split(/<td[^>]*>/).slice(1),cells=raw.map(c=>c.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&#39;/g,"'").trim());
      if(cells.length>=2&&/^[A-Z][A-Z.\-]{0,6}$/.test(cells[0])){const a=(raw[1]||'').match(/href="(?:[^"]*?\/wiki\/|\.\/)([^"#?:]+)"/);list.push([cells[0],cells[1],a?a[1]:null,cells.length>=4?cells[3]:null,cells.length>=3?gics(cells[2]):null])}}
    if(list.length>best.length)best=list}
  if(best.length<min)throw new Error(page+' gave only '+best.length+' rows');return best}
async function universe(){
  const U=read('universe.json',null);
  if(U&&U.v===5&&NOW-U.t<WEEK&&U.list&&U.list.length>800)return U.list;
  if(process.env.SKIP_WIKI)return U&&U.list||[...SS.UNI,...FOREIGN];
  let large=null,mid=null;
  try{large=await wikiList('List_of_S%26P_500_companies',400)}catch(e){console.log('Could not refresh the S&P 500 list: '+e.message)}
  try{mid=await wikiList('List_of_S%26P_400_companies',300)}catch(e){console.log('Could not refresh the S&P 400 list: '+e.message)}
  const old=U&&U.list||[];
  const list=[...(large||old),...(mid||[]),...FOREIGN];
  if(large&&mid){write('universe.json',{t:NOW,v:5,list});console.log(`Universe: ${large.length} S&P 500 + ${mid.length} S&P 400 + ${FOREIGN.length} foreign`)}
  return list.length?list:[...SS.UNI,...FOREIGN]}

async function push(title,body,{tags='chart_with_upwards_trend',prio=3}={}){
  if(!TOPIC)return;
  try{await fetch(NTFY+'/'+encodeURIComponent(TOPIC),{method:'POST',body,headers:{Title:title,Tags:tags,Priority:String(prio),Click:APP_URL}})}catch(e){console.log('Alert failed: '+e.message)}}

(async()=>{
  const prev=read('market.json',{stocks:{}}),P0=prev.stocks||{},stocks={};
  const list=await universe(),seen=new Set(),U=[];
  for(const x of [...list,...SS.UNI])if(!seen.has(x[0])){seen.add(x[0]);U.push(x)}
  // refresh slow-changing data (profile, analysts, earnings) for a seventh of the list each day
  // exchange rates (local currency per US dollar): foreign companies report market value in their home currency
  let RATES={};
  try{const j=await(await fetch('https://open.er-api.com/v6/latest/USD')).json();if(j&&j.rates)RATES=j.rates}catch(e){}
  if(!RATES.EUR)try{const j=await(await fetch('https://api.frankfurter.app/latest?from=USD')).json();if(j&&j.rates)RATES=j.rates}catch(e){}
  const usdOf=(v,cur)=>v==null?null:!cur||cur==='USD'?v:RATES[cur]>0?v/RATES[cur]:null;
  const isForeign=sym=>FOREIGN.some(f=>f[0]===sym);
  const slot=Math.floor(NOW/DAY)%7,due=(i,t)=>!t||NOW-t>WEEK+DAY||(i%7===slot&&NOW-t>DAY);
  let n=0;
  // key-free sources: Yahoo prices for everything up front, SPY for beta, SEC company list
  const YQ=await F.quotes(U.map(x=>x[0])).catch(()=>({}));console.log(`Yahoo prices: ${Object.keys(YQ).length}/${U.length}`);
  const SPY1=await F.chart('SPY','1y','1d').catch(()=>null);
  const CIK=SEC?await F.tickerMap().catch(e=>{console.log('SEC company list failed: '+e.message);return {}}):{};
  const ED=read('edgar.json',{});let edN=0,edFail=0;
  const CORE=['pe','ps','pb','pfcf','margin','roe','de','cr','epsG','revG'];
  const fetchOne=async(sym,name,i,old,full)=>{
    // price: Yahoo first, Finnhub as backup
    let q=YQ[sym]?{c:YQ[sym].c,dp:YQ[sym].dp,t:Math.floor(NOW/1000)}:null;
    if(!q){const f=await api('quote',{symbol:sym});if(f&&num(f.c)>0)q={c:num(f.c),dp:num(f.dp),t:num(f.t)}}
    if(!q||!(num(q.c)>0))return old&&old.q?old:null;
    // company financials from SEC EDGAR, refreshed about weekly (sooner after earnings season starts) and when missing
    const cik=CIK[F.secTicker(sym)];
    if(SEC&&cik&&(!ED[sym]||due(i,ED[sym].t)||(ED[sym].asOf&&NOW-Date.parse(ED[sym].asOf)>110*DAY&&NOW-ED[sym].t>2*DAY))){
      try{const facts=await F.secJSON(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10,'0')}.json`);
        const mon=await F.chart(sym,'10y','1mo').catch(()=>null);const B=F.base(F.compact(facts),mon);
        if(B){const {hist,...rest}=B;ED[sym]={...rest,t:NOW};if(hist&&hist.pe&&hist.pe.length>=8)ED[sym].hist=hist;edN++}else ED[sym]={t:NOW,none:1}}
      catch(e){edFail++;if(edFail<5)console.log('EDGAR '+sym+': '+e.message)}}
    const E=ED[sym]&&!ED[sym].none?ED[sym]:null;
    const mE=E?F.ratios(E,q.c):{};
    const d1=await F.chart(sym,'1y','1d').catch(()=>null),pst=F.priceStats(d1,SPY1);
    // Finnhub only when something is still missing (foreign companies, banks with unusual filings, no SEC data)
    const miss=CORE.filter(k=>mE[k]==null).length;
    const mt=(miss>0||!E)?(await api('stock/metric',{symbol:sym,metric:'all'})||{}):{};
    const mF=SS.metr(mt.metric,null),m={};
    for(const k of new Set([...Object.keys(mF),...Object.keys(mE),...Object.keys(pst)]))m[k]=num(mE[k])??num(pst[k])??num(mF[k]);
    const d={name:old.name||name,ind:old.ind||null,q:{c:num(q.c),dp:num(q.dp),t:num(q.t)},m,src:E?(miss>0&&mt.metric?'sec+fh':'sec'):'fh',
      hist:E&&E.hist?E.hist:{pe:series(mt.series&&mt.series.quarterly&&(mt.series.quarterly.peTTM||mt.series.quarterly.pe)),margin:series(mt.series&&mt.series.quarterly&&mt.series.quarterly.netMargin)},
      logo:old.logo||null,rec:old.rec||null,recT:old.recT||0,earn:old.earn||[],earnT:old.earnT||0,shares:old.shares||[],profT:old.profT||0,sh:old.sh||[]};
    if(!d.hist.pe.length){const oh=HIST[sym]||old.hist;if(oh)d.hist=oh}
    if(full!==false&&(due(i,d.profT)||(isForeign(sym)&&!(old.m&&old.m.cur)))){const p=await api('stock/profile2',{symbol:sym});if(p&&p.name){d.name=p.name;if(p.logo)d.logo=p.logo;d.ind=p.finnhubIndustry||d.ind;d.m.cur=p.currency||'USD';d.m.mcap=usdOf(num(p.marketCapitalization),d.m.cur);
      if(num(p.shareOutstanding)>0){d.shares=d.shares.filter(x=>NOW-x.t<400*DAY);d.shares.push({t:NOW,v:p.shareOutstanding})}}d.profT=NOW}
    else if(old.m){d.m.mcap=old.m.mcap;d.m.cur=old.m.cur}
    if(E&&num(mE.mcap)>0&&!isForeign(sym)){d.m.mcap=mE.mcap;d.m.cur='USD'}
    if(isForeign(sym)&&!d.m.cur)d.m.mcap=null;   // home-currency value we can't convert yet
    if(full!==false&&due(i,d.recT)){const rc=await api('stock/recommendation',{symbol:sym});const r0=Array.isArray(rc)&&rc[0];if(r0)d.rec={sb:r0.strongBuy||0,b:r0.buy||0,h:r0.hold||0,s:r0.sell||0,ss:r0.strongSell||0,period:r0.period};d.recT=NOW}
    if(full!==false&&due(i,d.earnT)){const e=await api('stock/earnings',{symbol:sym,limit:4});if(Array.isArray(e))d.earn=e.slice(0,4).map(x=>({actual:num(x.actual),estimate:num(x.estimate),period:x.period}));d.earnT=NOW}
    const sh=d.shares;if(sh.length>=2){const a=sh[0],b=sh[sh.length-1],yrs=(b.t-a.t)/(365*DAY);if(yrs>=60/365)d.dil=((b.v/a.v)**(1/yrs)-1)*100}
    return d};
  for(let i=0;i<U.length;i++){const [sym,name,,sub,sec]=U[i];const d=await fetchOne(sym,name,i,P0[sym]||{});if(d){d.sec=sec||(P0[sym]&&P0[sym].sec)||SS.sectorOf(d.ind);d.sub=sub||(P0[sym]&&P0[sym].sub)||null;stocks[sym]=d}if(++n%25===0)console.log(`Scanned ${n}/${U.length}`)}

  if(SEC){for(const s in ED)if(!stocks[s]&&NOW-ED[s].t>30*DAY)delete ED[s];write('edgar.json',ED);
    const src={};for(const s in stocks)src[stocks[s].src]=(src[stocks[s].src]||0)+1;console.log(`EDGAR: refreshed ${edN}, failed ${edFail}. Sources: ${JSON.stringify(src)}`)}
  const ctx=SS.buildCtx(stocks),changes=[];
  for(const sym in stocks){const d=stocks[sym],before=P0[sym]&&P0[sym].sc&&P0[sym].sc.v,sc=SS.scoreOne(sym,d,ctx,null);if(!sc||sc.s==null){d.sc=null;continue}
    const hist=(d.sh||[]).filter(x=>x.d!==TODAY),sm=SS.smooth(hist,sc.s);
    d.sh=[...hist,{d:TODAY,s:Math.round(sc.s*100)/100}].slice(-5);
    d.sc={s:Math.round(sm*100)/100,today:Math.round(sc.s*100)/100,v:SS.verdict(sm),n:sc.n,N:sc.N};
    if(before&&before!==d.sc.v&&d.sc.n>=d.sc.N*0.7)changes.push({s:sym,from:before,to:d.sc.v,sc:d.sc.s})}
  changes.sort((a,b)=>(b.to!=='Hold')-(a.to!=='Hold')||b.sc-a.sc);
  const spyQ=await api('quote',{symbol:'SPY'}),spy=spyQ&&num(spyQ.c)>0?num(spyQ.c):(prev.spy&&prev.spy.c)||null;
  let fx=prev.fx||null;
  try{const j=await(await fetch('https://api.frankfurter.app/latest?from=USD&to=GBP')).json();if(j&&j.rates&&num(j.rates.GBP))fx={GBP:j.rates.GBP,d:j.date}}catch(e){}
  // keep today's list of changes if the job runs twice in one day
  const ch=prev.changesD===TODAY&&!changes.length?(prev.changes||[]):changes;
  const slim={};for(const sym in stocks){const d=stocks[sym];if(d.hist)HIST[sym]=d.hist;
    const med=k=>{const h=d.hist&&d.hist[k];if(!h||h.length<8)return null;const v=h.map(x=>k==='pe'?(x.v>0?x.v:null):x.v).filter(x=>x!=null).sort((a,b)=>a-b);return v.length?+(v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2).toFixed(2):null};
    const {hist,...rest}=d;slim[sym]={...rest,hm:{pe:med('pe'),margin:med('margin')}}}
  write('hist.json',HIST);
  write('market.json',{t:NOW,spy:{c:spy,dp:spyQ&&num(spyQ.dp)},fx,changes:ch,changesD:TODAY,prevT:prev.t||null,stocks:slim});
  console.log(`Saved ${Object.keys(stocks).length} stocks, ${changes.length} rating changes.`);

  // daily price history, one small file per stock (about 400 days) for charts
  const putP=(s,c)=>{if(!c)return;const f='p/'+safeName(s)+'.json',P=read(f,{d:[],c:[]}),k=P.d.indexOf(TODAY);if(k<0){P.d.push(TODAY);P.c.push(c)}else P.c[k]=c;
    if(P.d.length>400){P.d=P.d.slice(-400);P.c=P.c.slice(-400)}write(f,P)};
  const old=read('prices.json',null);
  if(old&&old.d){for(const s in old.p){const f='p/'+safeName(s)+'.json',P=read(f,{d:[],c:[]});old.d.forEach((d,i)=>{if(old.p[s][i]!=null&&!P.d.includes(d)){P.d.push(d);P.c.push(old.p[s][i])}});const o=P.d.map((d,i)=>[d,P.c[i]]).sort();write(f,{d:o.map(x=>x[0]),c:o.map(x=>x[1])})}
    fs.unlinkSync(path.join(DATA,'prices.json'))}
  for(const s in stocks)putP(s,stocks[s].q&&stocks[s].q.c);putP('SPY',spy);

  // ranked lists from the smoothed scores; at least 70% of indicators needed to be ranked
  const ok=Object.entries(stocks).filter(([s,d])=>d.sc&&d.sc.n>=d.sc.N*0.7&&d.q&&d.q.c);
  const buys=ok.filter(([s,d])=>d.sc.v==='Buy').sort((a,b)=>b[1].sc.s-a[1].sc.s),sells=ok.filter(([s,d])=>d.sc.v==='Sell').sort((a,b)=>a[1].sc.s-b[1].sc.s);
  const px=s=>stocks[s]&&stocks[s].q.c;

  // practice accounts: $1,000 following the score vs $1,000 in the S&P 500 (no fees)
  let P=read('paper.json',null);const trades=[];
  const buyTop=()=>{const slots=5-Object.keys(P.pos).length;if(slots<=0||P.cash<1)return;const want=buys.map(x=>x[0]).filter(s=>!P.pos[s]).slice(0,slots);if(!want.length)return;const each=P.cash/want.length;
    for(const s of want){const c=px(s),sh=each/c;P.pos[s]={sh,cost:each,last:c};P.cash-=each;P.log.push({t:NOW,k:'Buy',s,sh,px:c,sc:stocks[s].sc.s});trades.push('bought '+s)}};
  if(spy){
    if(!P){P={t:NOW,cash:1000,pos:{},log:[],hist:[],spy0:spy,spySh:1000/spy,lastD:TODAY};buyTop()}
    else if(P.lastD!==TODAY){
      for(const s of Object.keys(P.pos)){const d=stocks[s];if(d&&d.sc&&d.sc.v==='Sell'&&px(s)){const h=P.pos[s],c=px(s),gross=h.sh*c;P.cash+=gross;P.log.push({t:NOW,k:'Sell',s,sh:h.sh,px:c,pl:gross-h.cost,sc:d.sc.s});trades.push('sold '+s);delete P.pos[s]}}
      buyTop();P.lastD=TODAY}
    for(const s in P.pos)if(px(s))P.pos[s].last=px(s);
    const a=P.cash+Object.entries(P.pos).reduce((t,[s,h])=>t+h.sh*(px(s)||h.last),0),b=P.spySh*spy;
    P.hist=P.hist.filter(x=>x.d!==TODAY);P.hist.push({t:NOW,d:TODAY,a,b});
    write('paper.json',P);console.log(`Practice: signal $${a.toFixed(2)} vs S&P $${b.toFixed(2)}`)}

  // weekly snapshot for the track record
  const T=read('track.json',[]),last=T[T.length-1];
  // weekly; also straight away if the last snapshot is from before every Buy, Hold and Sell was recorded
  if(spy&&buys.length&&(!last||!last.ab||NOW-last.t>=WEEK-6*36e5)){
    const pick=xs=>xs.slice(0,10).map(([s])=>({s,c:px(s)}));
    const anS=d=>{const r=d.rec,t=r?r.sb+r.b+r.h+r.s+r.ss:0;return t>=5?(2*r.sb+r.b-r.s-2*r.ss)/t:null};
    const an=Object.entries(stocks).filter(([s,d])=>anS(d)!==null).sort((a,b)=>anS(b[1])-anS(a[1]));
    // every ranked stock by verdict, with its closing price and score at the time
    const holds=ok.filter(([s,d])=>d.sc.v==='Hold'),every=xs=>xs.map(([s,d])=>({s,c:px(s),sc:+d.sc.s.toFixed(2)}));
    T.push({t:NOW,d:TODAY,buys:pick(buys),sells:pick(sells),an:pick(an),ab:every(buys),ah:every(holds),as:every(sells),all:Object.keys(stocks).map(s=>({s,c:px(s)})),spy});
    write('track.json',T);console.log('Saved weekly snapshot.')}

  // phone alerts (ntfy) for the tickers in ALERT_TICKERS; state is stored as hashes so the public repo doesn't reveal them
  if(TOPIC){
    const A=read('alerts.json',{}),key=s=>crypto.createHash('sha256').update(TOPIC+'|'+s).digest('hex').slice(0,16),lines=[];let urgent=false;
    const ahead=new Date(NOW+3*DAY).toISOString().slice(0,10);
    for(const sym of ALERT){
      let d=stocks[sym];
      if(!d){d=await fetchOne(sym,sym,0,{},false);if(d){const sc=SS.scoreOne(sym,d,ctx,null);d.sc=sc&&sc.s!=null?{s:sc.s,v:sc.v,n:sc.n,N:sc.N}:null}}
      if(!d||!d.sc)continue;
      const k=key(sym),st=A[k]||{};
      if(st.v&&st.v!==d.sc.v){lines.push(`${sym} is now a ${d.sc.v} (${d.sc.s.toFixed(1)}/10, was ${st.v})`);if(d.sc.v==='Sell')urgent=true}
      st.v=d.sc.v;
      const iv=SS.intrinsic(SS.autoDCF(d));
      if(iv&&d.sc.s<6.5&&d.q.c>iv.v*1.2&&(!st.hiT||NOW-st.hiT>WEEK)){lines.push(`${sym} is above its "consider selling" price ($${d.q.c.toFixed(2)} vs about $${(iv.v*1.2).toFixed(0)})`);st.hiT=NOW}
      const cal=await api('calendar/earnings',{symbol:sym,from:TODAY,to:ahead});const e=cal&&cal.earningsCalendar&&cal.earningsCalendar.find(x=>x.date);
      if(e&&st.earnD!==e.date){const when=e.date===TODAY?'today':new Date(e.date+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'long'});lines.push(`${sym} reports earnings ${when}${e.hour==='amc'?' after the US close':e.hour==='bmo'?' before the US open':''}`);st.earnD=e.date}
      A[k]=st}
    write('alerts.json',A);
    if(trades.length)lines.push('Practice account: '+trades.join(', '));
    if(lines.length){await push(lines.length===1?'Tenscore':`Tenscore: ${lines.length} updates`,lines.join('\n'),{tags:urgent?'warning':'chart_with_upwards_trend',prio:urgent?4:3});console.log(`Sent ${lines.length} alerts.`)}
    else if(process.env.ALERT_TEST)await push('Tenscore','Alerts are working. You will hear from me when something changes.')}
  if(!process.env.SKIP_ABOUT)await wikiAbout(U);
  // keep the free account database awake (Supabase pauses projects after a week without activity)
  try{const cfg=fs.readFileSync(path.join(__dirname,'..','config.js'),'utf8'),u=(cfg.match(/supabaseUrl:\s*'([^']+)'/)||[])[1],k=(cfg.match(/supabaseKey:\s*'([^']+)'/)||[])[1];
    if(u&&k){const r=await fetch(u.replace(/\/$/,'')+'/rest/v1/user_data?select=user_id&limit=1',{headers:{apikey:k,Authorization:'Bearer '+k}});console.log('Account database ping: '+r.status)}}catch(e){console.log('Account database ping failed: '+e.message)}
})().catch(e=>{console.error(e.message||e);process.exit(1)});
