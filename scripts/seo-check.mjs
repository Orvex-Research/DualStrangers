// Checks the live site the way a search engine sees it. Runs after every publish and once a
// day. A problem makes the workflow fail, and GitHub then emails the repository owner.
const base = process.argv[2] ?? 'https://dualstrangers.cv', problems = [], get = u => fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
const text = async u => (await get(u)).text(), site = 'https://dualstrangers.cv';
const urls = [...(await text(base + '/sitemap.xml')).matchAll(/<loc>(.*?)</g)].map(m => m[1]), titles = new Map(), langs = new Map();
if (urls.length < 10) problems.push(`The sitemap lists only ${urls.length} pages`);
for (const url of urls) {
  const at = url.replace(site, base), r = await get(at).catch(e => ({ status: e.message })), bad = m => problems.push(`${url}: ${m}`);
  if (r.status !== 200) { bad(`answered ${r.status}`); continue; }
  const t = await r.text(), one = re => t.match(re)?.[1], title = one(/<title>(.*?)</), desc = one(/name="description" content="(.*?)"/) ?? '';
  if (!title) bad('has no title'); else if (titles.has(title)) bad(`has the same title as ${titles.get(title)}`); titles.set(title, url);
  if (desc.length < 50 || desc.length > 175) bad(`description is ${desc.length} characters`);
  if (one(/rel="canonical" href="(.*?)"/) !== url) bad('canonical address is wrong'); if (/<meta name="robots" content="[^"]*noindex/.test(t)) bad('asks not to be indexed');
  for (const [, j] of t.matchAll(/ld\+json">(.*?)<\/script>/gs)) try { JSON.parse(j); } catch { bad('structured data is broken'); }
  langs.set(url, [...t.matchAll(/hreflang="[\w-]+" href="(https.*?)"/g)].map(m => m[1]));
}
for (const [url, list] of langs) for (const other of list) if (!langs.get(other)?.includes(url)) problems.push(`${url}: language link to ${other} is not returned`);
// Cloudflare can add its own rules that shut out AI assistants, so look at what is really served.
const robots = await text(base + '/robots.txt');
if (/^Disallow: \/\s*$/m.test(robots)) problems.push('robots.txt shuts out a search engine or AI assistant. In Cloudflare, look under Security → Settings for AI crawler rules');
for (const bot of ['Googlebot', 'bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot']) {
  const r = await fetch(base + '/about/', { headers: { 'user-agent': `Mozilla/5.0 (compatible; ${bot}/1.0)` }, signal: AbortSignal.timeout(20000) }).catch(e => ({ status: e.message, text: () => '' }));
  if (r.status !== 200 || !(await r.text()).includes('introduces two adults at random')) problems.push(`${bot} cannot read the site (answer ${r.status})`);
}
for (const f of ['/brand/icon.png', '/brand/share.png', '/favicon.ico']) if ((await get(base + f)).status !== 200) problems.push(f + ' is missing');
if (/problem/.test(await text(base + '/config.js'))) problems.push('The Supabase settings are missing, so nobody can chat');
for (const p of problems) console.log('::error::' + p); console.log(problems.length ? `${problems.length} problems` : `All good: ${urls.length} pages checked`);
process.exitCode = problems.length ? 1 : 0;
