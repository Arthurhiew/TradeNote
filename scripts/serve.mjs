// Local static mode by default; Docker enables authenticated SQLite storage.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createContext, runInContext } from 'node:vm';
import { join } from 'node:path';
import { getRobinhoodReport } from './robinhood.mjs';
import { getFlexReport } from './ibkr.mjs';

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const shared = process.env.JOURNAL_STORAGE === 'server';
const root = new URL('../', import.meta.url);
const types = {html:'text/html',css:'text/css',js:'text/javascript'};
const hash = value => createHash('sha256').update(value).digest();
let db, read, insert, update, validate, authHash, brokers, initial, syncRead, syncWrite;
const configured=Boolean(process.env.IBKR_FLEX_TOKEN&&process.env.IBKR_FLEX_QUERY_ID);
const automatic=process.env.IBKR_AUTO_SYNC==='true';
let syncBusy=false,lastAttempt=0;
const rhConfigured=Boolean(process.env.ROBINHOOD_REPORT_URL&&process.env.ROBINHOOD_REPORT_TOKEN);
const rhAutomatic=process.env.ROBINHOOD_AUTO_SYNC==='true';
let rhBusy=false,rhAttempt=0,rhRead,rhWrite;
const interval=(name)=>{const n=Number(process.env[name]||24);return Number.isFinite(n)&&n>=1&&n<=168?n:24;};
if (shared) {
  const password = process.env.JOURNAL_PASSWORD;
  if (!password || password.length < 16) throw Error('Set JOURNAL_PASSWORD (at least 16 characters).');
  authHash = hash('Basic '+Buffer.from('journal:'+password).toString('base64'));
  const dir = process.env.DATA_DIR || './private';
  await mkdir(dir,{recursive:true,mode:0o700});
  const {DatabaseSync} = await import('node:sqlite');
  db = new DatabaseSync(join(dir,'journal.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL)');
  read = db.prepare('SELECT revision,data FROM workspace WHERE id=1');
  insert = db.prepare('INSERT OR IGNORE INTO workspace (id,revision,data) VALUES (1,1,?)');
  update = db.prepare('UPDATE workspace SET revision=revision+1,data=? WHERE id=1 AND revision=?');
  // Reuse the application's existing backup validation. Run trusted source only.
  const context = createContext({crypto:globalThis.crypto});
  for (const file of ['src/model.js','src/executions.js','src/import.js','src/brokers.js','src/store.js']) runInContext(await readFile(new URL(file,root),'utf8'),context);
  validate = runInContext('Store.restore',context);
  brokers=runInContext('Brokers',context);
  initial=runInContext('Store.initial',context);
  db.exec('CREATE TABLE IF NOT EXISTS broker_sync (id INTEGER PRIMARY KEY CHECK(id=1), status TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS robinhood_sync (id INTEGER PRIMARY KEY CHECK(id=1), status TEXT NOT NULL)');
  rhRead=db.prepare('SELECT status FROM robinhood_sync WHERE id=1');
  rhWrite=db.prepare('INSERT INTO robinhood_sync (id,status) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status');
  syncRead=db.prepare('SELECT status FROM broker_sync WHERE id=1');
  syncWrite=db.prepare('INSERT INTO broker_sync (id,status) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status');
}
const limit = 32*1024*1024;
function json(res,status,value) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(value));
}
function sameOrigin(req) {
  try {
    const origin=new URL(req.headers.origin);
    return ['http:','https:'].includes(origin.protocol) && origin.host===req.headers.host;
  } catch {return false;}
}
async function api(req,res) {
  if(req.method==='GET') {
    const row=read.get();
    return json(res,200,row?{revision:row.revision,data:JSON.parse(row.data)}:{revision:0,data:null});
  }
  if(req.method!=='PUT') return json(res,405,{error:'Method not allowed.'});
  if(!sameOrigin(req)) return json(res,403,{error:'Requests must come from this journal.'});
  if(req.headers['content-type']!=='application/json') return json(res,415,{error:'Expected JSON.'});
  if(Number(req.headers['content-length'])>limit){req.resume();return json(res,413,{error:'Workspace exceeds 32 MB.'});}
  const chunks=[];
  let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>limit){json(res,413,{error:'Workspace exceeds 32 MB.'});req.destroy();return;}
    chunks.push(chunk);
  }
  let body, data;
  try {
    body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!Number.isSafeInteger(body.revision)||body.revision<0) throw Error('Invalid revision.');
    data=JSON.stringify(body.data);
    validate(data);
  } catch {return json(res,400,{error:'Invalid workspace data.'});}
  const result=body.revision===0?insert.run(data):update.run(data,body.revision);
  if(!result.changes) return json(res,409,{error:'Another device saved a change. Reload before continuing.'});
  return json(res,200,{revision:body.revision+1});
}

