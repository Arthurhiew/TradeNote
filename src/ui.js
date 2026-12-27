'use strict';
const UI = (() => {
  const $=(s,root=document)=>root.querySelector(s);
  const $$=(s,root=document)=>[...root.querySelectorAll(s)];
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const paths={
    Dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    Trades:'M3 4h18v16H3zM3 9h18M3 14.5h18M9 9v11',
    Calendar:'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
    Notebook:'M6 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18M11 8h6M11 12h4',
    Reports:'M4 20V10h3v10zM11 20V4h3v16zM18 20V8h3v12z',
    Strategies:'M3 5c4-1 6 0 9 2 3-2 5-3 9-2v14c-4-1-6 0-9 2-3-2-5-3-9-2zM12 7v14',
    Backtesting:'M4 10a8.5 8.5 0 1 1 1.5 7M4 4v6h6M10 9l5 3-5 3z',
    Progress:'M21 12a9 9 0 1 1-9-9M12 7a5 5 0 1 0 5 5M12 12l8-8M16 4h4v4',
    plus:'M12 5v14M5 12h14',x:'M5 5l14 14M19 5 5 19',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',
    filter:'M3 5h18l-7 8v6l-4 2v-8z',account:'M3 7h18v13H3zM3 7V5l15-2v4M15 11h6v5h-6a2.5 2.5 0 0 1 0-5Z',
    settings:'M3 7h4M11 7h10M3 17h10M17 17h4M7 5h4v4H7zM13 15h4v4h-4z',
    info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5M12 8v.15',
    moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1',
    upload:'M12 16V3M6 9l6-6 6 6M4 15v6h16v-6',download:'M12 3v13M6 10l6 6 6-6M4 15v6h16v-6',
    edit:'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15z',note:'M5 4h14v13l-4 4H5zM15 21v-5h4M9 2v4M15 2v4M9 10h6',
    menu:'M4 6h16M4 12h16M4 18h16',panel:'M3 4h18v16H3zM10 4v16M15 9l3 3-3 3',
    check:'M4 12l5 5L20 6',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
    search:'M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 15l5 6',
    play:'M7 4l13 8-13 8z',pause:'M8 5v14M16 5v14',next:'M5 5l10 7L5 19zM19 5v14',
    reset:'M4 10a8.5 8.5 0 1 1 1.5 7M4 4v6h6',expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'
  };
  const icon=(name,size=18)=>`<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75"><path d="${paths[name]||paths.info}"/></svg>`;
  const btn=(label,action,ic='',cls='',arg='')=>`<button type="button" class="btn ${cls}" data-action="${esc(action)}" data-id="${esc(arg)}">${ic?icon(ic,16):''}${esc(label)}</button>`;
  const mini=(ic,label,action,arg='')=>`<button type="button" class="mini" title="${esc(label)}" aria-label="${esc(label)}" data-action="${esc(action)}" data-id="${esc(arg)}">${icon(ic,17)}</button>`;
  const info=text=>`<button type="button" class="help" data-tip="${esc(text)}" aria-label="${esc(text)}" title="${esc(text)}">${icon('info',14)}</button>`;
  const title=(name,desc='',actions='')=>`<div class="row between"><h3>${esc(name)}${desc?info(desc):''}</h3><div class="row">${actions}</div></div>`;
  const empty=(msg,extra='')=>`<div class="empty">${esc(msg)}${extra?'<div class="mt">'+extra+'</div>':''}</div>`;
  const field=(label,control,cls='')=>`<label class="field ${cls}"><span>${esc(label)}</span>${control}</label>`;
  const input=(name,value='',type='text',attrs='')=>`<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}>`;
  const num=(name,val='',attrs='min="0"')=>input(name,val,'number','step="any" '+attrs);
  const area=(name,value='',rows=4,extra='')=>`<textarea name="${name}" rows="${rows}" ${extra}>${esc(value)}</textarea>`;
  const select=(name,opts,value='',attrs='')=>`<select aria-label="${esc(name)}" name="${esc(name)}" ${attrs}>${opts.map(opt=>{
    const [v,l]=Array.isArray(opt)?opt:[opt,opt];
    return `<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`;
  }).join('')}</select>`;
  const check=(name,label,checked=false,value='on')=>`<label class="check">${input(name,value,'checkbox',checked?'checked':'')}${esc(label)}</label>`;
  const tabs=(a,v,action)=>`<div class="tabs">${a.map(l=>btn(l,action,'',v===l?'chosen':'',l)).join('')}</div>`;
  const form=(body,submit='Save',actions='')=>`<form id="editor">${body}<footer>${actions}<span class="spacer"></span>${btn('Cancel','close')}<button class="btn primary" type="submit">${esc(submit)}</button></footer></form>`;
  const money=(v,d=2)=>v==null?'—':(v<0?'−':'')+'$'+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
  const number=(v,d=2)=>v==null?'—':Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'∞';
  const price=v=>v==null?'—':v.toLocaleString('en-US',{maximumFractionDigits:8});
  const pct=v=>number(100*v,1)+'%';
  const fmt=(n,mode='net',digits=2)=>n==null?'—':mode==='net'?money(n,digits):number(n,digits)+(mode==='r'?'R':' pts');
  const short=(v,mode='net')=>Math.abs(v)>=1000&&mode==='net'?money(v/1000,2)+'k':fmt(v,mode,mode==='net'&&Number.isInteger(v)?0:2);
  const tone=n=>n>0?'up':n<0?'down':'';
  const value=(n,mode='net')=>`<span class="${tone(n)}">${fmt(n,mode)}</span>`;
  const day=(k,style={month:'short',day:'numeric',year:'numeric'})=>M.date(k).toLocaleDateString('en-US',style);
  const side=s=>`<span class="badge ${s==='Long'?'win':'loss'}">${esc(s)}</span>`;
  const tag=s=>`<span class="badge">${esc(s)}</span>`;
  const stats=pairs=>`<div class="numbers">${pairs.map(([a,b])=>`<div><small>${esc(a)}</small><strong>${b}</strong></div>`).join('')}</div>`;
  const modal=$('#modal');
  function close() {modal.close(); modal.innerHTML='';modal.onsubmit=null;modal.className='';}
  function dialog(label,html,callback,width='') {
    modal.className=width;
    modal.innerHTML=`<div class="dialog-top"><h2 id="dialogTitle">${esc(label)}</h2>${mini('x','Close','close')}</div><div id="dialogError" role="alert" hidden></div>${html}`;
    modal.onsubmit=async e=>{
      e.preventDefault();
      const form=e.target;
      if(!callback||form.getAttribute('aria-busy')) return;
      form.setAttribute('aria-busy','true');
      try {await callback(new FormData(form),form);}catch(err){error(err);}
      finally {form.removeAttribute('aria-busy');}
    };
    if(!modal.open) modal.showModal();
    modal.scrollTop=0;
  }
  let timer;
  function toast(msg) {
    clearTimeout(timer);
    $('#toast').textContent=msg;
    $('#toast').classList.add('show');
    timer=setTimeout(()=>$('#toast').classList.remove('show'),3200);
  }
  function error(err) {
    const box=$('#dialogError');
    if(modal.open && box) { box.hidden=false;box.textContent=err.message||String(err);modal.scrollTop=0; }
    else {$('#warning').hidden=false;$('#warning').textContent=err.message||String(err);}
  }
  function download(name,text,type='text/csv') {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type}));
    a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function picture(image) {
    return `<div class="full">${image?`<img class="attachment" src="${esc(image)}" alt="Attached chart">${check('removeImage','Remove screenshot')}`:''}
      ${field('Screenshot · PNG, JPEG or WebP up to 5 MB',input('image','','file','accept="image/png,image/jpeg,image/webp"'))}</div>`;
  }
  async function attachment(fd,current='') {
    const file=fd.get('image');
    if(!file?.size) return fd.has('removeImage')?'':current;
    if(file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Choose a PNG, JPEG or WebP file up to 5 MB.');
    return new Promise((resolve,reject)=>{
      const r=new FileReader();
      r.onload=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
      r.readAsDataURL(file);
    });
  }
  function table(head,rows,none='No matching trades.') {
    return rows.length?`<div class="tablewrap"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('').replaceAll('<tr data-action=', '<tr tabindex="0" data-action=')}</tbody></table></div>`:empty(none);
  }
  return {$,$$,esc,icon,btn,mini,info,title,empty,field,input,num,area,select,check,tabs,form,
    money,number,price,pct,fmt,short,tone,value,day,side,tag,stats,modal,close,dialog,toast,error,
    download,picture,attachment,table};
})();
