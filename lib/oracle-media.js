import { createHmac } from 'node:crypto';
const UUID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const mediaTypes={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp4:'video/mp4',webm:'video/webm'};
const pathRe=new RegExp('^media/(?:'+UUID+'/)?'+UUID+'\\.('+Object.keys(mediaTypes).join('|')+')$');
const scopeRe=new RegExp('^media/(?:'+UUID+'/)?$');
export const MAX_MEDIA=250*1024*1024;
export function mediaLocation(path) {
  const m=typeof path==='string'&&path.match(pathRe);
  return m?mediaTypes[m[1]]:null;
}
export function oracleConfig() {
  const raw=process.env.ORACLE_MEDIA_URL?.trim(), key=process.env.ORACLE_MEDIA_KEY?.trim();
  if(!raw&&!key)return null;
  let u;try{u=new URL(raw)}catch{return null}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!/^([a-f0-9]{64})$/.test(key||''))return null;
  return {origin:u.origin,key};
}
export function oracleWriteEnabled(){
  return process.env.ORACLE_MEDIA_WRITE==='1';
}
export function capability(key,method,path,mime,size,expiry) {
  return createHmac('sha256',Buffer.from(key,'hex')).update([method,path,mime,size,expiry].join('\n')).digest('hex');
}
export function oracleURL(method,path,mime='',size=0,ttl=1800,config=oracleConfig()) {
  if(!config)throw Error('Oracle media endpoint not configured');
  if(method==='PURGE'?(!scopeRe.test(path)||mime||size):(!mediaLocation(path)||mediaLocation(path)!==mime))throw Error('Invalid Oracle media path');
  if(!['PUT','GET','HEAD','PURGE'].includes(method)||!Number.isSafeInteger(size)||size<0||size>MAX_MEDIA|| (method==='PUT'?size===0:size!==0))throw Error('Invalid media capability');
  const expiry=Math.floor(Date.now()/1000)+ttl;
  const q=new URLSearchParams({m:mime,n:String(size),e:String(expiry),s:capability(config.key,method,path,mime,size,expiry)});
  return config.origin+'/'+path+'?'+q;
}
export async function oracleHead(path,mime,request=fetch) {
  const r=await request(oracleURL('HEAD',path,mime,0,60),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('Oracle media verification failed');
  const size=Number(r.headers.get('content-length')), sha256=r.headers.get('x-media-sha256');
  if(!Number.isSafeInteger(size)||size<1||size>MAX_MEDIA||r.headers.get('content-type')!==mime||!/^[a-f0-9]{64}$/.test(sha256||''))throw Error('Invalid Oracle media metadata');
  return {pathname:path,contentType:mime,size,sha256};
}
export async function purgeOracleStudio(studio,request=fetch){
  const path=studio==='cafe'?'media/':'media/'+studio+'/';
  const r=await request(oracleURL('PURGE',path,'',0,120),{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw Error('Oracle storage deletion failed');
}

