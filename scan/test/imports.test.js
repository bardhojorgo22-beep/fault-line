// Import links, one tiny invented tree per language. Missing links are acceptable; wrong ones are not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDeps } from '../imports.js';

const LANG = { js: 'JavaScript', ts: 'TypeScript', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', c: 'C', h: 'C', rb: 'Ruby' };
function links(sources, extras = {}) {
  const files = Object.keys(sources).map(p => ({ p, l: LANG[p.split('.').pop()], w: 1 }));
  const { deps } = resolveDeps(files, new Map(Object.entries(sources)), new Map(Object.entries(extras)));
  return deps.map(([a, b]) => `${files[a].p} -> ${files[b].p}`);
}

test('JavaScript and TypeScript: relative paths, .js written for .ts, workspace package names; comments ignored', () => {
  assert.deepEqual(links({
    'app/main.ts': "import { a } from './a.js';\nimport u from 'util-pkg';\n// import no from './b';\n",
    'app/a.ts': 'export const a = 1;',
    'app/b.ts': '',
    'packages/util/src/index.ts': '',
  }, { 'packages/util/package.json': '{"name":"util-pkg"}' }), ['app/main.ts -> app/a.ts', 'app/main.ts -> packages/util/src/index.ts']);
});

test('Python: relative and absolute imports; an ambiguous module name links to nothing', () => {
  // Links come out in the order of the files given.
  assert.deepEqual(links({
    'src/pkg/app.py': 'from . import helpers\nfrom pkg.core import thing\nimport utils\n',
    'src/pkg/helpers.py': '',
    'src/pkg/core.py': '',
    'a/utils.py': '',
    'b/utils.py': '',
  }), ['src/pkg/app.py -> src/pkg/helpers.py', 'src/pkg/app.py -> src/pkg/core.py']);
});

test('Go, Rust, Java, C and Ruby resolve inside the repository only', () => {
  assert.deepEqual(links({ 'cmd/main.go': 'package main\nimport (\n "fmt"\n "example.test/m/store"\n)\n', 'store/store.go': 'package store' }, { 'go.mod': 'module example.test/m\n' }), ['cmd/main.go -> store/store.go']);
  assert.deepEqual(links({ 'src/lib.rs': 'mod parse;\nuse std::fmt;\n', 'src/parse.rs': '' }), ['src/lib.rs -> src/parse.rs']);
  assert.deepEqual(links({ 'j/x/App.java': 'import java.util.List;\nimport x.Store;\n', 'j/x/Store.java': '' }), ['j/x/App.java -> j/x/Store.java']);
  assert.deepEqual(links({ 'c/main.c': '#include <stdio.h>\n#include "list.h"\n', 'c/list.h': '' }), ['c/main.c -> c/list.h']);
  assert.deepEqual(links({ 'lib/a.rb': "require 'json'\nrequire_relative 'b'\n", 'lib/b.rb': '' }), ['lib/a.rb -> lib/b.rb']);
});
