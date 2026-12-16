import { mediaKind, thumbnailMarkup, hydrateThumbnails } from './media-library.js';

import { validSeconds, validDuration, playbackSeconds, playlistTiming, MAX_PLAYLIST_ITEMS, DEFAULT_IMAGE_SECONDS } from '../lib/playlist-timing.js';
export { validSeconds };
export function durationLabel(seconds) {
  if(!Number.isFinite(seconds)||seconds<0)return '—';
  const n=Math.floor(seconds), h=Math.floor(n/3600), m=Math.floor(n%3600/60), s=n%60;
  return [h?h+'h':'',m?m+'m':'',s||(!h&&!m)?s+'s':''].filter(Boolean).join(' ');
}
export function moveItem(items,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=items.length||to>=items.length||from===to)return false;
  items.splice(to,0,items.splice(from,1)[0]);return true;
}
export function selectedMediaEntries(selection,assets,remaining=MAX_PLAYLIST_ITEMS){
  const allowed=new Set(assets.map(a=>a.id)),result=[];
  for(const id of new Set(selection)){
    if(!allowed.has(id))throw Error('Invalid media selection.');
    if(result.length>=remaining)throw Error('Playlist capacity exceeded. Select fewer media.');
    result.push({asset:id,seconds:null});
  }
  return result;
}
export function playlistEditor({old,assets,screens,form,save,api,esc,options}){
  if(!assets.length)throw Error('Upload media first.');
  const items=structuredClone(old?.items||[]);
  const selection=new Set();
  const find=id=>assets.find(a=>a.id===id);
  const v=old?.validity||{};
  const scheduleField=(key,label,type,value)=>'<label>'+label+'<input name="validity_'+key+'" type="'+type+'" value="'+esc(value||'')+'"></label>';
  const validityMarkup='<details class="pe-advanced pe-validity" '+(old?.validity?'open':'')+'><summary>3. Playlist schedule &amp; validity <span>Optional</span></summary><p>Leave dates blank for no expiry. All times are London time; equal start and end mean all day.</p><div class="pairs">'+scheduleField('from','Start date','date',v.from)+scheduleField('until','End date','date',v.until)+scheduleField('start','Daily start','time',v.start||'00:00')+scheduleField('end','Daily end','time',v.end||'00:00')+'</div><div class="week">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=>'<label><input type="checkbox" name="validity_day" value="'+((i+1)%7)+'" '+(v.days?.includes((i+1)%7)?'checked':'')+'>'+d+'</label>').join('')+'</div><small>No days selected means every day. An expired playlist falls back to an eligible default, if assigned.</small></details>';
  form(old?'Edit playlist':'Create playlist',
    '<section class="pe"><label>Playlist name<input required maxlength="100" name="name" placeholder="e.g. Breakfast menu" value="'+esc(old?.name)+'"></label><div class="pe-summary"><div><small>Media items</small><strong data-count>0</strong></div><div><small>Total sequence time</small><strong data-total>0s</strong></div><button type="button" class="quiet" data-preview>Preview sequence</button></div><div class="pe-columns"><section class="pe-library" id="playlist-media-picker" data-picker hidden><div class="pe-picker-heading"><h3>Choose media</h3><button type="button" class="quiet" data-close-picker aria-label="Close media selector">×</button></div><p>Tick the media you want, then select Add to playlist.</p><input type="search" data-search placeholder="Search media…" aria-label="Search media"><div class="pe-bulk"><span data-matches></span><button type="button" class="quiet" data-clear-selection disabled>Clear selection</button></div><div class="pe-gallery" data-gallery></div><button type="button" class="quiet" data-more hidden>Show more</button><div class="pe-selection-footer"><span data-selection-count aria-live="polite">No media selected</span><button type="button" data-add-selected disabled>Add to playlist</button></div></section><section class="pe-order"><div class="pe-picker-heading"><h3>Current playlist</h3><button type="button" data-open-picker aria-controls="playlist-media-picker" aria-expanded="false">+ Add media</button></div><p>Reorder or remove media here. Adjust playback duration only if needed.</p><div id="sequence" data-sequence></div><label class="pe-loop"><input type="checkbox" name="loop" '+(old?.loop===false?'':'checked')+'> Repeat playlist continuously</label></section></div>'+validityMarkup+'<details class="pe-advanced" data-rules-box hidden><summary>Individual media scheduling <span data-rule-name></span></summary><div id="rules"></div></details><section class="pe-preview" data-stage hidden><div class="pe-preview-head"><strong data-now>Sequence preview</strong><span data-preview-time></span></div><div class="pe-stage" data-display></div><p data-preview-status role="status"></p><div class="pe-preview-tools"><button type="button" class="quiet" data-prev>Previous</button><button type="button" class="quiet" data-next>Next</button><button type="button" class="quiet" data-stop>Close preview</button></div><small>Sequence preview ignores playlist and individual media schedules. Video playback is muted.</small></section><p class="pe-feedback" data-feedback aria-live="polite"></p></section>',
    'Save playlist',
    fd=>{
      if(selection.size)throw Error('Add or clear your selected media before saving.');
      if(!items.length)throw Error('Add at least one media item.');
      if(items.some(i=>!validDuration(i.seconds)))throw Error('Choose automatic duration or a whole number from 1 to 3600 seconds.');
      const validity={from:fd.get('validity_from')||'',until:fd.get('validity_until')||'',start:fd.get('validity_start')||'00:00',end:fd.get('validity_end')||'00:00',days:fd.getAll('validity_day').map(Number)};
      if(validity.from&&validity.until&&validity.from>validity.until)throw Error('End date must be on or after the start date.');
      return save({action:'playlist',id:old?.id,name:fd.get('name'),loop:fd.has('loop'),items:structuredClone(items),validity:validity.from||validity.until||validity.start!==validity.end||validity.days.length?validity:null});
    }
  );
  const root=document.querySelector('#editor .pe'), q=s=>root.querySelector(s);
  const gallery=q('[data-gallery]'),seq=q('[data-sequence]'),rules=q('#rules'), feedback=q('[data-feedback]');
  const modal=root.closest('dialog');
  let selected=items.length?0:-1, limit=12, stopGallery, stopSequence, previewId=0, timer, previewIndex=0, previewing=false;
  const note=t=>{feedback.textContent=t;};
  function setPicker(open,focus=true){
    q('[data-picker]').hidden=!open;
    q('.pe-columns').classList.toggle('picker-closed',!open);
    q('[data-open-picker]').setAttribute('aria-expanded',String(open));
    if(open){renderGallery();if(focus){q('[data-search]').scrollIntoView({block:'nearest'});q('[data-search]').focus({preventScroll:true});}}
    else{stopGallery?.();stopGallery=undefined;if(focus)q('[data-open-picker]').focus({preventScroll:true});}
  }
  function clearStage(){
    clearTimeout(timer);timer=undefined;
    const display=q('[data-display]');
    for(const v of display.querySelectorAll('video')){v.pause();v.removeAttribute('src');v.load();}
    display.replaceChildren();
  }
  function stopPreview(){
    previewId++;previewing=false;clearStage();q('[data-stage]').hidden=true;
  }
  function dispose(){stopGallery?.();stopSequence?.();stopPreview();modal?.removeEventListener('close',dispose);}
  modal?.addEventListener('close',dispose,{once:true});
  const current=()=>root.isConnected&&(!modal||modal.open);
  const resolve=id=>api('preview?id='+encodeURIComponent(id));
  function summary(){
    q('[data-count]').textContent=items.length;
    const timing=playlistTiming(items,assets);
    q('[data-total]').textContent=items.every(i=>validDuration(i.seconds))?durationLabel(timing.seconds)+(timing.fullVideos?' + '+timing.fullVideos+' full video'+(timing.fullVideos===1?'':'s'):''):'Check durations';
    q('[data-preview]').disabled=!items.length||items.some(i=>!validDuration(i.seconds));
  }
  function selectedCount(){return selection.size;}
  function updateSelection(){
    const count=selectedCount(),remaining=MAX_PLAYLIST_ITEMS-items.length;
    q('[data-selection-count]').textContent=count?count+' '+(count===1?'item':'items')+' selected':'No media selected';
    q('[data-add-selected]').textContent=count?'Add '+count+' to playlist':'Add to playlist';
    q('[data-add-selected]').disabled=!count||count>remaining;
    q('[data-clear-selection]').disabled=!count;
    for(const row of gallery.querySelectorAll('[data-pick]')){
      const id=row.dataset.pick,checked=selection.has(id);
      row.dataset.selected=String(checked);
      row.querySelector('[data-select]').checked=checked;
      row.querySelector('[data-select]').disabled=!checked&&count>=remaining;
      const thumb=row.querySelector('.library-thumbnail');
      thumb.disabled=!checked&&count>=remaining;
      thumb.setAttribute('aria-pressed',String(checked));
    }
  }
  function selectMedia(id,checked){
    if(!find(id))return;
    if(checked&&!selection.has(id)&&selection.size>=MAX_PLAYLIST_ITEMS-items.length){
      note('Playlist capacity reached. Remove an item or select fewer media.');updateSelection();return;
    }
    if(checked)selection.add(id);else selection.delete(id);
    updateSelection();
  }
  function matchingAssets(){const search=q('[data-search]').value.trim().toLowerCase();return assets.filter(a=>[a.name,a.category,mediaKind(a.mime)].some(v=>String(v||'').toLowerCase().includes(search)));}
  function renderGallery(){
    stopGallery?.();
    const matches=matchingAssets();
    q('[data-matches]').textContent=matches.length+' available';
    gallery.innerHTML=matches.slice(0,limit).map(a=>'<article class="pe-pick" data-pick="'+esc(a.id)+'">'+thumbnailMarkup(a,esc)+'<div class="pe-pick-info"><strong title="'+esc(a.name)+'">'+esc(a.name)+'</strong><small>'+esc(mediaKind(a.mime))+'</small></div><label class="pe-select-label"><input type="checkbox" data-select aria-label="Select '+esc(a.name)+'"></label></article>').join('')||'<p>No matching media.</p>';
    for(const row of gallery.querySelectorAll('[data-pick]')){
      const id=row.dataset.pick;
      const thumb=row.querySelector('.library-thumbnail');
      thumb.removeAttribute('data-action');thumb.querySelector('.thumbnail-play')?.remove();
      thumb.onclick=()=>selectMedia(id,!selection.has(id));
      thumb.setAttribute('aria-label','Select '+(find(id)?.name||'media'));
      row.querySelector('[data-select]').onchange=e=>selectMedia(id,e.target.checked);
    }
    q('[data-more]').hidden=matches.length<=limit;
    updateSelection();
    stopGallery=hydrateThumbnails(gallery,resolve,current);
  }
  function renderRules(){
    const box=q('[data-rules-box]'),it=items[selected];box.hidden=!it;
    if(!it){rules.replaceChildren();return;}
    q('[data-rule-name]').textContent='· '+(find(it.asset)?.name||'Media');
    const r=it.rule||{};
    const input=(key,title,type,value)=>'<label>'+title+'<input type="'+type+'" data-key="'+key+'" value="'+esc(value||'')+'"></label>';
    rules.innerHTML='<p>Optional: restrict this item to a date, time, weekday or screen. Default: all day, every day.</p><div class="pairs">'+input('from','Start date','date',r.from)+input('until','End date','date',r.until)+input('start','Daily start (London)','time',r.start||'00:00')+input('end','Daily end (London)','time',r.end||'00:00')+'</div><div class="week">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=>'<label><input type="checkbox" value="'+((i+1)%7)+'" '+(r.days?.includes((i+1)%7)?'checked':'')+'>'+d+'</label>').join('')+'</div><label>Screen<select data-key="screen"><option value="">All assigned screens</option>'+options(screens,r.screen)+'</select></label><small>Blank dates mean no date limit. No days selected means every day. Equal times mean all day.</small><button type="button" class="quiet" data-clear>Clear rules</button>';
    rules.oninput=()=>{
      stopPreview();it.rule=Object.fromEntries([...rules.querySelectorAll('[data-key]')].map(el=>[el.dataset.key,el.value]));
      it.rule.days=[...rules.querySelectorAll('input[type=checkbox]:checked')].map(el=>Number(el.value));
      const badge=seq.children[selected]?.querySelector('[data-rule-status]');if(badge)badge.textContent='Scheduled';
    };
    rules.querySelector('[data-clear]').onclick=()=>{delete it.rule;renderSequence();};
  }
  function reorder(from,to){if(moveItem(items,from,to)){stopPreview();selected=to;renderSequence();}}
  function renderSequence(){
    stopSequence?.();
    seq.innerHTML=items.map((it,i)=>{
      const a=find(it.asset)||{id:it.asset,name:'Missing media',mime:''};
      return '<article class="pe-track '+(i===selected?'selected':'')+'"><div class="pe-track-top"><button type="button" class="quiet pe-handle" draggable="true" data-drag aria-label="Drag item '+(i+1)+'">⋮⋮</button><span class="pe-index">'+(i+1)+'</span><div class="pe-mini">'+thumbnailMarkup(a,esc)+'</div><div class="pe-track-name"><strong>'+esc(a.name)+'</strong><small data-rule-status>'+(it.rule?'Scheduled':'All day')+'</small></div><button type="button" class="quiet" data-up aria-label="Move item '+(i+1)+' earlier" '+(!i?'disabled':'')+'>↑</button><button type="button" class="quiet" data-down aria-label="Move item '+(i+1)+' later" '+(i===items.length-1?'disabled':'')+'>↓</button><button type="button" class="quiet" data-remove aria-label="Remove '+esc(a.name)+' from playlist" title="Remove from playlist">×</button></div><div class="pe-track-tools"><label class="pe-duration-mode">Playback duration<select data-mode aria-label="Playback duration for '+esc(a.name)+'"><option value="auto" '+(it.seconds===null?'selected':'')+'>'+ (a.mime.startsWith('video/')?'Play full video':'Automatic (10 seconds)')+'</option><option value="custom" '+(it.seconds!==null?'selected':'')+'>Custom duration</option></select></label><div class="pe-duration-custom" '+(it.seconds===null?'hidden':'')+'><label>Slide to adjust<input type="range" data-range min="1" max="'+Math.max(120,validSeconds(it.seconds)?it.seconds:10)+'" step="1" value="'+(validSeconds(it.seconds)?it.seconds:10)+'" aria-label="Duration slider for '+esc(a.name)+'"></label><label>Seconds<input type="number" data-seconds min="1" max="3600" step="1" '+(it.seconds===null?'disabled':'required')+' value="'+(it.seconds===null?10:esc(it.seconds))+'" aria-label="Duration in seconds for '+esc(a.name)+'"></label><div class="pe-presets">'+[5,10,15,30,60].map(n=>'<button type="button" class="quiet" data-seconds-preset="'+n+'">'+n+'s</button>').join('')+'</div></div><button type="button" class="quiet" data-duplicate>Duplicate</button><button type="button" class="quiet" data-schedule>Schedule</button></div></article>';
    }).join('')||'<div class="pe-empty">Your playlist is empty. Add media from the library to get started.</div>';
    [...seq.querySelectorAll('.pe-track')].forEach((row,i)=>{
      const it=items[i], input=row.querySelector('[data-seconds]');
      const thumb=row.querySelector('.library-thumbnail');thumb.removeAttribute('data-action');thumb.onclick=()=>{stopPreview();showPreview(i);q('[data-stage]').scrollIntoView({block:'nearest'});};
      const range=row.querySelector('[data-range]'),mode=row.querySelector('[data-mode]'),custom=row.querySelector('.pe-duration-custom');
      const setSeconds=n=>{stopPreview();it.seconds=n;if(validSeconds(n)){range.max=Math.max(120,n);range.value=n;input.value=n;}summary();};
      mode.onchange=()=>{stopPreview();const auto=mode.value==='auto';custom.hidden=auto;input.disabled=auto;input.required=!auto;it.seconds=auto?null:(validSeconds(input.valueAsNumber)?input.valueAsNumber:DEFAULT_IMAGE_SECONDS);if(!auto)setSeconds(it.seconds);summary();};
      input.oninput=()=>{stopPreview();it.seconds=input.valueAsNumber;if(validSeconds(it.seconds)){range.max=Math.max(120,it.seconds);range.value=it.seconds;}summary();};
      range.oninput=()=>{setSeconds(range.valueAsNumber);};
      for(const b of row.querySelectorAll('[data-seconds-preset]'))b.onclick=()=>setSeconds(Number(b.dataset.secondsPreset));
      row.querySelector('[data-duplicate]').onclick=()=>{if(items.length>=MAX_PLAYLIST_ITEMS){note('Playlist limit reached.');return;}stopPreview();items.splice(i+1,0,structuredClone(it));selected=i+1;renderSequence();note('Media duplicated with its timing and rules.');};
      row.querySelector('[data-up]').onclick=()=>reorder(i,i-1);
      row.querySelector('[data-down]').onclick=()=>reorder(i,i+1);
      row.querySelector('[data-remove]').onclick=()=>{stopPreview();const removed=items.splice(i,1)[0];selected=items.length?Math.min(i,items.length-1):-1;renderSequence();note((find(removed.asset)?.name||'Media')+' removed from playlist. The original file remains in the library.');};
      row.querySelector('[data-schedule]').onclick=()=>{selected=i;renderSequence();q('[data-rules-box]').open=true;q('[data-rules-box]').scrollIntoView({block:'nearest'});};
      row.querySelector('[data-drag]').ondragstart=e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-ligera-index',String(i));};
      row.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-ligera-index'))e.preventDefault();};
      row.ondrop=e=>{e.preventDefault();const n=e.dataTransfer.getData('application/x-ligera-index');if(/^\d+$/.test(n))reorder(Number(n),i);};
    });
    stopSequence=hydrateThumbnails(seq,resolve,current);summary();renderRules();updateSelection();
  }
  async function showPreview(index){
    if(!items.length||items.some(i=>!validDuration(i.seconds)))return;
    const version=++previewId;clearStage();previewing=true;previewIndex=index;q('[data-stage]').hidden=false;
    const it=items[index],a=find(it.asset),display=q('[data-display]'), status=q('[data-preview-status]');
    const valid=()=>current()&&previewing&&version===previewId;
    q('[data-now]').textContent=(index+1)+' / '+items.length+' · '+(a?.name||'Media');
    const seconds=playbackSeconds({...it,mime:a?.mime});
    q('[data-preview-time]').textContent=seconds===null?'Full video':durationLabel(seconds);
    q('[data-prev]').disabled=index===0;q('[data-next]').disabled=index===items.length-1;
    status.textContent='Loading preview…';
    const finish=()=>{if(!valid())return;clearTimeout(timer);timer=undefined;if(index+1<items.length)showPreview(index+1);else{previewing=false;status.textContent='Preview finished.';for(const v of display.querySelectorAll('video'))v.pause();}};
    const advance=()=>{if(!valid())return;status.textContent='Playing sequence';if(seconds!==null){clearTimeout(timer);timer=setTimeout(finish,seconds*1000);}};
    if(!a){status.textContent='Media missing.';return;}
    if(a.mime==='text/plain'||a.mime==='text/html'){const p=document.createElement('p');p.textContent=a.mime==='text/plain'?(a.text||a.name):'Web page: '+a.name+' (preview placeholder)';display.append(p);advance();return;}
    try{
      const {url}=await resolve(a.id);if(!valid())return;
      if(typeof url!=='string'||!/^https:\/\//i.test(url))throw Error();
      const video=a.mime.startsWith('video/'),node=document.createElement(video?'video':'img');
      node.onerror=()=>{if(valid()){clearTimeout(timer);status.textContent='Preview unavailable. Use Next to continue.';}};
      if(video){node.muted=true;node.playsInline=true;node.controls=true;node.preload='metadata';node.onplaying=()=>{if(valid()&&!timer)advance();};node.onpause=()=>{if(valid()&&!node.ended){clearTimeout(timer);timer=undefined;}};node.onended=finish;}
      else{node.alt=a.name;node.onload=()=>{if(valid())advance();};}
      display.append(node);node.src=url;
      if(video){timer=undefined;node.play().catch(()=>{if(valid())status.textContent='Press play to start this video.';});}
    }catch{if(valid())status.textContent='Preview unavailable. Use Next to continue.';}
  }
  q('[data-clear-selection]').onclick=()=>{selection.clear();updateSelection();note('Selection cleared. Existing playlist entries are unchanged.');};
  q('[data-add-selected]').onclick=()=>{
    try{
      const chosen=selectedMediaEntries(selection,assets,MAX_PLAYLIST_ITEMS-items.length);
      if(!chosen.length)return;
      stopPreview();items.push(...chosen);selection.clear();selected=items.length-1;
      renderSequence();setPicker(false);note(chosen.length+' selected '+(chosen.length===1?'entry added.':'entries added.')+' You can change the playback order and duration.');
    }catch(e){note(e.message);}
  };
  q('[data-open-picker]').onclick=()=>setPicker(true);
  q('[data-close-picker]').onclick=()=>{if(selection.size){note('Selection cleared. Current playlist is unchanged.');selection.clear();updateSelection();}setPicker(false);};
  q('[data-search]').oninput=()=>{limit=12;renderGallery();};
  q('[data-more]').onclick=()=>{limit+=12;renderGallery();};
  q('[data-preview]').onclick=()=>{stopPreview();showPreview(0);q('[data-stage]').scrollIntoView({block:'nearest'});};
  q('[data-stop]').onclick=stopPreview;
  q('[data-prev]').onclick=()=>{if(previewIndex>0)showPreview(previewIndex-1);};
  q('[data-next]').onclick=()=>{if(previewIndex+1<items.length)showPreview(previewIndex+1);};
  setPicker(!items.length,false);renderSequence();
}
