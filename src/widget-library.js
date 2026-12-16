import { widgetCatalog, weatherStyles, clockStyles,dateStyles,newsSources,positions } from '../lib/widgets.js';
const paths={
 weather:'M12 3v2 M4.9 5l1.4 1.4 M3 11h2 M19 5l-1.4 1.4 M21 11h-2 M8 12a4 4 0 0 1 8-1 M7 20a4 4 0 1 1 0-8h1a5 5 0 0 1 9 3 2.5 2.5 0 1 1 1 5z',
 clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2',
 date:'M4 5h16a1 1 0 0 1 1 1v14H3V6a1 1 0 0 1 1-1z M7 3v4 M17 3v4 M3 10h18 M7 14h1 M12 14h1 M17 14h1 M7 17h1 M12 17h1',
 qr:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M21 14v3 M18 18v3 M14 21h1 M21 21h-1',
 announcement:'M3 10h5l12-5v14l-12-5H3z M8 14l2 6h3l-2-5 M20 10l2-1 M20 14l2 1',
 countdown:'M12 7a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z M12 7V3 M9 3h6 M12 11v4l3 1 M18 7l2-2',
 news:'M4 5a15 15 0 0 1 15 15 M4 11a9 9 0 0 1 9 9 M4 20h.01',
 web:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2c6 5 6 15 0 20 M12 2c-6 5-6 15 0 20',
 logo:'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h.01'
};
const glyph=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>';
const positionNames=['Top left','Top right','Bottom left','Bottom right','Bottom banner'];
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(items,current)=>items.map(([v,n])=>'<option value="'+escape(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+escape(n)+'</option>').join('');
const select=(name,label,items,current)=>'<label>'+label+'<select name="'+name+'">'+option(items,current)+'</select></label>';
const input=(name,label,type,value,max='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+escape(value)+'" '+max+'></label>';
export function widgetLibrary(editor,display,onChange){
 const library=editor.querySelector('[data-widget-library]'),details=editor.querySelector('[data-widget-settings]');
 const initial=structuredClone(display.widgets||{});
 const legacy={weather:'weatherEnabled',clock:'clock',qr:'qr',announcement:'ticker',logo:'logo'};
 const defaults={position:'bottom-left',theme:'dark',size:'medium',timezone:'Europe/London',style:1,format:'24',label:'Coming soon',target:new Date(Date.now()+86400000).toISOString(),source:'bbc',licensed:false,url:''};
 let widgets=initial,selected=null;
 const enabled=id=>id==='clock'?!!widgets.clock||editor.elements.clock.checked:legacy[id]?!!(editor.elements[legacy[id]]?.type==='checkbox'?editor.elements[legacy[id]].checked:editor.elements[legacy[id]]?.value):!!widgets[id];
 function catalog(){
  library.innerHTML=widgetCatalog.map(w=>'<button type="button" class="quiet widget-choice" data-widget="'+w.id+'" aria-pressed="'+(selected===w.id)+'"><span class="widget-symbol">'+glyph(w.id)+'</span><strong>'+w.name+'</strong><small>'+(w.styles>1?w.styles+' styles':w.id==='news'?'RSS':w.id==='web'?'URL':w.id==='announcement'?'Scrolling':'Custom')+'</small>'+(enabled(w.id)?'<span class="widget-added">Added</span>':'')+'</button>').join('');
  for(const b of library.querySelectorAll('button'))b.onclick=()=>{selected=b.dataset.widget;catalog();open(selected);};
 }
 function open(id,focus=true){
  selected=id;catalog();
  if(['weather','qr','announcement','logo'].includes(id)){
   details.hidden=true;
   const field=editor.elements[legacy[id]];
   field.closest('details').open=true;
   if(id==='weather'&&!field.checked){field.checked=true;catalog();onChange();}
   if(focus){field.scrollIntoView({block:'nearest'});field.focus({preventScroll:true});}
   return;
  }
  details.hidden=false;
  const w=widgets[id]||{...defaults};
  const name=widgetCatalog.find(x=>x.id===id).name;
  const local=new Date(Number.isFinite(Date.parse(w.target))?Date.parse(w.target):Date.parse(defaults.target));local.setMinutes(local.getMinutes()-local.getTimezoneOffset());
  details.innerHTML='<div class="widget-settings-head"><strong>'+name+'</strong><button type="button" class="quiet" data-close-widget aria-label="Close widget settings">×</button></div><label class="sd-check"><input type="checkbox" data-enable-widget '+(widgets[id]?'checked':'')+'> Show on screen</label><div data-widget-controls>'+select('wxPosition','Position',positions.map((p,i)=>[p,positionNames[i]]),w.position)+select('wxTheme','Appearance',[['dark','Dark'],['light','Light'],['glass','Glass']],w.theme)+select('wxSize','Widget size',[['small','Small'],['medium','Medium'],['large','Large']],w.size)+(id==='clock'||id==='date'?select('wxStyle','Style',(id==='clock'?clockStyles:dateStyles).map((s,i)=>[i+1,s]),w.style)+select('wxZone','Time zone',[...new Set([w.timezone||'Europe/London','Europe/London','UTC','Europe/Paris','Asia/Kolkata','America/New_York','Asia/Dubai','Asia/Singapore','Australia/Sydney'])].map(z=>[z,z.replaceAll('_',' ')]),w.timezone)+(id==='clock'?select('wxFormat','Time format',[['24','24-hour'],['12','12-hour']],w.format):''):id==='countdown'?input('wxLabel','Countdown title','text',w.label,'maxlength="80"')+input('wxTarget','End time (your device time zone)','datetime-local',local.toISOString().slice(0,16)):id==='news'?select('wxSource','RSS source',Object.entries(newsSources),w.source)+'<label class="sd-check"><input type="checkbox" name="wxRights" '+(w.licensed?'checked':'')+'> I have permission to display these headlines.</label><small>Check the source’s commercial display rights first.</small>':input('wxUrl','HTTPS webpage','url',w.url,'maxlength="512"')+'<small>Only websites that allow embedding will appear. Preview is a placeholder.</small>')+'</div>';
  const toggle=details.querySelector('[data-enable-widget]'),controls=details.querySelector('[data-widget-controls]'),f=editor.elements;
  function read(){
   controls.hidden=!toggle.checked;
   for(const control of controls.querySelectorAll('input,select'))control.disabled=!toggle.checked;
   if(!toggle.checked)delete widgets[id];
   else{
    const base={position:f.wxPosition.value,theme:f.wxTheme.value,size:f.wxSize.value};
    widgets[id]={...base,...(id==='clock'?{style:Number(f.wxStyle.value),timezone:f.wxZone.value,format:f.wxFormat.value}:id==='date'?{style:Number(f.wxStyle.value),timezone:f.wxZone.value}:id==='countdown'?{label:f.wxLabel.value,target:Number.isFinite(Date.parse(f.wxTarget.value))?new Date(f.wxTarget.value).toISOString():''}:id==='news'?{source:f.wxSource.value,licensed:f.wxRights.checked}:{url:f.wxUrl.value})};
   }
   if(id==='clock')f.clock.checked=false;
   catalog();onChange();
  }
  details.oninput=()=>read();
  details.querySelector('[data-close-widget]').onclick=()=>{details.hidden=true;selected=null;catalog();};
  controls.hidden=!toggle.checked;for(const control of controls.querySelectorAll('input,select'))control.disabled=!toggle.checked;details.scrollIntoView({block:'nearest'});
 }
 catalog();
 return {get:()=>structuredClone(widgets),refresh:catalog,open};
}
