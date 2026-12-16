import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { Transform, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
const root=process.argv[2], mode=process.argv[3]||'copy';
const origin='https://signage.bonappetitcafe.co.uk';
const token=process.env.LIGERA_MIGRATION_TOKEN;
if(!root||!['copy','one','all'].includes(mode)||!token)throw Error('Migration configuration missing');
delete process.env.LIGERA_MIGRATION_TOKEN;
const conf=JSON.parse(fs.readFileSync(path.join(root,'media-delivery.json'),'utf8').replace(/^\uFEFF/,''));
const MAX=250*1024**2;
async function call(body){
 const r=await fetch(origin+'/api/media-migration',{method:'POST',headers:{'Content-Type':'application/json','x-access-token':token},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(120000)});
 if(!r.ok)throw Error('Cloud migration request rejected ('+r.status+').');
 return r.json();
}
async function localHead(pathname,mime){
 const {windowsURL}=await import('../lib/windows-media.js');
 return fetch(windowsURL('HEAD',pathname,mime,0,120,{origin:'http://127.0.0.1:18766',key:conf.key}),{method:'HEAD',redirect:'error'});
}
const plan=await call({action:'studios'});
let copied=0, switched=0, failed=0;
for(const studio of plan.studios){
 const list=await call({action:'list',studio:studio.id});
 for(const asset of list.assets){
  if(asset.storage!=='blob')continue;
  const args={studio:studio.id,id:asset.id};
  const temp=path.join(root,'uploads',randomUUID()+'.migration.tmp');
  try{
   const source=await call({action:'source',...args});
   const u=new URL(source.url);
   if(u.protocol!=='https:'||!u.hostname.endsWith('.blob.vercel-storage.com')||u.username||u.password)throw Error('Unexpected source host.');
   const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(1800000)});
   if(!r.ok||!r.body||r.headers.get('content-type')?.split(';')[0]!==source.mime)throw Error('Blob download unavailable or MIME differs.');
   const info=await fsp.statfs(root);
   const free=info.bavail*info.bsize;if(free<5*1024**3+2*MAX)throw Error('Insufficient free disk space.');
   let size=0;const hash=createHash('sha256');
   await pipeline(Readable.fromWeb(r.body),new Transform({transform(chunk,_,cb){size+=chunk.length;if(size>MAX)return cb(Error('File exceeds limit'));hash.update(chunk);cb(null,chunk)}}),fs.createWriteStream(temp,{flags:'wx'}));
   if(size<1)throw Error('Empty Blob source.');
   const sha256=hash.digest('hex');
   let head=await localHead(source.path,source.mime);
   if(head.status===404){
    const target=await call({action:'prepare',...args,size});
    const up=new URL(target.uploadUrl);
    if(up.protocol!=='https:'||up.pathname!=='/'+source.path)throw Error('Unexpected Windows target.');
    const upload=await fetch('http://127.0.0.1:18766'+up.pathname+up.search,{method:'PUT',headers:{'Content-Type':source.mime,'Content-Length':String(size)},body:fs.createReadStream(temp),duplex:'half',redirect:'error',signal:AbortSignal.timeout(1800000)});
    if(upload.status!==201)throw Error('Local Windows upload failed ('+upload.status+').');
    head=await localHead(source.path,source.mime);
   }
   if(!head.ok||Number(head.headers.get('content-length'))!==size||head.headers.get('x-media-sha256')!==sha256)throw Error('Windows copy checksum differs; no cutover.');
   copied++;console.log('Verified copy: '+asset.name);
   if(mode!=='copy'){
    const out=await call({action:'commit',...args,size,sha256});
    if(!out.migrated&&!out.alreadyMigrated)throw Error('Cloud cutover not confirmed.');
    switched++;console.log('Switched: '+asset.name);
   }
   if(mode==='one'){console.log('One asset switched; verify playback before migrating all.');console.log(JSON.stringify({copied,switched,failed}));process.exitCode=0;break}
  }catch(e){failed++;console.error('Failed: '+asset.name+' - '+(e.message||'Unknown failure').replace(/https?:\/\/\S+/g,'[URL hidden]'))}
  finally{await fsp.unlink(temp).catch(()=>{})}
 }
 if(mode==='one'&&switched)break;
}
console.log(JSON.stringify({copied,switched,failed,originalBlobFilesDeleted:0}));
if(failed)process.exitCode=1;
