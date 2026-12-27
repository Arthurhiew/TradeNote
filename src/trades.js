'use strict';
const Trades = (() => {
  const {$,$$,esc,btn,mini,title,field,input,num,select,area,check,form,dialog,money,number,price,pct,day,tag,
    value,stats,table,empty}=UI;
  let query='',sortKey='date',order=-1,page=0;
  const headers=[['Date','date'],['Symbol','symbol'],['Status','open'],['Side','side'],['Volume','qty'],
    ['Avg entry','entry'],['Avg exit','exit'],['Net P&L','net'],['R','r'],['Strategy','strategy'],['Reviewed','reviewed']];
  function list(rows,sortable=false) {
    const cols=headers.map(([name,key])=>sortable?btn(name+(key===sortKey?(order===1?' ↑':' ↓'):''),'sort','','plain',key):name);
    return table(cols,rows.map(t=>`<tr data-action="detail" data-id="${t.id}">
      <td>${day(t.date)}</td><td><b>${esc(t.symbol)}</b></td><td>${t.open?tag('Open'):t.net>0?'<span class="badge win">Win</span>':t.net<0?'<span class="badge loss">Loss</span>':tag('Flat')}</td>
      <td>${UI.side(t.side)}</td><td>${price(t.qty)}</td><td>${price(t.entry)}</td><td>${price(t.exit)}</td>
      <td><b>${t.open?'—':value(t.net)}</b></td><td>${t.open?'—':value(t.r,'r')}</td><td>${esc(t.strategy||'—')}</td>
      <td>${t.reviewed?UI.icon('check',16):'—'}</td></tr>`));
  }
  function matching() {
    const q=query.toLowerCase().trim();
    return S.rows.filter(t=>!q||[t.symbol,t.notes,t.strategy,t.date,...t.tags].join(' ').toLowerCase().includes(q))
      .sort((a,b)=>{
        const x=sortKey==='date'?(a.end||a.start):a[sortKey],y=sortKey==='date'?(b.end||b.start):b[sortKey];
        return order*(x<y?-1:x>y?1:0);
      });
  }
  function summary(rows) {
    const m=M.stats(rows);
    return stats([['Net P&L',value(m.total)],['Closed trades',m.n],['Win rate',m.n?pct(m.win):'—'],
      ['Profit factor',m.n?number(m.pf):'—'],['Open',rows.length-m.n]]);
  }
  function results() {
    const rows=matching(),byWeek=S.tab==='Week';
    if(S.tab==='All') {
      const pages=Math.max(1,Math.ceil(rows.length/30));
      page=Math.min(page,pages-1);
      return `<div class="card">${summary(rows)}${list(rows.slice(page*30,page*30+30),true)}
      <div class="row between mt"><small>${rows.length} trades</small><div class="row">${mini('left','Previous page','paginate','-1')}${page+1} / ${pages}${mini('right','Next page','paginate','1')}</div></div></div>`;
    }
    const groups=[...M.group(rows,t=>byWeek?M.week(t.date):t.date)].sort(([a],[b])=>b.localeCompare(a));
    if(!groups.length) return empty('No trades match the current filters.');
    return groups.map(([key,items],i)=>{
      const note=S.account.notes.find(n=>n.date===key&&n.folder==='Daily journal');
      const m=M.stats(items);
      return `<details class="card group" ${i===0?'open':''}><summary>
        <span>${byWeek?day(key)+' – '+day(M.shift(key,6)):day(key,{weekday:'long',month:'short',day:'numeric',year:'numeric'})}</span>
        <span>${items.length} trades &nbsp; ${value(m.total)}</span></summary>
        ${summary(items)}
        ${byWeek?`<div class="weekstrip">${Array.from({length:7},(_,j)=>{
          const d=M.shift(key,j),a=M.stats(items.filter(t=>t.date===d));
          return `<button data-action="day" data-id="${d}" class="${a.total>0?'win':a.total<0?'loss':''}"><small>${day(d,{weekday:'short',day:'numeric'})}</small><b>${a.n?UI.short(a.total):'—'}</b></button>`;
        }).join('')}</div>`:`<div class="row between mt"><p class="snippet">${esc(note?.body||'')}</p>${btn(note?'Edit note':'Add note','day-note','note','compact',key)}</div>`}
        ${list(items)}</details>`;
    }).join('');
  }
  function render() {
    return `<div class="stack"><div class="row between wrap">${UI.tabs(['Day','Week','All'],S.tab,'trade-tab')}
      <div class="row wrap">${input('search',query,'search','id="tradeSearch" placeholder="Search trades…" aria-label="Search trades"')}
      ${btn('Export CSV','export','download')}${btn('Import','import','upload')}</div></div>
      <div id="tradeResults" class="stack">${results()}</div></div>`;
  }
  function bind() {
    const search=$('#tradeSearch');
    if(search) search.oninput=()=>{query=search.value;page=0;$('#tradeResults').innerHTML=results();};
  }
  function showDay(key) {
    const rows=S.rows.filter(t=>t.date===key);
    const note=S.account.notes.find(n=>n.date===key&&n.folder==='Daily journal');
    dialog(day(key,{weekday:'long',month:'long',day:'numeric',year:'numeric'}),
      summary(rows)+`<div class="row wrap mt">${btn('Add trade','new','plus','primary',key)}
        ${btn(note?'Edit journal':'Add note','day-note','note','',key)}</div>
        ${note?`<p class="prose">${esc(note.body)}</p>`:''}
        ${list(rows)}`,null,'wide');
  }
  function detail(id) {
    const t=S.all.find(x=>x.id===id);
    const same=S.all.filter(x=>x.date===t.date);
    const row=same.map(x=>[x.id,`${x.symbol} · ${(x.dateOnly?'Time unavailable':x.start.slice(11,16))} · ${x.open?'Open':money(x.net)}`]);
    dialog(`${t.symbol} · ${day(t.date)}`,`<div class="row between wrap">
      ${select('Same day trades',row,id,'id="sameDay"')}
      <div class="row wrap">${btn(t.reviewed?'Reviewed':'Mark reviewed','review','check',t.reviewed?'selected':'',id)}
      ${t.dateOnly?'':btn('Replay','trade-replay','Backtesting','',id)}${btn(t.open?'Edit / Close':'Edit trade','edit','edit','primary',id)}</div></div>
      ${stats([['Net P&L',t.open?'Open':value(t.net)],['Side',UI.side(t.side)],['Avg entry',price(t.entry)],['Avg exit',price(t.exit)],
        ['Quantity',price(t.qty)],['Remaining',price(t.remaining)],['Gross realized',money(t.gross)],['Fees',money(t.fees)],['Risk',t.riskUSD?money(t.riskUSD):'—'],
        ['R-multiple',t.open?'—':value(t.r,'r')],['Stop',price(t.stop||null)],['Target',price(t.target||null)],
        ['Duration',t.open?'Open':t.dateOnly?'Unknown':number(t.minutes,1)+' min'],['Point value',price(t.multiplier)]])}
      ${t.dateOnly?'<p>Robinhood activity reports omit actual execution times; only the date is known.</p>':''}
      ${t.brokerKey?'<p>Broker-managed executions are read-only; strategy, notes, risk and review fields can be edited.</p>':''}
      ${t.brokerNet!=null?'<p>Net P&L uses the reported broker amount. Gross result is inferred from fees and swap.</p>':''}
      ${t.swap?`<p>Swap · ${money(t.swap)}</p>`:''}
      <h3 class="mt">Executions</h3>
      ${table(['Time','Fill','Price','Quantity'],t.fills.map(f=>`<tr><td>${esc(t.dateOnly?f.at.slice(0,10):f.at.replace('T',' '))}</td><td>${f.action==='In'?'Entry':'Exit'}</td><td>${price(f.price)}</td><td>${price(f.qty)}</td></tr>`))}
      <h3 class="mt">${esc(t.strategy||'Trade notes')} &nbsp; ${t.rating?tag(t.rating+' / 5'):''}</h3>
      <div class="row wrap mt">${t.tags.map(tag).join('')}${t.rules.map(x=>tag('✓ '+x)).join('')}</div>
      <p class="prose">${esc(t.notes||'No notes yet.')}</p>
      ${t.image?`<img class="attachment" src="${esc(t.image)}" alt="Trade screenshot">`:''}
      <footer>${btn('Delete','delete-trade','trash','danger',id)}<span class="spacer"></span>${btn('View day','day','Calendar','',t.date)}</footer>`,null,'wide');
    $('#sameDay').onchange=e=>detail(e.target.value);
  }
  function fillRow(f) {
    return `<div class="fill">${select('action',[['In','Entry'],['Out','Exit']],f.action)}
      ${input('at',f.at,'datetime-local','required step="1" aria-label="Execution time"')}
      ${num('qty',f.qty,'required min="0" placeholder="Qty" aria-label="Quantity"')}
      ${num('price',f.price,'required min="0" placeholder="Price" aria-label="Price"')}
      ${mini('x','Remove fill','remove-fill')}</div>`;
  }
  function edit(id='',key=M.today()) {
    const existing=S.all.find(t=>t.id===id);
    const t=existing||M.trade();
    const fills=existing?t.fills:[{action:'In',qty:1,price:'',at:key+'T09:30'},{action:'Out',qty:1,price:'',at:key+'T10:00'}];
    const strategies=S.account.strategies;
    const rules=name=>strategies.find(s=>s.name===name)?.rules||[];
    const ruleList=name=>rules(name).map(r=>check('rule',r,t.rules.includes(r),r)).join('');
    dialog(existing?'Edit trade':'Add trade',form(`<div class="row between wrap context"><small>${esc(S.account.name)} · USD</small>${!existing?btn('Import CSV','import','upload','compact'):''}</div>
      <div class="fields four">
        ${field('Symbol',input('symbol',t.symbol,'text','placeholder="NQ or QQQ" maxlength="48" required autofocus'))}
        ${field('Side',select('side',['Long','Short'],t.side))}
        ${field('Instrument',select('asset',M.assets,t.asset))}
        ${field('$ per point',num('multiplier',t.multiplier,'min="0.000000001" required'))}
      </div>
      <div class="row between mt"><h3>Executions ${UI.info('Use one time zone for your journal. Remove the exit row to log an open position.')}</h3>${btn('Add fill','add-fill','plus','compact')}</div>
      <div id="fills">${fills.map(fillRow).join('')}</div>
      <div class="row wrap context" id="preview"></div>
      <div class="fields four">
        ${field('Fees ($)',num('fees',t.fees))}
        ${field('Initial risk ($)',num('risk',t.risk||'','min="0" placeholder="From stop"'))}
        ${field('Stop price',num('stop',t.stop||''))}
        ${field('Target price',num('target',t.target||''))}
      </div>
      <details class="adjustments mt" ${t.brokerNet!=null||t.swap?'open':''}>
        <summary>Broker adjustments</summary>
        <div class="fields mt">${field('Swap ($)',num('swap',t.swap||0,''))}
        ${field('Broker net P&L override ($)',num('brokerNet',t.brokerNet??'','placeholder="From executions"'))}</div>
        <p>A broker net amount overrides the result from fills, fees and swap. Clear it to recalculate.</p>
      </details><div class="fields mt">
        ${field('Strategy',input('strategy',t.strategy,'text','list="playbooks" placeholder="Choose or create"')+`<datalist id="playbooks">${strategies.map(s=>`<option value="${esc(s.name)}">`).join('')}</datalist>`)}
        ${field('Tags',input('tags',t.tags.join(', '),'text','placeholder="Pullback, Early exit"'))}
        <div class="row wrap full" id="rules">${ruleList(t.strategy)}</div>
        ${field('Rating',select('rating',[[0,'Unrated'],1,2,3,4,5],t.rating))}${check('reviewed','Reviewed',t.reviewed)}
        ${field('Trade notes',area('notes',t.notes,3),'full') }
        ${UI.picture(t.image)}
      </div>`,'Save trade'),async fd=>{
        const record=read(fd);
        if(t.brokerKey)for(const key of ['symbol','side','asset','multiplier','fees','fills','swap','brokerNet','brokerKey','dateOnly'])record[key]=t[key];
        M.derive(record);
        record.image=await UI.attachment(fd,t.image);
        await App.commit((d,a)=>{
          if(existing) a.trades[a.trades.findIndex(x=>x.id===id)]=record;
          else a.trades.push(record);
          if(record.strategy&&!a.strategies.some(s=>s.name===record.strategy))
            a.strategies.push({id:M.id(),name:record.strategy,rules:[],desc:''});
        },`Trade saved to ${S.account.name}`);
      },'wide');
    function read(fd) {
      const record={...M.trade(),...(t.brokerKey?{brokerKey:t.brokerKey,dateOnly:t.dateOnly}:{}),id:t.id,side:fd.get('side')||t.side,asset:fd.get('asset')||t.asset,symbol:(fd.get('symbol')||t.symbol).trim().toUpperCase(),
        strategy:fd.get('strategy').trim(),tags:[...new Set(fd.get('tags').split(/[,|]/).map(x=>x.trim()).filter(Boolean))],
        reviewed:fd.has('reviewed'),rules:fd.getAll('rule'),notes:fd.get('notes')};
      for(const k of ['risk','fees','multiplier','stop','target','rating','swap']) record[k]=Number(fd.get(k));
      record.brokerNet=fd.get('brokerNet')===''?null:Number(fd.get('brokerNet'));
      record.fills=fd.getAll('action').map((action,i)=>({action,at:fd.getAll('at')[i],qty:Number(fd.getAll('qty')[i]),price:Number(fd.getAll('price')[i])}));
      if(t.brokerKey)for(const key of ['symbol','side','asset','multiplier','fees','fills','swap','brokerNet','brokerKey','dateOnly'])record[key]=t[key];
      return record;
    }
    const editor=$('#editor'),el=editor.elements;
    if(t.brokerKey){
      for(const control of editor.querySelectorAll('[name="symbol"],[name="side"],[name="asset"],[name="multiplier"],[name="fees"],[name="action"],[name="at"],[name="qty"],[name="price"],[name="swap"],[name="brokerNet"],[data-action="add-fill"],[data-action="remove-fill"]')){control.disabled=true;}
      editor.insertAdjacentHTML('afterbegin','<p>Broker execution fields are locked. Edit notes, strategy, risk and review information below.</p>');
    }
    editor.oninput=e=>{
      if(e.target===el.symbol) {
        const spec=M.instrument(el.symbol.value.trim());
        el.asset.value=spec.asset;
        el.multiplier.value=spec.multiplier;
      }
      if(e.target===el.asset) el.multiplier.value=el.asset.value==='Option'?100:el.asset.value==='Futures'?M.instrument(el.symbol.value.trim()).multiplier:1;
      if(e.target===el.strategy) $('#rules').innerHTML=ruleList(el.strategy.value);
      try {
        if($$('input[name="price"]').some(x=>!x.value)) throw Error('Remove the exit row to leave this trade open.');
        const p=M.derive(read(new FormData(editor)));
        $('#preview').innerHTML=p.open?`Open position · ${price(p.remaining)} remaining`:`Net P&L ${value(p.net)} <span>Risk ${money(p.riskUSD)}</span> ${value(p.r,'r')}`;
      } catch(err) {$('#preview').textContent=err.message;}
    };
    editor.dispatchEvent(new Event('input'));
  }

  function importDialog() {
    const accounts=S.data.accounts.filter(a=>!a.brokerSource);
    dialog('Import trades',form(`<div class="stack">
      <div class="row wrap">${btn('Robinhood CSV','robinhood-csv','upload')}${btn('IBKR Flex CSV','ibkr-csv','upload')}${Store.shared?btn('IBKR sync','ibkr-sync','reset'):''}</div>
      ${field('Destination account',select('destination',accounts.map(a=>[a.id,a.name]),(S.account.demo||S.account.brokerSource)?(accounts.find(a=>!a.demo)?.id||accounts[0]?.id):S.account.id))}
      ${field('Trade CSV',input('csv','','file','accept=".csv,.txt,.tsv" required'))}
      <p>Use the journal format or a generic TradeZella execution or trade history CSV. Execution files should start flat and include the full position history in a single file.</p>
      ${field('Trade history only · broker P&L',select('convention',[['gross','Gross · subtract fees and add swap'],['net','Net · already includes costs'],['calculate','Recalculate from fills']]))}
      <div class="row wrap">${btn('Trade template','template-csv','download') }${btn('Execution template','template-execs','download')}</div></div>`,'Review trades'),async fd=>{
      const dest=accounts.find(x=>x.id===fd.get('destination'));
      if(!dest)throw Error('Create a manual account first, or use a broker-specific import.');
      const {valid,errors,duplicates,fills,history}=CSV.trades(await fd.get('csv').text(),dest.trades,fd.get('convention'));
      dialog('Review import',form(`<p>Destination · <b>${esc(dest.name)}</b></p>
        ${fills?'<p>Executions were grouped from flat to flat. Unmatched fills create open trades.</p>':''}
        ${history?`<p>Trade history · ${valid.filter(t=>t.brokerNet!=null).length} new records use reported broker P&L.</p>`:''}
        ${stats([['New trades',valid.length],['Possible duplicates',duplicates.length],['Invalid',errors.length]])}
        ${errors.length?`<div class="notice">${errors.slice(0,8).map(esc).join('<br>')}</div>`:''}
        ${duplicates.length?check('include','Include possible duplicates with identical executions'):''}
        ${list(valid.slice(0,8).map(M.derive))}<p>Preview shows up to eight new trades. Invalid records will be skipped.</p>`,'Import trades',btn('Back','import')),async fd2=>{
          const records=valid.concat(fd2.has('include')?duplicates:[]);
          if(!records.length) throw Error('No records selected for import.');
          await App.commit(d=>{
            const a=d.accounts.find(x=>x.id===dest.id);
            a.trades.push(...records);
            for(const t of records) if(t.strategy&&!a.strategies.some(p=>p.name===t.strategy))
              a.strategies.push({id:M.id(),name:t.strategy,desc:'',rules:[]});
            d.active=a.id;
          },`Imported ${records.length} trades`);
          S.filters={};query='';page=0;S.month=M.month(S.all[0].date);App.render();
        },'wide');
    });
  }
  function action(a,id,el) {
    switch(a) {
      case 'day':return showDay(id);
      case 'new':return edit('',id||M.today());
      case 'edit':return edit(id);
      case 'detail':return detail(id);
      case 'review':return App.commit((d,acc)=>{
        const t=acc.trades.find(x=>x.id===id);t.reviewed=!t.reviewed;
      },'Review updated').then(()=>detail(id));
      case 'delete-trade':if(S.all.find(t=>t.id===id)?.brokerKey)throw Error('Broker-managed trades are rebuilt from the execution ledger.');return App.remove('trades',id,'Delete this trade and its notes?');
      case 'add-fill':{
        const last=$$('.fill').at(-1);
        $('#fills').insertAdjacentHTML('beforeend',fillRow({action:'Out',qty:last?.querySelector('[name="qty"]').value||1,
          price:'',at:last?.querySelector('[name="at"]').value||M.today()+'T10:00'}));
        $('#editor').dispatchEvent(new Event('input'));return;
      }
      case 'remove-fill':el.closest('.fill').remove();$('#editor').dispatchEvent(new Event('input'));return;
      case 'trade-tab':S.tab=id;page=0;break;
      case 'paginate':page=Math.max(0,page+Number(id));break;
      case 'sort':order=sortKey===id?-order:1;sortKey=id;page=0;break;
      case 'import':return importDialog();
      case 'template-csv':return UI.download('trades-template.csv',CSV.sample);
      case 'template-execs':return UI.download('executions-template.csv',Executions.sample);
      case 'export':return UI.download('trades-'+M.today()+'.csv',CSV.exportTrades(S.page==='Trades'?matching():S.all));
      default:return false;
    }
    App.render();
  }
  return {render,bind,action,list,summary,reset(){query='';page=0;}};
})();
