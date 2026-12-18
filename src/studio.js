import './studio-polish.css';
import './evening-sunshine.css';
import { avatarEditor, showAvatar } from './profile-avatar.js';
import './media-library.css';
import './playlist-editor.css';
import { playlistTiming, playlistActive } from '../lib/playlist-timing.js';
import { durationLabel } from './playlist-editor.js';
import { mediaUpload } from './media-upload.js';
import { hydrateThumbnails, mediaKind } from './media-library.js';
import { publishSchedule } from './publish-schedule.js';
import { customer } from './customer.js';
import { localDate } from '../lib/playback.js';
import { openLink, closeLink } from './wifi.js';
import { requestJSON, latestRequest } from './network.js';
import { hostingPage } from './hosting.js';
import { infrastructurePage } from './infrastructure.js';
import { showPlanner } from './planner.js';
import './campaign-planner.css';
import { attachCamera } from './pair-camera.js';
import { studioOrigin } from './studio-origin.js';
import { businessCRM } from './crm.js';
import { capabilities, allAccess, may, requiredAccess } from '../lib/access.js';
import { workspaceViews } from './workspace-views.js';

import { currentList, types, programChoices, playlistGroups } from '../lib/model.js';
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
let quickPair = location.hash === '#pair';
let scannedCode = new URLSearchParams(location.hash.slice(1)).get('connect');
let token = sessionStorage.getItem('studioSession'),
  state,
  tab = 'Overview',
  timer,
  working = false;
const modal = $('#modal'),
  panel = $('#panel'),
  body = $('#dialogbody');
function notice(t) {
  $('#message').textContent = t;
  clearTimeout(timer);
  timer = setTimeout(() => ($('#message').textContent = ''), 7000);
  if (modal.open) {
    let error = body.querySelector('[role=status]');
    if (error) error.textContent = t;
  }
}
const beginRefresh = latestRequest();
let sessionGeneration = 0;
function loggedOut() {
  stopThumbnails?.();
  stopThumbnails = null;
  const returnToAdmin = state?.global ?? sessionStorage.getItem('studioAdminEntry') === '1';
  sessionStorage.removeItem('studioAdminEntry');
  closeLink();
  sessionGeneration++;
  beginRefresh();
  sessionStorage.removeItem('studioPage');
  sessionStorage.removeItem('openStudioOnce');
  $('#restore-session').hidden = true;
  panel.replaceChildren();
  sessionStorage.removeItem('selectedStudio');
  state = null;
  assetQuery = '';
  tab = 'Overview';
  accountList = null;
  token = null;
  sessionStorage.removeItem('studioSession');
  modal.close();
  $('#studio').hidden = true;
  document.body.classList.remove('sunshine-business');
  showAvatar($('#sunshine-topbar .sunshine-avatar'),null,'User');
  $('#sunshine-account').textContent='';
  for(const key of Object.keys(sessionStorage))if(key.startsWith('ligera-layout-draft:'))sessionStorage.removeItem(key);
  if (returnToAdmin) location.replace('/admin');
  else $('#login').hidden = false;
}
async function api(path, post, studio = sessionStorage.getItem('selectedStudio') || '') {
  const generation = sessionGeneration;
  try {
    const { data } = await requestJSON(
      '/api/' + path,
      {
        method: post ? 'POST' : 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-studio-browser': '1',
          'x-access-token': token === 'browser' ? '' : token || '',
          'x-studio': studio,
        },
        ...(post ? { body: JSON.stringify(post) } : {}),
      },
      post?.action === 'copyOne' ? 150000 : post ? 60000 : 30000
    );
    if (generation !== sessionGeneration) throw Error('Session changed. Please refresh.');
    return data;
  } catch (error) {
    if (error.status === 401 && path !== 'session' && generation === sessionGeneration) loggedOut();
    throw error;
  }
}
const liveView = (page) => ['Overview', 'Screens', 'Groups', 'Broadcast'].includes(page);
async function refresh() {
  const isCurrent = beginRefresh();
  const adminEntry = sessionStorage.getItem('studioAdminEntry') === '1';
  const target = state
    ? tab
    : (location.pathname === '/admin/infrastructure' ? 'Infrastructure' : sessionStorage.getItem('studioPage')) || (adminEntry ? 'Dashboard' : 'Overview');
  const live =
    liveView(target) || quickPair || scannedCode || sessionStorage.getItem('openStudioOnce');
  // Start independent reads together. Keep errors attached even if the workspace fails first.
  const dashboard =
    adminEntry && target === 'Dashboard' && !live && !location.hash ? api('crm-dashboard') : null;
  dashboard?.catch(() => {});
  const data = await api(live ? 'workspace' : 'workspace?summary=1');
  if (!isCurrent() || !token) return;
  const initial = !state;
  state = data;
  $('#studio').classList.toggle('platform', !!state.global);
  document.body.classList.toggle('sunshine-business',!state.global);
  $('#sunshine-account').textContent=state.global?'':state.ownProfile?.displayName||state.business;
  showAvatar($('#sunshine-topbar .sunshine-avatar'),state.global?null:state.ownProfile?.avatar,state.global?'User':state.ownProfile?.displayName||state.business);
  $('#sunshine-role').textContent=state.global?'':state.role==='owner'?'Business owner':'Business team';
  $('#studio-name').hidden = !!state.global;
  $('#studio-name').textContent = state.global ? '' : state.business;
  if (initial) {
    tab =
      state.global && sessionStorage.getItem('openStudioOnce')
        ? 'Screens'
        : (state.global && location.pathname === '/admin/infrastructure' ? 'Infrastructure' : sessionStorage.getItem('studioPage')) || (state.global ? 'Dashboard' : 'Overview');
  }
  sessionStorage.removeItem('openStudioOnce');
  $('#signed-role').textContent = state.global
    ? 'Platform administrator'
    : state.role === 'owner'
      ? 'Business owner'
      : 'Business team';
  $('#restore-session').hidden = true;
  $('#login').hidden = true;
  $('#studio').hidden = false;
  if (state.platformOnly && (quickPair || scannedCode)) {
    quickPair = false;
    scannedCode = null;
    history.replaceState(null, '', location.pathname);
    notice('Open a business to pair a display.');
  }
  if (quickPair) {
    quickPair = false;
    history.replaceState(null, '', location.pathname);
    if (may(state, 'screens')) {
      tab = 'Screens';
      queueMicrotask(() => pairForm());
    } else notice('Pairing requires screen management access.');
  }
  if (scannedCode && !may(state, 'screens')) {
    scannedCode = null;
    notice('Pairing requires screen management access.');
  }
  if (scannedCode) tab = 'Screens';
  draw(dashboard);
  if (scannedCode) {
    const code = scannedCode;
    scannedCode = null;
    history.replaceState(null, '', location.pathname);
    queueMicrotask(() => pairForm(code));
  }
}
async function save(cmd, original = state) {
  if (cmd.action === 'program') {
    await publishSchedule(api, original, cmd, () => {
      // Keep the current form bound to its initial snapshot while the list updates.
      refresh().catch((error) => notice(error.message));
    });
  } else {
    await api('workspace', { ...cmd, version: original.version });
  }
  modal.close();
  await refresh();
  notice('Saved to the studio.');
}
let releaseCamera;
function dialog(title, html) {
  releaseCamera?.();
  releaseCamera = null;
  body.innerHTML = '<h2>' + esc(title) + '</h2>' + html + '<p role="status"></p>';
  if (!modal.open) modal.showModal();
}
const btn = (action, title, id = '') =>
  requiredAccess(action) && !may(state, requiredAccess(action))
    ? ''
    : '<button data-action="' + action + '" data-id="' + esc(id) + '">' + title + '</button>';
function more(kind, id, extra = '') {
  if (!may(state, requiredAccess('remove', kind))) return '';
  const actions = {
    screen: [
      ['editScreen', 'Edit name and location'],
      ['clearProgram', 'Clear playlist and schedule'],
    ],
    group: [['renameGroup', 'Rename group']],
    asset: [],
    playlist: [],
    playlistGroup: [],
  };
  if (kind === 'asset') {
    const mime = state.assets.find((a) => a.id === id)?.mime;
    if (mime === 'text/plain') actions.asset.push(['notice', 'Edit message']);
    if (mime === 'text/html') actions.asset.push(['web', 'Edit web address']);
  }
  const items = actions[kind].map(([action, label]) => btn(action, label, id)).join('');
  return (
    '<details class="more"><summary aria-label="More ' +
    kind +
    ' actions">More ▾</summary><div>' +
    extra +
    items +
    '<button class="danger" data-action="remove" data-kind="' +
    kind +
    '" data-id="' +
    esc(id) +
    '">' +
    (kind === 'asset' ? 'Remove from library' : 'Delete ' + (kind === 'playlistGroup' ? 'playlist group' : kind)) +
    '</button></div></details>'
  );
}
const options = (list, v) =>
  list
    .map(
      (x) =>
        '<option value="' +
        esc(x.id) +
        '" ' +
        (x.id === v ? 'selected' : '') +
        '>' +
        esc(x.name) +
        '</option>'
    )
    .join('');
