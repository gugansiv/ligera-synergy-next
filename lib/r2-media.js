import {createHash,createHmac} from 'node:crypto';
const UUID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const mediaTypes={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp4:'video/mp4',webm:'video/webm'};
const pathRe=new RegExp('^media/(?:'+UUID+'/)?'+UUID+'\\.('+Object.keys(mediaTypes).join('|')+')$');
const tenantRe=new RegExp('^'+UUID+'$');
export const MAX_MEDIA=250*1024*1024;
export function mediaLocation(path){const m=typeof path==='string'&&path.match(pathRe);return m?mediaTypes[m[1]]:null;}
export function r2Config(){
  const account=process.env.R2_ACCOUNT_ID?.trim(),bucket=process.env.R2_BUCKET?.trim();
  const access=process.env.R2_ACCESS_KEY_ID?.trim(),secret=process.env.R2_SECRET_ACCESS_KEY?.trim();
  if(!/^[0-9a-f]{32}$/.test(account||'')||!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||'')||
     !/^[A-Za-z0-9]{16,128}$/.test(access||'')||!secret||secret.length<32)return null;
  return {account,bucket,access,secret};
}
export function r2WriteEnabled(){return process.env.R2_MEDIA_WRITE==='1';}
const enc=s=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const hmac=(k,v)=>createHmac('sha256',k).update(v).digest();
const hash=v=>createHash('sha256').update(v).digest('hex');
const canonQuery=q=>Object.entries(q).map(([k,v])=>[enc(k),enc(String(v))]).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('&');
export function presignR2(method,path,headers={},query={},ttl=1800,config=r2Config(),now=new Date()){
  if(!config)throw Error('Cloudflare R2 is not configured');
  if(!['GET','HEAD','PUT','DELETE'].includes(method)||!Number.isInteger(ttl)||ttl<1||ttl>3600)throw Error('Invalid capability');
  if(path!==''&&!mediaLocation(path))throw Error('Invalid media path');
  if(path===''&&(method!=='GET'||query['list-type']!=='2'))throw Error('Invalid bucket operation');
  const host=config.account+'.r2.cloudflarestorage.com';
  const uri='/'+enc(config.bucket)+(path?'/'+path.split('/').map(enc).join('/'):'');
  const date=now.toISOString().replace(/[:-]|\.\d{3}/g,'');
  const day=date.slice(0,8),scope=day+'/auto/s3/aws4_request';
  const hs={...headers,host},keys=Object.keys(hs).sort(),signed=keys.join(';');
  const canonicalHeaders=keys.map(k=>k+':'+String(hs[k]).trim().replace(/\s+/g,' ')+'\n').join('');
  const params={...query,'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Credential':config.access+'/'+scope,
    'X-Amz-Date':date,'X-Amz-Expires':ttl,'X-Amz-SignedHeaders':signed};
  const q=canonQuery(params);
  const canonical=[method,uri,q,canonicalHeaders,signed,'UNSIGNED-PAYLOAD'].join('\n');
  const key=hmac(hmac(hmac(hmac('AWS4'+config.secret,day),'auto'),'s3'),'aws4_request');
  const sig=hmac(key,['AWS4-HMAC-SHA256',date,scope,hash(canonical)].join('\n')).toString('hex');
  return 'https://'+host+uri+'?'+q+'&X-Amz-Signature='+sig;
}
export function r2URL(method,path,mime='',size=0,ttl=1800,config=r2Config()){
  if(mediaLocation(path)!==mime||!mime)throw Error('Invalid media path or MIME');
  if(!['PUT','GET','HEAD','DELETE'].includes(method)||!Number.isSafeInteger(size)||size<0||size>MAX_MEDIA||
    (method==='PUT'?size===0:size!==0))throw Error('Invalid media capability');
  const headers=method==='PUT'?{'content-type':mime,'content-length':size,'if-none-match':'*'}:{};
  return presignR2(method,path,headers,{},ttl,config);
}
export async function r2Head(path,mime,request=fetch){
  const r=await request(r2URL('HEAD',path,mime,0,60),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(30000)});
  const size=Number(r.headers.get('content-length'));
  if(!r.ok||!Number.isSafeInteger(size)||size<1||size>MAX_MEDIA||r.headers.get('content-type')!==mime)throw Error('Invalid R2 media metadata');
  return {pathname:path,contentType:mime,size};
}
export async function r2Digest(path,mime,expected,request=fetch){
  const r=await request(r2URL('GET',path,mime,0,120),{redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!r.ok||!r.body||r.headers.get('content-type')!==mime||Number(r.headers.get('content-length'))!==expected)throw Error('Invalid R2 media copy');
  const hash=createHash('sha256');let count=0;
  for await(const chunk of r.body){count+=chunk.byteLength;if(count>expected||count>MAX_MEDIA)throw Error('R2 copy too large');hash.update(chunk);}
  if(count!==expected)throw Error('R2 media copy incomplete');
  return {sha256:hash.digest('hex'),size:count};
}
const xmlUnescape=s=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,v=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[v]);
export async function purgeR2Studio(studio,request=fetch){
  if(studio!=='cafe'&&!tenantRe.test(studio))throw Error('Invalid studio');
  const prefix=studio==='cafe'?'media/':'media/'+studio+'/';
  let token,loops=0;
  do{
    if(++loops>1000)throw Error('R2 purge pagination limit reached');
    const q={'list-type':'2',prefix,delimiter:'/',...(token?{'continuation-token':token}:{})};
    if(request===fetch)await (await import('./r2-budget.js')).reserve('a');
    const list=await request(presignR2('GET','',{},q,120),{redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!list.ok)throw Error('R2 media listing failed');
    const xml=await list.text();
    const keys=[...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map(m=>xmlUnescape(m[1]));
    for(const key of keys){
      if(!key.startsWith(prefix)||key.slice(prefix.length).includes('/')||!mediaLocation(key))throw Error('Unexpected R2 object key');
      const r=await request(r2URL('DELETE',key,mediaLocation(key),0,120),{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(30000)});
      if(!r.ok)throw Error('R2 media deletion failed');
    }
    const truncated=/<IsTruncated>true<\/IsTruncated>/.test(xml);
    token=truncated?xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1]:undefined;
    if(truncated&&!token)throw Error('R2 pagination token unavailable');
    if(token)token=xmlUnescape(token);
  }while(token);
}
