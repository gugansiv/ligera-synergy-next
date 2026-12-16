import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCalibration, calibratedDisplay, readCalibration, writeCalibration } from '../lib/display-calibration.js';
import { playerGeometry } from '../lib/presentation.js';
function memoryStorage(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('local calibration persists independently for paired screens and resets',()=>{
  const storage=memoryStorage();
  assert.equal(writeCalibration(storage,'tv1',{orientation:'portrait',rotation:270,fit:'cover'}),true);
  assert.deepEqual(readCalibration(storage,'tv1'),{orientation:'portrait',rotation:270,fit:'cover'});
  assert.deepEqual(readCalibration(storage,'tv2'),{});
  assert.equal(writeCalibration(storage,'tv1',{}),true);
  assert.deepEqual(readCalibration(storage,'tv1'),{});
  assert.equal(writeCalibration(storage,null,{rotation:90}),false);
});
test('calibration rejects malformed fields and handles denied or corrupt storage',()=>{
  assert.deepEqual(cleanCalibration({orientation:'invalid',rotation:'90',fit:'inherit',token:'secret'}),{});
  const storage=memoryStorage();storage.setItem('ligera.calibration.v1:tv1','invalid JSON');
  assert.deepEqual(readCalibration(storage,'tv1'),{});
  const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
  assert.deepEqual(readCalibration(denied,'tv1'),{});
  assert.equal(writeCalibration(denied,'tv1',{rotation:90}),false);
});
test('explicit zero and reverse mounting override auto rotation without altering feed',()=>{
  const feed={orientation:'portrait',rotate:90,fit:'contain',layout:'p-full'};
  const local=calibratedDisplay(feed,{rotation:0,fit:'cover'});
  assert.equal(playerGeometry(local,1920,1080).rotation,0);
  assert.equal(local.fit,'cover');
  assert.equal(feed.rotate,90);assert.equal(feed.fit,'contain');
  assert.equal(playerGeometry(calibratedDisplay(feed,{rotation:270}),1920,1080).rotation,270);
  assert.deepEqual(calibratedDisplay(feed,{}),feed);
});
test('native portrait and rotated landscape viewport fill without a forced extra rotation',()=>{
  const local={orientation:'portrait',fit:'cover'};
  for(const [w,h,angle] of [[1920,1080,90],[3840,2160,90],[1080,1920,0],[2160,3840,0],[1820,1080,90]]){
    const geometry=playerGeometry(calibratedDisplay({},local),w,h);
    assert.equal(geometry.rotation,angle);assert.equal(geometry.fillViewport,true);
  }
});
