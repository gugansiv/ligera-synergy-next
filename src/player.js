import { openLink, closeLink } from './wifi.js';
import { requestJSON } from './network.js';
import {
  bundledPlayer,
  storageReady,
  materialize,
  cachedCloudFeed,
  mediaList,
  clearOffline,
  loadOffline,
  saveOffline,
  cancelSave,
  canPlay,
  playableFeed,
} from './offline.js';
import { layouts, zones, displayGrid, playerGeometry, playerStageSize } from '../lib/presentation.js';
import { cleanCalibration, calibratedDisplay, readCalibration, writeCalibration } from '../lib/display-calibration.js';
import QRCode from 'qrcode';
import { renderWeather } from './weather-widget.js';
import './weather-widget.css';
import { mountWidgets } from './extra-widgets.js';
import './widget-library.css';
import { eligible, mixedSlot, advanceMixed } from '../lib/playback.js';
import { playbackSeconds } from '../lib/playlist-timing.js';
let fit = 'cover',
  fading = false;
let alertId, alertTimer, sourceFeed;
const alertPanel = document.createElement('section');
alertPanel.className = 'player-broadcast';
alertPanel.hidden = true;
alertPanel.setAttribute('role', 'alert');
document.body.append(alertPanel);
function displayAlert(b) {
  if (!b || b.ends <= Date.now()) {
    clearTimeout(alertTimer);
    alertPanel.hidden = true;
    alertId = null;
    return;
  }
  if (alertId === b.id) return;
  closeLink();
  clearTimeout(alertTimer);
  alertId = b.id;
  document.querySelectorAll('#stage video').forEach((video) => (video.muted = true));
  const title = document.createElement('h1'),
    message = document.createElement('p');
  title.textContent = b.kind;
  message.textContent = b.message;
  alertPanel.dataset.level = b.kind;
  alertPanel.replaceChildren(title, message);
  alertPanel.hidden = false;
  alertTimer = setTimeout(() => displayAlert(null), Math.max(0, b.ends - Date.now()));
}
// Transient alerts must never enter saved media or Wi-Fi transfers.
function receiveAlert(feed) {
  displayAlert(feed.broadcast);
  delete feed.broadcast;
}
function mediaNode(asset) {
  const text = asset.mime === 'text/plain';
  if (asset.mime === 'text/html') {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.title = asset.name;
    frame.src = asset.url;
    return frame;
  }
  const el = document.createElement(text ? 'p' : asset.mime.startsWith('video') ? 'video' : 'img');
  if (text) {
    el.textContent = asset.text;
    el.className = 'notice';
  } else {
    el.alt = asset.name;
    el.muted = true;
    el.playsInline = true;
    el.autoplay = true;
    el.style.objectFit = fit;
    el.src = asset.url;
  }
  return el;
}
let qrGeneration=0,weatherConfig=null,weatherResult=null,extraTick=null,extraKey='';
function updateExtras(widgets,news){const key=JSON.stringify([widgets||{},news||null]);if(key===extraKey)return;extraKey=key;extraTick=mountWidgets(document.querySelector('#display-widgets'),widgets||{},news||null);}
setInterval(()=>extraTick?.(),1000);
function updateWeather(config,result){weatherConfig=config||null;weatherResult=result||null;renderWeather(document.querySelector('#display-weather'),weatherConfig,weatherResult);}
setInterval(()=>{if(weatherConfig)renderWeather(document.querySelector('#display-weather'),weatherConfig,weatherResult);},60000);
let currentDisplay, calibrationId, localCalibration = {}, calibrationPanel;
function screenCalibration() {
  if (calibrationId !== pair?.id) {
    calibrationId = pair?.id;
    try { localCalibration = readCalibration(window.localStorage, calibrationId); }
    catch { localCalibration = {}; }
  }
  return localCalibration;
}
function effectiveGeometry() {
  return playerGeometry(calibratedDisplay(currentDisplay || {}, screenCalibration()), window.innerWidth, window.innerHeight);
}
function applyGeometry() {
  if (!currentDisplay) return;
  const stage = document.querySelector('#stage');
  const effective = calibratedDisplay(currentDisplay, screenCalibration());
  const geometry = playerGeometry(effective, window.innerWidth, window.innerHeight);
  const transform = 'translate(-50%,-50%) rotate(' + geometry.rotation + 'deg)';
  stage.classList.toggle('sideways', geometry.sideways);
  stage.dataset.orientation = geometry.fillViewport ? 'auto' : geometry.orientation;
  const size = playerStageSize(geometry, window.innerWidth, window.innerHeight);
  stage.style.setProperty('--logical-width', size.width + 'px');
  stage.style.setProperty('--logical-height', size.height + 'px');
  stage.style.transform = transform;
  fit = effective.fit || 'cover';
  stage.querySelectorAll('.zone img,.zone video').forEach(el => {el.style.objectFit = fit;});
  // Broadcasts and calibration controls must use the same physical orientation.
  const w = geometry.sideways ? window.innerHeight : window.innerWidth;
  const h = geometry.sideways ? window.innerWidth : window.innerHeight;
  Object.assign(alertPanel.style,{inset:'auto',top:'50%',left:'50%',width:w+'px',height:h+'px',transform});
  if (calibrationPanel && !calibrationPanel.hidden)
    Object.assign(calibrationPanel.style,{width:Math.max(1,Math.min(520,w-24))+'px',maxHeight:Math.max(1,h-24)+'px',transform});
}
window.addEventListener('resize', applyGeometry);
window.addEventListener('orientationchange', applyGeometry);
function configure(display = {}, regions = {}) {
  const stage = document.querySelector('#stage'),
    grid = document.querySelector('#zones'),
    layout = display.layout || '1';
  const [cols, rows, areas] = displayGrid(display);
  Object.assign(grid.style, {
    gridTemplateColumns: cols,
    gridTemplateRows: rows,
    gridTemplateAreas: areas,
  });
  currentDisplay = display;
  applyGeometry();
  stage.style.backgroundColor=display.background||'';
  fading = !!display.fade;
  main.style.gridArea = 'main';
  grid.querySelectorAll('aside').forEach((el) => el.remove());
  for (const z of zones(layout).slice(1)) {
    if (!regions[z]) continue;
    const box = document.createElement('aside');
    box.className = 'zone';
    box.style.gridArea = z;
    const el = mediaNode(regions[z]);
    if (el.tagName === 'VIDEO') el.loop = true;
    box.append(el);
    grid.append(box);
  }
  const logo = document.querySelector('#logo');
  logo.hidden = !regions.logo;
  if (regions.logo) logo.src = regions.logo.url;
  else logo.removeAttribute('src');
  const ticker = document.querySelector('#ticker');
  ticker.hidden = !display.ticker;
  ticker.firstElementChild.textContent = display.ticker || '';
  document.querySelector('#clock').hidden = !display.clock;
  const qr=document.querySelector('#display-qr'),generation=++qrGeneration;
  qr.hidden=true;qr.removeAttribute('src');
  if(display.qr)QRCode.toDataURL(display.qr,{width:256,margin:2,errorCorrectionLevel:'M'}).then(url=>{if(generation===qrGeneration){qr.src=url;qr.hidden=false;}}).catch(()=>{});
}
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/London',
});
function showTime() {
  document.querySelector('#clock').textContent = clock.format(new Date());
}
showTime();
setInterval(showTime, 10000);
const main = document.querySelector('main'),
  q = new URLSearchParams(location.hash.slice(1));
