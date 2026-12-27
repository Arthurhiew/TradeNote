'use strict';
const Dash = (() => {
  const {esc,mini,btn,info,title,day,pct,fmt,number,short,tone,value,empty,table,check,form,dialog}=UI;
  let recentTab='Recent trades',seq=0;
  const descriptions={
    'Net P&L':'Closed trades after fees. The counter shows how many closed trades are included.',
    'Trade win %':'Winners divided by closed trades, including breakeven trades.',
    'Day win %':'Profitable days divided by trading days with closed positions.',
    'Profit factor':'Total winning P&L divided by absolute losing P&L.',
    'Avg win/loss trade':'Average winner divided by the size of the average loser.',
    'Account balance':'Starting balance plus realized dollar P&L across the entire account.',
    'Expectancy':'Mean result per closed trade.',
    'Average R':'Mean net P&L divided by initial risk per trade. Trades with no risk are excluded.'
  };
  function gauge(w,l,n) {
    const arc=(share,offset,stroke)=>`<path d="M6 37 A32 32 0 0 1 70 37" pathLength="100" fill="none" stroke="${stroke}" stroke-width="7" stroke-dasharray="${share} 100" stroke-dashoffset="${-offset}"/>`;
    return `<div class="gauge"><svg viewBox="0 0 76 42">${arc(100,0,'var(--line)')}${n?arc(100*w/n,0,'var(--green)')+arc(100*(n-w-l)/n,100*w/n,'var(--violet)')+arc(100*l/n,100*(n-l)/n,'var(--red)'):''}</svg>
      <div><b class="up">${w}</b><b>${n-w-l}</b><b class="down">${l}</b></div></div>`;
  }
  function spark(days) {
    if(!days.length)return '';
    const data=[0,...days.slice(-25).map(d=>d.running)],hi=Math.max(...data),lo=Math.min(...data);
    const points=data.map((v,i)=>[i*78/(data.length-1),32-29*(v-lo)/(hi-lo||1)].join(',')).join(' ');
    return `<svg class="spark ${tone(data.at(-1))}" viewBox="-1 0 81 37"><polygon fill="currentColor" opacity=".1" points="0,37 ${points} 78,37"/><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
  }
  function metrics(rows,selected=Store.defaults,mode='net') {
    const m=M.stats(rows,mode),ratio=(a,b)=>100*a/(a+b||1);
    function card(key,main,chart='',color='',count='') {
      return selected.includes(key)?`<section class="card kpi"><div><h4>${esc(key)}${info(descriptions[key])}${count}</h4><strong class="${color}">${main}</strong></div>${chart}</section>`:'';
    }
    const has=m.n>0;
    return `<div class="kpis">
      ${card('Net P&L',fmt(m.total,mode),spark(m.days),tone(m.total),`<span class="count">${m.n}</span>`)}
      ${card('Profit factor',has?number(m.pf):'—',`<div class="donut" style="background:${(m.neg+m.pos)?`conic-gradient(var(--green) ${ratio(m.pos,m.neg)}%,var(--red) 0)`:'var(--line)'}"></div>`)}
      ${card('Trade win %',has?pct(m.win):'—',gauge(m.w,m.l,m.n))}
      ${card('Avg win/loss trade',has?number(m.wl):'—',`<div class="split"><div class="track" style="background:${m.al?'var(--red)':'var(--line)'}"><i style="width:${ratio(m.aw,m.al)}%"></i></div><div><b class="up">${short(m.aw,mode)}</b><b class="down">${short(-m.al,mode)}</b></div></div>`)}
      ${card('Day win %',has?pct(m.dw/m.days.length):'—',gauge(m.dw,m.dl,m.days.length))}
      ${selected.includes('Account balance')?card('Account balance',fmt(S.account.balance+M.stats(S.all).total)):''}
      ${card('Expectancy',has?fmt(m.expect,mode):'—','',tone(m.expect))}
      ${card('Average R',rows.some(t=>!t.open&&t.r!=null)?fmt(m.avgR,'r'):'—')}
    </div>`;
  }
  function chart(rows,kind='running',mode='net') {
    const days=M.series(rows,mode);
    if(!days.length) return empty('No closed trades in this selection.');
    const w=470,h=194,left=72,right=12,bottom=30,top=10;
    const a=days.map(d=>d[kind]),lo=Math.min(0,...a),hi=Math.max(0,...a);
    const step=(hi-lo||1)/4, magnitude=10**Math.floor(Math.log10(step));
    const interval=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*magnitude>=step)*magnitude;
    const min=Math.floor(lo/interval)*interval,max=Math.ceil(hi/interval)*interval||(!lo?interval:0);
    const width=w-left-right,range=(max-min)||1;
    const x=i=>left+width*(i+.5)/days.length;
    const y=v=>top+(h-top-bottom)*(max-v)/range;
    const fill='area'+(++seq);
    const color=(kind==='drawdown'||a.at(-1)<0)?'var(--red)':'var(--green)';
    let grid='';
    for(let i=0;i<8&&min+i*interval<max+interval/2;i++) {
      const v=M.round(min+i*interval,6);
      grid+=`<line x1="${left}" x2="${w-right}" y1="${y(v)}" y2="${y(v)}" class="gridline"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${fmt(v,mode,interval<1?2:interval%1?1:0)}</text>`;
    }
    const points=a.map((v,i)=>`${x(i)},${y(v)}`).join(' ');
    const bars=kind==='value';
    const bw=Math.min(32,width/days.length*.65);
    const body=bars?a.map((v,i)=>`<rect x="${x(i)-bw/2}" width="${bw}" y="${Math.min(y(0),y(v))}" height="${Math.abs(y(v)-y(0))}" rx="1.6" fill="var(--${v>=0?'green':'red'})"/>`).join(''):
      `<defs><linearGradient id="${fill}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity=".025"/></linearGradient></defs>
      <polygon points="${x(0)},${y(0)} ${points} ${x(a.length-1)},${y(0)}" fill="url(#${fill})"/>
      <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(a.length-1)}" cy="${y(a.at(-1))}" r="3.5" fill="${color}"/>`;
    const labels=Array.from(new Set(Array.from({length:5},(_,i)=>Math.round((a.length-1)*i/4))));
    return `<svg class="plot" viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily performance chart">${grid}${body}
      ${labels.map(i=>`<text x="${x(i)}" text-anchor="${i===0?'start':i===a.length-1?'end':'middle'}" y="${h-6}">${day(days[i].key,{month:'short',day:'numeric'})}</text>`).join('')}
      ${days.map((d,i)=>`<rect class="hit" x="${x(i)-width/days.length/2}" y="0" height="${h-bottom}" width="${width/days.length}" data-tip="${day(d.key)} • ${fmt(a[i],mode)} • ${d.count} trades" data-action="day" data-id="${d.key}"/>`).join('')}</svg>`;
  }
  function radar(rows) {
    const m=M.stats(rows),s=M.score(m);
    const point=(i,p)=>[220+Math.sin(i*Math.PI/3)*73*p/100,99-Math.cos(i*Math.PI/3)*73*p/100];
    const shape=a=>a.map((v,i)=>point(i,v).join(',')).join(' ');
    const labels=['Win %','Profit factor','Avg win/loss','Recovery factor','Max drawdown','Consistency'];
    return `<section class="card score">${title('Performance score','Estimate based on the published six metrics, using daily net dollar P&L. Select the chart for component scores.',mini('expand','Score details','score'))}
      <svg class="radar" viewBox="0 0 440 200" data-action="score" role="img" aria-label="Six performance metrics">
      ${[1,.8,.6,.4,.2].map(k=>`<polygon points="${shape(Array(6).fill(100*k))}" fill="var(--violet)" fill-opacity=".033" stroke="var(--line)"/>`).join('')}
      ${labels.map((name,i)=>{
        const [x,y]=point(i,100),[xx,yy]=point(i,118);
        return `<line x1="220" y1="99" x2="${x}" y2="${y}" stroke="var(--line)"/><text x="${xx}" y="${yy+4}" text-anchor="${i===0||i===3?'middle':i>3?'end':'start'}">${name}</text>`;
      }).join('')}
      <polygon points="${shape(s.parts)}" fill="var(--violet)" fill-opacity=".32" stroke="var(--violet)" stroke-width="2"/>
      ${s.parts.map((v,i)=>`<circle cx="${point(i,v)[0]}" cy="${point(i,v)[1]}" r="3.2" fill="var(--violet)" stroke="var(--card)" data-tip="${labels[i]} · ${number(v,1)} / 100"/>`).join('')}</svg>
      <div class="grade"><div><small>Your score</small><strong>${m.n?number(s.value):'—'}</strong></div><div class="scale"><div><i style="left:${s.value}%"></i></div><div class="between row">${[0,20,40,60,80,100].map(x=>`<small>${x}</small>`).join('')}</div></div></div></section>`;
  }
  function calendar(rows,mode='net') {
    const key=S.month,days=M.date(M.shift(M.month(key,1),-1)).getDate(),offset=M.date(key).getDay();
    const records=rows.filter(t=>t.date.startsWith(key.slice(0,7))&&!t.open&&t[mode]!=null);
    const notes=new Set(S.account.notes.map(n=>n.date)),groups=M.group(records,t=>t.date),m=M.stats(records,mode);
    let html='';
    for(let i=0;i<days+offset;i+=7) {
      const week=[];
      for(let j=i;j<i+7;j++) {
        const d=j-offset+1;
        if(d<1||d>days) {html+='<div class="other"></div>'; continue;}
        const k=M.shift(key,d-1),tr=groups.get(k)||[],v=M.stats(tr,mode);
        week.push(...tr);
        const status=v.total>0?'win':v.total<0?'loss':v.n?'even':'';
        html+=`<button class="day ${status} ${k===M.today()?'today':''}" data-action="day" data-id="${k}" aria-label="${day(k)} · ${v.n} trades · ${fmt(v.total,mode)}">
          <div>${notes.has(k)?UI.icon('note',13):''}<span>${d}</span></div>
          ${v.n?`<strong>${short(v.total,mode)}</strong><small>${v.n} trade${v.n===1?'':'s'}</small><small>${pct(v.win)}</small>`:''}</button>`;
      }
      const w=M.stats(week,mode);
      html+=`<div class="week"><small>Week ${i/7+1}</small><strong class="${tone(w.total)}">${w.n?short(w.total,mode):'—'}</strong><small>${w.days.length} day${w.days.length===1?'':'s'}</small></div>`;
    }
    return `<section class="card calendar">
      <div class="row between wrap"><div class="row month">${mini('left','Previous month','month','-1')}<h3>${day(key,{month:'long',year:'numeric'})}</h3>${mini('right','Next month','month','1')}${btn('This month','month','','compact','0')}</div>
      <div class="monthly">Monthly stats <b class="${tone(m.total)}">${fmt(m.total,mode)}</b>${UI.tag(m.days.length+' days')}</div></div>
      <div class="cal">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat','Weekly'].map(s=>`<div class="weekday">${s}</div>`).join('')}${html}</div></section>`;
  }
  function recent(rows) {
    const open=recentTab==='Open positions';
    return `<section class="card recent"><div class="row between wrap">${UI.tabs(['Recent trades','Open positions'],recentTab,'recent') }${btn('View all','nav','','compact','Trades')}</div>
      ${table(['Date','Symbol','Side',open?'Open qty':'Net P&L'],rows.filter(t=>t.open===open).slice(0,6).map(t=>`<tr data-action="detail" data-id="${t.id}"><td>${day(t.date,{month:'short',day:'numeric'})}</td><td><b>${esc(t.symbol)}</b></td><td>${UI.side(t.side)}</td><td>${open?t.remaining:value(t.net)}</td></tr>`),'No '+recentTab.toLowerCase()+'.')}</section>`;
  }
  function render() {
    const rows=S.rows,mode=S.mode,has=w=>S.data.widgets.includes(w);
    const plot=(name,kind,desc)=>`<section class="card chart">${title(name,desc)}${chart(rows,kind,mode)}</section>`;
    const left=(has('Equity')?plot('Daily net cumulative P&L','running','Running total by close date. Select a point to review that day.'):'')+(has('Score')?radar(rows):'');
    const right=has('Calendar')?calendar(rows,mode):'';
    return `<div class="stack">
      ${mode!=='net'?`<p class="hint">${mode==='r'?'R view excludes closed trades without initial risk.':'Points measure the signed price move before fees, without position size.'} Score, balance and recent trades stay in USD.</p>`:''}
      ${metrics(rows,S.data.widgets,mode)}
      <div class="dashgrid ${left&&right?'':'single'}">${left?`<div class="stack">${left}</div>`:''}${right}</div>
      <div class="grid2">${has('Recent trades')?recent(rows):''}${has('Daily P&L')?plot('Net daily P&L','value','Realized results per close date.'):''}
      ${has('Drawdown')?plot('Drawdown','drawdown','Decline from the highest cumulative close.'):''}</div></div>`;
  }
  function action(a,id) {
    if(a==='month') S.month=+id?M.month(S.month,+id):M.month(M.today());
    else if(a==='recent') recentTab=id;
    else if(a==='widgets') {
      dialog('Edit dashboard',form(`<div class="fields">${Store.widgets.map(w=>check('widgets',w,S.data.widgets.includes(w),w)).join('')}</div>`,'Apply',btn('Restore default','default-widgets')),async fd=>{
        const widgets=fd.getAll('widgets');
        if(!widgets.length) throw Error('Choose at least one widget.');
        await App.commit(d=>d.widgets=widgets,'Dashboard updated');
      });
      return;
    } else if(a==='default-widgets') {
      UI.$$('input[name="widgets"]').forEach(x=>x.checked=Store.defaults.includes(x.value));return;
    } else if(a==='score') {
      const m=M.stats(S.rows),s=M.score(m);
      dialog('Performance score · estimate',`<p>Based on ${m.n} closed trades and ${m.days.length} trading days. The six weights follow the published model. Range interpolation and edge cases can differ.</p>`+
        table(['Metric','Weight','Score'],['Trade win rate','Profit factor','Average win / loss','Recovery factor','Maximum drawdown','Consistency'].map((label,i)=>`<tr><td>${label}</td><td>${[15,25,20,10,20,10][i]}%</td><td>${number(s.parts[i])}</td></tr>`))+
        `<h2 class="mt">Total &nbsp; ${m.n?number(s.value):'—'} / 100</h2>`);
      return;
    } else return false;
    App.render();
  }
  return {render,action,metrics,chart,calendar};
})();
