import http from 'node:http';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { capability, mediaLocation, MAX_MEDIA } from '../lib/windows-media.js';
const root=process.argv[2], port=Number(process.argv[3]||18766);
if(!root||!Number.isInteger(port))throw Error('Data root required');
const config=JSON.parse(fs.readFileSync(path.join(root,'media-delivery.json'),'utf8').replace(/^\uFEFF/,''));
if(!/^[a-f0-9]{64}$/.test(config.key))throw Error('Invalid media key');
const originSet=new Set(config.origins);
const media=path.join(root,'media'), staging=path.join(root,'uploads');
const safeDir=async dir=>{await fsp.mkdir(dir,{recursive:true});const s=await fsp.lstat(dir);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Unsafe storage directory');};
await safeDir(media);await safeDir(staging);
const filePath=async p=>{let pieces=p.split('/').slice(1);const filename=pieces.pop();let dir=media;for(const part of pieces){dir=path.join(dir,part);await safeDir(dir)}return path.join(dir,filename)};
const stat=async file=>{try{const s=await fsp.lstat(file);if(!s.isFile()||s.isSymbolicLink())throw Error('Unsafe media file');return s}catch(e){if(e.code==='ENOENT')return null;throw e}};
const digest=async file=>{const h=createHash('sha256');for await(const bytes of fs.createReadStream(file))h.update(bytes);return h.digest('hex')};
const reserve=Number.isSafeInteger(config.reserveBytes)&&config.reserveBytes>=0?config.reserveBytes:5*1024**3;
let reserved=0, active=0, purging=false;const writing=new Set();
const server=http.createServer(async(req,res)=>{
  const finish=(status,headers={})=>{res.writeHead(status,{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});res.end()};
  const origin=req.headers.origin;
  if(origin){if(!originSet.has(origin))return finish(403);res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Expose-Headers','Content-Length, Content-Range, X-Media-Sha256, Accept-Ranges')}
  if(active>=16)return finish(503);
  active++;let temp,lock,allocation=0, purgeLock=false;
  try{
    const u=new URL(req.url,'http://127.0.0.1'), p=u.pathname.slice(1);
    if(req.method==='GET'&&u.pathname==='/delivery-health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({service:'ligera-media-delivery',status:'ready'}))}
    if(req.method==='OPTIONS'&&mediaLocation(p)&&origin){return finish(204,{'Access-Control-Allow-Methods':'PUT, GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Range','Access-Control-Max-Age':'600'})}
    const method=req.method==='DELETE'?'PURGE':req.method;
    const mime=u.searchParams.get('m'), sz=u.searchParams.get('n'), exp=u.searchParams.get('e'), sig=u.searchParams.get('s');
    const purge=method==='PURGE';
    const validPurge=/^media\/(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/)?$/.test(p);
    if(!['PUT','GET','HEAD','PURGE'].includes(method)||(purge?!validPurge||mime!=='':!mediaLocation(p)||mediaLocation(p)!==mime)||!/^\d{1,12}$/.test(sz||'')||!/^\d{1,12}$/.test(exp||'')||!/^[a-f0-9]{64}$/.test(sig||''))return finish(403);
    const size=Number(sz), expiry=Number(exp), now=Math.floor(Date.now()/1000);
    if(expiry<now||expiry>now+3600||size>MAX_MEDIA||(method==='PUT'?size<1:size!==0))return finish(403);
    const valid=m=>timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(capability(config.key,m,p,mime,size,expiry),'hex'));
    if(!valid(method)&&!(method==='HEAD'&&valid('GET')))return finish(403);
    if(purge){
      if(writing.size||purging)return finish(409);
      purging=true;purgeLock=true;
      const dir=p==='media/'?media:path.join(media,p.split('/')[1]);
      try{await safeDir(dir);for(const e of await fsp.readdir(dir,{withFileTypes:true})){if(e.isFile()&&mediaLocation(p+e.name))await fsp.unlink(path.join(dir,e.name))}}catch(e){return finish(503)}
      return finish(204);
    }
    const file=await filePath(p);
    if(method==='PUT'){
      if(req.headers['content-type']!==mime||Number(req.headers['content-length'])!==size)return finish(400);
      if(purging||writing.has(file))return finish(409);
      writing.add(file);lock=file;
      if(await stat(file))return finish(409);
      const space=await fsp.statfs(root);
      if(space.bavail*space.bsize-reserved-size<reserve)return finish(507);
      allocation=size;reserved+=size;
      temp=path.join(staging,randomUUID()+'.delivery.tmp');
      let count=0;const hash=createHash('sha256');
      await pipeline(req,new Transform({transform(chunk,enc,cb){count+=chunk.length;if(count>size)return cb(Error('Too large'));hash.update(chunk);cb(null,chunk)}}),fs.createWriteStream(temp,{flags:'wx'}));
      if(count!==size)return finish(400);
      await fsp.link(temp,file);await fsp.unlink(temp);temp=null;
      return finish(201,{'X-Media-Sha256':hash.digest('hex')});
    }
    const s=await stat(file);if(!s)return finish(404);
    const headers={'Content-Type':mime,'Content-Length':s.size,'Accept-Ranges':'bytes'};
    if(method==='HEAD'){headers['X-Media-Sha256']=await digest(file);return finish(200,headers)}
    let start=0,end=s.size-1,status=200;
    if(req.headers.range){
      const m=String(req.headers.range).match(/^bytes=(\d*)-(\d*)$/);
      if(!m||(!m[1]&&!m[2]))return finish(416,{'Content-Range':'bytes */'+s.size});
      if(!m[1]){const suffix=Number(m[2]);if(suffix<1)return finish(416,{'Content-Range':'bytes */'+s.size});start=Math.max(0,s.size-suffix)}
      else{start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=s.size||end<start)return finish(416,{'Content-Range':'bytes */'+s.size});
      status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+s.size;headers['Content-Length']=end-start+1;
    }
    res.writeHead(status,{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});
    await pipeline(fs.createReadStream(file,{start,end}),res);
  }catch(e){if(!res.headersSent&&!res.destroyed)finish(e.code==='EEXIST'?409:503);else res.destroy()}
  finally{active--;reserved-=allocation;if(purgeLock)purging=false;if(lock)writing.delete(lock);if(temp)await fsp.unlink(temp).catch(()=>{})}
});
server.requestTimeout=1800000;server.headersTimeout=30000;server.keepAliveTimeout=5000;
server.listen(port,'127.0.0.1',()=>console.log('Ligera media delivery listening on loopback'));
