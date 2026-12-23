// What one repository may make the scanner hold in memory. A pack of a few kilobytes can stand for gigabytes, so each
// repository here is made up in the test and served the way GitHub answers. Nothing is fetched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parsePack, PackTooLarge, PACK_LIMITS } from '../pack.js';
import { fetchHistory, fetchBlobs } from '../gitclient.js';
import { analyzeRepo } from '../analyze.js';
import { makeTreeReader, TREE_LIMITS } from '../history.js';
import { pkt, FLUSH, concat } from '../pkt.js';

const TYPE = { commit: 1, tree: 2, blob: 3, ref: 7 };
const REF = { owner: 'o', repo: 'r' };
const idOf = (type, data) => createHash('sha1').update(`${type} ${data.length}\0`).update(data).digest('hex');

/** One pack entry. says: the size its header claims, when that is not the truth. base: of a delta by id. */
function packed({ type, data, base, says = data.length }) {
  const bytes = []; let size = says; let b = (TYPE[type] << 4) | (size % 16); size = Math.floor(size / 16);
  while (size) { bytes.push(b | 0x80); b = size % 128; size = Math.floor(size / 128); }
  return Buffer.concat([Buffer.from([...bytes, b]), ...(base ? [Buffer.from(base, 'hex')] : []), deflateSync(data)]);
}

/** count: how many objects the pack's header claims. */
function packOf(entries, count = entries.length) {
  const head = Buffer.alloc(12); head.write('PACK'); head.writeUInt32BE(2, 4); head.writeUInt32BE(count, 8);
  const body = Buffer.concat([head, ...entries.map(packed)]);
  return Buffer.concat([body, createHash('sha1').update(body).digest()]);
}

const answer = pack => new Response(concat([
  pkt('packfile\n'),
  ...Array.from({ length: Math.ceil(pack.length / 60000) }, (_, i) => pkt(Buffer.concat([Buffer.from([1]), pack.subarray(i * 60000, (i + 1) * 60000)]))),
  FLUSH,
]));

function repository() {
  const history = []; const files = new Map();
  const add = (type, data) => { history.push({ type, data }); return idOf(type, data); };
  let head;
  return {
    file(content) { const data = Buffer.from(content); const sha = idOf('blob', data); files.set(sha, data); return sha; },
    /** entries: [name, id, mode] */
    tree: entries => add('tree', Buffer.concat(entries.map(([name, sha, mode = '100644']) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(sha, 'hex')])))),
    commit(tree, { name = 'Ada Synthetic', email = 'ada@example.com', message = 'change' } = {}) {
      const parent = head ? `parent ${head}\n` : '';
      const ts = 1_700_000_000 + history.length;
      head = add('commit', Buffer.from(`tree ${tree}\n${parent}author ${name} <${email}> ${ts} +0000\ncommitter x <x@example.com> ${ts} +0000\n\n${message}\n`));
      return head;
    },
    get head() { return head; },
    fetch: async (url, init) => {
      const asked = Buffer.from(init.body).toString('latin1');
      if (asked.includes('command=ls-refs')) return new Response(concat([pkt(`${head} HEAD symref-target:refs/heads/main\n`), FLUSH]));
      if (asked.includes('filter blob:none')) return answer(packOf(history));
      return answer(packOf([...files].filter(([sha]) => asked.includes(`want ${sha}`)).map(([, data]) => ({ type: 'blob', data }))));
    },
  };
}

async function withLimits(limits, lower, run) {
  const before = { ...limits };
  Object.assign(limits, lower);
  try { return await run(); } finally { Object.assign(limits, before); }
}

const scan = (repo, options) => analyzeRepo(REF, { fetchImpl: repo.fetch, imports: false, ...options });
const F = idOf('blob', Buffer.from('f'));

