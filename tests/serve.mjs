// Local preview: node tests/serve.mjs  ->  http://localhost:4187
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..', 'site');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

http.createServer(async (q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root)) return r.writeHead(403).end();
  try {
    const body = await readFile(p);
    r.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain', 'cache-control': 'no-store' }).end(body);
  } catch {
    r.writeHead(404).end();
  }
}).listen(4187, 'localhost');