const listName = (id) => programChoices(state).find((x) => x.id === id)?.name || 'Unassigned';
const seen = (sc) =>
  sc.pairingRevoked ? 'Revoked · pair again' : !sc.lastSeen
      ? 'Awaiting player'
      : Date.now() - sc.lastSeen < 360000
        ? 'Online'
        : 'Offline';
let accountList = null;
const sections = [
  'Overview',
  'Screens',
  'Groups',
  'Media',
  'Playlists',
  'Campaign planner',
  'Layouts',
  'Broadcast',
  'Reports',
  'Setup',
];
const paths = {
  Layouts: 'M3 4h18v16H3z M3 15h18 M14 4v11',
  Broadcast:
    'M12 10v4m-4-8a8 8 0 0 0 0 12m8-12a8 8 0 0 1 0 12M5 3a12 12 0 0 0 0 18M19 3a12 12 0 0 1 0 18',
  Licences: 'M3 5h18v14H3z M3 10h18 M7 15h3',
  Overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Media: 'M3 4h18v16H3z M4 17l5-5 4 4 3-3 5 5 M15 8h1',
  Playlists: 'M3 5h17 M3 10h11 M3 15h7 M15 13l6 4-6 4z',
  Screens: 'M2 4h20v13H2z M12 17v4 M8 21h8',
  Groups: 'M2 4h13v10H2z M7 17h12V8h3v12H7z',
  Reports: 'M3 3v18h18 M7 17v-5 M12 17V7 M17 17v-8',
  Businesses: 'M3 21V5l9-3v19 M12 8h9v13H2 M6 8h2 M6 12h2 M6 16h2 M15 12h3 M15 16h3',
  Accounts: 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0 M4 21v-2a8 8 0 0 1 16 0v2z',
  Support: 'M3 4h18v13H9l-6 5z M7 8h10 M7 12h7',
  Setup: 'M3 6h6m4 0h8 M3 12h11m4 0h3 M3 18h3m4 0h11 M9 3v6 M15 9v6 M7 15v6',
};
function icon(name) {
  name =
    {
      'Hosting & usage': 'Reports',
      'Infrastructure': 'Reports',
      'Media migration': 'Media',
      'Campaign planner': 'Playlists',
      Dashboard: 'Overview',
      Contacts: 'Accounts',
      Activity: 'Reports',
    }[name] || name;
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
function screenCard(sc, studio) {
  const status = seen(sc);
  const time = sc.lastSeen ? new Date(sc.lastSeen) : null;
  const minutes = time ? Math.max(0, Math.floor((Date.now() - time.getTime()) / 60000)) : 0;
  const contact = !time
    ? 'No contact yet'
    : minutes < 1
      ? 'Seen just now'
      : minutes < 60
        ? 'Seen ' + minutes + ' min ago'
        : 'Seen ' +
          time.toLocaleString('en-GB', {
            timeZone: 'Europe/London',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
  return (
    '<article class="display-card">' +
    studio.card(sc) +
    '<div class="screen-identity"><span class="screen-symbol">' +
    icon('Screens') +
    '</span><div><h3>' +
    esc(sc.name) +
    '</h3><p>' +
    esc(sc.location) +
    '</p></div></div><span class="connection ' +
    (status === 'Online' ? 'online' : '') +
    '">' +
    status +
    '</span><dl><div><dt>Playlist</dt><dd>' +
    esc(listName(currentList(sc))) +
    '</dd></div><div><dt>Last contact</dt><dd title="' +
    esc(time?.toLocaleString('en-GB', { timeZone: 'Europe/London' }) || '') +
    '">' +
    esc(contact) +
    '</dd></div></dl><div class="display-actions">' +
    btn('program', 'Assign content', sc.id) + btn('pair', 'Player link', sc.id) +
    more('screen', sc.id) +
    '</div></article>'
  );
}
const views = { screens: 'Table', media: 'Grid' };
let stopThumbnails;
let assetQuery = '';
const crm = businessCRM({ api, esc, btn, label, form, dialog, modal, notice });
function customerTools() {
  return customer({ state, api, esc, options, save, form, dialog, seen, btn, panel, notice });
}
function draw(dashboard) {
  stopThumbnails?.();
  stopThumbnails = null;
  const ui = workspaceViews({ state, esc, btn, more, seen, listName, currentList });
  const platformTabs = ['Dashboard', 'Businesses', 'Contacts', 'Activity', 'Hosting & usage', 'Infrastructure', 'Media migration'];
  const sectionNames = {
    Dashboard: 'CRM dashboard',
    Businesses: 'Businesses',
    Overview: 'Studio overview',
    ...(!state.global?{'Campaign planner':'Campaigns',Accounts:'Users & access',Setup:'Settings'}:{}),
  };
  if (state.platformOnly && !platformTabs.includes(tab)) tab = 'Dashboard';
  const allowedTabs = state.platformOnly
    ? platformTabs
    : state.global
      ? [...platformTabs, ...sections, 'Accounts']
      : state.role === 'owner'
        ? [...sections, 'Accounts']
        : sections;
  const owner = state.global || state.role === 'owner';
  const businessOrder=['Overview','Media','Playlists','Campaign planner','Screens','Layouts','Groups','Broadcast','Reports','Accounts','Setup'];
  if(!state.global)allowedTabs.sort((a,b)=>businessOrder.indexOf(a)-businessOrder.indexOf(b));
  const navItems = allowedTabs.filter(
    (t) =>
      !(['Broadcast', 'Licences'].includes(t) && !owner) &&
      (t !== 'Layouts' || may(state, 'playlists'))
  );
  if (!navItems.includes(tab) || (tab === 'Reports' && !may(state, 'reports')))
    tab = state.global ? 'Dashboard' : 'Overview';
  sessionStorage.setItem('studioPage', tab);
  const groups = state.global
    ? {
        Dashboard: 'Platform CRM',
        Overview: 'Selected studio · ' + state.business,
        Reports: 'Administration',
      }
    : { Overview: 'Workspace', Reports: 'System' };
  const navButton = (x) =>
    '<button data-tab="' +
    x +
    '" ' +
    (tab === x ? 'aria-current="page" class="active"' : '') +
    '>' +
    icon(x) +
    esc(sectionNames[x] || x) +
    '</button>';
  const quickAction =
    !state.platformOnly && may(state, 'screens')
      ? '<button data-action="code">' + icon('Screens') + 'Pair display</button>'
      : '';
  $('#mobile-nav').innerHTML =
    (state.global ? ['Dashboard', 'Businesses', 'Contacts'] : ['Overview', 'Screens', 'Media'])
      .map(navButton)
      .join('') +
    quickAction +
    '<button data-action="sections">' +
    icon('Overview') +
    'All tools</button>';
  const tabs = $('#tabs');
  const tabScroll = tabs.scrollTop;
  tabs.innerHTML =
    quickAction +
    navItems
      .filter((x) => x !== 'Reports' || may(state, 'reports'))
      .map(
        (x) =>
          (groups[x] ? '<span class="nav-group">' + esc(groups[x]) + '</span>' : '') + navButton(x)
      )
      .join('') +
    (state.global
      ? btn('adminPassword', 'Change password')
      : btn('myProfile', 'My profile') + btn('customerPassword', 'Change password'));
  tabs.scrollTop = tabScroll;
  if (liveView(tab) && state.deferredStatus) {
    panel.innerHTML = '<p role="status">Checking display connections…</p>';
    refresh().catch((error) => {
      if (!state?.deferredStatus || !liveView(tab)) return;
      panel.innerHTML =
        '<p role="status">Unable to load display status.</p>' + btn('refresh', 'Try again');
      notice(error.message);
    });
    return;
  }
  if (state.global && tab === 'Media migration') {
    panel.innerHTML='<section class="card"><h2>Media migration</h2><p>Copy Vercel Blob files to Cloudflare R2. Each verified copy replaces its playback link. Originals stay in Blob. Keep this page open until the transfer finishes.</p><label>Business <select id="copyStudio"></select></label> <button type="button" id="copyR2" disabled>Copy to R2</button><p role="status" id="copyProgress">Loading businesses…</p><ul id="copyIssues"></ul></section>';
    const select=panel.querySelector('#copyStudio'),start=panel.querySelector('#copyR2'),status=panel.querySelector('#copyProgress'),issues=panel.querySelector('#copyIssues');
    const call=body=>api('media-migration',body,'');
    call({action:'studios'}).then(({studios})=>{
      for(const s of studios)select.add(new Option(s.name,s.id));
      start.disabled=!studios.length;
      status.textContent=studios.length?'Select the business to copy.':'No businesses available.';
    }).catch(e=>status.textContent=e.message);
    const restore=document.createElement('div');
    restore.innerHTML='<label>Restore originals or Bon-Appetit-24-Posters.zip <input type="file" multiple accept=".zip,application/zip,image/png,image/jpeg,image/webp,video/mp4,video/webm"></label> <button type="button" disabled>Restore selected files</button>';
    panel.querySelector('section').append(restore);
    const picker=restore.querySelector('input'),run=restore.querySelector('button');
    picker.onchange=()=>{run.disabled=!picker.files.length||start.disabled;};
    select.addEventListener('change',()=>{picker.value='';run.disabled=true;});
    run.onclick=async()=>{
      if(start.disabled||!select.value)return;
      const studio=select.value;let files=Array.from(picker.files);
      run.disabled=start.disabled=select.disabled=picker.disabled=true;
      issues.replaceChildren();
      let count=0;
      try{
        if(files.some(f=>/\.zip$/i.test(f.name))){
          const archive=files[0];
          if(files.length!==1||archive.size!==57015490)throw Error('Select only the original Bon-Appetit-24-Posters.zip or extract it and select the PNGs.');
          status.textContent='Verifying recovery archive…';
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await archive.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
          if(digest!=='b6d23786869da28085168b6b2aaea06b846f38a1392f4ab1a73e064c6fed02b4')throw Error('This archive differs from the recovery ZIP. Extract it and select the PNGs.');
          const entries=[[75,2495710,"Bon Appetit Café Breakfasts in Aylesbury.png"],[2495778,4687573,"Bon Appetit Café Cold Drinks Menu.png"],[4687638,7042688,"Bon Appetit Café Desserts Menu.png"],[7042760,9474354,"Bon Appetit Café Lunch Favourites (1).png"],[9474424,11917140,"Bon Appetit Café Set Breakfasts (1).png"],[11917206,14345077,"Bon Appetit Café Toast Menu (1).png"],[14345144,16797973,"Bon Appetit Café burger menu (1).png"],[16798040,19024963,"Bon Appetit Café hot drinks menu.png"],[19025035,21583722,"Bon Appetit Café lunch favourites (2).png"],[21583788,24044883,"Bon Appetit Café salad menu (1).png"],[24044959,26509108,"Bon Appetit Café set breakfast poster (1).png"],[26509179,29027899,"Bon Appetit Café toasted panini menu.png"],[29027973,31196069,"Chicken Curry Poster with Drink Included.png"],[31196143,33496836,"Chilli Con Carne Poster With Drink Offer.png"],[33496902,35925051,"Classic British Lunch Favourites.png"],[35925117,38415614,"Jacket Potato Café Specials (1).png"],[38415683,40633200,"Lasagne special with drink included.png"],[40633267,42831044,"Little Appetites Kids Meal Poster.png"],[42831113,45187039,"Little Appetites Kids’ Café Menu.png"],[45187112,47402479,"Little Appetites children’s meal menu.png"],[47402546,49837778,"Sandwiches & Rolls Café Menu (1).png"],[49837856,52037049,"Shepherd’s Pie special with drink included.png"],[52037122,54369584,"Sunday Roast Poster with Drink Included.png"],[54369656,57013401,"Turkish Breakfast at Bon Appetit Café.png"]];
          files=entries.map(([start,end,name])=>new File([archive.slice(start,end)],name,{type:'image/png'}));
        }
        const {assets}=await call({action:'list',studio});
        if(!assets.length)throw Error('No media in this business. Select the business that owns the files.');
        for(const file of files){
          if(!run.isConnected)return;
          status.textContent='Restoring '+file.name+' · '+count+' verified';
          try{
            const matches=assets.filter(a=>a.name.normalize('NFC')===file.name.normalize('NFC')&&a.mime===file.type&&a.storage==='blob');
            if(matches.length!==1)throw Error(matches.length?'Multiple matching entries':assets.some(a=>a.storage==='r2'&&a.name.normalize('NFC')===file.name.normalize('NFC'))?'Already in R2':'No matching file in the selected business');
            const a=matches[0],args={studio,id:a.id,size:file.size};
            const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
            const target=await call({...args,action:'prepare'});
            const res=await fetch(target.uploadUrl,{method:'PUT',body:file,credentials:'omit',redirect:'error',headers:{'Content-Type':file.type,'If-None-Match':'*'}});
            if(!res.ok&&res.status!==412)throw Error('Upload failed '+res.status);
            const result=await call({...args,action:'commit',sha256});
            if(!result.migrated)throw Error('No confirmation');
            count++;
          }catch(e){const li=document.createElement('li');li.textContent=file.name+' — '+e.message;issues.append(li);}
        }
        status.textContent=count+' verified · '+(files.length-count)+' skipped or failed';
      }catch(e){status.textContent=e.message;}
      finally{start.disabled=select.disabled=picker.disabled=false;picker.value='';}
    };
    start.onclick=async()=>{
      const studio=select.value;
      start.disabled=select.disabled=true;
      issues.replaceChildren();
      let copied=0,failed=0;
      try{
        status.textContent='Checking media…';
        const {assets}=await call({action:'list',studio});
        const pending=assets.filter(a=>a.storage==='blob');
        for(const a of pending){
          if(!start.isConnected)return;
          status.textContent='Checking '+(copied+failed+1)+' of '+pending.length+' · '+a.name;
          const result=await call({action:'copyOne',studio,id:a.id});
          if(result.migrated||result.alreadyMigrated)copied++;
          else {
            failed++;
            const li=document.createElement('li');
            li.textContent=a.name+' — '+(result.blocked||'Unverified');
            issues.append(li);
          }
        }
        status.textContent=copied+' verified · '+failed+' pending · '+assets.filter(a=>a.storage==='r2').length+' already in R2';
      }catch(e){status.textContent='Stopped after '+copied+' verified. '+e.message+' You can retry safely.';}
      finally{start.disabled=select.disabled=false;}
    };
    return;
  }
  if (state.global && tab === 'Infrastructure') {
    infrastructurePage({ panel, api, esc });
    return;
  }
  if (state.global && tab === 'Hosting & usage') {
    hostingPage({ panel, api, esc });
    return;
  }
  if (state.global && platformTabs.includes(tab) && tab !== 'Businesses') {
    crm.overview(panel, state.studio, tab, dashboard).catch((e) => notice(e.message));
    return;
  }
  const heading = (title, action = '') =>
    '<div class="sectionhead"><h2>' + title + '</h2>' + action + '</div>';
  const studio = customerTools();
  if (tab === 'Broadcast') return studio.broadcast();
  if (tab === 'Layouts') return studio.designer();
  if (tab === 'Overview') {
    const cards =
      state.screens.map((sc) => screenCard(sc, studio)).join('') ||
      '<p>Register a screen to see its playback and connection status.</p>';
    const online = state.screens.filter((s) => seen(s) === 'Online').length;
    const metrics = [
      ['Screens', 'Screens', state.screens.length, online + ' online'],
      [
        'Media',
        'Expiring in 7 days',
        state.assets.filter(
          (a) =>
            a.until &&
            a.until >= localDate() &&
            a.until <= localDate(new Date(Date.now() + 7 * 86400000))
        ).length,
        'Media assets',
      ],
      ['Playlists', 'Playlists', state.playlists.length, ''],
    ];
    panel.innerHTML =
      '<div class="overview-head"><div><p>' +
      esc(state.business || 'Ligera Synergy') +
      '</p><h1>Studio overview</h1></div>' +
      '<div class="head-tools">' +
      (owner ? '<button class="quiet" data-tab="Broadcast">Broadcast</button>' : '') +
      btn('refresh', 'Refresh') +
      btn('screen', '+ Add screen') +
      '</div>' +
      '</div><div class="metrics">' +
      metrics
        .map(
          ([dest, label, value, status]) =>
            '<button data-tab="' +
            dest +
            '"><span class="metric-icon">' +
            icon(dest) +
            '</span><span class="metric-label">' +
            label +
            '</span><strong>' +
            value +
            '</strong>' +
            (status ? '<span class="metric-status">' + status + '</span>' : '') +
            '</button>'
        )
        .join('') +
      '</div>' +
      heading('Scheduled previews', state.screens.length ? btn('code', 'Pair display') : '') +
      '<div class="displays">' +
      cards +
      '</div><section id="daily"></section>' +
      '<details class="box health-detail"><summary>Screen health and locations</summary>' +
      ui.insights() +
      '</details>';
    studio.hydrate(panel);
    studio.timeline();
  }
  if (tab === 'Campaign planner') {
    const original=state;
    showPlanner({panel,state,esc,btn,canPublish:may(state,'screens'),publish:async cmd=>{
      await api('workspace',{...cmd,version:original.version});
      await refresh();
      notice('Campaign published.');
    }});
  }
  if (tab === 'Groups') {
    panel.innerHTML = heading('Screen groups', btn('group', 'Create group')) + ui.groups();
  }
  if (tab === 'Reports')
    panel.innerHTML =
      heading('Playback reports', btn('report', 'Load report')) +
      '<p>Recent image loads, video starts and displayed notices. The player sends batches while connected. Each screen retains up to 500 events.</p><div id="reportRows"></div>';
  if (tab === 'Businesses' && state.global) {
    crm.show(panel, state.studio).catch((e) => notice(e.message));
  }
  if (tab === 'Accounts' && state.role === 'owner') {
    panel.innerHTML =
      heading('Accounts', btn('newAccount', 'Create account')) +
      '<p>Choose what each team member can change in this business. All team accounts can view the studio dashboard and its content.</p><div class="box" id="account-list" aria-live="polite">Loading accounts…</div>';
    loadAccounts().catch((e) => {
      if ($('#account-list')) $('#account-list').textContent = e.message;
    });
  }
  if (tab === 'Setup')
    panel.innerHTML =
      heading('Player setup') +
      '<div class="box"><h3>Connect a business display</h3><ol><li>Open Screens, register your display and assign a playlist.</li><li>Open <a href=/tv>/tv</a> on the display. Scan its QR code or select Pair display on your phone or laptop.</li><li>Enable full screen, keep the device powered, and confirm its last contact in Screens.</li></ol></div>';
  if (tab === 'Screens')
    panel.innerHTML =
      '<div class="overview-head fleet-title"><div><p>' +
      esc(state.business) +
      '</p><h1>Screens</h1></div><div class="fleet-tools">' +
      (state.wifiKey ? btn('wifi', 'Wi-Fi transfer') : '') +
      btn('screen', 'Add screen') +
      (may(state,'screens') && state.screens.length ? btn('disconnectPlayers','Revoke all screen access') : '') +
      '</div></div>' +
      ui.screenList(views.screens);
  if (tab === 'Media') {
    const library = ui.media(views.media, assetQuery);
    panel.innerHTML =
      heading(
        'Media library',
        '<div class="head-tools">' +
          btn('web', 'Add web page') +
          btn('notice', 'Create notice') +
          btn('upload', 'Upload media') +
          '</div>'
      ) +
      '<p class="media-library-intro"><strong>' + state.assets.length + '</strong> media items · Upload images or videos, then add them to playlists.</p>' +
      library.toolbar +
      '<div id="asset-results">' +
      library.results +
      '</div>';
    const generation=sessionGeneration, studioId=state.studio;
    const loadThumbs=()=>{
      stopThumbnails?.();
      const root=$('#asset-results');
      if(!root)return;
      stopThumbnails=hydrateThumbnails(root,id=>api('preview?id='+encodeURIComponent(id)),()=>generation===sessionGeneration&&state?.studio===studioId&&tab==='Media');
    };
    loadThumbs();
    $('#asset-search').oninput = (e) => {
      assetQuery = e.target.value;
      stopThumbnails?.();
      $('#asset-results').innerHTML = ui.media(views.media, assetQuery).results;
      loadThumbs();
    };
  }
  if (tab === 'Playlists')
    panel.innerHTML =
      heading('Playlists', btn('playlist', 'Create playlist') + ' ' + btn('playlistGroup', 'Create playlist group')) +
      '<div class="cards">' +
      (state.playlists
        .map(
          (p) =>
            '<div class="card"><h3>' +
            esc(p.name) +
            '</h3><p>' +
            p.items.length +
            ' items · ' +
            (()=>{const t=playlistTiming(p.items,state.assets);return durationLabel(t.seconds)+(t.fullVideos?' + '+t.fullVideos+' full video'+(t.fullVideos===1?'':'s'):'');})() +
            '</p><p>' + (p.validity ? (playlistActive(p)?'Within schedule':'Outside schedule')+' · '+esc(p.validity.from||'No start date')+' to '+esc(p.validity.until||'No expiry') : 'Always eligible') + '</p>' +
            btn('playlist', 'Edit playlist', p.id) +
            ' ' +
            btn('display', 'Display settings', p.id) +
            ' ' +
            btn('duplicate', 'Duplicate', p.id) +
            more('playlist', p.id) +
            '</div>'
        )
        .join('') || '<p>Build a sequence from your uploaded media.</p>') +
      '</div>' +
      heading('Playlist groups', '') +
      '<div class="cards">' +
      (playlistGroups(state).map(g => '<article class="card"><h3>' + esc(g.name) + '</h3><p>' +
        g.members.length + ' playlists · ' + state.screens.filter(sc => [sc.playlist, sc.schedule?.playlist, ...(sc.rules||[]).map(r=>r.playlist)].includes(g.id)).length +
        ' assigned screens</p><ol>' + g.members.map(id=>'<li>'+esc(listName(id))+'</li>').join('') +
        '</ol>' + btn('playlistGroup','Edit group',g.id) + more('playlistGroup',g.id) + '</article>').join('') ||
        '<p>Create a playlist group to play several playlists on one screen in order.</p>') + '</div>';
}
function pairingFields(code, required) {
  return (
    '<button type="button" class="quiet" data-scan>Scan QR code</button><video hidden muted playsinline aria-label="Camera preview" style="width:100%;max-height:32vh;object-fit:contain"></video><p aria-live="polite" data-scan-status></p>' +
    label(
      'TV pairing code',
      '<input name="code" value="' +
        esc(code) +
        '" placeholder="ABCD-EFGH" maxlength="10" autocapitalize="characters" autocomplete="off" ' +
        (required ? 'required' : '') +
        '>'
    )
  );
}
function registerScreen(code = '') {
  const registrationId = crypto.randomUUID();
  let savedId = null;
  const fields =
    label('Screen name', field('name')) +
    label('Location', field('location', 'Café')) +
    '<p>To connect now, scan the QR code on the TV or enter its code. Leave it blank to pair later.</p>' +
    pairingFields(code, false);
  form(
    'Register a screen',
    fields,
    'Register screen',
    async (fd) => {
      const tvCode = String(fd.get('code') || '').trim();
      if (!savedId) {
        if (tvCode) await api('kiosk', { action: 'check', code: tvCode });
        const result = await api('workspace', {
          action: 'screen',
          registrationId,
          name: fd.get('name'),
          location: fd.get('location'),
          version: state.version,
        });
        savedId = result.screen;
        const editor = $('#editor');
        editor.elements.name.readOnly = true;
        editor.elements.location.readOnly = true;
        editor.querySelector('button:last-child').textContent = 'Finish registration';
      }
      if (tvCode) {
        try {
          await api('kiosk', { action: 'approve', screen: savedId, code: tvCode });
        } catch (e) {
          throw Error(
            'Screen registered. Pairing still needs approval. ' +
              e.message +
              ' Retry with the current TV code or clear it to finish.'
          );
        }
      }
      modal.close();
      await refresh();
      notice(tvCode ? 'Screen registered and paired.' : 'Screen registered.');
    }
  );
  releaseCamera = attachCamera($('#editor'), studioOrigin);
}
function pairForm(code = '', target = null) {
  if (!state.screens.length) return registerScreen(code);
  const selection = target
    ? '<p>Screen <strong>' + esc(target.name) + '</strong> · ' + esc(target.location || '') + '</p>'
    : label(
        'Screen',
        '<select name="screen">' +
          options(state.screens) +
          '</select>'
      );
  const fields =
    selection +
    '<p>Match the TV code. To switch devices, revoke the old player link first.</p>' +
    pairingFields(code, true);
  form(target ? 'Pair this screen' : 'Pair a display', fields, 'Connect display', async (fd) => {
    await api('kiosk', {
      action: 'approve',
      screen: target?.id ?? fd.get('screen'),
      code: fd.get('code'),
    });
    modal.close();
    notice('Display approved. Playback starts when its playlist is assigned.');
  });
  releaseCamera = attachCamera($('#editor'), studioOrigin);
}
function form(title, fields, submit, callback) {
  dialog(title, '<form id="editor">' + fields + '<button>' + submit + '</button></form>');
  $('#editor').onsubmit = async (e) => {
    e.preventDefault();
    if (working) return;
    working = true;
    const submitter = e.submitter;
    if (submitter) submitter.disabled = true;
    try {
      await callback(new FormData(e.target));
    } catch (err) {
      notice(err.message);
      if (/Refresh/.test(err.message)) await refresh();
    } finally {
      working = false;
      if (submitter) submitter.disabled = false;
    }
  };
}
function label(title, input) {
  return '<label>' + title + input + '</label>';
}
function registerBusiness(fd, route = 'register') {
  const { confirmPassword, ...details } = Object.fromEntries(fd);
  if (confirmPassword !== details.password) {
    $('#editor').elements.confirmPassword.focus();
    throw Error('The owner passwords do not match. Re-enter the confirmation.');
  }
  return api(route, details);
}
function businessFields() {
  return (
    '<p>All fields are required.</p>' +
    label('Business name', field('business')) +
    label(
      'Owner username',
      '<input name="username" minlength="3" maxlength="64" autocapitalize="none" spellcheck="false" autocomplete="username" required>'
    ) +
    label(
      'Owner phone number',
      '<input type="tel" name="phone" maxlength="50" autocomplete="tel" required>'
    ) +
    label(
      'Owner email address',
      '<input type="email" name="email" maxlength="254" autocomplete="email" required>'
    ) +
    label(
      'Owner password · at least 12 characters',
      '<input type="password" name="password" minlength="12" maxlength="256" autocomplete="new-password" required>'
    ) +
    label(
      'Confirm owner password',
      '<input type="password" name="confirmPassword" minlength="12" maxlength="256" autocomplete="new-password" required>'
    )
  );
}
const field = (name, value = '') =>
  '<input name="' + name + '" value="' + esc(value) + '" maxlength="100" required>';
async function loadAccounts() {
  const requestToken = token;
  const data = await api('accounts');
  if (requestToken !== token || tab !== 'Accounts' || !$('#account-list')) return;
  accountList = data;
  $('#account-list').innerHTML =
    data.users
      .map(
        (u) =>
          '<article class="account-row"><div><b>' +
          esc(u.displayName ? u.displayName + ' (' + u.username + ')' : u.username) +
          '</b><p>' +
          (u.enabled ? 'Active' : 'Disabled') +
          ' · ' +
          (u.founder
            ? 'Business owner'
            : esc(
                (u.permissions ?? allAccess).map((p) => capabilities[p]).join(' · ') || 'View only'
              )) +
          '</p></div><div>' +
          (u.founder && !state.global
            ? btn('myProfile', 'Edit my account')
            : btn('editDetails', 'Edit account', u.id) +
              ' ' +
              btn('resetAccount', 'Reset password', u.id) +
              ' ' +
              (u.founder ? '' : btn('editAccess', 'Edit permissions', u.id)) +
              ' ' +
              btn(
                u.enabled ? 'disableAccount' : 'enableAccount',
                u.enabled ? 'Disable' : 'Enable',
                u.id
              ) +
              (state.global && !u.founder ? ' ' + btn('deleteTeam', 'Delete account', u.id) : '')) +
          '</div></article>'
      )
      .join('') || 'No team accounts yet.';
}
async function accountForm(action, id) {
  if (!accountList) await loadAccounts();
  const user = accountList.users.find((u) => u.id === id);
  const create = action === 'newAccount',
    password = create || action === 'resetAccount';
  const choosing = create || action === 'editAccess';
  const accessFields = choosing
    ? '<fieldset><legend>Account permissions</legend><p>Leave all unchecked for view-only access.</p>' +
      allAccess
        .map(
          (p) =>
            '<label><span><input type="checkbox" name="permission" value="' +
            p +
            '" ' +
            ((user?.permissions ?? allAccess).includes(p) ? 'checked' : '') +
            '> ' +
            capabilities[p] +
            '</span></label>'
        )
        .join('') +
      '</fieldset>'
    : '';
  const operation = {
    editAccess: 'permissions',
    newAccount: 'create',
    resetAccount: 'password',
    disableAccount: 'disable',
    enableAccount: 'enable',
  }[action];
  const title = create
    ? 'Create account'
    : {
        permissions: 'Permissions for ',
        password: 'Reset password for ',
        disable: 'Disable ',
        enable: 'Enable ',
      }[operation] + user.username;
  const fields =
    (create
      ? label(
          'Username',
          '<input name="username" minlength="3" maxlength="64" autocapitalize="none" required>'
        )
      : '') +
    (password
      ? label(
          'New password · at least 12 characters',
          '<input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="256" required>'
        )
      : choosing
        ? ''
        : '<p>' +
          (operation === 'disable'
            ? 'This ends access for this account.'
            : 'This restores access for this account.') +
          '</p>');
  const version = accountList.version;
  form(title, fields + accessFields, create ? 'Create team account' : 'Confirm', async (fd) => {
    await api('accounts', {
      action: operation,
      id,
      version,
      ...Object.fromEntries(fd),
      ...(choosing ? { permissions: fd.getAll('permission') } : {}),
    });
    modal.close();
    await loadAccounts();
    notice('Account updated.');
  });
}
async function editProfile(id) {
  const self = !id;
  const user = self ? await api('profile') : accountList.users.find((u) => u.id === id);
  const version = self ? user.version : accountList.version;
  let photoEditor=null;
  const fields =
    (self?'<section class="profile-photo"><div class="profile-photo-preview" data-avatar-preview aria-label="Profile photo preview"></div><div class="profile-photo-controls"><strong>Profile photo</strong><label class="profile-photo-upload">Choose photo<input type="file" data-avatar-file accept="image/*,.heic,.heif"></label><button type="button" class="quiet" data-avatar-remove>Remove photo</button><small>Select a photo from your device. Crop and adjust it before saving.</small><p data-avatar-status role="status" aria-live="polite"></p></div></section><section class="avatar-crop" data-avatar-crop hidden><h3>Adjust your profile photo</h3><p>Drag the photo to reposition it. Zoom in or out to fit the circle.</p><div class="avatar-crop-stage"><canvas width="320" height="320" aria-label="Photo crop preview"></canvas></div><label>Zoom <output data-crop-level>1.0×</output><input type="range" min="1" max="4" step="0.05" value="1" data-crop-zoom></label><details><summary>Fine adjustment</summary><label>Horizontal position<input type="range" min="0" max="100" step="0.1" value="50" data-crop-x></label><label>Vertical position<input type="range" min="0" max="100" step="0.1" value="50" data-crop-y></label></details><div class="avatar-crop-actions"><button type="button" class="quiet" data-crop-reset>Reset</button><button type="button" class="quiet" data-crop-cancel>Cancel</button><button type="button" data-crop-use>Use photo</button></div></section>':'')+
    label(
      'Sign-in username',
      '<input name="username" minlength="3" maxlength="64" autocapitalize="none" value="' +
        esc(user.username) +
        '" required>'
    ) +
    label(
      'Display name',
      '<input name="displayName" maxlength="100" value="' + esc(user.displayName) + '">'
    ) +
    (user.business ? label('Business name', field('business', user.business)) : '') +
    (self
      ? '<div id="rename-check" hidden>' +
        label(
          'Current password to change username',
          '<input type="password" name="currentPassword" maxlength="256" autocomplete="current-password" disabled>'
        ) +
        '</div><button type="button" id="profile-password" class="quiet">Change password</button>'
      : '');
  form(self ? 'My profile' : 'Edit account', fields, 'Save changes', async (fd) => {
    const data = Object.fromEntries(fd);
    if (self) {
      if(photoEditor?.busy)throw Error('Finish cropping your photo using Use photo, or cancel the crop before saving.');
      if(photoEditor?.changed)data.avatar=photoEditor.photo;
      const result = await api('profile', { ...data, version });
      token = result.token;
      sessionStorage.setItem('studioSession', token);
    } else await api('accounts', { action: 'details', id, version, ...data });
    modal.close();
    await refresh();
    notice('Account updated.');
  });
  if (self) {
    const editor = $('#editor');
    photoEditor=avatarEditor(editor,user);
    editor.elements.username.oninput = () => {
      const unchanged = editor.elements.username.value.trim().toLowerCase() === user.username;
      $('#rename-check').hidden = unchanged;
      editor.elements.currentPassword.disabled = unchanged;
      editor.elements.currentPassword.required = !unchanged;
    };
    $('#profile-password').onclick = () => {
      if (
        !working &&
        ((!photoEditor.changed&&!photoEditor.busy&&Array.from(editor.elements).every(
          (el) => el.tagName !== 'INPUT' || el.value === el.defaultValue
        )) ||
          confirm('Discard unsaved profile edits and change your password?'))
      )
        customerPassword(user);
    };
  }
}
function customerPassword(user) {
  const field = (name, title) =>
    label(
      title,
      '<input required type="password" name="' +
        name +
        '" minlength="12" maxlength="256" autocomplete="new-password">'
    );
  form(
    'Change password',
    '<p>Signed in as <strong>' +
      esc(user.username) +
      '</strong>. Use 12–256 characters. Other sessions will be signed out.</p>' +
      '<input type="text" hidden readonly autocomplete="username" value="' +
      esc(user.username) +
      '">' +
      field('newPassword', 'New password') +
      field('confirmPassword', 'Confirm new password'),
    'Save new password',
    async (fd) => {
      if (fd.get('newPassword') !== fd.get('confirmPassword'))
        throw Error('The new passwords do not match.');
      const result = await api('profile', {
        action: 'changeOwnPassword',
        username: user.username,
        version: user.version,
        newPassword: fd.get('newPassword'),
        confirmPassword: fd.get('confirmPassword'),
      });
      token = result.token;
      sessionStorage.setItem('studioSession', token);
      modal.close();
      notice('Password changed. You are still signed in here.');
    }
  );
  $('#editor').elements.newPassword.focus();
}
function changeAdminPassword() {
  const input = (name, title, current = false) =>
    label(
      title,
      '<input required type="password" name="' +
        name +
        '" maxlength="256" ' +
        (current
          ? 'autocomplete="current-password"'
          : 'minlength="15" autocomplete="new-password"') +
        '>'
    );
  const fields =
    input('currentPassword', 'Current password', true) +
    input('newPassword', 'New password (15–256 characters)') +
    input('confirmPassword', 'Confirm new password') +
    '<p>Changing your password signs you out of all Ligera Synergy administrator sessions, including this one. Business accounts and displays stay connected.</p>';
  form('Change administrator password', fields, 'Change password and sign out', async (fd) => {
    if (fd.get('newPassword') !== fd.get('confirmPassword')) {
      $('#editor').elements.confirmPassword.focus();
      throw Error('The new passwords do not match.');
    }
    if (fd.get('currentPassword') === fd.get('newPassword'))
      throw Error('Choose a different password.');
    const result = await api('admin-password', Object.fromEntries(fd));
    if (!result?.changed) throw Error('The password change could not be confirmed.');
    sessionStorage.setItem('adminPasswordChanged', '1');
    loggedOut();
  });
  $('#editor').method = 'post';
  $('#editor').elements.currentPassword.focus();
}
async function act(action, id, kind) {
  if (action === 'customerPassword' && !state.global) return customerPassword(await api('profile'));
  if (action === 'adminPassword' && state.global) return changeAdminPassword();
  if (action === 'wifi' && state.wifiKey)
    return openLink({ secret: state.wifiKey, signal: (body) => api('kiosk', body) });
  if (action === 'crmPasswords' && state.global) return crm.passwords(id);
  if (action === 'crmRecord' && state.global) return crm.record(id, panel, state.studio, draw);
  if (action === 'deleteTeam' && state.global) {
    const u = accountList.users.find((x) => x.id === id),
      version = accountList.version;
    return form(
      'Delete team account · ' + u.username,
      '<p>This permanently removes this team login. The business keeps its screens and content.</p>' +
        label('Type the username to confirm', '<input name="confirmation" required>'),
      'Delete account',
      async (fd) => {
        try {
          await api('accounts', { action, id, version, confirmation: fd.get('confirmation') });
        } catch (e) {
          if (e.status !== 409) throw e;
          modal.close();
          await loadAccounts();
          notice('Account list refreshed. Review the account and select Delete again.');
          return;
        }
        modal.close();
        await loadAccounts();
        notice('Team account deleted.');
      }
    );
  }
  if (action === 'myProfile' || action === 'editDetails')
    return editProfile(action === 'myProfile' ? null : id);
  if (action === 'newBusiness' && state.global)
    return form('Create a business', businessFields(), 'Create business', async (fd) => {
      await registerBusiness(fd, 'create-business');
      modal.close();
      draw();
      notice('Business created.');
    });
  if (action === 'openStudio' && state.global) {
    sessionStorage.setItem('selectedStudio', id);
    sessionStorage.setItem('openStudioOnce', '1');
    location.reload();
    return;
  }
  if (action === 'sections') {
    $('#studio').classList.add('menu-open');
    $('#menu').setAttribute('aria-expanded', 'true');
    $('#tabs button').focus();
    return;
  }
  if (
    ['editAccess', 'newAccount', 'resetAccount', 'disableAccount', 'enableAccount'].includes(action)
  )
    return accountForm(action, id);
  if (action === 'editScreen') {
    const sc = state.screens.find((s) => s.id === id);
    return form(
      'Edit screen',
      label('Screen name', field('name', sc.name)) +
        label('Location', field('location', sc.location)),
      'Save changes',
      (fd) => save({ action, id, ...Object.fromEntries(fd) })
    );
  }
  if (action === 'renameGroup')
    return form('Rename group', label('Group name', field('name', id)), 'Save name', (fd) =>
      save({ action, id, name: fd.get('name') })
    );
  if (action === 'clearProgram') {
    const screen = state.screens.find((s) => s.id === id);
    return form(
      'Clear playback on ' + screen.name + '?',
      '<p>This clears the default playlist or playlist group and all scheduled rules for this screen. It takes effect when the player next connects.</p>',
      'Clear assignment',
      () => save({ action, id })
    );
  }
  if (action === 'remove') {
    const item =
      kind === 'group'
        ? id
        : state[{ screen: 'screens', asset: 'assets', playlist: 'playlists', playlistGroup: 'playlistGroups' }[kind]].find(
            (x) => x.id === id
          ).name;
    const notes = {
      screen: 'The player loses access on its next connection.',
      group: 'Member screens keep their existing playlists and schedules.',
      asset: 'This removes the library entry. Uploaded files stay in storage.',
      playlist: 'This deletes the sequence. Its media stays in your library.',
      playlistGroup: 'This removes the playlist group, not its member playlists. Unassign it from screens first.',
    };
    return form(
      (kind === 'asset' ? 'Remove ' : 'Delete ') + item + '?',
      '<p>' + notes[kind] + '</p>',
      kind === 'asset' ? 'Remove from library' : 'Delete ' + (kind === 'playlistGroup' ? 'playlist group' : kind),
      () => save({ action, id, kind })
    );
  }

  if (action === 'refresh') {
    await refresh();
    notice('Dashboard refreshed.');
    return;
  }
  if (['display', 'group', 'members', 'program', 'groupSchedule'].includes(action)) {
    const { productionTools } = await import('./production.js');
    const original = state;
    const tools = productionTools({
      state,
      form,
      label,
      field,
      options,
      save: (cmd) => save(cmd, original),
      esc,
    });
    if (action === 'display') return tools.display(id);
    if (action === 'group' || action === 'members') {
      if (!state.screens.length) throw Error('Register a screen first.');
      return tools.group(id);
    }
    if (action === 'program' || action === 'groupSchedule')
      return tools.schedule(id, action === 'groupSchedule' ? id : null);
  }
  if (action === 'duplicate') {
    const p = state.playlists.find((x) => x.id === id);
    return form(
      'Duplicate playlist',
      label('New name', field('name', (p.name + ' copy').slice(0, 100))),
      'Create copy',
      (fd) =>
        save({
          action: 'playlist',
          name: fd.get('name'),
          items: p.items,
          display: p.display,
          loop: p.loop,
          validity: p.validity || null,
        })
    );
  }
  if (action === 'assetDetails') {
    const a = state.assets.find((x) => x.id === id);
    return form(
      'Asset details',
      label('Asset name', field('name', a.name)) +
        label(
          'Category',
          '<input name="category" maxlength="80" value="' + esc(a.category) + '">'
        ) +
        label(
          'Valid from · London',
          '<input type="date" name="from" value="' + esc(a.from) + '">'
        ) +
        label(
          'Valid through · London',
          '<input type="date" name="until" value="' + esc(a.until) + '">'
        ),
      'Save details',
      (fd) => save({ action, id, ...Object.fromEntries(fd) })
    );
  }
  if (action === 'web' || action === 'notice') {
    const asset = id ? state.assets.find((a) => a.id === id) : null;
    const web = action === 'web';
    const input = web
      ? label(
          'Embeddable HTTPS address',
          '<input type="url" name="url" required value="' + esc(asset?.url) + '">'
        )
      : label(
          'Message',
          '<textarea required name="text" maxlength="1200" rows="5">' +
            esc(asset?.text) +
            '</textarea>'
        );
    return form(
      (asset ? 'Edit ' : 'Create ') + (web ? 'web page' : 'notice'),
      label('Asset name', field('name', asset?.name)) + input,
      'Save ' + (web ? 'web page' : 'notice'),
      (fd) => save({ action, id, ...Object.fromEntries(fd) })
    );
  }
  if (action === 'report') {
    const { events } = await api('reports');
    const target = document.querySelector('#reportRows');
    if (!target) return;
    target.innerHTML =
      '<div class="box"><label>Filter by screen or asset<input type="search" placeholder="Search playback events"></label><h3 aria-live="polite"></h3>' +
      btn('exportReport', 'Download CSV') +
      '<div data-events></div></div>';
    let matches = events;
    function renderEvents() {
      const query = target.querySelector('input').value.trim().toLowerCase();
      matches = events.filter(
        (e) => !query || [e.screen, e.asset].some((v) => String(v).toLowerCase().includes(query))
      );
      target.querySelector('h3').textContent =
        matches.length +
        ' matching events' +
        (matches.length > 100 ? ' · showing the latest 100' : '');
      target.querySelector('[data-events]').innerHTML = matches
        .slice(0, 100)
        .map(
          (e) =>
            '<div class="asset">' +
            esc(e.screen) +
            ' · ' +
            esc(e.asset) +
            ' <small>' +
            esc(new Date(e.time).toLocaleString()) +
            '</small></div>'
        )
        .join('');
    }
    target.querySelector('input').oninput = renderEvents;
    renderEvents();
    target.querySelector('button').onclick = (e) => {
      e.stopPropagation();
      const quote = (v) =>
        '"' +
        String(v)
          .replace(/^[=+@\-\t\r]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      const lines = [
        ['Screen', 'Asset', 'Time (UTC)'],
        ...matches.map((x) => [x.screen, x.asset, new Date(x.time).toISOString()]),
      ];
      const url = URL.createObjectURL(
        new Blob([lines.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv' })
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'signage-playback.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return;
  }
  if (action === 'screen') return registerScreen();
  if (action === 'upload') {
    if (!may(state, 'media') || state.platformOnly) throw Error('Media editing permission required.');
    const generation = sessionGeneration;
    const studio = state.studio || 'cafe';
    const tenant = studio === 'cafe' ? '' : studio;
    const isCurrent = () => generation === sessionGeneration && token && (state?.studio || 'cafe') === studio && !state?.platformOnly;
    return mediaUpload({
      dialog, modal, body, isCurrent,
      scope: state.mediaStorage==='r2' ? 'Cloudflare R2 media storage' : tenant ? 'Private business media' : 'Public display media',
      setWorking: value => {working = value;},
      transfer: async (file, progress) => {
        if (!isCurrent()) throw Error('Session or business changed.');
        const path = 'media/' + (tenant ? tenant + '/' : '') + crypto.randomUUID() + '.' + types[file.type];
        const target = await api('upload',{action:'authorize',pathname:path,mime:file.type,size:file.size},studio);
        if (!isCurrent()) throw Error('Session or business changed.');
        if (target.provider==='r2') {
          await new Promise((resolve,reject)=>{
            const xhr=new XMLHttpRequest();
            xhr.open('PUT',target.uploadUrl,true); xhr.timeout=1800000;
            xhr.setRequestHeader('Content-Type',file.type);
            xhr.setRequestHeader('If-None-Match','*');
            xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(e.loaded/e.total*100)};
            xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(Error('Cloudflare R2 media upload failed: '+xhr.status));
            xhr.onerror=xhr.ontimeout=()=>reject(Error('Cloudflare R2 media storage is unavailable.'));
            xhr.send(file);
          });
          return {path,storage:'r2'};
        }
        const { upload } = await import('@vercel/blob/client');
        if (!isCurrent()) throw Error('Session or business changed.');
        await upload(path, file, {
          access: tenant ? 'private' : 'public',
          handleUploadUrl: '/api/upload',
          headers: {
            'x-studio-browser': '1',
            'x-access-token': token === 'browser' ? '' : token,
            'x-studio': studio,
          },
          multipart: file.size > 5 * 1024 * 1024,
          onUploadProgress: p => progress(p.percentage),
        });
        return {path};
      },
      commit: async (file, transferred) => {
        const {path,storage}=transferred;
        for (let attempt=0;attempt<2;attempt++) {
          if (!isCurrent()) throw Error('Session or business changed.');
          const current = await api('workspace?summary=1', undefined, studio);
          if (!isCurrent()) throw Error('Session or business changed.');
          if (current.assets.some(a=>a.path===path)) return;
          try {
            await api('workspace', {action:'asset',name:file.name.slice(0,100),mime:file.type,path,...(storage?{storage}:{}),version:current.version},studio);
            return;
          } catch (e) {if (e.status!==409||attempt) throw e;}
        }
      },
      onDone: async () => {if (isCurrent()) await refresh();},
    });
  }
  if (action === 'playlistGroup') {
    if (!state.playlists.length) throw Error('Create a playlist first.');
    const original=state, group=playlistGroups(state).find(g=>g.id===id);
    const members=[...(group?.members||[])];
    form(group?'Edit playlist group':'Create playlist group',
      label('Group name',field('name',group?.name||'')) +
      '<p>Playlists play in the order shown and repeat. The first playlist controls the layout, orientation and advertising settings for the group. Each playlist keeps its own media timing and validity.</p>'+
      '<div id="group-members"></div><div class="row"><select id="group-add" aria-label="Choose playlist"></select><button type="button" id="add-group-member">Add playlist</button></div>',
      'Save playlist group',fd=>save({action,id:id||undefined,name:fd.get('name'),members},original));
    const host=$('#group-members'), select=$('#group-add'), add=$('#add-group-member');
    function renderMembers(){
      host.innerHTML=members.map((member,i)=>'<div class="row" style="align-items:center;flex-wrap:wrap"><strong>'+ (i+1)+'. '+esc(listName(member))+'</strong> <button type="button" class="quiet" data-index="'+i+'" data-move="-1" '+(i===0?'disabled':'')+'>↑ Earlier</button> <button type="button" class="quiet" data-index="'+i+'" data-move="1" '+(i===members.length-1?'disabled':'')+'>↓ Later</button> <button type="button" class="quiet" data-index="'+i+'" data-move="remove">Remove</button></div>').join('')||'<p>No playlists added yet.</p>';
      select.innerHTML=options(original.playlists.filter(p=>!members.includes(p.id)));
      add.disabled=members.length>=10||!select.options.length;
    }
    host.onclick=e=>{
      const button=e.target.closest('button[data-move]');if(!button)return;
      const i=Number(button.dataset.index),move=button.dataset.move;
      if(move==='remove')members.splice(i,1);
      else {const j=i+Number(move);if(j>=0&&j<members.length)[members[i],members[j]]=[members[j],members[i]];}
      renderMembers();
    };
    add.onclick=()=>{if(select.value&&!members.includes(select.value)&&members.length<10){members.push(select.value);renderMembers();}};
    renderMembers();
    return;
  }
  if (action === 'playlist') customerTools().playlist(id);
  if (action === 'publish') {
    if (!state.playlists.length) throw Error('Create a playlist first.');
    const sc = state.screens.find((x) => x.id === id),
      w = sc.schedule;
    form(
      'Publish to ' + sc.name,
      label(
        'Default playlist',
        '<select name="default">' + options(programChoices(state), sc.playlist) + '</select>'
      ) +
        label(
          'Daily override · London time',
          '<select name="override"><option value="">No override</option>' +
            options(programChoices(state), w?.playlist) +
            '</select>'
        ) +
        label(
          'Start',
          '<input type="time" name="start" value="' + esc(w?.start || '08:00') + '">'
        ) +
        label('End', '<input type="time" name="end" value="' + esc(w?.end || '11:30') + '">'),
      'Publish',
      (fd) =>
        save({
          action,
          id,
          playlist: fd.get('default'),
          schedule: fd.get('override')
            ? { playlist: fd.get('override'), start: fd.get('start'), end: fd.get('end') }
            : null,
        })
    );
  }
  if (action === 'disconnectPlayers' && may(state,'screens')) {
    const studioId = state.studio, generation = sessionGeneration;
    const targets = state.screens.map(({id,name})=>({id,name}));
    dialog('Revoke all screen access',
      '<p>Disconnect all paired players for ' + esc(state.business) + '? Each device must pair again. Playlists and media will stay in Studio.</p><ul>' +
      targets.map(t=>'<li>'+esc(t.name)+'</li>').join('') +
      '</ul><button class="danger" id="disconnectPlayers">Disconnect all players</button>');
    $('#disconnectPlayers').onclick = async e => {
      e.currentTarget.disabled = true;
      let count = 0;
      try {
        for (const target of targets) {
          if (generation !== sessionGeneration || studioId !== state?.studio || !state.screens.some(s=>s.id===target.id)) throw Error('Studio or screens changed.');
          await save({action:'rotate', id:target.id});
          count++;
        }
        notice('Revoked access for ' + count + ' screens.');
      } catch (err) { notice('Confirmed '+count+' of '+targets.length+' revocations. '+err.message); }
    };
    return;
  }
  if (action === 'pair') {
    const d = await api('pair', { id }),
      url = studioOrigin + '/player.html#' + new URLSearchParams(d).toString();
    dialog(
      'Connect this screen',
      '<p>Only the first browser to open this link can play this screen. To switch devices or reset a cleared browser, revoke this link and pair again.</p>' +
        label('Player URL', '<input readonly id="link" value="' + esc(url) + '">') +
        '<div class="row"><button id="copy">Copy link</button><a class="button" rel="noreferrer" target="_blank" href="' +
        esc(url) +
        '">Open player ↗</a></div><br><button class="quiet" id="rotate">Revoke this link</button>'
    );
    $('#copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        notice('Player link copied.');
      } catch {
        $('#link').select();
      }
    };
    $('#rotate').onclick = async () => {
      if (confirm('Disconnect devices using this link?'))
        try {
          await save({ action: 'rotate', id });
        } catch (e) {
          notice(e.message);
        }
    };
  }
  if (action === 'preview') {
    const a = state.assets.find(x=>x.id===id);
    if (!a) throw Error('Media not found.');
    const generation=sessionGeneration, studioId=state.studio;
    dialog(a.name, '<section class="library-preview"><p>'+esc(mediaKind(a.mime))+'</p><p data-preview-status role="status" aria-live="polite">Loading preview…</p></section>');
    const root=body.querySelector('.library-preview'), status=root.querySelector('[data-preview-status]');
    const current=()=>modal.open&&root.isConnected&&generation===sessionGeneration&&state?.studio===studioId;
    try {
      const d=await api('preview?id='+encodeURIComponent(id));
      if(!current())return;
      if(a.mime==='text/plain'){
        const text=document.createElement('p');text.textContent=d.text||'';root.append(text);status.textContent='Notice preview';return;
      }
      if(typeof d.url!=='string'||!/^https?:\/\//i.test(d.url))throw Error('Preview link unavailable.');
      if(a.mime==='text/html'){
        const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.title=a.name;frame.src=d.url;root.append(frame);status.textContent='Web page preview · Some sites prevent embedding.';return;
      }
      if(!/^https:\/\//i.test(d.url))throw Error('Secure media link required.');
      const video=a.mime.startsWith('video/'), media=document.createElement(video?'video':'img');
      media.onerror=()=>{if(current())status.textContent='Unable to preview this file. Check storage or browser format support.';};
      if(video){media.controls=true;media.playsInline=true;media.preload='metadata';media.setAttribute('aria-label',a.name);media.onloadedmetadata=()=>{if(current())status.textContent='Ready to play · Use the playback controls.';};}
      else{media.alt=a.name;media.onload=()=>{if(current())status.textContent='Image preview';};}
      root.append(media);media.src=d.url;
    }catch(e){if(current())status.textContent=e.message||'Preview unavailable. Try again.';}
  }
}
modal.addEventListener('close', () => {
  if (!modal.open) {
    releaseCamera?.();
    releaseCamera = null;
    for (const video of body.querySelectorAll('video')) {video.pause();video.removeAttribute('src');video.load();}
    body.replaceChildren();
  }
});
$('#studio').addEventListener('change', (e) => {
  if (e.target.id === 'screen-grouping') {
    views.screens = e.target.value;
    draw();
    $('#screen-grouping')?.focus();
  }
});
$('#studio').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.view) {
    views[b.dataset.view] = b.dataset.choice;
    draw();
    return;
  }
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    panel.scrollTop = 0;
    window.scrollTo(0, 0);
    $('#studio').classList.remove('menu-open');
    $('#menu').setAttribute('aria-expanded', 'false');
    draw();
  }
  if (b.dataset.action === 'code') {
    const target = state.screens.find((s) => s.id === b.dataset.id);
    if (b.dataset.id && !target) return;
    pairForm('', target);
    return;
  }
  if (b.dataset.action)
    try {
      await act(b.dataset.action, b.dataset.id, b.dataset.kind);
    } catch (err) {
      notice(err.message);
    }
};
$('#menu').onclick = () => {
  const open = $('#studio').classList.toggle('menu-open');
  $('#menu').setAttribute('aria-expanded', String(open));
};
$('#logout').onclick = async () => {
  try {
    await api('logout', {});
    loggedOut();
  } catch (error) {
    notice(error.message);
  }
};
$('#tour-open').onclick = () => {
  dialog(
    'Explore Signage Studio',
    '<ol class="studio-tour"><li><strong>Build a campaign</strong><p>Upload your images and videos, then arrange them in a playlist.</p></li><li><strong>Schedule your displays</strong><p>Assign a playlist to a screen or group. Use the campaign planner to check each location before a promotion starts.</p></li><li><strong>Review playback</strong><p>See which displays are online and review reported playback events.</p></li></ol><button type="button" id="tour-create">Create your own studio</button>'
  );
  $('#tour-create').onclick = () => $('#register-open').click();
};
$('#register-open').onclick = () =>
  form(
    'Create your business studio',
    businessFields() +
      '<p>You and your invited team manage this studio. Ligera Synergy can access all studios.</p>',
    'Create studio',
    async (fd) => {
      const result = await registerBusiness(fd);
      sessionStorage.removeItem('selectedStudio');
      token = result.token;
      sessionStorage.setItem('studioSession', token);
      modal.close();
      await refresh();
    }
  );
window.addEventListener('hashchange', () => {
  if (location.hash !== '#pair') return;
  quickPair = true;
  if (token) refresh().catch((e) => notice(e.message));
});
function revealPassword(visible) {
  const toggle = $('#reveal-password');
  $('#business-password').type = visible ? 'text' : 'password';
  toggle.textContent = visible ? 'Hide' : 'Show';
  toggle.setAttribute('aria-label', toggle.textContent + ' password');
}
$('#reveal-password').onclick = () => revealPassword($('#business-password').type === 'password');
$('#signin').onsubmit = async (event) => {
  revealPassword(false);
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector('button[type=submit],button:not([type])');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const label = button.firstChild;
  label.textContent = 'Signing in… ';
  try {
    sessionStorage.removeItem('selectedStudio');
    token = (await api('session', Object.fromEntries(new FormData(form)))).token;
    sessionStorage.removeItem('studioAdminEntry');
    sessionGeneration++;
    sessionStorage.setItem('studioSession', token);
    form.reset();
    await restoreSession();
  } catch (error) {
    notice(error.message);
  } finally {
    label.textContent = 'Sign in ';
    button.disabled = false;
  }
};
async function restoreSession() {
  const restore = $('#restore-session'),
    retry = $('#restore-retry');
  $('#login').hidden = true;
  restore.hidden = false;
  retry.hidden = true;
  $('#restore-status').textContent = 'Opening your studio…';
  try {
    await refresh();
  } catch (err) {
    if (!token) {
      notice(err.message);
      return;
    }
    $('#restore-status').textContent = err.message || 'Could not load your studio.';
    retry.hidden = false;
  }
}
$('#restore-retry').onclick = restoreSession;
if (location.pathname === '/admin/infrastructure' && !token) {sessionStorage.setItem('infrastructureReturn','1');location.replace('/admin');} else if (token) restoreSession();
let refreshing = false,
  nextRefresh = 0,
  refreshFailures = 0;
setInterval(() => {
  if (
    token &&
    !working &&
    ['Overview', 'Screens', 'Groups', 'Dashboard'].includes(tab) &&
    !modal.open &&
    !document.querySelector('details.more[open]') &&
    document.activeElement?.id !== 'asset-search' &&
    document.visibilityState === 'visible' &&
    !refreshing &&
    Date.now() >= nextRefresh
  ) {
    refreshing = true;
    refresh()
      .then(() => {
        refreshFailures = 0;
      })
      .catch((e) => {
        refreshFailures = Math.min(3, refreshFailures + 1);
        nextRefresh = Date.now() + 60000 * 2 ** refreshFailures;
        notice(e.message);
      })
      .finally(() => {
        refreshing = false;
      });
  }
}, 60000);

