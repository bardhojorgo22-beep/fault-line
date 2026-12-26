// Text and packs made to hang or fill the server. Each of these took seconds to minutes before the patterns were bounded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { jsSpecifiers, pySpecifiers, goSpecifiers, rustSpecifiers, javaSpecifiers, cSpecifiers, rubySpecifiers, resolveDeps } from '../imports.js';
import { parseMailmap } from '../identity.js';
import { looksLikeEmail } from '../classify.js';
import { parsePack, applyDelta, PackTooLarge } from '../pack.js';
import { parseRepo } from '../repo-url.js';
import { makeScrubber } from '../../api/_lib/agent/scrub.js';
import { makeGuard } from '../../api/_lib/agent/guard.js';

const fill = (unit, bytes = 200_000) => unit.repeat(Math.ceil(bytes / unit.length));
const HOSTILE = ['\n', ' ', '\n ', '}\n', '/* ', '/*', 'import ', 'import {\n', 'import(\n', 'from .', 'from ' + '.'.repeat(400), 'export * ', '"'.repeat(3) + "x", 'require(', 'thanks ', 'a', 'a.', '@a.', 'x <', 'mod ', '#include ', 'use crate::',
  // for the reader of JavaScript strings, comments and regular expressions: openers that are never closed
  '`', '${', '`${', "\\'", '\\"', "'\\", '/[', '=/', '=/[\n', '//', 'a /', '     /', '{', '}', '""" \n', '<script', '<script>'];

test('every pattern that reads repository text stays quick on text made to make it backtrack', () => {
  const scrub = makeScrubber([]);
  const readers = { jsSpecifiers, pySpecifiers, goSpecifiers, rustSpecifiers, javaSpecifiers, cSpecifiers, rubySpecifiers, parseMailmap, looksLikeEmail, scrub };
  for (const unit of HOSTILE) {
    for (const text of [fill(unit), `thanks${' '.repeat(100_000)}`, `import${' '.repeat(100_000)}`, `from ${'.'.repeat(100_000)}`]) {
      for (const [name, read] of Object.entries(readers)) {
        const t0 = Date.now();
        read(text);
        assert.ok(Date.now() - t0 < 1500, `${name} took ${Date.now() - t0} ms on ${JSON.stringify(unit)}`);
      }
    }
  }
});

