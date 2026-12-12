// Compact storage values. Forge bills app-storage reads by the bytes returned, so large values (the saved scan and
// the scan's working chunks) are stored gzip-compressed as "z1:<base64>". Values written before this existed are
// plain JSON and are still read as they are.
import { gzipSync, gunzipSync } from 'node:zlib';

const TAG = 'z1:';
export const pack = value => TAG + gzipSync(Buffer.from(JSON.stringify(value))).toString('base64');
export const isPacked = s => typeof s === 'string' && s.startsWith(TAG);
export const unpack = s => (isPacked(s) ? JSON.parse(gunzipSync(Buffer.from(s.slice(TAG.length), 'base64')).toString()) : s);
