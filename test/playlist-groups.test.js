import test from 'node:test';
import assert from 'node:assert/strict';
import { activePlaylist, update, programChoices } from '../lib/model.js';
import { eligible } from '../lib/playback.js';
import { requiredAccess } from '../lib/access.js';
import { daySegments } from '../src/planner.js';
import { publishSchedule } from '../src/publish-schedule.js';

const at = new Date('2026-12-17T09:30:00Z');
const state = () => ({
  assets: [],
  playlists: [
    {id:'p1',name:'Breakfast',items:[{asset:'a',seconds:10}],display:{orientation:'portrait'}},
    {id:'p2',name:'Drinks',items:[{asset:'b',seconds:null}],validity:{start:'08:00',end:'10:00',days:[]}},
    {id:'p3',name:'Override',items:[{asset:'c',seconds:5}]},
  ],
  screens: [{id:'s1',name:'TV 1',playlist:'p1'},{id:'s2',name:'TV 2',playlist:'p3'}],
});
function setup(){
  const s=state();
  update(s,{action:'playlistGroup',name:'Café loop',members:['p1','p2']},'g1');
  update(s,{action:'program',id:'s1',playlist:'g1',rules:[]});
  return s;
}
test('groups play members in order, keep timing and first layout, and do not change other screens',()=>{
  const s=setup();
  const p=activePlaylist(s.screens[0],s.playlists,at,s.playlistGroups);
  assert.deepEqual(p.items.map(i=>[i.asset,i.seconds]),[['a',10],['b',null]]);
  assert.equal(p.display.orientation,'portrait');
  assert.equal(p.name,'Café loop');
  assert.equal(activePlaylist(s.screens[1],s.playlists,at,s.playlistGroups).id,'p3');
  assert.equal(programChoices(s).at(-1).name,'Café loop (playlist group)');
  assert.equal(eligible(p.items[1],'s1',new Date('2026-12-17T12:00:00Z')),false);
  assert.deepEqual(activePlaylist(s.screens[0],s.playlists,new Date('2026-12-17T12:00:00Z'),s.playlistGroups).items.map(i=>i.asset),['a']);
});
test('group edits reflect automatically and deletion protects assignments and members',()=>{
  const s=setup();
  assert.throws(()=>update(s,{action:'remove',kind:'playlistGroup',id:'g1'}),/assignment/);
  assert.throws(()=>update(s,{action:'remove',kind:'playlist',id:'p1'}),/group|Remove this playlist/);
  assert.throws(()=>update(s,{action:'playlistGroup',name:'Invalid',members:['g1']},'g2'),/not found/);
  assert.throws(()=>update(s,{action:'playlistGroup',name:'Invalid',members:['p1','p1']},'g2'),/different/);
  update(s,{action:'playlistGroup',id:'g1',name:'Reordered',members:['p2','p1']});
  assert.deepEqual(activePlaylist(s.screens[0],s.playlists,at,s.playlistGroups).items.map(i=>i.asset),['b','a']);
  update(s,{action:'clearProgram',id:'s1'});
  update(s,{action:'remove',kind:'playlistGroup',id:'g1'});
  assert.equal(s.playlists.length,3);
});
test('groups support existing schedules, campaign planner, and fallback',()=>{
  const s=setup();
  update(s,{action:'program',id:'s1',playlist:'p3',rules:[{playlist:'g1',start:'09:00',end:'10:00',days:[]}]});
  assert.equal(activePlaylist(s.screens[0],s.playlists,at,s.playlistGroups).id,'g1');
  assert.equal(daySegments(s.screens[0],s.playlists,'2026-12-17',s.playlistGroups).find(x=>x.start===540).id,'g1');
  assert.equal(activePlaylist(s.screens[0],s.playlists,new Date('2026-12-17T12:00Z'),s.playlistGroups).id,'p3');
  s.playlists[0].validity={start:'00:00',end:'01:00',days:[]};
  s.playlists[1].validity=s.playlists[0].validity;
  assert.equal(activePlaylist(s.screens[0],s.playlists,at,s.playlistGroups).id,'p3');
});
test('permissions and stale group changes are guarded',async()=>{
  assert.equal(requiredAccess('playlistGroup'),'playlists');
  assert.equal(requiredAccess('remove','playlistGroup'),'playlists');
  const s=setup(), latest=structuredClone(s);
  s.version='old';latest.version='new';latest.playlistGroups[0].members.reverse();
  const api=async (_,body)=>{if(body)throw Object.assign(Error('Conflict'),{status:409});return latest;};
  await assert.rejects(publishSchedule(api,s,{action:'program',id:'s1',playlist:'g1',rules:[]}),/selected playlist changed/);
});
