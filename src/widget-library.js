import { widgetCatalog, weatherStyles, clockStyles,dateStyles,newsSources,positions } from '../lib/widgets.js';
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
  library.innerHTML=widgetCatalog.map(w=>'<button type="button" class="quiet widget-choice" data-widget="'+w.id+'" aria-pressed="'+(selected===w.id)+'"><span class="widget-symbol">'+w.icon+'</span><strong>'+w.name+'</strong><small>'+(w.styles>1?w.styles+' styles':w.id==='news'?'RSS':w.id==='web'?'URL':w.id==='announcement'?'Scrolling':'Custom')+'</small>'+(enabled(w.id)?'<span class="widget-added">Added</span>':'')+'</button>').join('');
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
