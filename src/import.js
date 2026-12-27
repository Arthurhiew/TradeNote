'use strict';
const CSV = (() => {
  // Preserve newlines in quoted notes and reject broken quotes.
  function parse(raw,allowEmpty=false) {
    const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    const delimiter=text.split('\n',1)[0].includes('\t')?'\t':',';
    const rows=[];
    let row=[],field='',quoted=false,after=false;
    for(let i=0;i<=text.length;i++) {
      const c=text[i]??'\n';
      if(quoted) {
        if(c!=='"') field+=c;
        else if(text[i+1]==='"') { field+='"'; i++; }
        else { quoted=false; after=true; }
      } else if(c===delimiter || c==='\n') {
        row.push(field);
        field=''; after=false;
        if(c==='\n') {
          if(row.some(x=>x.trim())) rows.push(row);
          row=[];
        }
      } else if(c==='"' && !field && !after) quoted=true;
      else if(c==='"'||(after&&!/\s/.test(c))) throw Error('Check the CSV quotation marks.');
      else field+=c;
    }
    if(quoted) throw Error('Unclosed quotation mark in CSV.');
    if(rows.length<(allowEmpty?1:2)) throw Error('Provide a header and at least one record.');
    const key=h=>h.toLowerCase().replace(/[^a-z0-9]/g,'');
    const headers=rows.shift().map(key);
    if(new Set(headers).size!==headers.length) throw Error('The CSV has repeated column names.');
    return rows.map((r,i)=>{
      if(r.length!==headers.length) throw Error(`Record ${i+1} has ${r.length} columns. Expected ${headers.length}.`);
      return Object.fromEntries(headers.map((h,j)=>[h,r[j]]));
    });
  }
  const numeric=(x,label,fallback)=>{
    if(x==null || String(x).trim()==='') {
      if(fallback!==undefined) return fallback;
      throw Error('Missing '+label);
    }
    const v=Number(String(x).replace(/[,$]/g,'').trim());
    if(!Number.isFinite(v)) throw Error('Invalid '+label);
    return v;
  };
  function time(d,clock='') {
    let s=String(d||'').trim().replace(' ','T');
    if(!s.includes('T')) s+='T'+(clock||'09:30');
    if(!M.validTime(s)) throw Error('Use YYYY-MM-DD and HH:MM, or YYYY-MM-DDTHH:MM:SS.');
    return s;
  }
  const fromCell = v => String(v??'').replace(/^'(?=[=+\-@\t\r])/,'');
  function readTrade(o) {
    const t=M.trade();
    t.symbol=fromCell(o.symbol||o.ticker).trim().toUpperCase();
    const spec=M.instrument(t.symbol);
    t.asset=o.asset||spec.asset;
    if(!M.assets.includes(t.asset)) throw Error('Unknown asset type.');
    const direction=(o.side||o.direction||'').trim().toLowerCase();
    t.side=({long:'Long',buy:'Long',short:'Short',sell:'Short'})[direction]||'';
    t.strategy=fromCell(o.strategy||o.setup);
    t.multiplier=numeric(o.multiplier||o.pointvalue,'point value',t.asset==='Futures'?spec.multiplier:t.asset==='Option'?100:1);
    if(t.asset==='Futures' && spec.asset!=='Futures' && !o.multiplier && !o.pointvalue)
      throw Error('Specify a multiplier for this futures contract.');
    for(const k of ['risk','fees','stop','target','rating','swap']) t[k]=numeric(o[k]||(k==='fees'?o.commission:''),k,0);
    if(!Number.isInteger(t.rating)||t.rating<0||t.rating>5) throw Error('Rating must be between 0 and 5.');
    t.brokerNet=numeric(o.brokernet,'broker net P&L',null);
    t.notes=fromCell(o.notes);
    t.reviewed=/^(yes|true|1)$/i.test(o.reviewed||'');
    t.tags=fromCell(o.tags).split(/[|,]/).map(s=>s.trim()).filter(Boolean);
    if(o.rules) t.rules=JSON.parse(o.rules);
    if(!Array.isArray(t.rules)||t.rules.some(x=>typeof x!=='string')) throw Error('Invalid rule list.');
    if(o.fills) {
      const data=JSON.parse(o.fills);
      if(!Array.isArray(data)) throw Error('Invalid fills.');
      t.fills=data.map(({action,at,price,qty})=>({action,at,price,qty}));
    } else {
      const qty=numeric(o.qty||o.quantity||o.size,'quantity');
      const start=time(o.entrydate||o.opendate||o.date,o.entrytime||o.opentime);
      t.fills.push({action:'In',at:start,price:numeric(o.entry||o.entryprice||o.avgentry,'entry price'),qty});
      const exit=o.exit||o.exitprice||o.avgexit;
      if(exit?.trim()) {
        const end=time(o.exitdate||o.closedate||o.date||start.slice(0,10),o.exittime||o.closetime||start.slice(11));
        t.fills.push({action:'Out',at:end,price:numeric(exit,'exit price'),qty});
      } else if(String(o.status).toLowerCase()!=='open') throw Error('Provide an exit price or set status to Open.');
    }
    M.derive(t);
    return t;
  }
  function trades(text,current,convention='gross') {
    const source=parse(text);
    const fills=Object.hasOwn(source[0],'buysell');
    const history=Object.hasOwn(source[0],'openprice')&&Object.hasOwn(source[0],'volume');
    const signature=t=>JSON.stringify([t.symbol,t.side,t.asset,t.multiplier,
      ['Option','Futures'].includes(t.asset)?t.tags[0]||'':'',
      M.derive(t).fills.map(f=>[M.stamp(f.at),f.action,f.price,f.qty])]);
    const seen=new Set(current.map(signature)),valid=[],errors=[],duplicates=[];
    const records=fills?Executions.combine(source):source;
    records.forEach((row,i)=>{
      try {
        const t=fills?row:history?Executions.history(row,convention):readTrade(row),key=signature(t);
        if(seen.has(key)) duplicates.push(t);
        else { seen.add(key); valid.push(t); }
      } catch(err) { errors.push(`Record ${i+1} · ${err.message}`); }
    });
    return {valid,errors,duplicates,fills,history};
  }
  function candles(text) {
    const rows=parse(text).map((o,i)=>{
      try {
        const c={at:time(o.datetime||o.timestamp||o.date,o.time)};
        for(const k of ['open','high','low','close']) c[k]=numeric(o[k],k);
        if(c.low<0 || c.high<Math.max(c.open,c.close) || c.low>Math.min(c.open,c.close)) throw Error('Invalid candle range.');
        return c;
      } catch(e) {throw Error(`Candle ${i+1} · ${e.message}`);}
    }).sort((a,b)=>M.stamp(a.at)-M.stamp(b.at));
    if(rows.length<2 || rows.length>100000) throw Error('Use 2 to 100,000 candles per session.');
    if(rows.some((c,i)=>i&&M.stamp(rows[i-1].at)===M.stamp(c.at))) throw Error('Duplicate candle time.');
    return rows;
  }
  function encode(rows) {
    const cell=v=>{
      let s=String(v??'');
      if(typeof v==='string' && /^[=+\-@\t\r]/.test(s)) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    return rows.map(row=>row.map(cell).join(',')).join('\r\n');
  }
  const headings=['date','symbol','side','setup','qty','entry','exit','risk','notes','entryTime',
    'exitTime','exitDate','fees','multiplier','asset','stop','target','tags','reviewed','rating',
    'rules','status','net','R','fills','swap','brokerNet'];
  function exportTrades(rows) {
    return encode([headings,...rows.map(t=>[t.start.slice(0,10),t.symbol,t.side,t.strategy,t.qty,t.entry,
      t.exit,t.risk,t.notes,t.start.slice(11),t.end.slice(11),t.end.slice(0,10),t.fees,t.multiplier,t.asset,
      t.stop,t.target,t.tags.join('|'),t.reviewed,t.rating,JSON.stringify(t.rules),t.open?'Open':'Closed',
      t.open?'':t.net,t.open?'':t.r,JSON.stringify(t.fills),t.swap,t.brokerNet])]);
  }
  const sample='date,symbol,side,setup,qty,entry,exit,risk,notes,entryTime,exitTime,fees,multiplier,asset,tags\n2026-01-05,NQ,Long,Opening range,1,21000,21010,150,Illustration,09:45,10:12,4.50,20,Futures,Trend\n';
  return {parse,trades,candles,exportTrades,encode,sample};
})();
