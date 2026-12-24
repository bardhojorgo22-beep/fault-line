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

// A "/" after one of these divides; after one of these words it starts a regular expression. "<" is "</div>" in JSX.
const JS_OPERAND = /[\w$)\]}'"`<]/;
const JS_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/**
 * JavaScript with its comments taken out, and "is this place inside a string or a template literal?". An import written
 * there (a test's expected output, a page sent to the browser) is text. One pass from mark to mark; a comment, quote or
 * regular expression that has no end is looked for only once.
 */
function readJs(s) {
  const mark = /['"`/{}]/g;
  const parts = []; // the code, without the comments
  let length = 0; // of what is in parts
  let kept = 0; // s up to here is in parts, or was a comment
  let last = ''; // the last character in parts that is not a space
  const texts = []; // [from, to) of what stands in quotes, as places in the code, in order
  const open = []; // the brace depth at each "${" not yet closed
  let depth = 0;
  let noClose = false; // no "*/" from here on
  const dead = { "'": 0, '"': 0, '/': 0 }; // no end for one of these before here
  const here = i => length + (i - kept);
  const drop = (from, to, instead) => {
    const part = s.slice(kept, from);
    parts.push(part, instead);
    length += part.length + instead.length;
    const t = part.trimEnd();
    if (t) last = t[t.length - 1];
    kept = to;
  };
  // From just after a backtick, or the "}" that ends a "${": the text up to the closing backtick or the next "${".
  const template = from => {
    let i = from;
    for (; i < s.length; i++) {
      if (s[i] === '\\') i++;
      else if (s[i] === '`') { texts.push([here(from), here(i)]); return i + 1; } else if (s[i] === '$' && s[i + 1] === '{') { texts.push([here(from), here(i)]); open.push(depth); return i + 2; }
    }
    texts.push([here(from), here(s.length)]);
    return s.length;
  };
  const startsRegex = i => {
    let j = i - 1;
    while (j >= kept && /\s/.test(s[j])) j--;
    const before = j >= kept ? s[j] : last;
    if (!JS_OPERAND.test(before)) return true;
    let k = j;
    while (k >= kept && j - k < 11 && /[\w$]/.test(s[k])) k--;
    return JS_BEFORE_REGEX.has(s.slice(k + 1, j + 1));
  };
  // Where the quote or regular expression opened at `from` closes; minus the end of its line when it does not.
  const closing = (from, q) => {
    let inClass = false;
    let i = from + 1;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '\\') i++;
      else if (c === '\n') return -i;
      else if (q === '/' && c === '[') inClass = true;
      else if (q === '/' && c === ']') inClass = false;
      else if (c === q && !inClass) return i;
    }
    return -s.length;
  };
  for (let m = mark.exec(s); m; m = mark.exec(s)) {
    const i = m.index;
    const c = m[0];
    if (c === '{') depth++;
    else if (c === '}') {
      if (open.length && open[open.length - 1] === depth) { open.pop(); mark.lastIndex = template(i + 1); } else depth--;
    } else if (c === '`') mark.lastIndex = template(i + 1);
    else if (c === '/' && s[i + 1] === '/') {
      const end = s.indexOf('\n', i);
      mark.lastIndex = end < 0 ? s.length : end;
      drop(i, mark.lastIndex, '');
    } else if (c === '/' && s[i + 1] === '*') {
      const end = noClose ? -1 : s.indexOf('*/', i + 2);
      if (end < 0) { noClose = true; continue; }
      mark.lastIndex = end + 2;
      drop(i, end + 2, ' ');
    } else {
      if (i < dead[c] || (c === '/' && !startsRegex(i))) continue;
      const end = closing(i, c);
      if (end < 0) { dead[c] = -end; continue; }
      texts.push([here(i + 1), here(end)]);
      mark.lastIndex = end + 1;
    }
  }
  parts.push(s.slice(kept));
  const inText = at => {
    let lo = 0; let hi = texts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (texts[mid][0] <= at) lo = mid + 1; else hi = mid; }
    return lo > 0 && at < texts[lo - 1][1];
  };
  return { code: parts.join(''), inText };
}

