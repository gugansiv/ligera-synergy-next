import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { records } from './record-store.js';
import { admin } from './auth.js';
import { fail } from './model.js';

const prefix = 'infrastructure/gateways/';
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const tokenPattern = /^[a-f0-9]{64}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const checks = ['node','npm','git','caddy','wireguard','restic','vercel','gateway','proxy','tunnel','powerGuard','storage','backup'];
const values = new Set(['healthy','failed','missing','not-configured','unknown']);
const num = (value, max = Number.MAX_SAFE_INTEGER) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value) : null;
const clean = (value, max = 80) => typeof value === 'string' ? value.trim().slice(0,max) : '';
export function gatewayStatus(lastSeen, now = Date.now()) {
  if (!lastSeen) return 'Unpaired';
  const age = Math.max(0,now-Date.parse(lastSeen));
  if (!Number.isFinite(age)) return 'Unknown';
  return age <= 120000 ? 'Online' : age <= 300000 ? 'Warning' : 'Offline';
}
export function sanitizeHeartbeat(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('Expected a heartbeat.');
  const total = num(body.diskTotal), free = num(body.diskFree), memory = num(body.memoryTotal), available = num(body.memoryFree);
  return {
    hostname: clean(body.hostname), version: clean(body.version,24),
    uptimeSeconds: num(body.uptimeSeconds), cpuPercent: num(body.cpuPercent,100),
    memoryTotal: memory, memoryFree: memory !== null && available !== null && available <= memory ? available : null,
    diskTotal: total, diskFree: total !== null && free !== null && free <= total ? free : null,
    checks: Object.fromEntries(checks.map(key => [key,values.has(body.checks?.[key]) ? body.checks[key] : 'unknown'])),
  };
}
const publicRecord = (r, now) => {
  const {tokenHash, ...safe} = r;
  return {...safe,status:gatewayStatus(r.lastSeen,now)};
};
async function read(store,id) {
  if (typeof id !== 'string' || !idPattern.test(id)) fail('Invalid gateway ID.',400);
  const value = await store.get(prefix+id);
  if (!value) fail('Gateway not found.',404);
  return {data:JSON.parse(value.stream),etag:value.blob.etag};
}
export async function infrastructure(req, store = records, now = Date.now()) {
  if (admin(req) !== 'admin') fail('Platform administrator access required.',403);
  if (req.method === 'GET') {
    const list = await store.list({prefix,limit:100});
    const items = [];
    for (const entry of list.blobs) {
      const value = await store.get(entry.pathname);
      if (value) items.push(publicRecord(JSON.parse(value.stream),now));
    }
    return {gateways:items,checkedAt:new Date(now).toISOString(),truncated:list.hasMore};
  }
  const b = req.body;
  if (b.action === 'register') {
    const name = clean(b.name);
    if (!name) fail('Enter a gateway name.');
    const existing = await store.list({prefix,limit:100});
    if (existing.blobs.length >= 100 || existing.hasMore) fail('Gateway limit reached.',409);
    const id = randomUUID(), token = randomBytes(32).toString('hex');
    const record = {id,name,tokenHash:digest(token),createdAt:new Date(now).toISOString(),lastSeen:null,metrics:null};
    await store.put(prefix+id,JSON.stringify(record));
    return {gateway:publicRecord(record,now),token};
  }
  if (b.action === 'revoke') {
    const current = await read(store,b.id);
    await store.del(prefix+b.id,{ifMatch:current.etag});
    return {revoked:true};
  }
  fail('Unknown infrastructure action.');
}
export async function heartbeat(req, store = records, now = Date.now()) {
  const id = req.headers['x-gateway-id'], token = req.headers['x-gateway-token'];
  if (typeof id !== 'string' || !idPattern.test(id) || typeof token !== 'string' || !tokenPattern.test(token))
    fail('Gateway authentication required.',401);
  const raw = await store.get(prefix+id);
  if (!raw) fail('Invalid gateway credential.',401);
  const current = JSON.parse(raw.stream);
  if (!tokenPattern.test(current.tokenHash) || !timingSafeEqual(Buffer.from(current.tokenHash,'hex'),Buffer.from(digest(token),'hex')))
    fail('Invalid gateway credential.',401);
  if (current.lastSeen && now-Date.parse(current.lastSeen)<20000) return {accepted:true,intervalSeconds:60};
  const updated = {...current,lastSeen:new Date(now).toISOString(),metrics:sanitizeHeartbeat(req.body)};
  // CAS prevents stale heartbeats from recreating a revoked gateway.
  try { await store.put(prefix+id,JSON.stringify(updated),{ifMatch:raw.blob.etag}); }
  catch(e) { if (/precondition/i.test(e.name+' '+e.message)) fail('Gateway changed. Retry.',409); throw e; }
  return {accepted:true,intervalSeconds:60};
}
