'use strict';
const Store = (() => {
  let db,rev=0;
  const shared=typeof document!=='undefined'&&!!document.querySelector('meta[name="journal-storage"][content="server"]');
  async function request(method='GET',body) {
    const res=await fetch('/api/workspace',{method,cache:'no-store',credentials:'same-origin',
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(!res.ok) {
      const failure=await res.json().catch(()=>({}));
      throw Error(failure.error||'Journal server unavailable. Check the connection and reload.');
    }
    return res.json();
  }
  async function sharedOpen() {
    const snapshot=await request();
    rev=snapshot.revision;
    if(snapshot.data) return restore(JSON.stringify(snapshot.data));
    const data=initial();
    try {await sharedSave(data);return data;}
    catch(e) {
      const latest=await request();
      if(!latest.data)throw e;
      rev=latest.revision;
      return restore(JSON.stringify(latest.data));
    }
  }
  async function sharedSave(data) {
    const saved=await request('PUT',{revision:rev,data});
    rev=saved.revision;
  }
  const widgets=['Net P&L','Profit factor','Trade win %','Avg win/loss trade','Day win %',
    'Equity','Score','Calendar','Recent trades','Daily P&L','Drawdown','Account balance','Expectancy','Average R'];
  const defaults=widgets.slice(0,10);
  const strategies=[
    ['Opening range','Wait for price to leave the opening range and hold the retest.',['Opening range marked','Retest held','Stop defined']],
    ['ICT Fair Value Gap','Document the displacement and the first return to the gap.',['Directional bias','Three-candle imbalance','Entry on retracement']],
    ['VWAP reclaim','Track the reclaim and the next pullback to VWAP.',['VWAP crossed','Pullback confirmed','Risk defined']]
  ];
  function seed() {
    const a=M.account('Demo account',50000);
    a.demo=true;
    a.strategies=strategies.map(([name,desc,rules])=>({name,desc,rules,id:M.id()}));
    const last=M.today();
    let i=0;
    for(let day=M.shift(last,-75);day<=last;day=M.shift(day,1)) {
      if([0,6].includes(M.date(day).getDay())) continue;
      const count=[3,2,4,2,3,1,2,3,2,2,4,2,3][i%13];
      const change=[[280,-125,170],[-120,-95],[430,120,-160,65],[210,-95],[180,320,-125],[-245],
        [330,115],[0,235,-165],[-180,75],[325,95],[300,-190,180,85],[-160,-155],[215,-120,380]][i%13];
      for(let j=0;j<count;j++) {
        const n=i*3+j,symbol=['NQ','QQQ','MNQ','AAPL','NQ','NVDA','ES'][n%7],spec=M.instrument(symbol);
        const qty=spec.asset==='Futures'?1:50,side=n%3===1?'Short':'Long';
        const price=({NQ:21120,QQQ:521,MNQ:21120,AAPL:226,NVDA:142,ES:6020})[symbol]+(i%15)*.5+j*2;
        const tick=spec.asset==='Futures'?.25:.01;
        const exit=M.round(price+Math.round(change[j]/(qty*spec.multiplier*tick))*tick*(side==='Short'?-1:1));
        const play=a.strategies[(i+j)%3];
        const t={...M.trade(),...spec,symbol,side,fees:change[j]===0?0:spec.asset==='Futures'?4.5:1,
          risk:150,strategy:play.name,tags:[['Breakout','Patient','Early exit','Reversal','Momentum'][n%5]],
          rules:play.rules.slice(0,n%4?3:2),reviewed:n%4!==1,rating:3+n%3,
          notes:change[j]>0?'Waited for confirmation. Took the planned exit.':'Review the entry timing and risk before the next session.',
          fills:[{action:'In',at:day+'T'+['09:35','10:22','11:20','14:05'][j],qty,price},
            {action:'Out',at:day+'T'+['09:57','10:46','12:04','14:18'][j],qty,price:exit}]};
        a.trades.push(t);
      }
      if(i%7===2) a.notes.push({id:M.id(),date:day,title:'Daily review',folder:'Daily journal',
        body:'I waited for the first fifteen minutes to close. The second entry was early. Next session, check the setup rules before placing the order.',image:''});
      i++;
    }
    a.goals=[{id:M.id(),name:'Limit daily loss',metric:'loss',value:300},
      {id:M.id(),name:'Avoid overtrading',metric:'count',value:3}];
    return a;
  }
  function initial() {
    const a=seed(),b=M.account('My account');
    return {version:1,active:a.id,accounts:[a,b],theme:'light',widgets:[...defaults],collapsed:false};
  }
  function open() {
    if(shared)return sharedOpen();
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('tz-personal-journal-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('journal');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        db=req.result;
        const get=db.transaction('journal').objectStore('journal').get('workspace');
        get.onerror=()=>{db.close();db=null;reject(get.error);};
        get.onsuccess=()=>{
          rev=get.result?.revision||0;
          resolve(get.result?.data||initial());
        };
      };
    });
  }
  // A single atomic snapshot keeps trades, notes and images in sync.
  function save(data) {
    if(shared)return sharedSave(data);
    if(!db) return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('journal','readwrite');
      const store=tx.objectStore('journal'),get=store.get('workspace');
      let conflict=false;
      get.onsuccess=()=>{
        if((get.result?.revision||0)!==rev) {conflict=true;tx.abort();return;}
        store.put({revision:rev+1,data},'workspace');
      };
      tx.oncomplete=()=>{rev++;resolve();};
      tx.onabort=()=>reject(Error(conflict?'Another tab saved a change. Reload this tab before continuing.':'Storage failed. Check available disk space and export a backup.'));
    });
  }
  function restore(text) {
    const d=JSON.parse(text);
    const fail=()=>{throw Error('Choose a valid Trade Journal version 1 backup.');};
    const strings=arr=>Array.isArray(arr)&&arr.every(x=>typeof x==='string');
    const unique=rows=>Array.isArray(rows)&&rows.every(r=>typeof r.id==='string'&&/^[a-z0-9-]{1,80}$/i.test(r.id))&&new Set(rows.map(r=>r.id)).size===rows.length;
    const picture=s=>typeof s==='string'&&(!s||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s));
    if(d?.version!==1||!unique(d.accounts)||!d.accounts.some(a=>a.id===d.active)||!strings(d.widgets)||
      !d.widgets.length||d.widgets.some(w=>!widgets.includes(w))||!['light','dark'].includes(d.theme)) fail();
    for(const a of d.accounts) {
      if(typeof Brokers!=='undefined')Brokers.checkAccount(a);
      if(typeof a.name!=='string'||!Number.isFinite(a.balance)||
        ![a.trades,a.strategies,a.goals,a.notes,a.sessions,a.templates].every(unique)) fail();
      for(const t of a.trades) {
        if(!strings([t.symbol,t.asset,t.strategy,t.notes])||!strings(t.tags)||!strings(t.rules)||
          !picture(t.image)||!Number.isInteger(t.rating)||t.rating<0||t.rating>5) fail();
        M.derive(t);
      }
      for(const n of a.notes) if(!picture(n.image)||!strings([n.body,n.title,n.folder])||!M.validTime(n.date+'T00:00')) fail();
      for(const p of a.strategies) if(!strings([p.name,p.desc])||!strings(p.rules)) fail();
      for(const t of a.templates) if(!strings([t.name,t.body])) fail();
      for(const g of a.goals) if(!Number.isFinite(g.value)||!strings([g.name,g.metric])||!['count','loss','risk','review'].includes(g.metric)) fail();
      for(const s of a.sessions) {
        if(!Array.isArray(s.bars)||!s.bars.length||!Array.isArray(s.orders)||!strings([s.symbol,s.name,s.notes])||
          !Number.isInteger(s.cursor)||s.cursor<0||s.cursor>=s.bars.length||!Number.isInteger(s.begin)||s.begin<0||s.begin>s.cursor||
          !s.bars.every(c=>M.validTime(c.at)&&[c.open,c.close,c.high,c.low].every(Number.isFinite))||
          ![s.multiplier,s.fees,s.balance].every(Number.isFinite)) fail();
        for(const o of s.orders) if(!Number.isInteger(o.start)||!s.bars[o.start]||
          !['Long','Short'].includes(o.side)||![o.entry,o.qty,o.stop,o.target].every(Number.isFinite)||
          (o.end!=null&&(!Number.isInteger(o.end)||!s.bars[o.end]||!Number.isFinite(o.exit)||!Number.isFinite(o.net)))) fail();
      }
    }
    return d;
  }
  return {open,save,initial,restore,widgets,defaults,seed,shared};
})();

const S = {
  data:null, page:'Dashboard', filters:{}, month:M.month(M.today()), mode:'net', tab:'All',
  get account(){return this.data.accounts.find(a=>a.id===this.data.active);},
  get rows(){return M.select(this.all,this.filters);},
  all:[],ready:false,
  refresh(){this.all=this.account.trades.map(M.derive).sort((a,b)=>(b.end||b.start).localeCompare(a.end||a.start));}
};
