import test from 'node:test';
import assert from 'node:assert/strict';
import {widgetCatalog,weatherStyles,clockStyles,dateStyles,validWidgets,cleanWidgets} from '../lib/widgets.js';
import {newsHeadlines,getNews} from '../lib/news.js';
import {validWeather} from '../lib/weather.js';
import {update,empty} from '../lib/model.js';
const base={position:'top-left',theme:'glass',size:'medium'};
const clock={...base,style:4,timezone:'Europe/London',format:'24'};
const date={...base,style:2,timezone:'Asia/Kolkata'};
const countdown={...base,label:'Christmas',target:'2026-12-25T09:00:00.000Z'};
const news={...base,source:'bbc',licensed:true};
const web={...base,url:'https://example.com/menu'};
test('widget library has all categories and promised style counts',()=>{
 assert.equal(widgetCatalog.length,9);assert.equal(weatherStyles.length,12);assert.equal(clockStyles.length,6);assert.equal(dateStyles.length,4);
 for(let style=1;style<=12;style++)assert.ok(validWeather({location:'Aylesbury',units:'c',mode:'forecast',position:'banner',style}));
 assert.equal(validWeather({location:'Aylesbury',units:'c',mode:'forecast',position:'banner',style:13}),false);
});
test('widget settings reject unsafe URLs, invalid times, unlicensed news and unknown types',()=>{
 assert.ok(validWidgets({clock,date,countdown,news,web}));
 for(const w of [{clock:{...clock,timezone:'not-a-zone'}},{date:{...date,style:5}},{countdown:{...countdown,target:'2026-02-30T09:00:00.000Z'}},{web:{...web,url:'javascript:alert(1)'}},{web:{...web,url:'https://user:password@example.com'}},{news:{...news,licensed:false}},{news:{...news,source:'https://example.com'}},{unknown:base}])assert.equal(validWidgets(w),false);
 assert.deepEqual(cleanWidgets({clock:{...clock,unknown:'ignored'}}),{clock});
});
test('widget settings persist and legacy layout settings survive',()=>{
 const s=empty();update(s,{action:'notice',name:'Test',text:'Welcome'},'a');
 const cmd={action:'playlist',name:'Test',items:[{asset:'a',seconds:null}]};
 const display={layout:'p-full',orientation:'portrait',fit:'contain',rotate:0,ticker:'Welcome',clock:false,widgets:{clock,date,countdown,news,web}};
 update(s,{...cmd,display},'p');assert.deepEqual(s.playlists[0].display.widgets,display.widgets);
 update(s,{...cmd,id:'p'});assert.deepEqual(s.playlists[0].display.widgets,display.widgets);
 assert.equal(s.playlists[0].display.ticker,'Welcome');
 update(s,{...cmd,id:'p',display:{...display,widgets:{}}});assert.deepEqual(s.playlists[0].display.widgets,{});
});
test('RSS headlines are bounded plain text and arbitrary source is never fetched',async()=>{
 const xml='<rss><channel><title>Channel</title><item><title><![CDATA[Hello &amp; world]]></title></item><item><title>Another story</title></item></channel></rss>';
 assert.deepEqual(newsHeadlines(xml),['Hello & world','Another story']);
 assert.equal((await getNews('https://127.0.0.1',{fetcher:async()=>{throw Error('must not fetch')}})).status,'unavailable');
 let requests=0;
 const fetcher=async url=>{requests++;assert.equal(url,'https://feeds.bbci.co.uk/news/uk/rss.xml');return new Response(xml);};
 const a=await getNews('bbc',{fetcher,now:1700000000000});assert.equal(a.status,'ok');
 const b=await getNews('bbc',{fetcher,now:1700000010000});assert.deepEqual(a,b);assert.equal(requests,1);
});
