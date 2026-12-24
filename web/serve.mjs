// Run the website on your own machine: the built page (web/dist) plus the same scan function the host runs.
//   npm --prefix web ci && npm --prefix api ci && npm --prefix web run build && npm --prefix web run serve
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import scan from '../api/scan.js';
import privateScan from '../api/private-scan.js';
import me from '../api/me.js';
import repos from '../api/repos.js';
import login from '../api/auth/login.js';
import callback from '../api/auth/callback.js';
import logout from '../api/auth/logout.js';
import agent from '../api/agent.js';
import tunnel from '../api/tunnel.js';

const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.env.PORT) || 4317;
const API = { '/api/scan': scan, '/api/private-scan': privateScan, '/api/me': me, '/api/repos': repos, '/api/auth/login': login, '/api/auth/callback': callback, '/api/auth/logout': logout, '/api/agent': agent, '/api/tunnel': tunnel };
const PAGES = { '/': '/index.html', '/agent': '/agent.html' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };

http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (Object.hasOwn(API, path)) return API[path](req, res);
  // normalize() on an absolute URL path cannot climb above "/", so the join stays inside dist.
  const file = join(dist, normalize(PAGES[path] || path));
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Fault Line on http://localhost:${port}`));
