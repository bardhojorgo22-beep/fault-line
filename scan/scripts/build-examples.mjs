// Precompute the example repositories the website ships with, so they load instantly and keep working if GitHub
// limits us. Contributor names are never stored (names:false), and no addresses exist in a scan result.
//   node scan/scripts/build-examples.mjs
// Licences were read from each repository's LICENSE file on 2026-12-22. The saved files hold paths and statistics,
// not source code.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyzeRepo } from '../analyze.js';
import { repoSummary } from '../repograph.js';

const EXAMPLES = [
  { slug: 'flask', repo: 'pallets/flask', license: 'BSD-3-Clause', licenseFile: 'LICENSE.txt' },
  { slug: 'requests', repo: 'psf/requests', license: 'Apache-2.0', licenseFile: 'LICENSE' },
  { slug: 'tornado', repo: 'tornadoweb/tornado', license: 'Apache-2.0', licenseFile: 'LICENSE' },
  { slug: 'express', repo: 'expressjs/express', license: 'MIT', licenseFile: 'LICENSE' },
  { slug: 'click', repo: 'pallets/click', license: 'BSD-3-Clause', licenseFile: 'LICENSE.txt' },
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const out = fileURLToPath(new URL('../../web/public/examples/', import.meta.url));
mkdirSync(out, { recursive: true });

const index = [];
for (const e of EXAMPLES) {
  const [owner, repo] = e.repo.split('/');
  const r = await analyzeRepo({ owner, repo }, { names: false });
  delete r.fetch;
  const json = JSON.stringify(r);
  if (EMAIL.test(json)) throw new Error(`${e.repo}: something looks like an email address, not saving`);
  if (r.people.some(p => 'name' in p)) throw new Error(`${e.repo}: names present, not saving`);
  writeFileSync(`${out}${e.slug}.json`, json);
  const s = repoSummary(r);
  index.push({
    slug: e.slug, repo: e.repo, license: e.license, licenseUrl: `https://github.com/${e.repo}/blob/HEAD/${e.licenseFile}`,
    head: r.repo.head, scanned: new Date().toISOString().slice(0, 10), until: r.window.until,
    files: s.files, people: r.people.length, truckFactor: s.truckFactor,
  });
  console.log(`${e.repo}: ${s.files} files, ${r.people.length} contributors, truck factor ${s.truckFactor}, ${(json.length / 1024).toFixed(0)} KB, head ${r.repo.head}`);
}
writeFileSync(`${out}index.json`, JSON.stringify(index, null, 1));
