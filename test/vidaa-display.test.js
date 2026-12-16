import test from 'node:test';
import assert from 'node:assert/strict';
import { vidaaDisplay } from '../lib/vidaa-display.js';
import { playerGeometry } from '../lib/presentation.js';
import { calibratedDisplay } from '../lib/display-calibration.js';
test('VIDAA fills an already-portrait viewport',()=>{
 const d=vidaaDisplay({orientation:'landscape',fit:'contain'},true);
 assert.equal(d.fit,'cover');
 assert.deepEqual(playerGeometry(d,1080,1920),{rotation:0,sideways:false,orientation:'portrait',fillViewport:true});
});
test('VIDAA rotates landscape framebuffer to portrait',()=>{
 const d=vidaaDisplay({},true);
 assert.equal(playerGeometry(d,1920,1080).rotation,90);
 assert.equal(playerGeometry(d,1920,1080).fillViewport,true);
});
test('screen calibration overrides VIDAA defaults',()=>{
 const d=calibratedDisplay(vidaaDisplay({},true),{rotation:270,fit:'contain'});
 assert.equal(d.fit,'contain');
 assert.equal(playerGeometry(d,1920,1080).rotation,270);
});
test('normal player is unchanged',()=>{
 const d={orientation:'landscape',fit:'contain'};
 assert.equal(vidaaDisplay(d,false),d);
});
