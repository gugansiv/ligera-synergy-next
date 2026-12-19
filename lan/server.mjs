import http from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(process.env.LIGERA_LAN_DATA || path.join(ROOT, 'data'));
const MEDIA = path.join(DATA, 'media');
const DB = path.join(DATA, 'state.json');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
let ADMIN_KEY = process.env.LIGERA_LAN_ADMIN_KEY || '';
const MAX_UPLOAD = 250 * 1024 * 1024;
const MIME = new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/ogg']);
let state;
let writeQueue = Promise.resolve();

const initial = () => ({ version: 1, screens: [], playlists: [], assets: [], schedules: [], updatedAt: new Date().toISOString() });
async function persist() {
  state.updatedAt = new Date().toISOString();
  const tmp = DB + '.tmp';
  await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  await rename(tmp, DB);
}
function mutate(fn) {
  const job = writeQueue.then(async () => { const result = await fn(); await persist(); return result; });
  writeQueue = job.catch(() => {});
  return job;
}
async function load() {
  await mkdir(MEDIA, { recursive: true });
  if(!ADMIN_KEY){try{ADMIN_KEY=(await readFile(path.join(DATA,'admin-key.txt'),'utf8')).trim()}catch{}}
  try { state = JSON.parse(await readFile(DB, 'utf8')); }
  catch { state = initial(); await persist(); }
  for (const key of ['screens','playlists','assets','schedules']) if (!Array.isArray(state[key])) state[key] = [];
}
function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'content-type':'application/json; charset=utf-8', 'content-length':Buffer.byteLength(body), 'cache-control':'no-store', 'x-content-type-options':'nosniff' });
  res.end(body);
}
function safeEqual(a,b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x,y);
}
function authorised(req) {
  if (!ADMIN_KEY) return false;
  return safeEqual((req.headers.authorization || '').replace(/^Bearer\s+/i,''), ADMIN_KEY);
}
async function body(req, limit = 1024*1024) {
  const chunks=[]; let size=0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw Object.assign(Error('Request too large'),{status:413}); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  const raw=await body(req, 2*1024*1024);
  try { return JSON.parse(raw.toString('utf8')); } catch { throw Object.assign(Error('Invalid JSON body'),{status:400}); }
}
function cleanName(value) {
  const name=String(value || 'asset').normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100);
  return name || 'asset';
}
function feedFor(screen) {
  const now=new Date(), day=now.getDay(), minutes=now.getHours()*60+now.getMinutes();
  const active=state.schedules.find(x=>x.screenId===screen.id && Array.isArray(x.days) && x.days.includes(day) && (()=>{const [sh,sm]=x.start.split(':').map(Number),[eh,em]=x.end.split(':').map(Number);const a=sh*60+sm,b=eh*60+em;return a<=b ? minutes>=a&&minutes<b : minutes>=a||minutes<b;})());
  const playlist=state.playlists.find(p=>p.id===(active?.playlistId||screen.playlistId));
  const assets=(playlist?.assetIds || []).map(id=>state.assets.find(a=>a.id===id)).filter(Boolean);
  return { screen:{id:screen.id,name:screen.name,orientation:screen.orientation || 'landscape'}, schedule:active||null, playlist:playlist ? {id:playlist.id,name:playlist.name,interval:playlist.interval || 12,loop:playlist.loop !== false} : null, assets:assets.map(a=>({...a,url:'/media/'+encodeURIComponent(a.file)})), revision:state.updatedAt+':'+(active?.id||'default')+':'+(playlist?.id||'none') };
}
async function serveFile(req,res,file,type) {
  try {
    const s=await stat(file), size=s.size, range=req.headers.range;
    const common={'content-type':type,'accept-ranges':'bytes','cache-control':type.startsWith('video/')?'public,max-age=31536000,immutable':'public,max-age=3600','x-content-type-options':'nosniff'};
    if (range && type.startsWith('video/')) {
      const match=/^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) { res.writeHead(416,{'content-range':'bytes */'+size}); return res.end(); }
      const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
      const end=match[2]&&match[1]?Math.min(size-1,Number(match[2])):size-1;
      if (start>end || start>=size) { res.writeHead(416,{'content-range':'bytes */'+size}); return res.end(); }
      res.writeHead(206,{...common,'content-length':end-start+1,'content-range':'bytes '+start+'-'+end+'/'+size});
      return createReadStream(file,{start,end}).pipe(res);
    }
    res.writeHead(200,{...common,'content-length':size});
    createReadStream(file).pipe(res);
  } catch { json(res,404,{error:'Not found'}); }
}
const server=http.createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if (req.method==='OPTIONS') { res.writeHead(204,{'access-control-allow-methods':'GET,POST,DELETE,OPTIONS','access-control-allow-headers':'Content-Type,Authorization,X-File-Name,X-File-Mime','access-control-max-age':'86400'}); return res.end(); }
    if (url.pathname==='/api/health' && req.method==='GET') return json(res,200,{service:'Ligera Synergy LAN',status:'ok',cloudIndependent:true,updatedAt:state.updatedAt,counts:{screens:state.screens.length,playlists:state.playlists.length,assets:state.assets.length}});
    if (url.pathname==='/api/state' && req.method==='GET') return json(res,200,{screens:state.screens,playlists:state.playlists,assets:state.assets,schedules:state.schedules,updatedAt:state.updatedAt});
    if (url.pathname==='/api/feed' && req.method==='GET') {
      const screen=state.screens.find(s=>s.id===url.searchParams.get('screen'));
      return screen ? json(res,200,feedFor(screen)) : json(res,404,{error:'Screen not found'});
    }
    if (url.pathname.startsWith('/media/') && req.method==='GET') {
      const file=path.basename(decodeURIComponent(url.pathname.slice(7)));
      const asset=state.assets.find(a=>a.file===file);
      if (!asset) return json(res,404,{error:'Media not found'});
      return serveFile(req,res,path.join(MEDIA,file),asset.mime);
    }
    if (!url.pathname.startsWith('/api/')) {
      const file=url.pathname==='/'? 'admin.html' : path.basename(decodeURIComponent(url.pathname));
      if (!['admin.html','player.html','lan.css'].includes(file)) return json(res,404,{error:'Not found'});
      const types={'admin.html':'text/html; charset=utf-8','player.html':'text/html; charset=utf-8','lan.css':'text/css; charset=utf-8'};
      return serveFile(req,res,path.join(ROOT,file),types[file]);
    }
    if (!authorised(req)) return json(res,401,{error:'Admin key required. Set LIGERA_LAN_ADMIN_KEY before starting the server.'});
    if (req.method==='POST' && url.pathname.startsWith('/api/screens/') && url.pathname.endsWith('/qr')) {
      const id=url.pathname.split('/')[3], screen=state.screens.find(x=>x.id===id);
      if(!screen) return json(res,404,{error:'Screen not found'});
      const host=req.headers.host||('localhost:'+PORT), protocol=(req.headers['x-forwarded-proto']==='https'?'https':'http');
      const playerUrl=protocol+'://'+host+'/player.html?screen='+encodeURIComponent(screen.id);
      const dataUrl=await QRCode.toDataURL(playerUrl,{errorCorrectionLevel:'M',margin:2,width:320});
      return json(res,200,{playerUrl,qrDataUrl:dataUrl});
    }
    if (req.method==='POST' && url.pathname==='/api/screens') {
      const b=await readJson(req); if (!String(b.name||'').trim()) return json(res,400,{error:'Screen name is required'});
      if (!['landscape','portrait'].includes(b.orientation)) return json(res,400,{error:'Screen orientation is mandatory. Choose landscape or portrait.'});
      const item={id:randomUUID(),name:String(b.name).trim().slice(0,80),orientation:b.orientation,playlistId:null,createdAt:new Date().toISOString()};
      await mutate(()=>state.screens.push(item)); return json(res,201,item);
    }
    if (req.method==='POST' && url.pathname==='/api/playlists') {
      const b=await readJson(req); if (!String(b.name||'').trim()) return json(res,400,{error:'Playlist name is required'});
      const ids=Array.isArray(b.assetIds)?b.assetIds.filter(id=>state.assets.some(a=>a.id===id)):[];
      const item={id:randomUUID(),name:String(b.name).trim().slice(0,80),assetIds:ids,interval:Math.max(5,Math.min(600,Number(b.interval)||12)),loop:true,createdAt:new Date().toISOString()};
      await mutate(()=>state.playlists.push(item)); return json(res,201,item);
    }
    if (req.method==='POST' && url.pathname==='/api/schedules') {
      const b=await readJson(req),screen=state.screens.find(x=>x.id===b.screenId),playlist=state.playlists.find(x=>x.id===b.playlistId);
      if(!screen||!playlist) return json(res,404,{error:'Screen or playlist not found'});
      const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
      if(!time.test(b.start)||!time.test(b.end)||!Array.isArray(b.days)||!b.days.length||b.days.some(d=>!Number.isInteger(d)||d<0||d>6)) return json(res,400,{error:'Choose valid days and 24-hour start/end times'});
      const item={id:randomUUID(),screenId:screen.id,playlistId:playlist.id,days:[...new Set(b.days)],start:b.start,end:b.end,createdAt:new Date().toISOString()};
      await mutate(()=>state.schedules.push(item)); return json(res,201,item);
    }
    if (req.method==='DELETE' && url.pathname.startsWith('/api/schedules/')) {
      const id=url.pathname.split('/').pop(); await mutate(()=>{state.schedules=state.schedules.filter(x=>x.id!==id)}); return json(res,200,{ok:true});
    }
    if (req.method==='POST' && url.pathname==='/api/assign') {
      const b=await readJson(req), screen=state.screens.find(s=>s.id===b.screenId), playlist=state.playlists.find(p=>p.id===b.playlistId);
      if (!screen || !playlist) return json(res,404,{error:'Screen or playlist not found'});
      await mutate(()=>{screen.playlistId=playlist.id;}); return json(res,200,{ok:true});
    }
    if (req.method==='POST' && url.pathname==='/api/assets') {
      const mime=String(req.headers['x-file-mime']||'').toLowerCase();
      if (!MIME.has(mime)) return json(res,415,{error:'Unsupported media type'});
      const data=await body(req,MAX_UPLOAD); if (!data.length) return json(res,400,{error:'Empty file'});
      const file=randomUUID()+'-'+cleanName(decodeURIComponent(req.headers['x-file-name']||'asset'));
      await writeFile(path.join(MEDIA,file),data,{flag:'wx'});
      const item={id:randomUUID(),name:cleanName(req.headers['x-file-name']||'asset'),file,mime,size:data.length,createdAt:new Date().toISOString()};
      await mutate(()=>state.assets.push(item)); return json(res,201,item);
    }
    if (req.method==='DELETE' && url.pathname.startsWith('/api/screens/')) {
      const id=url.pathname.split('/').pop(); await mutate(()=>{state.screens=state.screens.filter(s=>s.id!==id);}); return json(res,200,{ok:true});
    }
    return json(res,404,{error:'Unknown API route'});
  } catch(e) { return json(res,e.status||500,{error:e.message||'Server error'}); }
});
await load();
server.listen(PORT,HOST,()=>{
  console.log('\nLigera Synergy LAN server ready');
  console.log('Admin:  http://localhost:'+PORT+'/');
  console.log('Player: http://localhost:'+PORT+'/player.html?screen=SCREEN_ID');
  console.log('Data:   '+DATA);
  console.log('Admin key: '+(ADMIN_KEY?'configured':'read from '+path.join(DATA,'admin-key.txt')+' when present'));
  for (const [name,info] of Object.entries(os.networkInterfaces())) for (const item of info||[]) if(item.family==='IPv4'&&!item.internal) console.log('LAN:    http://'+item.address+':'+PORT+'/');
});
