'use strict';
// A session contains its own bars and simulated orders. It never writes positions into the journal.
const Lab = (() => {
  const {$,esc,btn,mini,title,field,input,num,select,area,form,dialog,number,price,money,value,tag,stats,table,empty}=UI;
  let selected='',playing=false,timer=null,speed=600,settings={qty:1,stop:'',target:''};
  const active=()=>S.account.sessions.find(x=>x.id===selected);
  function stop() {playing=false;clearTimeout(timer);}
  function reset(){stop();selected='';}
  function sample() {
    let seed=2048,last=21000;
    const random=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
    const bars=[];
    for(let i=0;i<320;i++) {
      const mins=570+i,at='2026-01-05T'+M.pad(Math.floor(mins/60))+':'+M.pad(mins%60);
      const open=last;
      last+=Math.round((random()-.48)*48+Math.sin(i/10)*9)/4;
      bars.push({at,open,close:last,high:Math.max(open,last)+Math.round(random()*12)/4,low:Math.min(open,last)-Math.round(random()*12)/4});
    }
    return bars;
  }
  const position=s=>s.orders.find(o=>o.end==null);
  const result=(s,o,p)=>M.round((p-o.entry)*(o.side==='Long'?1:-1)*s.multiplier*o.qty-s.fees*o.qty);
  function enter(s,side,qty,stop,target) {
    const price=s.bars[s.cursor].close;
    if(position(s)||s.cursor>=s.bars.length-1) throw Error('Move to a bar with no open position and another bar available.');
    if(!(qty>0&&Number.isFinite(qty)) || stop<0 || target<0 || !Number.isFinite(stop+target))
      throw Error('Check size and bracket prices.');
    const sign=side==='Long'?1:-1;
    if((stop&&sign*(price-stop)<=0)||(target&&sign*(target-price)<=0)) throw Error('Stop and target must be on the correct sides of the entry.');
    s.orders.push({side,start:s.cursor,entry:price,qty,stop,target});
  }
  function exit(s,price,reason) {
    const o=position(s);
    if(o) Object.assign(o,{end:s.cursor,exit:price,net:result(s,o,price),reason});
  }
  // Stop has priority if both prices are touched in the same bar.
  function advance(s) {
    s.cursor=Math.min(s.bars.length-1,s.cursor+1);
    const b=s.bars[s.cursor],o=position(s);
    if(!o) return;
    const long=o.side==='Long';
    if(o.stop&&(long?b.open<=o.stop:b.open>=o.stop)) exit(s,b.open,'Gap stop');
    else if(o.target&&(long?b.open>=o.target:b.open<=o.target)) exit(s,b.open,'Gap target');
    else if(o.stop&&(long?b.low<=o.stop:b.high>=o.stop))exit(s,o.stop,'Stop');
    else if(o.target&&(long?b.high>=o.target:b.low<=o.target))exit(s,o.target,'Target');
    else if(s.cursor===s.bars.length-1)exit(s,b.close,'End of data');
  }
  function chart(s) {
    const first=Math.max(0,s.cursor-74),bars=s.bars.slice(first,s.cursor+1),w=1020,h=355,axis=105;
    const min=Math.min(...bars.map(b=>b.low)),max=Math.max(...bars.map(b=>b.high));
    const pad=(max-min||1)*.1,span=max-min+2*pad;
    const dx=(w-axis-14)/Math.max(12,bars.length);
    const x=i=>12+(i-first+.5)*dx,y=p=>10+(max+pad-p)/span*(h-45);
    let grid='',marks='';
    for(let i=0;i<=5;i++) {
      const p=max+pad-span*i/5;
      grid+=`<line class="gridline" x1="8" y1="${y(p)}" x2="${w-axis}" y2="${y(p)}"/><text x="${w-axis+8}" y="${y(p)+4}">${price(M.round(p,5))}</text>`;
    }
    for(const o of s.orders.slice(-100)) {
      for(const [idx,p,letter] of [[o.start,o.entry,o.side==='Long'?'L':'S'],[o.end,o.exit,'X']]) {
        if(idx==null||idx<first||idx>s.cursor)continue;
        marks+=`<circle cx="${x(idx)}" cy="${y(p)}" r="10" fill="var(--violet)"/><text x="${x(idx)}" y="${y(p)+4}" text-anchor="middle" style="fill:white">${letter}</text>`;
      }
    }
    if(s.reference) {
      const ref=S.account.trades.find(t=>t.id===s.reference);
      for(const f of ref?.fills||[]) {
        const idx=bars.findLastIndex(b=>M.stamp(b.at)<=M.stamp(f.at));
        if(idx<0||M.stamp(f.at)>M.stamp(bars.at(-1).at))continue;
        const cx=x(idx+first),cy=y(f.price);
        marks+=`<circle cx="${cx}" cy="${cy}" r="6" fill="var(--violet)" stroke="white" stroke-width="2" data-tip="Journal ${esc(f.action)} · ${price(f.price)} × ${price(f.qty)}"/>`;
      }
    }
    const pos=position(s);
    if(pos) for(const [level,color] of [[pos.entry,'violet'],[pos.stop,'red'],[pos.target,'green']]) {
      if(level) marks+=`<line x1="8" x2="${w-axis}" y1="${y(level)}" y2="${y(level)}" stroke="var(--${color})" stroke-dasharray="6 5"/>`;
    }
    return `<svg class="candles" viewBox="0 0 ${w} ${h}" aria-label="Candle replay">${grid}
      ${bars.map((b,i)=>{
        const cx=x(first+i),color=b.close>=b.open?'var(--green)':'var(--red)';
        return `<line x1="${cx}" x2="${cx}" y1="${y(b.high)}" y2="${y(b.low)}" stroke="${color}" stroke-width="1.4"/>
        <rect x="${cx-dx*.32}" y="${y(Math.max(b.open,b.close))}" width="${dx*.64}" height="${Math.max(1,Math.abs(y(b.open)-y(b.close)))}" fill="${color}"/>
        ${i%Math.ceil(bars.length/7)===0?`<text x="${cx}" text-anchor="${i?'middle':'start'}" y="${h-7}">${b.at.slice(5,16).replace('T',' ')}</text>`:''}
        <rect class="hit" x="${cx-dx/2}" width="${dx}" y="0" height="${h-32}" data-tip="${b.at.replace('T',' ')} · O ${b.open}  H ${b.high}  L ${b.low}  C ${b.close}"/>`;
      }).join('')}${marks}</svg>`;
  }
  function create(reference='') {
    stop();
    const t=S.all.find(x=>x.id===reference);
    dialog(t?'Replay a journal trade':'New replay session',form(`<div class="fields">
      ${field('Session name',input('name',t?t.symbol+' '+t.date:'','text','required maxlength="100"'),'full')}
      ${field('Symbol',input('symbol',t?.symbol||'NQ','text','required '+(t?'readonly':'')))}
      ${field('$ per point',num('multiplier',t?.multiplier||20,'required min="0.000000001"'))}
      ${field('Starting balance ($)',num('balance',S.account.balance||50000,'required min="0"'))}
      ${field('Round-trip fee per unit ($)',num('fees',0,'required min="0"'))}
      ${field('OHLC candles · CSV',input('file','','file','required accept=".csv,.txt,.tsv"'),'full')}
      <p class="full">Use timestamp, open, high, low and close. Enter YYYY-MM-DDTHH:MM in your journal time zone. ${t?'Include the trade interval. Journal fills appear in purple.':''}</p>
      </div>`,'Create session',btn('Sample CSV','example-bars','download')),async fd=>{
        const bars=CSV.candles(await fd.get('file').text());
        if(t&&(M.stamp(bars[0].at)>M.stamp(t.start)||M.stamp(bars.at(-1).at)<M.stamp(t.end||t.start)))
          throw Error('Provide candles covering the entry and exit times of this trade.');
        const cursor=t?Math.max(0,bars.findIndex(b=>M.stamp(b.at)>=M.stamp(t.start))-1):0;
        await add({name:fd.get('name'),symbol:fd.get('symbol').trim().toUpperCase(),bars,
          multiplier:+fd.get('multiplier'),fees:+fd.get('fees'),balance:+fd.get('balance'),cursor,reference});
      });
    $('[name="symbol"]').oninput=e=>$('[name="multiplier"]').value=M.instrument(e.target.value).multiplier;
  }
  async function add(data) {
    const s={id:M.id(),notes:'',orders:[],...data,begin:data.cursor};
    if(!s.symbol)throw Error('Enter a symbol.');
    await App.commit((d,a)=>a.sessions.unshift(s),'Practice session saved');
    selected=s.id;
    S.page='Backtesting';settings={qty:1,stop:'',target:''};App.render();
  }
  const closed=s=>s.orders.filter(o=>o.end!=null);
  function render() {
    const s=active();
    if(!s) return `<div class="stack"><div class="row between wrap"><h2>Practice sessions</h2><div class="row wrap">
      ${btn('Try sample','sample-bars','play')}${btn('New session','session','plus','primary')}</div></div>
      <section class="card"><p>Replay an OHLC file one candle at a time. Simulated trades and notes stay in each session.</p>
        ${table(['Session','Symbol','First candle','Progress','Closed trades','Net P&L',''],S.account.sessions.map(s=>`<tr>
          <td>${btn(s.name,'resume','','link',s.id)}</td><td>${esc(s.symbol)}</td><td>${s.bars[0].at.slice(0,10)}</td>
          <td>${s.cursor+1} / ${s.bars.length}</td><td>${closed(s).length}</td><td>${value(M.sum(closed(s),o=>o.net))}</td>
          <td>${mini('trash','Delete session','delete-session',s.id)}</td></tr>`),'Start with the synthetic sample or import your own candles.')}</section></div>`;
    const b=s.bars[s.cursor],pos=position(s),orders=closed(s),total=M.sum(orders,o=>o.net);
    return `<div class="stack"><div class="row between wrap"><div class="row wrap">${btn('Sessions','sessions','Backtesting')}
      <h2>${esc(s.name)}</h2>${tag(s.demo?'Synthetic data':'Simulation')}</div>
      <div class="row wrap">${btn('Session notes','session-notes','note') }${btn('Export','sim-export','download')}</div></div>
      <section class="card">
        <div class="row between wrap"><h3>${esc(s.symbol)} · ${price(b.close)}</h3><small>${b.at.replace('T',' ')} · Bar ${s.cursor+1} of ${s.bars.length}</small></div>
        ${stats([['Balance',money(s.balance+total)],['Net P&L',value(total)],['Position',pos?pos.side+' × '+price(pos.qty):'Flat'],
          ['Open P&L',pos?value(result(s,pos,b.close)):'—'],['Win rate',orders.length?UI.pct(orders.filter(o=>o.net>0).length/orders.length):'—']])}
        <div class="chartscroll">${chart(s)}</div>
        <div class="track"><i style="width:${(s.cursor+1)*100/s.bars.length}%"></i></div>
        <div class="row wrap between mt"><div class="row wrap">${btn(playing?'Pause':'Play','play',playing?'pause':'play','primary')}
        ${btn('Next bar','step','next')}${select('Playback speed',[[1200,'0.5×'],[600,'1×'],[300,'2×'],[150,'4×']],speed,'id="speed"')}
        ${mini('reset','Restart simulation','restart')}</div><small>Orders fill at the visible close.</small></div>
      </section>
      <section class="card"><div class="row wrap tradebar">
        ${pos?`<h3>${pos.side} from ${price(pos.entry)} · Stop ${price(pos.stop||null)} · Target ${price(pos.target||null)}</h3>${btn('Close position','flatten','','primary')}`:
        `${field('Quantity',num('qty',settings.qty))}${field('Stop price',num('stop',settings.stop))}${field('Target price',num('target',settings.target))}
        ${btn('Long','order','','buy','Long')}${btn('Short','order','','sell','Short')}`}</div>
        <p>Stops and targets become active on the next candle. If both are touched, the stop fills first. A gap fills at the open. Any remaining position closes on the final bar.</p></section>
      <section class="card">${title('Simulated trades') }${table(['Time','Side','Size','Entry','Exit','Result','Net P&L'],orders.slice().reverse().map(o=>`<tr><td>${s.bars[o.start].at.replace('T',' ')}</td><td>${UI.side(o.side)}</td><td>${o.qty}</td><td>${price(o.entry)}</td><td>${price(o.exit)}</td><td>${esc(o.reason)}</td><td>${value(o.net)}</td></tr>`),'No closed practice trades yet.')}</section></div>`;
  }
  function bind() {
    if(!$('#speed'))return;
    $('#speed').onchange=e=>speed=+e.target.value;
    UI.$$('.tradebar input').forEach(el=>{
      el.oninput=()=>settings[el.name]=el.value;
      el.onfocus=()=>{if(playing){stop();$('[data-action="play"]').textContent='Play';}};
    });
  }
  function change(fn,msg='') {
    return App.commit((d,a)=>fn(a.sessions.find(s=>s.id===selected)),msg);
  }
  async function step() {
    if(!active())return stop();
    if(active().cursor>=active().bars.length-1){stop();App.render();UI.toast('End of session');return;}
    if(active().cursor===active().bars.length-2)stop();
    await change(advance);
    if(playing) timer=setTimeout(()=>step().catch(err=>{stop();UI.error(err);}),speed);
  }
  function action(a,id) {
    switch(a) {
      case 'trade-replay':return create(id);
      case 'session':return create();
      case 'sample-bars':return add({name:'NQ · Practice',symbol:'NQ',cursor:24,bars:sample(),balance:50000,multiplier:20,fees:4.50,demo:true});
      case 'example-bars':return UI.download('sample-candles.csv',CSV.encode([['timestamp','open','high','low','close'],...sample().map(b=>[b.at,b.open,b.high,b.low,b.close])]));
      case 'resume':selected=id;settings={qty:1,stop:'',target:''};return App.render();
      case 'sessions':reset();return App.render();
      case 'delete-session':return App.remove('sessions',id,'Delete the candles, simulated trades and session notes?');
      case 'play':if(playing){stop();return App.render();}playing=true;return step();
      case 'step':stop();return step();
      case 'order':stop();return change(s=>enter(s,id,+settings.qty,+settings.stop,+settings.target));
      case 'flatten':stop();return change(s=>exit(s,s.bars[s.cursor].close,'Manual'));
      case 'restart':stop();return dialog('Restart replay',form('<p>This clears simulated orders in this session and rewinds the candles. Notes are kept.</p>','Restart'),()=>change(s=>{s.cursor=s.begin||0;s.orders=[];}));
      case 'session-notes':stop();return dialog('Session notes',form(field('Observations',area('notes',active().notes,12)),'Save notes'),fd=>change(s=>s.notes=fd.get('notes'),'Session notes saved'));
      case 'sim-export':{
        const s=active();
        return UI.download('simulation.csv',CSV.encode([['symbol','side','entryDate','exitDate','entry','exit','qty','multiplier','fees','net','reason'],
          ...closed(s).map(o=>[s.symbol,o.side,s.bars[o.start].at,s.bars[o.end].at,o.entry,o.exit,o.qty,s.multiplier,s.fees*o.qty,o.net,o.reason])]));
      }
      default:return false;
    }
  }
  return {render,bind,action,reset,stop};
})();
