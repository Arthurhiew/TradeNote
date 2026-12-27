// Official read-only IBKR Flex Web Service. Credentials never enter the browser.
const base='https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const element=(xml,tag)=>xml.match(new RegExp('<'+tag+'>([^<]*)</'+tag+'>','i'))?.[1]?.trim();
export async function getFlexReport({token,query,fetcher=fetch,sleep=pause}) {
  if(!/^\d+$/.test(token)||!/^\d+$/.test(query))throw Error('Set numeric IBKR Flex token and query ID.');
  async function request(method,q){
    const url=new URL(method,base);url.search=new URLSearchParams({t:token,q,v:'3'}).toString();
    let response;
    try {response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{'User-Agent':'PersonalJournal/1.1'}});}
    catch {throw Error('Unable to contact IBKR Flex Web Service.');}
    if(!response.ok)throw Error('IBKR returned HTTP '+response.status+'.');
    const chunks=[];let total=0;
    for await(const chunk of response.body){
      total+=chunk.length;if(total>16*1024*1024)throw Error('IBKR report exceeds 16 MB.');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'').trim();
  }
  const first=await request('SendRequest',query);
  const ref=element(first,'ReferenceCode');
  if(element(first,'Status')!=='Success'||!ref||!/^\d+$/.test(ref))
    throw Error('IBKR rejected report request (code '+(element(first,'ErrorCode')?.match(/^\d+$/)?.[0]||'unknown')+'). Check token/query.');
  for(let i=0;i<12;i++){
    await sleep(5000);
    const report=await request('GetStatement',ref);
    if(!report.startsWith('<'))return report;
    if(element(report,'ErrorCode')==='1019')continue;
    throw Error('IBKR report unavailable (code '+(element(report,'ErrorCode')?.match(/^\d+$/)?.[0]||'unknown')+'). Configure CSV, not XML.');
  }
  throw Error('IBKR report is still generating. Try again later.');
}
