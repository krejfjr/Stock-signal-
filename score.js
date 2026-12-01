/* Stock Signal scoring engine, shared by the app (browser) and the daily GitHub job (Node). */
(function(root){
'use strict';
const num=v=>(typeof v==='number'&&isFinite(v))?v:null;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const r1=v=>Math.round(v*10)/10;
const band=(v,cuts,pts)=>{for(let i=0;i<cuts.length;i++)if(v<cuts[i])return pts[i];return pts[pts.length-1]};
const median=a=>{const v=a.filter(x=>num(x)!==null).sort((x,y)=>x-y);return v.length?(v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2):null};

const UNI=[['AAPL','Apple'],['MSFT','Microsoft'],['NVDA','NVIDIA'],['AMZN','Amazon'],['GOOGL','Alphabet'],['META','Meta Platforms'],['TSLA','Tesla'],['AVGO','Broadcom'],['JPM','JPMorgan Chase'],['V','Visa'],['MA','Mastercard'],['UNH','UnitedHealth'],['XOM','Exxon Mobil'],['LLY','Eli Lilly'],['JNJ','Johnson & Johnson'],['WMT','Walmart'],['PG','Procter & Gamble'],['HD','Home Depot'],['COST','Costco'],['ORCL','Oracle'],['CVX','Chevron'],['MRK','Merck'],['ABBV','AbbVie'],['KO','Coca-Cola'],['PEP','PepsiCo'],['BAC','Bank of America'],['ADBE','Adobe'],['CRM','Salesforce'],['NFLX','Netflix'],['AMD','AMD'],['TMO','Thermo Fisher'],['MCD','McDonald’s'],['CSCO','Cisco'],['ABT','Abbott'],['ACN','Accenture'],['LIN','Linde'],['DHR','Danaher'],['WFC','Wells Fargo'],['DIS','Disney'],['TXN','Texas Instruments'],['INTU','Intuit'],['QCOM','Qualcomm'],['IBM','IBM'],['AMGN','Amgen'],['CAT','Caterpillar'],['PM','Philip Morris'],['VZ','Verizon'],['GE','GE Aerospace'],['NOW','ServiceNow'],['ISRG','Intuitive Surgical'],['SPGI','S&P Global'],['GS','Goldman Sachs'],['MS','Morgan Stanley'],['RTX','RTX'],['UNP','Union Pacific'],['HON','Honeywell'],['NEE','NextEra Energy'],['PFE','Pfizer'],['T','AT&T'],['LOW','Lowe’s'],['BKNG','Booking Holdings'],['AMAT','Applied Materials'],['BLK','BlackRock'],['SYK','Stryker'],['MDT','Medtronic'],['DE','Deere'],['ADP','ADP'],['SBUX','Starbucks'],['GILD','Gilead'],['LMT','Lockheed Martin'],['TJX','TJX'],['CB','Chubb'],['C','Citigroup'],['VRTX','Vertex'],['ADI','Analog Devices'],['REGN','Regeneron'],['MU','Micron'],['LRCX','Lam Research'],['PANW','Palo Alto Networks'],['BMY','Bristol-Myers Squibb'],['SCHW','Charles Schwab'],['KLAC','KLA'],['MDLZ','Mondelez'],['CI','Cigna'],['SO','Southern Company'],['MO','Altria'],['DUK','Duke Energy'],['SNPS','Synopsys'],['CDNS','Cadence'],['BA','Boeing'],['UPS','UPS'],['NKE','Nike'],['INTC','Intel'],['PYPL','PayPal'],['UBER','Uber'],['ABNB','Airbnb'],['PLTR','Palantir'],['COIN','Coinbase'],['ANET','Arista Networks'],['CRWD','CrowdStrike'],['MRVL','Marvell'],['SHOP','Shopify'],['SPCX','SpaceX'],['ANT','Anthropic']];
const FIN_SYMS=new Set(['JPM','BAC','WFC','C','GS','MS','SCHW','BLK','CB']);
const isFin=(sym,d)=>FIN_SYMS.has(sym)||/bank|insurance/i.test((d&&d.ind)||'');

// Finnhub "metric" block -> the fields the score uses
function metr(M,p){M=M||{};const g=k=>num(M[k]);
  return{pe:g('peTTM')??g('peBasicExclExtraTTM')??g('peExclExtraTTM'),eps:g('epsTTM')??g('epsBasicExclExtraItemsTTM')??g('epsExclExtraItemsTTM'),
    epsG:g('epsGrowth5Y')??g('epsGrowthTTMYoy'),revG:g('revenueGrowthTTMYoy')??g('revenueGrowthQuarterlyYoy'),
    pfcf:g('pfcfShareTTM'),ps:g('psTTM'),pb:g('pbQuarterly')??g('pbAnnual'),margin:g('netProfitMarginTTM'),roe:g('roeTTM'),
    de:g('totalDebt/totalEquityQuarterly')??g('totalDebt/totalEquityAnnual'),cr:g('currentRatioQuarterly')??g('currentRatioAnnual'),
    hi:g('52WeekHigh'),lo:g('52WeekLow'),r52:g('52WeekPriceReturnDaily'),rMTD:g('monthToDatePriceReturnDaily'),mom:g('26WeekPriceReturnDaily'),
    beta:g('beta'),div:g('dividendYieldIndicatedAnnual'),mcap:num(p&&p.marketCapitalization)??g('marketCapitalization')}}

// 12-1 momentum: last 12 months excluding the most recent month (the standard academic definition, approximated)
const mom121=m=>m.r52!=null?((1+m.r52/100)/(1+(m.rMTD||0)/100)-1)*100:null;
const pegOf=m=>m.pe>0&&m.epsG>0?m.pe/Math.min(m.epsG,50):null;
const fcfToNI=m=>m.pe>0&&m.pfcf!=null?(m.pfcf>0?m.pe/m.pfcf:-1):null;

// Values every stock is compared against: the universe, and its own industry
const KEYS={pe:m=>m.pe>0?m.pe:null,peg:pegOf,pfcf:m=>m.pfcf>0?m.pfcf:null,pb:m=>m.pb>0?m.pb:null,ps:m=>m.ps>0?m.ps:null,revG:m=>m.revG,epsG:m=>m.epsG,roe:m=>m.roe,margin:m=>m.margin,de:m=>m.de!=null&&m.de>=0?m.de:null,cr:m=>m.cr,mom:mom121};
function buildCtx(stocks){const ctx={all:{},ind:{}};
  for(const k in KEYS){ctx.all[k]=[]}
  for(const sym in stocks){const d=stocks[sym];if(!d||!d.m)continue;const ind=d.ind||'?';ctx.ind[ind]=ctx.ind[ind]||{};
    for(const k in KEYS){const v=KEYS[k](d.m);if(v===null||v===undefined)continue;ctx.all[k].push(v);(ctx.ind[ind][k]=ctx.ind[ind][k]||[]).push(v)}}
  for(const k in ctx.all)ctx.all[k].sort((a,b)=>a-b);
  for(const i in ctx.ind)for(const k in ctx.ind[i])ctx.ind[i][k].sort((a,b)=>a-b);
  return ctx}
const pctIn=(arr,v)=>{if(!arr||arr.length<5)return null;let lo=0,eq=0;for(const a of arr){if(a<v)lo++;else if(a===v)eq++}return (lo+eq/2)/arr.length};
function pct(ctx,ind,k,v){const u=pctIn(ctx&&ctx.all[k],v),s=ind&&ctx&&ctx.ind[ind]?pctIn(ctx.ind[ind][k],v):null;
  if(u===null)return s;if(s===null)return u;return (u+s)/2}
const ptsFrom=(p,lowerBetter)=>r1(clamp(((lowerBetter?1-p:p)-0.5)*4,-2,2));
const word=(p,lowerBetter,good,bad)=>{const q=lowerBetter?1-p:p;return q>=0.5?`${good} than ${Math.round(q*100)}% of big companies`:`${bad} than ${Math.round((1-q)*100)}% of big companies`};

// DCF: settings derived from the company's own numbers unless the user has set their own
function autoDCF(d){const m=(d&&d.m)||{},c=d&&d.q&&d.q.c;
  const f=c&&m.pfcf?+(c/m.pfcf).toFixed(2):null;
  let g1=clamp(m.revG!=null?m.revG:(m.epsG!=null?m.epsG:6),2,25);
  if(peakFlag(d)===2)g1=3;
  const g2=clamp(Math.round(g1/2),2,10),beta=m.beta!=null?clamp(m.beta,0.5,2.2):1;
  return{f,g1:Math.round(g1),g2,r:r1(clamp(4.5+beta*5,7,14)),tg:2.5,nc:0,auto:true}}
function intrinsic(dc){if(!dc)return null;const{f,g1,g2,r,tg,nc}=dc;if(!(f>0)||!(r>tg))return null;
  let x=f,pv=0;for(let t=1;t<=10;t++){x*=1+(t<=5?g1:g2)/100;pv+=x/(1+r/100)**t}
  const tv=x*(1+tg/100)/((r-tg)/100),ptv=tv/(1+r/100)**10;return{v:pv+ptv+(nc||0),pv,ptv}}

// Margins far above the company's usual level suggest a cyclical peak
// typical (median) past P/E and margin: from the full history when loaded, otherwise from the medians the daily job saves
function histMed(d,k){const h=d.hist&&d.hist[k];if(h&&h.length>=8)return median(h.map(x=>k==='pe'?(x.v>0?x.v:null):x.v));return d.hm&&num(d.hm[k])!==null?d.hm[k]:null}
function peakFlag(d){const m=d.m||{},mh=histMed(d,'margin');
  if(m.margin>0&&mh>0){const r=m.margin/mh;return r>1.6?2:r>1.25?1:0}
  return m.epsG>150&&m.margin>40?2:0}

const CATS=[['Value',0.30],['Growth',0.20],['Quality',0.20],['Safety',0.10],['Trend',0.20]];
const EXPECT={fin:10,other:15};

function scoreOne(sym,d,ctx,dc){
  if(!d||!d.m||!d.q||!d.q.c)return null;
  const m=d.m,c=d.q.c,it=[],fin=isFin(sym,d),ind=d.ind||null;
  const add=(cat,k,l,v,p,w)=>it.push({cat,k,l,v,p,w});
  const P=(k,v,lower)=>pct(ctx,ind,k,v);
  const fast=m.revG!=null&&m.revG>=30;
  // Value
  if(m.pe!=null){if(m.pe<=0)add('Value','pe','P/E','loss',fast?-1:-2,fast?'Losing money, but growing fast':'Losing money');
    else{const p=P('pe',m.pe);if(p!==null)add('Value','pe','P/E',m.pe.toFixed(1),ptsFrom(p,true),word(p,true,'Cheaper','Pricier'))}}
  else if(m.eps!=null&&m.eps<0)add('Value','pe','P/E','loss',fast?-1:-2,fast?'Losing money, but growing fast':'Losing money');
  if(fin){if(m.pb>0){const p=P('pb',m.pb);if(p!==null)add('Value','pb','Price / book',m.pb.toFixed(2),ptsFrom(p,true),word(p,true,'Cheaper','Pricier'))}}
  else{const peg=pegOf(m);if(peg!==null){const p=P('peg',peg);if(p!==null)add('Value','peg','PEG',peg.toFixed(2),ptsFrom(p,true),word(p,true,'Better value for its growth','Worse value for its growth'))}
    if(m.pfcf!=null){if(m.pfcf<=0)add('Value','pfcf','Price / FCF','negative',-2,'Burning cash');else{const p=P('pfcf',m.pfcf);if(p!==null)add('Value','pfcf','Price / FCF',m.pfcf.toFixed(1),ptsFrom(p,true),word(p,true,'Cheaper on cash flow','Pricier on cash flow'))}}
    if(!(m.pe>0)&&m.ps>0&&m.revG>0){const r=m.ps/Math.min(m.revG,100);add('Value','psg','Price/sales vs growth',r.toFixed(2),band(r,[0.25,0.5,1,2],[2,1,0,-1,-2]),r<0.5?'Sales growth justifies the price':r<1?'Fair for its growth':'Price runs ahead of sales growth')}}
  const hm=histMed(d,'pe');
  if(m.pe>0&&hm>0){const r=m.pe/hm;add('Value','pehist','P/E vs own history',r.toFixed(2)+'×',band(r,[0.7,0.9,1.1,1.4],[2,1,0,-1,-2]),r<0.9?'Cheap by its own history':r>1.1?'Expensive by its own history':'Normal for this company')}
  if(!fin){const iv=intrinsic(dc||autoDCF(d));if(iv){const u=iv.v/c-1;add('Value','dcf',dc&&!dc.auto?'Your DCF value':'DCF value',(u>=0?'+':'')+Math.round(u*100)+'%',band(u,[-0.3,-0.1,0.1,0.3],[-2,-1,0,1,2]),u>0.1?'Below its estimated value':u<-0.1?'Above its estimated value':'Close to its estimated value')}}
  // Growth
  const pk=peakFlag(d);
  for(const [k,key,l] of [['revg','revG','Revenue growth'],['epsg','epsG','EPS growth']]){const v=m[key];if(v==null)continue;const p=P(key,v);if(p===null)continue;
    let pts=ptsFrom(p,false),w=word(p,false,'Faster growth','Slower growth');if(pk===2&&pts>0){pts=0;w+=' (boom growth, may not last)'}
    add('Growth',k,l,(v>=0?'+':'')+Math.round(v)+'%',pts,w)}
  // Quality
  if(m.roe!=null){const p=P('roe',m.roe);if(p!==null)add('Quality','roe','ROE',Math.round(m.roe)+'%',ptsFrom(p,false),word(p,false,'Better returns','Weaker returns'))}
  if(m.margin!=null){const p=P('margin',m.margin);if(p!==null)add('Quality','margin','Net margin',m.margin.toFixed(1)+'%',ptsFrom(p,false),word(p,false,'More profitable','Less profitable'))}
  if(!fin){const q=fcfToNI(m);if(q!==null)add('Quality','eq','Earnings quality',q<0?'no cash':q.toFixed(2)+'×',q<0?-2:band(q,[0.5,0.7,0.9,1.1],[-2,-1,0,1,2]),q<0?'Profits not backed by cash':q>=0.9?'Profits backed by cash':'Profits only partly backed by cash')}
  if(d.dil!=null)add('Quality','dil','Share dilution',(d.dil>=0?'+':'')+d.dil.toFixed(1)+'% a year',band(d.dil,[-1,2,5],[1,0,-1,-2]),d.dil<-1?'Buying back shares':d.dil<2?'Little dilution':'Issuing lots of new shares');
  if(pk)add('Quality','peak','Peak-earnings check',pk===2?'far above usual':'above usual',pk===2?-2:-1,pk===2?'Margins far above normal: profits may be at a cyclical peak':'Margins above normal');
  // Safety
  if(!fin){if(m.de!=null&&m.de>=0){const p=P('de',m.de);if(p!==null)add('Safety','de','Debt / equity',m.de.toFixed(2),ptsFrom(p,true),word(p,true,'Less debt','More debt'))}
    if(m.cr!=null){const p=P('cr',m.cr);if(p!==null)add('Safety','cr','Current ratio',m.cr.toFixed(2),ptsFrom(p,false),word(p,false,'More short-term cushion','Less short-term cushion'))}}
  // Trend
  const mo=mom121(m);if(mo!=null){const p=P('mom',mo);if(p!==null)add('Trend','mom','12-month trend',(mo>=0?'+':'')+Math.round(mo)+'%',ptsFrom(p,false),word(p,false,'Stronger trend','Weaker trend'))}
  if(d.earn&&d.earn.length){const xs=d.earn.filter(x=>num(x.actual)!==null&&num(x.estimate)!==null).slice(0,4);if(xs.length>=2){const b=xs.filter(x=>x.actual>=x.estimate).length,frac=b/xs.length;
    add('Trend','surp','Earnings surprises',b+' of '+xs.length+' beat',band(frac,[0.25,0.5,0.75,1],[-2,-1,0,1,2]),frac>=0.75?'Keeps beating estimates':frac<0.5?'Often misses estimates':'Mixed record')}}
  if(d.rec){const r=d.rec,t=r.sb+r.b+r.h+r.s+r.ss;if(t>=3){const s=(2*r.sb+r.b-r.s-2*r.ss)/t;add('Trend','an','Analysts',(r.sb+r.b)+' of '+t+' buy',band(s,[-0.8,-0.3,0.3,0.8],[-2,-1,0,1,2]),s>0.3?'Analysts lean positive':s<-0.3?'Analysts lean negative':'Analysts mixed')}}
  if(!it.length)return{it,s:null,v:null,n:0,N:fin?EXPECT.fin:EXPECT.other};
  let tw=0,acc=0;for(const [cat,w] of CATS){const xs=it.filter(x=>x.cat===cat);if(!xs.length)continue;acc+=w*(xs.reduce((a,b)=>a+b.p,0)/xs.length+2)/4*10;tw+=w}
  const raw=acc/tw,N=fin?EXPECT.fin:EXPECT.other,n=it.filter(x=>x.k!=='peak').length,cov=Math.min(1,n/(N*0.7)),s=5+(raw-5)*cov;
  const g=cat=>{const xs=it.filter(x=>x.cat===cat);return xs.length?xs.reduce((a,b)=>a+b.p,0)/xs.length:null},gv=g('Value'),gt=g('Trend');
  const warn=gv!==null&&gt!==null&&gv>=0.8&&gt<=-0.8?'Cheap but falling. The numbers say good value, but the price trend says the market expects worse ahead. Often seen at cyclical peaks; many investors wait for the trend to turn.':gv!==null&&gt!==null&&gv<=-0.8&&gt>=0.8?'Expensive but rising. Investors are paying up for future growth; momentum can continue, but there is little safety margin.':'';
  return{it,s,raw,n,N,cov,fin,warn,v:verdict(s)}}
const verdict=s=>s==null?null:s>=6.5?'Buy':s<=3.5?'Sell':'Hold';
// Average of the latest daily scores (up to 3 days) to stop one noisy day flipping the verdict
function smooth(hist,today){const xs=(hist||[]).slice(-2).map(x=>x.s);if(today!=null)xs.push(today);return xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null}

// the 11 standard market sectors, with the S&P sector fund that tracks each one
const SECTORS={
  Technology:{etf:'XLK',ind:['Technology','Semiconductors','Communications']},
  Financials:{etf:'XLF',ind:['Banking','Financial Services','Insurance']},
  'Health Care':{etf:'XLV',ind:['Health Care','Biotechnology','Pharmaceuticals','Life Sciences Tools & Services']},
  'Consumer Discretionary':{etf:'XLY',ind:['Retail','Hotels, Restaurants & Leisure','Textiles, Apparel & Luxury Goods','Automobiles','Auto Components','Leisure Products','Diversified Consumer Services','Distributors']},
  'Consumer Staples':{etf:'XLP',ind:['Consumer products','Food Products','Beverages','Tobacco']},
  Industrials:{etf:'XLI',ind:['Electrical Equipment','Machinery','Aerospace & Defense','Professional Services','Construction','Building','Road & Rail','Commercial Services & Supplies','Trading Companies & Distributors','Logistics & Transportation','Airlines','Industrial Conglomerates','Marine']},
  Energy:{etf:'XLE',ind:['Energy']},
  Utilities:{etf:'XLU',ind:['Utilities']},
  Materials:{etf:'XLB',ind:['Chemicals','Metals & Mining','Packaging']},
  'Real Estate':{etf:'XLRE',ind:['Real Estate']},
  'Communication Services':{etf:'XLC',ind:['Media','Telecommunication']}};
const IND2SEC={};for(const k in SECTORS)for(const i of SECTORS[k].ind)IND2SEC[i]=k;
const sectorOf=ind=>IND2SEC[ind]||ind||'Other';

const api={SECTORS,sectorOf,UNI,NAMES:Object.fromEntries(UNI),isFin,metr,mom121,buildCtx,scoreOne,autoDCF,intrinsic,peakFlag,verdict,smooth,CATS,median,num};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SignalScore=api;
})(typeof globalThis!=='undefined'?globalThis:this);
