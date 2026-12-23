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