/** What stands in the <script> blocks of a Vue or Svelte file: the markup around them is not JavaScript. */
function scriptsOf(s) {
  const out = [];
  for (let at = 0; ;) {
    const from = s.indexOf('<script', at);
    const open = from < 0 ? -1 : s.indexOf('>', from);
    if (open < 0) return out.join('\n;\n');
    const close = s.indexOf('</script>', open);
    out.push(s.slice(open + 1, close < 0 ? s.length : close));
    at = close < 0 ? s.length : close + 9;
  }
}

export function jsSpecifiers(src) {
  const { code, inText } = readJs(src);
  const out = new Set();
  // `word` finds the keyword (or brace) inside the match: that is the place which must not be in a string.
  const add = (m, word, spec) => { if (!inText(m.index + m[0].search(word))) out.add(spec); };
  // "import 'x'" or "import ... from 'x'": what stands before the quote is read once, then looked at.
  for (const m of code.matchAll(/(?:^|[;\n}])[ \t\r]*(?:import|export)(?=[\s{*'"])([\w*$\s{},]{0,2000})['"]([^'"\n]{1,500})['"]/g)) {
    const between = m[1].trim();
    if (between === '' || /(^|[\s}*])from$/.test(between)) add(m, /[ie]/, m[2]);
  }
  const patterns = [
    /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    /(?:^|\n)[ \t\r]*}\s*from\s+['"]([^'"\n]+)['"]/g,
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) add(m, /[ir}]/, m[1]);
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
  let code = stripJs(src);
  // imports come before every declaration: what reads like one further down is inside a string (a code generator's)
  const end = code.search(/^(?:func|type|var|const)\b/m);
  if (end >= 0) code = code.slice(0, end);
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

export function javaSpecifiers(src) {
  let code = stripJs(src);
  // imports stand before the first body: what reads like one further down is inside a text block
  const body = code.indexOf('{');
  if (body >= 0) code = code.slice(0, body);
  return [...code.matchAll(/^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+)[ \t]*(?:;[ \t\r]*|\r[ \t\r]*)?$/gm)].map(m => m[1]);
}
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
/** The outermost test folder a place is under, or '' when it is under none. */
const testsOf = folder => { const m = TEST_FOLDER.exec(folder); return m ? folder.slice(0, m.index + m[0].length) : ''; };
/**
 * A package or module kept inside a test folder (a stand-in, often named like a library) is for that folder's files.
 * "packages/testing" is not inside one: what counts is the folder that holds the package.
 */
const visibleFrom = (folder, file) => { const tests = testsOf(dirname(folder)); return tests === '' || file.startsWith(`${tests}/`); };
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

// ".", "..", "./" and "x/.." name a folder: never the file beside it that happens to have the folder's name.
const NAMES_FOLDER = /(^|\/)\.{0,2}$/;

function resolveJsFile(ix, base, folder = false) {
  if (base === null) return null;
  if (!folder) {
    if (ix.set.has(base)) return base;
    for (const e of JS_EXT) if (ix.set.has(base + e)) return base + e;
    // TypeScript projects often write "./x.js" for x.ts.
    const swap = base.replace(/\.(m|c)?jsx?$/, '');
    if (swap !== base) for (const e of ['.ts', '.tsx', '.mts', '.cts', '.d.ts']) if (ix.set.has(swap + e)) return swap + e;
  }
  const index = base ? `${base}/index` : 'index';
  for (const e of JS_EXT) if (ix.set.has(index + e)) return index + e;
  return null;
}

