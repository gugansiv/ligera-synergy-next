// Shared widget rendering for designer previews and playback.
import { httpsLink } from '../lib/widgets.js';
const node=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const safeTime=(tz,opts,date)=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,...opts}).format(date);
export function mountWidgets(host,widgets={},news=null,{preview=false}={}){
 host.replaceChildren();
 for(const [kind,config] of Object.entries(widgets||{})){
  const card=node('section','signage-extra');card.dataset.kind=kind;card.dataset.position=config.position;card.dataset.theme=config.theme;card.dataset.size=config.size;card.dataset.style=String(config.style||1);
  host.append(card);
  if(kind==='web'){
   if(preview){card.append(node('strong','extra-title','Web content'),node('small','extra-detail',config.url||'Enter an HTTPS URL'));continue;}
   if(!httpsLink(config.url)){card.hidden=true;continue;}
   const frame=node('iframe','extra-frame');frame.title='Web content';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.loading='lazy';frame.src=config.url;card.append(frame);continue;
  }
  if(kind==='news'){
   card.append(node('strong','extra-title',news?.source||'News feed'),node('div','extra-value',''),node('small','extra-detail',''));
   continue;
  }
  if(kind==='clock'&&config.style===4){
   const dial=node('div','extra-dial');
   for(const [kind,num] of [['hour',12],['minute',60],['second',60]]){const hand=node('i','hand '+kind);dial.append(hand);}
   dial.append(node('b','dial-centre'));card.append(dial);
  }
  card.append(node('strong','extra-value',''),node('small','extra-detail',''));
 }
 function tick(now=new Date()){
  for(const card of host.children){
   const kind=card.dataset.kind,c=widgets[kind];if(!c||kind==='web')continue;
   const value=card.querySelector('.extra-value'),detail=card.querySelector('.extra-detail');
   if(kind==='clock'){
    const time=safeTime(c.timezone,{hour:'2-digit',minute:'2-digit',hour12:c.format==='12',...(c.style===1?{second:'2-digit'}:{})},now);
    value.textContent=time;detail.textContent=c.style>=5?safeTime(c.timezone,{weekday:'long',day:'numeric',month:'long'},now):c.timezone.replaceAll('_',' ');
    if(c.style===4){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:c.timezone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));card.querySelector('.hour').style.transform='rotate('+(Number(p.hour)*30+Number(p.minute)/2)+'deg)';card.querySelector('.minute').style.transform='rotate('+(Number(p.minute)*6)+'deg)';card.querySelector('.second').style.transform='rotate('+(Number(p.second)*6)+'deg)';}
   }else if(kind==='date'){
    value.textContent=safeTime(c.timezone,c.style===1?{weekday:'long',day:'numeric',month:'long',year:'numeric'}:c.style===2?{day:'2-digit',month:'2-digit',year:'numeric'}:c.style===3?{weekday:'long'}:{day:'numeric',month:'short'},now);
    detail.textContent=c.style===3?safeTime(c.timezone,{day:'numeric',month:'long'},now):c.style===4?safeTime(c.timezone,{weekday:'long',year:'numeric'},now):'';
   }else if(kind==='countdown'){
    if(!Number.isFinite(Date.parse(c.target))){value.textContent='Set an end time';detail.textContent=c.label;continue;}
    let seconds=Math.max(0,Math.ceil((Date.parse(c.target)-now.getTime())/1000));const d=Math.floor(seconds/86400);seconds%=86400;const h=Math.floor(seconds/3600);seconds%=3600;const m=Math.floor(seconds/60),s=seconds%60;
    value.textContent=d+'d '+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');detail.textContent=c.label;
   }else if(kind==='news'){
    const headlines=news?.headlines;
    if(headlines?.length&&now.getTime()-news.fetchedAt<3600000){card.hidden=false;value.textContent=headlines[Math.floor(now.getTime()/12000)%headlines.length];detail.textContent=news.status==='stale'?'Last available headlines':news.source;}
    else{card.hidden=!preview;value.textContent='Headlines will appear on the connected display';detail.textContent='Live RSS · source attribution';}
   }
  }
 }
 tick();return tick;
}
