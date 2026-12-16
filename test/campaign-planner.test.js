import test from 'node:test';
import assert from 'node:assert/strict';
import { update, activePlaylist } from '../lib/model.js';
import { requiredAccess } from '../lib/access.js';
import { daySegments, londonInstant, shiftDay } from '../src/planner.js';
const fixture=()=>({assets:[],playlists:[{id:'base',name:'Default',items:[]},{id:'offer',name:'Offer',items:[]},{id:'old',name:'Old',items:[]}],screens:[{id:'a',playlist:'base',rules:[]},{id:'b',playlist:'old',schedule:{playlist:'base',start:'09:00',end:'10:00'}},{id:'c',playlist:'base',rules:[]}]});
const cmd={action:'campaign',name:'Weekend offers',targets:['a','b'],rule:{playlist:'offer',start:'10:00',end:'14:00',from:'2026-12-19',until:'2026-12-20',days:[0,6]}};
test('campaign adds named rules to selected screens without changing defaults',()=>{
  const state=fixture();
  update(state,cmd,'unused');
  assert.equal(state.screens[0].playlist,'base');
  assert.equal(state.screens[1].playlist,'old');
  assert.equal(state.screens[0].rules[0].campaign,'Weekend offers');
  assert.equal(state.screens[1].rules[1].playlist,'base');
  assert.deepEqual(state.screens[2].rules,[]);
  assert.equal(activePlaylist(state.screens[0],state.playlists,new Date('2026-12-19T11:00:00Z')).id,'offer');
  assert.equal(activePlaylist(state.screens[0],state.playlists,new Date('2026-12-21T11:00:00Z')).id,'base');
  assert.equal(requiredAccess('campaign'),'screens');
});
test('invalid targets or date ranges do not partially publish a campaign',()=>{
  const state=fixture(),before=structuredClone(state);
  assert.throws(()=>update(state,{...cmd,targets:['a','missing']},'unused'));
  assert.throws(()=>update(state,{...cmd,rule:{...cmd.rule,until:'2026-12-18'}},'unused'));
  assert.deepEqual(state,before);
  state.screens[1].rules=Array.from({length:20},()=>({...cmd.rule}));
  const full=structuredClone(state);
  assert.throws(()=>update(state,cmd,'unused'),/20 schedule rules/);
  assert.deepEqual(state,full);
});
test('calendar segments match schedule resolution and mark overlaps',()=>{
  const state=fixture();update(state,cmd,'unused');
  state.screens[0].rules.push({playlist:'old',start:'11:00',end:'13:00',days:[]});
  const segments=daySegments(state.screens[0],state.playlists,'2026-12-19');
  assert.deepEqual(segments.map(s=>[s.start,s.end,s.id,s.conflict]),[[0,600,'base',false],[600,660,'offer',false],[660,780,'offer',true],[780,840,'offer',false],[840,1440,'base',false]]);
  assert.equal(shiftDay('2026-12-31',1),'2027-01-01');
  assert.equal(londonInstant('2026-07-01',600).toISOString(),'2026-07-01T09:00:00.000Z');
});
