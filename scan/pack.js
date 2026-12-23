// Parser for git packfiles (version 2/3). Reads commits, trees and blobs, resolves deltas, and computes each object's
// SHA-1. Pure Node (zlib + crypto), no dependencies.
import { inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const TYPES = { 1: 'commit', 2: 'tree', 3: 'blob', 4: 'tag' };

function sha1(type, data) {
  const h = createHash('sha1');
  h.update(`${type} ${data.length}\0`);
  h.update(data);
  return h.digest('hex');
}

/** Apply a git delta to `base`. */
export class PackTooLarge extends Error {
  constructor(max) { super(`more than ${Math.round(max / 1e6)} MB of objects once unpacked`); this.name = 'PackTooLarge'; this.code = 'too_large'; }
}

/** max: the largest result allowed, checked before it is allocated: a few bytes of delta can ask for gigabytes. */
export function applyDelta(base, delta, max = Infinity) {
  let p = 0;
  const varint = () => { let r = 0; let s = 0; let b; do { b = delta[p++]; r += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return r; };
  const baseSize = varint();
  const outSize = varint();
  if (baseSize !== base.length) throw new Error(`delta base size ${baseSize} != ${base.length}`);
  if (outSize > max) throw new PackTooLarge(max);
  const out = Buffer.allocUnsafe(outSize);
  let o = 0;
  while (p < delta.length) {
    const op = delta[p++];
    if (op & 0x80) {
      let off = 0; let size = 0;
      if (op & 0x01) off = delta[p++];
      if (op & 0x02) off |= delta[p++] << 8;
      if (op & 0x04) off |= delta[p++] << 16;
      if (op & 0x08) off += delta[p++] * 0x1000000;
      if (op & 0x10) size = delta[p++];
      if (op & 0x20) size |= delta[p++] << 8;
      if (op & 0x40) size |= delta[p++] << 16;
      if (size === 0) size = 0x10000;
      if (off + size > base.length || o + size > outSize) throw new Error('delta copy out of range');
      base.copy(out, o, off, off + size);
      o += size;
    } else if (op) {
      if (p + op > delta.length || o + op > outSize) throw new Error('delta insert out of range');
      delta.copy(out, o, p, p + op);
      p += op; o += op;
    } else throw new Error('delta opcode 0');
  }
  if (o !== outSize) throw new Error('delta result size mismatch');
  return out;
}

/**
 * Parse a pack.
 *  keep(type) -> false skips storing that object type in the result (it is still hashed and usable as a delta base).
 *  allowPartial: a pack cut short (aborted stream) yields every complete object before the cut; the trailer is not checked.
 *  maxBytes: the most all objects may take once unpacked; a small compressed pack can hold far more than fits in memory.
 * Returns { objects: Map<sha, { type, data: Buffer }>, count, total, partial }.
 */
export function parsePack(input, { allowPartial = false, keep = () => true, maxBytes = 1.2e9 } = {}) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input.buffer, input.byteOffset, input.length);
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'PACK') throw new Error('not a packfile');
  const version = buf.readUInt32BE(4);
  if (version !== 2 && version !== 3) throw new Error(`unsupported pack version ${version}`);
  const total = buf.readUInt32BE(8);
  const objects = new Map();
  const byOffset = new Map(); // offset -> { type, data }: every resolved object (delta bases)
  const bySha = new Map(); // sha -> { type, data }: bases for ref-deltas
  const pending = []; // deltas whose base has not been resolved yet: { start, baseOffset | baseSha, delta }
  let pos = 12;
  let partial = false;
  let seen = 0;
  let deltas = 0;

  let unpacked = 0;
  const store = (offset, type, data) => {
    unpacked += data.length;
    const sha = sha1(type, data);
    const o = { type, data };
    byOffset.set(offset, o);
    bySha.set(sha, o);
    if (keep(type)) objects.set(sha, o);
  };

  try {
    for (; seen < total; seen++) {
      const start = pos;
      let b = buf[pos++];
      if (b === undefined) throw new Error('eof');
      const typeNum = (b >> 4) & 7;
      let size = b & 15; let shift = 4;
      while (b & 0x80) { b = buf[pos++]; size += (b & 0x7f) * 2 ** shift; shift += 7; }
      let baseOffset = null; let baseSha = null;
      if (typeNum === 6) {
        let c = buf[pos++]; let off = c & 0x7f;
        while (c & 0x80) { c = buf[pos++]; off = ((off + 1) * 128) + (c & 0x7f); }
        baseOffset = start - off;
      } else if (typeNum === 7) { baseSha = buf.toString('hex', pos, pos + 20); pos += 20; }
      if (pos >= buf.length) throw new Error('eof');
      // chunkSize = the object's size: with the default 16 KB every small object would keep a whole chunk alive.
      if (size > maxBytes - unpacked) throw new PackTooLarge(maxBytes);
      const r = inflateSync(buf.subarray(pos), { info: true, chunkSize: Math.max(64, size + 16), maxOutputLength: Math.max(1, size) });
      // Copy out of the chunk so memory is the objects' own size, not zlib's buffers.
      const data = Buffer.from(r.buffer);
      if (data.length !== size) throw new Error(`object size mismatch at ${start}: ${data.length} != ${size}`);
      pos += r.engine.bytesWritten;
      if (TYPES[typeNum]) store(start, TYPES[typeNum], data);
      else if (typeNum === 6 || typeNum === 7) {
        deltas++;
        const base = typeNum === 6 ? byOffset.get(baseOffset) : bySha.get(baseSha);
        if (base) store(start, base.type, applyDelta(base.data, data, maxBytes - unpacked));
        else pending.push({ start, baseOffset, baseSha, delta: data });
      } else throw new Error(`unknown object type ${typeNum}`);
    }
  } catch (e) {
    if (!allowPartial) throw e;
    partial = true;
  }

  // Deltas whose base appears later in the pack, or is itself a delta resolved afterwards.
  let progress = true;
  while (progress && pending.length) {
    progress = false;
    for (let i = pending.length - 1; i >= 0; i--) {
      const d = pending[i];
      const base = d.baseSha ? bySha.get(d.baseSha) : byOffset.get(d.baseOffset);
      if (!base) continue;
      try { store(d.start, base.type, applyDelta(base.data, d.delta, maxBytes - unpacked)); } catch (e) {
        if (!(e instanceof PackTooLarge) || !allowPartial) throw e;
        partial = true; progress = false; pending.length = 0;
        break;
      }
      pending.splice(i, 1);
      progress = true;
    }
  }
  if (!partial && pending.length) throw new Error(`${pending.length} delta(s) with a missing base`);
  if (!partial) {
    if (buf.length < pos + 20) throw new Error('missing pack trailer');
    const want = createHash('sha1').update(buf.subarray(0, pos)).digest('hex');
    if (want !== buf.toString('hex', pos, pos + 20)) throw new Error('pack checksum mismatch');
  }
  return { objects, count: seen, total, partial, deltas };
}
