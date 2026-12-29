// Drives the real pages in Chromium with fake cameras. SHOTS=dir also saves screenshots.
import { test, before, beforeEach, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './server.mjs';
import { URL_, KEY, sql, account, reset } from './helpers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = 'http://127.0.0.1:4173', problems = []; let server, browser;
const shot = async (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

async function person(options = {}) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 }, ...options }), page = await ctx.newPage();
  await ctx.route('**/pagead2.googlesyndication.com/**', r => r.fulfill({ contentType: 'text/javascript', body: 'window.adsbygoogle = { loaded: true, push() {} };' })); // never ask Google from a test
  page.setDefaultTimeout(12000);
  // Chrome reports an interrupted page animation this way when a second navigation follows quickly. Harmless.
  page.on('pageerror', e => /^Transition was skipped/.test(e.message) || problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/status of (4\d\d)/.test(m.text())) problems.push('console: ' + m.text()); });
  return page;
}
async function onboard(p, name, gender, age = 27) {
  await p.getByRole('button', { name: 'Start', exact: true }).click();
  await p.fill('#p-name', name); await p.selectOption('#p-gender', gender); await p.fill('#p-age', String(age)); await p.check('#p-adult');
  await p.getByRole('button', { name: 'Continue' }).click();
}
const phase = (p, v, timeout = 20000) => p.waitForFunction(v => document.body.dataset.phase === v, v, { timeout });
const frames = p => p.evaluate(async () => { const v = document.querySelector('video.remote'), a = v.getVideoPlaybackQuality().totalVideoFrames; await new Promise(r => setTimeout(r, 1200)); return { more: v.getVideoPlaybackQuality().totalVideoFrames - a, w: v.videoWidth, audio: v.srcObject.getAudioTracks().length }; });

