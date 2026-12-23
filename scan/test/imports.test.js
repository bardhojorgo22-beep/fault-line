// Import links, one tiny invented tree per language. Missing links are acceptable; wrong ones are not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDeps } from '../imports.js';

const LANG = { js: 'JavaScript', ts: 'TypeScript', vue: 'Vue', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', c: 'C', h: 'C', rb: 'Ruby' };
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
  assert.deepEqual(links({ 'j/x/App.java': 'import java.util.List;\nimport x.Store;\n', 'j/x/Store.java': 'package x;\n' }), ['j/x/App.java -> j/x/Store.java']);
  assert.deepEqual(links({ 'c/main.c': '#include <stdio.h>\n#include "list.h"\n', 'c/list.h': '' }), ['c/main.c -> c/list.h']);
  assert.deepEqual(links({ 'lib/a.rb': "require 'json'\nrequire_relative 'b'\n", 'lib/b.rb': '' }), ['lib/a.rb -> lib/b.rb']);
});

// The two cases below are cut down from pallets/flask and tornadoweb/tornado, where these links were wrong.
test('Python: "import flask" is the package under src/, never a test stub of that name, and "import typing" is Python\'s', () => {
  assert.deepEqual(links({
    'src/flask/__init__.py': '',
    'src/flask/config.py': 'import json\nimport typing as t\nimport logging\n',
    'src/flask/typing.py': '',
    'src/flask/logging.py': '',
    'src/flask/json/__init__.py': 'import json as _json\n',
    'src/flask/app.py': 'from . import typing as ft\nfrom .logging import create_logger\n',
    'examples/tutorial/flaskr/db.py': 'from flask import g\n',
    'tests/test_basic.py': 'import flask\nimport logging\n',
    'tests/test_cli.py': 'from cliapp.app import create_app\n',
    'tests/test_apps/cliapp/__init__.py': '',
    'tests/test_apps/cliapp/app.py': 'from flask import Flask\n',
    'tests/test_apps/cliapp/inner1/__init__.py': '',
    'tests/test_apps/cliapp/inner1/inner2/__init__.py': '',
    'tests/test_apps/cliapp/inner1/inner2/flask.py': 'from flask import Flask\n',
  }), [
    'src/flask/app.py -> src/flask/typing.py',
    'src/flask/app.py -> src/flask/logging.py',
    'examples/tutorial/flaskr/db.py -> src/flask/__init__.py',
    'tests/test_basic.py -> src/flask/__init__.py',
    'tests/test_cli.py -> tests/test_apps/cliapp/app.py',
    'tests/test_apps/cliapp/app.py -> src/flask/__init__.py',
    'tests/test_apps/cliapp/inner1/inner2/flask.py -> src/flask/__init__.py',
  ]);
});

test('Python: "import asyncio" is Python\'s, not the asyncio.py inside a package; a full dotted path still links', () => {
  assert.deepEqual(links({
    'setup.py': 'import platform\n',
    'demos/chat.py': 'import asyncio\n',
    'tornado/__init__.py': '',
    'tornado/locks.py': 'import asyncio\nfrom tornado import gen\n',
    'tornado/gen.py': 'import asyncio\n',
    'tornado/platform/__init__.py': '',
    'tornado/platform/asyncio.py': 'import asyncio\n',
    'tornado/platform/twisted.py': 'from twisted.internet import reactor\n',
    'tornado/platform/caresresolver.py': 'import asyncio\nimport twisted\n',
    'tornado/test/web_test.py': 'from tornado.platform.asyncio import AsyncIOMainLoop\n',
  }), ['tornado/locks.py -> tornado/gen.py', 'tornado/test/web_test.py -> tornado/platform/asyncio.py']);
});

test('Python: a file of a standard-library name is meant only by a script lying next to it', () => {
  assert.deepEqual(links({
    'scripts/run.py': 'import logging\nimport sys\n',
    'scripts/logging.py': '',
    'scripts/sys.py': '', // sys is loaded before any file of the repository could be
    'tools/go.py': 'import logging\n',
    'pkg/__init__.py': '',
    'pkg/a.py': 'import logging\n',
    'pkg/logging.py': '',
  }), ['scripts/run.py -> scripts/logging.py']);
});

test('Python: what lies under a test folder, or alone in an unrelated one, is not taken for an installed library', () => {
  assert.deepEqual(links({
    'app.py': 'import mylib\nimport redis\nimport conf\n',
    'conf.py': '',
    'conf/__init__.py': '', // a package comes before a module of the same name
    'examples/redis.py': '',
    'tests/data/mylib/__init__.py': '',
    'tests/test_x.py': 'import mylib\n',
    'web/__init__.py': '',
    'web/cache.py': 'import redis\n',
    'web/redis.py': '',
  }), ['app.py -> conf/__init__.py', 'tests/test_x.py -> tests/data/mylib/__init__.py']);
});

