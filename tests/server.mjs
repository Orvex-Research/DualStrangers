// Builds the site exactly as the publish workflow does and serves it like GitHub Pages
// (index files, trailing slashes, 404.html), using the local Supabase stack.
import http from 'node:http';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from '../scripts/build.mjs';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };
export async function serve({ port = 4173, url, key }) {
  const root = join(await mkdtemp(join(tmpdir(), 'dualstrangers-')), 'site'); await build({ SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key }, root);
  const server = http.createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); let file = join(root, path), code = 200;
    try { const s = await stat(file); if (s.isDirectory()) { if (!path.endsWith('/')) { res.writeHead(301, { location: path + '/' }); return res.end(); } file = join(file, 'index.html'); await stat(file); } } catch { file = join(root, '404.html'); code = 404; }
    const body = await readFile(file); res.writeHead(code, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(body);
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r)); return server;
}
if (process.argv[1] === new URL(import.meta.url).pathname) { await serve({ url: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', key: process.env.SUPABASE_PUBLISHABLE_KEY }); console.log('http://127.0.0.1:4173'); }