before(async () => {
  reset(); await account('owner@example.test'); sql(`select private.create_first_owner('owner@example.test', 'Olive')`);
  server = await serve({ url: URL_, key: KEY });
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

// Chats of an earlier test would otherwise linger until the server notices the closed browsers.
afterEach(async () => { for (const c of browser?.contexts() ?? []) await c.close(); });
beforeEach(() => sql(`update public.platform_settings set value = 'false' where key in ('rematch_alone', 'own_ad_enabled'); update public.platform_settings set value = '""' where key = 'adsense_slot'; delete from public.video_queue; delete from public.active_session_members; update public.video_sessions set status = 'ended', ended_at = coalesce(ended_at, now()) where status <> 'ended'`));

test('public pages load with no errors, and 404 works', async () => {
  const p = await person();
  for (const [u, h1] of [['/', /Random video chat/], ['/bn/', /ভিডিও/], ['/meet-new-people/', /Meet new people/], ['/safety/', /Safety/], ['/privacy/', /Privacy/], ['/terms/', /Terms/], ['/video/', /Random video/], ['/text/', /Random text/], ['/profile/', /Your profile/], ['/support/', /support/]]) {
    await p.goto(BASE + u); await p.locator('h1', { hasText: h1 }).first().waitFor(); await shot(p, 'page' + u.replaceAll('/', '_'));
  }
  assert.equal((await p.goto(BASE + '/nope')).status(), 404);
  assert.equal(sql(`select count(*) from public.profiles`), '1', 'the guest session is restored between pages');
  await p.context().close();
});

test('video: match, two-way media, chat, mute, next, stop', async () => {
  const [a, b] = [await person(), await person({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })];
  await Promise.all([a, b].map(p => p.goto(BASE + '/video/')));
  await onboard(a, 'Ann', 'female'); await phase(a, 'searching'); await shot(a, 'searching');
  await onboard(b, 'Bob <b>', 'male'); await Promise.all([phase(a, 'connected'), phase(b, 'connected')]);
  for (const p of [a, b]) { await p.waitForFunction(() => document.querySelector('video.remote').videoWidth > 0); const f = await frames(p); assert.ok(f.more > 3 && f.audio === 1, JSON.stringify(f)); }
  assert.equal(await a.locator('.peer-card strong').textContent(), 'Bob <b>');
  await a.fill('.message-input', '<img src=x onerror=alert(1)>'); await a.keyboard.press('Enter');
  await b.locator('.chat-toggle .badge').waitFor(); await b.getByRole('button', { name: 'Chat' }).first().click();
  await b.locator('.theirs p', { hasText: 'onerror' }).waitFor(); await a.locator('.tick', { hasText: 'Read' }).waitFor(); await b.waitForTimeout(400); await shot(b, 'mobile-chat');
  await b.getByRole('button', { name: 'Close chat' }).click(); await shot(a, 'connected'); await shot(b, 'mobile-connected');
  await a.getByRole('button', { name: 'Camera off' }).click(); await b.locator('.peer-note', { hasText: 'Camera off' }).waitFor();
  await a.getByRole('button', { name: 'Next' }).click(); await phase(a, 'searching'); await phase(b, 'searching');
  await a.waitForTimeout(3500); assert.equal(await a.evaluate(() => document.body.dataset.phase), 'searching', 'a skipped pair is not matched again');
  const c = await person(); await c.goto(BASE + '/video/'); await onboard(c, 'Cid', 'male');
  await phase(c, 'connected'); await Promise.any([a, b].map(p => phase(p, 'connected')));
  await c.getByRole('button', { name: 'End', exact: true }).click(); await phase(c, 'idle');
  assert.equal(await c.evaluate(() => document.querySelector('video.local').srcObject), null, 'the camera is released');
  await Promise.all([a, b, c].map(p => p.context().close()));
  sql(`delete from public.video_queue`);
});

test('text: goes browser to browser, is cleared for the next stranger, and can be attached to a report', async () => {
  const [a, b] = [await person(), await person()], requests = []; await Promise.all([a, b].map(p => p.goto(BASE + '/text/')));
  for (const p of [a, b]) { p.on('request', r => requests.push(r.url() + (r.postData() ?? ''))); p.on('websocket', w => w.on('framesent', f => requests.push(String(f.payload)))); }
  await onboard(a, 'Dee', 'female'); await onboard(b, 'Eli', 'male'); await Promise.all([phase(a, 'connected'), phase(b, 'connected')]);
  await a.fill('.message-input', 'secret-pineapple'); await a.keyboard.press('Enter'); await b.locator('.theirs p', { hasText: 'secret-pineapple' }).waitFor();
  await b.fill('.message-input', 'x'); await a.locator('.typing').waitFor(); await b.waitForTimeout(300); await shot(a, 'text');
  await b.keyboard.press('Enter'); await a.locator('.theirs p', { hasText: 'x' }).waitFor();
  assert.ok(requests.length > 5 && !requests.some(r => r.includes('pineapple')), 'the text never reaches a server');
  assert.equal(await a.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('pineapple')), false, 'nor browser storage');
  await a.getByRole('button', { name: 'Next' }).click(); await phase(b, 'searching');
  assert.ok(await b.getByRole('button', { name: /^Report/ }).isEnabled(), 'the last person can still be reported while the next is found');
  const c = await person(); await c.goto(BASE + '/text/'); await onboard(c, 'Fin', 'male'); await phase(c, 'connected'); const other = await Promise.any([a, b].map(p => phase(p, 'connected').then(() => p)));
  assert.equal(await other.locator('.bubbles', { hasText: 'pineapple' }).count(), 0, 'cleared for the new stranger');
  await c.fill('.message-input', 'buy my coins'); await c.keyboard.press('Enter'); await other.locator('.theirs p', { hasText: 'coins' }).waitFor();
  await (other === a ? b : a).getByRole('button', { name: 'End', exact: true }).click(); await phase(other === a ? b : a, 'idle'); // nobody else is left to be matched with
  await other.getByRole('button', { name: 'Report' }).click(); await other.selectOption('#r-cat', 'scam'); await other.check('#r-attach'); await shot(other, 'report'); await other.getByRole('button', { name: 'Send report' }).click(); await other.locator('.toast', { hasText: 'Report sent' }).waitFor();
  assert.match(sql(`select evidence::text from public.reports order by id desc limit 1`), /buy my coins/);
  await phase(c, 'searching'); await a.context().close(); await b.context().close(); await c.context().close();
  for (let i = 0; i < 20 && sql(`select count(*) from public.active_session_members`) !== '0'; i++) await new Promise(r => setTimeout(r, 200));
  assert.equal(sql(`select count(*) from public.active_session_members`), '0', 'blocking ended the session');
});

test('profile: photo upload, under-18 refusal, deletion', async () => {
  const p = await person(); await p.goto(BASE + '/text/'); await onboard(p, 'Fay', 'female'); await phase(p, 'searching'); await p.getByRole('button', { name: 'End', exact: true }).click(); await phase(p, 'idle');
  await p.goto(BASE + '/profile/'); await p.locator('#p-name').waitFor(); const id = await p.locator('main code').textContent();
  const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 500; c.height = 300; c.getContext('2d').fillRect(0, 0, 500, 300); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await p.setInputFiles('#p-photo', { name: 'me.png', mimeType: 'image/png', buffer: png }); await p.locator('.photo img.avatar').waitFor();
  assert.ok(await p.waitForFunction(() => document.querySelector('.photo img.avatar').naturalWidth === 320));
  await p.getByRole('button', { name: 'Delete my account' }).click(); await p.fill('#del', 'DELETE'); await p.getByRole('button', { name: 'Delete account' }).click(); await p.waitForURL(BASE + '/');
  assert.equal(sql(`select count(*) from public.profiles where display_name='Fay'`), '0'); assert.equal(sql(`select count(*) from storage.objects where name like '${id}/%'`), '0');
  await p.goto(BASE + '/text/'); await onboard(p, 'Kid', 'male', 16); await p.locator('h2', { hasText: 'suspended' }).waitFor(); await p.goto(BASE + '/video/'); await p.locator('h1', { hasText: 'suspended' }).waitFor(); assert.equal(await p.getByRole('button', { name: 'Start', exact: true }).count(), 0);
  await p.context().close();
});

test('admin: locked out without a role, every page works, support with consent and video', async () => {
  const g = await person(), a = await person(); await g.goto(BASE + '/video/'); await onboard(g, 'Gil', 'male'); await phase(g, 'searching');
  await a.goto(BASE + '/admin/users/'); await a.waitForURL(/admin\/login/); await shot(a, 'admin-login');
  await a.fill('#email', 'owner@example.test'); await a.fill('#password', 'wrong-one'); await a.getByRole('button', { name: 'Sign in' }).click(); await a.locator('.toast.bad').waitFor();
  await a.fill('#password', 'correct-horse-9'); await a.getByRole('button', { name: 'Sign in' }).click(); await a.waitForURL(/admin\/users/); await a.getByRole('button', { name: 'Gil' }).waitFor();
  for (const u of ['', 'matching/', 'countries/', 'reports/', 'roles/', 'logs/', 'settings/', 'support/', 'users/', 'branding/', 'appearance/', 'ips/', 'live/']) { await a.goto(BASE + '/admin/' + u); await a.locator('main .panel').first().waitFor(); await a.waitForTimeout(400); assert.equal(await a.locator('.fresh', { hasText: 'failed' }).count(), 0, u); await shot(a, 'admin_' + u.replace('/', '')); }
  await a.goto(BASE + '/admin/branding/'); const red = Buffer.from(await a.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 600, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await a.setInputFiles('#file-icon', { name: 'i.png', mimeType: 'image/png', buffer: red }); await a.locator('.toast', { hasText: 'App icon changed' }).waitFor();
  const v = await person(); await v.goto(BASE + '/'); await v.waitForFunction(() => document.querySelector('link[rel=icon][type]').href.includes('/branding/icon.png?v='));
  const { build } = await import('../scripts/build.mjs'), { mkdtemp, stat } = await import('node:fs/promises'), dir = await mkdtemp('/tmp/ds-'); await build({ SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: KEY }, dir + '/x');
  assert.notEqual((await stat(dir + '/x/brand/icon.png')).size, (await stat(dir + '/x/assets/img/icon.png')).size, 'the next publish includes the new icon');
  await a.getByRole('button', { name: 'Restore original' }).first().click(); await a.locator('.toast', { hasText: 'Original restored' }).waitFor(); await v.reload(); await v.locator('.online', { hasText: 'online' }).waitFor(); assert.match(await v.evaluate(() => document.querySelector('link[rel=icon][type]').href), /\/brand\/icon\.png$/); await v.context().close(); await a.goto(BASE + '/admin/live/');
  await a.locator('tr', { hasText: 'Gil' }).getByRole('button', { name: 'Invite' }).click(); await a.fill('#i-message', 'Hi, this is Olive.'); await a.getByRole('button', { name: 'Send invitation' }).click();
  await g.locator('.official', { hasText: 'Olive' }).waitFor(); assert.equal(await g.evaluate(() => document.body.dataset.phase), 'searching', 'the visitor is not interrupted'); await shot(g, 'invite');
  await g.getByRole('button', { name: 'End', exact: true }).click(); await phase(g, 'idle'); await g.getByRole('button', { name: 'Accept' }).click(); await g.locator('.staff', { hasText: 'DualStrangers staff' }).waitFor();
  await a.goto(BASE + '/admin/support/'); await a.locator('.desk li button').first().click(); await a.fill('.message-input', 'How can I help?'); await a.keyboard.press('Enter'); await g.locator('.theirs', { hasText: 'How can I help?' }).waitFor();
  await g.fill('.message-input', 'My camera'); await g.keyboard.press('Enter'); await a.locator('.theirs', { hasText: 'My camera' }).waitFor();
  await a.getByRole('button', { name: 'Invite to video' }).click(); await g.locator('.consent').waitFor(); await shot(g, 'consent'); assert.equal(await g.locator('.support-call').count(), 0);
  await g.getByRole('button', { name: 'Accept and turn on camera' }).click(); await a.getByRole('button', { name: 'Start video now' }).click();
  for (const p of [a, g]) { await p.locator('.call-status', { hasText: 'Connected' }).waitFor({ timeout: 20000 }); await p.waitForFunction(() => document.querySelector('.support-call video').videoWidth > 0); }
  await shot(a, 'admin-support-call'); await shot(g, 'support-call');
  await g.getByRole('button', { name: 'End call' }).click(); await a.locator('.support-call').waitFor({ state: 'detached' });
  await a.goto(BASE + '/admin/users/'); await a.getByRole('button', { name: 'Gil' }).click(); await a.getByRole('button', { name: 'Ban' }).click(); await a.fill('#why', 'Test ban'); await a.locator('dialog', { has: a.locator('#why') }).getByRole('button', { name: 'Ban', exact: true }).click(); await a.locator('dialog .pill.bad').waitFor(); await shot(a, 'admin-user');
  await g.waitForURL(/profile/); await g.waitForLoadState(); await g.goto(BASE + '/video/'); await g.locator('h1', { hasText: 'banned' }).waitFor();
  await Promise.all([a, g].map(p => p.context().close()));
});

test('blocked country sees only a notice', async () => {
  sql(`insert into public.country_blocks (country_code) values ('FR'); update public.platform_settings set value='true' where key='country_blocking_enabled'`);
  const p = await person({ extraHTTPHeaders: { 'cf-ipcountry': 'FR' } });
  await p.route(URL_ + '/**', r => r.continue({ headers: { ...r.request().headers(), 'cf-ipcountry': 'FR' } })); await p.goto(BASE + '/'); await p.locator('h1', { hasText: 'Not available' }).waitFor();
  sql(`update public.platform_settings set value='false' where key='country_blocking_enabled'; delete from public.country_blocks`); await p.context().close();
});

const signIn = async () => { const a = await person(); await a.goto(BASE + '/admin/login/'); await a.fill('#email', 'owner@example.test'); await a.fill('#password', 'correct-horse-9'); await a.getByRole('button', { name: 'Sign in' }).click(); await a.waitForURL(BASE + '/admin/'); return a; };
const setting = (k, v) => sql(`update public.platform_settings set value = '${JSON.stringify(v)}' where key = '${k}'`);

test('control centre: connect two people by hand, join with consent as a third, photos stay off the server', async () => {
  setting('photo_sharing_enabled', true); setting('country_matching_enabled', true);
  const [x, y, a] = await Promise.all([person(), person({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), signIn()]);
  await Promise.all([x, y].map(p => p.goto(BASE + '/video/'))); await x.locator('.country select').waitFor();
  // Both want women, so nothing matches until staff see them waiting and one changes their mind.
  for (const p of [x, y]) await p.locator('.segments label', { hasText: 'Female' }).click();
  await onboard(x, 'Hal', 'male'); await onboard(y, 'Ian', 'male'); await Promise.all([phase(x, 'searching'), phase(y, 'searching')]);
  await a.goto(BASE + '/admin/live/'); for (const n of ['Hal', 'Ian']) await a.getByLabel('Choose ' + n).check(); await a.getByRole('button', { name: 'Connect the two' }).click(); await a.locator('.toast.bad', { hasText: 'cannot be connected' }).waitFor();
  sql(`update public.video_queue set seeking = 'any', seek_country = 'ZZ' where user_id in (select id from public.profiles where display_name = 'Hal')`); await a.waitForTimeout(3300); assert.equal(await x.evaluate(() => document.body.dataset.phase), 'searching');
  sql(`update public.video_queue set seeking = 'any', seek_country = null`); await Promise.race([a.getByRole('button', { name: 'Connect the two' }).click().catch(() => {}), phase(x, 'connected')]); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  const j = a; await a.getByRole('button', { name: 'Ask to see and hear' }).click(); await j.locator('h2', { hasText: 'Waiting for both' }).waitFor();
  await x.locator('.official', { hasText: 'Olive' }).waitFor(); await shot(x, 'join-ask'); await x.getByRole('button', { name: 'Let them in' }).click(); await j.locator('p', { hasText: '1 of 2' }).waitFor(); assert.equal(await x.locator('.staff-pane video').count(), 0);
  await y.getByRole('button', { name: 'Let them in' }).click(); for (const p of [x, y]) await p.waitForFunction(() => document.querySelector('.staff-pane video')?.videoWidth > 0);
  await j.waitForFunction(() => document.querySelectorAll('.support-panes video').length === 3 && [...document.querySelectorAll('.support-panes video')].every(v => v.videoWidth > 0));
  await j.fill('.message-input', 'Hello both'); await j.keyboard.press('Enter'); await x.locator('.theirs', { hasText: 'Olive, DualStrangers staff' }).waitFor(); await x.fill('.message-input', 'hi olive'); await x.keyboard.press('Enter'); await j.locator('.theirs', { hasText: 'hi olive' }).waitFor(); await x.waitForTimeout(400); await shot(x, 'three'); await shot(y, 'three-mobile'); await shot(j, 'three-admin');
  const seen = []; x.on('request', q => seen.push(q.url())); const png = Buffer.from(await x.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d'); g.fillStyle = 'orange'; g.fillRect(0, 0, 900, 600); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await x.setInputFiles('.composer input[type=file]', { name: 'p.png', mimeType: 'image/png', buffer: png }); await y.locator('.veil img').waitFor({ state: 'attached' }); assert.equal(await y.evaluate(() => { const i = document.querySelector('.veil img'); return i.decode().then(() => i.naturalWidth); }), 900); assert.ok(!seen.some(u => u.includes('/storage/')), 'the photo is never uploaded');
  await x.getByRole('button', { name: 'Remove' }).click(); await j.locator('h2', { hasText: 'removed' }).waitFor(); assert.equal(await x.evaluate(() => document.body.dataset.phase), 'connected', 'the two keep talking');
  await Promise.all([x, y, a].map(p => p.context().close())); setting('photo_sharing_enabled', false); setting('country_matching_enabled', false); sql('delete from public.video_queue');
});

test('bad words: warned, then blocked for an hour', async () => {
  const [x, y] = await Promise.all([person(), person()]); await Promise.all([x, y].map(p => p.goto(BASE + '/text/'))); await onboard(x, 'Jo', 'male'); await onboard(y, 'Kay', 'female'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  const say = async t => { await x.fill('.message-input', t); await x.keyboard.press('Enter'); };
  await x.waitForFunction(() => !document.querySelector('.message-input').disabled); await say('what the FUUUCK'); await x.locator('.toast.bad', { hasText: 'not allowed' }).waitFor(); await say('fine'); await y.locator('.theirs', { hasText: 'fine' }).waitFor(); assert.equal(await y.locator('.bubbles', { hasText: 'FUU' }).count(), 0);
  await say('fuck off'); await x.locator('h2', { hasText: 'suspended' }).waitFor(); await x.locator('p', { hasText: 'active again' }).waitFor(); await shot(x, 'blocked-words'); await x.goto(BASE + '/text/'); await x.locator('h1', { hasText: 'suspended' }).waitFor(); await phase(y, 'ended'); await Promise.all([x, y].map(p => p.context().close()));
});

test('devices: a missing microphone or camera does not stop anyone; colours follow the theme', async () => {
  setting('theme', 'sunset'); const only = async (p, kind) => p.addInitScript(kind => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => { if (!kind || (kind === 'video' ? c.audio : c.video)) return Promise.reject(new DOMException('', 'NotFoundError')); return real(c); }; }, kind);
  const [x, y, z] = await Promise.all([person(), person(), person()]); await only(x, 'video'); await only(y, 'audio'); await only(z, null); await Promise.all([x, y, z].map(p => p.goto(BASE + '/video/')));
  await onboard(z, 'Zed', 'male'); await z.locator('dialog', { hasText: 'No camera found' }).waitFor(); await shot(z, 'no-camera');
  assert.equal((await z.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent'))).trim(), 'rgb(201, 52, 31)');
  await onboard(x, 'Vic', 'male'); await onboard(y, 'Aud', 'female'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  await y.waitForFunction(() => document.querySelector('video.remote').videoWidth > 0); assert.deepEqual(await x.evaluate(() => document.querySelector('video.remote').srcObject.getTracks().map(t => t.kind)), ['audio']);
  await Promise.all([x, y, z].map(p => p.context().close())); setting('theme', 'ocean');
});

test('themes: 20 gradients, all with readable buttons', async () => {
  const src = (await (await import('node:fs/promises')).readFile(new URL('../assets/js/theme.js', import.meta.url), 'utf8')), t = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
  assert.equal(Object.keys(t.THEMES).length, 20); for (const [k, [, a]] of Object.entries(t.THEMES)) assert.ok(1.05 / (t.luminance(a) + .05) >= 4.5, k); assert.deepEqual(t.themeColors('custom:#000000,red,#fff'), t.themeColors('ocean'));
});

test('configuration: secrets are refused, a missing setup is explained', async () => {
  const { makeConfig } = await import('../scripts/build.mjs');
  const jwt = role => 'x.' + btoa(JSON.stringify({ role })) + '.y';
  for (const key of ['sb_secret_abc', jwt('service_role')]) assert.throws(() => makeConfig({ SUPABASE_URL: 'https://a.supabase.co', SUPABASE_PUBLISHABLE_KEY: key }), /SECRET/);
  assert.equal(makeConfig({ SUPABASE_URL: 'https://a.supabase.co', SUPABASE_PUBLISHABLE_KEY: jwt('anon') }).problem, undefined); assert.ok(makeConfig({}).problem);
});

test('search engines: unique titles, canonical links, valid structured data, no blocked pages', async () => {
  const seen = new Set(), map = await (await fetch(BASE + '/sitemap.xml')).text();
  for (const [, path] of map.matchAll(/<loc>https:\/\/dualstrangers\.cv(\/[^<]*)</g)) {
    const r = await fetch(BASE + path), t = await r.text(), title = t.match(/<title>(.*?)</)[1], desc = t.match(/name="description" content="(.*?)"/)[1];
    assert.equal(r.status, 200); assert.ok(!seen.has(title) && !/noindex/.test(t), path); seen.add(title); assert.ok(desc.length > 60 && desc.length < 168, `${path} ${desc.length}`);
    assert.ok(t.includes(`<link rel="canonical" href="https://dualstrangers.cv${path}">`)); for (const [, j] of t.matchAll(/ld\+json">(.*?)<\/script>/g)) JSON.parse(j);
  }
  assert.equal(seen.size, 52);
  for (const p of ['/', '/es/', '/hi/']) { const t = await (await fetch(BASE + p)).text(); assert.equal([...t.matchAll(/hreflang="([\w-]+)" href="https/g)].length, 11, 'every language lists all others and x-default'); }
  const page = await (await fetch(BASE + '/admin/login/')).text(), v = page.match(/login\.js(\?v=\w{10})"/)[1], js = await (await fetch(BASE + '/assets/js/admin/core.js')).text();
  assert.ok(js.includes(`from '/config.js${v}'`) && !/from '[^']+\.js'/.test(js), 'every import carries the version'); assert.match((await fetch(BASE + '/brand/share.png')).headers.get('content-type'), /png/);
});

test('CAPTCHA: with a site key, guests and staff both send a token (Turnstile itself is simulated)', async () => {
  const p = await person(), sent = [];
  await p.route('**/config.js*', async r => { const x = await r.fetch(); return r.fulfill({ response: x, body: (await x.text()).replace('"turnstileSiteKey":""', '"turnstileSiteKey":"k"') }); });
  await p.route('https://challenges.cloudflare.com/**', r => r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile = { render: (e, o) => setTimeout(() => o.callback("tok"), 50) }' }));
  p.on('request', r => /auth\/v1\/(signup|token)/.test(r.url()) && r.method() === 'POST' && sent.push(r.postDataJSON().gotrue_meta_security?.captcha_token));
  await p.goto(BASE + '/text/'); await p.getByRole('button', { name: 'Start', exact: true }).waitFor();
  await p.goto(BASE + '/admin/login/'); await p.fill('#email', 'owner@example.test'); await p.fill('#password', 'correct-horse-9'); await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL(BASE + '/admin/');
  assert.deepEqual(sent, ['tok', 'tok']); await p.context().close();
});

test('no page errors, CSP violations or console errors anywhere', () => assert.deepEqual(problems, []));

test('the daily search check passes on this build', async () => {
  const { execFile } = await import('node:child_process'), out = await new Promise(r => execFile('node', [new URL('../scripts/seo-check.mjs', import.meta.url).pathname, BASE], (e, o) => r(o)));
  assert.match(out, /All good: 52 pages/);
});

test('the start screen fits every window without inner scrollbars', async () => {
  for (const [width, height] of [[930, 900], [1024, 768], [1180, 820], [1440, 900], [768, 1024], [390, 844], [320, 640]]) for (const u of ['/video/', '/text/']) {
    const p = await person({ viewport: { width, height } }); await p.goto(BASE + u); await p.getByRole('button', { name: 'Start', exact: true }).waitFor(); await p.waitForTimeout(500);
    const o = await p.evaluate(() => { const e = document.querySelector('.overlay'), clash = [...document.querySelectorAll('.segments span')].some(x => x.scrollWidth > x.clientWidth); return { side: e.scrollWidth - e.clientWidth, down: e.scrollHeight - e.clientHeight, page: document.documentElement.scrollWidth - innerWidth, clash }; });
    assert.ok(o.side <= 0 && o.page <= 0 && !o.clash && (height < 700 || o.down <= 0), `${u} at ${width}x${height}: ${JSON.stringify(o)}`);
    if (width === 930 || width === 320) await shot(p, `fit-${width}${u.replaceAll('/', '-')}`); await p.context().close();
  }
});

test('own picture: drag anywhere, remembered, click swaps, header never jumps', async () => {
  const [x, y] = await Promise.all([person(), person({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]); await Promise.all([x, y].map(p => p.goto(BASE + '/video/')));
  await onboard(x, 'Lea', 'female'); await phase(x, 'searching'); await x.waitForTimeout(700);
  // Follow every frame of a click: the picture must grow from where it is, never jump or fly in.
  const track = () => x.evaluate(() => new Promise(done => { const p = document.querySelector('.pane.you'), out = [], t0 = performance.now(); const f = () => { const b = p.getBoundingClientRect(); out.push([b.left, b.top, b.width]); performance.now() - t0 < 700 ? requestAnimationFrame(f) : done(out); }; p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); f(); }));
  const smooth = (f, up) => { for (let i = 1; i < f.length; i++) assert.ok(up ? f[i][2] >= f[i - 1][2] - 1 && f[i][0] <= f[i - 1][0] + 1 : f[i][2] <= f[i - 1][2] + 1 && f[i][0] >= f[i - 1][0] - 1, JSON.stringify(f.slice(i - 1, i + 1))); };
  const grow = await track(); smooth(grow, true); assert.ok(grow[0][2] < 330 && grow.at(-1)[2] > 600); await shot(x, 'waiting-large'); assert.equal(await x.locator('.pane.them').isVisible(), false, 'no empty box while waiting');
  smooth(await track(), false); await x.locator('.pane.you.mini').click(); await x.waitForTimeout(500); assert.equal(await x.locator('.pane.you.mini').count(), 0); await x.locator('.pane.you').click({ position: { x: 60, y: 60 } }); await x.waitForTimeout(500); assert.equal(await x.locator('.pane.you.mini').count(), 1);
  await onboard(y, 'Max', 'male'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]); await x.waitForTimeout(600);
  const box = () => x.locator('.pane.you').boundingBox(), a = await box(); await x.mouse.move(a.x + 40, a.y + 40); await x.mouse.down(); await x.mouse.move(200, 500, { steps: 8 }); await x.mouse.up(); await x.waitForTimeout(500);
  const b = await box(); assert.ok(Math.abs(b.x - 160) < 6 && Math.abs(b.y - 460) < 6, JSON.stringify(b)); assert.ok(await x.locator('.pane.you.mini').count(), 'dragging does not swap'); await shot(x, 'dragged');
  await x.mouse.move(b.x + 40, b.y + 40); await x.mouse.down(); await x.mouse.move(-300, 2000, { steps: 5 }); await x.mouse.up(); await x.waitForTimeout(500); const st = await x.locator('.stage').boundingBox(), c = await box(); assert.ok(c.x >= st.x && c.y + c.height <= st.y + st.height, 'stays inside');
  await x.locator('.pane.you.mini').click(); await x.waitForTimeout(500); const big = await box(), small = await x.locator('.pane.them.mini').boundingBox(); assert.ok(big.width > 600 && small.width < 270); await shot(x, 'swapped');
  await y.locator('.pane.you.mini').tap(); await y.waitForTimeout(500); assert.ok((await y.locator('.pane.you').boundingBox()).width > 300); await shot(y, 'swapped-mobile');
  await x.reload(); await phase(x, 'connected'); await x.waitForTimeout(400); assert.ok((await box()).x < st.x + 30, 'still in its place after a reload'); assert.ok((await x.evaluate(() => JSON.parse(localStorage.getItem('ds-pref-self-view')))).x < .05, 'the place is remembered');
  await Promise.all([x, y].map(p => p.context().close())); sql('delete from public.video_queue');
  for (const u of ['/', '/video/', '/safety/']) { const p = await person(); await p.addInitScript(() => { window.shift = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) for (const s of e.sources) if (s.node?.closest?.('.top') || s.node?.parentElement?.closest('.top')) window.shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); }); await p.goto(BASE + u); await p.locator('.online.ready').waitFor(); await p.waitForTimeout(500); assert.ok(await p.evaluate(() => window.shift) < .001, u); await p.context().close(); }
});

test('in a call: messages float over the video, HD is requested, tall phone video is shown whole, starters fit', async () => {
  // A phone camera gives a tall picture.
  const tall = async p => p.addInitScript(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async c => { const s = await real(c); if (!c.video) return s; window.asked = c.video; const k = document.createElement('canvas'); k.width = 720; k.height = 1280; const x = k.getContext('2d'); setInterval(() => { x.fillStyle = `hsl(${Date.now() / 20 % 360} 70% 50%)`; x.fillRect(0, 0, 720, 1280); x.fillStyle = '#fff'; x.fillRect(260, 400, 200, 400); }, 40); const v = k.captureStream(25); s.getAudioTracks().forEach(t => v.addTrack(t)); return v; }; });
  const [x, y] = await Promise.all([person({ viewport: { width: 1600, height: 850 } }), person({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })]); await tall(y); await Promise.all([x, y].map(p => p.goto(BASE + '/video/')));
  await onboard(x, 'Hana', 'female'); await onboard(y, 'Ivo', 'male'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]); await x.locator('.starters').waitFor();
  assert.equal(await y.evaluate(() => window.asked.width.ideal), 1280); assert.equal(await x.evaluate(() => { const s = document.querySelector('.starters'); return s.scrollWidth <= s.clientWidth; }), true, 'no hidden starters');
  await x.waitForFunction(() => document.querySelector('video.remote').classList.contains('whole')); await y.fill('.message-input', 'can you see me?', { force: true }).catch(() => {});
  await y.getByRole('button', { name: 'Chat' }).first().click(); await y.fill('.message-input', 'can you see me?'); await y.keyboard.press('Enter'); await x.locator('.floats p', { hasText: 'can you see me?' }).waitFor(); await x.fill('.message-input', 'yes, clearly'); await x.keyboard.press('Enter'); await x.locator('.floats .mine').waitFor(); await x.waitForTimeout(3500); await shot(x, 'float');
  const size = await x.evaluate(() => [document.querySelector('video.remote').videoWidth, document.querySelector('video.remote').videoHeight]); console.log('# received', size.join('x')); assert.ok(size[0] >= 540, 'arrives sharp: ' + size);
  await x.getByRole('button', { name: 'Camera off' }).click(); await x.waitForTimeout(300); const off = await x.evaluate(() => { const a = document.querySelector('.pane.you .avatar'), r = document.createRange(); r.selectNodeContents(a); const t = r.getBoundingClientRect(), b = a.getBoundingClientRect(); return [t.left + t.width / 2 - b.left - b.width / 2, t.top + t.height / 2 - b.top - b.height / 2]; }); assert.ok(off.every(v => Math.abs(v) < 1.5), 'letter is centred ' + off); await shot(x, 'letter');
  await x.waitForTimeout(4500); assert.equal(await x.locator('.floats p').count(), 0, 'they fade away'); await Promise.all([x, y].map(p => p.context().close())); sql('delete from public.video_queue');
});

test('reload keeps the call and the chat; leaving the page ends it', async () => {
  const [x, y] = await Promise.all([person(), person()]); await Promise.all([x, y].map(p => p.goto(BASE + '/video/'))); await onboard(x, 'Rae', 'female'); await onboard(y, 'Sam', 'male'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  await x.fill('.message-input', 'before reload'); await x.keyboard.press('Enter'); await y.locator('.theirs', { hasText: 'before reload' }).waitFor(); await y.waitForTimeout(2500);
  for (const who of [x, y]) { // once for each side of the connection
    const peer = who === x ? y : x; await who.reload(); await peer.locator('.peer-note', { hasText: 'reconnecting' }).waitFor(); assert.equal(await peer.evaluate(() => document.body.dataset.phase), 'connected');
    await phase(who, 'connected'); for (const p of [who, peer]) await p.waitForFunction(() => document.querySelector('video.remote').videoWidth > 0 && document.querySelector('.peer-note').hidden); assert.ok((await frames(who)).more > 3 && (await frames(peer)).more > 3, 'moving pictures both ways');
    await who.locator('.bubbles p', { hasText: 'before reload' }).waitFor(); assert.ok(!/^00:0[01]$/.test(await who.locator('.timer').textContent()), 'the clock goes on'); assert.equal(await who.evaluate(() => sessionStorage.getItem('ds-resume')), null);
    await who.fill('.message-input', 'after ' + (who === x)); await who.keyboard.press('Enter'); await peer.locator('.theirs', { hasText: 'after ' + (who === x) }).waitFor();
  }
  assert.equal(sql(`select count(*) from public.video_sessions where status <> 'ended'`), '1', 'still the same session'); await x.goto(BASE + '/safety/'); await phase(y, 'searching', 8000);
  const z = await person(); await z.goto(BASE + '/video/'); await onboard(z, 'Zoe', 'female'); await Promise.all([phase(z, 'connected'), phase(y, 'connected')]); await z.goto('about:blank'); await y.locator('.peer-note', { hasText: 'Zoe is reconnecting' }).waitFor(); await phase(y, 'searching', 19000); await z.context().close(); await Promise.all([x, y].map(p => p.context().close()));
});

test('emergency: a caller asks for help, staff speak at once without seeing them, then end the chat', async () => {
  const [x, y, a] = await Promise.all([person(), person(), signIn()]); await a.goto(BASE + '/admin/live/'); await Promise.all([x, y].map(p => p.goto(BASE + '/video/'))); await onboard(x, 'Tia', 'female'); await onboard(y, 'Uwe', 'male'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  await x.getByRole('button', { name: 'Report' }).click(); await x.getByRole('button', { name: 'Call our staff' }).click(); await a.locator('tr.help', { hasText: 'Tia asks for help' }).waitFor(); await a.locator('.pill', { hasText: 'In a video call' }).first().waitFor(); await shot(a, 'help'); await x.getByRole('button', { name: 'Cancel' }).click();
  await a.getByRole('button', { name: 'Speak now' }).click(); for (const p of [x, y]) await p.waitForFunction(() => document.querySelector('.staff-pane video')?.videoWidth > 0); await a.locator('small', { hasText: 'Hears you' }).nth(1).waitFor(); assert.equal(await a.locator('.support-panes video').count(), 1, 'staff see only themselves'); await shot(a, 'speak-admin'); await shot(x, 'speak-user');
  await a.fill('.message-input', 'Are you both all right?'); await a.keyboard.press('Enter'); await y.locator('.theirs', { hasText: 'all right' }).waitFor(); await x.fill('.message-input', 'private words'); await x.keyboard.press('Enter'); await y.locator('.theirs', { hasText: 'private words' }).waitFor(); await a.waitForTimeout(500); assert.equal(await a.locator('.bubbles', { hasText: 'private' }).count(), 0, 'nothing reaches staff');
  for (const p of [x, y]) await p.getByRole('button', { name: 'Let them see and hear us' }).click(); await a.waitForFunction(() => { const v = [...document.querySelectorAll('.support-panes video')]; return v.length === 3 && v.every(e => e.videoWidth > 0); });
  await a.getByRole('button', { name: 'End their chat' }).click(); await Promise.all([phase(x, 'ended'), phase(y, 'ended')]); for (const p of [x, y]) { await p.locator('h1', { hasText: 'A moderator ended' }).waitFor(); await p.getByRole('button', { name: 'Find someone new' }).click(); } await x.waitForTimeout(4000); assert.equal(await x.evaluate(() => document.body.dataset.phase), 'searching', 'they are not put back together');
  await Promise.all([x, y, a].map(p => p.context().close())); sql('delete from public.video_queue');
});

test('call screen: menu and chat only when they are useful, next person at once, colours follow the admin', async () => {
  const [x, y] = await Promise.all([person(), person()]); await Promise.all([x, y].map(p => p.goto(BASE + '/video/'))); await onboard(x, 'Kim', 'female');
  const seen = (p, q) => p.evaluate(q => { const e = document.querySelector(q), b = e.getBoundingClientRect(), c = getComputedStyle(e); return c.visibility === 'visible' && +c.opacity > .5 && b.width > 0 && b.bottom > 0 && b.left < innerWidth; }, q);
  await phase(x, 'searching'); await x.waitForTimeout(800); assert.deepEqual([await seen(x, '.top'), await seen(x, '.chat-panel')], [false, false]); assert.equal(await x.locator('.searching button').count(), 0); await shot(x, 'finding');
  await onboard(y, 'Lou', 'male'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]); await x.waitForTimeout(800); assert.deepEqual([await seen(x, '.top'), await seen(x, '.chat-panel')], [false, true]); await shot(x, 'incall');
  const was = await x.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent'));
  const old = sql(`select value::text from public.platform_settings where key = 'theme'`); setting('theme', 'emerald');
  await x.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await x.waitForFunction(w => getComputedStyle(document.documentElement).getPropertyValue('--accent') !== w, was); await x.waitForTimeout(1000); assert.equal((await x.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent'))).trim(), 'rgb(10, 117, 71)'); sql(`update public.platform_settings set value = '${old}' where key = 'theme'`);
  await y.getByRole('button', { name: 'End', exact: true }).click(); await phase(y, 'idle'); await y.waitForTimeout(800); assert.equal(await seen(y, '.top'), true, 'the menu is back'); assert.equal(await seen(y, '.chat-panel'), false); await phase(x, 'searching');
});

test('phones: no page is wider than the screen, admin menu stays slim', async () => {
  const a = await signIn(); await a.setViewportSize({ width: 375, height: 780 }); const wide = [];
  for (const u of ['', 'live/', 'users/', 'reports/', 'support/', 'matching/', 'countries/', 'ips/', 'roles/', 'logs/', 'appearance/', 'ads/', 'branding/', 'settings/']) {
    await a.goto(BASE + '/admin/' + u); await a.locator('.panel, .stats').first().waitFor(); await a.waitForTimeout(350);
    const m = await a.evaluate(() => ({ w: document.documentElement.scrollWidth, side: document.querySelector('.side').offsetHeight, thin: [...document.querySelectorAll('td')].filter(t => t.offsetWidth && t.offsetWidth < 60).length }));
    if (m.w > 375 || m.side > 70 || m.thin) wide.push([u, m]); if (['', 'users/', 'live/'].includes(u)) await shot(a, 'ph-' + (u.slice(0, -1) || 'dash'));
  }
  const p = await person(); await p.setViewportSize({ width: 360, height: 740 });
  for (const u of ['/', '/bn/video/', '/bn/text/', '/bn/random-video-chat-bangladesh/', '/random-video-chat-bangladesh/', '/bn/guides/', '/ar/', '/ar/ometv-alternative/', '/bn/', '/de/', '/alternatives/', '/ometv-alternative/', '/privacy/', '/support/', '/video/', '/text/']) { await p.goto(BASE + u); await p.waitForTimeout(300); const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 360) wide.push([u, w]); }
  assert.deepEqual(wide, []); await p.goto(BASE + '/'); await p.waitForTimeout(500); await shot(p, 'ph-home'); await p.locator('.talks').scrollIntoViewIfNeeded(); await p.waitForTimeout(1200); await shot(p, 'ph-talks');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.locator('.talks').scrollIntoViewIfNeeded(); await p.waitForTimeout(1500); await shot(p, 'talks'); const n = await p.evaluate(() => [...document.querySelectorAll('.talks li')].findIndex(l => l.classList.contains('on'))); await p.locator('.arrow.next').click(); await p.waitForFunction(n => !document.querySelectorAll('.talks li')[n].classList.contains('on'), n);
});

test('admin: delete a user who is online, clear the log', async () => {
  const [x, a] = await Promise.all([person(), signIn()]); await x.goto(BASE + '/video/'); await onboard(x, 'Zapme', 'male'); await phase(x, 'searching'); const id = sql(`select id from public.profiles where display_name = 'Zapme'`);
  await a.goto(BASE + '/admin/users/'); await a.getByLabel('Select Zapme').check(); await a.locator('.picked').waitFor(); await shot(a, 'users-picked'); await a.getByRole('button', { name: 'Delete selected' }).click(); await shot(a, 'users-delete'); await a.getByRole('button', { name: 'Delete account', exact: true }).click(); await a.locator('.toast', { hasText: '1 account deleted' }).waitFor(); await a.getByLabel('Select Zapme').waitFor({ state: 'detached' });
  assert.equal(sql(`select count(*) from public.profiles where id = '${id}'`), '0'); await phase(x, 'idle'); await x.getByRole('button', { name: 'Start', exact: true }).waitFor();
  await a.goto(BASE + '/admin/logs/'); await a.locator('.timeline', { hasText: 'Deleted an account' }).waitFor(); await a.waitForTimeout(500); await shot(a, 'logs'); await a.getByRole('button', { name: 'Clear log' }).click(); await a.selectOption('#log-age', '0'); await a.locator('dialog').getByRole('button', { name: 'Clear log' }).click(); await a.locator('.toast', { hasText: 'removed' }).waitFor(); assert.equal(await a.locator('.timeline li').count(), 1);
});

test('admin: every user can be shown, counted and selected', async () => {
  const a = await signIn(), had = +sql('select count(*) from public.profiles'); sql(`with u as (insert into auth.users (id, instance_id, aud, role, is_anonymous, created_at, updated_at) select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now() from generate_series(1, 120) returning id) insert into public.profiles (id, display_name, created_at) select id, 'Bulk ' || substr(id::text, 1, 5), now() - row_number() over () * interval '1 second' from u`);
  const rows = a.locator('tbody tr'), total = had + 120; await a.goto(BASE + '/admin/users/'); await a.locator('.summary', { hasText: 'There are more' }).waitFor(); assert.equal(await rows.count(), 50);
  await a.getByRole('button', { name: 'Show 50 more' }).click(); await a.locator('.summary', { hasText: 'newest 100' }).waitFor(); await a.getByRole('button', { name: 'Show all' }).click(); await a.locator('.summary', { hasText: `${total} people, all shown` }).waitFor(); assert.equal(await rows.count(), total); assert.equal(await a.locator('.pager button').count(), 0); await shot(a, 'users-all');
  await a.getByLabel('Select first 100').check(); await a.locator('.picked', { hasText: '100 selected' }).waitFor(); await a.getByRole('button', { name: 'Delete selected' }).click(); await a.getByRole('button', { name: 'Delete 100 accounts' }).click(); await a.locator('.toast', { hasText: '100 accounts deleted' }).waitFor(); assert.equal(+sql('select count(*) from public.profiles'), total - 100);
  sql(`delete from auth.users where id in (select id from public.profiles where display_name like 'Bulk %')`);
});

test('admin: fits every window, login is centred, staff are not counted as online', async () => {
  const a = await person(), wrong = []; await a.goto(BASE + '/admin/login/');
  for (const [width, height] of [[390, 844], [768, 1024], [947, 1000]]) { await a.setViewportSize({ width, height }); await a.waitForTimeout(400); const r = await a.locator('.panel').first().evaluate(e => { const b = e.getBoundingClientRect(); return [b.left - (innerWidth - b.right), b.top - (innerHeight - b.bottom)]; }); if (r.some(v => Math.abs(v) > 2)) wrong.push(['login', width, r]); }
  await a.goto(BASE + '/video/'); await onboard(a, 'Myself', 'male'); await phase(a, 'searching'); await a.getByRole('button', { name: 'End', exact: true }).click(); const id = sql(`select id from public.profiles where display_name = 'Myself'`), on = () => sql(`select last_seen_at > now() - interval '75 seconds' from public.user_presence where user_id = '${id}'`); assert.equal(on(), 't');
  const tab = await a.context().newPage(); await tab.goto(BASE + '/admin/login/'); await tab.fill('#email', 'owner@example.test'); await tab.fill('#password', 'correct-horse-9'); await tab.getByRole('button', { name: 'Sign in' }).click(); await tab.waitForURL(BASE + '/admin/'); await tab.waitForTimeout(700); assert.equal(on(), 'f');
  await a.reload(); await a.waitForTimeout(900); assert.equal(on(), 'f', 'still hidden while the public site is open in another tab');
  for (const u of ['', 'live/', 'users/', 'support/', 'matching/', 'countries/', 'roles/', 'settings/']) { await tab.goto(BASE + '/admin/' + u); await tab.locator('main .panel').first().waitFor(); await tab.waitForTimeout(300); for (const width of [768, 920, 1080, 1280]) { await tab.setViewportSize({ width, height: 900 }); await tab.waitForTimeout(80); const cut = await tab.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.scroll')].map(s => s.scrollWidth - s.clientWidth))); if (cut > 2) wrong.push([u, width, cut]); } }
  assert.deepEqual(wrong, []);
});

test('ads: Google only on home pages, our own only between chats and as staff set it', async () => {
  const { readFile } = await import('node:fs/promises'), read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['video/index.html', 'text/index.html', 'profile/index.html', 'support/index.html', 'safety/index.html', 'admin/index.html']) assert.doesNotMatch(await read(f), /ads\.js|googlesyndication|unsafe-eval/, f); assert.match(await read('index.html'), /google-adsense-account" content="ca-pub-\d{16}"/); assert.match(await read('ads.txt'), /^google\.com, pub-\d{16}, DIRECT, f08c47fec0942fa0\n$/);
  // Google: nothing is requested before staff enter the ad unit, then only near the ad.
  const p = await person({ timezoneId: 'Asia/Dhaka' }), asked = []; await p.route('**/pagead2.googlesyndication.com/**', r => { asked.push(r.request().url()); r.fulfill({ contentType: 'text/javascript', body: 'window.adsbygoogle = { loaded: true, push() {} };' }); });
  await p.goto(BASE + '/'); await p.waitForTimeout(600); assert.equal(await p.locator('.ad').isVisible(), false); setting('adsense_slot', '1234567890'); await p.goto(BASE + '/'); await p.locator('.ad').waitFor(); await p.locator('.ad').scrollIntoViewIfNeeded(); await p.locator('ins[data-ad-slot="1234567890"]').waitFor({ state: 'attached' }); assert.ok(asked.length > 0); asked.length = 0; await p.goto(BASE + '/video/'); await p.waitForTimeout(500); assert.equal(asked.length, 0, 'nothing of Google ads on chat pages'); setting('adsense_slot', '');
  // Our own: set up in the console.
  const a = await signIn(); await a.goto(BASE + '/admin/ads/'); const row = t => a.locator('.setting', { has: a.locator('strong', { hasText: new RegExp('^' + t + '$') }) }), put = async (t, v) => { await row(t).locator('input').fill(v); await row(t).getByRole('button', { name: 'Save' }).click(); await a.waitForTimeout(250); };
  await row('Show your own ad').locator('input').check(); await put('Heading', 'Tea from the hills'); await put('Link', 'https://example.com/tea'); await put('After how many skips', '2'); await put('Seconds before it can be closed', '1'); await a.locator('.ad-preview', { hasText: 'Tea from the hills' }).waitFor(); await shot(a, 'ads-admin');
  const [x, y] = await Promise.all([person(), person()]); setting('rematch_alone', true); await Promise.all([x, y].map(p => p.goto(BASE + '/video/'))); await onboard(x, 'Ada', 'female'); await onboard(y, 'Ben', 'male');
  for (const q of [x, y]) { await q.locator('.sponsor', { hasText: 'Tea from the hills' }).waitFor(); assert.equal(await q.locator('.sponsor a').getAttribute('href'), 'https://example.com/tea'); } await shot(x, 'ads-room'); assert.equal(sql('select count(*) from public.video_queue'), '0', 'nobody waits in the queue behind an ad');
  for (const q of [x, y]) await q.getByRole('button', { name: 'Close and meet someone' }).click(); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]); assert.equal(await x.locator('.sponsor').isVisible(), false);
  await x.getByRole('button', { name: 'Next' }).click(); await phase(x, 'searching'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]); // alone, so they meet again
  await x.getByRole('button', { name: 'Next' }).click(); await x.locator('.sponsor').waitFor(); assert.equal(await y.locator('.sponsor').isVisible(), false, 'only the one who skipped twice'); await x.getByRole('button', { name: 'End', exact: true }).click(); await phase(x, 'idle'); await x.waitForTimeout(1500); assert.equal(sql(`select count(*) from public.video_queue where user_id = (select id from public.profiles where display_name = 'Ada')`), '0');
  for (const u of ['/guides/', '/guides/questions-to-ask/', '/support/']) { await p.setViewportSize({ width: 360, height: 740 }); await p.goto(BASE + u); await p.waitForTimeout(250); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, u); }
});

test('header on phones: name and online count never touch, and the count follows the staff settings', async () => {
  const p = await person(); await p.route('**/rpc/bootstrap', async r => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, online: 12345 } }); });
  for (const width of [360, 375, 390, 430, 768]) { await p.setViewportSize({ width, height: 780 }); await p.goto(BASE + '/video/'); await p.locator('.online.ready').waitFor(); await p.locator('.segments label').first().waitFor(); const g = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return [r('.online').left - r('.logo b').right, document.documentElement.scrollWidth - innerWidth, new Set([...document.querySelectorAll('.segments label')].map(l => Math.round(l.getBoundingClientRect().top))).size]; }); assert.ok(g[0] >= 4 && g[1] <= 0 && g[2] === 1, `${width}: ${g}`); if (width === 360) await shot(p, 'header-360'); }
  assert.equal((await p.locator('.logo').first().textContent()).trim(), 'DualStrangers');
  setting('online_min', 20000); await p.goto(BASE + '/video/'); await p.waitForTimeout(700); assert.equal(await p.locator('.online.ready').count(), 0); setting('online_min', 1);
});

test('Bangla: the whole chat is in Bangla, links stay there, and what people write is never translated', async () => {
  const [x, y] = await Promise.all([person(), person()]); await x.goto(BASE + '/bn/video/'); await y.goto(BASE + '/video/'); const fillIn = async (p, name, g, start, go) => { await p.getByRole('button', { name: start, exact: true }).click(); await p.fill('#p-name', name); await p.selectOption('#p-gender', g); await p.fill('#p-age', '27'); await p.check('#p-adult'); await p.getByRole('button', { name: go }).click(); };
  await x.getByRole('button', { name: 'শুরু করুন', exact: true }).waitFor(); await x.waitForTimeout(600); await shot(x, 'bn-lobby'); await fillIn(x, 'Rafi', 'male', 'শুরু করুন', 'এগিয়ে যান'); await fillIn(y, 'Start', 'female', 'Start', 'Continue'); await Promise.all([phase(x, 'connected'), phase(y, 'connected')]);
  await y.fill('.message-input', 'Next'); await y.keyboard.press('Enter'); await x.locator('.theirs p', { hasText: 'Next' }).waitFor(); assert.equal(await x.locator('.peer-card strong').textContent(), 'Start'); await x.waitForTimeout(500); await shot(x, 'bn-call');
  const left = await x.evaluate(() => { const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT), o = new Set(); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (/[A-Za-z]{2}/.test(t) && !/^\d+:\d+/.test(t)) o.add(t); } return [...o].sort(); }); assert.deepEqual(left, ['Next', 'Start']);
  await x.getByRole('button', { name: 'শেষ', exact: true }).click(); await phase(x, 'idle'); for (const u of ['/bn/support/', '/bn/profile/', '/bn/video/']) { await x.goto(BASE + u); await x.waitForTimeout(600); const bad = await x.$$eval('main a[href^="/"], header a[href^="/"]', l => l.map(a => a.getAttribute('href')).filter(h => !h.startsWith('/bn/'))); assert.deepEqual(bad, [], u); }
});