function syncStatus() {
  return {configured,automatic,hours:interval('IBKR_SYNC_HOURS'),busy:syncBusy,last:JSON.parse(syncRead.get()?.status||'null')};
}
async function syncIBKR() {
  if(!configured)throw Error('Configure IBKR Flex token and query ID on the Pi.');
  if(syncBusy)throw Error('IBKR sync already running.');
  if(Date.now()-lastAttempt<60000)throw Error('Please wait at least one minute before retrying.');
  syncBusy=true;lastAttempt=Date.now();
  try {
    const report=await getFlexReport({token:process.env.IBKR_FLEX_TOKEN,query:process.env.IBKR_FLEX_QUERY_ID});
    const parsed=brokers.ibkr(report);
    const current=read.get(),data=current?JSON.parse(current.data):initial();
    // Require the user to explicitly configure a flat-start first report. Later batches merge into the existing ledger.
    if(parsed.rows.some(r=>!data.accounts.some(a=>a.brokerSource==='ibkr'&&a.brokerAccount===r.account))&&process.env.IBKR_FIRST_REPORT_STARTS_FLAT!=='true')
      throw Error('Import historical Flex executions from a flat starting point first, or explicitly enable IBKR_FIRST_REPORT_STARTS_FLAT.');
    const result=brokers.apply(data,parsed.rows);
    if(result.added){
      const payload=JSON.stringify(data);validate(payload);
      if(Buffer.byteLength(payload)>limit)throw Error('Workspace exceeds 32 MB.');
      const saved=current?update.run(payload,current.revision):insert.run(payload);
      if(!saved.changes)throw Error('Workspace changed during sync; retry.');
    }
    const status={at:new Date().toISOString(),ok:true,added:result.added,duplicate:result.duplicate};
    syncWrite.run(JSON.stringify(status));return status;
  } catch(e) {
    // Do not persist remote request URLs, tokens, report contents or account details.
    const message=String(e.message||'Sync failed').slice(0,240);
    const status={at:new Date().toISOString(),ok:false,message};
    syncWrite.run(JSON.stringify(status));return status;
  } finally {syncBusy=false;}
}
async function syncApi(req,res){
  if(req.method==='GET')return json(res,200,syncStatus());
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});
  if(!sameOrigin(req))return json(res,403,{error:'Requests must come from this journal.'});
  if(!configured||syncBusy)return json(res,409,{error:configured?'Sync already running.':'Configure IBKR on your Pi first.'});
  if(Date.now()-lastAttempt<60000)return json(res,429,{error:'Please wait a minute before retrying.'});
  // Start a background job; clients can poll status without holding the connection open.
  void syncIBKR().catch(()=>console.error('IBKR sync could not start.'));
  return json(res,202,syncStatus());
}
if(shared&&configured&&automatic){
  const tick=()=>{
    const last=JSON.parse(syncRead.get()?.status||'null');
    if(!syncBusy&&(!last||Date.now()-Date.parse(last.at)>=interval('IBKR_SYNC_HOURS')*60*60*1000))
      void syncIBKR().catch(()=>console.error('IBKR scheduled sync could not start.'));
  };
  setTimeout(tick,10000);setInterval(tick,60*60*1000);
}

