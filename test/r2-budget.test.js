import assert from 'node:assert/strict';
import {guard,inventory,caps,readCost} from '../lib/r2-budget.js';
for(const [k,limit] of Object.entries(caps)){
 guard(k,limit-1,1);
 assert.throws(()=>guard(k,limit,1),e=>e.status===429);
 assert.throws(()=>guard(k,limit-1,2),e=>e.status===429);
}
assert.equal(readCost({mime:'video/mp4'}),32);
let calls=0;
const page=async()=>new Response('<ListBucketResult><KeyCount>1</KeyCount><Contents><Size>100</Size></Contents>'+(calls===1?'<IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken>':'<IsTruncated>false</IsTruncated>')+'</ListBucketResult>');
assert.equal(await inventory(async k=>{assert.equal(k,'a');calls++},page,()=>''),200);
assert.equal(calls,2);
await assert.rejects(inventory(async()=>{},async()=>new Response('<error/>'),()=>''));