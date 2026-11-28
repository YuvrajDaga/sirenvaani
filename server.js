// Production server for Docker: serves the built app (dist/) and the /api routes on port 3000.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handleApi } from './server/handler.js';

const DIST = join(process.cwd(), 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
};

http
  .createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) return handleApi(req, res);
    const urlPath = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    const file = normalize(join(DIST, urlPath === '/' ? 'index.html' : urlPath));
    if (!file.startsWith(DIST)) return res.writeHead(403).end();
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Permissions-Policy': 'microphone=(self)' });
      res.end(data);
    } catch {
      res.writeHead(200, { 'Content-Type': TYPES['.html'] });
      res.end(await readFile(join(DIST, 'index.html')));
    }
  })
  .listen(3000, () => console.log(`SirenVaani on http://localhost:3000 (Sarvam ${process.env.SARVAM_API_KEY ? 'on' : 'off — browser speech'})`));
