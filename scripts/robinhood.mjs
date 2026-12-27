// Optional authorized CSV report provider. No private brokerage endpoints or login automation.
export async function getRobinhoodReport({url,token,fetcher=fetch}) {
  let target; try {target=new URL(url);} catch {throw Error('Invalid report provider URL.');}
  if(target.protocol!=='https:'||target.username||target.password||target.hash)throw Error('Use an HTTPS report provider URL without embedded credentials.');
  let response; try {response=await fetcher(target,{redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token,Accept:'text/csv'}});} catch {throw Error('Unable to contact authorized report provider.');}
  if(!response.ok)throw Error('Report provider returned HTTP '+response.status+'.');
  if(!/^text\/csv(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('Provider must return text/csv.');
  const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>16*1024*1024)throw Error('Report exceeds 16 MB.');chunks.push(Buffer.from(chunk));}
  return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'');
}
