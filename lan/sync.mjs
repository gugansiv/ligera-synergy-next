/**
 * Conflict-safe snapshot merge for the LAN runtime.
 * A remote update is applied only when it is based on the exact local version.
 * Divergent edits are returned as conflicts and never overwrite local state.
 */
export const COLLECTIONS = ['screens', 'playlists', 'assets', 'schedules'];

const stable = value => {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  return JSON.stringify(value);
};

export function mergeSnapshot(localState, incoming, localOrigin = 'lan') {
  if (!incoming || incoming.protocol !== 1 || !Array.isArray(incoming.changes)) {
    throw Object.assign(new Error('Invalid sync payload'), { status: 400 });
  }
  if (typeof incoming.origin !== 'string' || incoming.origin.length < 1 || incoming.origin.length > 120) {
    throw Object.assign(new Error('A valid sync origin is required'), { status: 400 });
  }

  const next = structuredClone(localState);
  const applied = [], unchanged = [], conflicts = [];
  for (const change of incoming.changes) {
    const { collection, record, baseVersion } = change || {};
    if (!COLLECTIONS.includes(collection) || !record || typeof record.id !== 'string' ||
        !Number.isSafeInteger(record.version) || record.version < 1 ||
        !(baseVersion === 0 || (Number.isSafeInteger(baseVersion) && baseVersion >= 1))) {
      throw Object.assign(new Error('Invalid sync change record'), { status: 400 });
    }
    const list = next[collection];
    const index = list.findIndex(item => item.id === record.id);
    if (index < 0) {
      if (baseVersion !== 0) {
        conflicts.push({ collection, id: record.id, reason: 'missing-local-base', remote: record });
      } else {
        list.push({ ...record, originId: record.originId || incoming.origin });
        applied.push({ collection, id: record.id, action: 'created' });
      }
      continue;
    }

    const current = list[index];
    const currentVersion = Number.isSafeInteger(current.version) ? current.version : 1;
    if (record.version === currentVersion && stable(record) === stable(current)) {
      unchanged.push({ collection, id: record.id });
      continue;
    }
    if (baseVersion === currentVersion && record.version > currentVersion) {
      list[index] = { ...record, originId: record.originId || incoming.origin };
      applied.push({ collection, id: record.id, action: 'updated' });
      continue;
    }
    conflicts.push({
      collection, id: record.id, reason: 'concurrent-change',
      local: current, remote: record, localVersion: currentVersion, remoteBaseVersion: baseVersion
    });
  }
  next.sync = {
    ...(next.sync || {}),
    lastInboundOrigin: incoming.origin,
    lastInboundAt: new Date().toISOString(),
    lastInboundApplied: applied.length
  };
  return { state: next, applied, unchanged, conflicts };
}

export function createSnapshot(state, origin) {
  if (typeof origin !== 'string' || !origin.trim()) throw new Error('Sync origin is required');
  return {
    protocol: 1,
    origin,
    createdAt: new Date().toISOString(),
    changes: COLLECTIONS.flatMap(collection =>
      (state[collection] || []).map(record => ({
        collection,
        baseVersion: Number.isSafeInteger(record.version) ? record.version : 1,
        record: { ...record, version: Number.isSafeInteger(record.version) ? record.version : 1 }
      }))
    )
  };
}
