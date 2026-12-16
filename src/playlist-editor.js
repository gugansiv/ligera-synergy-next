import { mediaKind, thumbnailMarkup, hydrateThumbnails } from './media-library.js';

export const validSeconds = n => Number.isInteger(n) && n >= 1 && n <= 3600;
export function durationLabel(seconds) {
  if(!Number.isFinite(seconds)||seconds<0)return '—';
  const n=Math.floor(seconds), h=Math.floor(n/3600), m=Math.floor(n%3600/60), s=n%60;
  return [h?h+'h':'',m?m+'m':'',s||(!h&&!m)?s+'s':''].filter(Boolean).join(' ');
}
export function moveItem(items,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=items.length||to>=items.length||from===to)return false;
  items.splice(to,0,items.splice(from,1)[0]);return true;
}
export function playlistEditor({old,assets,screens,form,save,api,esc,options}){
  if(!assets.length)throw Error('Upload media first.');
  const items=structuredClone(old?.items||[]);
  const find=id=>assets.find(a=>a.id===id);
  form(old?'Edit playlist':'Create playlist',
    '<section class="pe"><label>Playlist name<input required maxlength="100" name="name" placeholder="e.g. Breakfast menu" value="'+esc(old?.name)+'"></label><div class="pe-summary"><div><small>Media items</small><strong data-count>0</strong></div><div><small>Total sequence time</small><strong data-total>0s</strong></div><button type="button" class="quiet" data-preview>Preview sequence</button></div><div class="pe-columns"><section class="pe-library"><h3>1. Choose media</h3><p>Click Add to include an image, video or notice.</p><input type="search" data-search placeholder="Search media…" aria-label="Search media"><div class="pe-gallery" data-gallery></div><button type="button" class="quiet" data-more hidden>Show more</button></section><section class="pe-order"><h3>2. Arrange playback</h3><p>Set how long each item appears. Drag the handle or use the arrows to reorder.</p><div id="sequence" data-sequence></div><label class="pe-loop"><input type="checkbox" name="loop" '+(old?.loop===false?'':'checked')+'> Repeat playlist continuously</label></section></div><details class="pe-advanced" data-rules-box hidden><summary>Advanced scheduling <span data-rule-name></span></summary><div id="rules"></div></details><section class="pe-preview" data-stage hidden><div class="pe-preview-head"><strong data-now>Sequence preview</strong><span data-preview-time></span></div><div class="pe-stage" data-display></div><p data-preview-status role="status"></p><div class="pe-preview-tools"><button type="button" class="quiet" data-prev>Previous</button><button type="button" class="quiet" data-next>Next</button><button type="button" class="quiet" data-stop>Close preview</button></div><small>Sequence preview ignores time and screen rules. Video playback is muted.</small></section><p class="pe-feedback" data-feedback aria-live="polite"></p></section>',
    'Save playlist',
    fd=>{
      if(!items.length)throw Error('Add at least one media item.');
      if(items.some(i=>!validSeconds(i.seconds)))throw Error('Set each duration to a whole number between 1 and 3600 seconds.');
      return save({action:'playlist',id:old?.id,name:fd.get('name'),loop:fd.has('loop'),items:structuredClone(items)});
    }
  );
  const root=document.querySelector('#editor .pe'), q=s=>root.querySelector(s);
  const gallery=q('[data-gallery]'),seq=q('[data-sequence]'),rules=q('#rules'), feedback=q('[data-feedback]');
  const modal=root.closest('dialog');
  let selected=items.length?0:-1, limit=12, stopGallery, stopSequence, previewId=0, timer, previewIndex=0, previewing=false;
  const note=t=>{feedback.textContent=t;};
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
    q('[data-total]').textContent=items.every(i=>validSeconds(i.seconds))?durationLabel(items.reduce((n,i)=>n+i.seconds,0)):'Check durations';
    q('[data-preview]').disabled=!items.length||items.some(i=>!validSeconds(i.seconds));
  }
  function add(id){
    if(items.length>=100){note('Maximum 100 items per playlist.');return;}
    if(!find(id))return;
    stopPreview();items.push({asset:id,seconds:10});selected=items.length-1;renderSequence();note('Media added. Set its duration or change the play order.');
  }
  function renderGallery(){
    stopGallery?.();
    const search=q('[data-search]').value.trim().toLowerCase();
    const matches=assets.filter(a=>[a.name,a.category,mediaKind(a.mime)].some(v=>String(v||'').toLowerCase().includes(search)));
    gallery.innerHTML=matches.slice(0,limit).map(a=>'<article class="pe-pick">'+thumbnailMarkup(a,esc)+'<strong>'+esc(a.name)+'</strong><small>'+esc(mediaKind(a.mime))+'</small><button type="button" data-add="'+esc(a.id)+'">+ Add</button></article>').join('')||'<p>No matching media.</p>';
    for(const b of gallery.querySelectorAll('.library-thumbnail')){b.removeAttribute('data-action');b.querySelector('.thumbnail-play')?.remove();b.onclick=()=>add(b.dataset.id);b.setAttribute('aria-label','Add '+(find(b.dataset.id)?.name||'media'));}
    for(const b of gallery.querySelectorAll('[data-add]'))b.onclick=()=>add(b.dataset.add);
    q('[data-more]').hidden=matches.length<=limit;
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
  async function videoLength(it,button){
    const asset=find(it.asset);if(!asset||!asset.mime.startsWith('video/'))return;
    const before=it.seconds;button.disabled=true;button.textContent='Reading…';
    let video,timeout;
    try{
      const {url}=await resolve(it.asset);if(!current()||!items.includes(it))return;
      if(typeof url!=='string'||!/^https:\/\//i.test(url))throw Error();
      video=document.createElement('video');video.preload='metadata';
      const seconds=await new Promise((ok,bad)=>{video.onloadedmetadata=()=>ok(Math.ceil(video.duration));video.onerror=bad;timeout=setTimeout(bad,12000);video.src=url;});
      if(current()&&items.includes(it)&&it.seconds===before&&validSeconds(seconds)){it.seconds=seconds;stopPreview();renderSequence();note('Duration set to video length: '+durationLabel(seconds)+'.');}
      else if(current()&&!validSeconds(seconds))note('Video length unavailable or exceeds 3600 seconds. Set duration manually.');
    }catch{if(current())note('Could not read video duration. Set it manually.');}
    finally{clearTimeout(timeout);if(video){video.removeAttribute('src');video.load();}if(button.isConnected){button.disabled=false;button.textContent='Use video length';}}
  }
  function renderSequence(){
    stopSequence?.();
    seq.innerHTML=items.map((it,i)=>{
      const a=find(it.asset)||{id:it.asset,name:'Missing media',mime:''};
      return '<article class="pe-track '+(i===selected?'selected':'')+'"><div class="pe-track-top"><button type="button" class="quiet pe-handle" draggable="true" data-drag aria-label="Drag item '+(i+1)+'">⋮⋮</button><span class="pe-index">'+(i+1)+'</span><div class="pe-mini">'+thumbnailMarkup(a,esc)+'</div><div class="pe-track-name"><strong>'+esc(a.name)+'</strong><small data-rule-status>'+(it.rule?'Scheduled':'All day')+'</small></div><button type="button" class="quiet" data-up aria-label="Move item '+(i+1)+' earlier" '+(!i?'disabled':'')+'>↑</button><button type="button" class="quiet" data-down aria-label="Move item '+(i+1)+' later" '+(i===items.length-1?'disabled':'')+'>↓</button><button type="button" class="quiet" data-remove aria-label="Remove item '+(i+1)+'">×</button></div><div class="pe-track-tools"><label>Duration (seconds)<input type="number" data-seconds min="1" max="3600" step="1" required value="'+esc(it.seconds)+'" aria-label="Duration in seconds for '+esc(a.name)+'"></label><div class="pe-presets">'+[5,10,15,30].map(n=>'<button type="button" class="quiet" data-seconds-preset="'+n+'">'+n+'s</button>').join('')+'</div>'+(a.mime.startsWith('video/')?'<button type="button" class="quiet" data-length>Use video length</button>':'')+'<button type="button" class="quiet" data-schedule>Schedule</button></div></article>';
    }).join('')||'<div class="pe-empty">Your playlist is empty. Add media from the library to get started.</div>';
    [...seq.querySelectorAll('.pe-track')].forEach((row,i)=>{
      const it=items[i], input=row.querySelector('[data-seconds]');
      const thumb=row.querySelector('.library-thumbnail');thumb.removeAttribute('data-action');thumb.onclick=()=>{stopPreview();showPreview(i);q('[data-stage]').scrollIntoView({block:'nearest'});};
      input.oninput=()=>{stopPreview();it.seconds=input.valueAsNumber;summary();};
      for(const b of row.querySelectorAll('[data-seconds-preset]'))b.onclick=()=>{stopPreview();it.seconds=Number(b.dataset.secondsPreset);input.value=it.seconds;summary();};
      row.querySelector('[data-length]')?.addEventListener('click',e=>videoLength(it,e.currentTarget));
      row.querySelector('[data-up]').onclick=()=>reorder(i,i-1);
      row.querySelector('[data-down]').onclick=()=>reorder(i,i+1);
      row.querySelector('[data-remove]').onclick=()=>{stopPreview();items.splice(i,1);selected=items.length?Math.min(i,items.length-1):-1;renderSequence();};
      row.querySelector('[data-schedule]').onclick=()=>{selected=i;renderSequence();q('[data-rules-box]').open=true;q('[data-rules-box]').scrollIntoView({block:'nearest'});};
      row.querySelector('[data-drag]').ondragstart=e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-ligera-index',String(i));};
      row.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-ligera-index'))e.preventDefault();};
      row.ondrop=e=>{e.preventDefault();const n=e.dataTransfer.getData('application/x-ligera-index');if(/^\d+$/.test(n))reorder(Number(n),i);};
    });
    stopSequence=hydrateThumbnails(seq,resolve,current);summary();renderRules();
  }
  async function showPreview(index){
    if(!items.length||items.some(i=>!validSeconds(i.seconds)))return;
    const version=++previewId;clearStage();previewing=true;previewIndex=index;q('[data-stage]').hidden=false;
    const it=items[index],a=find(it.asset),display=q('[data-display]'), status=q('[data-preview-status]');
    const valid=()=>current()&&previewing&&version===previewId;
    q('[data-now]').textContent=(index+1)+' / '+items.length+' · '+(a?.name||'Media');
    q('[data-preview-time]').textContent=durationLabel(it.seconds);
    q('[data-prev]').disabled=index===0;q('[data-next]').disabled=index===items.length-1;
    status.textContent='Loading preview…';
    const advance=()=>{if(!valid())return;status.textContent='Playing sequence';timer=setTimeout(()=>{if(valid()){if(index+1<items.length)showPreview(index+1);else{status.textContent='Preview finished.';for(const v of display.querySelectorAll('video'))v.pause();}}},it.seconds*1000);};
    if(!a){status.textContent='Media missing.';return;}
    if(a.mime==='text/plain'||a.mime==='text/html'){const p=document.createElement('p');p.textContent=a.mime==='text/plain'?(a.text||a.name):'Web page: '+a.name+' (preview placeholder)';display.append(p);advance();return;}
    try{
      const {url}=await resolve(a.id);if(!valid())return;
      if(typeof url!=='string'||!/^https:\/\//i.test(url))throw Error();
      const video=a.mime.startsWith('video/'),node=document.createElement(video?'video':'img');
      node.onerror=()=>{if(valid()){clearTimeout(timer);status.textContent='Preview unavailable. Use Next to continue.';}};
      if(video){node.muted=true;node.playsInline=true;node.controls=true;node.preload='metadata';node.onplaying=()=>{if(valid()&&!timer)advance();};node.onpause=()=>{if(valid()&&!node.ended){clearTimeout(timer);timer=undefined;}};node.onended=()=>{if(valid()&&!timer)advance();};}
      else{node.alt=a.name;node.onload=()=>{if(valid())advance();};}
      display.append(node);node.src=url;
      if(video){timer=undefined;node.play().catch(()=>{if(valid())status.textContent='Press play to start this video.';});}
    }catch{if(valid())status.textContent='Preview unavailable. Use Next to continue.';}
  }
  q('[data-search]').oninput=()=>{limit=12;renderGallery();};
  q('[data-more]').onclick=()=>{limit+=12;renderGallery();};
  q('[data-preview]').onclick=()=>{stopPreview();showPreview(0);q('[data-stage]').scrollIntoView({block:'nearest'});};
  q('[data-stop]').onclick=stopPreview;
  q('[data-prev]').onclick=()=>{if(previewIndex>0)showPreview(previewIndex-1);};
  q('[data-next]').onclick=()=>{if(previewIndex+1<items.length)showPreview(previewIndex+1);};
  renderGallery();renderSequence();
}
