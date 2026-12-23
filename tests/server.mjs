// Serves public/ and functions/ the way Cloudflare Pages does (index files, 404.html,
// _headers, environment variables), using the local Supabase stack.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import * as config from '../functions/config.js.js';
import * as brand from '../functions/brand/[name].js';
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };
export async function serve({ port = 4173, url, key }) {
  const local = t => t.replaceAll('https://*.supabase.co', url).replaceAll('wss://*.supabase.co', url.replace('http', 'ws'));
  const rules = []; for (const l of local(await readFile(join(root, '_headers'), 'utf8')).split('\n')) { if (/^\S/.test(l)) rules.push([new RegExp('^' + l.trim().replace(/\*/g, '.*') + '$'), []]); else if (l.trim()) { const i = l.indexOf(':'); rules.at(-1)[1].push([l.slice(0, i).trim(), l.slice(i + 1).trim()]); } }
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1:' + port), env = { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, ASSETS: { fetch: async a => new Response(await readFile(join(root, new URL(a).pathname))) } }, fn = u.pathname === '/config.js' ? config : u.pathname.startsWith('/brand/') ? brand : null;
    if (fn) { const r = await fn.onRequestGet({ env, request: new Request(u), params: { name: u.pathname.slice(7) } }); res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer())); }
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(root, path), code = 200;
    try { const s = await stat(file); if (s.isDirectory()) { if (!path.endsWith('/')) { res.writeHead(308, { location: path + '/' }); return res.end(); } file = join(file, 'index.html'); await stat(file); } } catch { file = join(root, '404.html'); code = 404; }
    const body = await readFile(file);
    for (const [re, hs] of rules) if (re.test(path)) for (const [k, v] of hs) if (k !== 'Strict-Transport-Security') res.setHeader(k, v);
    res.writeHead(code, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(body);
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r)); return server;
}
if (process.argv[1] === new URL(import.meta.url).pathname) { await serve({ url: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', key: process.env.SUPABASE_PUBLISHABLE_KEY }); console.log('http://127.0.0.1:4173'); }
