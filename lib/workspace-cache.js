import { head, get } from './storage.js';
import { BlobNotFoundError } from '@vercel/blob';
export function createWorkspaceCache(store = { head, get }, max = 64) {
  const entries = new Map();
  return async (path) => {
    let metadata;
    try {
      metadata = await store.head(path);
    } catch (e) {
      if (e instanceof BlobNotFoundError) {
        entries.delete(path);
        return null;
      }
      throw e;
    }
    let hit = entries.get(path);
    if (hit?.etag === metadata.etag) {
      entries.delete(path);
      entries.set(path, hit);
      return structuredClone(hit);
    }
    const file = await store.get(path);
    if (!file) {
      entries.delete(path);
      return null;
    }
    hit = { data: await new Response(file.stream).json(), etag: file.blob.etag };
    entries.set(path, hit);
    while (entries.size > max) entries.delete(entries.keys().next().value);
    return structuredClone(hit);
  };
}
export const cachedWorkspace = createWorkspaceCache();