test('a history of 20,000 names is looked up quickly, also when its names are made to be slow', () => {
  const people = Array.from({ length: 20_000 }, (_, i) => ({ label: `Contributor ${i + 1}`, names: [`Person Quillfeather${i}`, `王小虎${i}`], handles: [`handle-${i}`, `${'a-'.repeat(40)}${i}`] }));
  const t0 = Date.now();
  const scrub = makeScrubber([...people, { label: 'Contributor 0', names: [`${'a '.repeat(22)}b`, `${'王'.repeat(22)}虎`] }]); // too many names for one pattern
  assert.equal(scrub('by Person Quillfeather777 or handle-19999'), 'by Contributor 778 or Contributor 20000');
  assert.ok(Date.now() - t0 < 5000, `building took ${Date.now() - t0} ms`);
  for (const unit of ['a ', 'a-', '王', 'Person ', 'Person\n// ', 'aB', 'if (x) return foo_bar(y);\n']) {
    const t = Date.now();
    scrub(unit.repeat(400_000 / Buffer.byteLength(unit)));
    assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms on ${JSON.stringify(unit)}`);
  }
});

test('thousands of go.mod or package.json files of one name do not stall the imports', () => {
  const files = [{ p: 'x/a.go', l: 'Go' }, { p: 'x/a.js', l: 'JavaScript' }, { p: 'x/a.vue', l: 'Vue' }];
  const contents = new Map([
    ['x/a.go', `package a\nimport (\n${'"m/p"\n'.repeat(1600)})\n`],
    ['x/a.js', Array.from({ length: 5000 }, (_, i) => `import 'lib/${i}'\n`).join('')],
    ['x/a.vue', '<script'.repeat(30_000)],
  ]);
  const extras = new Map();
  for (let i = 0; i < 400; i++) { extras.set(`d${i}/go.mod`, 'module m\n'); extras.set(`d${i}/package.json`, '{"name":"lib"}'); }
  const t0 = Date.now();
  assert.deepEqual(resolveDeps(files, contents, extras).deps, []);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
});

test('imports are still read', () => {
  const js = "import a from './a'\nimport { b,\n  c } from \"./b\";\nimport './side'\nexport * from './all'\nexport type { T } from './t'\nconst x = require( './r' ); await import('./d')\n} from './tail'\n/* import n from './no' */";
  assert.deepEqual(jsSpecifiers(js).sort(), ['./a', './all', './b', './d', './r', './side', './t', './tail']);
  assert.deepEqual(pySpecifiers('from ..a.b import (c,\n  d)\nimport os, sys\n').map(x => `${x.dots}:${x.module}`), ['2:a.b', '0:os', '0:sys']);
  assert.deepEqual(goSpecifiers('import (\n  "a/b"\n  x "c"\n)\nimport "d"\n'), ['a/b', 'c', 'd']);
  assert.deepEqual(rustSpecifiers('pub(crate) mod a;\n  mod b;\n').mods, ['a', 'b']);
  assert.deepEqual(javaSpecifiers('  import static a.B.c;\r\nimport d.E;\n'), ['a.B.c', 'd.E']);
  assert.deepEqual(cSpecifiers('  # include "x.h"\n#include <y.h>\n'), ['x.h']);
});

const pack = objects => {
  const head = Buffer.alloc(12); head.write('PACK'); head.writeUInt32BE(2, 4); head.writeUInt32BE(objects.length, 8);
  const entry = data => {
    const bytes = []; let size = data.length; let b = (3 << 4) | (size & 15); size = Math.floor(size / 16);
    while (size) { bytes.push(b | 0x80); b = size & 0x7f; size = Math.floor(size / 128); }
    return Buffer.concat([Buffer.from([...bytes, b]), deflateSync(data)]);
  };
  const body = Buffer.concat([head, ...objects.map(entry)]);
  return Buffer.concat([body, createHash('sha1').update(body).digest()]);
};

test('a small pack cannot unpack into more than the ceiling', () => {
  const three = pack([Buffer.alloc(1_000_000), Buffer.alloc(1_000_000, 1), Buffer.alloc(1_000_000, 2)]);
  assert.throws(() => parsePack(three, { maxBytes: 2_500_000 }), PackTooLarge);
  const part = parsePack(three, { maxBytes: 2_500_000, allowPartial: true });
  assert.equal(part.objects.size, 2);
  assert.equal(part.partial, true);
  assert.equal(parsePack(three).objects.size, 3);
  assert.throws(() => applyDelta(Buffer.alloc(1), Buffer.from([1, 0x80, 0x80, 0x80, 0x80, 0x04]), 1000), PackTooLarge);
});

test('an object in place of a repository name is refused, not thrown on', () => {
  for (const input of [{ toString: 1 }, [], 5, null, undefined]) assert.equal(parseRepo(input), null);
});

test('one visitor cannot take the whole day, and a run that asked no model is given back to it', () => {
  const guard = makeGuard({ perHour: 100, perDay: 3, perVisitorDay: 2, difficulty: 0 });
  const now = Date.UTC(2026, 11, 23);
  const run = async who => {
    const { makeTicket } = await import('../../api/_lib/agent/guard.js');
    return guard.admit({ secret: 's', who, ticket: makeTicket('s', who, now), solution: '1', now });
  };
  return (async () => {
    assert.equal(await run('a'), null); guard.done();
    assert.equal(await run('a'), null); guard.done();
    assert.equal((await run('a')).code, 'visitor');
    assert.equal(await run('b'), null); guard.done({ refund: true });
    assert.equal(await run('c'), null); guard.done();
    assert.equal((await run('d')).code, 'daily');
  })();
});
