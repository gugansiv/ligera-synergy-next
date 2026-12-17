import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createRecordStore } from '../lib/record-store.js';
import { createWorkspaceCache } from '../lib/workspace-cache.js';
import { classify, usageSummary } from '../lib/usage.js';
import { BlobPreconditionFailedError } from '@vercel/blob';
test('Postgres records, cache invalidation, expiry and usage', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const sql = await readFile(new URL('../db/001-core.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const run = (sql, args) => db.query(sql, args);
  const s = createRecordStore(run);
  let reads = 0;
  const read = createWorkspaceCache({
    ...s,
    get: (p) => {
      reads++;
      return s.get(p);
    },
  });
  assert.equal(await read('a'), null);
  const first = await s.put('a', '{"live":true}');
  await assert.rejects(s.put('a', '{}'), BlobPreconditionFailedError);
  (await read('a')).data.live = false;
  assert.equal((await read('a')).data.live, true);
  assert.equal(reads, 1);
  await s.put('a', '{"live":false}', { ifMatch: first.etag });
  assert.equal((await read('a')).data.live, false);
  await assert.rejects(s.put('a', '{}', { ifMatch: first.etag }), BlobPreconditionFailedError);
  await s.put('b', '{}', { ttlDays: 1 });
  const page = await s.list({ limit: 1 });
  assert.equal((await s.list({ cursor: page.cursor })).blobs[0].pathname, 'b');
  await db.exec("UPDATE signage_records SET expires_at=now() WHERE pathname='b'");
  assert.equal(await s.get('b'), null);
  await s.prune();
  await s.del('a');
  assert.equal(await read('a'), null);
  assert.deepEqual(
    [69, 70, 84, 85, 94, 95].map((u) => classify(u, 100).level),
    ['normal', 'warning', 'warning', 'high', 'high', 'critical']
  );
  await db.exec("INSERT INTO signage_usage VALUES(now(),'blob.simple',20)");
  assert.equal((await usageSummary(run)).allowances[0].used, 20);
});