/** package.json name -> folders, for "import x from 'other-workspace-package'". */
export function workspacePackages(extras) {
  const map = new Map();
  for (const [path, content] of extras) {
    if (basename(path) !== 'package.json') continue;
    try {
      const j = JSON.parse(content);
      if (typeof j.name !== 'string' || !j.name) continue;
      if (!map.has(j.name)) map.set(j.name, []);
      map.get(j.name).push({ dir: dirname(path) }); // not the file: parsed, it is large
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

const MAX_SAME_NAME = 8; // package.json or go.mod files of one name that are still worth telling apart
const MAX_NAMED_SEARCHES = 200_000; // one for each package of a name and path asked of it

/**
 * (name, path inside it, importing file) -> the one file that the packages of that name can mean, or null (a docs site
 * may share the project's name). What can be seen depends only on the importer's test folder, so each is looked up once.
 */
function makeNamedFinder(ix, packages) {
  const held = new Map();
  let left = MAX_NAMED_SEARCHES;
  return (name, sub, from) => {
    const named = packages.get(name);
    if (!named || named.length > MAX_SAME_NAME) return null;
    const key = `${name}\n${sub}\n${testsOf(from)}`;
    let found = held.get(key);
    if (found !== undefined) return found;
    if (left < named.length) return null; // made to be slow: the rest goes unlinked
    left -= named.length;
    const hits = new Set();
    for (const pkg of named) {
      if (!visibleFrom(pkg.dir, from)) continue;
      const hit = resolvePackage(ix, pkg, sub);
      if (hit) hits.add(hit);
    }
    held.set(key, found = hits.size === 1 ? [...hits][0] : null);
    return found;
  };
}

// Ruby looks for "a/b" from the folders on its load path. lib/ is one, a folder inside lib/ is not: "net/http" is the
// standard library, not lib/sentry/net/http.rb.
const insideLib = (hit, name) => /(^|\/)lib\/./.test(hit.slice(0, -name.length));

/**
 * The folder an import path means to the Go file `from`, or null: in the module with the longest path the import starts
 * with. Where several go.mod files declare that path (a test's stand-in for the real module), the file's own module,
 * else the only one outside the test folders.
 */
function goFolder({ byPath, roots }, spec, from) {
  const bits = spec.split('/', MAX_SEGMENTS);
  for (let len = bits.length; len > 0; len--) {
    const mod = bits.slice(0, len).join('/');
    const declared = byPath.get(mod);
    if (!declared) continue;
    if (declared.length > MAX_SAME_NAME) return null;
    let found = declared.filter(root => visibleFrom(root, from));
    if (!found.length) continue;
    if (found.length > 1) {
      let own = dirname(from);
      while (own && !roots.has(own)) own = dirname(own);
      found = found.includes(own) ? [own] : found.filter(root => testsOf(dirname(root)) === '');
    }
    return found.length === 1 ? joinPath(found[0], spec.slice(mod.length + 1)) : null;
  }
  return null;
}

// "//go:build ignore" (a generator, an example) and names starting "_" or "." are never part of the package around them.
function goLeftOut(path, src) {
  if (/^[_.]/.test(basename(path))) return true;
  if (src === undefined) return false;
  const top = src.slice(0, Math.max(0, src.search(/^package[ \t]/m)));
  return /^\/\/[ \t]*(?:go:build|\+build)[ \t]+ignore[ \t\r]*$/m.test(top);
}

// Where "crate::" starts for a Rust file outside any src folder: the nearest folder above it that holds lib.rs or
// main.rs, or that Cargo takes programs from. Without one, nothing says where.
function rustRoot(set, dir) {
  if (dir.split('/', PY_MAX_DEPTH + 1).length > PY_MAX_DEPTH) return null;
  for (let d = dir; ; d = dirname(d)) {
    const at = d ? `${d}/` : '';
    if (set.has(`${at}lib.rs`) || set.has(`${at}main.rs`) || /^(tests|examples|benches)$/.test(basename(d))) return d;
    if (!d) return null;
  }
}

/** The repository files that `path` (with source `src`) imports. */
export function resolveFile(path, src, lang, ctx) {
  const { ix } = ctx;
  const out = new Set();
  const add = p => { if (p && p !== path) out.add(p); };
  const dir = dirname(path);
  if (lang === 'JavaScript' || lang === 'TypeScript' || lang === 'Vue' || lang === 'Svelte') {
    for (const spec of jsSpecifiers(lang === 'Vue' || lang === 'Svelte' ? scriptsOf(src) : src)) {
      if (spec.startsWith('.')) {
        const rel = spec.split('?')[0];
        add(resolveJsFile(ix, joinPath(dir, rel), NAMES_FOLDER.test(rel)));
      }
      else if (/^[@~]\//.test(spec)) {
        // the common "@/..." alias: look for it under the nearest "src" folder of this file
        const parts = path.split('/'); const i = parts.lastIndexOf('src');
        if (i >= 0) add(resolveJsFile(ix, joinPath(parts.slice(0, i + 1).join('/'), spec.slice(2))));
      } else {
        const bits = spec.split('/');
        const name = spec.startsWith('@') ? bits.slice(0, 2).join('/') : bits[0];
        add(ctx.named(name, bits.slice(spec.startsWith('@') ? 2 : 1).join('/'), path));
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
      const folder = goFolder(ctx.goModules, spec, path);
      if (folder !== null) for (const p of (ctx.goPackages.get(folder) || []).slice(0, 4)) add(p); // the package's busiest files
    }
  } else if (lang === 'Rust') {
    const { mods, uses } = rustSpecifiers(src);
    const stem = basename(path).replace(/\.rs$/, '');
    const modBase = stem === 'mod' || stem === 'lib' || stem === 'main' ? dir : joinPath(dir, stem);
    for (const m of mods) add([joinPath(modBase, `${m}.rs`), joinPath(modBase, `${m}/mod.rs`)].find(x => ix.set.has(x)));
    const parts = path.split('/'); const s = parts.lastIndexOf('src');
    const srcRoot = s >= 0 ? parts.slice(0, s + 1).join('/') : rustRoot(ix.set, dir);
    for (const u of srcRoot === null ? [] : uses) {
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
        // A shorter start names the class that holds what is imported, and a class begins with a capital: in
        // "kotlin.jvm.JvmName", "jvm" is a package and some jvm.kt under a source folder called kotlin is not meant.
        if (len < bits.length && !/^[A-Z]/.test(bits[len - 1])) continue;
        const rel = bits.slice(0, len).join('/');
        const hit = ix.unique(`${rel}.java`) || ix.unique(`${rel}.kt`);
        // the folders match: the file must also say it is in that package
        if (hit && ctx.declares(hit, bits.slice(0, len - 1).join('.'))) { add(hit); break; }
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
  const goModules = { byPath: new Map(), roots: new Set() }; // module path -> the folders of the go.mod files declaring it
  for (const [path, content] of extras) {
    if (basename(path) !== 'go.mod') continue;
    const mod = content.match(/^module\s+"?([^\s"]+)/m)?.[1];
    if (!mod) continue;
    if (!goModules.byPath.has(mod)) goModules.byPath.set(mod, []);
    goModules.byPath.get(mod).push(dirname(path));
    goModules.roots.add(dirname(path));
  }
  const goPackages = new Map();
  // Busiest first: the scan's files carry their commits (t, and r of them recent), not a weight.
  const weight = f => f.w ?? (f.r || 0) * 3 + (f.t || 0);
  for (const f of [...files].sort((a, b) => weight(b) - weight(a))) {
    if (f.l !== 'Go' || f.p.endsWith('_test.go') || goLeftOut(f.p, contents.get(f.p))) continue;
    const d = dirname(f.p);
    if (!goPackages.has(d)) goPackages.set(d, []);
    goPackages.get(d).push(f.p);
  }
  const javaPackage = new Map(); // path -> what its "package" line says
  const declares = (path, name) => {
    const src = contents.get(path);
    if (src === undefined) return true; // not read (past the budget): its folders are all there is to go by
    let held = javaPackage.get(path);
    if (held === undefined) javaPackage.set(path, held = stripJs(src).match(/^[ \t]*package[ \t]+([\w.]{1,1000})/m)?.[1] ?? '');
    return held === name;
  };
  const ctx = { ix, named: makeNamedFinder(ix, packages), goModules, goPackages, declares, python: makePythonFinder(paths, ix.set) };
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
