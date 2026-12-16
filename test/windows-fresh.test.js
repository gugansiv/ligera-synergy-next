import {test} from 'node:test';
import assert from 'node:assert/strict';
import { prepareWindowsWorkspace, visibleWorkspace, windowsFreshEnabled } from '../lib/windows-fresh.js';
test('fresh launch hides old binary media and removes old playlist slots but preserves screens and programs',()=>{
 const source={assets:[{id:'old',mime:'image/png',path:'media/old.png',url:'https://old.blob.vercel-storage.com/media/old.png'},{id:'old2',mime:'video/mp4',path:'media/old.mp4'},{id:'new',mime:'image/png',storage:'windows',path:'media/new.png'},{id:'text',mime:'text/plain',text:'Welcome'}],
 playlists:[{id:'p',name:'Breakfast',items:[{asset:'old'},{asset:'new'},{asset:'text'}],display:{logo:'old',side:'old2',bottom:'new',layout:'split'}},{id:'q',items:[{asset:'old2'}]}],screens:[{id:'screen',playlist:'p',key:'unchanged',rules:[{playlist:'q'}]}],broadcast:{id:'b'}};
 const actual=prepareWindowsWorkspace(source,true);
 assert.deepEqual(actual.assets.map(a=>a.id),['new','text']);
 assert.deepEqual(actual.playlists[0].items.map(i=>i.asset),['new','text']);
 assert.deepEqual(actual.playlists[0].display,{bottom:'new',layout:'split'});
 assert.deepEqual(actual.playlists[1].items,[]);
 assert.deepEqual(actual.screens,source.screens);
 assert.deepEqual(actual.broadcast,source.broadcast);
 assert.deepEqual(actual.legacyMedia.assets.map(a=>a.id),['old','old2']);
 assert.deepEqual(actual.legacyMedia.playlists,source.playlists);
 assert.equal('legacyMedia' in visibleWorkspace(actual),false);
 assert.deepEqual(prepareWindowsWorkspace(actual,true),actual);
 assert.equal(source.assets.length,4);
 assert.equal(prepareWindowsWorkspace(source,false),source);
 assert.equal(windowsFreshEnabled({WINDOWS_MEDIA_FRESH:'1'}),true);
});
