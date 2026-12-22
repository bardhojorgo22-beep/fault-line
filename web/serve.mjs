// Run the website on your own machine: the built page (web/dist) plus the same scan function the host runs.
//   npm --prefix web ci && npm --prefix web run build && npm --prefix web run serve
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import scan from '../api/scan.js';

const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.env.PORT) || 4317;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/api/scan') return scan(req, res);
  // normalize() on an absolute URL path cannot climb above "/", so the join stays inside dist.
  const file = join(dist, normalize(path === '/' ? '/index.html' : path));
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Fault Line on http://localhost:${port}`));