function rhStatus(){return {configured:rhConfigured,automatic:rhAutomatic,hours:interval('ROBINHOOD_SYNC_HOURS'),busy:rhBusy,last:JSON.parse(rhRead.get()?.status||'null')};}
async function syncRobinhood(){
  if(!rhConfigured||rhBusy||Date.now()-rhAttempt<60000)return;
  rhBusy=true;rhAttempt=Date.now();
  try {
    const report=await getRobinhoodReport({url:process.env.ROBINHOOD_REPORT_URL,token:process.env.ROBINHOOD_REPORT_TOKEN});
    const parsed=brokers.robinhood(report,process.env.ROBINHOOD_REPORT_ORDER||'newest');
    const current=read.get(),data=current?JSON.parse(current.data):initial();
    if(!data.accounts.some(a=>a.brokerSource==='robinhood')&&process.env.ROBINHOOD_FIRST_REPORT_STARTS_FLAT!=='true')throw Error('Import complete flat-start history first.');
    const result=brokers.apply(data,parsed.rows);
    if(result.added){const payload=JSON.stringify(data);validate(payload);if(Buffer.byteLength(payload)>limit)throw Error('Workspace exceeds 32 MB.');if(!(current?update.run(payload,current.revision):insert.run(payload)).changes)throw Error('Workspace changed; retry.');}
    rhWrite.run(JSON.stringify({at:new Date().toISOString(),ok:true,added:result.added,duplicate:result.duplicate}));
  }catch{rhWrite.run(JSON.stringify({at:new Date().toISOString(),ok:false,message:'Report retrieval or validation failed. Check provider configuration and reconcile unsupported transactions.'}));}
  finally{rhBusy=false;}
}
async function rhApi(req,res){
  if(req.method==='GET')return json(res,200,rhStatus());
  if(req.method!=='POST')return json(res,405,{error:'Method not allowed.'});
  if(!sameOrigin(req))return json(res,403,{error:'Requests must come from this journal.'});
  if(!rhConfigured||rhBusy)return json(res,409,{error:'Provider not configured or sync running.'});
  if(Date.now()-rhAttempt<60000)return json(res,429,{error:'Wait one minute before retrying.'});
  void syncRobinhood().catch(()=>console.error('Robinhood report sync failed.'));return json(res,202,rhStatus());
}
if(shared&&rhConfigured&&rhAutomatic){const tick=()=>{const last=rhStatus().last;if(!last||Date.now()-Date.parse(last.at)>=interval('ROBINHOOD_SYNC_HOURS')*3600000)void syncRobinhood().catch(()=>console.error('Robinhood scheduled sync failed.'));};setTimeout(tick,10000);setInterval(tick,60000);}

createServer(async (req,res)=>{
  const path=req.url.split('?')[0];
  if(path==='/healthz' && req.method==='GET') return json(res,200,{ok:true});
  if(shared&&!timingSafeEqual(hash(req.headers.authorization||''),authHash)) {
    res.writeHead(401,{'WWW-Authenticate':'Basic realm="Personal Trading Journal", charset="UTF-8"','Cache-Control':'no-store'}).end('Authentication required.');
    return;
  }
  if(shared&&path==='/api/robinhood-sync'){try{await rhApi(req,res);}catch{json(res,500,{error:'Unable to check sync status.'});}return;}
  if(shared&&path==='/api/ibkr-sync'){try{await syncApi(req,res);}catch{json(res,500,{error:'Unable to check sync status.'});}return;}
  if(shared&&path==='/api/workspace') {
    try {await api(req,res);} catch {if(!res.headersSent)json(res,500,{error:'Unable to access journal storage.'});else res.end();}
    return;
  }
  const name=path==='/'?'index.html':path.slice(1);
  if(!['GET','HEAD'].includes(req.method)||!/^(index\.html|src\/[a-z]+[.](css|js))$/.test(name)) return res.writeHead(404).end();
  try {
    let body=await readFile(new URL(name,root));
    if(shared&&name==='index.html')body=body.toString('utf8').replace('<head>','<head>\n<meta name="journal-storage" content="server">');
    res.writeHead(200,{
      'Content-Type':types[name.split('.').pop()]+'; charset=utf-8',
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    });
    res.end(req.method==='HEAD'?undefined:body);
  } catch {res.writeHead(404).end();}
}).listen(port,host,()=>console.log('Personal journal listening on port '+port+' ('+(shared?'server storage':'browser storage')+')'));
