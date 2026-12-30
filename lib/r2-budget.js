import {database} from './database.js';
import {fail} from './model.js';
import {presignR2} from './r2-media.js';
export const caps={a:750000,b:7500000,bytes:5000000000};
export const readCost=a=>a.mime.startsWith('video/')?32:8;
export function guard(kind,used,n){
  if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(n)||n<1||used+n>caps[kind])
    fail('R2 '+({a:'writes and listings',b:'reads',bytes:'storage'})[kind]+' paused at the configured safety limit.',429);
}
// Serialize reservations across instances. A rolling 31 days covers calendar-month boundaries.
export async function reserve(kind,n=1,inventory=0){
 const client=await database().connect();
 try{
   await client.query('BEGIN');
   await client.query('SELECT pg_advisory_xact_lock($1)',[715401+['a','b','bytes'].indexOf(kind)]);
   const metric='r2.guard.'+kind;
   const window=kind==='bytes'?'2 hours':'31 days';
   const result=await client.query("SELECT COALESCE(sum(total),0)::text AS total FROM signage_usage WHERE metric=$1 AND bucket>=date_trunc('hour',now())-$2::interval",[metric,window]);
   guard(kind,Number(result.rows[0].total)+inventory,n);
   await client.query("INSERT INTO signage_usage(bucket,metric,total) VALUES(date_trunc('hour',now()),$1,$2) ON CONFLICT(bucket,metric) DO UPDATE SET total=signage_usage.total+excluded.total",[metric,n]);
   await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
 finally{client.release();}
}
export async function inventory(count=reserve,request=fetch,sign=presignR2){
 let token,total=0;
 for(let page=0;page<1000;page++){
   await count('a');
   const q={'list-type':'2',...(token?{'continuation-token':token}:{})};
   const response=await request(sign('GET','',{},q,60),{redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!response.ok)fail('Cannot verify R2 storage. Upload paused.',503);
   const xml=await response.text();
   const sizes=[...xml.matchAll(/<Size>([0-9]+)<\/Size>/g)];
   if(!xml.includes('</ListBucketResult>')||Number(xml.match(/<KeyCount>(\d+)<\/KeyCount>/)?.[1])!==sizes.length)
     fail('Cannot verify R2 inventory. Upload paused.',503);
   for(const m of sizes)total+=Number(m[1]);
   if(xml.includes('<IsTruncated>false</IsTruncated>'))return total;
   token=xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/)?.[1]?.replace(/&amp;/g,'&');
   if(!token)break;
 }
 fail('R2 inventory incomplete. Upload paused.',503);
}
export async function reserveUpload(size){
 const bytes=await inventory();
 // Temporary reservations also cover concurrent, abandoned and still-valid upload URLs.
 await reserve('bytes',size,bytes);
 await reserve('a');
}
