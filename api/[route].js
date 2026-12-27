import {reserve, reserveUpload, readCost} from '../lib/r2-budget.js';
import { cachedWorkspace } from '../lib/workspace-cache.js';
import { browserId, claim } from '../lib/player-seat.js';
import { publicScreen, applyCommand, pausedFeed } from '../lib/screens.js';
import { readForUpdate, writeSnapshot } from '../lib/workspace-store.js';
import { eligible, activeBroadcast, localDate } from '../lib/playback.js';
import { mapLimited, playbackEvents, sendError } from '../lib/operations.js';
import { changeAdministratorPassword } from '../lib/admin-password.js';
import {
  prepareBrowserSession,
  endBrowserSession,
  clearBrowserCookie,
} from '../lib/browser-session.js';
import { limitPublicRequest } from '../lib/rate-limit.js';
import { arrangeAdverts, zones, defaultPlaybackDisplay } from '../lib/presentation.js';
import { createHash, randomUUID } from 'node:crypto';
import { get, head, issueSignedToken, presignUrl } from '../lib/storage.js';
import { handleUpload } from '@vercel/blob/client';
import { r2Config, r2URL, r2Head, r2WriteEnabled, MAX_MEDIA, mediaLocation } from '../lib/r2-media.js';
import { may, requiredAccess } from '../lib/access.js';
import {
  requireAccess,
  workspacePath,
  playerStudio,
  mediaPrefix,
  validMedia,
  home,
} from '../lib/studios.js';
import {
  login,
  accounts,
  authorize,
  authorizePlayerStudio,
  register,
  directory,
  profile,
} from '../lib/accounts.js';
import { admin, screenKey, device, sign } from '../lib/auth.js';
import { empty, activeProgram, fail, types } from '../lib/model.js';
import { playlistActive } from '../lib/playlist-timing.js';
import { getWeather, validWeather } from '../lib/weather.js';
import { getNews } from '../lib/news.js';

async function read(path) {
  const r = await get(path, { access: 'private', useCache: false });
  return r ? { data: await new Response(r.stream).json(), etag: r.blob.etag } : null;
}

function publicMediaToken() {
  const token = process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN;
  if (!token) fail('Public media storage is unavailable.', 503);
  return token;
}
let delegation;
async function mediaURL(pathname) {
  if (!delegation || delegation.validUntil < Date.now() + 300000)
    delegation = await issueSignedToken({ operations: ['get'], validUntil: Date.now() + 3600000 });
  return (await presignUrl(delegation, { operation: 'get', access: 'private', pathname }))
    .presignedUrl;
}
// Recovery archive entries only. Never match unrelated uploads, other studios or expired assets.
const recoveredPosters=new Set(["Bon Appetit Café Breakfasts in Aylesbury.png","Bon Appetit Café Cold Drinks Menu.png","Bon Appetit Café Desserts Menu.png","Bon Appetit Café Lunch Favourites (1).png","Bon Appetit Café Set Breakfasts (1).png","Bon Appetit Café Toast Menu (1).png","Bon Appetit Café burger menu (1).png","Bon Appetit Café hot drinks menu.png","Bon Appetit Café lunch favourites (2).png","Bon Appetit Café salad menu (1).png","Bon Appetit Café set breakfast poster (1).png","Bon Appetit Café toasted panini menu.png","Chicken Curry Poster with Drink Included.png","Chilli Con Carne Poster With Drink Offer.png","Classic British Lunch Favourites.png","Jacket Potato Café Specials (1).png","Lasagne special with drink included.png","Little Appetites Kids Meal Poster.png","Little Appetites Kids’ Café Menu.png","Little Appetites children’s meal menu.png","Sandwiches & Rolls Café Menu (1).png","Shepherd’s Pie special with drink included.png","Sunday Roast Poster with Drink Included.png","Turkish Breakfast at Bon Appetit Café.png"]);
function resolvePoster(source,library,usable){
  if(source.storage||!source.path||source.mime!=='image/png'||!source.name)return source;
  const name=source.name.normalize('NFC');
  if(!recoveredPosters.has(name))return source;
  const matches=library.filter(a=>a.storage==='r2'&&a.mime===source.mime&&a.name?.normalize('NFC')===name&&usable.has(a.id)&&a.path);
  return matches.length===1?{...source,path:matches[0].path,storage:'r2',url:undefined}:source;
}
async function previewURL(asset){
  if(asset.storage==='r2')await reserve('b',readCost(asset));
  return assetURL(asset);
}
async function assetURL(asset) {
  if (asset.storage==='r2') {
    if (!r2Config()) fail('Cloudflare R2 media storage is unavailable.',503);
    return r2URL('GET',asset.path,asset.mime,0,1800);
  }
  return asset.url || await mediaURL(asset.path);
}
const getOnly = ['GET'],
  postOnly = ['POST'],
  both = ['GET', 'POST'];
