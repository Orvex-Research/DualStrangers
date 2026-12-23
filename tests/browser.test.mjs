// Drives the real pages in Chromium with fake cameras. SHOTS=dir also saves screenshots.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './server.mjs';
import { URL_, KEY, sql, account, reset } from './helpers.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = 'http://127.0.0.1:4173', problems = []; let server, browser;
const shot = async (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

async function person(options = {}) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 }, ...options }), page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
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

test('public pages load with no errors, and 404 works', async () => {
  const p = await person();
  for (const [u, h1] of [['/', /never have met/], ['/safety/', /Safety/], ['/privacy/', /Privacy/], ['/terms/', /Terms/], ['/video/', /Random video/], ['/text/', /Random text/], ['/messages/', /Messages/], ['/profile/', /Your profile/], ['/support/', /support/]]) {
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
  await b.locator('.theirs p', { hasText: 'onerror' }).waitFor(); await a.locator('.tick', { hasText: 'Read' }).waitFor(); await shot(b, 'mobile-chat');
  await b.getByRole('button', { name: 'Close chat' }).click(); await shot(a, 'connected'); await shot(b, 'mobile-connected');
  await a.getByRole('button', { name: 'Camera off' }).click(); await b.locator('.peer-note', { hasText: 'Camera off' }).waitFor();
  await a.getByRole('button', { name: 'Next' }).click(); await phase(a, 'searching'); await phase(b, 'searching');
  await a.waitForTimeout(3500); assert.equal(await a.evaluate(() => document.body.dataset.phase), 'searching', 'a skipped pair is not matched again');
  const c = await person(); await c.goto(BASE + '/video/'); await onboard(c, 'Cid', 'male');
  await phase(c, 'connected'); await Promise.any([a, b].map(p => phase(p, 'connected')));
  await c.getByRole('button', { name: 'Stop' }).click(); await phase(c, 'idle');
  assert.equal(await c.evaluate(() => document.querySelector('video.local').srcObject), null, 'the camera is released');
  await Promise.all([a, b, c].map(p => p.context().close()));
  sql(`delete from public.video_queue`);
});

test('text: both save the chat and continue in Messages; closing the tab ends a session', async () => {
  const [a, b] = [await person(), await person()]; await Promise.all([a, b].map(p => p.goto(BASE + '/text/')));
  await onboard(a, 'Dee', 'female'); await onboard(b, 'Eli', 'male'); await Promise.all([phase(a, 'connected'), phase(b, 'connected')]);
  await a.fill('.message-input', 'hello there'); await a.keyboard.press('Enter'); await b.locator('.theirs p', { hasText: 'hello there' }).waitFor();
  await b.fill('.message-input', 'x'); await a.locator('.typing').waitFor(); await shot(a, 'text');
  for (const p of [a, b]) await p.getByRole('button', { name: 'Stay in touch' }).click();
  await a.goto(BASE + '/messages/'); await phase(b, 'ended');
  assert.match(sql(`select end_reason from public.video_sessions where mode='text' order by created_at desc limit 1`), /end/);
  await a.locator('.convos button').first().click(); await a.locator('.mine p', { hasText: 'hello there' }).waitFor();
  await a.fill('.message-input', 'still here'); await a.keyboard.press('Enter'); await shot(a, 'messages');
  await b.locator('.theirs p', { hasText: 'still here' }).waitFor();
  await b.getByRole('button', { name: 'Report' }).click(); await b.selectOption('#r-cat', 'scam'); await b.check('#r-attach'); await shot(b, 'report'); await b.getByRole('button', { name: 'Send report' }).click();
  await b.locator('.toast', { hasText: 'Report sent' }).waitFor();
  await Promise.all([a, b].map(p => p.context().close()));
});

test('profile: photo upload, under-18 refusal, deletion', async () => {
  const p = await person(); await p.goto(BASE + '/text/'); await onboard(p, 'Fay', 'female'); await phase(p, 'searching'); await p.getByRole('button', { name: 'Stop' }).click(); await phase(p, 'idle');
  await p.goto(BASE + '/profile/'); await p.locator('#p-name').waitFor(); const id = await p.locator('main code').textContent();
  const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 500; c.height = 300; c.getContext('2d').fillRect(0, 0, 500, 300); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await p.setInputFiles('#p-photo', { name: 'me.png', mimeType: 'image/png', buffer: png }); await p.locator('.photo img.avatar').waitFor();
  assert.ok(await p.waitForFunction(() => document.querySelector('.photo img.avatar').naturalWidth === 320));
  await p.getByRole('button', { name: 'Delete my account' }).click(); await p.fill('#del', 'DELETE'); await p.getByRole('button', { name: 'Delete account' }).click(); await p.waitForURL(BASE + '/');
  assert.equal(sql(`select count(*) from public.profiles where display_name='Fay'`), '0'); assert.equal(sql(`select count(*) from storage.objects where name like '${id}/%'`), '0');
  await p.goto(BASE + '/text/'); await onboard(p, 'Kid', 'male', 16); await p.locator('h2', { hasText: 'suspended' }).waitFor();
  await p.context().close();
});

test('admin: locked out without a role, every page works, support with consent and video', async () => {
  const g = await person(), a = await person(); await g.goto(BASE + '/video/'); await onboard(g, 'Gil', 'male'); await phase(g, 'searching');
  await a.goto(BASE + '/admin/users/'); await a.waitForURL(/admin\/login/); await shot(a, 'admin-login');
  await a.fill('#email', 'owner@example.test'); await a.fill('#password', 'wrong-one'); await a.getByRole('button', { name: 'Sign in' }).click(); await a.locator('.toast.bad').waitFor();
  await a.fill('#password', 'correct-horse-9'); await a.getByRole('button', { name: 'Sign in' }).click(); await a.waitForURL(/admin\/users/); await a.getByRole('button', { name: 'Gil' }).waitFor();
  for (const u of ['', 'matching/', 'countries/', 'reports/', 'roles/', 'logs/', 'settings/', 'support/', 'users/', 'live/']) { await a.goto(BASE + '/admin/' + u); await a.locator('main .panel').first().waitFor(); await a.waitForTimeout(400); assert.equal(await a.locator('.fresh', { hasText: 'failed' }).count(), 0, u); await shot(a, 'admin_' + u.replace('/', '')); }
  await a.locator('tr', { hasText: 'Gil' }).getByRole('button', { name: 'Invite to support' }).click(); await a.fill('#i-message', 'Hi, this is Olive.'); await a.getByRole('button', { name: 'Send invitation' }).click();
  await g.locator('.official', { hasText: 'Olive' }).waitFor(); assert.equal(await g.evaluate(() => document.body.dataset.phase), 'searching', 'the visitor is not interrupted'); await shot(g, 'invite');
  await g.getByRole('button', { name: 'Stop' }).click(); await phase(g, 'idle'); await g.getByRole('button', { name: 'Accept' }).click(); await g.locator('.staff', { hasText: 'DualStrangers staff' }).waitFor();
  await a.goto(BASE + '/admin/support/'); await a.locator('.desk li button').first().click(); await a.fill('.message-input', 'How can I help?'); await a.keyboard.press('Enter'); await g.locator('.theirs', { hasText: 'How can I help?' }).waitFor();
  await g.fill('.message-input', 'My camera'); await g.keyboard.press('Enter'); await a.locator('.theirs', { hasText: 'My camera' }).waitFor();
  await a.getByRole('button', { name: 'Invite to video' }).click(); await g.locator('.consent').waitFor(); await shot(g, 'consent'); assert.equal(await g.locator('.support-call').count(), 0);
  await g.getByRole('button', { name: 'Accept and turn on camera' }).click(); await a.getByRole('button', { name: 'Start video now' }).click();
  for (const p of [a, g]) { await p.locator('.call-status', { hasText: 'Connected' }).waitFor({ timeout: 20000 }); await p.waitForFunction(() => document.querySelector('.support-call video').videoWidth > 0); }
  await shot(a, 'admin-support-call'); await shot(g, 'support-call');
  await g.getByRole('button', { name: 'End call' }).click(); await a.locator('.support-call').waitFor({ state: 'detached' });
  await a.goto(BASE + '/admin/users/'); await a.getByRole('button', { name: 'Gil' }).click(); await a.getByRole('button', { name: 'Ban' }).click(); await a.fill('#why', 'Test ban'); await a.locator('dialog', { has: a.locator('#why') }).getByRole('button', { name: 'Ban', exact: true }).click(); await a.locator('dialog .pill.bad').waitFor(); await shot(a, 'admin-user');
  await g.goto(BASE + '/video/'); await g.locator('h1', { hasText: 'banned' }).waitFor();
  await Promise.all([a, g].map(p => p.context().close()));
});

test('blocked country sees only a notice', async () => {
  sql(`insert into public.country_blocks (country_code) values ('FR'); update public.platform_settings set value='true' where key='country_blocking_enabled'`);
  const p = await person({ extraHTTPHeaders: { 'cf-ipcountry': 'FR' } });
  await p.route(URL_ + '/**', r => r.continue({ headers: { ...r.request().headers(), 'cf-ipcountry': 'FR' } })); await p.goto(BASE + '/'); await p.locator('h1', { hasText: 'Not available' }).waitFor();
  sql(`update public.platform_settings set value='false' where key='country_blocking_enabled'; delete from public.country_blocks`); await p.context().close();
});

test('CAPTCHA: with a site key, guests and staff both send a token (Turnstile itself is simulated)', async () => {
  const p = await person(), sent = [];
  await p.route('**/config.js', async r => { const x = await r.fetch(); return r.fulfill({ response: x, body: (await x.text()).replace("turnstileSiteKey: ''", "turnstileSiteKey: 'k'") }); });
  await p.route('https://challenges.cloudflare.com/**', r => r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile = { render: (e, o) => setTimeout(() => o.callback("tok"), 50) }' }));
  p.on('request', r => /auth\/v1\/(signup|token)/.test(r.url()) && r.method() === 'POST' && sent.push(r.postDataJSON().gotrue_meta_security?.captcha_token));
  await p.goto(BASE + '/text/'); await p.getByRole('button', { name: 'Start', exact: true }).waitFor();
  await p.goto(BASE + '/admin/login/'); await p.fill('#email', 'owner@example.test'); await p.fill('#password', 'correct-horse-9'); await p.getByRole('button', { name: 'Sign in' }).click(); await p.waitForURL(BASE + '/admin/');
  assert.deepEqual(sent, ['tok', 'tok']); await p.context().close();
});

test('no page errors, CSP violations or console errors anywhere', () => assert.deepEqual(problems, []));
