'use strict';
// Read-only broker execution ledger. Shared by the browser and Docker server.
const Brokers = (() => {
  const pick=(r,...keys)=>keys.map(k=>r[k]).find(v=>v!=null&&String(v).trim()!=='')||'';
  const number=(v,name)=>{
    let s=String(v??'').trim().replace(/[$,]/g,'');
    if(/^\(.*\)$/.test(s))s='-'+s.slice(1,-1);
    if(!s||!Number.isFinite(Number(s)))throw Error('Missing or invalid '+name);
    return Number(s);
  };
  function date(v) {
    const s=String(v).trim();
    let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    const out=m?(m[3].length===2?'20':'')+m[3]+'-'+M.pad(m[1])+'-'+M.pad(m[2]):s.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    if(!M.validTime(out+'T00:00:00'))throw Error('Invalid activity date');
    return out;
  }
  function time(v) {
    const m=String(v).trim().match(/^(\d{8}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})[;T ]+(\d{2}):?(\d{2}):?(\d{2})$/);
    if(!m)throw Error('Use Flex Date/Time with seconds');
    const at=date(m[1])+'T'+m[2]+':'+m[3]+':'+m[4];
    if(!M.validTime(at))throw Error('Invalid execution time');
    return at;
  }
  function validate(r) {
    if(!r||!['ibkr','robinhood'].includes(r.broker)||!['id','account','contract','symbol','asset','at'].every(k=>typeof r[k]==='string'&&r[k].length>0&&r[k].length<500)||
      !M.assets.includes(r.asset)||!M.validTime(r.at)||!([1,-1].includes(r.sign)||(r.sign===0&&r.broker==='robinhood'&&r.asset==='Option'&&r.intent==='C'&&r.price===0))||
      ![r.qty,r.price,r.multiplier,r.fees].every(Number.isFinite)||r.qty<=0||r.price<0||r.multiplier<=0||r.fees<0||
      !['','O','C'].includes(r.intent)||!Number.isSafeInteger(r.sequence)||r.sequence<0||
      (r.fifo!=null&&!Number.isFinite(r.fifo))||typeof r.dateOnly!=='boolean')throw Error('Invalid broker execution');
    return r;
  }
  const same=(a,b)=>['broker','account','contract','symbol','asset','at','sign','qty','price','multiplier','fees','intent','dateOnly'].every(k=>a[k]===b[k]);
  function ibkr(text) {
    // Configure a single Trades section, executions only, CSV, no totals or section prefixes.
    const header=text.split(/\r?\n/,1)[0].toLowerCase().replace(/[^a-z0-9,]/g,'');
    if(!['symbol','conid','quantity','buysell'].every(k=>header.split(',').includes(k)))throw Error('Expected a single IBKR Flex execution CSV header.');
    const source=CSV.parse(text,true),rows=[];
    for(const [i,r] of source.entries()) {
      try {
        const level=pick(r,'levelofdetail').toUpperCase();
        if(level&&level!=='EXECUTION'&&level!=='EXECUTIONS')throw Error('Select Executions level of detail only');
        const currency=pick(r,'currencyprimary','currency').toUpperCase();
        if(currency!=='USD'||(r.ibcommissioncurrency&&r.ibcommissioncurrency.toUpperCase()!=='USD'))throw Error('Only USD executions/commissions are supported');
        const rawAsset=pick(r,'assetcategory','assetclass').toUpperCase();
        const asset=({STK:'Stock / ETF',OPT:'Option',FUT:'Futures',FOP:'Option'})[rawAsset];
        if(!asset)throw Error('Unsupported asset category: '+rawAsset);
        const account=pick(r,'clientaccountid','accountid'),contract=pick(r,'conid'),id=pick(r,'ibexecutionid','ibexecid','executionid','tradeid');
        const rawSign=pick(r,'buysell').toUpperCase(),sign=({BUY:1,SELL:-1})[rawSign];
        let intent=pick(r,'opencloseindicator','openclose').toUpperCase();
        if(!['','O','C'].includes(intent))throw Error('Unsupported Open/Close Indicator; review corrections manually');
        const transaction=pick(r,'transactiontype').toUpperCase();
        if(transaction&&!['EXCHTRADE','BOOKTRADE'].includes(transaction))throw Error('Unsupported transaction type: '+transaction);
        if(transaction==='BOOKTRADE'&&!(asset==='Option'&&intent==='C'&&Number(pick(r,'tradeprice','price'))===0&&pick(r,'notescodes').split(';').includes('Ep')))throw Error('Book trade requires manual reconciliation');
        if(pick(r,'origtradeid','originaltradeid')&&!['0',''].includes(pick(r,'origtradeid','originaltradeid')))throw Error('Trade corrections require manual reconciliation');
        const qty=Math.abs(number(r.quantity,'quantity')),price=number(pick(r,'tradeprice','price'),'price');
        const fees=number(pick(r,'ibcommission','commission'),'commission');
        const multiplier=number(pick(r,'multiplier'),'multiplier');
        const reported=pick(r,'fifopnlrealized','realizedpl');
        const fifo=reported===''?null:number(reported,'reported realized P&L');
        rows.push(validate({broker:'ibkr',account,contract,id,symbol:pick(r,'symbol'),asset,at:time(pick(r,'datetime')),
          sign,qty,price,multiplier,fees:Math.abs(fees),intent,sequence:i,dateOnly:false,fifo}));
      } catch(e){throw Error('IBKR row '+(i+1)+': '+e.message);}
    }
    return {rows,warnings:[],skipped:0};
  }
  function robinhood(text,order='newest') {
    const source=CSV.parse(text),out=[],warnings=new Set(),counts=new Map();
    let skipped=0;
    if(!['newest','oldest'].includes(order))throw Error('Select report row order');
    const ordered=order==='newest'?[...source].reverse():source;
    for(const [i,r] of ordered.entries()) {
      const code=pick(r,'transcode').toUpperCase(),plain=['BUY','SELL'].includes(code),option=['BTO','STO','BTC','STC','OEXP'].includes(code);
      if(!plain&&!option){
        if(!code)throw Error('Invalid Robinhood row; remove any footer or disclaimer and check report columns.');
        if(['ACH','CDIV','INT','GOLD','MISC','FEE','REC','RTP','WIRE','DTAX','ITAX','CFEE'].includes(code)){skipped++;warnings.add(code);continue;}
        // Corporate actions, expirations, assignments and unknown codes can change inventory.
        throw Error('Unsupported Robinhood transaction '+code+'; reconcile this event before importing (no rows saved).');
      }
      try {
        const day=date(pick(r,'activitydate')),symbol=pick(r,'instrument').toUpperCase();
        let contract=symbol,intent='';
        if(option){
          const desc=pick(r,'description'),m=desc.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})\s+(Call|Put)\s*\$?([\d,.]+)/i);
          if(!m)throw Error('Cannot identify option contract');
          contract=[symbol,date(m[1]),m[2].toUpperCase(),number(m[3],'strike')].join(' ');
          intent=code[2]==='O'?'O':'C';
        }
        const expiry=code==='OEXP',sign=expiry?0:['BUY','BTO','BTC'].includes(code)?1:-1,qty=Math.abs(number(r.quantity,'quantity')),price=expiry?0:number(r.price,'price'),multiplier=option?100:1;
        const cash=expiry&&!String(r.amount||'').trim()?0:number(r.amount,'cash amount'),fees=M.round(-sign*qty*price*multiplier-cash,8);
        if(fees<-.011)throw Error('Cash amount does not reconcile with execution; check contract multiplier or amount');
        const base=[day,contract,code,qty,price,cash].join('|');
        const n=(counts.get(base)||0)+1;counts.set(base,n);
        out.push(validate({broker:'robinhood',account:'personal',contract,id:base+'|'+n,symbol:option?contract:symbol,
          asset:option?'Option':'Stock / ETF',at:day+'T12:00:00',sign,qty,price,multiplier,fees:Math.max(0,fees),intent,sequence:i,dateOnly:true}));
      } catch(e){throw Error('Robinhood row '+(i+1)+': '+e.message);}
    }
    if(!out.length)throw Error('No Robinhood trades found');
    return {rows:out,skipped,warnings:[...warnings]};
  }
  function rebuild(rows,oldTrades=[]) {
    const positions=new Map(),trades=[],prior=new Map(oldTrades.filter(t=>t.brokerKey).map(t=>[t.brokerKey,t]));
    for(const r of [...rows].sort((a,b)=>a.at.localeCompare(b.at)||a.sequence-b.sequence||a.id.localeCompare(b.id))){
      validate(r);
      let remaining=r.qty,p=positions.get(r.contract);
      const sign=r.sign||-(p?.sign||0);
      if(p&&p.t.multiplier!==r.multiplier)throw Error('Contract multiplier changed: '+r.symbol);
      if(r.broker==='ibkr'&&r.fifo!=null&&Math.abs(r.fifo)>0.01&&(!p||p.sign===sign))throw Error('Reported realized P&L without matching opening history: '+r.symbol);
      if(r.intent==='C'&&(!p||p.sign===sign||p.qty+1e-9<remaining))throw Error('Closing execution has no matching opening history: '+r.symbol);
      if(r.intent==='O'&&p&&p.sign!==sign)throw Error('Conflicting opening execution: '+r.symbol);
      if(p&&p.sign!==sign){
        const size=Math.min(p.qty,remaining);
        p.t.fills.push({action:'Out',at:r.at,qty:size,price:r.price});
        p.t.fees+=r.fees*size/r.qty;
        p.qty=M.round(p.qty-size,10);remaining=M.round(remaining-size,10);
        if(!p.qty){positions.delete(r.contract);p=null;}
      }
      if(remaining>0){
        if(!p){
          const brokerKey=r.id;
          const previous=prior.get(brokerKey);
          const t={...M.trade(),...(previous||{}),brokerKey,symbol:r.symbol,asset:r.asset,multiplier:r.multiplier,
            side:sign===1?'Long':'Short',fills:[],fees:0,swap:0,brokerNet:null,dateOnly:r.dateOnly};
          prior.delete(brokerKey);
          p={sign,qty:0,t};positions.set(r.contract,p);trades.push(t);
        }
        p.t.fills.push({action:'In',at:r.at,qty:remaining,price:r.price});
        p.t.fees+=r.fees*remaining/r.qty;p.qty=M.round(p.qty+remaining,10);
      }
    }
    if(prior.size)throw Error('Earlier executions would change previously imported trade boundaries; export a backup and reconcile manually.');
    for(const t of trades){t.fees=M.round(t.fees,8);M.derive(t);}
    return trades;
  }
  function apply(workspace,rows){
    const groups=M.group(rows,r=>JSON.stringify([r.broker,r.account]));
    let added=0,duplicate=0,accounts=[];
    for(const group of groups.values()){
      const first=group[0];
      let a=workspace.accounts.find(a=>a.brokerSource===first.broker&&a.brokerAccount===first.account);
      if(!a){
        const label=first.broker==='ibkr'?'IBKR · '+first.account.slice(-4):'Robinhood';
        a=M.account(label);a.brokerSource=first.broker;a.brokerAccount=first.account;a.brokerLedger=[];
        workspace.accounts.push(a);
      }
      if(!Array.isArray(a.brokerLedger))throw Error('Missing broker ledger');
      const existing=new Map(a.brokerLedger.map(r=>[r.id,r]));
      const latest=a.brokerLedger.reduce((d,r)=>r.at>d?r.at:d,'');
      let changed=false;
      for(const row of group){
        validate(row);
        const prior=existing.get(row.id);
        if(prior){if(!same(prior,row))throw Error('Broker execution changed; reconcile before importing again.');duplicate++;continue;}
        if(latest&&row.at<=latest&&first.broker==='robinhood')throw Error('Robinhood reports must be imported from oldest to newest; overlap is allowed only for already imported executions. Import completed days only.');
        existing.set(row.id,row);added++;changed=true;
      }
      if(changed){
        const ledger=[...existing.values()];
        const rebuilt=rebuild(ledger,a.trades);
        a.brokerLedger=ledger;
        a.trades=[...a.trades.filter(t=>!t.brokerKey),...rebuilt];
      }
      accounts.push(a.id);
    }
    return {added,duplicate,accounts};
  }
  function checkAccount(a){
    if(a.brokerSource===undefined){if(a.brokerLedger!==undefined||a.brokerAccount!==undefined)throw Error('Invalid broker account');return;}
    if(!['ibkr','robinhood'].includes(a.brokerSource)||typeof a.brokerAccount!=='string'||!Array.isArray(a.brokerLedger))throw Error('Invalid broker account');
    const seen=new Set();
    for(const r of a.brokerLedger){validate(r);if(r.broker!==a.brokerSource||r.account!==a.brokerAccount||seen.has(r.id))throw Error('Invalid broker ledger');seen.add(r.id);}
  }
  return {ibkr,robinhood,apply,checkAccount};
})();
