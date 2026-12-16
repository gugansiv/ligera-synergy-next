import test from 'node:test';
import assert from 'node:assert/strict';
import { layouts, portraitLayouts, zones, layoutWeights, validWeights, displayGrid } from '../lib/presentation.js';
import { update, empty } from '../lib/model.js';
test('all six vertical templates resolve to a single column with valid zone geometry',()=>{
  assert.equal(portraitLayouts.length,6);
  for(const id of portraitLayouts){
    const [cols,rows,areas]=displayGrid({layout:id});
    assert.equal(cols,'1fr');
    assert.ok(zones(id).includes('main'));
    assert.equal(rows.split(' ').length,areas.match(/"[^"]+"/g).length);
    assert.ok(validWeights(id,layoutWeights(id)));
  }
  assert.deepEqual(displayGrid({layout:'p-promo',weights:[2,5,1]}),['1fr','2fr 5fr 1fr','"side" "main" "bottom"']);
  assert.deepEqual(displayGrid({layout:'p-split',weights:[0,2]}),layouts['p-split']);
  assert.deepEqual(displayGrid({layout:'3b'}),layouts['3b']);
});
test('portrait display settings round-trip through playlist updates and reject malformed settings',()=>{
  const s=empty();
  update(s,{action:'notice',name:'Menu',text:'Breakfast'},'a');
  const cmd={action:'playlist',name:'Menu',items:[{asset:'a',seconds:null}]};
  const display={layout:'p-promo',orientation:'portrait',resolution:'2160',weights:[2,5,1],side:'a',bottom:'a',fit:'contain',ticker:'Welcome',rotate:0,clock:true,qr:'https://example.com/menu'};
  update(s,{...cmd,display},'p');
  assert.equal(s.playlists[0].display.orientation,'portrait');
  assert.equal(s.playlists[0].display.resolution,'2160');
  assert.deepEqual(s.playlists[0].display.weights,[2,5,1]);
  assert.equal(s.playlists[0].display.qr,display.qr);
  update(s,{...cmd,id:'p'});
  assert.equal(s.playlists[0].display.qr,display.qr);
  for(const invalid of [{weights:[0,5,1]},{weights:[1,2]},{orientation:'square'},{resolution:'9999'},{qr:'javascript:alert(1)'},{side:'missing'}]){
    assert.throws(()=>update(s,{...cmd,display:{...display,...invalid}},'invalid'));
  }
  update(s,{...cmd,id:'p',display:{layout:'1',fit:'cover',ticker:'',rotate:0}});
  assert.equal(s.playlists[0].display.layout,'1');
  assert.equal(s.playlists[0].display.weights,undefined);
});
