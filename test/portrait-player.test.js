import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlaybackDisplay, playerGeometry } from '../lib/presentation.js';
test('legacy cafe playback defaults to portrait cover without changing saved display',()=>{
  const input={layout:'1',fit:'contain',rotate:0};
  assert.deepEqual(defaultPlaybackDisplay(input,true),{layout:'1',fit:'cover',rotate:0,orientation:'portrait'});
  assert.equal(input.fit,'contain');
  assert.equal(defaultPlaybackDisplay(input,false).fit,'contain');
  assert.equal(defaultPlaybackDisplay(undefined,true).orientation,'portrait');
});
test('explicit orientations and mounting angles are preserved',()=>{
  const landscape={orientation:'landscape',fit:'contain',rotate:0};
  assert.deepEqual(defaultPlaybackDisplay(landscape,true),{layout:'1',...landscape});
  assert.equal(defaultPlaybackDisplay({rotate:270},true).rotate,270);
  assert.equal(defaultPlaybackDisplay({orientation:'auto'},true).orientation,'auto');
});
test('portrait on landscape-native screen rotates clockwise and fills logical viewport',()=>{
  assert.deepEqual(playerGeometry({orientation:'portrait',rotate:0},1920,1080),{rotation:90,sideways:true,orientation:'portrait',fillViewport:true});
  assert.equal(playerGeometry({orientation:'portrait'},1080,1920).rotation,0);
  assert.equal(playerGeometry({orientation:'portrait'},1080,1920).fillViewport,true);
  assert.equal(playerGeometry({orientation:'portrait',rotate:270},1920,1080).rotation,270);
  assert.equal(playerGeometry({orientation:'landscape'},1920,1080).rotation,0);
  assert.equal(playerGeometry({orientation:'auto'},1920,1080).rotation,0);
});
