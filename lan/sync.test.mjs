import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSnapshot } from './sync.mjs';

const local = () => ({
  version: 1,
  screens: [{ id: 'screen-1', name: 'Front', version: 2 }],
  playlists: [],
  assets: [],
  schedules: []
});

test('creates a remote record when no local record exists and baseVersion is zero', () => {
  const result = mergeSnapshot(local(), {
    protocol: 1, origin: 'cloud',
    changes: [{ collection: 'screens', baseVersion: 0, record: { id: 'screen-2', name: 'Back', version: 1 } }]
  });
  assert.equal(result.state.screens.length, 2);
  assert.equal(result.applied[0].action, 'created');
  assert.equal(result.conflicts.length, 0);
});

test('applies a fast-forward update based on the current local version', () => {
  const result = mergeSnapshot(local(), {
    protocol: 1, origin: 'cloud',
    changes: [{ collection: 'screens', baseVersion: 2, record: { id: 'screen-1', name: 'Front updated', version: 3 } }]
  });
  assert.equal(result.state.screens[0].name, 'Front updated');
  assert.equal(result.applied[0].action, 'updated');
});

test('does not overwrite a local change when the remote base is stale', () => {
  const result = mergeSnapshot(local(), {
    protocol: 1, origin: 'cloud',
    changes: [{ collection: 'screens', baseVersion: 1, record: { id: 'screen-1', name: 'Cloud edit', version: 3 } }]
  });
  assert.equal(result.state.screens[0].name, 'Front');
  assert.equal(result.conflicts[0].reason, 'concurrent-change');
});

test('rejects malformed payloads and unknown collections', () => {
  assert.throws(() => mergeSnapshot(local(), { protocol: 2, origin: 'cloud', changes: [] }), /Invalid sync payload/);
  assert.throws(() => mergeSnapshot(local(), {
    protocol: 1, origin: 'cloud',
    changes: [{ collection: 'users', baseVersion: 0, record: { id: 'x', version: 1 } }]
  }), /Invalid sync change record/);
});
