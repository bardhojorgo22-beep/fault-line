// Find which files import which, from file contents, with plain regular expressions. A HEURISTIC, not a compiler:
// it only links an import when it can point at exactly one file (or one Go package folder) in the repository.
// Covers JavaScript/TypeScript (incl. Vue/Svelte and monorepo package names), Python, Go, Rust, Java/Kotlin, C/C++,
// Ruby. Anything it cannot resolve is ignored, so missing edges are normal and the report says how many were found.

export const IMPORT_LANGS = new Set(['JavaScript', 'TypeScript', 'Vue', 'Svelte', 'Python', 'Go', 'Rust', 'Java', 'Kotlin', 'C', 'C++', 'Ruby']);

const JS_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte', '.d.ts'];
const dirname = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
const basename = p => p.slice(p.lastIndexOf('/') + 1);

/** Join and normalise "a/b" + "../c" without leaving the repository. */
export function joinPath(base, rel) {
  const out = base ? base.split('/') : [];
  for (const part of rel.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') { if (!out.length) return null; out.pop(); } else out.push(part);
  }
  return out.join('/');
}

// Comments are removed so a commented-out import does not become an edge. Strings stay (they are the specifiers).
// Every pattern here reads files from any public repository, so none may backtrack without a bound: one crafted file of
// newlines or "/*" used to hold the server for minutes. In particular, two things that can both take the same
// characters (two runs of spaces with something optional between them) are never written side by side.
// A byte-order mark would hide a first-line import from the patterns, which only skip spaces and tabs.
export const decodeSource = buf => buf.toString('utf8').replace(/^\uFEFF/, '');

export function stripBlockComments(s) {
  let out = '';
  let at = 0;
  for (;;) {
    const from = s.indexOf('/*', at);
    const to = from < 0 ? -1 : s.indexOf('*/', from + 2);
    if (to < 0) return out + s.slice(at);
    out += `${s.slice(at, from)} `;
    at = to + 2;
  }
}
const stripJs = s => stripBlockComments(s).replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');

export function jsSpecifiers(src) {
  const code = stripJs(src);
  const out = new Set();
  // "import 'x'" or "import ... from 'x'": what stands before the quote is read once, then looked at.
  for (const m of code.matchAll(/(?:^|[;\n}])[ \t\r]*(?:import|export)(?=[\s{*'"])([\w*$\s{},]{0,2000})['"]([^'"\n]{1,500})['"]/g)) {
    const between = m[1].trim();
    if (between === '' || /(^|[\s}*])from$/.test(between)) out.add(m[2]);
  }
  const patterns = [
    /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /(?:^|\n)[ \t\r]*}\s*from\s+['"]([^'"\n]+)['"]/g,
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) out.add(m[1]);
  return [...out];
}

// "a as b" -> "a". The look-behind starts the match only at the beginning of a run of spaces: without it, a long run
// with no "as" in it is tried from every one of its places.
const beforeAs = name => name.trim().split(/(?<!\s)\s+as\s+/)[0].trim();
const MAX_NAMES = 2000; // from one statement: no written file imports more

