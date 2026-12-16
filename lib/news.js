import {newsSources} from './widgets.js';
// Fixed source allowlist prevents arbitrary server-side URL fetching.
const sources={bbc:'https://feeds.bbci.co.uk/news/uk/rss.xml',world:'https://feeds.bbci.co.uk/news/world/rss.xml',business:'https://feeds.bbci.co.uk/news/business/rss.xml'};
const cache=new Map(),pending=new Map();
function decode(s){return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(?:amp|lt|gt|quot|apos|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"}[x])).replace(/\s+/g,' ').trim().slice(0,180);}
export function newsHeadlines(xml){return [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].slice(0,8).map(m=>decode(m[1].match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i)?.[1]||'')).filter(Boolean);}
export async function getNews(source,{fetcher=fetch,now=Date.now()}={}){
 if(!Object.hasOwn(sources,source))return {status:'unavailable'};
 const old=cache.get(source);
 if(old&&old.next>now)return old.result;
 if(pending.has(source))return pending.get(source);
 const work=(async()=>{
  let result;
  try{
   const res=await fetcher(sources[source],{redirect:'error',signal:AbortSignal.timeout(4000)});
   if(!res.ok)throw Error('News unavailable');
   const reader=res.body.getReader(),chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512000){await reader.cancel();throw Error('Feed too large');}chunks.push(value);}
   const xml=new TextDecoder().decode(Buffer.concat(chunks)),headlines=newsHeadlines(xml);
   if(!headlines.length)throw Error('No headlines');
   result={status:'ok',source:newsSources[source],headlines,fetchedAt:now};
  }catch{result=old?.result.headlines&&now-old.result.fetchedAt<3600000?{...old.result,status:'stale'}:{status:'unavailable'};}
  cache.set(source,{next:now+(result.status==='ok'?900000:60000),result});return result;
 })();pending.set(source,work);try{return await work;}finally{pending.delete(source);}
}
