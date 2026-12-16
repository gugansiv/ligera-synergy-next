import test from 'node:test';
import assert from 'node:assert/strict';
import { durationLabel, validSeconds, moveItem, selectedMediaEntries } from '../src/playlist-editor.js';
test('playlist durations display seconds, minutes and hours and reject invalid values',()=>{
  assert.equal(durationLabel(20),'20s');
  assert.equal(durationLabel(95),'1m 35s');
  assert.equal(durationLabel(3660),'1h 1m');
  assert.equal(durationLabel(NaN),'—');
  for(const n of [1,10,3600])assert.equal(validSeconds(n),true);
  for(const n of [0,3601,1.5,NaN,'10'])assert.equal(validSeconds(n),false);
});
test('moving playlist items preserves duration, asset and scheduling rules',()=>{
  const a={asset:'a',seconds:12,rule:{days:[1],start:'08:00',end:'12:00'}}, b={asset:'b',seconds:8};
  const list=[a,b];
  assert.equal(moveItem(list,1,0),true);
  assert.deepEqual(list,[b,a]);
  for(const [from,to] of [[0,-1],[2,0],[0,2],[0,0],[0.5,1]])assert.equal(moveItem(list,from,to),false);
  assert.deepEqual(list,[b,a]);
});

test('checkbox selection adds only selected assets once per batch in selection order',()=>{
  const assets=[{id:'a'},{id:'b'},{id:'c'}];
  assert.deepEqual(selectedMediaEntries(new Set(['c','a']),assets),[
    {asset:'c',seconds:null},{asset:'a',seconds:null}
  ]);
  assert.deepEqual(selectedMediaEntries(['c','c','a'],assets),[
    {asset:'c',seconds:null},{asset:'a',seconds:null}
  ]);
  assert.deepEqual(selectedMediaEntries(new Set(),assets),[]);
  assert.throws(()=>selectedMediaEntries(new Set(['a','b']),assets,1),/capacity/);
  assert.throws(()=>selectedMediaEntries(new Set(['missing']),assets),/Invalid/);
});
test('a user can select the same asset again in a later add action',()=>{
  const assets=[{id:'a'}], selection=new Set(['a']);
  assert.deepEqual([...selectedMediaEntries(selection,assets),...selectedMediaEntries(selection,assets)],[
    {asset:'a',seconds:null},{asset:'a',seconds:null}
  ]);
});
