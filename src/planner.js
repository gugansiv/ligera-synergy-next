import { eligible, localDate } from '../lib/playback.js';
import { activeProgram, assignedPlaylistIds, programChoices } from '../lib/model.js';
import { activeRule } from '../lib/presentation.js';
import { playlistActive } from '../lib/playlist-timing.js';
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=at=>Object.fromEntries(clock.formatToParts(at).map(p=>[p.type,p.value]));
const time=at=>{const p=parts(at);return p.hour+':'+p.minute;};
export function shiftDay(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function londonInstant(day,minutes){
  const desired=Date.parse(day+'T00:00:00Z')+minutes*60000;
  let candidate=desired;
  for(let i=0;i<3;i++){
    const p=parts(new Date(candidate));
    const wall=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');
    const diff=desired-wall;if(!diff)break;candidate+=diff;
  }
  return new Date(candidate);
}
const asMinute=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
const labelTime=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const rulesFor=sc=>sc.rules||(sc.schedule?[{...sc.schedule,days:[]}]:[]);
// Campaign rules are stored per display. Combine matching settings for copy
// without changing any existing assignment or needing a workspace migration.
export function savedCampaigns(screens){
  const entries=new Map();
  for(const screen of screens){
    for(const r of rulesFor(screen)){
      if(!r.campaign)continue;
      const rule={campaign:r.campaign,playlist:r.playlist,start:r.start,end:r.end,
        from:r.from||'',until:r.until||'',days:[...new Set(r.days||[])].sort((a,b)=>a-b),
        mode:r.mode==='mixed'?'mixed':'replace',...(r.mode==='mixed'?{every:r.every}:{} )};
      const key=JSON.stringify(rule);
      if(!entries.has(key))entries.set(key,{rule,targets:[]});
      const entry=entries.get(key);
      if(!entry.targets.includes(screen.id))entry.targets.push(screen.id);
    }
  }
  return [...entries.values()].sort((a,b)=>a.rule.campaign.localeCompare(b.rule.campaign)||a.rule.start.localeCompare(b.rule.start));
}
export function campaignCopyDraft(source,existing=[]){
  const rule=structuredClone(source.rule),targets=[...source.targets];
  const base=rule.campaign,names=new Set(existing.map(c=>c.rule.campaign));
  let n=1,name;
  do{
    const suffix=n===1?' (copy)':' (copy '+n+')';
    name=base.slice(0,100-suffix.length)+suffix;
    n++;
  }while(names.has(name));
  rule.campaign=name;
  const days=rule.days||[],same=arr=>arr.length===days.length&&arr.every(d=>days.includes(d));
  const repeat=!days.length&&rule.from&&rule.from===rule.until?'once':
    !days.length||same([0,1,2,3,4,5,6])?'every':same([1,2,3,4,5])?'weekdays':same([0,6])?'weekends':'custom';
  return {name,rule,targets,repeat};
}

export function daySegments(screen,playlists,day,groups=[]){
  const rules=rulesFor(screen);
  const ids=new Set([screen.playlist,...rules.map(r=>r.playlist)].flatMap(id=>assignedPlaylistIds(id,groups)));
  const boundaries=new Set([0,1440]);
  for(const rule of [...rules,...playlists.filter(p=>ids.has(p.id)&&p.validity).map(p=>p.validity)]){
    for(const t of [rule.start,rule.end])if(typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))boundaries.add(asMinute(t));
  }
  const points=[...boundaries].sort((a,b)=>a-b),segments=[];
  for(let i=0;i<points.length-1;i++){
    const start=points[i],end=points[i+1],at=londonInstant(day,start);
    const {playlist,rule,campaign:mixed}=activeProgram(screen,playlists,at,groups);
    const matches=rules.filter(r=>activeRule(r,at)&&assignedPlaylistIds(r.playlist,groups).some(id=>playlistActive(playlists.find(p=>p.id===id),at)));
    const campaign=mixed?(mixed.rule.campaign||mixed.playlist.name)+' · every '+mixed.rule.every+' slides':rule?.campaign||'';
    const conflict=matches.filter(r=>r.mode==='mixed').length>1||matches.filter(r=>r.mode!=='mixed').length>1;
    const previous=segments.at(-1),id=playlist?.id||'';
    if(previous&&previous.id===id&&previous.campaign===campaign&&previous.conflict===conflict)previous.end=end;
    else segments.push({start,end,id,name:playlist?.name||'No playlist',campaign,conflict});
  }
  return segments;
}
const colours=['#356b58','#385e80','#80653d','#715477','#466b73','#6d7450'];
function colour(id){if(!id)return '#48504d';let n=0;for(const c of id)n=(n+c.charCodeAt(0))%colours.length;return colours[n];}
export function showPlanner({panel,state,esc,btn,canPublish=false,publish}){
  let day=localDate(),mode='Day',draft=null;
  const locations=[...new Set(state.screens.map(s=>s.location||''))].sort();
  const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const pretty=d=>fmt.format(new Date(d+'T12:00:00Z'));
  panel.innerHTML='<section class="campaign-page"><header class="campaign-title"><div><h1>Campaigns &amp; scheduling</h1><p>Plan your content, choose displays and see exactly when it will play.</p></div>'+(canPublish?'<button type="button" data-new-campaign>+ Create campaign</button>':'')+'</header><div class="campaign-controls"><div class="campaign-view" aria-label="Calendar view">'+['Day','Week','Month'].map(v=>'<button type="button" class="quiet" data-calendar-view="'+v+'">'+v+'</button>').join('')+'</div><div class="campaign-nav"><button type="button" class="quiet" data-back aria-label="Previous period">‹</button><strong data-calendar-date></strong><button type="button" class="quiet" data-forward aria-label="Next period">›</button><button type="button" class="quiet" data-today>Today</button></div><label>Location<select data-location><option value="">All locations</option>'+locations.map((s,i)=>'<option value="'+i+'">'+esc(s||'Unspecified')+'</option>').join('')+'</select></label></div><div class="campaign-stats" data-stats></div><div class="campaign-calendar" data-calendar></div><p class="campaign-note">London time · Mixed campaigns insert content into regular playback. Highest-priority eligible rules win. Calendar uses wall-clock times; clock-change days may repeat or skip an hour.</p><section class="campaign-inspect" data-saved-campaigns></section><section class="campaign-create" data-create hidden></section><section class="campaign-inspect"><h2>Check a specific time</h2><label>Preview time (London)<input type="time" data-preview-time value="'+time(new Date())+'"></label><div class="planner-results" data-results aria-live="polite"></div></section></section>';
  const root=panel.querySelector('.campaign-page'),q=s=>root.querySelector(s);
  const visible=()=>state.screens.filter(s=>q('[data-location]').value===''||(s.location||'')===locations[Number(q('[data-location]').value)]);
  function previewScreens(){return visible().map(s=>draft?.targets.includes(s.id)?{...s,rules:[draft.rule,...rulesFor(s)],schedule:null}:s);}
  function daySummary(d,screens){
    const names=new Set();let conflicts=0,assigned=0;
    for(const s of screens){const segments=daySegments(s,state.playlists,d,state.playlistGroups);if(segments.some(x=>x.id))assigned++;for(const x of segments){if(x.id)names.add(x.name);if(x.conflict)conflicts++;}}
    return {names:[...names],conflicts,assigned};
  }
  function render(){
    const screens=previewScreens(),calendar=q('[data-calendar]');
    for(const b of root.querySelectorAll('[data-calendar-view]'))b.setAttribute('aria-pressed',String(b.dataset.calendarView===mode));
    const first=day.slice(0,7)+'-01',monday=shiftDay(day,-((new Date(day+'T12:00Z').getUTCDay()+6)%7));
    q('[data-calendar-date]').textContent=mode==='Month'?new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00Z')):mode==='Week'?pretty(monday)+' – '+pretty(shiftDay(monday,6)):pretty(day);
    const summary=daySummary(day,screens);
    q('[data-stats]').innerHTML='<div><small>Displays</small><strong>'+screens.length+'</strong></div><div><small>Scheduled playlists on selected day</small><strong>'+summary.names.length+'</strong></div><div><small>Overlap periods on selected day</small><strong>'+summary.conflicts+'</strong></div>';
    if(!screens.length)calendar.innerHTML='<p>Register or select a display to see its schedule.</p>';
    else if(mode==='Day'){
      calendar.innerHTML='<div class="campaign-timeline"><div class="campaign-ruler"><span>Display</span><div>'+Array.from({length:7},(_,i)=>'<span>'+labelTime(i*240)+'</span>').join('')+'</div></div>'+screens.map(sc=>'<div class="campaign-row"><div><strong>'+esc(sc.name)+'</strong><small>'+esc(sc.location||'Unspecified')+'</small></div><div class="campaign-track">'+daySegments(sc,state.playlists,day,state.playlistGroups).map(s=>'<button type="button" class="campaign-block '+(s.conflict?'overlap':'')+'" style="left:'+(s.start/14.4)+'%;width:'+((s.end-s.start)/14.4)+'%;background:'+colour(s.id)+'" data-minute="'+s.start+'" title="'+esc(labelTime(s.start)+'–'+labelTime(s.end)+' '+(s.campaign||s.name)+(s.conflict?' · Overlap':''))+'"><span>'+esc(s.campaign||s.name)+'</span><small>'+labelTime(s.start)+'–'+labelTime(s.end)+'</small></button>').join('')+'</div></div>').join('')+'</div>';
      for(const b of calendar.querySelectorAll('[data-minute]'))b.onclick=()=>{q('[data-preview-time]').value=labelTime(Number(b.dataset.minute));inspect();q('[data-results]').scrollIntoView({block:'nearest'});};
    }else{
      const offset=mode==='Month'?(new Date(first+'T12:00Z').getUTCDay()+6)%7:0;
      const start=mode==='Week'?monday:shiftDay(first,-offset);
      const days=mode==='Week'?7:42;
      calendar.innerHTML='<div class="campaign-month">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(n=>'<small>'+n+'</small>').join('')+Array.from({length:days},(_,i)=>{
        const d=shiftDay(start,i),x=daySummary(d,screens);
        return '<button type="button" data-day="'+d+'" class="quiet '+(d===day?'selected ':'')+(mode==='Month'&&d.slice(0,7)!==day.slice(0,7)?'outside':'')+'"><strong>'+Number(d.slice(-2))+'</strong><small>'+x.assigned+'/'+screens.length+' screens</small>'+x.names.slice(0,2).map(n=>'<span>'+esc(n)+'</span>').join('')+(x.names.length>2?'<small>+'+(x.names.length-2)+' more</small>':'')+(x.conflicts?'<small class="campaign-warning">Overlap</small>':'')+'</button>';
      }).join('')+'</div>';
      for(const b of calendar.querySelectorAll('[data-day]'))b.onclick=()=>{day=b.dataset.day;mode='Day';render();};
    }
    inspect();
  }
  function inspect(){
    const t=q('[data-preview-time]').value;if(!t){q('[data-results]').textContent='Choose a time.';return;}
    const when=londonInstant(day,asMinute(t));
    q('[data-results]').innerHTML=previewScreens().map(s=>{
      const {playlist,campaign}=activeProgram(s,state.playlists,when,state.playlistGroups);
      const count=playlist?.items.filter(i=>{const a=state.assets.find(x=>x.id===i.asset);return a&&eligible(a,s.id,when)&&eligible(i,s.id,when);}).length;
      return '<article><div><h3>'+esc(s.name)+'</h3><p>'+esc(s.location||'Location unspecified')+'</p></div><div><strong>'+esc(playlist?.name||'No playlist assigned')+'</strong><p>'+(playlist?count+' eligible items of '+playlist.items.length:'Choose a default playlist or schedule.')+'</p>'+(campaign?'<p>Mixed campaign: '+esc(campaign.playlist.name)+' · one slide every '+campaign.rule.every+' regular slides</p>':'')+'</div>'+btn('program','Edit schedule',s.id)+'</article>';
    }).join('')||'<p>No screens selected.</p>';
  }
  function changePeriod(n){
    if(mode==='Month'){const d=new Date(day.slice(0,7)+'-01T12:00Z');d.setUTCMonth(d.getUTCMonth()+n);day=d.toISOString().slice(0,10);}
    else day=shiftDay(day,n*(mode==='Week'?7:1));render();
  }
  const saved=savedCampaigns(state.screens);
  function renderSaved(){
    const section=q('[data-saved-campaigns]');
    const choices=programChoices(state);
    section.innerHTML='<h2>Saved campaigns</h2><div class="planner-results">'+(saved.map((entry,i)=>{
      const r=entry.rule,playlist=choices.find(p=>p.id===r.playlist);
      const screens=entry.targets.map(id=>state.screens.find(sc=>sc.id===id)?.name).filter(Boolean);
      const hours=r.start===r.end?'All day':r.start+' – '+r.end;
      const dates=r.from||r.until?' · '+(r.from||'Any start')+' – '+(r.until||'No end'):'';
      return '<article><div><h3>'+esc(r.campaign)+'</h3><p>'+esc(playlist?.name||'Playlist unavailable')+' · '+esc(hours+dates)+'</p><p>'+esc(screens.join(', '))+' · '+(r.mode==='mixed'?'Every '+esc(r.every)+' regular slides':'Replace regular slides')+'</p></div>'+
        (canPublish?'<button type="button" class="quiet" data-copy-campaign="'+i+'" aria-label="Copy campaign '+esc(r.campaign)+'">Copy campaign</button>':'')+'</article>';
    }).join('')||'<p>No campaigns saved yet.</p>')+'</div>';
    for(const button of section.querySelectorAll('[data-copy-campaign]'))button.onclick=()=>create(saved[Number(button.dataset.copyCampaign)]);
  }
  function create(source){
    if(draft){draft=null;render();}
    const copy=source?campaignCopyDraft(source,saved):null;
    const section=q('[data-create]');
    if(!state.playlists.length||!state.screens.length){section.hidden=false;section.textContent='Create a playlist and register a display before scheduling a campaign.';return;}
    section.hidden=false;
    section.innerHTML='<div class="campaign-create-head"><h2>Create campaign</h2><button type="button" class="quiet" data-cancel>×</button></div><form data-campaign-form><label>Campaign name<input name="name" required maxlength="100" placeholder="e.g. Breakfast offers"></label><label>Choose playlist<select name="playlist" required><option value="">Select a playlist</option>'+programChoices(state).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><fieldset><legend>How should it play?</legend><label>Playback mode<select name="playbackMode"><option value="mixed">Mixed with regular slides</option><option value="replace">Replace regular slides</option></select></label><label data-interval>Campaign frequency<input type="number" name="every" min="1" max="100" step="1" value="3" required><small>Insert one campaign slide after this many regular slides (e.g. 3 or 5). The count continues across playlist loops.</small></label></fieldset><fieldset><legend>Where should it play?</legend><div class="campaign-targets">'+state.screens.map(s=>'<label><input type="checkbox" name="target" value="'+esc(s.id)+'"> <span>'+esc(s.name)+' <small>'+esc(s.location||'')+'</small></span></label>').join('')+'</div></fieldset><fieldset><legend>When should it play?</legend><label class="campaign-check"><input type="checkbox" name="allDay" checked> Play all day</label><div class="campaign-pair" data-hours hidden><label>Start time<input name="start" type="time" value="08:00" required></label><label>End time<input name="end" type="time" value="12:00" required></label></div><label>Repeat<select name="repeat"><option value="every">Every day</option><option value="weekdays">Weekdays</option><option value="weekends">Weekends</option><option value="custom">Choose days</option><option value="once">One-time campaign</option></select></label><div class="campaign-days">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((n,i)=>'<label><input type="checkbox" name="day" value="'+((i+1)%7)+'" checked> '+n+'</label>').join('')+'</div><div class="campaign-pair"><label>Start date (optional)<input type="date" name="from"></label><label>End date (optional)<input type="date" name="until"></label></div><small>Overnight hours belong to the starting day. Blank dates mean no date limit.</small></fieldset><p class="campaign-note">Mixed campaigns use the next eligible regular schedule or default playlist during overlapping hours. Regular layout stays in place; the mixed campaign takes priority over regular advert insertion. Replace mode plays only the campaign.</p><p data-draft-status role="status"></p><div class="campaign-form-actions"><button type="button" class="quiet" data-draft-preview>Preview campaign</button><button type="submit">Publish campaign</button></div></form>';
    const form=section.querySelector('form'),status=section.querySelector('[data-draft-status]'),fields=form.elements;
    if(copy){
      section.querySelector('h2').textContent='Copy campaign';
      const r=copy.rule;
      fields.name.value=copy.name;
      fields.playlist.value=r.playlist;
      fields.playbackMode.value=r.mode;
      fields.every.value=r.every||3;
      fields.allDay.checked=r.start===r.end;
      fields.start.value=r.start;
      fields.end.value=r.end;
      fields.from.value=r.from;
      fields.until.value=r.until;
      fields.repeat.value=copy.repeat;
      for(const b of form.querySelectorAll('[name=target]'))b.checked=copy.targets.includes(b.value);
      for(const b of form.querySelectorAll('[name=day]'))b.checked=r.days.includes(Number(b.value));
      status.textContent='Copied as a new draft. Review dates and screens before publishing. The original remains unchanged.';
    }
    function read(){
      const fd=new FormData(form),name=String(fd.get('name')||'').trim(),targets=fd.getAll('target'),playlist=fd.get('playlist'),repeat=fd.get('repeat'),from=fd.get('from')||'',until=repeat==='once'?from:fd.get('until')||'';
      if(!name||!playlist||!targets.length)throw Error('Enter a name, choose a playlist and select at least one display.');
      if(repeat==='once'&&!from)throw Error('Choose the date for this one-time campaign.');
      if(from&&until&&until<from)throw Error('End date must be on or after the start date.');
      const days=repeat==='once'?[]:fd.getAll('day').map(Number);
      if(repeat!=='once'&&!days.length)throw Error('Choose at least one weekday.');
      const rule={playlist,start:fd.has('allDay')?'00:00':fd.get('start'),end:fd.has('allDay')?'00:00':fd.get('end'),from,until,days,campaign:name};
      if(fd.get('playbackMode')==='mixed'){
        const every=Number(fd.get('every'));
        if(!Number.isInteger(every)||every<1||every>100)throw Error('Choose a campaign interval of 1–100 regular slides.');
        Object.assign(rule,{mode:'mixed',every});
      }
      if(!fd.has('allDay')&&rule.start===rule.end)throw Error('Use Play all day or choose different start and end times.');
      if(targets.some(id=>rulesFor(state.screens.find(s=>s.id===id)).length>=20))throw Error('A selected screen already has 20 schedule rules. Edit its schedule first.');
      return {action:'campaign',name,targets,rule};
    }
    function updateRepeat(){
      const repeat=fields.repeat.value;
      const picked=repeat==='weekdays'?[1,2,3,4,5]:repeat==='weekends'?[0,6]:[0,1,2,3,4,5,6];
      for(const b of form.querySelectorAll('[name=day]')){if(repeat!=='custom')b.checked=picked.includes(+b.value);b.disabled=repeat==='once';}
      fields.from.required=repeat==='once';fields.until.disabled=repeat==='once';
      if(repeat==='once'&&!fields.from.value)fields.from.value=day;
    }
    fields.playbackMode.onchange=()=>{const mixed=fields.playbackMode.value==='mixed';section.querySelector('[data-interval]').hidden=!mixed;fields.every.disabled=!mixed;};
    fields.playbackMode.onchange();
    fields.repeat.onchange=updateRepeat;
    if(copy)updateRepeat();
    fields.allDay.onchange=()=>{section.querySelector('[data-hours]').hidden=fields.allDay.checked;fields.start.disabled=fields.end.disabled=fields.allDay.checked;};
    fields.allDay.onchange();
    for(const b of form.querySelectorAll('[name=day]'))b.onchange=()=>{fields.repeat.value='custom';};
    form.oninput=()=>{if(draft){draft=null;render();}status.textContent='';};
    section.querySelector('[data-cancel]').onclick=()=>{draft=null;section.hidden=true;render();};
    section.querySelector('[data-draft-preview]').onclick=()=>{if(!form.reportValidity())return;try{draft=read();if(draft.rule.from)day=draft.rule.from;mode='Day';render();status.textContent='Draft preview shown above. No live changes yet.';}catch(e){status.textContent=e.message;}};
    form.onsubmit=async e=>{
      e.preventDefault();const button=form.querySelector('[type=submit]');button.disabled=true;
      try{const cmd=read();status.textContent='Publishing…';await publish(cmd);if(root.isConnected){draft=null;section.hidden=true;render();}}
      catch(err){status.textContent=err.message;button.disabled=false;}
    };
    section.scrollIntoView({block:'nearest'});fields.name.focus({preventScroll:true});
  }
  for(const b of root.querySelectorAll('[data-calendar-view]'))b.onclick=()=>{mode=b.dataset.calendarView;render();};
  q('[data-back]').onclick=()=>changePeriod(-1);q('[data-forward]').onclick=()=>changePeriod(1);
  q('[data-today]').onclick=()=>{day=localDate();render();};
  q('[data-location]').onchange=render;q('[data-preview-time]').oninput=inspect;
  if(canPublish)q('[data-new-campaign]').onclick=()=>create();
  renderSaved();
  render();
}
