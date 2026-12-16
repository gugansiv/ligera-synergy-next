import test from 'node:test';
import assert from 'node:assert/strict';
import {retryUploadAuthorization,uploadFailure} from '../lib/upload-recovery.js';
const http=(status,message='')=>Object.assign(Error(message),{status});
test('temporary authorization errors retry with bounded backoff before transfer',async()=>{
  let attempts=0;const waits=[];
  const result=await retryUploadAuthorization(async()=>{if(++attempts<3)throw http(502);return 'token';},()=>true,()=>{},async ms=>waits.push(ms));
  assert.equal(result,'token');assert.equal(attempts,3);assert.deepEqual(waits,[800,1600]);
});
test('permanent storage and access errors never retry',async()=>{
  for(const status of [401,403,413,415,429,503]){
    let attempts=0;await assert.rejects(retryUploadAuthorization(async()=>{attempts++;throw http(status);},()=>true,()=>{},async()=>{}));assert.equal(attempts,1);
  }
});
test('retry stops if studio changes',async()=>{
  let current=true,attempts=0;
  await assert.rejects(retryUploadAuthorization(async()=>{attempts++;throw http(502);},()=>current,()=>{},async()=>{current=false;}),/Session or business changed/);
  assert.equal(attempts,1);
});
test('error messages distinguish failure classes and avoid exposing tokens',()=>{
  assert.match(uploadFailure(http(429)),/Storage limit/);
  assert.match(uploadFailure(http(503)),/configuration/);
  assert.match(uploadFailure(http(403)),/Access expired/);
  assert.match(uploadFailure(http(500),true),/without uploading again/);
  assert.doesNotMatch(uploadFailure(Error('secret raw token abc')),/abc/);
});
