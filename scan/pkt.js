// pkt-line framing used by the git wire protocol: 4 hex digits of length (including the 4), then the payload.
// Special packets: 0000 = flush, 0001 = delimiter, 0002 = response-end.

const enc = new TextEncoder();

/** Encode one data packet from a string or bytes. */
export function pkt(data) {
  const body = typeof data === 'string' ? enc.encode(data) : data;
  const len = body.length + 4;
  if (len > 65520) throw new Error('pkt-line too long');
  const out = new Uint8Array(len);
  out.set(enc.encode(len.toString(16).padStart(4, '0')), 0);
  out.set(body, 4);
  return out;
}
export const FLUSH = enc.encode('0000');
export const DELIM = enc.encode('0001');

export function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/**
 * Split a buffer into packets: [{ kind: 'data'|'flush'|'delim'|'end', data? }].
 * Throws on a malformed or truncated packet.
 */
export function readPkts(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    if (i + 4 > buf.length) throw new Error('truncated pkt-line header');
    const hex = String.fromCharCode(buf[i], buf[i + 1], buf[i + 2], buf[i + 3]);
    if (!/^[0-9a-f]{4}$/.test(hex)) throw new Error(`bad pkt-line length "${hex}"`);
    const len = parseInt(hex, 16);
    if (len === 0) { out.push({ kind: 'flush' }); i += 4; continue; }
    if (len === 1) { out.push({ kind: 'delim' }); i += 4; continue; }
    if (len === 2) { out.push({ kind: 'end' }); i += 4; continue; }
    if (len < 4) throw new Error(`bad pkt-line length ${len}`);
    if (i + len > buf.length) throw new Error('truncated pkt-line');
    out.push({ kind: 'data', data: buf.subarray(i + 4, i + len) });
    i += len;
  }
  return out;
}

export const text = u8 => new TextDecoder().decode(u8).replace(/\n$/, '');