let pair = null;
try {
  pair = JSON.parse(localStorage.getItem('screenPair'));
} catch {}
if (q.get('id') && q.get('key')) {
  if (pair?.id !== q.get('id') || pair?.key !== q.get('key')) void clearOffline().catch(() => {});
  pair = { id: q.get('id'), key: q.get('key') };
  try {
    localStorage.setItem('screenPair', JSON.stringify(pair));
  } catch {}
  history.replaceState(null, '', location.pathname);
}
if (!pair?.id || !pair?.key) pair = null;
let adverts = [],
  adIndex = 0, mixedCursor = {index:0,regular:0,adIndex:0};
let feedVersion = null,
  onlineFeed = null,
  offlinePlaying = false;
let items = [],
  revision,
  index = 0,
  timer,
  current,
  stopped = false;
function message(text) {
  cancelSlot();
  main.replaceChildren();
  main.textContent = text;
  document.body.classList.remove('playing');
}
let pending = [],
  batch = null,
  sending = false,
  lastUpload = 0;
function record(item) {
  if (offlinePlaying) return;
  pending.push({ asset: item.asset, time: Date.now() });
  if (pending.length > 200) pending.shift();
}
async function report() {
  if (!pair || sending || (!batch && !pending.length) || Date.now() - lastUpload < 120000) return;
  pending = pending.filter((e) => Date.now() - e.time < 86000000);
  if (batch && Date.now() - batch.events[0].time > 86000000) batch = null;
  if (!batch && !pending.length) return;
  batch ??= { screen: pair.id, batch: crypto.randomUUID(), events: pending.splice(0) };
  sending = true;
  const inFlight = batch;
  try {
    await requestJSON('/api/played', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-screen-key': pair.key },
      body: JSON.stringify(batch),
    });
    if (batch === inFlight) {
      batch = null;
      lastUpload = Date.now();
    }
  } catch (error) {
    if (batch === inFlight && [401,403,410].includes(error.status)) revokePairing();
    if (error.status === 400 && batch === inFlight) batch = null;
  } finally {
    sending = false;
  }
}
// Keep the displayed frame until the incoming media can actually be shown.
function release(el) {
  if (el.tagName === 'VIDEO') {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  el.remove();
}
function cancelSlot() {
  clearTimeout(timer);
  if (!current) return;
  const el = current;
  current = null;
  el.onplaying = el.onended = el.onerror = el.onload = el.ontimeupdate = null;
  if (el.style.opacity === '0') release(el);
  else if (el.tagName === 'VIDEO') el.pause();
}
function play() {
  cancelSlot();
  if (!items.length) {
    message('Waiting for a playlist.');
    return;
  }
  const every = sourceFeed?.campaignEvery;
  const loop = sourceFeed?.display?.loop !== false;
  const mixed = Number.isInteger(every) && every > 0;
  const choice = mixed ? mixedSlot(mixedCursor,items,adverts,every,loop) : null;
  if(mixed && !choice){message('Playback complete.');return;}
  const slot = mixed ? choice.item : items[index % items.length];
  const item = !mixed && slot.advert && adverts.length ? adverts[adIndex++ % adverts.length] : slot;
  const el = mediaNode(item),
    video = el.tagName === 'VIDEO';
  const seconds = playbackSeconds(item);
  let visible = false,
    lastTime = -1;
  current = el;
  function next() {
    if (current !== el) return;
    if(mixed){
      mixedCursor=advanceMixed(mixedCursor,choice,loop,items.length);
      play();
      return;
    }
    if (sourceFeed?.display?.loop === false && index === items.length - 1) {
      message('Playback complete.');
      return;
    }
    index = (index + 1) % items.length;
    play();
  }
  function watch(ms, callback = next) {
    clearTimeout(timer);
    timer = setTimeout(callback, ms);
  }
  function advance() {
    if (
      !mixed && sourceFeed?.display?.loop !== false &&
      items.length === 1 &&
      !slot.advert &&
      video &&
      !el.error
    ) {
      el.currentTime = 0;
      lastTime = -1;
      watch(20000);
      el.play().catch(() => {
        if (current === el) next();
      });
      if (!alertId) record(item);
    } else next();
  }
  function reveal() {
    if (current !== el || visible) return;
    visible = true;
    if (video && sourceFeed?.display?.sound && !alertId) {
      el.muted = false;
      el.play().catch(() => {
        if (current === el) {
          el.muted = true;
          void el.play().catch(() => {});
        }
      });
    }
    el.style.opacity = '';
    if (fading && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 340 });
    for (const node of Array.from(main.childNodes)) {
      if (node === el) continue;
      if (node.nodeType === 1) release(node);
      else node.remove();
    }
    if (!alertId && el.tagName !== 'IFRAME') record(item);
    watch(video ? 20000 : seconds * 1000);
  }
  el.style.opacity = '0';
  el.onerror = () => {
    if (current === el) watch(1500);
  };
  if (video) {
    el.onplaying = reveal;
    el.onended = advance;
    el.ontimeupdate = () => {
      if (current !== el || !visible || el.currentTime === lastTime) return;
      lastTime = el.currentTime;
      if (seconds !== null && lastTime >= seconds) advance();
      else watch(20000);
    };
  } else if (el.tagName !== 'P') el.onload = reveal;
  main.append(el);
  document.body.classList.add('playing');
  watch(20000);
  if (el.tagName === 'P') reveal();
}
let playbackGeneration = 0,
  releaseMedia;