const methods = {
  session: postOnly,
  'admin-session': postOnly,
  'admin-password': postOnly,
  register: postOnly,
  health: getOnly,
  logout: postOnly,
  hosting: getOnly,
  infrastructure: both,
  'gateway-heartbeat': postOnly,
  'media-migration': postOnly,
  'crm-dashboard': getOnly,
  'create-business': postOnly,
  studios: both,
  profile: both,
  accounts: both,
  upload: postOnly,
  workspace: both,
  pair: postOnly,
  reports: getOnly,
  feed: getOnly,
  played: postOnly,
  preview: getOnly,
  'weather-preview': getOnly,
};
// Share concurrent version checks within a warm instance. No media reads.
const pendingChecks = new Map();
function currentTag(path) {
  if (!pendingChecks.has(path)) {
    pendingChecks.set(path, head(path).then(meta => meta.etag)
      .finally(() => pendingChecks.delete(path)));
  }
  return pendingChecks.get(path);
}

async function waitForEdit(path, tag, res) {
  const start = Date.now();
  const deadline = Math.min(start + 28000, start - start % 60000 + 60000);
  while (!res.destroyed && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, Math.min(1500, deadline - Date.now())));
    if (res.destroyed || await currentTag(path) !== tag) return true;
  }
  return false;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const route = req.query.route,
      b = req.body ?? {},
      method = req.method;
    if (method === 'POST' && (typeof b !== 'object' || Array.isArray(b)))
      fail('Expected a JSON object.');
    if (method === 'POST' && req.body == null && route !== 'logout')
      fail('Expected a JSON object.');
    if (typeof route !== 'string' || !Object.hasOwn(methods, route)) fail('Unknown endpoint.', 404);
    if (!methods[route].includes(method)) {
      res.setHeader('Allow', methods[route].join(', '));
      fail('Method not allowed.', 405);
    }
    // A successful preview build does not guarantee its storage integration is connected.
    if (
      process.env.VERCEL_ENV === 'preview' &&
      route !== 'health' &&
      route !== 'logout' &&
      !process.env.BLOB_READ_WRITE_TOKEN?.trim()
    ) {
      return res.status(503).json({
        code: 'PREVIEW_STORAGE_MISSING',
        error: 'This preview needs its own private storage connection. Contact the project owner.',
      });
    }
    if (route === 'gateway-heartbeat') {
      const { heartbeat } = await import('../lib/infrastructure.js');
      return res.json(await heartbeat(req));
    }
    await prepareBrowserSession(req, res, {
      issueSessionCookie: method === 'POST' && ['session', 'admin-session', 'register', 'profile'].includes(route),
      verify: ![
        'session',
        'admin-session',
        'register',
        'health',
      ].includes(route),
    });
    if (route === 'logout' && method === 'POST') return await endBrowserSession(req, res);
    if (route === 'admin-password') {
      if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
      await limitPublicRequest(req, res, 'login');
      const result = await changeAdministratorPassword(req);
      clearBrowserCookie(res);
      return res.json(result);
    }
    if (route === 'infrastructure') {
      const { infrastructure } = await import('../lib/infrastructure.js');
      return res.json(await infrastructure(req));
    }
    if (route === 'media-migration') {
      if (admin(req) !== 'admin') fail('Platform administrator access required.',403);
      const { migrateMedia } = await import('../lib/r2-migration.js');
      return res.json(await migrateMedia(req,{mediaURL}));
    }
    if (route === 'hosting') {
      const { hosting } = await import('../lib/hosting.js');
      return res.json(await hosting(req));
    }
    if (route === 'health' && method === 'GET')
      return res.json({
        service: 'signage',
        databaseConfigured: Boolean(process.env.DATABASE_URL),
        storageConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
        r2MediaConfigured: Boolean(r2Config()),
        r2WriteEnabled: r2WriteEnabled(),
        publicMediaConfigured: Boolean(process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN),
        weatherConfigured: Boolean(process.env.WEATHER_API_KEY),
      });
    if (route === 'session' || route === 'admin-session') {
      // Keep the documented password-only REST flow for non-browser clients.
      if (route === 'admin-session' && Object.hasOwn(b, 'username'))
        fail('Use the studio sign-in page for business accounts.', 400);
      if (
        route === 'session' &&
        req.headers['x-studio-browser'] === '1' &&
        (typeof b.username !== 'string' || !b.username.trim())
      )
        fail('Enter your account username.', 400);
      await limitPublicRequest(req, res, 'login');
      return res.json({ token: await login(b), expires_in: 14400 });
    }
    if (route === 'register' && method === 'POST') {
      await limitPublicRequest(req, res, 'register');
      return res.json(await register(b));
    }
    if (route === 'create-business' && method === 'POST') {
      if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
      return res.status(201).json(await register(b, { signIn: false }));
    }
    if (route === 'crm-dashboard' && method === 'GET') {
      const dir = await directory(req);
      const studios = await mapLimited(dir.studios, async (studio) => {
        const workspace = (await read(workspacePath(studio.id)))?.data || empty();
        return {
          ...studio,
          screens: workspace.screens.length,
          assets: workspace.assets.length,
          playlists: workspace.playlists.length,
        };
      });
      return res.json({ ...dir, studios });
    }
    if (route === 'studios') return res.json(await directory(req));
    if (route === 'profile') return await profile(req, res);
    if (route === 'accounts') return await accounts(req, res);
    if (route === 'upload' && method === 'POST') {
      const ctx = await authorize(req);
      requireAccess(ctx, 'media');
      if (b.action === 'authorize') {
        if (!validMedia(ctx.studio,b.pathname) || mediaLocation(b.pathname)!==b.mime ||
            !Number.isSafeInteger(b.size)||b.size<1||b.size>MAX_MEDIA) fail('Invalid media upload.');
        if (!r2WriteEnabled()) return res.json({provider:'blob'});
        if (!r2Config()) fail('Cloudflare R2 media storage is unavailable.',503);
        await reserveUpload(b.size);
        return res.json({provider:'r2',uploadUrl:r2URL('PUT',b.pathname,b.mime,b.size)});
      }
      if (r2WriteEnabled()) fail('Refresh Studio to upload using Cloudflare R2 storage.',409);
      const out = await handleUpload({
        token: ctx.studio === home ? publicMediaToken() : process.env.BLOB_READ_WRITE_TOKEN,
        request: req,
        body: b,
        onBeforeGenerateToken: async (pathname) => {
          if (!validMedia(ctx.studio, pathname)) fail('Invalid media path.');
          return {
            allowedContentTypes: Object.keys(types),
            maximumSizeInBytes: 250 * 1024 * 1024,
            addRandomSuffix: false,
            allowOverwrite: false,
          };
        },
      });
      return res.json(out);
    }
    const ctx = ['feed', 'played'].includes(route) ? null : await authorize(req,false,route==='workspace'&&method==='GET');
    if (ctx?.platformOnly) {
      if (route === 'workspace' && method === 'GET')
        return res.json({ ...empty(), ...ctx, version: 'new' });
      fail('Select a business first.', 410);
    }
    if(route==='weather-preview'){
      requireAccess(ctx,'playlists');
      const location=req.query.location;
      if(!validWeather({location,units:'c',mode:'current',position:'top-left'}))fail('Choose a valid city or postcode.');
      await limitPublicRequest(req,res,'weatherPreview');
      return res.json(await getWeather(location));
    }
    if (route === 'workspace' && method === 'POST') {
      if (['licence','activateScreen','requestScreen','paymentTicket'].includes(b.action)) fail('Screen licensing has been retired.', 410);
      if (['broadcast', 'cancelBroadcast'].includes(b.action)) {
        if (!ctx.global && ctx.role !== 'owner') fail('Business owner permission required.', 403);
      } else requireAccess(ctx, requiredAccess(b.action, b.kind));
    }
    if (route === 'pair') requireAccess(ctx, 'screens');
    if (route === 'reports') requireAccess(ctx, 'reports');
    const studio = ctx?.studio || playerStudio(route === 'feed' ? req.query.screen : b.screen);
    const path = workspacePath(studio);
    let state =
      route === 'workspace' && method === 'POST'
        ? await readForUpdate(path)
        : await cachedWorkspace(path);
    if (route === 'feed' && method === 'GET' && state?.etag &&
        req.headers['x-watch-workspace'] === state.etag) {
      device(req, state.data.screens.find(x => x.id === req.query.screen));
      await authorizePlayerStudio(studio);
      const edited = await waitForEdit(path, state.etag, res);
      if (res.destroyed) return;
      if (edited) state = await cachedWorkspace(path);
    }
    const data = state?.data || empty();
    if (route === 'workspace' && method === 'GET') {
      // Only the live views need a separate storage read for each display.
      const summary = req.query.summary === '1';
      const screens = summary
        ? data.screens
        : await mapLimited(data.screens, async (sc) => {
            const heartbeat = (await read('status/' + sc.id + '.json'))?.data;
            const current = heartbeat?.version === sc.pairVersion;
            return {
              ...sc,
              lastSeen: current ? heartbeat?.time || null : null,
              pairingRevoked: !current && sc.pairVersion > 1,
            };
          });
      return res.json({
        ...data,
        mediaStorage: r2WriteEnabled() ? 'r2' : 'blob',
        screens: screens.map(publicScreen),
        ...ctx,
        ...(summary && screens.length ? { deferredStatus: true } : {}),
        wifiKey: may(ctx, 'screens') && may(ctx, 'media') ? sign('wifi-link.' + studio) : undefined,
        version: state?.etag || 'new',
      });
    }
    if (route === 'workspace' && method === 'POST') {
      let screenId;
      if (b.action === 'screen') {
        if (
          b.registrationId !== undefined &&
          !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
            b.registrationId
          )
        )
          fail('Invalid screen registration.');
        screenId = (studio === home ? '' : studio + '~') + (b.registrationId || randomUUID());
        const existing = data.screens.find((s) => s.id === screenId);
        if (existing)
          return res.json({
            saved: true,
            screen: existing.id,
          });
      }
      if (b.version !== (state?.etag || 'new'))
        fail('Another edit was saved. Refresh and try again.', 409);
      let uploadedMedia;
      if (b.action==='asset' && data.assets.some(a=>a.path===b.path)) fail('Media already registered.',409);
      if (b.action === 'asset') {
        if (!validMedia(studio, b.path)) fail('Invalid file.');
        if (b.storage!==undefined && b.storage!=='r2') fail('Invalid storage provider.');
        if (r2WriteEnabled()&&b.storage!=='r2') fail('New media must use Cloudflare R2 storage.',409);
        if (b.storage==='r2'&&!r2Config()) fail('Cloudflare R2 media storage is unavailable.',503);
        if(b.storage==='r2')await reserve('b');
        uploadedMedia = b.storage==='r2' ? await r2Head(b.path,b.mime) : await head(b.path, {
          token: studio === home ? publicMediaToken() : process.env.BLOB_READ_WRITE_TOKEN,
        });
        if (uploadedMedia.pathname !== b.path || uploadedMedia.contentType !== b.mime)
          fail('File type does not match the upload.');
      }
      const result = applyCommand(data, b, screenId || randomUUID(), ctx);
      if (uploadedMedia && b.storage==='r2')
        data.assets.find((a) => a.path === b.path).storage='r2';
      else if (uploadedMedia && studio === home)
        data.assets.find((a) => a.path === b.path).url = uploadedMedia.url;
      try {
        await writeSnapshot(path, data, state);
      } catch (e) {
        if (/precondition|already exists|already_exists/i.test(e.name + ' ' + e.message))
          fail('Workspace changed. Refresh and retry.', 409);
        throw e;
      }
      return res.json({ saved: true, ...(screenId ? { screen: screenId } : {}), ...result });
    }
    if (route === 'pair' && method === 'POST') {
      const sc = data.screens.find((x) => x.id === b.id);
      if (!sc) fail('Screen not found.', 404);
      return res.json({ id: sc.id, key: screenKey(sc) });
    }
    if (route === 'preview' && method === 'GET') {
      const asset = data.assets.find((x) => x.id === req.query.id);
      if (!asset) fail('Asset not found.', 404);
      return res.json(
        asset.mime === 'text/plain'
          ? { text: asset.text }
          : { url: await previewURL(asset) }
      );
    }
    if (route === 'played' && method === 'POST') {
      const sc = data.screens.find((x) => x.id === b.screen);
      device(req, sc);
      await authorizePlayerStudio(studio);
      const events = playbackEvents(b, data.assets);
      const logPath = 'reports/' + sc.id + '.json',
        last = await readForUpdate(logPath),
        history = last?.data || { batches: [], events: [] };
      if (history.batches.includes(b.batch)) return res.json({ received: true });
      const entry = {
        batches: [...history.batches, b.batch].slice(-128),
        events: [...history.events, ...events].slice(-500),
      };
      try {
        await writeSnapshot(logPath, entry, last);
      } catch (e) {
        if (/precondition|already exists/i.test(e.name + ' ' + e.message))
          fail('Concurrent report; retry.', 409);
        throw e;
      }
      return res.json({ received: true });
    }
    if (route === 'reports' && method === 'GET') {
      const records = await mapLimited(data.screens, async (sc) =>
        ((await read('reports/' + sc.id + '.json'))?.data.events || []).map((e) => ({
          ...e,
          screen: sc.name,
        }))
      );
      return res.json({ events: records.flat().sort((a, b) => b.time - a.time) });
    }
    if (route === 'feed' && method === 'GET') {
      const sc = data.screens.find((x) => x.id === req.query.screen);
      device(req, sc);
      await authorizePlayerStudio(studio);
      if (req.headers['x-check-pairing'] === '1') return res.status(204).end();
      if (state?.etag) res.setHeader('X-Workspace-Tag', state.etag);
      if (!(await claim(sc, browserId(req, res), read)))
        return res.json(
          pausedFeed(
            'This screen is paired to another player. Revoke the old link in Studio to switch devices.'
          )
        );
      const now = new Date();
      const {playlist:list,rule:regularRule,campaign} = activeProgram(sc,data.playlists,now,data.playlistGroups);
      const today = localDate(now);
      const broadcast = activeBroadcast(data, sc.id, now.getTime());
      const usable = new Set(
        data.assets
          .filter((a) => (!a.from || a.from <= today) && (!a.until || a.until >= today))
          .map((a) => a.id)
      );
      const display = {
        ...defaultPlaybackDisplay(list?.display, studio === home),
        ...(list?.loop === false ? { loop: false } : {}),
      };
      const ad = campaign?.playlist || data.playlists.find((p) => p.id === display.ad && playlistActive(p,now));
      const mainRules=list?.validity?[list.validity]:[];
      const adRules=[...mainRules,...(ad?.validity?[ad.validity]:[]),...(campaign?[campaign.rule,...(regularRule?[regularRule]:[])]:[])];
      const withRules=(item,rules)=>({...item,...(rules.length?{playlistRules:[...(item.playlistRules||[]),...rules]}:{})});
      const byId = new Map(data.assets.map((a) => [a.id, a]));
      const describe = async (id) => {
        const a = byId.get(id);
        const contentKey = a.path || a.url;
        return {
          contentKey,
          ...(a.from ? { from: a.from } : {}),
          ...(a.until ? { until: a.until } : {}),
          name: a.name,
          mime: a.mime,
          ...(a.mime === 'text/plain'
            ? { text: a.text }
            : { url: await assetURL(a) }),
        };
      };
      const enabled = (i) => usable.has(i.asset) && eligible(i, sc.id, now);
      const advertsInDate = (ad?.items || []).filter(enabled).map(i=>withRules(i,adRules));
      const regular = (list?.items || []).filter(enabled).map(i=>withRules(i,mainRules));
      const campaignEvery = campaign && advertsInDate.length && regular.length ? campaign.rule.every : null;
      // Keep compatible advert markers for previously installed players; current
      // players count regular slots across loops and ignore these markers.
      const slots = arrangeAdverts(
        regular, advertsInDate.map((i) => ({ ...i, advert: true })),
        campaignEvery || display.every
      );
      const ids = new Set(
        [
          ...slots.map((i) => i.asset),
          ...advertsInDate.map((i) => i.asset),
          ...zones(display.layout).map((z) => display[z]),
          display.logo,
        ].filter((id) => id && usable.has(id))
      );
      // Keep the scheduled IDs, durations and targeting rules intact.
      for(const id of ids)byId.set(id,resolvePoster(byId.get(id),data.assets,usable));
      const sources = Array.from(ids, (id) => byId.get(id));
      const revision = createHash('sha256')
        .update(
          JSON.stringify([sc.name, list?.id, list?.name, display, slots, advertsInDate, sources, campaignEvery])
        )
        .digest('base64url');
      // Refresh temporary media links before the minimum remaining delegation lifetime.
      const period = sources.some((a) => a.path && (!a.url || a.storage==='r2')) ? Math.floor(Date.now() / 180000) : 0;
      const version = revision + '.' + period + '.' + (broadcast?.id || '-') + ((display.weather||display.widgets?.news)?'.w'+Math.floor(Date.now()/900000):'');
      res.setHeader('X-Feed-Version', version);
      if (req.headers['x-feed-version'] === version) return res.status(204).end();
      let readsPaused=false;
      const estimated=sources.filter(a=>a.storage==='r2').reduce((n,a)=>n+readCost(a),0);
      if(estimated){
        try{await reserve('b',estimated);}catch(e){if(e.status!==429)throw e;readsPaused=true;}
      }
      const resolved = await mapLimited([...ids], async (id) => {
        if(readsPaused&&byId.get(id).storage==='r2')return null;
        try { return [id, await describe(id)]; }
        catch (error) {
          if (byId.get(id)?.mime === 'text/plain') throw error;
          return null;
        }
      });
      const assets = new Map(resolved.filter(Boolean));
      const missing = [...ids].filter(id => !assets.has(id));
      if (missing.length) {
        console.warn('Feed media links unavailable', missing.length);
        res.removeHeader('X-Feed-Version');
        if (regular.length && !regular.some(i => assets.has(i.asset)) && !broadcast)
          return res.status(503).json({error:'Playlist media temporarily unavailable.'});
      }
      const available = item => assets.has(item.asset);
      const items = slots.filter(available).map((item) => ({ ...item, ...assets.get(item.asset) }));
      const adverts = advertsInDate.filter(available).map((item) => ({ ...item, ...assets.get(item.asset) }));
      const regions = Object.fromEntries(
        ['side', 'bottom', 'logo']
          .filter((z) => assets.has(display[z]))
          .map((z) => [z, withRules(assets.get(display[z]),mainRules)])
      );
      const [weather,news]=await Promise.all([
        display.weather?getWeather(display.weather.location).catch(()=>({status:'unavailable'})):null,
        display.widgets?.news?.licensed?getNews(display.widgets.news.source).catch(()=>({status:'unavailable'})):null,
      ]);
      return res.json({
        broadcast,
        ...(weather?{weather}:{}),
        ...(news?{news}:{}),
        screen: sc.name,
        wifiKey: sign('wifi-link.' + studio),
        playlist: list?.name || null,
        revision: missing.length ? revision + '.' + createHash('sha256').update(JSON.stringify(missing)).digest('hex') : revision,
        ...(missing.length ? {partial:true} : {}),
        items,
        adverts,
        ...(campaignEvery && adverts.length?{campaignEvery}:{}),
        display,
        regions,
      });
    }
    fail('Unknown endpoint or method.', 404);
  } catch (e) {
    return sendError(res, e, 'Storage operation failed. Check the project storage connection.');
  }
}

