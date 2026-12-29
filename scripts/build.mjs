// Prepares the folder that GitHub Pages publishes. Needs only Node, no packages.
//   node scripts/build.mjs [output folder]
// 1. copies the website   2. writes /config.js from environment variables
// 3. narrows the Content-Security-Policy to this Supabase project
// 4. adds ?v=… to scripts and styles, so browsers never mix an old and a new version
// 5. fetches the logo and icon uploaded under Admin → Branding
import { cp, mkdir, readdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The browser needs the URL and the publishable key: they are public by design.
// A secret key is refused, because publishing it would open the whole database.
export function makeConfig(env) {
  const url = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, ''), key = (env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  if (isSecret(key)) throw new Error('SUPABASE_PUBLISHABLE_KEY holds a SECRET key. Nothing was published. Use the publishable key, and revoke the secret one in Supabase.');
  if (!url || !key) return { url: 'https://not-configured.invalid', key: 'none', problem: 'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are not set. See docs/SETUP.md, step 5.' };
  if (!/^https?:\/\/[^/\s]+$/.test(url)) throw new Error('SUPABASE_URL must look like https://your-project.supabase.co');
  return { url, key, turnstileSiteKey: (env.TURNSTILE_SITE_KEY ?? '').trim() };
}
function isSecret(key) {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role'; } catch { return false; }
}

// The rest of the repository (docs, SQL, tests) is not part of the website.
const SITE = ['404.html', 'guides', '5b1f0c7e2a9d4e38b6c0f1d2a7e94c13.txt', 'about', 'ar', 'bn', 'de', 'es', 'favicon.ico', 'fr', 'hi', 'id', 'meet-new-people', 'pt', 'random-video-chat-bangladesh', 'tr', 'CNAME', 'admin', 'alternatives', 'assets', 'index.html', 'llms.txt', 'manifest.webmanifest', 'ometv-alternative', 'omegle-alternative', 'privacy', 'profile', 'robots.txt', 'safety', 'sitemap.xml', 'support', 'talk-to-strangers', 'terms', 'text', 'video'];

export async function build(env, out) {
  const root = fileURLToPath(new URL('..', import.meta.url)), config = makeConfig(env);
  await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
  await cp(join(root, 'ads.txt'), join(out, 'ads.txt')).catch(() => {}); // only there with an AdSense account
  for (const f of SITE) await cp(join(root, f), join(out, f), { recursive: true });
  await writeFile(join(out, 'config.js'), `export default ${JSON.stringify(config)};\n`);
  if (!config.problem) for (const f of await readdir(out, { recursive: true })) if (f.endsWith('.html')) {
    const p = join(out, f); await writeFile(p, (await readFile(p, 'utf8')).replaceAll('https://*.supabase.co', config.url).replaceAll('wss://*.supabase.co', config.url.replace(/^http/, 'ws')));
  }
  // The version changes whenever any script, style or setting changes.
  const files = (await readdir(out, { recursive: true })).filter(f => /\.(html|js|css)$/.test(f)).sort(), hash = createHash('sha256');
  for (const f of files) hash.update(f).update(await readFile(join(out, f)));
  const v = '?v=' + hash.digest('hex').slice(0, 10);
  for (const f of files) {
    const p = join(out, f), text = await readFile(p, 'utf8');
    if (f.endsWith('.html')) await writeFile(p, text.replace(/((?:src|href)="\/assets\/[^"?]+\.(?:js|css))"/g, `$1${v}"`));
    else if (f.endsWith('.js') && !f.includes('vendor')) await writeFile(p, text.replace(/(from '[^'?]+\.js)'/g, `$1${v}'`));
  }
  await mkdir(join(out, 'brand'));
  for (const name of ['icon', 'logo', 'share']) {
    const file = join(out, 'brand', name + '.png'); await copyFile(join(out, 'assets/img', name + '.png'), file);
    if (config.problem) continue;
    try { const r = await fetch(`${config.url}/storage/v1/object/public/branding/${name}.png?t=${Date.now()}`, { signal: AbortSignal.timeout(10000) }); if (r.ok) await writeFile(file, Buffer.from(await r.arrayBuffer())); }
    catch { console.warn(`Could not check for an uploaded ${name}. Using the built-in one.`); }
  }
  return config;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { problem } = await build(process.env, process.argv[2] ?? 'dist');
  console.log(problem ? `::warning::${problem} The pages were published, but nobody can chat yet.` : 'Site prepared.');
}