function retireMedia() {
  playbackGeneration++;
  releaseMedia?.();
  releaseMedia = null;
}
async function applySaved(record) {
  if (paused) return;
  const request = ++playbackGeneration;
  const copy = await materialize(record);
  if (
    request !== playbackGeneration ||
    pair?.id !== record.screen ||
    loadOffline(record.screen)?.cacheName !== record.cacheName
  ) {
    copy.release();
    return;
  }
  retireMedia();
  releaseMedia = copy.release;
  revision = undefined;
  applyFeed(copy.feed, true);
}
function applyFeed(feed, offline) {
  if (!offline) retireMedia();
  sourceFeed = feed;
  const changed = feed.revision !== revision || offlinePlaying !== offline;
  offlinePlaying = offline;
  const allowed = (item) => eligible(item, pair?.id);
  items = feed.items.filter(i => allowed(i) && !(feed.campaignEvery && i.advert));
  updateWeather(items.length?feed.display?.weather:null,feed.weather);
  updateExtras(items.length?feed.display?.widgets:null,feed.news);
  adverts = (feed.adverts || []).filter(allowed);
  if (!changed) return;
  adIndex = 0;
  index = 0;
  mixedCursor = {index:0,regular:0,adIndex:0};
  configure(
    feed.display,
    Object.fromEntries(Object.entries(feed.regions || {}).filter(([, v]) => allowed(v)))
  );
  revision = feed.revision;
  play();
}

