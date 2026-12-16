import test from 'node:test';
import assert from 'node:assert/strict';
import {validAvatar} from '../lib/avatar.js';
import {cropRect} from '../src/profile-avatar.js';
import {profile} from '../lib/accounts.js';
import {session} from '../lib/auth.js';
// Real 160 × 160 JPEG generated with Pillow; verified against the production validator.
const photo='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCACgAKADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAUG/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AqgGfXAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH/9k=';
test('avatar accepts bounded JPEG, rejects arbitrary content and supports removal',()=>{
 assert.ok(validAvatar(photo));assert.ok(validAvatar(null));
 for(const invalid of [undefined,'https://example.com/a.jpg','data:image/svg+xml;base64,PHN2Zz4=',photo.slice(0,-8),photo+'AAAA','data:image/jpeg;base64,'+'A'.repeat(24000)])assert.equal(validAvatar(invalid),false);
 const bytes=Buffer.from(photo.split(',')[1],'base64');
 const sof=bytes.indexOf(Buffer.from([255,192]));
 bytes.writeUInt16BE(5000,sof+5);
 assert.equal(validAvatar('data:image/jpeg;base64,'+bytes.toString('base64')),false);
});
test('profile update changes only the signed-in account and preserves photo unless explicitly removed',async()=>{
 process.env.SIGNAGE_SECRET='avatar-test-secret';
 const owner={id:'12345678-0000-4000-8000-000000000001',username:'owner',displayName:'Owner',version:1,enabled:true,founder:true,business:'Cafe'};
 const other={id:'12345678-0000-4000-8000-000000000002',username:'team',version:1,enabled:true};
 let users=[owner,other],version=1;
 const storage={head:async()=>({etag:String(version)}),get:async()=>({stream:new Response(JSON.stringify(users)).body,blob:{etag:'W/'+version}}),put:async(path,value,opts)=>{assert.equal(path,'studio/accounts.json');assert.equal(opts.access,'private');assert.equal(opts.ifMatch,String(version));users=JSON.parse(value);version++;}};
 const token=session(Date.now(),'member_'+owner.id+'_1');
 const request=(method,body)=>({method,headers:{'x-access-token':token},body});
 const res={json:v=>v};
 await profile(request('POST',{username:'owner',version:'W/1',avatar:photo,id:other.id}),res,storage);
 assert.equal(users[0].avatar,photo);assert.equal(users[1].avatar,undefined);
 assert.equal((await profile(request('GET'),res,storage)).avatar,photo);
 await profile(request('POST',{username:'owner',version:'W/2',displayName:'Updated'}),res,storage);
 assert.equal(users[0].avatar,photo);
 await assert.rejects(profile(request('POST',{username:'owner',version:'W/3',avatar:'bad'}),res,storage),{status:400});
 await profile(request('POST',{username:'owner',version:'W/3',avatar:null}),res,storage);
 assert.equal(users[0].avatar,undefined);
});

test('crop positioning and zoom keep the crop inside the original image',()=>{
 assert.deepEqual(cropRect(800,400),{x:200,y:0,side:400});
 assert.deepEqual(cropRect(800,400,2,100,0),{x:600,y:0,side:200});
 assert.deepEqual(cropRect(400,800,2,0,100),{x:0,y:600,side:200});
 assert.deepEqual(cropRect(400,400,10,150,-10),{x:300,y:0,side:100});
 assert.throws(()=>cropRect(0,400));
});