test('a history that unpacks past the ceiling is refused, and the visitor is told that is why', async () => {
  const repo = repository();
  const tree = repo.tree([['a.js', F]]);
  for (let i = 0; i < 3; i++) repo.commit(tree, { message: String(i).repeat(1_000_000) });
  assert.equal((await scan(repo)).window.commits, 3);
  await withLimits(PACK_LIMITS, { unpacked: 2_500_000 }, () => assert.rejects(scan(repo), { code: 'too_large', message: /larger than the live scan allows once unpacked/ }));
  // Too much to download is still said in its own words.
  await assert.rejects(scan(repo, { maxBytes: 10 }), { code: 'too_large', message: /history is larger than the live scan allows \(/ });
});

test('the ceiling a scan uses is well inside the function’s memory, not only the test’s', async () => {
  // A few bytes whose header claims 700 MB. Nothing that size is ever set aside.
  const claim = packOf([{ type: 'commit', data: Buffer.from('x'), says: 700e6 }]);
  await assert.rejects(fetchHistory(REF, F, { fetchImpl: async () => answer(claim) }), { code: 'too_large', unpacked: true });
});

test('delta instructions count too, so those waiting for their base cannot pile up', () => {
  const waiting = packOf([0, 1, 2].map(i => ({ type: 'ref', base: '1'.repeat(40), data: Buffer.alloc(1_000_000, i) })));
  assert.throws(() => parsePack(waiting, { maxBytes: 2_500_000 }), PackTooLarge);
});

test('a pack of millions of tiny objects is refused before any of them is read', () => {
  const tiny = i => ({ type: 'commit', data: Buffer.from(`${i}`) });
  assert.throws(() => parsePack(packOf([tiny(0)], 1_100_000)), PackTooLarge);
  const three = packOf([0, 1, 2].map(tiny));
  assert.throws(() => parsePack(three, { maxObjects: 2 }), PackTooLarge);
  const part = parsePack(three, { maxObjects: 2, allowPartial: true });
  assert.deepEqual([part.objects.size, part.partial], [2, true]);
});

test('no one tree or commit may be huge, whole or made by a delta', async () => {
  const claim = packOf([{ type: 'tree', data: Buffer.from('x'), says: 17e6 }]);
  await assert.rejects(fetchHistory(REF, F, { fetchImpl: async () => answer(claim) }), { code: 'too_large', unpacked: true });
  const base = Buffer.alloc(600, 1);
  const twice = Buffer.from([0xd8, 0x04, 0xb0, 0x09, 0xb0, 0x58, 0x02, 0xb0, 0x58, 0x02]); // 600 bytes in, copied twice
  const grown = packOf([{ type: 'blob', data: base }, { type: 'ref', base: idOf('blob', base), data: twice }]);
  assert.equal(parsePack(grown).count, 2);
  assert.throws(() => parsePack(grown, { maxObject: 1000 }), PackTooLarge);
});

test('a few commits that stand for more changes than can be kept are refused', async () => {
  // The same two folders, turn and turn about: every commit changes every file, and only its own few bytes are new.
  const turns = repository();
  const two = [0, 1].map(v => turns.tree(Array.from({ length: 50 }, (_, i) => [`f${i}.js`, idOf('blob', Buffer.from(`${v} ${i}`))])));
  for (let i = 0; i < 40; i++) turns.commit(two[i % 2]);
  assert.equal((await scan(turns)).window.commits, 40);
  // Folders that share their contents, in one commit long gone from the newest: the newest lists one file.
  const gone = repository();
  let many = gone.tree(Array.from({ length: 10 }, (_, i) => [`f${i}.js`, F]));
  for (let d = 0; d < 3; d++) many = gone.tree(Array.from({ length: 10 }, (_, i) => [`d${i}`, many, '40000']));
  const one = gone.tree([['a.js', F]]);
  gone.commit(one); gone.commit(many); gone.commit(one);

  for (const [repo, changes] of [[turns, 1000], [gone, 5000]]) {
    await withLimits(TREE_LIMITS, { changes }, () => assert.rejects(scan(repo), { code: 'too_large', message: /more changes in its history/ }));
  }
});

test('the pairs of files that change together are kept within a ceiling', async () => {
  const repo = repository();
  for (let c = 0; c < 3; c++) repo.commit(repo.tree(Array.from({ length: 10 }, (_, i) => [`f${i}.js`, idOf('blob', Buffer.from(`${c} ${i}`))])));
  assert.equal((await scan(repo)).window.commits, 3); // 45 pairs
  await withLimits(TREE_LIMITS, { pairs: 44 }, () => assert.rejects(scan(repo), { code: 'too_large', message: /more changes in its history/ }));
});

test('parsed trees past the ceiling are dropped, and parsed again when asked for', () => {
  const repo = repository();
  const objects = new Map();
  const ids = Array.from({ length: 20 }, (_, t) => {
    const data = Buffer.concat([Buffer.from(`100644 f${t}\0`), Buffer.from(F, 'hex')]); // about 30 bytes
    objects.set(idOf('tree', data), { type: 'tree', data });
    return idOf('tree', data);
  });
  return withLimits(TREE_LIMITS, { cached: 200 }, () => {
    const read = makeTreeReader(objects);
    const first = read(ids[0]);
    assert.equal(read(ids[0]), first); // kept while it is among the newest
    for (const id of ids.slice(1)) read(id);
    assert.notEqual(read(ids[0]), first);
    assert.deepEqual(read(ids[0]), first);
    assert.equal(read(repo.tree([])), null); // and a tree that is not there is still not there
  });
});

test('a .mailmap too large to be a real one is not read', async () => {
  const made = padding => {
    const repo = repository();
    const mailmap = repo.file(`${padding}Ada Synthetic <ada@example.com> <other@example.com>\n`);
    repo.commit(repo.tree([['.mailmap', mailmap], ['a.js', F]]));
    repo.commit(repo.tree([['.mailmap', mailmap], ['a.js', idOf('blob', Buffer.from('g'))]]), { name: 'Bo', email: 'other@example.com' });
    return repo;
  };
  assert.equal((await scan(made(''))).people.length, 1); // one person, as the file says
  assert.equal((await scan(made('#\n'.repeat(600_000)))).people.length, 2);
});

test('the files read whole stop unpacking at their own ceiling', async () => {
  const repo = repository();
  const ids = [repo.file('a'.repeat(1000)), repo.file('b'.repeat(1000))];
  const { blobs, truncated } = await fetchBlobs(REF, ids, { fetchImpl: repo.fetch, maxUnpacked: 1500 });
  assert.deepEqual([blobs.size, truncated], [1, true]);
});