// Recheck cached content at the London minute boundary, even with no network.
let lastMinute = -1;
setInterval(() => {
  const minute = Math.floor(Date.now() / 60000);
  if (minute === lastMinute || !sourceFeed || !pair) return;
  lastMinute = minute;
  const feed = sourceFeed;
  if (
    ![...feed.items, ...(feed.adverts || []), ...Object.values(feed.regions || {})].some(
      (i) => i.rule || i.until || i.from || i.playlistRules?.length
    )
  )
    return;
  const available = (i) => eligible(i, pair.id);
  const next = feed.items.filter(i => available(i) && !(feed.campaignEvery && i.advert));
  const nextAds = (feed.adverts || []).filter(available);
  const regions = Object.entries(feed.regions || {}).filter(([, v]) => available(v));
  const different = (a, b) => a.length !== b.length || a.some((v, i) => v !== b[i]);
  if (
    different(next, items) ||
    different(nextAds, adverts) ||
    regions.length !== Object.keys(feed.regions || {}).length
  ) {
    cancelSlot();
    main.replaceChildren();
    configure(feed.display, Object.fromEntries(regions));
    updateWeather(next.length?feed.display?.weather:null,next.length?feed.weather:null);
    updateExtras(next.length?feed.display?.widgets:null,feed.news);
    items = next;
    adverts = nextAds;
    index = adIndex = 0;
    mixedCursor = {index:0,regular:0,adIndex:0};
    play();
  }
}, 1000);
const wifiButton = document.querySelector('#wifi'),
  resumeButton = document.querySelector('#resume');
let nextCheck = 0,
  localMode = false,
  wifiKey,
  saving = false,
  retryAt = 0,
  checkedRevision;
