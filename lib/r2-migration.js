import {reserve,reserveUpload} from './r2-budget.js';
import { get as readMedia } from './storage.js';
// Admin-only copy and CAS cutover. Old Blob bytes and original metadata stay intact.
import {createHash} from 'node:crypto';
import { directory } from './accounts.js';
import { readForUpdate, writeSnapshot } from './workspace-store.js';
import { validMedia, workspacePath, home } from './studios.js';
import { fail } from './model.js';
import { r2Config, r2URL, r2Head, r2Digest, mediaLocation, MAX_MEDIA } from './r2-media.js';
export async function migrateMedia(req,{mediaURL}){
  if(!r2Config())fail('Cloudflare R2 is not configured.',503);
  const b=req.body, dir=await directory({headers:req.headers,method:'GET'});
  if(b.action==='studios')return {studios:dir.studios.map(s=>({id:s.id,name:s.name}))};
  const studio=dir.studios.find(s=>s.id===b.studio);
  if(!studio||studio.purging)fail('Studio is not available for migration.',404);
  const path=workspacePath(studio.id), snapshot=await readForUpdate(path);
  if(b.action==='list')return {assets:(snapshot?.data.assets||[]).filter(a=>validMedia(studio.id,a.path)&&mediaLocation(a.path)===a.mime).map(a=>({id:a.id,name:a.name,path:a.path,mime:a.mime,storage:a.storage||'blob',canRollback:a.r2Migrated===true}))};
  const asset=snapshot?.data.assets.find(a=>a.id===b.id);
  if(!asset||!validMedia(studio.id,asset.path)||mediaLocation(asset.path)!==asset.mime)fail('Media asset not found.',404);
  if(b.action==='rollback'){
    if(asset.storage!=='r2'||asset.r2Migrated!==true)fail('No retained Blob source for this asset.',409);
    delete asset.storage;delete asset.r2Migrated;
    await writeSnapshot(path,snapshot.data,snapshot);
    return {rolledBack:true};
  }
  if(asset.storage==='r2')return {alreadyMigrated:true};
  if(asset.storage)fail('Unknown source provider.',409);
  if(b.action==='source'||b.action==='copyOne'){
    if(asset.url){
      let u;try{u=new URL(asset.url)}catch{fail('Invalid source URL.')}
      if(u.protocol!=='https:'||!u.hostname.endsWith('.blob.vercel-storage.com')||u.pathname!=='/'+asset.path||u.username||u.password)fail('Unexpected Blob source.');
    }
    if(b.action==='source')return {url:asset.url||await mediaURL(asset.path),path:asset.path,mime:asset.mime};
    let stage='Blob link';
    try {
      stage='Blob read';
      let source;
      if(asset.url)source=await fetch(asset.url,{redirect:'error',signal:AbortSignal.timeout(30000),cache:'no-store'});
      else {
        const file=await readMedia(asset.path,{access:'private',useCache:false});
        if(!file?.stream)return {blocked:'No private Blob file'};
        source=new Response(file.stream,{status:file.statusCode||200,headers:{'content-type':file.blob.contentType,'content-length':String(file.blob.size)}});
      }
      if(source.status!==200)return {blocked:stage+' HTTP '+source.status};
      if(source.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==asset.mime)return {blocked:'Source type mismatch'};
      const hash=createHash('sha256'), chunks=[];
      let size=0;
      for await(const chunk of source.body){
        size+=chunk.length;
        if(size>MAX_MEDIA)return {blocked:'File too large'};
        hash.update(chunk);chunks.push(chunk);
      }
      if(!size || (source.headers.has('content-length') && !source.headers.has('content-encoding') && Number(source.headers.get('content-length'))!==size))return {blocked:'Incomplete source'};
      stage='R2 upload';
      await reserveUpload(size);
      const put=await fetch(r2URL('PUT',asset.path,asset.mime,size,300),{method:'PUT',redirect:'error',signal:AbortSignal.timeout(45000),headers:{'content-length':String(size),'content-type':asset.mime,'if-none-match':'*'},body:Buffer.concat(chunks,size)});
      if(!put.ok&&put.status!==412)return {blocked:stage+' HTTP '+put.status};
      stage='R2 verification';
      await reserve('b');
      const check=await r2Digest(asset.path,asset.mime,size);
      if(check.size!==size||check.sha256!==hash.digest('hex'))return {blocked:'Checksum mismatch'};
      stage='Workspace changed, retry';
      asset.storage='r2';asset.r2Migrated=true;
      await writeSnapshot(path,snapshot.data,snapshot);
      return {migrated:true};
    } catch (e) {if(e.status===429)throw e;return {blocked:stage+(stage==='Blob read' && /^Blob[A-Za-z]+Error$/.test(e.name)?' '+e.name:'')};}
  }
  if(b.action==='prepare'){
    if(!Number.isSafeInteger(b.size)||b.size<1||b.size>MAX_MEDIA)fail('Invalid source size.');
    await reserveUpload(b.size);
    return {uploadUrl:r2URL('PUT',asset.path,asset.mime,b.size,1800)};
  }
  if(b.action==='verify'||b.action==='commit'){
    if(!Number.isSafeInteger(b.size)||b.size<1||b.size>MAX_MEDIA||!(/^[a-f0-9]{64}$/).test(b.sha256||''))fail('Invalid verification data.');
    await reserve('b',2);
    const h=await r2Head(asset.path,asset.mime);
    if(h.size!==b.size)fail('Cloudflare R2 size mismatch.',409);
    const m=await r2Digest(asset.path,asset.mime,b.size);
    if(m.sha256!==b.sha256||m.size!==b.size)fail('Cloudflare R2 copy failed checksum verification.',409);
    if(b.action==='verify')return {verified:true};
    asset.storage='r2';asset.r2Migrated=true;
    await writeSnapshot(path,snapshot.data,snapshot);
    return {migrated:true};
  }
  fail('Unknown migration action.');
}

