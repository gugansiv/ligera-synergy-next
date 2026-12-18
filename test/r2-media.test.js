import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {r2Config,r2WriteEnabled,r2URL,r2Head,r2Digest,mediaLocation,MAX_MEDIA,presignR2} from '../lib/r2-media.js';
const cfg={account:'a'.repeat(32),bucket:'ligera-media',access:'b'.repeat(32),secret:'c'.repeat(64)};
const path='media/12345678-1234-1234-1234-123456789abc.mp4';
const mime='video/mp4';
function env(fn){
  const vars={R2_ACCOUNT_ID:cfg.account,R2_BUCKET:cfg.bucket,R2_ACCESS_KEY_ID:cfg.access,R2_SECRET_ACCESS_KEY:cfg.secret};
  const old=Object.fromEntries(Object.keys(vars).map(k=>[k,process.env[k]]));Object.assign(process.env,vars);
  return Promise.resolve().then(fn).finally(()=>{for(const k of Object.keys(vars))if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];});
}
test('private scoped signed capability binds required upload headers and expiry',()=>{
 const u=new URL(r2URL('PUT',path,mime,42,1800,cfg));
 assert.equal(u.hostname,cfg.account+'.r2.cloudflarestorage.com');
 assert.equal(u.pathname,'/'+cfg.bucket+'/'+path);
 assert.equal(u.searchParams.get('X-Amz-SignedHeaders'),'content-length;content-type;host;if-none-match');
 assert.equal(u.searchParams.get('X-Amz-Expires'),'1800');
 assert.match(u.searchParams.get('X-Amz-Signature'),/^[a-f0-9]{64}$/);
 assert.ok(!u.href.includes(cfg.secret));
 assert.throws(()=>r2URL('PUT',path,mime,MAX_MEDIA+1,30,cfg));
 assert.throws(()=>r2URL('PUT',path,'image/jpeg',1,30,cfg));
 assert.throws(()=>r2URL('GET','media/../bad.mp4',mime,0,30,cfg));
 assert.equal(mediaLocation(path),mime);
});
test('deterministic signature, different capability conditions produce different signatures',()=>{
 const d=new Date('2026-12-18T12:00:00Z');
 const a=presignR2('GET',path,{}, {},120,cfg,d);
 assert.equal(a,presignR2('GET',path,{}, {},120,cfg,d));
 assert.notEqual(a,presignR2('HEAD',path,{}, {},120,cfg,d));
 assert.notEqual(a,presignR2('GET',path,{}, {},60,cfg,d));
 assert.equal(new URL(a).searchParams.get('X-Amz-Date'),'20261218T120000Z');
});
test('metadata and streaming verification reject bad lengths / MIME',async()=>env(async()=>{
 assert.deepEqual(r2Config(),cfg);
 const body=Buffer.from('sample data');
 const mock=async()=>new Response(body,{headers:{'content-type':mime,'content-length':String(body.length)}});
 assert.equal((await r2Head(path,mime,mock)).size,body.length);
 assert.equal((await r2Digest(path,mime,body.length,mock)).sha256,createHash('sha256').update(body).digest('hex'));
 await assert.rejects(r2Digest(path,mime,body.length+1,mock));
 const malformed=async()=>new Response(body,{headers:{'content-type':'image/png','content-length':String(body.length)}});
 await assert.rejects(r2Head(path,mime,malformed));
}));
test('new writes disabled unless explicitly enabled',()=>{
 const old=process.env.R2_MEDIA_WRITE;try{delete process.env.R2_MEDIA_WRITE;assert.equal(r2WriteEnabled(),false);process.env.R2_MEDIA_WRITE='1';assert.equal(r2WriteEnabled(),true);}
 finally{if(old===undefined)delete process.env.R2_MEDIA_WRITE;else process.env.R2_MEDIA_WRITE=old;}
});