function updateKey(key) {
  wifiKey = key;
  wifiButton.hidden = !key;
  try {
    if (key) localStorage.setItem('signageWifi', JSON.stringify({ screen: pair.id, key }));
    else localStorage.removeItem('signageWifi');
  } catch {}
}
function playLocal(record) {
  localMode = true;
  resumeButton.hidden = false;
  offlineButton.hidden = true;
  void applySaved(record).catch(() => {
    feedback.textContent = 'Cannot open the local copy. Try Resume studio.';
  });
  feedback.textContent = 'Playing the saved Wi-Fi loop.';
}
wifiButton.onclick = () => {
  if (!pair || !wifiKey) return;
  const currentPair = pair;
  if (saving) cancelSave();
  openLink({
    screen: pair.id,
    secret: wifiKey,
    onSave: (record) => {
      if (!paused && currentPair === pair) playLocal(record);
    },
    signal: async (body) =>
      (
        await requestJSON('/api/kiosk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-screen-key': currentPair.key },
          body: JSON.stringify({ ...body, screen: currentPair.id }),
        })
      ).data,
  });
};
resumeButton.onclick = async () => {
  if (!pair || resumeButton.disabled) return;
  const currentPair = pair;
  resumeButton.disabled = true;
  try {
    const { data: feed, response } = await requestJSON(
      '/api/feed?screen=' + encodeURIComponent(pair.id),
      {
        headers: { 'x-screen-key': pair.key },
        cache: 'no-store',
      }
    );
    if (pair !== currentPair) return;
    if (!feed?.revision || !Array.isArray(feed.items)) throw Error('Invalid studio response.');
    if (checkPause(feed)) return;
    receiveAlert(feed);
    updateKey(feed.wifiKey);
    delete feed.wifiKey;
    if (playableFeed(feed)) await saveOffline(feed, pair.id);
    else await clearOffline();
    if (paused || pair !== currentPair) return;
    localMode = false;
    onlineFeed = feed;
    feedVersion = response.headers.get('x-feed-version');
    checkedRevision = feed.revision;
    retryAt = 0;
    resumeButton.hidden = true;
    applyFeed(feed, false);
    offlineButton.hidden = !items.length;
    feedback.textContent = 'Studio playback resumed.';
  } catch (error) {
    if (pair !== currentPair) return;
    if ([401, 403, 410].includes(error.status)) revokePairing();
    else
      feedback.textContent =
        'Could not resume studio. Keeping the local loop. Check the connection and free space.';
  } finally {
    resumeButton.disabled = false;
    revealTools();
  }
};
async function syncLoop(manual = false) {
  if (
    document.querySelector('dialog.wifi-panel[open]') ||
    !pair ||
    localMode ||
    saving ||
    onlineFeed?.partial ||
    !onlineFeed ||
    (!manual && Date.now() < retryAt)
  )
    return;
  const feed = onlineFeed,
    screen = pair.id;
  if (!manual && checkedRevision === feed.revision && Date.now() < nextCheck) return;
  if (!storageReady()) {
    if (manual) feedback.textContent = 'Offline storage is not ready. Reload once while connected.';
    return;
  }
  saving = true;
  offlineButton.disabled = true;
  try {
    if (!playableFeed(feed)) {
      await clearOffline();
      checkedRevision = feed.revision;
      feedback.textContent = feed.items.length
        ? 'Web pages require internet.'
        : 'No playlist assigned.';
      return;
    }
    const saved = loadOffline(screen);
    if (saved?.source !== 'cloud' || saved?.feed.revision !== feed.revision || !(await canPlay(saved))) {
      if (pair?.id !== screen || localMode || onlineFeed?.revision !== feed.revision) return;
      feedback.textContent = 'Saving to this device…';
      await saveOffline(feed, screen);
    }
    if (pair?.id !== screen || localMode || onlineFeed?.revision !== feed.revision) return;
    // Switch a running looping playlist to local media as soon as the cache
    // is complete; a 204 feed response otherwise never activates the cache.
    if (!paused && !offlinePlaying && !releaseMedia && feed.display?.loop !== false &&
        onlineFeed === feed) {
      const request = playbackGeneration;
      const copy = await cachedCloudFeed(feed, screen).catch(() => null);
      if (copy) {
        if (request !== playbackGeneration || pair?.id !== screen || paused ||
            localMode || offlinePlaying || onlineFeed !== feed || releaseMedia) copy.release();
        else {
          revision = undefined;
          applyFeed(copy.feed, false);
          releaseMedia = copy.release;
        }
      }
    }
    checkedRevision = feed.revision;
    nextCheck = Date.now() + 300000;
    feedback.textContent = 'Saved on this device. Web pages require internet.';
  } catch (error) {
    if (pair?.id === screen && !localMode) {
      retryAt = Date.now() + 60000;
      feedback.textContent = 'Save failed. ' + error.message;
    }
  } finally {
    saving = false;
    offlineButton.disabled = false;
  }
}
let paused = '';
function checkPause(feed) {
  if (!feed.paused && !paused) return false;
  paused = feed.paused || '';
  try {
    if (paused) localStorage.setItem('pausedScreen', JSON.stringify({ id: pair.id, paused }));
    else localStorage.removeItem('pausedScreen');
  } catch {}
  if (!paused) return false;
  resetPlayback();
  message(paused);
  feedback.textContent = '';
  return true;
}

function resetPlayback() {
  cancelSave();
  sourceFeed = null;
  updateWeather(null,null);
  updateExtras(null,null);
  displayAlert(null);
  retireMedia();
  closeLink();
  updateKey(null);
  localMode = false;
  resumeButton.hidden = true;
  checkedRevision = null;
  retryAt = 0;
  // Stop playback before any fallible persistence or cache operations.
  workspaceTag = feedVersion = onlineFeed = batch = null;
  items = [];
  adverts = [];
  pending = [];
  lastUpload = 0;
  offlinePlaying = false;
  offlineButton.hidden = true;
  revision = undefined;
  configure();
}
function revokePairing() {
  if (!pair) return;
  const old = pair;
  pair = null;
  paused = '';
  try { localStorage.removeItem('screenPair'); } catch {}
  try { localStorage.removeItem('pausedScreen'); } catch {}
  try { sessionStorage.removeItem('pendingScreenPair'); } catch {}
  message('Pairing revoked. Getting a new code…');
  void clearOffline().catch(() => {});
  try { resetPlayback(); } catch { main.replaceChildren(); }
  try { writeCalibration(window.localStorage,old.id,{}); } catch {}
  calibrationId = undefined; localCalibration = {};
  if (calibrationPanel) calibrationPanel.hidden = true;
  applyGeometry();
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, 250);
  }
}