export function pySpecifiers(src) {
  const out = [];
  const code = src.replace(/("""|''')[\s\S]*?\1/g, ' ').replace(/#[^\n]*/g, '');
  for (const m of code.matchAll(/^[ \t]*from[ \t]+(?![ \t])(\.{0,50}(?!\.))([\w.]{0,500})[ \t]+import[ \t]+(\([^()]{0,4000}\)|[^\n]+)/gm)) {
    const names = m[3].replace(/[()\\]/g, ' ').split(',', MAX_NAMES).map(beforeAs).filter(x => /^\w+$/.test(x));
    out.push({ dots: m[1].length, module: m[2], names });
  }
  for (const m of code.matchAll(/^[ \t]*import[ \t]+([\w.,][\w., \t]*)$/gm)) {
    for (const part of m[1].split(',', MAX_NAMES)) {
      const mod = beforeAs(part);
      if (mod) out.push({ dots: 0, module: mod, names: [] });
    }
  }
  return out;
}

export function goSpecifiers(src) {
  const code = stripJs(src);
  const out = [];
  for (const block of code.matchAll(/^import\s*\(([^()]{0,10000})\)/gm)) for (const m of block[1].matchAll(/"([^"\n]+)"/g)) out.push(m[1]);
  for (const m of code.matchAll(/^import\s+(?:[\w.]+\s+)?"([^"\n]+)"/gm)) out.push(m[1]);
  return out;
}

export function rustSpecifiers(src) {
  const code = stripJs(src);
  const mods = [...code.matchAll(/^[ \t]*(?:pub(?:\([^)\n]{0,100}\))?[ \t]+)?mod[ \t]+(\w+)[ \t]*;/gm)].map(m => m[1]);
  const uses = [...code.matchAll(/\buse\s+crate::([\w:]+)/g)].map(m => m[1].split('::'));
  return { mods, uses };
}

export const javaSpecifiers = src => [...stripJs(src).matchAll(/^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+)[ \t]*(?:;[ \t\r]*|\r[ \t\r]*)?$/gm)].map(m => m[1]);
export const cSpecifiers = src => [...stripJs(src).matchAll(/^[ \t]*#[ \t]*include[ \t]+"([^"\n]+)"/gm)].map(m => m[1]);
export function rubySpecifiers(src) {
  const out = [];
  for (const m of src.matchAll(/^[ \t]*(require_relative|require)[ \t]*(?:\([ \t]*)?['"]([^'"\n]+)['"]/gm)) out.push({ relative: m[1] === 'require_relative', spec: m[2] });
  return out;
}

// By code unit, so that doing it twice gives the string back.
const backwards = s => s.split('').reverse().join('');
const MAX_SEGMENTS = 64; // of "a.b.c" or "a::b::c": every shorter start is tried, so the length must be bounded

/** Index of the repository's files for resolution. */
function makeIndex(paths) {
  const set = new Set(paths);
  const byBase = new Map(); // basename -> [path]
  for (const p of paths) {
    const b = basename(p);
    if (!byBase.has(b)) byBase.set(b, []);
    byBase.get(b).push(p);
  }
  // For each basename asked about, its paths written backwards and sorted: "ends with /suffix" becomes "starts with",
  // which a binary search answers. Looking through every file of that name, for every import, took minutes on a
  // repository made for it (thousands of "__init__.py").
  const sorted = new Map();
  const firstAtLeast = (keys, want) => {
    let lo = 0; let hi = keys.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (keys[mid] < want) lo = mid + 1; else hi = mid; }
    return lo;
  };
  /** The one file whose path ends with `suffix` (on a folder boundary), or null when there are zero or several. */
  const unique = suffix => {
    const base = basename(suffix);
    let keys = sorted.get(base);
    if (!keys) {
      const list = byBase.get(base);
      if (!list) return null;
      sorted.set(base, keys = list.map(backwards).sort());
    }
    const whole = backwards(suffix);
    const under = `${whole}/`;
    const exact = keys[firstAtLeast(keys, whole)] === whole;
    const at = firstAtLeast(keys, under);
    const count = (exact ? 1 : 0) + (keys[at]?.startsWith(under) ? 1 : 0) + (keys[at + 1]?.startsWith(under) ? 1 : 0);
    if (count !== 1) return null;
    return exact ? suffix : backwards(keys[at]);
  };
  return { set, unique };
}

// Python's own modules (sys.stdlib_module_names of 3.14 and those removed in 3.12 and 3.13): "import logging" means
// these, not a logging.py of the repository. Without "test": many repositories have a package of their own by that name.
const PY_STDLIB = new Set(`__future__ abc aifc annotationlib antigravity argparse array ast asynchat asyncio asyncore atexit
  audioop base64 bdb binascii bisect builtins bz2 cProfile calendar cgi cgitb chunk cmath cmd code codecs codeop collections
  colorsys compileall compression concurrent configparser contextlib contextvars copy copyreg crypt csv ctypes curses
  dataclasses datetime dbm decimal difflib dis distutils doctest email encodings ensurepip enum errno faulthandler fcntl
  filecmp fileinput fnmatch fractions ftplib functools gc genericpath getopt getpass gettext glob graphlib grp gzip hashlib
  heapq hmac html http idlelib imaplib imghdr imp importlib inspect io ipaddress itertools json keyword lib2to3 linecache
  locale logging lzma mailbox mailcap marshal math mimetypes mmap modulefinder msilib msvcrt multiprocessing netrc nis
  nntplib nt ntpath nturl2path numbers opcode operator optparse os ossaudiodev pathlib pdb pickle pickletools pipes pkgutil
  platform plistlib poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc pydoc_data pyexpat queue
  quopri random re readline reprlib resource rlcompleter runpy sched secrets select selectors shelve shlex shutil signal
  site smtpd smtplib sndhdr socket socketserver spwd sqlite3 sre_compile sre_constants sre_parse ssl stat statistics string
  stringprep struct subprocess sunau symtable sys sysconfig syslog tabnanny tarfile telnetlib tempfile termios textwrap
  this threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle turtledemo types typing
  unicodedata unittest urllib uu uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xdrlib xml xmlrpc
  zipapp zipfile zipimport zlib zoneinfo`.split(/\s+/));
// Built in, or loaded before any of the repository runs: no file of its own can take their place.
const PY_PRELOADED = new Set('__future__ abc array atexit binascii builtins cmath codecs encodings errno faulthandler fcntl gc genericpath grp itertools marshal math os posix posixpath pwd pyexpat select site stat sys syslog time unicodedata zipimport zlib'.split(' '));
// What is kept under such a folder is there for the tests: code outside it does not have it on its path.
const TEST_FOLDER = /(^|\/)(tests?|testing|__tests__|fixtures|__fixtures__|testdata|test_data)(?=\/|$)/i;
const PY_MAX_DEPTH = 32; // folders in a path: deeper than any written project, and every level above a file is looked at
const PY_MAX_PORTIONS = 8; // folders of one name without __init__.py that are still worth telling apart
const PY_MAX_SEARCHES = 200_000; // one for each folder and name imported in it: a real repository needs far fewer

/**
 * Which file "a/b/c" (import a.b.c) means to a file in `dir`, or null. A folder with an __init__.py is part of a package
 * and Python does not search it, so "import asyncio" in pkg/platform/ never lands on pkg/platform/asyncio.py. Searched:
 * the file's folder and those above it, each also with src/ and lib/, nearest first; after those, a package of that name
 * elsewhere, if there is exactly one. One kept under a test folder counts only for files under that same folder.
 */
function makePythonFinder(paths, set) {
  const at = (folder, name) => (folder ? `${folder}/${name}` : name);
  const inPackage = folder => folder !== '' && set.has(`${folder}/__init__.py`);
  // name -> the folders that hold name.py, name/__init__.py, or a folder of that name with Python files below it
  const modules = new Map();
  const packages = new Map();
  const folders = new Map();
  // The last two again for a search of the whole repository, outside packages: "test folder\nname" -> folders, where the
  // test folder is the outermost one the place is under ('' when everybody may see it).
  const farPackages = new Map();
  const farFolders = new Map();
  const note = (map, key, folder) => {
    let held = map.get(key);
    if (!held) map.set(key, held = new Set());
    held.add(folder);
  };
  const testsOf = folder => { const m = TEST_FOLDER.exec(folder); return m ? folder.slice(0, m.index + m[0].length) : ''; };
  const noteFar = (map, name, folder) => { if (!inPackage(folder)) note(map, `${testsOf(folder)}\n${name}`, folder); };

  const seen = new Set(); // folders already noted
  for (const p of paths) {
    if (!p.endsWith('.py') || p.split('/', PY_MAX_DEPTH + 1).length > PY_MAX_DEPTH) continue;
    note(modules, basename(p).slice(0, -3), dirname(p));
    if (basename(p) === '__init__.py' && dirname(p)) {
      const pkg = dirname(p);
      note(packages, basename(pkg), dirname(pkg));
      noteFar(farPackages, basename(pkg), dirname(pkg));
    }
    for (let d = dirname(p); d && !seen.has(d); d = dirname(d)) {
      seen.add(d);
      note(folders, basename(d), dirname(d));
      if (!inPackage(d)) noteFar(farFolders, basename(d), dirname(d));
    }
  }

  const levelsOf = new Map(); // folder -> the folders searched from it, level by level
  const levels = dir => {
    let out = levelsOf.get(dir);
    if (out) return out;
    levelsOf.set(dir, out = []);
    for (let d = dir.split('/', PY_MAX_DEPTH).join('/'); ; d = dirname(d)) {
      if (!inPackage(d)) out.push([d, at(d, 'src'), at(d, 'lib')].filter(r => !inPackage(r)));
      if (!d) return out;
    }
  };

  // Where the top name of an import is to be looked for: groups of folders, the first group that has the file wins.
  const search = (dir, top) => {
    const isPackage = r => packages.get(top)?.has(r);
    const isRegular = r => isPackage(r) || modules.get(top)?.has(r);
    // only a script outside any package has its own folder searched before the standard library
    if (PY_STDLIB.has(top)) return !PY_PRELOADED.has(top) && !inPackage(dir) && isRegular(dir) ? [[dir]] : [];
    const near = levels(dir);
    for (const level of near) {
      const hits = level.filter(isRegular);
      if (!hits.length) continue;
      const packed = hits.filter(isPackage); // a package comes before a module of the same name
      const best = packed.length ? packed : hits;
      return best.length === 1 ? [best] : [];
    }
    // Folders without __init__.py near the file, then what is elsewhere: a package there is still found when a folder
    // of its name nearby (a project's own directory, say) does not hold what is asked for.
    const groups = near.map(level => level.filter(r => folders.get(top)?.has(r))).filter(x => x.length).slice(0, PY_MAX_PORTIONS);
    const tests = testsOf(dir);
    const elsewhere = (map, most) => {
      const held = [map.get(`\n${top}`), tests ? map.get(`${tests}\n${top}`) : null].filter(Boolean);
      const size = held.reduce((n, x) => n + x.size, 0);
      if (!size) return null;
      return size <= most ? held.flatMap(x => [...x]) : [];
    };
    const far = elsewhere(farPackages, 1) || elsewhere(farFolders, PY_MAX_PORTIONS);
    return far ? [...groups, far] : groups;
  };

  const known = name => modules.has(name) || folders.has(name);
  const cache = new Map(); // folder -> top name -> where it is, so that each is worked out once
  let left = PY_MAX_SEARCHES;
  return (dir, rel) => {
    const cut = rel.indexOf('/');
    const top = cut < 0 ? rel : rel.slice(0, cut);
    // most imports name a library, and most names of a "from" list are not files: both end here
    if (!known(top) || !known(rel.slice(rel.lastIndexOf('/') + 1))) return null;
    let tops = cache.get(dir);
    if (!tops) cache.set(dir, tops = new Map());
    let groups = tops.get(top);
    if (!groups) {
      if (!left) return null; // made to be slow: the rest goes unlinked
      left--;
      tops.set(top, groups = search(dir, top));
    }
    for (const roots of groups) {
      let found = null;
      for (const root of roots) {
        if (cut >= 0 && !packages.get(top)?.has(root) && modules.get(top)?.has(root)) continue; // a module has nothing inside it
        const base = at(root, rel);
        const hit = set.has(`${base}/__init__.py`) ? `${base}/__init__.py` : set.has(`${base}.py`) ? `${base}.py` : null;
        if (hit && found) return null; // two files it could be
        found = found || hit;
      }
      if (found) return found;
    }
    return null;
  };
}

function resolveJsFile(ix, base) {
  if (base === null) return null;
  if (ix.set.has(base)) return base;
  for (const e of JS_EXT) if (ix.set.has(base + e)) return base + e;
  // TypeScript projects often write "./x.js" for x.ts.
  const swap = base.replace(/\.(m|c)?jsx?$/, '');
  if (swap !== base) for (const e of ['.ts', '.tsx', '.mts', '.cts', '.d.ts']) if (ix.set.has(swap + e)) return swap + e;
  for (const e of JS_EXT) if (ix.set.has(`${base}/index${e}`)) return `${base}/index${e}`;
  return null;
}

/** package.json name -> folder, for "import x from 'other-workspace-package'". */
export function workspacePackages(extras) {
  const map = new Map();
  for (const [path, content] of extras) {
    if (basename(path) !== 'package.json') continue;
    try {
      const j = JSON.parse(content);
      if (typeof j.name === 'string' && j.name) map.set(j.name, { dir: dirname(path) }); // not the file: parsed, it is large
    } catch { /* not JSON: ignore */ }
  }
  return map;
}

function resolvePackage(ix, pkg, sub) {
  const { dir } = pkg;
  const at = rel => joinPath(dir, rel);
  const tries = sub
    ? [sub, `src/${sub}`, `lib/${sub}`]
    : ['src/index', 'index', 'src/main', 'lib/index', `src/${basename(dir) || 'index'}`];
  for (const t of tries) { const hit = resolveJsFile(ix, at(t)); if (hit) return hit; }
  return null;
}

// Ruby looks for "a/b" from the folders on its load path. lib/ is one, a folder inside lib/ is not: "net/http" is the
// standard library, not lib/sentry/net/http.rb.
const insideLib = (hit, name) => /(^|\/)lib\/./.test(hit.slice(0, -name.length));

/** The repository files that `path` (with source `src`) imports. */
export function resolveFile(path, src, lang, ctx) {
  const { ix, packages, goModules } = ctx;
  const out = new Set();
  const add = p => { if (p && p !== path) out.add(p); };
  const dir = dirname(path);
  if (lang === 'JavaScript' || lang === 'TypeScript' || lang === 'Vue' || lang === 'Svelte') {
    for (const spec of jsSpecifiers(src)) {
      if (spec.startsWith('.')) add(resolveJsFile(ix, joinPath(dir, spec.split('?')[0])));
      else if (/^[@~]\//.test(spec)) {
        // the common "@/..." alias: look for it under the nearest "src" folder of this file
        const parts = path.split('/'); const i = parts.lastIndexOf('src');
        if (i >= 0) add(resolveJsFile(ix, joinPath(parts.slice(0, i + 1).join('/'), spec.slice(2))));
      } else {
        const bits = spec.split('/');
        const name = spec.startsWith('@') ? bits.slice(0, 2).join('/') : bits[0];
        const pkg = packages.get(name);
        if (pkg) add(resolvePackage(ix, pkg, bits.slice(spec.startsWith('@') ? 2 : 1).join('/')));
      }
    }
  } else if (lang === 'Python') {
    const asked = new Map(); // a name repeated thousands of times in one file is looked up once
    const find = rel => {
      let hit = asked.get(rel);
      if (hit === undefined) asked.set(rel, hit = ctx.python(dir, rel));
      return hit;
    };
    for (const { dots, module, names } of pySpecifiers(src)) {
      const rel = module.replace(/\./g, '/');
      if (dots) {
        let base = dir;
        for (let i = 1; i < dots; i++) base = dirname(base);
        const root = rel ? joinPath(base, rel) : base;
        let hit = false;
        for (const n of names) { const p = [joinPath(root, `${n}/__init__.py`), joinPath(root, `${n}.py`)].find(x => ix.set.has(x)); if (p) { add(p); hit = true; } }
        if (!hit) add([joinPath(root, '__init__.py'), `${root}.py`].find(x => ix.set.has(x)));
      } else if (rel) {
        let hit = false;
        for (const n of names) { const p = find(`${rel}/${n}`); if (p) { add(p); hit = true; } }
        if (!hit) add(find(rel));
      }
    }
  } else if (lang === 'Go') {
    for (const spec of goSpecifiers(src)) {
      for (const [mod, root] of goModules) {
        if (spec !== mod && !spec.startsWith(`${mod}/`)) continue;
        const pkgDir = joinPath(root, spec.slice(mod.length + 1));
        for (const p of (ctx.goPackages.get(pkgDir) || []).slice(0, 4)) add(p); // the package's busiest files
        break;
      }
    }
  } else if (lang === 'Rust') {
    const { mods, uses } = rustSpecifiers(src);
    const stem = basename(path).replace(/\.rs$/, '');
    const modBase = stem === 'mod' || stem === 'lib' || stem === 'main' ? dir : joinPath(dir, stem);
    for (const m of mods) add([joinPath(modBase, `${m}.rs`), joinPath(modBase, `${m}/mod.rs`)].find(x => ix.set.has(x)));
    const parts = path.split('/'); const s = parts.lastIndexOf('src');
    const srcRoot = s >= 0 ? parts.slice(0, s + 1).join('/') : dir;
    for (const u of uses) {
      for (let len = Math.min(u.length, MAX_SEGMENTS); len > 0; len--) {
        const rel = u.slice(0, len).join('/');
        const hit = [joinPath(srcRoot, `${rel}.rs`), joinPath(srcRoot, `${rel}/mod.rs`)].find(x => ix.set.has(x));
        if (hit) { add(hit); break; }
      }
    }
  } else if (lang === 'Java' || lang === 'Kotlin') {
    for (const spec of javaSpecifiers(src)) {
      const bits = spec.split('.', MAX_SEGMENTS);
      for (let len = bits.length; len > 1; len--) {
        const rel = bits.slice(0, len).join('/');
        const hit = ix.unique(`${rel}.java`) || ix.unique(`${rel}.kt`);
        if (hit) { add(hit); break; }
      }
    }
  } else if (lang === 'C' || lang === 'C++') {
    for (const spec of cSpecifiers(src)) {
      const local = joinPath(dir, spec);
      add(local && ix.set.has(local) ? local : spec.includes('..') ? null : ix.unique(spec));
    }
  } else if (lang === 'Ruby') {
    for (const { relative, spec } of rubySpecifiers(src)) {
      const name = spec.endsWith('.rb') ? spec : `${spec}.rb`;
      if (relative) { const p = joinPath(dir, name); if (p && ix.set.has(p)) add(p); } else if (spec.includes('/')) {
        const hit = ix.unique(name);
        if (hit && !insideLib(hit, name)) add(hit);
      }
    }
  }
  return [...out];
}

/**
 * files: [{ p, l, w }] (the scan's files, in index order); contents: Map path -> string for the ones that were read;
 * extras: Map path -> string for package.json / go.mod files.
 * Returns { deps: [[fromIdx, toIdx]], info: { read, linked, languages: {lang: edges} } }.
 */
export function resolveDeps(files, contents, extras = new Map(), { maxPerFile = 40 } = {}) {
  const paths = files.map(f => f.p);
  const ix = makeIndex(paths);
  const idx = new Map(paths.map((p, i) => [p, i]));
  const packages = workspacePackages(extras);
  const goModules = [];
  for (const [path, content] of extras) {
    if (basename(path) !== 'go.mod') continue;
    const m = content.match(/^module\s+(\S+)/m);
    if (m) goModules.push([m[1], dirname(path)]);
  }
  goModules.sort((a, b) => b[0].length - a[0].length);
  const goPackages = new Map();
  for (const f of [...files].sort((a, b) => b.w - a.w)) {
    if (f.l !== 'Go' || f.p.endsWith('_test.go')) continue;
    const d = dirname(f.p);
    if (!goPackages.has(d)) goPackages.set(d, []);
    goPackages.get(d).push(f.p);
  }
  const ctx = { ix, packages, goModules, goPackages, python: makePythonFinder(paths, ix.set) };
  const deps = [];
  const languages = {};
  const linked = new Set();
  for (const [path, src] of contents) {
    const i = idx.get(path);
    if (i === undefined) continue;
    const lang = files[i].l;
    if (!IMPORT_LANGS.has(lang)) continue;
    let targets;
    try { targets = resolveFile(path, src, lang, ctx); } catch { continue; }
    for (const t of targets.sort().slice(0, maxPerFile)) {
      const j = idx.get(t);
      if (j === undefined || j === i) continue;
      deps.push([i, j]);
      linked.add(i); linked.add(j);
      languages[lang] = (languages[lang] || 0) + 1;
    }
  }
  deps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { deps, info: { read: contents.size, linked: linked.size, edges: deps.length, languages } };
}
