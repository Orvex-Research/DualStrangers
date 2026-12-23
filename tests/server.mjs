// Serves public/ the way Cloudflare Pages does (index files, 404.html, _headers),
// pointed at the local Supabase stack instead of the hosted project.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
const root = new URL('../public', import.meta.url).pathname, HOSTED = 'https://xepqujevyqpmctmbuces.supabase.co';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };
export async function serve({ port = 4173, url, key }) {
  const local = t => t.replaceAll(HOSTED, url).replaceAll(HOSTED.replace('https', 'wss'), url.replace('http', 'ws'));
  const rules = []; for (const l of local(await readFile(join(root, '_headers'), 'utf8')).split('\n')) { if (/^\S/.test(l)) rules.push([new RegExp('^' + l.trim().replace(/\*/g, '.*') + '$'), []]); else if (l.trim()) { const i = l.indexOf(':'); rules.at(-1)[1].push([l.slice(0, i).trim(), l.slice(i + 1).trim()]); } }
  const server = http.createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(root, path), code = 200;
    try { const s = await stat(file); if (s.isDirectory()) { if (!path.endsWith('/')) { res.writeHead(308, { location: path + '/' }); return res.end(); } file = join(file, 'index.html'); await stat(file); } } catch { file = join(root, '404.html'); code = 404; }
    let body = await readFile(file); if (file.endsWith('config.js')) body = local(body.toString()).replace(/sb_publishable_\w[\w-]*/, key);
    for (const [re, hs] of rules) if (re.test(path)) for (const [k, v] of hs) if (k !== 'Strict-Transport-Security') res.setHeader(k, v);
    res.writeHead(code, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(body);
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r)); return server;
}
if (process.argv[1] === new URL(import.meta.url).pathname) { await serve({ url: process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321', key: process.env.SUPABASE_PUBLISHABLE_KEY }); console.log('http://127.0.0.1:4173'); }
