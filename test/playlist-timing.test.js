import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, update, activePlaylist } from '../lib/model.js';
import { playbackSeconds, playlistTiming, playlistActive, MAX_PLAYLIST_ITEMS } from '../lib/playlist-timing.js';
import { eligible } from '../lib/playback.js';
import { validateLoop } from '../src/wifi-media.js';
const assets=[{id:'image',mime:'image/png'},{id:'video',mime:'video/mp4'}];
test('automatic video has no fixed limit; automatic image has a safe default',()=>{
  assert.equal(playbackSeconds({seconds:null,mime:'video/mp4'}),null);
  assert.equal(playbackSeconds({seconds:null,mime:'image/png'}),10);
  assert.equal(playbackSeconds({seconds:5,mime:'video/mp4'}),5);
  assert.deepEqual(playlistTiming([{asset:'image',seconds:null},{asset:'video',seconds:null},{asset:'image',seconds:7}],assets),{seconds:17,fullVideos:1});
});
test('playlist accepts repeated assets, automatic durations and up to 500 entries',()=>{
  const state={...empty(),assets};
  const items=Array.from({length:MAX_PLAYLIST_ITEMS},()=>({asset:'video',seconds:null}));
  update(state,{action:'playlist',name:'Repeat',items},'p');
  assert.equal(state.playlists[0].items.length,500);
  assert.equal(state.playlists[0].items[499].seconds,null);
  assert.throws(()=>update(state,{action:'playlist',name:'Too many',items:[...items,items[0]]},'q'),/media items/);
  assert.throws(()=>update(state,{action:'playlist',name:'Invalid',items:[{asset:'image',seconds:0}]},'q'),/duration/);
});
test('playlist validity is inclusive by London date, falls back and can be cleared',()=>{
  const state={...empty(),assets};
  const items=[{asset:'image',seconds:null}];
  const validity={from:'2026-12-16',until:'2026-12-20',start:'08:00',end:'17:00',days:[]};
  update(state,{action:'playlist',name:'Default',items},'base');
  update(state,{action:'playlist',name:'Special',items,validity},'special');
  const sc={playlist:'base',rules:[{playlist:'special',start:'00:00',end:'00:00'}]};
  const at=s=>new Date(s);
  assert.equal(activePlaylist(sc,state.playlists,at('2026-12-16T09:00:00Z')).id,'special');
  assert.equal(activePlaylist(sc,state.playlists,at('2026-12-20T16:59:00Z')).id,'special');
  assert.equal(activePlaylist(sc,state.playlists,at('2026-12-20T17:00:00Z')).id,'base');
  assert.equal(activePlaylist(sc,state.playlists,at('2026-12-21T09:00:00Z')).id,'base');
  assert.equal(eligible({playlistRules:[validity]},'screen',at('2026-12-21T09:00:00Z')),false);
  assert.throws(()=>update(state,{action:'playlist',id:'special',name:'Special',items,validity:{...validity,until:'2026-12-15'}},'unused'),/end date/);
  update(state,{action:'playlist',id:'special',name:'Special',items},'unused');
  assert.deepEqual(state.playlists[1].validity,validity);
  update(state,{action:'playlist',id:'special',name:'Special',items,validity:null},'unused');
  assert.equal(playlistActive(state.playlists[1],at('2026-12-21T09:00:00Z')),true);
});
test('local Wi-Fi manifests retain automatic duration without requiring video metadata',()=>{
  const {loop}=validateLoop([{name:'Promo',mime:'video/mp4',seconds:null,size:100}]);
  assert.equal(loop[0].seconds,null);
});
