import { createHmac } from 'node:crypto';
import { fail, types } from './model.js';
export function oracleConfigured(env=process.env) {
  try {
    const u=new URL(env.ORACLE_MEDIA_URL);
    return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&/^[a-f0-9]{64}$/i.test(env.ORACLE_MEDIA_KEY||'');
  } catch {return false;}
}
export function oracleURL(method,path,mime,size=0,ttl=3600,env=process.env,now=Date.now()) {
  if(!oracleConfigured(env)) fail('Oracle media gateway is not configured.',503);
  if(!Object.hasOwn(types,mime)||!/^media\/(?:[a-f0-9-]{36}\/)?[a-f0-9-]{36}\.(jpg|png|webp|gif|avif|mp4|webm)$/.test(path)||!path.endsWith('.'+types[mime]))fail('Invalid media file.');
  const exp=Math.floor(now/1000)+ttl;
  const canonical=[method,path,exp,size,mime].join('\n');
  const sig=createHmac('sha256',Buffer.from(env.ORACLE_MEDIA_KEY,'hex')).update(canonical).digest('hex');
  const url=new URL('/'+path,env.ORACLE_MEDIA_URL);
  url.search=new URLSearchParams({exp:String(exp),size:String(size),mime,sig}).toString();
  return url.href;
}
export async function oracleHead(path,mime) {
  const response=await fetch(oracleURL('HEAD',path,mime,0,60),{method:'HEAD',signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!response.ok)fail(response.status===404?'Media not found on Oracle. Retry the upload.':'Oracle media gateway is unavailable.',response.status===404?404:503);
  const size=Number(response.headers.get('content-length'));
  if(response.headers.get('content-type')!==mime||!Number.isSafeInteger(size)||size<1||size>250*1024*1024)fail('Oracle media metadata does not match the file.');
  return {pathname:path,contentType:mime,size};
}
export async function oracleDelete(path,mime) {
  const response=await fetch(oracleURL('DELETE',path,mime,0,60),{method:'DELETE',signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!response.ok&&response.status!==404)fail('Oracle media deletion failed.',503);
}
