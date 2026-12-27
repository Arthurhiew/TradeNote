'use strict';
// Translate generic broker ledgers into the same position model used by the manual editor.
const Executions = (() => {
  function asNumber(value,label,fallback) {
    const raw=String(value??'').replace(/[,$]/g,'').trim();
    if(!raw && fallback!==undefined)return fallback;
    if(!raw || !Number.isFinite(Number(raw)))throw Error('Check '+label+'.');
    return Number(raw);
  }
  function timestamp(v) {
    const time=v.trim().replace(/\s+/,'T').replace(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})T/,
      (_,m,d,y)=>(y.length===2?'20':'')+y+'-'+M.pad(m)+'-'+M.pad(d)+'T');
    if(!M.validTime(time))throw Error('Check date and time. Use M/D/YY or YYYY-MM-DD and 24-hour time.');
    return time;
  }
  function base(row,allowUnknown=false) {
    const symbol=String(row.symbol||'').trim().toUpperCase();
    const spec=M.instrument(symbol);
    if(!symbol)throw Error('Missing symbol.');
    if(row.currency?.trim()&&row.currency.trim().toUpperCase()!=='USD')throw Error('Convert trade cash amounts to USD first.');
    const key=(row.spread||'').trim().toLowerCase();
    const asset=key?({stock:'Stock / ETF',future:'Futures',futures:'Futures',single:'Option',forex:'FX',crypto:'Crypto'})[key]:spec.asset;
    if(!asset)throw Error('Unsupported spread.');
    const unknown=(asset==='FX'||(asset==='Futures'&&spec.asset!=='Futures'))&&!row.multiplier?.trim();
    if(unknown&&!allowUnknown)throw Error('Add a USD Multiplier column for '+symbol+'.');
    const multiplier=asNumber(row.multiplier,'multiplier',asset==='Futures'?spec.multiplier:asset==='Option'?100:1);
    if(multiplier<=0)throw Error('Point value must be positive.');
    const contract=[row.expiration,row.strike,row.callput].map(x=>String(x||'').trim()).filter(Boolean).join(' ');
    if(asset==='Option'&&(!row.expiration||!row.strike||!row.callput))throw Error('Provide option expiration, strike and call/put.');
    return {...M.trade(),symbol,asset,multiplier,tags:contract?[contract]:[],
      fees:Math.abs(asNumber(row.commission,'commission',0))+Math.abs(asNumber(row.fees,'fees',0))};
  }
  function history(row,convention) {
    const reported=String(row.pl||row.pnl||'').trim();
    const useReport=Boolean(reported&&convention!=='calculate');
    const t=base(row,useReport);
    t.side=({long:'Long',buy:'Long',sell:'Short',short:'Short'})[row.direction?.trim().toLowerCase()];
    const qty=asNumber(row.volume,'volume');
    t.fills=[{action:'In',at:timestamp(row.opentime),price:asNumber(row.openprice,'open price'),qty},
      {action:'Out',at:timestamp(row.closetime),price:asNumber(row.closeprice,'close price'),qty}];
    t.swap=asNumber(row.swap,'swap',0);
    if(useReport) {
      const amount=asNumber(reported,'reported P&L');
      t.brokerNet=convention==='net'?amount:amount+t.swap-t.fees;
    }
    M.derive(t);
    return t;
  }
  function combine(rows) {
    // A bad execution can change every subsequent position. Reject the batch on any malformed fill.
    const transactions=rows.map((r,i)=>{
      try {
        const t=base(r),at=timestamp(r.datetime?.trim()||[r.date,r.time].join(' '));
        const sign=({buy:1,sell:-1})[r.buysell.trim().toLowerCase()];
        const qty=asNumber(r.quantity,'quantity'),price=asNumber(r.price,'price');
        if(!sign||!(qty>0)||price<0)throw Error('Check side, quantity and price.');
        return {t,at,sign,qty,price,key:JSON.stringify([t.symbol,t.asset,t.tags])};
      } catch(err){throw Error(`Execution ${i+1} · ${err.message}`);}
    }).sort((a,b)=>M.stamp(a.at)-M.stamp(b.at));
    const positions=new Map(),records=[];
    for(const {t,at,qty,price,key,sign} of transactions) {
      let remaining=qty;
      const portion=q=>t.fees*q/qty;
      const previous=positions.get(key);
      if(previous&&previous.t.multiplier!==t.multiplier)throw Error('Point value changed within a position in '+t.symbol);
      if(previous&&previous.sign!==sign) {
        const size=Math.min(previous.qty,remaining);
        previous.t.fills.push({action:'Out',at,qty:size,price});
        previous.t.fees+=portion(size);
        previous.qty=M.round(previous.qty-size,10);
        remaining=M.round(remaining-size,10);
        if(!previous.qty)positions.delete(key);
      }
      if(remaining>0) {
        let p=positions.get(key);
        if(!p) {
          p={sign,qty:0,t:{...t,fees:0,side:sign===1?'Long':'Short'}};
          positions.set(key,p);records.push(p.t);
        }
        p.t.fills.push({action:'In',at,qty:remaining,price});
        p.t.fees+=portion(remaining);
        p.qty=M.round(p.qty+remaining,10);
      }
    }
    for(const t of records) {t.fees=M.round(t.fees,8);M.derive(t);}
    return records;
  }
  const sample='Date&Time,Date,Time,Symbol,Buy/Sell,Quantity,Price,Spread,Expiration,Strike,Call/Put,Commission,Fees\n,1/5/26,09:30:00,NQ,Buy,2,21000,Future,MAR 26,,,3,1.50\n,1/5/26,09:41:00,NQ,Sell,1,21004,Future,MAR 26,,,1.50,0.75\n,1/5/26,09:44:00,NQ,Sell,1,21009,Future,MAR 26,,,1.50,0.75\n';
  return {combine,history,sample};
})();
