import test from 'node:test';
import assert from 'node:assert/strict';
import {update,empty} from '../lib/model.js';
import {validWeather} from '../lib/weather.js';
test('sunshine designer preserves optional background and top-banner weather placement',()=>{
 const state=empty();update(state,{action:'notice',name:'Hello',text:'Welcome'},'a');
 const cmd={action:'playlist',name:'Menu',items:[{asset:'a',seconds:null}]};
 const weather={location:'Aylesbury, UK',units:'c',mode:'forecast',style:2,position:'top-banner'};
 assert.ok(validWeather(weather));
 const display={layout:'p-full',orientation:'portrait',resolution:'1080',background:'#fff5eb',fit:'contain',ticker:'Welcome',rotate:0,weather};
 update(state,{...cmd,display},'p');
 assert.equal(state.playlists[0].display.background,'#fff5eb');
 assert.deepEqual(state.playlists[0].display.weather,weather);
 update(state,{...cmd,id:'p'});
 assert.equal(state.playlists[0].display.background,'#fff5eb');
 for(const background of ['red','url(https://example.com)','transparent','#abc','#12345678'])assert.throws(()=>update(state,{...cmd,display:{...display,background}},'bad'));
});
