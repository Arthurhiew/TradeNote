'use strict';
const App = (() => {
  const {$,$$,esc,btn,mini,icon,field,select,input,num,form,dialog,close,toast,download}=UI;
  const pages={Dashboard:Dash.render,Trades:Trades.render,Notebook:Journal.notebook,Reports:Journal.reportsView,
    Strategies:Journal.strategies,Backtesting:Lab.render,Progress:Journal.progress,Settings:settings};
  const labels={Progress:'Progress tracker',Backtesting:'Backtesting',Settings:'Settings'};
  let saving=false;
  function sidebar() {
    const nav=name=>`<button class="nav-item ${S.page===name?'active':''}" title="${labels[name]||name}" data-action="nav" data-id="${name}" ${S.page===name?'aria-current="page"':''}>${icon(name==='Settings'?'settings':name,19)}<span>${labels[name]||name}</span></button>`;
    return `<div class="brand"><button type="button" data-action="nav" data-id="Dashboard" aria-label="Home">
      <svg viewBox="0 0 34 34" width="31" height="31" aria-hidden="true"><path d="M2 5h29L11 25H2L16 11H2z" fill="#aea0ff"/><path d="M32 29H5L25 9h8L19 23h13z" fill="#fff"/></svg>
      <strong>Trade<span>Zella</span></strong></button>${mini('panel','Collapse or expand','collapse')}</div>
      <button class="add" data-action="new" title="Add trade">${icon('plus',20)}<span>Add trade</span></button>
      <nav>${['Dashboard','Trades','Notebook','Reports','Strategies'].map(nav).join('')}
        <hr>${nav('Backtesting')}${nav('Progress')}</nav>
      <div class="sidebottom"><button class="nav-item" title="Import trades" data-action="import">${icon('upload')}<span>Import trades</span></button>
      ${nav('Settings')}<hr>
      <button class="profile" data-action="accounts" title="Trading accounts"><b>${esc(S.account.name.slice(0,1).toUpperCase())}</b>
      <span>${esc(S.account.name)}<small>${S.account.demo?'Sample data':'Personal workspace'}</small></span>${icon('down',15)}</button></div>`;
  }
  function header() {
    const f=S.filters;
    const filters=Object.keys(f).filter(k=>!['from','to'].includes(k)&&f[k]);
    const range=(f.from||f.to)?(f.from?UI.day(f.from,{month:'short',day:'numeric'}):'Start')+' – '+(f.to?UI.day(f.to,{month:'short',day:'numeric'}):'Today'):'Date range';
    const filterable=!['Backtesting','Settings'].includes(S.page);
    return `<div class="row page-title"><button class="mini mobile" data-action="menu" aria-label="Open navigation">${icon('menu',21)}</button>
      <h1>${labels[S.page]||S.page}</h1>
      ${S.page==='Dashboard'?mini('settings','Edit dashboard widgets','widgets'):''}</div>
      <div class="row toolbar">
      ${S.page==='Dashboard'?select('Display unit',[['net','$ USD'],['r','R'],['points','Points']],S.mode,'id="unit"'):''}
      ${filterable?btn('Filters'+(filters.length?' · '+filters.length:''),'filters','filter',filters.length?'selected':'')+
        btn(range,'range','Calendar',f.from||f.to?'selected':''):''}
      ${btn(S.account.name,'accounts','account','account-btn')}
      ${mini(S.data.theme==='dark'?'sun':'moon','Switch color theme','theme')}</div>`;
  }
  function render() {
    document.documentElement.dataset.theme=S.data.theme;
    document.title=(labels[S.page]||S.page)+' · Trade Journal';
    $('#shell').classList.toggle('collapsed',S.data.collapsed);
    $('#sidebar').innerHTML=sidebar();
    $('#topbar').innerHTML=header();
    if($('#unit')) $('#unit').onchange=e=>{S.mode=e.target.value;render();};
    const chips=Object.entries(S.filters).filter(([,v])=>v);
    const applied=chips.length&&!['Backtesting','Settings'].includes(S.page)
      ?`<div class="chips row wrap">${chips.map(([k,v])=>btn(k+' · '+v,'unfilter','x','compact selected',k)).join('')}${btn('Clear all','clear','','link')}</div>`:'';
    $('#main').innerHTML=applied+pages[S.page]();
    $('#tip').hidden=true;
    Trades.bind();Journal.bind();Lab.bind();
  }
  function navigate(page) {
    if(!Object.hasOwn(pages,page))return;
    Lab.stop();
    document.body.classList.remove('showmenu');
    S.page=page;close();render();
    window.scrollTo(0,0);
  }
  function resetAccount() {
    Lab.reset();Trades.reset();Journal.reset();
    S.mode='net';S.filters={};S.tab='All';
    S.month=M.month(S.all[0]?.date||M.today());
  }
  async function commit(edit,message='') {
    if(saving)throw Error('A save is in progress. Try again in a moment.');
    saving=true;
    try {
      const draft=structuredClone(S.data);
      const old=draft.active;
      edit(draft,draft.accounts.find(x=>x.id===draft.active));
      await Store.save(draft);
      S.data=draft;S.refresh();
      if(old!==draft.active)resetAccount();
      if(UI.modal.open)close();
      render();
      if(message)toast(message);
    } finally {saving=false;}
  }
  function remove(collection,id,msg) {
    dialog('Confirm deletion',form(`<p>${esc(msg)}</p>`,'Delete'),()=>commit((d,a)=>{
      a[collection]=a[collection].filter(x=>x.id!==id);
    },'Deleted'));
  }
  function accounts() {
    dialog('Trading accounts',`<div class="stack">${S.data.accounts.map(a=>`<div class="row between accountline">
      <button data-action="switch" data-id="${a.id}" class="accountchoice"><b>${esc(a.name)} ${a.id===S.data.active?icon('check',17):''}</b>
      <small>${a.demo?'Sample data · ':''}${a.trades.length} trades · ${UI.money(a.balance)} starting balance</small></button>
      ${mini('edit','Edit account','account-edit',a.id)}</div>`).join('')}
      <div>${btn('Add account','account-edit','plus','primary')}</div></div>`);
  }
  function editAccount(id) {
    const target=S.data.accounts.find(x=>x.id===id);
    dialog(target?'Edit account':'Add account',form(`<div class="stack">
      ${field('Account name',input('name',target?.name,'text','required maxlength="42" autofocus'))}
      ${field('Starting balance (USD)',num('balance',target?.balance||0,'required min="0"'))}
      ${target?.demo?'<p>This is the sample account. Use a separate account for personal trades.</p>':''}</div>`,
      target?'Save changes':'Create account',target&&S.data.accounts.length>1?btn('Delete','account-delete','trash','danger',id):''),fd=>{
        const name=fd.get('name').trim(),balance=Number(fd.get('balance'));
        if(!name||S.data.accounts.some(a=>a.name.toLowerCase()===name.toLowerCase()&&a.id!==id)) throw Error('Enter a unique account name.');
        return commit(d=>{
          if(target) Object.assign(d.accounts.find(a=>a.id===id),{name,balance});
          else {const a=M.account(name,balance);d.accounts.push(a);d.active=a.id;}
        },'Account saved');
      });
  }
  function deleteAccount(id) {
    const account=S.data.accounts.find(a=>a.id===id);
    dialog('Delete account',form(`<p>This permanently removes all trades, notes and practice sessions in this account. Type <b>${esc(account.name)}</b> to confirm.</p>${field('Account name',input('confirm','','text','required'))}`,'Delete account',btn('Back up first','backup','download')),fd=>{
      if(fd.get('confirm')!==account.name)throw Error('The name does not match.');
      return commit(d=>{
        d.accounts=d.accounts.filter(a=>a.id!==id);
        if(d.active===id)d.active=d.accounts[0].id;
      },'Account removed');
    });
  }
  function filters() {
    const distinct=key=>[...new Set(S.all.flatMap(t=>t[key]).filter(Boolean))].sort();
    const sets={symbol:distinct('symbol'),asset:distinct('asset'),side:['Long','Short'],result:['Win','Loss','Flat','Open'],
      strategy:distinct('strategy'),tag:distinct('tags'),review:['Reviewed','Unreviewed']};
    dialog('Filter trades',form(`<div class="fields">${Object.entries(sets).map(([k,opts])=>
      field(k[0].toUpperCase()+k.slice(1),select(k,[['','All'],...opts],S.filters[k]))).join('')}</div>
      ${S.page==='Notebook'?'<p>Trade filters apply to trade notes. Date filters also apply to standalone notes.</p>':''}`,'Apply filters',btn('Reset','clear')),fd=>{
      Object.assign(S.filters,Object.fromEntries(fd));close();render();
    });
  }
  function range() {
    dialog('Date range',form(`<div class="row wrap">${['Today','This week','This month','Last 30 days','This year','All time'].map(l=>btn(l,'preset','','compact',l)).join('')}</div>
      <div class="fields mt">${field('From',input('from',S.filters.from,'date'))}${field('Through',input('to',S.filters.to,'date'))}</div>`,'Apply dates'),fd=>{
        const from=fd.get('from'),to=fd.get('to');
        if(from&&to&&from>to)throw Error('The end date must follow the start date.');
        Object.assign(S.filters,{from,to});S.month=M.month(to||from||M.today());close();render();
      });
  }
  function preset(name) {
    const d=M.today();
    $('[name="from"]').value=({'Today':d,'This week':M.week(d),'This month':M.month(d),'Last 30 days':M.shift(d,-29),
      'This year':d.slice(0,4)+'-01-01','All time':''})[name];
    $('[name="to"]').value=name==='All time'?'':d;
  }
  function settings() {
    const group=(label,text,buttons)=>`<section class="card settings"><h3>${label}</h3><p>${text}</p><div class="row wrap">${buttons}</div></section>`;
    return `<div class="grid2">
      ${group('Accounts',`${esc(S.account.name)} · ${S.all.length} trades. Each account keeps its own notes, strategies and practice sessions.`,btn('Manage accounts','accounts','account')+btn('New account','account-edit','plus'))}
      ${group('Appearance','Choose a theme and the dashboard widgets you use most.',btn('Switch theme','theme','moon')+btn('Dashboard widgets','widgets','settings'))}
      ${group('Trade files','Export all trades in the active account or import a CSV. Screenshot files are included in full backups only.',btn('Import CSV','import','upload')+btn('Export CSV','export','download'))}
      ${group('Broker connections','Robinhood activity CSV and IBKR Flex execution import. Scheduled sync is available on Docker with configured authorized report providers.',btn('Robinhood CSV','robinhood-csv','upload')+btn('IBKR CSV','ibkr-csv','upload')+(Store.shared?btn('IBKR sync','ibkr-sync','reset')+btn('Robinhood sync','rh-sync','reset'):''))}
      ${group('Backup & restore',Store.shared?'Your journal is stored on the server and shared across connected devices. Reload to see recent edits. Export backups regularly. Restore replaces all accounts.':'Data is stored in this browser on this device. Export a full backup before changing browser, moving the app or clearing site data. Restore replaces all accounts.',btn('Full backup','backup','download','primary')+btn('Restore','restore','reset'))}
      ${group('Calculations','This journal uses USD and the dates you enter. Check the contract multiplier and fee total for each trade. Closed trades contribute to realized performance on their exit date.',btn('Score details','score','info'))}
      ${group('Trade Journal · 1.2','An independent personal journal. The demo account contains illustrative trades. Replay uses local candle files and simulated orders.',btn('Open notebook','nav','Notebook','','Notebook'))}
    </div>`;
  }
  function brokerImport(provider) {
    const robin=provider==='robinhood';
    dialog(robin?'Import Robinhood activity':'Import IBKR Flex executions',form(`<div class="stack">
      ${field('Broker CSV',input('csv','','file','accept=".csv,.txt" required'))}
      ${robin?field('Order of rows within the report',select('order',[['newest','Newest first (reverse the report)'],['oldest','Oldest first']])):''}
      <p>${robin?'Use completed trading days from a single Robinhood brokerage account. Activity reports have dates, not actual intraday times.':'Use a USD Activity Flex Query with execution-level detail, including contract ID and commission. Blank open/close indicators are inferred from positions.'}</p>
      <p>Start with the full history from a flat position, then import overlapping reports. A dedicated broker account is created automatically.</p>
      ${UI.check('confirm','I have included the opening history and checked the report order.')}</div>`,'Review import'),async fd=>{
      if(!fd.has('confirm'))throw Error('Confirm the opening history before continuing.');
      const file=fd.get('csv');if(file.size>16*1024*1024)throw Error('Use a report smaller than 16 MB.');
      const text=await file.text(),parsed=robin?Brokers.robinhood(text,fd.get('order')):Brokers.ibkr(text);
      const preview=structuredClone(S.data),result=Brokers.apply(preview,parsed.rows);
      const trades=preview.accounts.filter(a=>result.accounts.includes(a.id)).flatMap(a=>a.trades);
      dialog('Review broker import',form(`<div class="stack">
        ${UI.stats([['New executions',result.added],['Duplicates',result.duplicate],['Cash rows skipped',parsed.skipped],['Resulting trades',trades.length]])}
        ${parsed.warnings.length?'<p>Skipped cash transaction types: '+esc(parsed.warnings.join(', '))+'</p>':''}
        ${robin?'<p>Times are unavailable and are excluded from time-of-day and duration reports. Confirm the chronological row order before importing.</p>':''}
        ${!robin?'<p>Blank indicators: '+parsed.rows.filter(r=>!r.intent).length+'. Opening history must be complete; inferred trades and FIFO P&amp;L may differ.</p>':''}
        <p>Existing broker records are rebuilt from the combined execution history; notes and review metadata are retained.</p>
        ${UI.table(['Contract','Side','Status','Net P&L'],trades.slice(-10).map(t=>{const r=M.derive(t);return `<tr><td>${esc(t.symbol)}</td><td>${esc(t.side)}</td><td>${r.open?'Open':'Closed'}</td><td>${r.open?'—':UI.money(r.net)}</td></tr>`}))}
        <p>Showing up to 10 resulting trades. Import only after checking the results against your statement.</p></div>`,'Confirm import'),async()=>{
        if(!result.added)throw Error('All executions are already imported.');
        await commit(d=>{const r=Brokers.apply(d,parsed.rows);d.active=r.accounts[0]||d.active;},'Imported '+result.added+' broker executions');
        navigate('Trades');
      },'wide');
    },'wide');
  }
  async function brokerSync(run=false,provider='ibkr') {
    if(!Store.shared)throw Error('IBKR auto-sync requires the Docker server.');
    const res=await fetch('/api/'+provider+'-sync',{method:run?'POST':'GET',credentials:'same-origin',cache:'no-store'});
    const state=await res.json();
    if(!res.ok)throw Error(state.error||'Sync unavailable.');
    const last=state.last;
    dialog((provider==='ibkr'?'IBKR':'Robinhood')+' synchronization',`<div class="stack">
      <p>${state.configured?'Report credentials configured on the server.':provider==='ibkr'?'Set IBKR_FLEX_TOKEN and IBKR_FLEX_QUERY_ID in your Pi .env file.':'Requires an authorized HTTPS CSV report provider. No direct Robinhood API is bundled.'}</p>
      <p>Scheduled sync (${state.hours||24}h): ${state.automatic?'Enabled':'Disabled'} · ${state.busy?'Sync in progress':'Idle'}</p>
      ${last?`<p>Last attempt: ${esc(new Date(last.at).toLocaleString())} · ${last.ok?esc(last.added+' new, '+last.duplicate+' duplicates'):esc(last.message)}</p>`: '<p>No sync recorded yet.</p>'}
      <p>After a completed sync, reload to open the latest shared journal. The importer never places orders.</p>
      <div class="row wrap">${state.configured&&!state.busy?btn('Sync now',provider==='ibkr'?'ibkr-sync-now':'rh-sync-now','reset','primary'):''}${btn('Refresh status',provider==='ibkr'?'ibkr-sync':'rh-sync','reset')}${btn('Reload journal','reload-journal','reset')}</div>
    </div>`,null);
  }
  function restore() {
    dialog('Restore a full backup',form(`<div class="stack">${field('Backup JSON',input('backupFile','','file','accept=".json" required'))}
      <p>All accounts and sessions in this workspace will be replaced. Export a backup of your current data before continuing.</p>
      ${UI.check('confirm','Replace all journal data')}</div>`,'Restore backup',btn('Download current backup','backup','download')),async fd=>{
        if(!fd.has('confirm'))throw Error('Confirm replacement to continue.');
        const data=Store.restore(await fd.get('backupFile').text());
        await commit(d=>Object.assign(d,data),'Backup restored');
        resetAccount();navigate('Dashboard');
      });
  }
  async function dispatch(el) {
    const a=el.dataset.action,id=el.dataset.id||'';
    if(!S.ready)return;
    if(S.page==='Backtesting'&&!['play','step','order','flatten'].includes(a)) Lab.stop();
    if(!['menu','collapse'].includes(a))document.body.classList.remove('showmenu');
    switch(a) {
      case 'nav':return navigate(id);
      case 'robinhood-csv':return brokerImport('robinhood');
      case 'ibkr-csv':return brokerImport('ibkr');
      case 'rh-sync':return brokerSync(false,'robinhood');
      case 'rh-sync-now':return brokerSync(true,'robinhood');
      case 'ibkr-sync':return brokerSync();
      case 'ibkr-sync-now':return brokerSync(true);
      case 'reload-journal':return location.reload();
      case 'menu':return document.body.classList.toggle('showmenu');
      case 'collapse':if(innerWidth<=900)return document.body.classList.remove('showmenu');return commit(d=>d.collapsed=!d.collapsed);
      case 'theme':return commit(d=>d.theme=d.theme==='dark'?'light':'dark');
      case 'close':close();if(S.page==='Backtesting')render();return;
      case 'accounts':return accounts();
      case 'account-edit':return editAccount(id);
      case 'account-delete':return deleteAccount(id);
      case 'switch':return commit(d=>d.active=id,'Account selected');
      case 'backup':return download('Trade-Journal-'+M.today()+'.backup.json',JSON.stringify(S.data),'application/json');
      case 'restore':return restore();
      case 'filters':return filters();
      case 'range':return range();
      case 'preset':return preset(id);
      case 'clear':S.filters={};close();return render();
      case 'unfilter':delete S.filters[id];return render();
    }
    for(const mod of [Trades,Dash,Journal,Lab]) {
      const handled=mod.action(a,id,el);
      if(handled!==false)return handled;
    }
  }
  document.addEventListener('click',e=>{
    if(e.target===UI.modal) {
      const r=UI.modal.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
    }
    const el=e.target.closest('[data-action]');
    if(el)dispatch(el).catch(UI.error);
  });
  UI.modal.addEventListener('cancel',()=>{
    if(S.ready&&S.page==='Backtesting')render();
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')document.body.classList.remove('showmenu');
    if(e.key==='Enter'&&e.target.matches('tr[data-action]'))e.target.click();
    if(e.key.toLowerCase()==='n'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!UI.modal.open&&
      !e.target.closest('input,select,textarea,button')&&S.ready) {
      e.preventDefault();Lab.stop();Trades.action('new','');
    }
  });
  function tip(e) {
    const target=e.target.closest('[data-tip]'),box=$('#tip');
    if(!target||UI.modal.open){box.hidden=true;return;}
    box.textContent=target.dataset.tip;
    box.hidden=false;
    const r=target.getBoundingClientRect(),x=e.clientX||r.left,y=e.clientY||r.top;
    box.style.left=Math.max(6,Math.min(innerWidth-box.offsetWidth-8,x+12))+'px';
    box.style.top=Math.max(6,Math.min(innerHeight-box.offsetHeight-8,y+16))+'px';
  }
  document.addEventListener('pointermove',tip);
  document.addEventListener('focusin',tip);
  document.addEventListener('pointerout',()=>$('#tip').hidden=true);
  document.addEventListener('focusout',()=>$('#tip').hidden=true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.ready&&S.page==='Backtesting'){Lab.stop();render();}});
  async function init() {
    try {S.data=await Store.open();}
    catch(e) {
      if(Store.shared){$('#main').textContent='Unable to open the shared journal. Reload after checking your connection.';UI.error(e);return;}
      S.data=Store.initial();
      UI.error(Error('Browser storage is unavailable. Changes last only in this tab. Export a backup in Settings before leaving.'));
    }
    S.refresh();S.ready=true;render();
  }
  return {render,commit,remove,navigate,init};
})();
App.init().catch(UI.error);
