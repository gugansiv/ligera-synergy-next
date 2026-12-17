import test from 'node:test';
import assert from 'node:assert/strict';
import { activeProgram, activePlaylist, update } from '../lib/model.js';
import { mixedSlot, advanceMixed, eligible } from '../lib/playback.js';
import { daySegments } from '../src/planner.js';

const regular={id:'regular',name:'Regular',items:Array.from({length:14},(_,i)=>({asset:'r'+(i+1),seconds:10})),validity:{start:'08:00',end:'17:00',days:[]},display:{orientation:'portrait'}};
const campaign={id:'campaign',name:'Offers',items:[{asset:'c1',seconds:null},{asset:'c2',seconds:15}]};
const state=()=>({assets:[],playlists:[regular,campaign],screens:[{id:'s',name:'Screen',playlist:'regular'}]});
const date=t=>new Date('2026-12-17T'+t+':00Z');
const rule={playlist:'campaign',mode:'mixed',every:5,start:'08:00',end:'17:00',days:[]};
function configured(){
  const s=state();update(s,{action:'campaign',name:'Offers',targets:['s'],rule});
  return s;
}
test('mixed campaign is persisted only on intended screen and activates only during overlap',()=>{
  const s=configured(), sc=s.screens[0];
  assert.equal(sc.rules[0].every,5);
  const p=activeProgram(sc,s.playlists,date('09:00'));
  assert.equal(p.playlist.id,'regular');assert.equal(p.campaign.playlist.id,'campaign');
  assert.equal(p.playlist.display.orientation,'portrait');
  assert.equal(activeProgram(sc,s.playlists,date('07:59')).campaign,undefined);
  assert.equal(activeProgram(sc,s.playlists,date('17:00')).campaign,undefined);
  assert.equal(eligible(campaign.items[0],'s',date('17:00')),true);
  assert.equal(eligible({...campaign.items[0],playlistRules:[rule]},'s',date('17:00')),false);
  assert.equal(activePlaylist(sc,s.playlists,date('10:00')).id,'regular');
  const segment=daySegments(sc,s.playlists,'2026-12-17').find(x=>x.start===480);
  assert.match(segment.campaign,/every 5 slides/);assert.equal(segment.conflict,false);
});
test('mixed campaign uses lower priority regular schedule rather than replacing it',()=>{
  const s=configured(),sc=s.screens[0];
  sc.playlist=null;sc.rules.push({playlist:'regular',start:'08:00',end:'17:00',days:[]});
  assert.equal(activeProgram(sc,s.playlists,date('12:00')).campaign.rule.every,5);
  assert.equal(activeProgram(sc,s.playlists,date('12:00')).playlist.id,'regular');
  assert.equal(daySegments(sc,s.playlists,'2026-12-17').find(x=>x.start===480).conflict,false);
  sc.rules.reverse();
  assert.equal(activeProgram(sc,s.playlists,date('12:00')).campaign,undefined);
});
test('exact intervals of 3 and 5 continue over 14-slide wrap; campaign items rotate',()=>{
  for(const every of [3,5]){
    let cursor={index:0,regular:0,adIndex:0}, shown=[],run=0,ads=0;
    for(let i=0;i<75;i++){
      const slot=mixedSlot(cursor,regular.items,campaign.items,every,true);
      shown.push(slot.item.asset);
      if(slot.campaign){assert.equal(run,every);assert.equal(slot.item.asset,'c'+(ads%2+1));run=0;ads++;}
      else run++;
      cursor=advanceMixed(cursor,slot,true,regular.items.length);
    }
    const normal=shown.filter(x=>x.startsWith('r'));
    assert.deepEqual(normal.slice(12,17),['r13','r14','r1','r2','r3']);
  }
});
test('custom interval works with any playlist length and without eligible ads',()=>{
  let cursor={index:0,regular:0,adIndex:0};
  const items=[regular.items[0]];
  for(let i=0;i<7;i++){
    const slot=mixedSlot(cursor,items,campaign.items,7,true);assert.equal(slot.campaign,false);
    cursor=advanceMixed(cursor,slot,true,1);
  }
  assert.equal(mixedSlot(cursor,items,campaign.items,7,true).campaign,true);
  assert.equal(mixedSlot(cursor,items,[],7,true).campaign,false);
});
test('non-looping regular playback ends without forced extra campaign',()=>{
  let cursor={index:0,regular:0,adIndex:0},count=0;
  while(true){
    const slot=mixedSlot(cursor,regular.items,campaign.items,5,false);if(!slot)break;
    count++;cursor=advanceMixed(cursor,slot,false,regular.items.length);
    assert.ok(count<30);
  }
  assert.equal(count,16);
});
test('reject invalid frequencies and preserve existing replacement campaigns',()=>{
  for(const every of [0,-1,101,2.5,'5',undefined])assert.throws(()=>update(state(),{action:'campaign',name:'Offers',targets:['s'],rule:{...rule,every}}),/interval/);
  const s=state();update(s,{action:'campaign',name:'Offers',targets:['s'],rule:{...rule,mode:'replace'}});
  assert.equal(activePlaylist(s.screens[0],s.playlists,date('12:00')).id,'campaign');
});
