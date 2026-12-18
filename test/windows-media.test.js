import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { windowsURL, windowsConfig, mediaLocation } from '../lib/windows-media.js';
test('Windows capability service: transfer, checksum, range, tenant isolation, expiry and no overwrite',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'ligera-'));
 const key='a'.repeat(64), origin='https://signage.bonappetitcafe.co.uk', port=18786;
 await writeFile(path.join(root,'media-delivery.json'),JSON.stringify({key,origins:[origin],reserveBytes:0}));
 const child=spawn(process.execPath,['gateway/windows-media.mjs',root,String(port)],{stdio:['ignore','pipe','inherit']});
 try {
  await new Promise((resolve,reject)=>{let timeout=setTimeout(()=>reject(Error('Startup timeout')),5000);child.on('exit',()=>{clearTimeout(timeout);reject(Error('Server exited'))});child.stdout.once('data',()=>{clearTimeout(timeout);resolve()})});
  const local='http://127.0.0.1:'+port, cfg={origin:local,key};
  const p='media/'+randomUUID()+'/'+randomUUID()+'.png', mime='image/png', body=Buffer.from('sample media bytes');
  const url=(m,size=0,ttl=60)=>windowsURL(m,p,mime,size,ttl,cfg);
  assert.equal((await fetch(local+'/delivery-health')).status,200);
  assert.equal((await fetch(local+'/'+p)).status,403);
  assert.equal((await fetch(url('PUT',body.length),{method:'PUT',headers:{'Content-Type':mime,Origin:'https://evil.invalid'},body})).status,403);
  const upload=await fetch(url('PUT',body.length),{method:'PUT',headers:{'Content-Type':mime,Origin:origin},body});assert.equal(upload.status,201);
  assert.equal((await fetch(url('PUT',body.length),{method:'PUT',headers:{'Content-Type':mime},body})).status,409);
  const head=await fetch(url('HEAD'),{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('x-media-sha256'),createHash('sha256').update(body).digest('hex'));assert.equal(Number(head.headers.get('content-length')),body.length);
  const range=await fetch(url('GET'),{headers:{Range:'bytes=2-5',Origin:origin}});assert.equal(range.status,206);assert.equal(await range.text(),'mple');
  assert.equal((await fetch(url('GET',0,-1))).status,403);
  assert.equal((await fetch(url('GET').replace(p,p.replace(/media\/[a-f0-9-]+\//,'media/'+randomUUID()+'/')))).status,403);
  const wipe=windowsURL('PURGE',p.slice(0,p.lastIndexOf('/')+1),'',0,60,cfg);
  assert.equal((await fetch(wipe,{method:'DELETE'})).status,204);
  assert.equal((await fetch(url('GET'))).status,404);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(root,{recursive:true,force:true})}
});
