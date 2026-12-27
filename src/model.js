'use strict';
// Trading calculations do not depend on DOM or storage.
const M = (() => {
  const id = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4)), n=>n.toString(16)).join('');
  const pad = n => String(n).padStart(2,'0');
  const iso = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  const date = key => new Date(key+'T12:00:00');
  const today = () => iso(new Date());
  function shift(key,n) {
    const d=date(key);
    d.setDate(d.getDate()+n);
    return iso(d);
  }
  function month(key,n=0) {
    const d=date(key);
    return iso(new Date(d.getFullYear(),d.getMonth()+n,1));
  }
  const week = key => shift(key,-date(key).getDay());
  const stamp = at => Date.parse(at+'Z'); // Treat entered times as exchange wall-clock times.
  function validTime(at) {
    return typeof at==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(at)
      && Number.isFinite(stamp(at)) && new Date(stamp(at)).toISOString().startsWith(at);
  }
  const sum = (rows, f=x=>x) => rows.reduce((s,r)=>s+f(r),0);
  const mean = a => a.length ? sum(a)/a.length : 0;
  const round = (n,places=2) => Math.round((n+Math.sign(n)*Number.EPSILON)*10**places)/10**places;
  const ratio = (a,b) => b ? a/b : a>0 ? Infinity : 0;
  const group = (rows,fn) => {
    const g = new Map();
    for (const row of rows) {
      const key=fn(row);
      if(!g.has(key)) g.set(key,[]);
      g.get(key).push(row);
    }
    return g;
  };
  function instrument(symbol) {
    const root = String(symbol).toUpperCase().match(/^\/?(MNQ|NQ|MES|ES)(?:[HMUZ]\d{1,4}|1!)?$/);
    return root ? {asset:'Futures',multiplier:({NQ:20,MNQ:2,ES:50,MES:5})[root[1]]}
      : {asset:'Stock / ETF',multiplier:1};
  }
  const assets = ['Stock / ETF','Futures','Option','Crypto','FX','Other'];
  // Store fills in chronological order. A reversal requires a second trade.
  function derive(t) {
    if(!t.symbol?.trim() || !['Long','Short'].includes(t.side)) throw Error('Enter a symbol and direction.');
    if(!Number.isFinite(t.multiplier) || t.multiplier<=0) throw Error('Use a positive point value.');
    if([t.risk,t.fees,t.stop,t.target].some(n=>!Number.isFinite(n)||n<0)) throw Error('Risk, fees and planned prices must be zero or more.');
    if(!t.fills.length) throw Error('Add at least one entry.');
    let bought=0,sold=0,inValue=0,outValue=0,basis=0,remaining=0,realized=0;
    const sign = t.side==='Long'?1:-1;
    const fills = [...t.fills].sort((a,b)=>stamp(a.at)-stamp(b.at));
    for(const [i,f] of fills.entries()) {
      if(!validTime(f.at)) throw Error('Check the date and time for every fill.');
      if(!Number.isFinite(f.qty)||f.qty<=0||!Number.isFinite(f.price)||f.price<0)
        throw Error('Every fill needs a positive quantity and a nonnegative price.');
      if(i && !remaining) throw Error('This position was already closed. Log a new trade for a re-entry.');
      if(f.action==='In') {
        basis=(remaining*basis+f.qty*f.price)/(remaining+f.qty);
        bought+=f.qty;
        inValue+=f.price*f.qty;
        remaining=round(remaining+f.qty,10);
      } else if(f.action==='Out') {
        remaining=round(remaining-f.qty,10);
        if(remaining<0) throw Error('An exit exceeds the position open at that time.');
        sold+=f.qty;
        outValue+=f.price*f.qty;
        realized+=(f.price-basis)*f.qty*sign*t.multiplier;
      } else throw Error('Choose entry or exit for every fill.');
    }
    if(!bought || (!sold&&!remaining) || !Number.isFinite(realized) || !Number.isFinite(inValue+outValue)) throw Error('Check the fill values.');
    const open=remaining>0;
    const start=fills[0].at, end=open?'':fills.at(-1).at;
    const entry=inValue/bought, exit=sold?outValue/sold:null;
    const risk=t.risk || (t.stop ? round(Math.abs(entry-t.stop)*bought*t.multiplier) : 0);
    if(!Number.isFinite(t.swap??0) || (t.brokerNet!=null&&!Number.isFinite(t.brokerNet)))
      throw Error('Check swap and broker P&L.');
    if(open&&t.brokerNet!=null) throw Error('Remove broker net P&L before reopening a trade.');
    const net=round(t.brokerNet??(realized-t.fees+(t.swap||0)));
    return {...t,fills,entry,exit,start,end,qty:round(bought,10),remaining,open,
      date:(end||start).slice(0,10),minutes:open?null:(stamp(end)-stamp(start))/60000,
      riskUSD:risk,gross:round(t.brokerNet==null?realized:net+t.fees-(t.swap||0)),net,r:risk ? net/risk : null,points:open?null:sign*(exit-entry)};
  }

  function select(rows,filters) {
    const f=filters;
    return rows.filter(t=>
      (!f.from||t.date>=f.from) && (!f.to||t.date<=f.to) &&
      (!f.side||t.side===f.side) && (!f.symbol||t.symbol===f.symbol) &&
      (!f.strategy||t.strategy===f.strategy) && (!f.tag||t.tags.includes(f.tag)) &&
      (!f.asset||t.asset===f.asset) && (!f.review||t.reviewed===(f.review==='Reviewed')) &&
      (!f.result || f.result===(t.open?'Open':t.net>0?'Win':t.net<0?'Loss':'Flat')));
  }
  function series(rows,mode='net') {
    const days=group(rows.filter(t=>!t.open&&t[mode]!=null),t=>t.date);
    let running=0,peak=0;
    return [...days.keys()].sort().map(key=>{
      const a=days.get(key), value=sum(a,t=>t[mode]);
      running=round(running+value,8);
      peak=Math.max(peak,running);
      return {key,value,running,peak,drawdown:round(running-peak,8),count:a.length};
    });
  }
  function stats(rows,mode='net') {
    const closed=rows.filter(t=>!t.open&&t[mode]!=null);
    const a=closed.map(t=>t[mode]), n=a.length;
    const wins=a.filter(v=>v>0), losses=a.filter(v=>v<0);
    const w=wins.length,l=losses.length,pos=sum(wins),neg=Math.abs(sum(losses));
    const aw=mean(wins),al=Math.abs(mean(losses));
    const days=series(closed,mode);
    const deep=days.reduce((max,d)=>d.drawdown<max.drawdown?d:max,{drawdown:0,peak:0});
    const total=round(sum(a),8),dd=-deep.drawdown;
    return {n,w,l,flat:n-w-l,win:n?w/n:0,total,pos,neg,aw,al,pf:ratio(pos,neg),
      wl:ratio(aw,al),expect:n?total/n:0,days,dd,ddPeak:deep.peak,ddDate:deep.key,
      fees:sum(closed,t=>t.fees),avgR:mean(closed.filter(t=>t.r!=null).map(t=>t.r)),
      dw:days.filter(d=>d.value>0).length,dl:days.filter(d=>d.value<0).length};
  }
  // Approximation of the six published Performance Score components. See README.
  function score(m) {
    const clamp = x => Math.max(0,Math.min(x,100));
    const grade = x => x<1.8?20:x<2?50+100*(x-1.8):70+50*(x-2);
    const r=ratio(m.total,m.dd);
    const recovery=r<1?0:r<1.5?1+58*(r-1):r<2?30+40*(r-1.5):r<3?50+20*(r-2):r<3.5?70+40*(r-3):100;
    const values=m.days.map(d=>d.value),avg=mean(values);
    const deviation=Math.sqrt(mean(values.map(x=>(x-avg)**2)));
    const parts=[m.win/0.6*100,grade(m.pf),grade(m.wl),recovery,
      m.dd ? (m.ddPeak?100-100*m.dd/m.ddPeak:0):100,
      m.total>0 ? 100-deviation/m.total*100 : 0].map(n=>m.n?clamp(n):0);
    const weights=[.15,.25,.20,.10,.20,.10];
    return {parts,value:sum(parts.map((n,i)=>n*weights[i]))};
  }

  function trade() {
    return {id:id(),symbol:'',side:'Long',asset:assets[0],multiplier:1,fees:0,risk:0,stop:0,target:0,
      strategy:'',tags:[],rules:[],notes:'',image:'',rating:0,reviewed:false,fills:[],swap:0,brokerNet:null};
  }
  function account(name,balance=0) {
    return {id:id(),name,balance,demo:false,trades:[],notes:[],strategies:[],goals:[],sessions:[],templates:[]};
  }
  return {id,iso,pad,date,today,shift,week,month,stamp,validTime,sum,mean,round,ratio,group,instrument,
    assets,derive,select,series,stats,score,trade,account};
})();
