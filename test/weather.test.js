import test from 'node:test';
import assert from 'node:assert/strict';
import { validWeather,getWeather,normaliseWeather } from '../lib/weather.js';
import { update,empty } from '../lib/model.js';
const settings={location:'Aylesbury, UK',units:'c',mode:'forecast',position:'bottom-left'};
const sample={location:{name:'Aylesbury'},current:{temp_c:10,temp_f:50,condition:{text:'Cloudy',code:1006},is_day:1,last_updated_epoch:1700000000},forecast:{forecastday:[{date:'2026-12-16',day:{maxtemp_c:12,mintemp_c:4,maxtemp_f:54,mintemp_f:39,condition:{text:'Cloudy',code:1006}}}]}};
test('weather settings validate units, location and position',()=>{
 assert.ok(validWeather(settings));
 for(const bad of [{location:'https://example.com'},{units:'k'},{position:'outside'},{mode:'bad'},{location:' ' }])assert.equal(validWeather({...settings,...bad}),false);
 const data=normaliseWeather(sample,1700000000000);
 assert.equal(data.tempC,10);assert.equal(data.forecast[0].highC,12);
 assert.throws(()=>normaliseWeather({}));
});
test('weather uses one cached request, retains recent data on failure, then expires',async()=>{
 let requests=0,failed=false;const now=1700000000000;
 const fetcher=async url=>{requests++;assert.equal(url.hostname,'api.weatherapi.com');assert.equal(url.searchParams.get('days'),'3');return {ok:!failed,json:async()=>sample};};
 const opts={key:'test-key',fetcher};
 assert.equal((await getWeather('Weather test town',{...opts,now})).status,'ok');
 assert.equal((await getWeather('Weather test town',{...opts,now:now+10000})).status,'ok');assert.equal(requests,1);
 failed=true;
 assert.equal((await getWeather('Weather test town',{...opts,now:now+901000})).status,'stale');
 assert.equal((await getWeather('Weather test town',{...opts,now:now+3601000})).status,'unavailable');
 assert.equal((await getWeather('Other town',{key:''})).status,'not-configured');
});
test('weather persists with layout, can be disabled, and rejects invalid configuration',()=>{
 const s=empty();update(s,{action:'notice',name:'Test',text:'Hello'},'a');
 const cmd={action:'playlist',name:'Test',items:[{asset:'a',seconds:null}]};
 const display={layout:'p-full',ticker:'',fit:'contain',rotate:0,orientation:'portrait',weather:settings};
 update(s,{...cmd,display},'p');assert.deepEqual(s.playlists[0].display.weather,settings);
 update(s,{...cmd,id:'p'});assert.deepEqual(s.playlists[0].display.weather,settings);
 assert.throws(()=>update(s,{...cmd,display:{...display,weather:{...settings,position:'invalid'}}},'q'));
 update(s,{...cmd,id:'p',display:{...display,weather:null}});assert.equal(s.playlists[0].display.weather,undefined);
});
