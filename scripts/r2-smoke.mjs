// Opt-in preview-only storage check. Never logs signed URLs or credentials.
import {randomUUID,createHash} from 'node:crypto';
import {r2Config,r2URL,r2Head,r2Digest} from '../lib/r2-media.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.R2_SMOKE_TEST!=='1')process.exit(0);
const config=r2Config();
if(!config){console.error('R2 smoke: configuration missing');process.exit(1);}
const path='media/'+randomUUID()+'.png',mime='image/png';
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4WqcKAAQEAZlT26jFAAAAAElFTkSuQmCC','base64');
const origin='https://signage.bonappetitcafe.co.uk';
let created=false,step='preflight',failure;
try{
 const url=r2URL('PUT',path,mime,image.length,120,config);
 const pre=await fetch(url,{method:'OPTIONS',headers:{origin,'access-control-request-method':'PUT','access-control-request-headers':'content-type,if-none-match'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!pre.ok||pre.headers.get('access-control-allow-origin')!==origin)throw Error('CORS failed');
 step='write';
 const put=()=>fetch(url,{method:'PUT',body:image,headers:{'content-type':mime,'content-length':String(image.length),'if-none-match':'*',origin},redirect:'error',signal:AbortSignal.timeout(20000)});
 const response=await put();
 if(!response.ok)throw Error('PUT status '+response.status);
 created=true;
 step='create-only';
 if((await put()).status!==412)throw Error('Object overwrite was not rejected');
 step='metadata';
 const info=await r2Head(path,mime);
 if(info.size!==image.length)throw Error('HEAD mismatch');
 step='checksum';
 const actual=await r2Digest(path,mime,image.length);
 if(actual.sha256!==createHash('sha256').update(image).digest('hex'))throw Error('SHA mismatch');
 step='range';
 const read=r2URL('GET',path,mime,0,120,config);
 const part=await fetch(read,{headers:{range:'bytes=0-7',origin},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(part.status!==206||part.headers.get('access-control-allow-origin')!==origin||!(Buffer.from(await part.arrayBuffer())).equals(image.subarray(0,8)))throw Error('Range/CORS mismatch');
 step='private access';
 const unsigned=await fetch(read.split('?')[0],{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(unsigned.ok)throw Error('Unsigned access permitted');
}catch(e){failure=step+': '+(e.message.match(/^[A-Za-z0-9 :/.-]{1,90}$/)?e.message:'request failed');}
finally{
 if(created){
  try{
   const res=await fetch(r2URL('DELETE',path,mime,0,120,config),{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!res.ok)throw Error('cleanup failed');
  }catch{failure=(failure?failure+'; ':'')+'test-object cleanup failed';}
 }
}
if(failure){console.error('R2 smoke FAIL: '+failure);process.exit(1);}
console.log('R2 smoke PASS: private access, CORS, create-only upload, SHA-256, byte ranges, cleanup.');
