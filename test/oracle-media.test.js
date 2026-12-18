import assert from 'node:assert/strict';
import { test } from 'node:test';
import { oracleConfig, oracleWriteEnabled, oracleURL, capability, mediaLocation, MAX_MEDIA, oracleHead } from '../lib/oracle-media.js';
const cfg={origin:'https://media.bonappetitcafe.co.uk',key:'a'.repeat(64)};
const path='media/12345678-1234-1234-1234-123456789abc.mp4';
const mime='video/mp4';
test('signed capability binds method, exact path, content type, size and expiry',()=>{
  const u=new URL(oracleURL('PUT',path,mime,123,60,cfg));
  const expiry=Number(u.searchParams.get('e'));
  assert.equal(u.origin,cfg.origin);
  assert.equal(u.pathname,'/'+path);
  assert.equal(u.searchParams.get('s'),capability(cfg.key,'PUT',path,mime,123,expiry));
  assert.notEqual(u.searchParams.get('s'),capability(cfg.key,'GET',path,mime,0,expiry));
});
test('reject traversal, invalid media types, unsafe methods, oversized requests',()=>{
  assert.equal(mediaLocation('media/../file.mp4'),null);
  assert.throws(()=>oracleURL('GET','media/../file.mp4',mime,0,60,cfg));
  assert.throws(()=>oracleURL('GET',path,'image/png',0,60,cfg));
  assert.throws(()=>oracleURL('POST',path,mime,0,60,cfg));
  assert.throws(()=>oracleURL('PUT',path,mime,MAX_MEDIA+1,60,cfg));
  assert.throws(()=>oracleURL('PUT',path,mime,0,60,cfg));
});
test('verify Oracle HEAD metadata only on exact expected MIME and valid checksum',async()=>{
  const env={...process.env};
  try {
    process.env.ORACLE_MEDIA_URL=cfg.origin;process.env.ORACLE_MEDIA_KEY=cfg.key;
    const valid=await oracleHead(path,mime,async (url,options)=>{
      assert.equal(options.method,'HEAD');assert.equal(options.redirect,'error');
      return new Response(null,{status:200,headers:{'content-length':'123','content-type':mime,'x-media-sha256':'b'.repeat(64)}});
    });
    assert.equal(valid.size,123);assert.equal(valid.sha256,'b'.repeat(64));
    await assert.rejects(oracleHead(path,mime,async()=>new Response(null,{status:200,headers:{'content-length':'123','content-type':'image/png','x-media-sha256':'b'.repeat(64)}})));
  }finally {for(const k of ['ORACLE_MEDIA_URL','ORACLE_MEDIA_KEY']) if (env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}
});
test('write switch stays off unless explicitly set, rejects non-HTTPS origin',()=>{
  const env={...process.env};
  try{delete process.env.ORACLE_MEDIA_WRITE;assert.equal(oracleWriteEnabled(),false);
    process.env.ORACLE_MEDIA_URL='http://media.bonappetitcafe.co.uk';process.env.ORACLE_MEDIA_KEY=cfg.key;
    assert.equal(oracleConfig(),null);
    process.env.ORACLE_MEDIA_WRITE='1';assert.equal(oracleWriteEnabled(),true);
  }finally{for(const k of ['ORACLE_MEDIA_WRITE','ORACLE_MEDIA_URL','ORACLE_MEDIA_KEY']) if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}
});
