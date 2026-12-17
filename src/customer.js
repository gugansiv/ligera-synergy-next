import { playlistEditor } from './playlist-editor.js';
import { eligible, estimatedCost, localDate, activeBroadcast } from '../lib/playback.js';
import { layouts, zones, activeRule, portraitLayouts, layoutNames, layoutWeights, validWeights, displayGrid } from '../lib/presentation.js';
import QRCode from 'qrcode';
import { renderWeather } from './weather-widget.js';
import './weather-widget.css';
import { widgetLibrary } from './widget-library.js';
import { mountWidgets } from './extra-widgets.js';
import { weatherStyles } from '../lib/widgets.js';
import './widget-library.css';
import './screen-designer.css';
import { activePlaylist, programChoices, assignedPlaylistIds } from '../lib/model.js';
import './customer.css';

export function customer({
  state,
  api,
  esc,
  options,
  save,
  form,
  dialog,
  seen,
  btn,
  panel,
  notice,
}) {
  const { screens, assets, playlists } = state;
  const find = (id) => assets.find((a) => a.id === id);
  const list = (id) => playlists.find((p) => p.id === id);
  const now = new Date();
  const previews = new Map();
  const media = (id, fit = 'cover') => {
    const a = find(id);
    if (!a) return '<span>No scheduled media</span>';
    if (a.mime === 'text/plain' || a.mime === 'text/html')
      return '<span>' + esc(a.text || a.name) + '</span>';
    const tag = a.mime.startsWith('video') ? 'video' : 'img';
    return (
      '<' +
      tag +
      ' data-media="' +
      esc(id) +
      '" style="object-fit:' +
      fit +
      '" ' +
      (tag === 'video'
        ? 'muted playsinline preload="metadata"></video>'
        : 'alt="' + esc(a.name) + '">')
    );
  };
  function hydrate(root) {
    const pending = [...root.querySelectorAll('[data-media]')];
    async function worker() {
      while (pending.length) {
        const node = pending.shift();
        if (!node.isConnected) continue;
        const id = node.dataset.media;
        if (!previews.has(id)) previews.set(id, api('preview?id=' + encodeURIComponent(id)));
        const fallback = () =>
          node.replaceWith(document.createTextNode(find(id)?.name || 'Preview unavailable'));
        try {
          const { url } = await previews.get(id);
          if (node.isConnected) {
            node.onerror = fallback;
            node.src = url;
          }
        } catch {
          fallback();
        }
      }
    }
    for (let n = 0; n < 3; n++) void worker();
  }
  function currentItem(p, screen) {
    return p?.items.find(
      (i) => eligible(i, screen, now) && find(i.asset) && eligible(find(i.asset), screen, now)
    )?.asset;
  }
  function card(sc) {
    if (sc.licensed === false) {
      const hint =
        {
          issued: 'Enter your key to activate',
          pending: 'Check Support for payment details',
          expired: 'Ask Support for a new key',
        }[sc.licenceStatus] || 'Request approval to resume';
      return (
        '<div class="still paused-preview"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8v8m4-8v8"/></svg><strong>Playback paused</strong><small>' +
        hint +
        '</small></div>'
      );
    }
    const alert = activeBroadcast(state, sc.id);
    const p = activePlaylist(sc,playlists,now,state.playlistGroups);
    return (
      '<div class="still ' +
      (seen(sc) === 'Online' ? '' : 'dim') +
      '">' +
      (alert ? '<strong>' + esc(alert.kind) + '</strong>' : media(currentItem(p, sc.id))) +
      '</div>'
    );
  }
  const { additional, limit, paused } = state.licence || {
    additional: 0,
    limit: 1,
    paused: Math.max(0, screens.length - 1),
  };
  function pricing() {
    return (
      '<div class="licence-strip"><span>' +
      (screens.length - paused) +
      ' of ' +
      limit +
      ' screens in use' +
      (paused ? ' · ' + paused + ' paused' : '') +
      '</span><strong>£' +
      estimatedCost(limit) +
      ' / month</strong><button data-tab="Licences" class="quiet">View licences →</button></div>'
    );
  }
  function licenses() {
    const rows = screens
      .map((sc) => {
        const pending = sc.licensed === false;
        const label = sc.licenceStatus === 'free' ? 'Included' : pending ? seen(sc) : '£2 / month';
        const action =
          sc.licenceStatus === 'issued'
            ? btn('activateScreen', 'Enter licence key', sc.id)
            : ['pending', 'expired'].includes(sc.licenceStatus)
              ? btn('paymentTicket', 'Payment ticket', sc.id)
              : ['rejected', 'revoked'].includes(sc.licenceStatus)
                ? btn('requestScreen', 'Request again', sc.id)
                : '';
        return (
          '<div class="plan-row"><div><b>' +
          esc(sc.name) +
          '</b><small>' +
          esc(sc.location) +
          '</small></div><span class="' +
          (pending ? 'due' : '') +
          '">' +
          esc(label) +
          '</span>' +
          action +
          '</div>'
        );
      })
      .join('');
    panel.innerHTML =
      '<div class="overview-head fleet-title"><div><p>' +
      esc(state.business) +
      '</p><h1>Screen licences</h1></div><button data-tab="Screens">Manage screens</button></div>' +
      '<div class="plan-grid"><section><div class="plan-total"><div><small>Monthly licence cost</small><strong>£' +
      estimatedCost(limit) +
      '</strong></div><div>1 free screen<br>' +
      additional +
      ' additional ' +
      (additional === 1 ? 'licence' : 'licences') +
      '</div></div>' +
      '<h3>Registered screens · ' +
      screens.length +
      '</h3>' +
      (rows || '<p>Your first screen is included. Add it in Screens.</p>') +
      '</section><aside><section><h3>Monthly estimate</h3><p>One screen is free. Each extra screen costs £2 per month.</p><label>Total screens<input id="quantity" type="number" min="1" max="100000" step="1" value="' +
      Math.max(limit, screens.length) +
      '"></label><output id="price" for="quantity" aria-live="polite"></output></section>' +
      '<section><h3>Activating an extra screen</h3><ol><li>Add the screen in Screens.</li><li>Pay using the link in your Support ticket.</li><li>Wait for approval or enter your one-time key.</li></ol><button data-tab="Support">Support tickets</button></section></aside></div>';
    const q = panel.querySelector('#quantity');
    q.oninput = () =>
      (panel.querySelector('#price').textContent =
        q.value && q.validity.valid
          ? '£' + estimatedCost(Number(q.value)) + ' per month'
          : 'Enter a whole number of screens.');
    q.oninput();
  }
  function timeline() {
    const host = panel.querySelector('#daily');
    if (!host || !screens.length) return;
    host.innerHTML =
      '<div class="sectionhead"><h2>Today’s schedule</h2><select aria-label="Schedule screen">' +
      options(screens) +
      '</select></div><div class="day-line"></div>';
    const select = host.querySelector('select');
    select.onchange = () => {
      const sc = screens.find((s) => s.id === select.value);
      const rules = sc.rules || (sc.schedule ? [sc.schedule] : []);
      const day = localDate(now);
      const shown = rules.filter((r) => activeRule({ ...r, start: '00:00', end: '00:00' }, now));
      host.querySelector('.day-line').innerHTML =
        '<div>Default · ' +
        esc(programChoices(state).find(p=>p.id===sc.playlist)?.name || 'Unassigned') +
        '</div>' +
        shown
          .map(
            (r) =>
              '<div class="' +
              (activeRule(r, now) ? 'on' : '') +
              '">' +
              esc(r.start) +
              ' – ' +
              esc(r.end) +
              ' · ' +
              esc(programChoices(state).find(p=>p.id===r.playlist)?.name) + (r.mode==='mixed'?' · every '+esc(r.every)+' slides':'') +
              '</div>'
          )
          .join('') +
        '<small>London · ' +
        day +
        '</small>';
    };
    select.onchange();
  }
  function playlist(id) {
    return playlistEditor({old:list(id),assets,screens,form,api,esc,options,save:cmd=>save(cmd,state)});
  }
  function designer(){
    panel.innerHTML='<section class="sd"><div class="sd-crumb">Layouts <span>›</span> <strong>Screen Designer</strong></div><header class="sd-header"><div class="sd-heading"><span class="sd-heading-icon" aria-hidden="true">▦</span><div><h1>Screen Designer</h1><p>Create and customise your screen layout with media and widgets.</p></div></div><div class="sd-header-actions" hidden><button class="quiet" type="button" data-save-draft>Save draft</button><button class="quiet" type="button" data-full-preview>▶ Preview</button><button type="submit" form="layout-form">Publish layout</button></div></header></section>';
    const root=panel.querySelector('.sd');
    if(!playlists.length){root.innerHTML+='<p>Create a playlist first.</p><button data-tab="Playlists">Open playlists</button>';return;}
    root.querySelector('.sd-header-actions').hidden=false;
    root.insertAdjacentHTML('beforeend','<form id="layout-form" class="sd-workspace"><div class="sd-left"><section class="sd-section sd-setup"><h2>Layout setup</h2><label class="sd-playlist">Playlist<select id="design-list">'+options(playlists)+'</select></label><div data-setup></div></section><section class="sd-section sd-layers"><h2>Layers</h2><div data-layers></div><button type="button" class="quiet" data-add-widget>＋ Add widget</button><button type="button" class="quiet" data-restore-draft hidden>Restore saved draft</button></section></div><div class="sd-preview"><div class="sd-preview-head"><strong>Live preview</strong><span data-resolution></span></div><div class="sd-stage"><div id="artboard"></div></div><p id="targets"></p></div><div class="sd-right" data-right></div></form>');
    const pick=root.querySelector('#design-list'),editor=root.querySelector('#layout-form'),canvas=root.querySelector('#artboard');
    const labels={main:'Main playlist',side:'Additional media',bottom:'Banner media'};
    let generation=0,previewTick=null;
    const previewTimer=setInterval(()=>{if(!root.isConnected){clearInterval(previewTimer);return;}previewTick?.();},1000);
    function draftKey(){return 'ligera-layout-draft:'+encodeURIComponent(sessionStorage.getItem('selectedStudio')||state.business||'workspace')+':'+pick.value;}
    function load(draft=null){
      const p=list(pick.value),d=draft||p.display||{},hasDisplay=!!(draft||p.display);
      const setup=editor.querySelector('[data-setup]'),right=editor.querySelector('[data-right]');
      const restore=editor.querySelector('[data-restore-draft]');
      try{restore.hidden=!sessionStorage.getItem(draftKey());}catch{restore.hidden=true;}
      let weatherResult=null,weatherLocation='',weatherRequest=0;
      const initial=hasDisplay?(d.orientation||'auto'):'portrait';
      let orientation=initial,layout=d.layout||'p-full',weights=validWeights(layout,d.weights)?[...d.weights]:layoutWeights(layout);
      const select=(key,title,items,value,blank=false)=>'<label>'+title+'<select name="'+key+'">'+(blank?'<option value="">Choose media</option>':'')+options(items,value)+'</select></label>';
      const input=(key,title,type,value,max='')=>'<label>'+title+'<input name="'+key+'" type="'+type+'" value="'+esc(value||'')+'" '+max+'></label>';
      const markup='<section class="sd-section"><h2>Layout size</h2><div class="sd-orientation" role="group" aria-label="Display orientation">'+[['portrait','Portrait · 9:16'],['landscape','Landscape · 16:9'],['auto','Match display']].map(([v,n])=>'<button type="button" class="quiet" data-orientation="'+v+'">'+n+'</button>').join('')+'</div>'+select('resolution','Preview resolution',[{id:'1080',name:'Full HD'},{id:'2160',name:'4K UHD'}],d.resolution||'1080')+'<small>Resolution is a preview label. The player uses the connected display’s available pixels.</small></section><details class="sd-section"><summary>Layout templates</summary><div class="sd-templates"></div><div data-sizes></div></details><details class="sd-section"><summary>Content zones</summary><p>Main zone plays the selected playlist.</p>'+['side','bottom'].map(z=>select(z,labels[z],assets,d[z],true)).join('')+select('fit','Media fit',[{id:'contain',name:'Fit · show entire media'},{id:'cover',name:'Fill · crop edges'},{id:'fill',name:'Stretch'}],d.fit||'cover')+select('rotate','Physical mounting rotation',[{id:'0',name:'Automatic (portrait correction)'},{id:'90',name:'90° clockwise'},{id:'180',name:'180°'},{id:'270',name:'270° clockwise'}],String(d.rotate||0))+select('fade','Transition',[{id:'off',name:'Cut'},{id:'on',name:'Fade'}],d.fade?'on':'off')+'<label class="sd-check"><input type="checkbox" name="sound" '+(d.sound?'checked':'')+'> Main video sound</label></details><section class="sd-section sd-widget-panel"><div class="sd-widget-head"><h2>Widget library</h2><small>9 categories · 28 options</small></div><p>Choose a widget to add to your layout.</p><div data-widget-library class="widget-library"></div><div data-widget-settings class="widget-settings" hidden></div></section><details class="sd-section"><summary>Branding and extras</summary>'+select('logo','Corner logo',assets.filter(a=>a.mime.startsWith('image/')),d.logo,true)+input('ticker','Scrolling message','text',d.ticker,'maxlength="300"')+input('qr','QR code link (optional)','url',d.qr,'maxlength="512"')+'<label class="sd-check"><input type="checkbox" name="clock" '+(d.clock?'checked':'')+'> Show London clock</label></details><details class="sd-section" '+(d.weather?'open':'')+'><summary>Weather settings · 12 styles</summary><label class="sd-check"><input type="checkbox" name="weatherEnabled" '+(d.weather?'checked':'')+'> Show live weather on screen</label><div class="sd-weather-fields" data-weather-fields hidden>'+input('weatherLocation','City or postcode','text',d.weather?.location||'London, UK','maxlength="100"')+select('weatherUnits','Temperature',[{id:'c',name:'Celsius (°C)'},{id:'f',name:'Fahrenheit (°F)'}],d.weather?.units||'c')+select('weatherMode','Weather display',[{id:'current',name:'Current conditions'},{id:'forecast',name:'Current weather + 3-day forecast'}],d.weather?.mode||'current')+select('weatherStyle','Widget style',weatherStyles.map((name,i)=>({id:String(i+1),name})),String(d.weather?.style||1))+select('weatherPosition','Position',[{id:'top-left',name:'Top left'},{id:'top-right',name:'Top right'},{id:'bottom-left',name:'Bottom left'},{id:'bottom-right',name:'Bottom right'},{id:'banner',name:'Bottom banner'},{id:'top-banner',name:'Top banner'}],d.weather?.position||'bottom-left')+'<button type="button" class="quiet" data-weather-preview>Get live preview</button><small data-weather-status aria-live="polite">Weather updates approximately every 15 minutes. Choose a position that does not cover another widget, logo or QR code.</small></div></details>';
      const temp=document.createElement('div');temp.innerHTML=markup;
      setup.replaceChildren(...Array.from(temp.children).slice(0,3));right.replaceChildren(...Array.from(temp.children));
      const background=document.createElement('label');background.innerHTML='Background colour<input type="color" name="background" value="'+esc(d.background||'#101615')+'">';
      setup.append(background);
      const affected=screens.filter(sc=>[sc.playlist,sc.schedule?.playlist,...(sc.rules||[]).map(r=>r.playlist)].some(id=>assignedPlaylistIds(id,state.playlistGroups).includes(p.id)));
      const fields=editor.elements;
      const library=widgetLibrary(editor,d,()=>preview());
      // Retain the existing saved layout even when switching between preview modes.
      function format(){return orientation==='auto'?(portraitLayouts.includes(layout)||layout==='2bp'||layout==='2ap'?'portrait':'landscape'):orientation;}
      function templates(){
        const portrait=format()==='portrait';
        const choices=portrait?portraitLayouts:Object.keys(layouts).filter(k=>!portraitLayouts.includes(k)&&!['2ap','2bp'].includes(k));
        if(!choices.includes(layout))choices.unshift(layout);
        const host=editor.querySelector('.sd-templates');
        host.innerHTML=choices.map(k=>{
          const [cols,rows,areas]=layouts[k];
          return '<button type="button" class="quiet sd-template" data-layout="'+esc(k)+'" aria-pressed="'+(k===layout)+'"><span class="sd-template-mini '+(portrait?'vertical':'')+'" style="grid-template-columns:'+esc(cols)+';grid-template-rows:'+esc(rows)+';grid-template-areas:'+esc(areas)+'">'+zones(k).map(z=>'<i class="sd-zone-'+z+'" style="grid-area:'+z+'"></i>').join('')+'</span><span>'+esc(layoutNames[k]||k)+'</span></button>';
        }).join('');
        for(const b of host.querySelectorAll('[data-layout]'))b.onclick=()=>{layout=b.dataset.layout;weights=layoutWeights(layout);templates();sizes();preview();};
        for(const b of editor.querySelectorAll('[data-orientation]'))b.setAttribute('aria-pressed',String(b.dataset.orientation===orientation));
      }
      function sizes(){
        const host=editor.querySelector('[data-sizes]');
        if(!weights||weights.length<2){host.innerHTML='';return;}
        const order=layouts[layout][2].match(/main|side|bottom/g);
        host.innerHTML='<details class="sd-size"><summary>Adjust zone sizes</summary>'+weights.map((n,i)=>'<label>'+labels[order[i]]+'<span class="sd-slider"><input type="range" min="1" max="10" step="1" value="'+n+'" data-weight="'+i+'"><output>'+n+'</output></span></label>').join('')+'<button type="button" class="quiet" data-reset-sizes>Reset sizes</button></details>';
        for(const r of host.querySelectorAll('[data-weight]'))r.oninput=()=>{weights[Number(r.dataset.weight)]=Number(r.value);r.nextElementSibling.textContent=r.value;preview();};
        host.querySelector('[data-reset-sizes]').onclick=()=>{weights=layoutWeights(layout);sizes();preview();};
      }
      function settings(){
        const fd=new FormData(editor),data={...d,rotate:Number(fd.get('rotate')||0),background:fd.get('background')||'#101615',orientation,resolution:fd.get('resolution'),layout,side:fields.side.value||null,bottom:fields.bottom.value||null,logo:fd.get('logo')||null,ticker:fd.get('ticker')||'',qr:fd.get('qr')||'',clock:fd.has('clock'),fit:fd.get('fit'),fade:fd.get('fade')==='on',sound:fd.has('sound')};
        delete data.weights;if(validWeights(layout,weights))data.weights=[...weights];
        delete data.weather;if(fd.has('weatherEnabled'))data.weather={location:fields.weatherLocation.value.trim(),units:fields.weatherUnits.value,mode:fields.weatherMode.value,position:fields.weatherPosition.value,style:Number(fields.weatherStyle.value)};
        data.widgets=library.get();return data;
      }
      function renderLayers(data){
        const layers=editor.querySelector('[data-layers]');
        const rows=[['main','Main content','▤'],...(data.weather?[['weather','Weather','☀']]:[]),...(data.logo?[['logo','Business logo','▣']]:[]),...(data.ticker?[['announcement','Announcement','≋']]:[]),...(data.qr?[['qr','QR code','▧']]:[]),...(data.clock?[['clock','Clock','◷']]:[]),...Object.keys(data.widgets||{}).map(k=>[k,({clock:'Clock',date:'Date',countdown:'Countdown',news:'News feed',web:'Web content'})[k]||k,'◇'])];
        layers.innerHTML=rows.map(([id,name,symbol])=>'<div class="sd-layer"><span aria-hidden="true">'+symbol+'</span><span>'+esc(name)+'</span><button type="button" class="quiet" data-layer="'+id+'" aria-label="Edit '+esc(name)+'">Edit</button></div>').join('');
        for(const b of layers.querySelectorAll('[data-layer]'))b.onclick=()=>{if(b.dataset.layer==='main'){const detail=setup.querySelectorAll('details')[1];if(detail)detail.open=true;}else library.open(b.dataset.layer);};
      }
      function preview(){
        const data=settings(),portrait=format()==='portrait',[cols,rows,areas]=displayGrid(data),parts=zones(layout),token=++generation;
        canvas.dataset.format=portrait?'portrait':'landscape';
        canvas.style.backgroundColor=data.background;
        canvas.style.setProperty('--layout-background',data.background);
        renderLayers(data);
        root.querySelector('[data-resolution]').textContent=(portrait?'9:16':'16:9')+' · '+(data.resolution==='2160'?(portrait?'2160 × 3840':'3840 × 2160'):(portrait?'1080 × 1920':'1920 × 1080'));
        root.querySelector('#targets').textContent='Preview is muted. Publishing updates this playlist on: '+(affected.length?affected.map(sc=>sc.name).join(', '):'No assigned screens.');
        for(const z of ['side','bottom']){const visible=parts.includes(z);fields[z].closest('label').hidden=!visible;fields[z].required=visible;fields[z].disabled=!visible;}
        canvas.innerHTML='<div class="sd-art-grid">'+parts.map(z=>'<div class="sd-art-zone" style="grid-area:'+z+'">'+media(z==='main'?(currentItem(p,affected[0]?.id)||p.items[0]?.asset):data[z],data.fit)+'</div>').join('')+'</div>'+(data.ticker?'<div class="sd-ticker">'+esc(data.ticker)+'</div>':'')+(data.logo?'<div class="sd-logo">'+media(data.logo,'contain')+'</div>':'')+(data.clock?'<span class="sd-clock">'+esc(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit'}).format(new Date()))+'</span>':'')+(data.qr?'<img class="sd-qr" alt="QR code preview" hidden>':'');
        Object.assign(canvas.firstElementChild.style,{gridTemplateColumns:cols,gridTemplateRows:rows,gridTemplateAreas:areas});hydrate(canvas);
        const extra=document.createElement('div');extra.className='signage-extras';canvas.append(extra);previewTick=mountWidgets(extra,data.widgets,null,{preview:true});
        editor.querySelector('[data-weather-fields]').hidden=!data.weather;
        fields.weatherLocation.required=!!data.weather;
        if(data.weather){const host=document.createElement('div');host.className='signage-weather';canvas.append(host);renderWeather(host,data.weather,weatherLocation===data.weather.location?weatherResult:null,Date.now(),true);}
        if(data.qr){try{const u=new URL(data.qr);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&data.qr.length<=512)QRCode.toDataURL(data.qr,{width:256,margin:2,errorCorrectionLevel:'M'}).then(url=>{if(token!==generation||!canvas.isConnected)return;const el=canvas.querySelector('.sd-qr');if(el){el.src=url;el.hidden=false;}}).catch(()=>{});}catch{}}
      }
      for(const b of editor.querySelectorAll('[data-orientation]'))b.onclick=()=>{orientation=b.dataset.orientation;if(orientation==='portrait'&&!portraitLayouts.includes(layout)){layout='p-full';weights=layoutWeights(layout);}if(orientation==='landscape'&&portraitLayouts.includes(layout)){layout='1';weights=null;}templates();sizes();preview();};
      editor.oninput=e=>{if(e.target===pick)return;if(!e.target.matches('[data-weight]')&&!e.target.closest('[data-widget-settings]')){library.refresh();preview();}};
      editor.querySelector('[data-weather-preview]').onclick=async()=>{
        const location=fields.weatherLocation.value.trim(),status=editor.querySelector('[data-weather-status]'),request=++weatherRequest;
        if(location.length<2){status.textContent='Enter a city or postcode.';return;}
        const button=editor.querySelector('[data-weather-preview]');button.disabled=true;status.textContent='Getting weather…';
        try{const result=await api('weather-preview?location='+encodeURIComponent(location));if(request!==weatherRequest||!button.isConnected)return;weatherLocation=location;weatherResult=result;status.textContent=result.status==='ok'?'Live weather loaded.':result.status==='stale'?'Showing last available weather.':result.status==='not-configured'?'Administrator must configure WEATHER_API_KEY.':'Weather unavailable. Check the location and try again.';preview();}
        catch{if(button.isConnected)status.textContent='Could not load weather. Try again.';}finally{button.disabled=false;}
      };
      root.querySelector('[data-full-preview]').onclick=async()=>{try{if(canvas.requestFullscreen)await canvas.requestFullscreen();else notice('Full-screen preview is unavailable on this browser.');}catch{notice('Full-screen preview is unavailable.');}};
      editor.onsubmit=async e=>{
        e.preventDefault();const button=root.querySelector('[type=submit]');button.disabled=true;
        const key=draftKey();
        try{await save({action:'playlist',id:p.id,name:p.name,items:p.items,display:settings()});try{sessionStorage.removeItem(key);const current=panel.querySelector('[data-restore-draft]');if(current&&panel.querySelector('#design-list')?.value===p.id)current.hidden=true;}catch{}}
        catch(err){notice(err.message);}finally{button.disabled=false;}
      };
      editor.querySelector('[data-add-widget]').onclick=()=>{right.querySelector('[data-widget-library]').scrollIntoView({block:'nearest'});right.querySelector('[data-widget-library] button')?.focus({preventScroll:true});};
      root.querySelector('[data-save-draft]').onclick=()=>{try{sessionStorage.setItem(draftKey(),JSON.stringify(settings()));restore.hidden=false;notice('Draft saved in this browser tab. It has not been published.');}catch{notice('Unable to save draft in this browser.');}};
      restore.onclick=()=>{try{const saved=JSON.parse(sessionStorage.getItem(draftKey())||'null');if(saved&&confirm('Restore this saved draft? Current unsaved edits will be replaced.'))load(saved);}catch{notice('This draft could not be restored.');}};
      templates();sizes();preview();
      if(d.weather){library.open('weather',false);}
    }
    pick.onchange=()=>load();load();
  }
  function broadcast() {
    const b = state.broadcast,
      live = b?.ends > Date.now();
    const stamp = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London' });
    panel.innerHTML =
      '<div class="overview-head"><h1>Emergency broadcast</h1><button class="quiet" data-action="refresh">Refresh</button></div>' +
      '<p>Supplementary notices only. Players check about every 30 seconds. Offline displays cannot receive a new message until they reconnect.</p>' +
      (live
        ? '<div class="box"><h3>' +
          esc(b.kind) +
          ' · Until ' +
          stamp(b.ends) +
          '</h3><p>' +
          esc(b.message) +
          '</p><p>' +
          esc(
            screens
              .filter((s) => b.targets.includes(s.id))
              .map((s) => s.name)
              .join(', ')
          ) +
          '</p><button id="stop-alert">Cancel broadcast</button></div>'
        : '<div class="workbench"><form id="alert-form"><label>Message type<select name="kind"><option>Information</option><option>Warning</option><option>Emergency</option></select></label><label>Message<textarea name="message" required maxlength="240" rows="3" placeholder="Enter a short announcement"></textarea></label><h3>Target screens</h3>' +
          (screens
            .map(
              (s) =>
                '<label class="recipient"><input type="checkbox" name="target" value="' +
                esc(s.id) +
                '">' +
                esc(s.name) +
                '<small>' +
                seen(s) +
                '</small></label>'
            )
            .join('') || '<p>Register a screen first.</p>') +
          '<label>Auto end<select name="minutes">' +
          [5, 15, 30, 60, 120]
            .map((m) => '<option value="' + m + '">' + m + ' minutes</option>')
            .join('') +
          '</select></label><button ' +
          (!screens.length ? 'disabled' : '') +
          '>Review broadcast</button></form><div><h3>Screen preview</h3><div class="alert-preview"><strong></strong><span></span></div><p id="delivery"></p><p>Normal playback resumes on cancellation or expiry.</p></div></div>') +
      '<details class="box"><summary>Broadcast history</summary>' +
      (state.broadcastLog || [])
        .map(
          (log) =>
            '<p>' +
            stamp(log.started) +
            ' · ' +
            esc(log.kind) +
            ' · ' +
            (log.cancelled ? 'Cancelled' : log.ends > Date.now() ? 'Active' : 'Ended') +
            ' · ' +
            log.targets.length +
            ' screens</p><p>' +
            esc(log.message) +
            '</p>'
        )
        .join('') +
      '</details>';
    if (live) {
      panel.querySelector('#stop-alert').onclick = () =>
        form(
          'End this broadcast?',
          '<p>Connected displays will resume normal playback on their next check.</p>',
          'End broadcast',
          () => save({ action: 'cancelBroadcast', id: b.id })
        );
      return;
    }
    const editor = panel.querySelector('#alert-form'),
      preview = panel.querySelector('.alert-preview');
    function draft() {
      const fd = new FormData(editor);
      return {
        action: 'broadcast',
        kind: fd.get('kind'),
        message: fd.get('message').trim(),
        minutes: Number(fd.get('minutes')),
        targets: fd.getAll('target'),
      };
    }
    editor.oninput = () => {
      const data = draft();
      preview.dataset.kind = data.kind;
      preview.firstChild.textContent = data.kind;
      preview.lastChild.textContent = data.message || 'Your message will appear here';
      const offline = screens.filter(
        (s) => data.targets.includes(s.id) && seen(s) !== 'Online'
      ).length;
      panel.querySelector('#delivery').textContent =
        data.targets.length + ' selected · ' + offline + ' offline or awaiting pairing';
    };
    editor.oninput();
    editor.onsubmit = (e) => {
      e.preventDefault();
      const data = draft();
      if (!data.targets.length || !data.message)
        return notice('Enter a message and choose at least one screen.');
      form(
        'Review broadcast',
        '<h3>' +
          esc(data.kind) +
          ' · ' +
          data.minutes +
          ' minutes</h3><p>' +
          esc(data.message) +
          '</p><ul>' +
          screens
            .filter((s) => data.targets.includes(s.id))
            .map((s) => '<li>' + esc(s.name) + ' · ' + seen(s) + '</li>')
            .join('') +
          '</ul><label class="recipient"><input type="checkbox" required>Confirm interruption on these displays</label>',
        'Send broadcast',
        () => save(data)
      );
    };
  }
  return { card, hydrate, pricing, licenses, timeline, playlist, designer, broadcast };
}
