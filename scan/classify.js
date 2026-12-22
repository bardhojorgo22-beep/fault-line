// Which paths count as "the team's own files", and which contributors are people.
// Everything here is a heuristic and is listed in docs/REPO-MODEL.md.

const IGNORED_DIRS = new Set([
  'node_modules', 'vendor', 'vendors', 'third_party', 'third-party', 'thirdparty', 'external', 'extern', 'deps', 'bower_components',
  'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.yarn', '.pnpm-store', '__pycache__', 'site-packages', 'Pods', '.git',
  'target', '.gradle', '.idea', '.vscode', 'venv', '.venv', 'Carthage', 'obj', 'bin',
]);
const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'ico', 'webp', 'bmp', 'tiff', 'svg', 'avif', 'psd', 'ai',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'pdf', 'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'jar', 'war',
  'mp3', 'mp4', 'mov', 'avi', 'wav', 'ogg', 'webm', 'wasm', 'so', 'dll', 'dylib', 'exe', 'bin', 'class', 'o', 'a', 'pyc',
  'map', 'snap', 'lock', 'min', 'sqlite', 'db', 'icns', 'keystore',
]);
const LOCKFILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'npm-shrinkwrap.json', 'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'composer.lock', 'Gemfile.lock', 'go.sum', 'bun.lockb', 'flake.lock', 'pubspec.lock', 'mix.lock', 'packages.lock.json']);
const CODE_EXT = {
  js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript',
  vue: 'Vue', svelte: 'Svelte', py: 'Python', pyi: 'Python', rb: 'Ruby', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', kts: 'Kotlin', scala: 'Scala',
  c: 'C', h: 'C', cc: 'C++', cpp: 'C++', cxx: 'C++', hpp: 'C++', hh: 'C++', cs: 'C#', swift: 'Swift', m: 'Objective-C', mm: 'Objective-C',
  php: 'PHP', lua: 'Lua', sh: 'Shell', bash: 'Shell', zsh: 'Shell', ps1: 'PowerShell', dart: 'Dart', ex: 'Elixir', exs: 'Elixir', erl: 'Erlang', hs: 'Haskell',
  clj: 'Clojure', r: 'R', jl: 'Julia', zig: 'Zig', nim: 'Nim', sql: 'SQL', css: 'CSS', scss: 'CSS', sass: 'CSS', less: 'CSS', html: 'HTML', htm: 'HTML',
  glsl: 'GLSL', wgsl: 'WGSL', proto: 'Protobuf', graphql: 'GraphQL', gql: 'GraphQL', tf: 'Terraform', cmake: 'CMake',
};
const DOC_EXT = new Set(['md', 'mdx', 'rst', 'txt', 'adoc', 'org']);
const CONFIG_EXT = new Set(['json', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'xml', 'properties', 'gradle', 'env', 'editorconfig']);

const ext = name => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };

/** null = ignore this path; otherwise { kind: 'code'|'test'|'docs'|'config'|'other', lang }. */
export function classifyPath(path) {
  const parts = path.split('/');
  const name = parts[parts.length - 1];
  for (let i = 0; i < parts.length - 1; i++) if (IGNORED_DIRS.has(parts[i])) return null;
  if (LOCKFILES.has(name)) return null;
  const e = ext(name);
  if (BINARY_EXT.has(e)) return null;
  if (/\.min\.(js|css)$/i.test(name) || /\.(bundle|generated)\.[a-z]+$/i.test(name) || /\.pb\.go$/.test(name) || /_pb2?\.py$/.test(name)) return null;
  const dirs = parts.slice(0, -1).map(s => s.toLowerCase());
  const isTest = dirs.some(d => d === 'test' || d === 'tests' || d === '__tests__' || d === 'spec' || d === 'specs' || d === 'e2e' || d === '__mocks__' || d === 'fixtures' || d === 'testdata')
    || /(\.|_|-)(test|spec)\.[a-z]+$/i.test(name) || /^test_.*\.py$/.test(name) || /Tests?\.(java|kt|cs|swift)$/.test(name);
  if (isTest) return { kind: 'test', lang: CODE_EXT[e] || null };
  if (DOC_EXT.has(e) || dirs.includes('docs') || dirs.includes('doc')) return { kind: 'docs', lang: null };
  if (CODE_EXT[e]) return { kind: 'code', lang: CODE_EXT[e] };
  if (CONFIG_EXT.has(e) || name.startsWith('.') || /^(Makefile|Dockerfile|Rakefile|Gemfile|Procfile|CODEOWNERS|LICENSE)/.test(name)) return { kind: 'config', lang: null };
  return { kind: 'other', lang: null };
}

const BOT_RE = /\[bot\]|^dependabot|^renovate|^github-actions|^greenkeeper|^snyk-bot|^semantic-release|^allcontributors|^web-flow$|^copilot$|^pre-commit-ci|^imgbot|^mergify|^codecov|\bbot$/i;
export function isBot(name, email) {
  return BOT_RE.test(name || '') || BOT_RE.test((email || '').split('@')[0]) || /noreply@github\.com$/i.test(email || '') && /^GitHub$/i.test(name || '');
}

/**
 * A stable identity key for one author, used only in memory to merge the same person's commits.
 * GitHub no-reply addresses collapse to the account name; an exact two-word-or-longer name merges different addresses.
 */
export function identityKey(name, email) {
  const e = String(email || '').trim().toLowerCase();
  const n = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const nr = e.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/);
  if (nr) return `gh:${nr[1]}`;
  if (n.includes(' ')) return `n:${n}`;
  if (e && !/^(unknown|none|root|admin)@/.test(e)) return `e:${e}`;
  return `n:${n || 'unknown'}`;
}