test('Python: a package elsewhere is found past a project folder of the same name; two such packages are not guessed between', () => {
  const one = {
    'libs/core/use.py': 'from langchain.agents import create_agent\n',
    'libs/langchain/scripts/check.py': '',
    'libs/v1/langchain/__init__.py': '',
    'libs/v1/langchain/agents/__init__.py': '',
  };
  assert.deepEqual(links(one), ['libs/core/use.py -> libs/v1/langchain/agents/__init__.py']);
  assert.deepEqual(links({ ...one, 'libs/v2/langchain/__init__.py': '', 'libs/v2/langchain/agents/__init__.py': '' }), []);
});

test('Ruby: "net/http" is the standard library, not a net/http.rb inside a folder of lib/', () => {
  assert.deepEqual(links({
    'gem/lib/sentry/transport.rb': 'require "net/http"\nrequire "sentry/envelope"\n',
    'gem/lib/sentry/net/http.rb': '',
    'gem/lib/sentry/envelope.rb': '',
    'guides/build.rb': 'require "site/page"\n',
    'guides/site/page.rb': '',
  }), ['gem/lib/sentry/transport.rb -> gem/lib/sentry/envelope.rb', 'guides/build.rb -> guides/site/page.rb']);
});

// The cases below are cut down from real repositories where these links were wrong: cli/cli (Go), square/okio
// (Kotlin), vuejs/core, vitejs/vite and axios/axios (JavaScript).
test('Go: a test\'s stand-in module with the real module\'s path does not take its imports', () => {
  const stub = '.github/codeql/tests/unsafe';
  assert.deepEqual(links({
    [`${stub}/pkg/iostreams/iostreams.go`]: 'package iostreams',
    [`${stub}/use.go`]: 'package unsafe\nimport "example.test/cli/v2/pkg/iostreams"\n',
    'api/client.go': 'package api\nimport "example.test/cli/v2/pkg/iostreams"\n',
    'pkg/iostreams/color.go': 'package iostreams',
  }, {
    // the stub's go.mod is listed first, as its folder sorts first
    [`${stub}/go.mod`]: 'module example.test/cli/v2\n',
    'go.mod': 'module example.test/cli/v2\n',
  }), [`${stub}/use.go -> ${stub}/pkg/iostreams/iostreams.go`, 'api/client.go -> pkg/iostreams/color.go']);
});

test('Go: two modules of one path, neither of them the importer\'s nor under a test folder, are not guessed between', () => {
  assert.deepEqual(links({ 'c/main.go': 'package main\nimport "example.test/m/s"\n', 'a/s/s.go': 'package s', 'b/s/s.go': 'package s' },
    { 'a/go.mod': 'module example.test/m\n', 'b/go.mod': 'module example.test/m\n' }), []);
});

test('Go: the four files linked are the busiest of the package, never one the build ignores', () => {
  // As the scan gives them: commits (t) and recent ones (r), no weight.
  const file = (p, t, r = 0) => ({ p, l: 'Go', t, r });
  const files = [file('main.go', 1), file('p/a.go', 1), file('p/b.go', 2), file('p/c.go', 3), file('p/d.go', 4), file('p/e.go', 1, 9), file('p/gen.go', 50), file('p/_old.go', 50)];
  const contents = new Map(files.map(f => [f.p, 'package p\n']));
  contents.set('main.go', 'package main\nimport "example.test/m/p"\n');
  contents.set('p/gen.go', '// Copyright\n\n//go:build ignore\n\npackage main\n');
  const { deps } = resolveDeps(files, contents, new Map([['go.mod', 'module example.test/m\n']]));
  assert.deepEqual(deps.map(([, to]) => files[to].p).sort(), ['p/b.go', 'p/c.go', 'p/d.go', 'p/e.go']);
});

test('Go: an import inside a string further down (a code generator\'s) is not one', () => {
  assert.deepEqual(links({ 'gen/gen.go': 'package main\nimport "fmt"\nconst tpl = `\nimport "example.test/m/store"\n`\n', 'store/store.go': 'package store' },
    { 'go.mod': 'module example.test/m\n' }), []);
});

test('Java and Kotlin: a source folder called like a package is not that package', () => {
  assert.deepEqual(links({
    'okio/Buffer.kt': 'package okio\nimport kotlin.jvm.JvmName\nimport okio.Util.twice\nimport util.Helper\n',
    'build-support/src/main/kotlin/jvm.kt': 'fun setUp() {}\n', // was "imported by 27 files"
    'okio/Util.kt': '// package other\npackage okio\nobject Util\n',
    'x/util/Helper.java': 'package x.util;\nclass Helper {}\n', // its package is x.util, not util
  }), ['okio/Buffer.kt -> okio/Util.kt']);
});

