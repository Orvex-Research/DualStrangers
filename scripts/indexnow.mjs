// Tells Bing, Yandex and other IndexNow search engines which pages exist. Google does not
// take part: it reads the sitemap submitted in Search Console. The key is public by design.
import { readFile } from 'node:fs/promises';
const key = '5b1f0c7e2a9d4e38b6c0f1d2a7e94c13', host = 'dualstrangers.cv';
const urlList = [...(await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8')).matchAll(/<loc>(.*?)</g)].map(m => m[1]);
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }) });
console.log(`IndexNow: ${r.status} for ${urlList.length} pages`);
