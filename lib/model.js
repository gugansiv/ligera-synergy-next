import { layouts, zones, activeRule, validWeights } from './presentation.js';
import { validDuration, MAX_PLAYLIST_ITEMS, playlistActive } from './playlist-timing.js';
import { validWeather } from './weather.js';
import { validWidgets, cleanWidgets } from './widgets.js';
export const types = {
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};
export const empty = () => ({ assets: [], playlists: [], screens: [] });
export const playlistGroups = state => state.playlistGroups || [];
export const programChoices = state => [...state.playlists, ...playlistGroups(state).map(g => ({...g, name: g.name + " (playlist group)"}))];
export function assignedPlaylistIds(id, groups = []) {
  return groups.find(g => g.id === id)?.members || [id];
}
export class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export function fail(message, status = 400) {
  throw new RequestError(message, status);
}
function name(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100)
    fail('Enter a name of 1–100 characters.');
  return value.trim();
}
function exists(items, id, label) {
  if (!items.some((x) => x.id === id)) fail(label + ' was not found.', 404);
}
function saveContent(state, cmd, id, content) {
  const changes = { name: name(cmd.name), ...content };
  if (!cmd.id) {
    state.assets.push({ id, ...changes });
    return;
  }
  const asset = state.assets.find((a) => a.id === cmd.id);
  if (!asset || asset.mime !== content.mime) fail('Matching asset not found.', 404);
  Object.assign(asset, changes);
}
function validatedRules(state,rules) {
  return rules.map((rule) => {
      if (!rule || typeof rule.start !== 'string' || typeof rule.end !== 'string')
        fail('Invalid schedule rule.');
      exists(programChoices(state), rule.playlist, 'Scheduled playlist or group');
      const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!clock.test(rule.start) || !clock.test(rule.end)) fail('Set a start and end time.');
      for (const date of [rule.from, rule.until].filter(Boolean)) {
        if (
          typeof date !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date
        )
          fail('Invalid calendar date.');
      }
      if (rule.from && rule.until && rule.from > rule.until)
        fail('End date must follow start date.');
      if (
        !Array.isArray(rule.days) ||
        rule.days.length > 7 ||
        rule.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
      )
        fail('Invalid weekdays.');
      if (rule.mode !== undefined && !['replace','mixed'].includes(rule.mode))
        fail('Choose replace or mixed campaign playback.');
      if (rule.mode === 'mixed' && (!Number.isInteger(rule.every) || rule.every < 1 || rule.every > 100))
        fail('Choose a campaign interval of 1–100 regular slides.');
      return {
        ...(rule.mode === 'mixed' ? {mode:'mixed',every:rule.every} : {}),
        playlist: rule.playlist,
        start: rule.start,
        end: rule.end,
        from: rule.from || '',
        until: rule.until || '',
        days: [...new Set(rule.days)],
        ...(rule.campaign ? {campaign: name(rule.campaign)} : {}),
      };
    });
}
export function update(state, cmd, id) {
  const { action } = cmd;
  if (action === 'broadcast' || action === 'cancelBroadcast') {
    const now = Date.now();
    if (action === 'cancelBroadcast') {
      if (!state.broadcast || state.broadcast.id !== cmd.id) fail('Broadcast changed.', 409);
      const entry = state.broadcastLog?.find((b) => b.id === cmd.id);
      if (entry) entry.cancelled = now;
      delete state.broadcast;
      return;
    }
    if (state.broadcast?.ends > now) fail('Cancel the current broadcast first.', 409);
    if (
      !['Emergency', 'Warning', 'Information'].includes(cmd.kind) ||
      ![5, 15, 30, 60, 120].includes(cmd.minutes) ||
      typeof cmd.message !== 'string' ||
      !cmd.message.trim() ||
      cmd.message.length > 240 ||
      !Array.isArray(cmd.targets) ||
      !cmd.targets.length ||
      cmd.targets.length > state.screens.length
    )
      fail('Choose screens, a duration and a message of up to 240 characters.');
    const targets = [...new Set(cmd.targets)];
    for (const screen of targets) exists(state.screens, screen, 'Screen');
    state.broadcast = {
      id,
      targets,
      kind: cmd.kind,
      message: cmd.message.trim(),
      started: now,
      ends: now + cmd.minutes * 60000,
    };
    state.broadcastLog = [{ ...state.broadcast }, ...(state.broadcastLog || [])].slice(0, 30);
    return;
  }
  if (action === 'remove') {
    if (cmd.kind === 'group') {
      const members = state.screens.filter((sc) => sc.group === cmd.id && sc.group);
      if (!members.length) fail('Group not found.', 404);
      for (const screen of members) screen.group = null;
      return;
    }
    const collection = { asset: 'assets', playlist: 'playlists', playlistGroup: 'playlistGroups', screen: 'screens' }[cmd.kind];
    if (!['assets', 'playlists', 'playlistGroups', 'screens'].includes(collection)) fail('Choose a supported item.');
    exists(state[collection] || [], cmd.id, 'Item');
    if (cmd.kind === 'asset') {
      const used = state.playlists.find(
        (p) =>
          p.items.some((i) => i.asset === cmd.id) ||
          ['logo', 'side', 'bottom'].some((k) => p.display?.[k] === cmd.id)
      );
      if (used)
        fail(
          'Remove this asset from the sequence or display settings of “' + used.name + '” first.',
          409
        );
    }
    if (cmd.kind === 'playlist') {
      const group = playlistGroups(state).find(g => g.members.includes(cmd.id));
      if (group) fail('Remove this playlist from “' + group.name + '” first.', 409);
    }
    if (cmd.kind === 'playlist' || cmd.kind === 'playlistGroup') {
      const screen = state.screens.find(
        (sc) =>
          sc.playlist === cmd.id ||
          sc.schedule?.playlist === cmd.id ||
          sc.rules?.some((r) => r.playlist === cmd.id)
      );
      if (screen)
        fail('Change the playlist assignment or schedule on “' + screen.name + '” first.', 409);
      const parent = state.playlists.find((p) => p.display?.ad === cmd.id);
      if (parent) fail('Remove this advertising playlist from “' + parent.name + '” first.', 409);
    }
    if (
      cmd.kind === 'screen' &&
      state.playlists.some((p) => p.items.some((item) => item.rule?.screen === cmd.id))
    )
      fail('Remove playlist rules targeting this screen before deleting it.', 409);
    state[collection] = state[collection].filter((x) => x.id !== cmd.id);
  } else if (action === 'editScreen') {
    exists(state.screens, cmd.id, 'Screen');
    Object.assign(
      state.screens.find((sc) => sc.id === cmd.id),
      { name: name(cmd.name), location: name(cmd.location) }
    );
  } else if (action === 'clearProgram') {
    exists(state.screens, cmd.id, 'Screen');
    Object.assign(
      state.screens.find((sc) => sc.id === cmd.id),
      { playlist: null, schedule: null, rules: [] }
    );
  } else if (action === 'renameGroup') {
    const previous = state.screens.filter((sc) => sc.group && sc.group === cmd.id);
    if (!previous.length) fail('Group not found.', 404);
    const next = name(cmd.name);
    if (next !== cmd.id && state.screens.some((sc) => sc.group === next))
      fail('A group with this name already exists.');
    for (const sc of previous) sc.group = next;
  } else if (action === 'assetDetails') {
    const a = state.assets.find((x) => x.id === cmd.id);
    if (!a) fail('Asset not found.', 404);
    for (const d of [cmd.from, cmd.until].filter(Boolean)) {
      if (
        typeof d !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
        !Number.isFinite(Date.parse(d)) ||
        new Date(d).toISOString().slice(0, 10) !== d
      )
        fail('Invalid validity date.');
    }
    if (cmd.from && cmd.until && cmd.from > cmd.until) fail('End date must follow start date.');
    if (typeof cmd.category !== 'string' || cmd.category.length > 80)
      fail('Use a category of up to 80 characters.');
    Object.assign(a, {
      name: name(cmd.name),
      category: cmd.category.trim(),
      from: cmd.from || '',
      until: cmd.until || '',
    });
  } else if (action === 'web') {
    let url;
    try {
      url = new URL(cmd.url);
    } catch {
      fail('Enter a valid HTTPS web address.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048)
      fail('Use an HTTPS address without credentials.');
    saveContent(state, cmd, id, { mime: 'text/html', url: url.href });
  } else if (action === 'notice') {
    if (typeof cmd.text !== 'string' || !cmd.text.trim() || cmd.text.length > 1200)
      fail('Enter a message of up to 1200 characters.');
    saveContent(state, cmd, id, { mime: 'text/plain', text: cmd.text.trim() });
  } else if (action === 'group') {
    if (!Array.isArray(cmd.members) || !cmd.members.length) fail('Select at least one screen.');
    for (const member of cmd.members) exists(state.screens, member, 'Screen');
    const group = name(cmd.name);
    for (const sc of state.screens) {
      if (cmd.members.includes(sc.id)) sc.group = group;
      else if (sc.group === group) sc.group = null;
    }
  } else if (action === 'campaign') {
    if(!Array.isArray(cmd.targets)||!cmd.targets.length||cmd.targets.length>state.screens.length)fail('Select at least one screen.');
    const targetIds=[...new Set(cmd.targets)];
    if(targetIds.length!==cmd.targets.length)fail('Duplicate screen selection.');
    for(const target of targetIds)exists(state.screens,target,'Screen');
    const [rule]=validatedRules(state,[{...cmd.rule,campaign:name(cmd.name)}]);
    const updates=state.screens.filter(sc=>targetIds.includes(sc.id)).map(sc=>{
      const previous=sc.rules||(sc.schedule?[{...sc.schedule,days:[]}]:[]);
      if(previous.length>=20)fail('A selected screen already has 20 schedule rules. Edit its schedule first.');
      return {sc,rules:[rule,...previous]};
    });
    for(const {sc,rules} of updates)Object.assign(sc,{schedule:null,rules});
  } else if (action === 'program') {
    const targets = cmd.group
      ? state.screens.filter((sc) => sc.group === cmd.group)
      : state.screens.filter((sc) => sc.id === cmd.id);
    if (!targets.length) fail('Select a screen or group.');
    exists(programChoices(state), cmd.playlist, 'Default playlist or group');
    if (!Array.isArray(cmd.rules) || cmd.rules.length > 20) fail('Use at most 20 schedule rules.');
    const rules = validatedRules(state,cmd.rules);
    for (const screen of targets)
      Object.assign(screen, { playlist: cmd.playlist, schedule: null, rules });
  } else if (action === 'asset') {
    if (
      !Object.hasOwn(types, cmd.mime) ||
      !/^media\/(?:[a-f0-9-]{36}\/)?[a-f0-9-]{36}\.(jpg|png|webp|gif|avif|mp4|webm)$/.test(cmd.path)
    )
      fail('Invalid media file.');
    if (!state.assets.some((a) => a.path === cmd.path))
      state.assets.push({ id, name: name(cmd.name), mime: cmd.mime, path: cmd.path });
  } else if (action === 'playlistGroup') {
    if (!Array.isArray(cmd.members) || !cmd.members.length || cmd.members.length > 10 ||
        new Set(cmd.members).size !== cmd.members.length)
      fail('Choose 1–10 different playlists in playback order.');
    for (const member of cmd.members) exists(state.playlists, member, 'Playlist');
    const groups = playlistGroups(state);
    const group = {id: cmd.id || id, name: name(cmd.name), members: [...cmd.members]};
    if (cmd.id) {
      exists(groups, cmd.id, 'Playlist group');
      state.playlistGroups = groups.map(g => g.id === cmd.id ? group : g);
    } else state.playlistGroups = [...groups, group];
  } else if (action === 'playlist') {
    if (!Array.isArray(cmd.items) || !cmd.items.length || cmd.items.length > MAX_PLAYLIST_ITEMS)
      fail('Choose 1–'+MAX_PLAYLIST_ITEMS+' media items.');
    const items = cmd.items.map((x) => {
      exists(state.assets, x?.asset, 'Asset');
      if (!validDuration(x.seconds))
        fail('Choose automatic duration or 1–3600 seconds.');
      const item = { asset: x.asset, seconds: x.seconds };
      if (!x.rule) return item;
      const {
        from = '',
        until = '',
        start = '00:00',
        end = '00:00',
        days = [],
        screen = '',
      } = x.rule;
      for (const date of [from, until]) {
        if (
          date !== '' &&
          (typeof date !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(Date.parse(date)) ||
            new Date(date).toISOString().slice(0, 10) !== date)
        )
          fail('Invalid playback date.');
      }
      if (from && until && from > until) fail('End date must follow start date.');
      if (
        ![start, end].every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
        !Array.isArray(days) ||
        days.length > 7 ||
        days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
      )
        fail('Invalid playback hours or weekdays.');
      if (screen !== '') exists(state.screens, screen, 'Screen');
      return { ...item, rule: { from, until, start, end, days, screen } };
    });
    const prev = state.playlists.find((x) => x.id === cmd.id);
    const list = { ...prev, id: cmd.id || id, name: name(cmd.name), items };
    if (Object.hasOwn(cmd,'validity')) {
      if (cmd.validity === null) delete list.validity;
      else {
        const v=cmd.validity;
        if (!v || typeof v!=='object'||Array.isArray(v)) fail('Invalid playlist schedule.');
        const {from='',until='',start='00:00',end='00:00',days=[]}=v;
        for(const date of [from,until]) {
          if(date!==''&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))fail('Invalid playlist validity date.');
        }
        if(from&&until&&from>until)fail('Playlist end date must follow start date.');
        if(![start,end].every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||!Array.isArray(days)||days.length>7||days.some(d=>!Number.isInteger(d)||d<0||d>6))fail('Invalid playlist hours or weekdays.');
        list.validity={from,until,start,end,days:[...new Set(days)]};
      }
    }
    if (cmd.loop === false) list.loop = false;
    if (cmd.loop === true) delete list.loop;
    if (cmd.display) {
      const d = cmd.display;
      if (typeof d.layout !== 'string' || !Object.hasOwn(layouts, d.layout))
        fail('Unknown layout.');
      if(d.background!==undefined&&(typeof d.background!=='string'||!/^#[0-9a-f]{6}$/i.test(d.background)))fail('Invalid background colour.');
      if(d.orientation!==undefined&&!['auto','portrait','landscape'].includes(d.orientation))fail('Invalid display orientation.');
      if(d.resolution!==undefined&&!['1080','2160'].includes(d.resolution))fail('Invalid preview resolution.');
      if(d.weights!==undefined&&!validWeights(d.layout,d.weights))fail('Invalid zone sizes.');
      if(d.widgets!==undefined&&!validWidgets(d.widgets))fail('Check widget settings and confirm news display rights.');
      if(d.weather&&!validWeather(d.weather))fail('Invalid weather settings. Choose a city or postcode.');
      if(d.qr){
        if(typeof d.qr!=='string'||d.qr.length>512)fail('Enter a valid QR link.');
        try{const url=new URL(d.qr);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error();}catch{fail('Enter an HTTP or HTTPS QR link.');}
      }
      for (const zone of zones(d.layout).filter((z) => z !== 'main'))
        exists(state.assets, d[zone], zone + ' asset');
      if (d.logo && !state.assets.some((a) => a.id === d.logo && a.mime.startsWith('image/')))
        fail('Choose an image for the logo.');
      if (d.ad) {
        exists(state.playlists, d.ad, 'Advertising playlist');
        if (d.ad === list.id || !Number.isInteger(d.every) || d.every < 1 || d.every > 100)
          fail('Choose another playlist and a valid advert interval.');
      }
      if (
        typeof d.ticker !== 'string' ||
        d.ticker.length > 300 ||
        !['contain', 'cover', 'fill'].includes(d.fit) ||
        ![0, 90, 180, 270].includes(d.rotate)
      )
        fail('Invalid display settings.');
      list.display = {
        ...(d.fade ? { fade: true } : {}),
        ...(d.sound === true ? { sound: true } : {}),
        layout: d.layout,
        ...(d.background?{background:d.background}:{}),
        ...(d.orientation?{orientation:d.orientation}:{}),
        ...(d.resolution?{resolution:d.resolution}:{}),
        ...(d.weights?{weights:[...d.weights]}:{}),
        ...(d.qr?{qr:d.qr}:{}),
        ...(d.weather?{weather:{location:d.weather.location.trim(),units:d.weather.units,mode:d.weather.mode,position:d.weather.position,...(d.weather.style?{style:d.weather.style}:{})}}:{}),
        ...(d.widgets?{widgets:cleanWidgets(d.widgets)}:{}),
        side: zones(d.layout).includes('side') ? d.side : null,
        bottom: zones(d.layout).includes('bottom') ? d.bottom : null,
        logo: d.logo || null,
        ticker: d.ticker,
        clock: !!d.clock,
        fit: d.fit,
        rotate: d.rotate,
        ad: d.ad || null,
        every: d.ad ? d.every : 1,
      };
    }
    if (cmd.id) {
      exists(state.playlists, cmd.id, 'Playlist');
      state.playlists[state.playlists.findIndex((p) => p.id === cmd.id)] = list;
    } else state.playlists.push(list);
  } else if (action === 'screen') {
    state.screens.push({
      id,
      name: name(cmd.name),
      location: name(cmd.location || 'Café'),
      playlist: null,
      schedule: null,
      pairVersion: 1,
    });
  } else if (['publish', 'rotate'].includes(action)) {
    exists(state.screens, cmd.id, 'Screen');
    const sc = state.screens.find((x) => x.id === cmd.id);
    if (action === 'rotate') {
      sc.pairVersion++;
      return;
    }
    exists(programChoices(state), cmd.playlist, 'Default playlist or group');
    let schedule = null;
    if (cmd.schedule) {
      const { playlist, start, end } = cmd.schedule;
      exists(programChoices(state), playlist, 'Scheduled playlist or group');
      const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (
        typeof start !== 'string' ||
        typeof end !== 'string' ||
        !clock.test(start) ||
        !clock.test(end) ||
        start === end
      )
        fail('Set a valid daily time window.');
      schedule = { playlist, start, end };
    }
    Object.assign(sc, { playlist: cmd.playlist, schedule, rules: null });
  } else fail('Unknown operation.');
}
export function currentList(sc, date = new Date()) {
  if (Array.isArray(sc.rules))
    return sc.rules.find((rule) => rule.mode !== 'mixed' && activeRule(rule, date))?.playlist || sc.playlist;
  const w = sc.schedule;
  if (!w) return sc.playlist;
  const t = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  const active = w.start < w.end ? t >= w.start && t < w.end : t >= w.start || t < w.end;
  return active ? w.playlist : sc.playlist;
}

// A scheduled but invalid playlist does not suppress an eligible default.
export function activeProgram(sc,playlists,date=new Date(),groups=[]) {
  const byId=new Map(playlists.map(p=>[p.id,p]));
  const eligible=id=>{
    const p=byId.get(id);
    if (p) return playlistActive(p,date)?p:undefined;
    const group=groups.find(g=>g.id===id);
    if (!group) return undefined;
    const members=group.members.map(id=>byId.get(id)).filter(Boolean);
    const active=members.filter(p=>playlistActive(p,date));
    if (!active.length) return undefined;
    return {id:group.id,name:group.name,display:members[0]?.display,
      items:active.flatMap(p=>p.items.map(i=>({...i,...(p.validity?{playlistRules:[p.validity]}:{})})))};
  };
  let campaign;
  if(Array.isArray(sc.rules)){
    for(const rule of sc.rules){
      if(!activeRule(rule,date))continue;
      const p=eligible(rule.playlist);
      if(!p)continue;
      if(rule.mode==='mixed'){
        if(!campaign)campaign={playlist:p,rule};
        continue;
      }
      return {playlist:p,rule,campaign};
    }
  }else{
    const p=eligible(currentList(sc,date));
    if(p)return {playlist:p,rule:p.id===sc.schedule?.playlist?sc.schedule:undefined};
  }
  const playlist=eligible(sc.playlist);
  return {playlist,campaign:playlist?campaign:undefined};
}
export function activePlaylist(sc,playlists,date=new Date(),groups=[]) {
  return activeProgram(sc,playlists,date,groups).playlist;
}