let workspaceTag = null, pollFailures = 0,
  pollTimer,
  unchangedChecks = 0;
async function verifyPairing() {
  const active = pair;
  if (!active) return;
  try {
    await requestJSON('/api/feed?screen=' + encodeURIComponent(active.id), {
      headers: {'x-screen-key':active.key, 'x-check-pairing':'1'}, cache:'no-store'
    }, 5000);
  } catch (error) {
    if (pair === active && [401,403,410].includes(error.status)) revokePairing();
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pair) void verifyPairing();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) void verifyPairing();
});
window.addEventListener('online', () => {
  workspaceTag = null;
  void verifyPairing();
  if (pollTimer && !stopped) {
    clearTimeout(pollTimer);
    void poll();
  }
});
async function poll() {
  let stage = pair ? 'Playlist' : 'Pairing';
  pollTimer = null;
  let delay = 30000;
  try {
    if (!pair) {
      offlineButton.hidden = true;
      const { connectKiosk } = await import('./kiosk.js');
      pair = await connectKiosk(main);
      try {
        localStorage.setItem('screenPair', JSON.stringify(pair));
      } catch {}
    }
    stage = 'Playlist';
    const headers = { 'x-screen-key': pair.key };
    if (workspaceTag) headers['x-watch-workspace'] = workspaceTag;
    if (feedVersion && !paused && (!offlinePlaying || localMode)) headers['x-feed-version'] = feedVersion;
    const { data: feed, response } = await requestJSON(
      '/api/feed?screen=' + encodeURIComponent(pair.id),
      { headers, cache: 'no-store' }, workspaceTag ? 45000 : 20000
    );
    if (!pair) { delay = 250; return; }
    workspaceTag = response.headers.get('x-workspace-tag');
    if (workspaceTag) delay = 500;
    if (response.status === 204 && onlineFeed && (!offlinePlaying || localMode)) {
      pollFailures = 0;
      unchangedChecks = Math.min(3, unchangedChecks + 1);
      if (!workspaceTag) delay = unchangedChecks >= 3 ? 60000 : 30000;
      void syncLoop();
      void report();
      return;
    }
    if (!feed?.revision || !Array.isArray(feed.items)) throw Error('Invalid playlist response.');
    stage = 'Playback';
    pollFailures = 0;
    unchangedChecks = 0;
    if (checkPause(feed)) return;
    receiveAlert(feed);
    updateKey(feed.wifiKey);
    delete feed.wifiKey;
    if (!localMode && saving && onlineFeed?.revision !== feed.revision) cancelSave();
    if (!localMode && !(releaseMedia && !offlinePlaying && revision === feed.revision)) {
      const saved = loadOffline(pair.id);
      const copy =
        storageReady() &&
        saved?.source === 'cloud' &&
        (await canPlay(saved).catch(() => false)) &&
        saved.feed.revision === feed.revision &&
        !mediaList(feed).some((a) => a.mime === 'text/html')
          ? await materialize(saved).catch(() => null)
          : null;
      if (localMode || !pair) copy?.release();
      else {
        if (copy) revision = undefined;
        applyFeed(copy?.feed || feed, false);
        if (copy) releaseMedia = copy.release;
      }
    }
    if(!localMode){updateWeather(items.length?feed.display?.weather:null,feed.weather);updateExtras(items.length?feed.display?.widgets:null,feed.news);}
    feedVersion = response.headers.get('x-feed-version');
    onlineFeed = feed;
    offlineButton.hidden = localMode || feed.partial || !items.length;
    void syncLoop();
    void report();
  } catch (error) {
    if (!pair && stage !== 'Pairing') { delay = 250; return; }
    if (error.status === 403 || error.status === 401 || error.status === 410) {
      revokePairing();
      delay = 1000;
      return;
    }
    workspaceTag = error.message === 'Playlist media temporarily unavailable.' ? error.workspaceTag : null;
    unchangedChecks = 0;
    delay = workspaceTag ? 1000 : Math.min(300000, 30000 * 2 ** Math.min(4, pollFailures++));
    if (paused) return;
    const saved = pair && loadOffline(pair.id);
    if (saved && !offlinePlaying && (await canPlay(saved)) && !localMode)
      await applySaved(saved).catch(() => {
        feedback.textContent = 'Could not open saved media.';
      });
    else if (!items.length) {
      const reason = error.message === 'Playlist media temporarily unavailable.'
        ? 'Playlist media unavailable'
        : stage + (error.status ? ' request failed (' + error.status + ')' :
          navigator.onLine === false ? ' offline' : ' unavailable');
      message(workspaceTag ? reason + '. Watching for changes…' : reason + '. Retrying in ' + Math.round(delay / 1000) + 's…');
    }
  } finally {
    if (!pair && stage !== 'Pairing') delay = 250;
    if (!stopped) pollTimer = setTimeout(poll, delay + (delay >= 30000 ? Math.floor(Math.random() * 2000) : 0));
  }
}
if (!bundledPlayer() && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/player-sw.js').catch(() => {});
const offlineButton = document.querySelector('#offline');
const feedback = document.querySelector('#feedback'),
  fullButton = document.querySelector('#full');
// Accessible on-screen calibration survives reloads without altering the playlist.
const calibrationButton = document.createElement('button');
calibrationButton.type='button';
calibrationButton.textContent='Display setup';
fullButton.before(calibrationButton);
calibrationPanel=document.createElement('section');
calibrationPanel.hidden=true;
calibrationPanel.setAttribute('role','dialog');
calibrationPanel.setAttribute('aria-label','Physical display setup');
Object.assign(calibrationPanel.style,{position:'fixed',top:'50%',left:'50%',zIndex:'10',padding:'20px',background:'#18221f',color:'#fff',border:'1px solid #697b72',borderRadius:'14px',overflow:'auto',font:'16px/1.4 system-ui',boxShadow:'0 8px 32px #0008'});
calibrationPanel.innerHTML='<h2 style="margin:0 0 8px;font-size:24px">↑ Display setup</h2><p style="margin:0 0 12px">The arrow should point toward the top of your TV. Changes apply only to this paired screen.</p><form><label>Orientation<select name="orientation"><option value="">Follow Studio</option><option value="portrait">Portrait (vertical)</option><option value="landscape">Landscape (horizontal)</option><option value="auto">Match viewport</option></select></label><label>Mounting rotation<select name="rotation"><option value="">Follow Studio / automatic</option><option value="0">0° (no rotation)</option><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">270° clockwise</option></select></label><label>Media fit<select name="fit"><option value="">Follow Studio</option><option value="cover">Fill screen (crop)</option><option value="contain">Fit entire video</option><option value="fill">Stretch</option></select></label><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px"><button type="submit">Apply & save</button><button type="button" data-reset>Use Studio defaults</button><button type="button" data-close>Close</button></div><p data-status role="status" style="margin:8px 0 0;font-size:14px"></p></form>';
for(const label of calibrationPanel.querySelectorAll('label')) Object.assign(label.style,{display:'grid',gap:'4px',margin:'10px 0'});
for(const select of calibrationPanel.querySelectorAll('select')) Object.assign(select.style,{width:'100%',font:'inherit',minHeight:'44px',background:'#fff',color:'#18221f',borderRadius:'6px'});
document.body.append(calibrationPanel);
const calibrationForm=calibrationPanel.querySelector('form');
const calibrationStatus=calibrationPanel.querySelector('[data-status]');
function showCalibration() {
  if (!pair) {feedback.textContent='Pair this display before changing its calibration.'; revealTools(); return;}
  const saved=screenCalibration();
  calibrationForm.elements.orientation.value=saved.orientation||'';
  calibrationForm.elements.rotation.value=Object.hasOwn(saved,'rotation')?String(saved.rotation):'';
  calibrationForm.elements.fit.value=saved.fit||'';
  calibrationStatus.textContent='';
  calibrationPanel.hidden=false;
  if(!currentDisplay)currentDisplay={};
  applyGeometry();
  calibrationForm.elements.orientation.focus();
}
function setCalibration(value) {
  if(!pair)return;
  calibrationId=pair.id;
  localCalibration=cleanCalibration(value);
  let persisted=false;
  try {persisted=writeCalibration(window.localStorage,pair.id,localCalibration);} catch {}
  applyGeometry();
  calibrationStatus.textContent=persisted?'Saved on this display.':'Applied for this session; browser storage unavailable.';
}
calibrationButton.onclick=showCalibration;
calibrationForm.onsubmit=e=>{
  e.preventDefault();
  const fields=new FormData(calibrationForm);
  const angle=fields.get('rotation');
  setCalibration({orientation:fields.get('orientation'),fit:fields.get('fit'),...(angle!==''?{rotation:Number(angle)}:{})});
};
calibrationPanel.querySelector('[data-reset]').onclick=()=>{
  calibrationForm.reset();setCalibration({});
};
function closeCalibration(){calibrationPanel.hidden=true;revealTools();calibrationButton.focus();}
calibrationPanel.querySelector('[data-close]').onclick=closeCalibration;
document.addEventListener('keydown',e=>{
  if(e.key==='F2'){e.preventDefault();if(calibrationPanel.hidden)showCalibration();else closeCalibration();}
  if(e.key==='Escape'&&!calibrationPanel.hidden){e.preventDefault();closeCalibration();}
});
let toolsTimer;
function revealTools() {
  document.body.classList.add('show-tools');
  clearTimeout(toolsTimer);
  toolsTimer = setTimeout(() => document.body.classList.remove('show-tools'), 4000);
}
for (const event of ['pointermove', 'pointerdown', 'keydown'])
  document.addEventListener(event, revealTools, { passive: true });
offlineButton.onclick = async () => {
  await syncLoop(true);
  revealTools();
};
navigator.serviceWorker?.addEventListener('controllerchange', () => void syncLoop());
const root = document.documentElement;
const fullscreenMode = matchMedia('(display-mode: fullscreen)');
const inFullscreen = () =>
  Boolean(document.fullscreenElement || document.webkitFullscreenElement || fullscreenMode.matches);
let firstGesture = true;
function syncFullscreen() {
  if (inFullscreen()) firstGesture = false;
  fullButton.hidden =
    fullscreenMode.matches && !document.fullscreenElement && !document.webkitFullscreenElement;
  fullButton.textContent = inFullscreen() ? 'Exit full screen' : 'Full screen';
  applyGeometry();
}
async function enterFullscreen(explicit) {
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  try {
    if (!request) throw Error();
    await request.call(root);
    applyGeometry();
  } catch {
    if (explicit)
      feedback.textContent =
        'Use your device’s full-screen mode, or add the player to your Home Screen.';
  }
}
fullButton.onclick = async () => {
  firstGesture = false;
  if (inFullscreen()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) await Promise.resolve(exit.call(document)).catch(() => {});
  } else await enterFullscreen(true);
  revealTools();
};
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
syncFullscreen();
if (!inFullscreen()) void enterFullscreen(false);
function firstInteraction(event) {
  if (
    !firstGesture ||
    !event.isTrusted ||
    event.target.closest?.('a,button,input,select,#tools,[role="dialog"]') ||
    inFullscreen()
  )
    return;
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
  firstGesture = false;
  void enterFullscreen(false);
}
document.addEventListener('click', firstInteraction);
document.addEventListener('keydown', firstInteraction);
const installButton = document.querySelector('#install');
let installPrompt;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.onclick = async () => {
  const prompt = installPrompt;
  installPrompt = null;
  installButton.hidden = true;
  if (prompt)
    try {
      await prompt.prompt();
    } catch {
      feedback.textContent = 'Use your browser menu to install this player.';
    }
};
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installButton.hidden = true;
});

