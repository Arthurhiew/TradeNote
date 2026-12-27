import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createContext,runInContext} from 'node:vm';
import {once} from 'node:events';
const dir=await mkdtemp(join(tmpdir(),'journal-test-'));
const port=19373,base='http://127.0.0.1:'+port;
const password='a-test-password-long-enough';
const auth='Basic '+Buffer.from('journal:'+password).toString('base64');
const ctx=createContext({crypto:globalThis.crypto});
for(const file of ['src/model.js','src/store.js'])runInContext(await readFile(file,'utf8'),ctx);
const data=runInContext('Store.initial()',ctx);
let child;
async function stop(){
  if(child&&child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}
}
async function start(){
  child=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),JOURNAL_STORAGE:'server',JOURNAL_PASSWORD:password,DATA_DIR:dir},stdio:['ignore','pipe','inherit']});
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server exited');})]);
}
const get=(path,options={})=>fetch(base+path,{...options,headers:{Authorization:auth,...options.headers}});
const put=(revision,data,origin=base)=>get('/api/workspace',{method:'PUT',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({revision,data})});
try{
  await start();
  assert.equal((await fetch(base+'/')).status,401);
  assert.equal((await fetch(base+'/api/workspace')).status,401);
  assert.equal((await fetch(base+'/api/ibkr-sync')).status,401);
  assert.equal((await get('/api/ibkr-sync')).status,200);
  assert.equal((await get('/api/ibkr-sync',{method:'POST',headers:{Origin:'https://elsewhere.invalid'}})).status,403);
  assert.equal((await get('/api/ibkr-sync',{method:'POST',headers:{Origin:base}})).status,409);
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.match(await (await get('/')).text(),/journal-storage" content="server"/);
  assert.equal((await get('/src/store.js')).status,200);
  assert.equal((await get('/private/journal.sqlite')).status,404);
  assert.deepEqual(await (await get('/api/workspace')).json(),{revision:0,data:null});
  assert.equal((await put(0,data,'https://not-this-journal.invalid')).status,403);
  assert.equal((await put(0,{})).status,400);
  let r=await put(0,data);
  if(!r.ok)throw Error('Initial save: '+await r.text());
  assert.deepEqual(await r.json(),{revision:1});
  assert.equal((await put(0,data)).status,409);
  data.theme='dark';
  assert.equal((await put(1,data)).status,200);
  assert.equal((await put(1,data)).status,409);
  await stop();await start();
  const saved=await (await get('/api/workspace')).json();
  assert.equal(saved.revision,2);
  assert.equal(saved.data.theme,'dark');
  assert.equal(saved.data.accounts.length,2);
  console.log('PASS: authentication, asset serving, origin checks, validation, conflict checks, and SQLite restart persistence.');
}finally{await stop();await rm(dir,{recursive:true,force:true});}
