import * as blob from '@vercel/blob';
import { records } from './record-store.js';
import { recordUsage } from './usage.js';
export {
  BlobError,
  BlobNotFoundError,
  BlobPreconditionFailedError,
  issueSignedToken,
  presignUrl,
} from '@vercel/blob';
const media = (path) =>
  typeof path === 'string' &&
  (path.startsWith('media/') || /^https:\/\/[^/]+\.blob\.vercel-storage\.com\/media\//.test(path));
async function call(method, path, ...args) {
  if (!media(path)) return records[method](path, ...args);
  await recordUsage(['get', 'head'].includes(method) ? 'blob.simple' : 'blob.advanced');
  return blob[method](path, ...args);
}
export const get = (...args) => call('get', ...args);
export const head = (...args) => call('head', ...args);
export const put = (...args) => call('put', ...args);
export async function list(options = {}) {
  if (!media(options.prefix)) return records.list(options);
  await recordUsage('blob.advanced');
  return blob.list(options);
}
export async function del(paths, options = {}) {
  const all = Array.isArray(paths) ? paths : [paths];
  const files = all.filter(media),
    data = all.filter((p) => !media(p));
  if (data.length) await records.del(data, options);
  if (files.length) {
    await recordUsage('blob.advanced');
    await blob.del(files, options);
  }
}
