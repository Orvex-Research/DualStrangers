// After a push: tells the search engines that listen (Bing, Yandex, Naver, Seznam) that the pages changed.
// Google does not take part, it reads sitemap.xml. The key is public: it only proves the note comes from this site.
import { readFile } from 'node:fs/promises';
const key = '7f2c9e41b8d64a50a3e6d1c70b95f284', xml = await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8'), urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]), { host, origin } = new URL(urlList[0]);
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList }), signal: AbortSignal.timeout(20000) }).catch(e => ({ status: e.message }));
console.log(`IndexNow: ${urlList.length} pages, answer ${r.status}`);
