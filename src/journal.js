'use strict';
const Journal = (() => {
  const {$,esc,btn,mini,title,field,input,num,select,area,form,dialog,money,number,pct,day,tag,
    value,stats,table,empty}=UI;
  let folder='All notes',search='',report='Strategy';
  const folders=['Daily journal','Trading plans','Weekly reviews','General'];
  const templates=[
    {name:'Pre-market plan',body:'Market context\n\nKey levels\n\nSetups to watch\n\nRisk limit\n\n'},
    {name:'Daily review',body:'What went well?\n\nWhat broke my rules?\n\nOne adjustment for tomorrow\n\n'},
    {name:'Weekly review',body:'Best execution\n\nCommon mistakes\n\nNext week’s focus\n\n'}
  ];
  const lines=s=>[...new Set(s.split('\n').map(x=>x.trim()).filter(Boolean))];
  function upsert(collection,item,msg) {
    return App.commit((d,a)=>{
      const rows=a[collection],i=rows.findIndex(x=>x.id===item.id);
      if(i<0) rows.unshift(item); else rows[i]=item;
    },msg);
  }
  function notesGrid() {
    const notes=S.account.notes.map(n=>({...n,action:'note'}));
    for(const t of S.rows.filter(t=>t.notes||t.image))
      notes.push({id:t.id,date:t.date,title:t.symbol+' · '+t.side,body:t.notes,folder:'Trade notes',image:t.image,action:'detail'});
    const shown=notes.filter(n=>(folder==='All notes'||folder===n.folder)&&
      (!S.filters.from||n.date>=S.filters.from)&&(!S.filters.to||n.date<=S.filters.to)&&
      [n.body,n.title,n.date].join(' ').toLowerCase().includes(search.toLowerCase()))
      .sort((a,b)=>b.date.localeCompare(a.date));
    if(!shown.length) return empty('No notes here yet.',btn('Write a note','note','plus','primary'));
    return shown.map(n=>`<button class="card notecard" data-action="${n.action}" data-id="${n.id}">
      <div class="row between">${tag(n.folder)}<small>${day(n.date)}</small></div><h3>${esc(n.title)}</h3>
      <p>${esc(n.body||'Screenshot')}</p>${n.image?`<img src="${esc(n.image)}" alt="Attached chart">`:''}</button>`).join('');
  }
  function notebook() {
    return `<div class="stack"><div class="row between wrap"><div class="row wrap">
      ${select('Folder',['All notes',...folders,'Trade notes'],folder,'id="folder"')}
      ${input('q',search,'search','id="searchNotes" placeholder="Search notes…" aria-label="Search notes"')}</div>
      <div class="row wrap">${btn('Templates','templates','Notebook')}${btn('New note','note','plus','primary')}</div></div>
      <div class="tiles" id="notesGrid">${notesGrid()}</div></div>`;
  }
  function note(id,key) {
    const n=S.account.notes.find(x=>id?x.id===id:key&&x.date===key&&x.folder==='Daily journal');
    const current=n||{id:M.id(),title:key?'Daily review':'',body:'',folder:key?'Daily journal':'General',date:key||M.today(),image:''};
    const options=[...templates,...S.account.templates];
    dialog(n?'Edit note':'New note',form(`<div class="fields">
      ${field('Note title',input('title',current.title,'text','required maxlength="120" autofocus'),'full')}
      ${field('Date',input('date',current.date,'date','required'))}${field('Folder',select('folder',folders,current.folder))}
      <div class="full" id="sessionStats">${Trades.summary(S.all.filter(t=>t.date===current.date))}</div>
      <div class="full">${select('template',[['','Insert template…'],...options.map((t,i)=>[i,t.name])],'','id="insertTemplate"')}</div>
      ${field('Notes',area('body',current.body,10),'full') }${UI.picture(current.image)}</div>`,'Save note',n?btn('Delete','delete-note','trash','danger',n.id):''),async fd=>{
        const record={id:current.id,title:fd.get('title').trim(),date:fd.get('date'),folder:fd.get('folder'),
          body:fd.get('body'),image:await UI.attachment(fd,current.image)};
        if(!record.title) throw Error('Give your note a title.');
        if(record.folder==='Daily journal'&&S.account.notes.some(x=>x.id!==record.id&&x.date===record.date&&x.folder===record.folder))
          throw Error('There is already a daily journal for this date. Edit it or choose another folder.');
        folder='All notes';search='';
        await upsert('notes',record,'Note saved');
      },'wide');
    $('#insertTemplate').onchange=e=>{
      if(e.target.value==='')return;
      const body=$('[name="body"]');
      body.value+=(body.value?'\n\n':'')+options[+e.target.value].body;e.target.value='';
    };
    $('[name="date"]').onchange=e=>$('#sessionStats').innerHTML=Trades.summary(S.all.filter(t=>t.date===e.target.value));
  }
  function templateDialog() {
    dialog('Note templates',form(`<div class="stack"><p>Built in · ${templates.map(t=>t.name).join(', ')}</p>
      ${S.account.templates.map(t=>`<div class="row between">${esc(t.name)}${mini('trash','Delete template','delete-template',t.id)}</div>`).join('')}
      ${field('New template',input('name','','text','required maxlength="100"'))}
      ${field('Text',area('body','',6,'required'))}</div>`,'Create template'),fd=>upsert('templates',{id:M.id(),name:fd.get('name'),body:fd.get('body')},'Template saved'));
  }
  function strategies() {
    const all=S.account.strategies;
    return `<div class="stack"><div class="row between"><h2>Playbooks</h2>${btn('New strategy','strategy','plus','primary')}</div>
    <div class="tiles">${all.map(p=>{
      const rows=S.rows.filter(t=>t.strategy===p.name);
      const m=M.stats(rows),followed=rows.filter(t=>p.rules.every(r=>t.rules.includes(r))).length;
      return `<article class="card playbook"><div class="row between"><h3>${esc(p.name)}</h3>${mini('edit','Edit playbook','strategy',p.id)}</div>
        <p>${esc(p.desc)}</p>${stats([['Net P&L',value(m.total)],['Trades',m.n],['Win rate',m.n?pct(m.win):'—']])}
        <ul>${p.rules.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>
        ${p.rules.length?`<small>All rules met on ${followed} of ${rows.length} trades</small><div class="track"><i style="width:${100*followed/(rows.length||1)}%"></i></div>`:''}
        <div class="mt">${btn('View trades','by-strategy','Trades','compact',p.id)}</div></article>`;
    }).join('')||empty('Build your first playbook and link it to new trades.')}</div></div>`;
  }
  function strategy(id) {
    const p=S.account.strategies.find(x=>x.id===id);
    dialog(p?'Edit strategy':'New strategy',form(`<div class="stack">
      ${field('Name',input('name',p?.name,'text','required maxlength="100"'))}
      ${field('Setup description',area('desc',p?.desc,3))}
      ${field('Checklist · one rule per line',area('rules',p?.rules.join('\n'),6))}</div>`,'Save strategy',
      p?btn('Delete','delete-strategy','trash','danger',id):''),fd=>{
        const name=fd.get('name').trim(),rules=lines(fd.get('rules'));
        if(!name||S.account.strategies.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase())) throw Error('Choose a unique strategy name.');
        return App.commit((d,a)=>{
          const item={id:id||M.id(),name,desc:fd.get('desc'),rules};
          if(p) {
            a.strategies[a.strategies.findIndex(x=>x.id===id)]=item;
            for(const t of a.trades) if(t.strategy===p.name) {t.strategy=name;t.rules=t.rules.filter(r=>rules.includes(r));}
          } else a.strategies.push(item);
        },'Strategy saved');
      });
  }
  const reports={
    Strategy:t=>t.strategy||'Unassigned',Symbol:t=>t.symbol,Side:t=>t.side,
    'Day of week':t=>day(t.start.slice(0,10),{weekday:'long'}),'Entry hour':t=>t.dateOnly?'Unknown':t.start.slice(11,13)+':00',
    Duration:t=>t.dateOnly?'Unknown':t.minutes<5?'< 5 min':t.minutes<15?'5–15 min':t.minutes<60?'15–60 min':t.minutes<240?'1–4 h':'4 h or longer',
    Instrument:t=>t.asset,Rating:t=>t.rating?t.rating+' / 5':'Unrated',Tags:t=>t.tag,
    Month:t=>t.date.slice(0,7)
  };
  function reportRows(rows) {
    const dataset=report==='Tags'?rows.flatMap(t=>(t.tags.length?t.tags:['Untagged']).map(tag=>({...t,tag}))):rows;
    return [...M.group(dataset,reports[report])].map(([k,a])=>[k,M.stats(a)]).sort((a,b)=>b[1].total-a[1].total);
  }
  function reportsView() {
    const rows=S.rows.filter(t=>!t.open),m=M.stats(rows),parts=reportRows(rows);
    const scale=Math.max(1,...parts.map(([,p])=>Math.abs(p.total)));
    return `<div class="stack">${Dash.metrics(rows)}
      <section class="card">${title('Performance summary','Results use close dates. Drawdown uses end-of-day results.')}
      ${stats([['Expectancy',value(m.expect)],['Avg win',value(m.aw)],['Avg loss',value(-m.al)],['Total fees',money(m.fees)],
        ['Max drawdown',value(-m.dd)],['Average R',rows.some(t=>t.r!=null)?value(m.avgR,'r'):'—'],['Breakeven',m.flat],
        ['Avg hold',rows.some(t=>!t.dateOnly)?number(M.mean(rows.filter(t=>!t.dateOnly).map(t=>t.minutes)),1)+' min':'—']])}</section>
      <section class="card"><div class="row between wrap"><h3>Breakdown</h3><div class="row">
      ${select('Report',Object.keys(reports),report,'id="report"') }${btn('Export','report-export','download')}</div></div>
      ${report==='Tags'?'<p>Each tag receives the full trade result. Overlapping tags can count a trade more than once.</p>':''}
      ${table([report,'Trades','Win %','Net P&L','Profit factor','Expectancy','Avg win','Avg loss','Max drawdown'],
        parts.map(([name,m])=>`<tr><td><b>${esc(name)}</b></td><td>${m.n}</td><td>${pct(m.win)}</td>
          <td>${value(m.total)}<div class="track tiny"><i style="width:${100*Math.abs(m.total)/scale}%;background:var(--${m.total>=0?'green':'red'})"></i></div></td>
          <td>${number(m.pf)}</td><td>${value(m.expect)}</td><td>${money(m.aw)}</td><td>${money(-m.al)}</td><td>${money(-m.dd)}</td></tr>`))}</section>
      <div class="grid2"><div class="card chart">${title('Daily net cumulative P&L') }${Dash.chart(rows)}</div>
      <div class="card chart">${title('Drawdown') }${Dash.chart(rows,'drawdown')}</div></div></div>`;
  }
  const metrics={count:'Maximum trades',loss:'Maximum net loss ($)',risk:'Maximum risk per trade ($)',review:'Minimum reviewed (%)'};
  function progress() {
    const goals=S.account.goals,days=[...M.group(S.rows,t=>t.date)].sort(([a],[b])=>b.localeCompare(a));
    return `<div class="stack"><div class="row between"><h2>Progress tracker</h2>${btn('New rule','goal','plus','primary')}</div>
      ${goals.map(g=>{
        const byDay=days.map(([d,rows])=>{
          const vals={count:rows.length,loss:Math.max(0,-M.stats(rows).total),
            risk:rows.every(t=>t.riskUSD)?Math.max(...rows.map(t=>t.riskUSD)):null,review:100*rows.filter(t=>t.reviewed).length/rows.length};
          const v=vals[g.metric],ok=v!==null&&(g.metric==='review'?v>=g.value:v<=g.value);
          return {d,v,ok};
        });
        const passed=byDay.filter(x=>x.ok).length;
        return `<section class="card"><div class="row between"><h3>${esc(g.name)}</h3>${mini('edit','Edit rule','goal',g.id)}</div>
          <p>${esc(metrics[g.metric])} · ${number(g.value,2)} &nbsp;|&nbsp; Met on ${passed} of ${byDay.length} trading days</p>
          <div class="row wrap">${byDay.map(({d,v,ok})=>`<button class="habit ${v===null?'even':ok?'win':'loss'}" data-action="day" data-id="${d}" data-tip="${day(d)} · ${v===null?'Risk missing':number(v)}">${day(d,{month:'short',day:'numeric'})}</button>`).join('')||empty('Add trades to track this rule.')}</div></section>`;
      }).join('')||empty('Set a daily limit or a review target to track consistency.')}</div>`;
  }
  function goal(id) {
    const g=S.account.goals.find(x=>x.id===id);
    dialog('Trading rule',form(`<div class="stack">${field('Name',input('name',g?.name,'text','required'))}
      ${field('Measure',select('metric',Object.entries(metrics),g?.metric))}
      ${field('Daily threshold',num('value',g?.value,'required min="0"'))}</div>`,'Save rule',g?btn('Delete','delete-goal','trash','danger',id):''),fd=>{
        if(fd.get('metric')==='review'&&+fd.get('value')>100)throw Error('Percentage cannot exceed 100.');
        return upsert('goals',{id:id||M.id(),name:fd.get('name'),metric:fd.get('metric'),value:+fd.get('value')},'Rule saved');
      });
  }
  function bind() {
    if($('#folder')) {
      $('#folder').onchange=e=>{folder=e.target.value;App.render();};
      $('#searchNotes').oninput=e=>{search=e.target.value;$('#notesGrid').innerHTML=notesGrid();};
    }
    if($('#report'))$('#report').onchange=e=>{report=e.target.value;App.render();};
  }
  function action(a,id) {
    switch(a){
      case 'note':return note(id);
      case 'day-note':return note('',id);
      case 'templates':return templateDialog();
      case 'strategy':return strategy(id);
      case 'goal':return goal(id);
      case 'delete-strategy':return App.remove('strategies',id,'Delete this playbook? The strategy name stays on past trades.');
      case 'delete-goal':return App.remove('goals',id,'Delete this rule?');
      case 'delete-note':return App.remove('notes',id,'Delete this journal entry and its attachment?');
      case 'delete-template':return App.remove('templates',id,'Delete this template?');
      case 'by-strategy':S.filters={...S.filters,strategy:S.account.strategies.find(p=>p.id===id).name};Trades.reset();S.tab='All';return App.navigate('Trades');
      case 'report-export':return UI.download('report.csv',CSV.encode([[report,'Trades','Win %','Net P&L','Profit factor','Expectancy','Avg win','Avg loss','Max drawdown'],
        ...reportRows(S.rows.filter(t=>!t.open)).map(([k,m])=>[k,m.n,m.win*100,m.total,m.pf,m.expect,m.aw,-m.al,-m.dd])]));
      default:return false;
    }
  }
  return {notebook,strategies,reportsView,progress,bind,action,reset(){search='';folder='All notes';}};
})();