window.addEventListener('offline', async () => {
  const currentPair = pair,
    feed = onlineFeed;
  if (paused || !currentPair || offlinePlaying || localMode) return;
  const saved = loadOffline(currentPair.id);
  if (
    (await canPlay(saved)) &&
    pair === currentPair &&
    feed === onlineFeed &&
    !localMode &&
    !navigator.onLine
  ) {
    await applySaved(saved).catch(() => {
      feedback.textContent = 'Could not open saved media.';
    });
    feedback.textContent = 'Offline · playing the saved loop.';
  }
});
async function startPlayback() {
  if (pair && navigator.onLine !== false && loadOffline(pair.id)) await verifyPairing();
  if (pair) {
    try {
      const block = JSON.parse(localStorage.getItem('pausedScreen'));
      if (block?.id === pair.id && checkPause(block)) return void poll();
      const wifi = JSON.parse(localStorage.getItem('signageWifi'));
      if (wifi?.screen === pair.id) updateKey(wifi.key);
      const saved = loadOffline(pair.id);
      if (await canPlay(saved)) {
        if (saved.source === 'wifi') playLocal(saved);
        else
          await applySaved(saved).catch(() => {
            feedback.textContent = 'Could not open saved media.';
          });
      }
    } catch {}
  }
  void poll();
}
void startPlayback();