test('Java: an import written in a text block is not one', () => {
  assert.deepEqual(links({ 'a/T.java': 'package a;\nclass T {\n  String s = \"\"\"\nimport a.Made;\n\"\"\";\n}\n', 'a/Made.java': 'package a;\nclass Made {}\n' }), []);
});

test('JavaScript: an import written inside a string or template literal is text', () => {
  assert.deepEqual(links({
    'test/out.spec.ts': [
      "import { real } from './real'",
      'expect(code).toMatchInlineSnapshot(`',
      '  "const { a } = require("lib")',
      "  import { b } from './b'",
      '  `)',
      "expect(code).toContain('require(\"lib\")')",
      'const page = `<script type="module">\n  import x from \'./b\'\n</script>`',
      'const more = `${await import("./inside")} and ${`nested ${"import(\'./b\')"}`}`',
      "await import('./late')",
    ].join('\n'),
    'test/real.ts': '', 'test/b.ts': '', 'test/inside.ts': '', 'test/late.ts': '',
    'lib/index.js': '',
  }, { 'lib/package.json': '{"name":"lib"}' }), ['test/out.spec.ts -> test/real.ts', 'test/out.spec.ts -> test/inside.ts', 'test/out.spec.ts -> test/late.ts']);
});

test('JavaScript: quotes and backticks in comments, regular expressions and JSX do not hide what follows', () => {
  const src = [
    "const glob = '**/*.ts' // it's not a comment opener",
    'const re = /[`\'"/]/g; const url = "http://x//y"',
    'const half = total / 2 / count',
    "const el = <p>Don't <b>{x}</b> {`a/b`}</p>",
    "/* a ` in a comment */",
    'function f(s) { return /`/.test(s) }',
    "const a = require('./a')",
  ].join('\n');
  assert.deepEqual(links({ 'main.js': src, 'a.js': '' }), ['main.js -> a.js']);
});

test('JavaScript: ".", ".." and a trailing slash mean a folder, not the file beside it', () => {
  assert.deepEqual(links({
    'src/node.ts': '',
    'src/node/index.ts': '',
    'src/node/a.ts': "import x from '.'\n",
    'src/node/sub/b.ts': "import x from '..'\nimport y from '../'\n",
    'src/node/sub.ts': '',
    'src/node/sub/c.ts': "import x from './'\n",
  }), ['src/node/a.ts -> src/node/index.ts', 'src/node/sub/b.ts -> src/node/index.ts']);
});

test('JavaScript: packages that share a name are linked only when one of them can be meant', () => {
  const src = { 'examples/a.js': "require('lib')\n", 'index.js': '', 'docs/theme.js': '' };
  // the docs site is named like the project and has nothing to import
  assert.deepEqual(links(src, { 'package.json': '{"name":"lib"}', 'docs/package.json': '{"name":"lib"}' }), ['examples/a.js -> index.js']);
  assert.deepEqual(links({ ...src, 'docs/index.js': '' }, { 'package.json': '{"name":"lib"}', 'docs/package.json': '{"name":"lib"}' }), []);
});

test('JavaScript: a stand-in package under a test folder is only for that folder', () => {
  assert.deepEqual(links({
    'src/app.js': "import r from 'react'\n",
    'test/stubs/react/index.js': '',
    'test/x.js': "import r from 'react'\n",
  }, { 'test/stubs/react/package.json': '{"name":"react"}' }), ['test/x.js -> test/stubs/react/index.js']);
  // a published package for testing is not inside a test folder
  assert.deepEqual(links({ 'src/app.js': "import t from 'lib-testing'\n", 'packages/testing/index.js': '' }, { 'packages/testing/package.json': '{"name":"lib-testing"}' }),
    ['src/app.js -> packages/testing/index.js']);
});

test('Vue: imports come from the script blocks, whatever the markup around them holds', () => {
  assert.deepEqual(links({
    'App.vue': "<template><p>a ` backtick, /* and a 'quote</p></template>\n<script setup lang=\"ts\">\nimport a from './a'\n</script>\n",
    'a.ts': '',
  }), ['App.vue -> a.ts']);
});

test('Rust: outside a src folder, "crate::" starts where main.rs or lib.rs is', () => {
  assert.deepEqual(links({
    'core/main.rs': 'mod flags;\nmod config;\n',
    'core/config.rs': '',
    'core/flags/mod.rs': 'mod parse;\nmod config;\n',
    'core/flags/config.rs': '',
    'core/flags/parse.rs': 'use crate::config::Low;\n',
    'loose/a.rs': 'use crate::b;\n',
    'loose/b.rs': '',
  }), [
    'core/main.rs -> core/config.rs',
    'core/main.rs -> core/flags/mod.rs',
    'core/flags/mod.rs -> core/flags/config.rs',
    'core/flags/mod.rs -> core/flags/parse.rs',
    'core/flags/parse.rs -> core/config.rs',
  ]);
});
