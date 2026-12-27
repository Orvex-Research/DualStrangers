import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sql, client, guest, account, login, rpc, fails, reset, uuid, sleep } from './helpers.mjs';

test('supabase/setup.sql is the migrations joined', async () => {
  const { readFile, readdir } = await import('node:fs/promises'), dir = new URL('../supabase/migrations/', import.meta.url), parts = [];
  for (const f of (await readdir(dir)).sort()) parts.push(await readFile(new URL(f, dir), 'utf8'));
  assert.ok((await readFile(new URL('../supabase/setup.sql', import.meta.url), 'utf8')).endsWith(parts.join('')));
});

let ownerAccount, owner;
const clean = () => sql(`delete from public.video_queue; delete from public.active_session_members; delete from private.rate_limits; update public.video_sessions set status='ended', ended_at=coalesce(ended_at, now()) where status<>'ended'`);

before(async () => {
  reset();
  ownerAccount = await account('owner@example.test');
  sql(`select private.create_first_owner('owner@example.test', 'Olive')`);
  owner = await login(ownerAccount);
});
beforeEach(clean);

const pair = async (a = {}, b = {}, mode = 'video') => {
  const [x, y] = [await guest({ name: 'Ann', gender: 'female', ...a }), await guest({ name: 'Bob', ...b })];
  assert.equal((await x.search('any', mode)).state, 'searching');
  const m = await y.search('any', mode);
  assert.equal(m.state, 'matched');
  return { x, y, session: m.session, conv: m.session.conversation_id };
};

test('guest: profile is created once, validated, and private', async () => {
  const a = await guest({ onboard: false }), b = await guest();
  await fails(a.search(), 'PROFILE_INCOMPLETE');
  const up = o => rpc(a, 'update_profile', { p_name: 'Zed', p_gender: 'male', p_age: 30, p_bio: '', p_adult: true, ...o });
  await fails(up({ p_name: 'x' }), 'INVALID_NAME');
  await fails(up({ p_name: 'DualStrangers Team' }), 'RESERVED_NAME');
  await fails(up({ p_name: 'A\u200Bdmin' }), 'RESERVED_NAME');
  await fails(up({ p_bio: 'see https://x.test' }), 'NO_LINKS');
  await fails(up({ p_gender: 'robot' }), 'INVALID_GENDER');
  await fails(up({ p_age: null }), 'INVALID_AGE');
  await fails(up({ p_adult: false }), 'ADULT_REQUIRED');
  assert.equal((await up({ p_name: '  <b>Zed</b> ' })).profile.display_name, '<b>Zed</b>'); // stored as text, rendered as text
  await fails(up({ p_gender: 'female' }), 'GENDER_COOLDOWN');
  const { data } = await a.from('profiles').select('id');
  assert.deepEqual(data, [{ id: a.uid }]);
  for (const t of ['user_presence', 'active_session_members']) assert.deepEqual((await b.from(t).select('*')).data, []);
});

test('guest: declaring an age under 18 suspends the account', async () => {
  const a = await guest({ onboard: false });
  assert.equal((await rpc(a, 'update_profile', { p_name: 'Kid', p_gender: 'male', p_age: 16, p_bio: '', p_adult: true })).underage, true);
  await fails(rpc(a, 'update_profile', { p_name: 'Kid', p_gender: 'male', p_age: 20, p_bio: '', p_adult: true }), 'ACCOUNT_SUSPENDED');
});

test('tables refuse every direct write', async () => {
  const a = await guest(), b = await guest();
  const tries = [
    a.from('profiles').update({ status: 'active', display_name: 'Hacked' }).eq('id', b.uid),
    a.from('profiles').update({ display_name: 'Self' }).eq('id', a.uid),
    a.from('conversations').insert({}),
    a.from('conversation_members').insert({ conversation_id: uuid(), user_id: a.uid }),
    a.from('admin_roles').insert({ user_id: a.uid, role: 'owner', display_name: 'me' }),
    a.from('platform_settings').update({ value: true }).eq('key', 'maintenance_mode'),
    a.from('gender_options').delete().eq('code', 'male'),
    a.from('video_queue').insert({ user_id: a.uid, mode: 'video', gender: 'male', seeking: 'any', client_id: uuid() }),
  ];
  for (const t of tries) assert.equal((await t).error?.code, '42501');
});

test('guests see no staff data and cannot call staff functions', async () => {
  const a = await guest();
  for (const t of ['admin_audit_logs', 'admin_roles', 'admin_role_permissions', 'reports', 'country_blocks', 'country_block_attempts', 'ip_blocks', 'staff_joins'])
    assert.deepEqual((await a.from(t).select('*')).data, [], t);
  assert.ok((await a.from('platform_settings').select('key')).data.every(r => !['ice_servers', 'auto_suspend_reports'].includes(r.key)));
  assert.equal(await rpc(a, 'admin_me'), null);
  const calls = { admin_stats: {}, admin_live: {}, admin_users: { p_search: '', p_filter: null, p_gender: null, p_offset: 0 }, admin_user: { p_user: a.uid },
    admin_set_user_status: { p_user: a.uid, p_status: 'banned', p_reason: 'xxxx' }, admin_reset_profile: { p_user: a.uid }, admin_end_session: { p_session: uuid(), p_reason: 'xxxx' },
    admin_reports: { p_status: null, p_offset: 0 }, admin_report_update: { p_id: 1, p_status: 'open', p_note: '' }, admin_save_gender: { p_code: 'zz', p_label: 'Z', p_enabled: true, p_queue: true, p_seek: true, p_sort: 1 },
    admin_delete_gender: { p_code: 'other' }, admin_set_setting: { p_key: 'maintenance_mode', p_value: true }, admin_countries: {}, admin_set_country: { p_code: 'US', p_blocked: true },
    admin_support_inbox: {}, admin_support_accept: { p_request: uuid() }, admin_support_invite: { p_user: a.uid, p_subject: 'abc', p_message: 'x' }, admin_support_withdraw: { p_request: uuid() }, admin_support_join: { p_conv: uuid() },
    admin_staff: {}, admin_assign_role: { p_email: 'x', p_role: 'owner', p_name: 'xx' }, admin_remove_role: { p_user: a.uid }, admin_set_permission: { p_role: 'support', p_permission: 'live.view', p_allowed: true }, admin_logs: { p_offset: 0 }, admin_delete_users: { p_users: [a.uid] }, admin_clear_logs: { p_days: 0 }, admin_connect: { p_a: a.uid, p_b: a.uid }, admin_nudge: { p_user: a.uid, p_mode: 'video' }, admin_join_ask: { p_session: uuid() }, admin_join_state: { p_join: uuid() }, admin_speak: { p_session: uuid() },
    admin_invite_random: { p_gender: null, p_country: null, p_kind: 'text', p_message: 'x' }, admin_set_gender: { p_user: a.uid, p_gender: 'male', p_locked: true }, admin_ip_blocks: {}, admin_set_ip: { p_network: '1.2.3.4', p_blocked: true } };
  for (const [f, args] of Object.entries(calls)) await fails(rpc(a, f, args), 'FORBIDDEN');
  const anon = client();
  for (const [f, args] of Object.entries({ ...calls, enter: {}, admin_me: {}, start_search: { p_mode: 'video', p_seeking: 'any', p_client: uuid() } })) await fails(rpc(anon, f, args), /permission denied/);
  assert.equal((await rpc(anon, 'bootstrap')).blocked, false);
  assert.ok((await a.schema('private').rpc('create_first_owner', { p_email: 'x' })).error);
});

test('matching: preferences on both sides', async () => {
  const man = await guest({ gender: 'male' }), man2 = await guest({ gender: 'male' }), woman = await guest({ gender: 'female' });
  assert.equal((await man.search('female')).state, 'searching');
  assert.equal((await man2.search('any')).state, 'searching');       // man wants a woman
  assert.equal((await woman.search('female')).state, 'searching');   // woman wants a woman
  const m = await woman.search('male');
  assert.equal(m.state, 'matched');
  assert.equal(m.session.peer.gender, 'Male');
  assert.deepEqual(Object.keys(m.session.peer).sort(), ['age', 'avatar_path', 'bio', 'display_name', 'gender', 'id', 'online']);
});

test('matching: video and text queues are separate; the other tab is told it was replaced', async () => {
  const a = await guest(), b = await guest();
  await a.search('any', 'video');
  assert.equal((await b.search('any', 'text')).state, 'searching');
  assert.equal((await rpc(a, 'poll_search', { p_client: uuid() })).state, 'replaced');
});

test('matching: 24 simultaneous searches never double-book anyone', async () => {
  const people = await Promise.all(Array.from({ length: 24 }, (_, i) => guest({ name: `P${i} x`, gender: i % 2 ? 'male' : 'female' })));
  await Promise.all(people.map(p => p.search()));
  const states = await Promise.all(people.map(p => p.poll()));
  assert.ok(states.every(s => s.state === 'matched'), JSON.stringify(states.map(s => s.state)));
  const count = {};
  for (const s of states) count[s.session.id] = (count[s.session.id] ?? 0) + 1;
  assert.equal(Object.keys(count).length, 12);
  assert.ok(Object.values(count).every(n => n === 2));
});

test('matching: skipped pairs stay apart for the cooldown, then can meet again', async () => {
  sql(`update public.platform_settings set value = 'false' where key = 'rematch_alone'`); const { x, y, session } = await pair();
  await rpc(x, 'leave_session', { p_session: session.id, p_reason: 'skip' });
  await x.search(); assert.equal((await y.search()).state, 'searching');
  sql(`update public.video_sessions set ended_at = now() - interval '31 minutes' where id = '${session.id}'`);
  assert.equal((await y.poll()).state, 'matched'); sql(`update public.platform_settings set value = 'true' where key = 'rematch_alone'`);
});

test('matching: after a skip others come first, the same person only when nobody else waits, never after staff parted them', async () => {
  const { x, y, session } = await pair(), older = () => sql(`update public.video_queue set joined_at = now() - interval '5 seconds'`); await rpc(x, 'leave_session', { p_session: session.id, p_reason: 'skip' });
  await x.search(); assert.equal((await y.search()).state, 'searching', 'not at once'); older(); const again = await y.poll(); assert.equal(again.state, 'matched');
  await rpc(x, 'leave_session', { p_session: again.session.id, p_reason: 'skip' }); const z = await guest(); await x.search(); await z.search(); older();
  const other = await rpc(x, 'poll_search', { p_client: x.client }).catch(() => null), mine = sql(`select count(*) from public.active_session_members m join public.active_session_members n on n.session_id = m.session_id and n.user_id <> m.user_id where m.user_id = '${x.uid}' and n.user_id = '${z.uid}'`); assert.equal(mine, '1', 'the new person comes first');
  const p = await pair(); await rpc(owner, 'admin_end_session', { p_session: p.session.id, p_reason: 'test' }); await p.x.search(); await p.y.search(); older(); assert.equal((await p.y.poll()).state, 'searching', 'staff parted them');
});

test('matching: blocked people never meet', async () => {
  const { x, y, conv } = await pair();
  await rpc(x, 'block_peer', { p_conversation: conv });
  sql(`update public.video_sessions set ended_at = now() - interval '9 days', end_reason='end'`);
  await x.search(); assert.equal((await y.search()).state, 'searching');
  assert.equal((await rpc(x, 'list_blocks')).length, 1);
  await rpc(x, 'unblock', { p_user: y.uid });
  assert.equal((await y.poll()).state, 'matched');
});

test('matching: staff switches for gender, "any" and modes', async () => {
  const man = await guest(), woman = await guest({ gender: 'female' });
  const g = (code, q, s) => rpc(owner, 'admin_save_gender', { p_code: code, p_label: code[0].toUpperCase() + code.slice(1), p_enabled: true, p_queue: q, p_seek: s, p_sort: 1 });
  await woman.search('any');
  await g('male', false, true);  await fails(man.search(), 'GENDER_PAUSED');
  await g('male', true, true);   await g('female', false, false);
  await fails(man.search('female'), 'SEEK_DISABLED');
  assert.equal((await man.search('any')).state, 'searching');
  assert.equal((await woman.poll()).state, 'paused');
  await g('female', true, true);
  await rpc(owner, 'admin_set_setting', { p_key: 'any_matching_enabled', p_value: false });
  await fails(man.search('any'), 'SEEK_DISABLED');
  await rpc(owner, 'admin_set_setting', { p_key: 'any_matching_enabled', p_value: true });
  await rpc(owner, 'admin_set_setting', { p_key: 'video_enabled', p_value: false });
  await fails(man.search(), 'MODE_DISABLED');
  await rpc(owner, 'admin_set_setting', { p_key: 'video_enabled', p_value: true });
  await fails(rpc(owner, 'admin_set_setting', { p_key: 'skip_cooldown_minutes', p_value: -1 }), 'INVALID_SETTING');
  await fails(rpc(owner, 'admin_set_setting', { p_key: 'video_enabled', p_value: 'yes' }), 'INVALID_SETTING');
  await fails(rpc(owner, 'admin_set_setting', { p_key: 'ice_servers', p_value: [{ urls: 'https://x' }] }), 'INVALID_SETTING');
  await rpc(owner, 'admin_set_setting', { p_key: 'ice_servers', p_value: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
});

test('matching: balance prefers a different gender and long waits', async () => {
  await rpc(owner, 'admin_set_setting', { p_key: 'prefer_opposite_gender', p_value: true });
  for (let i = 0; i < 4; i++) {
    clean();
    const people = [await guest(), await guest(), await guest(), await guest({ gender: 'female' })], me = await guest();
    // Inserted together so that they are all still waiting when "me" arrives.
    for (const p of people) sql(`insert into public.video_queue (user_id, mode, gender, seeking, client_id) values ('${p.uid}','video',(select gender from public.profiles where id='${p.uid}'),'any',gen_random_uuid())`);
    assert.equal((await me.search('any')).session.peer.gender, 'Female');
  }
  await rpc(owner, 'admin_set_setting', { p_key: 'prefer_opposite_gender', p_value: false });
  clean();
  const early = await guest({ name: 'Early' }), late = await Promise.all([guest(), guest(), guest(), guest()]), me = await guest();
  for (const p of [early, ...late]) sql(`insert into public.video_queue (user_id, mode, gender, seeking, client_id, joined_at) values ('${p.uid}','video','male','any',gen_random_uuid(), now() - interval '${p === early ? 40 : 1} seconds')`);
  assert.equal((await me.search()).session.peer.display_name, 'Early');
});

test('sessions: gender is locked, dead sessions are swept, outsiders have no power', async () => {
  const { x, y, session } = await pair(); const z = await guest();
  sql(`update public.profiles set gender_changed_at = now() - interval '9 days' where id = '${x.uid}'`);
  await fails(rpc(x, 'update_profile', { p_name: 'Ann', p_gender: 'male', p_age: 25, p_bio: '' }), 'IN_SESSION');
  await rpc(z, 'leave_session', { p_session: session.id, p_reason: 'end' });
  assert.equal((await rpc(z, 'session_ping', { p_session: session.id, p_connected: true })).active, false);
  assert.equal((await rpc(x, 'session_ping', { p_session: session.id, p_connected: true })).active, true);
  assert.equal(sql(`select status from public.video_sessions where id='${session.id}'`), 'connected');
  sql(`update public.active_session_members set last_ping_at = now() - interval '2 minutes' where user_id='${y.uid}'; update public.video_sessions set created_at = now() - interval '3 minutes' where id='${session.id}'; select private.housekeeping()`);
  assert.equal(sql(`select status||end_reason from public.video_sessions where id='${session.id}'`), 'endedtimeout');
  assert.equal((await rpc(x, 'session_ping', { p_session: session.id, p_connected: true })).active, false);
});

test('chat: the database has nowhere to put chat text', () => {
  assert.equal(sql(`select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'messages'`), '0');
  assert.equal(sql(`select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('conversations', 'conversation_members') and data_type = 'text'`), '0');
});

test('live totals per country, for staff only', async () => {
  sql('delete from public.user_presence');
  const br = [], jp = await guest({ headers: { 'cf-ipcountry': 'JP' } });
  for (let i = 0; i < 3; i++) br.push(await guest({ headers: { 'cf-ipcountry': 'BR' }, gender: i ? 'male' : 'female' }));
  await br[0].search(); await br[1].search(); await jp.search('any', 'text');
  const s = await rpc(owner, 'admin_stats');
  assert.deepEqual(s.live_countries, [{ country: 'BR', online: 3, video: 2, text: 0, waiting: 0 }, { country: 'JP', online: 1, video: 0, text: 0, waiting: 1 }]);
  assert.deepEqual([s.video_people, s.text_people], [2, 0]);
  assert.ok(!JSON.stringify([await rpc(jp, 'enter'), await rpc(jp, 'bootstrap'), await jp.poll()]).includes('"JP"'), 'visitors never receive a country');
  await rpc(jp, 'delete_account'); for (const b of br) await rpc(b, 'delete_account');
});

test('branding: only staff with settings access can replace pictures', async () => {
  const g = await guest(), png = new Blob([new Uint8Array(50)], { type: 'image/png' }), up = (c, n) => c.storage.from('branding').upload(n, png, { upsert: true, contentType: 'image/png' });
  assert.ok((await up(g, 'logo.png')).error); assert.equal((await up(owner, 'logo.png')).error, null); assert.equal((await up(owner, 'logo.png')).error, null, 'can be replaced');
  assert.ok((await up(owner, 'other.png')).error); await g.storage.from('branding').remove(['logo.png']);
  assert.equal(sql(`select count(*) from storage.objects where bucket_id = 'branding'`), '1');
  await fails(rpc(g, 'admin_log_brand', { p_slot: 'logo', p_action: 'replace' }), 'FORBIDDEN'); await rpc(owner, 'admin_log_brand', { p_slot: 'logo', p_action: 'restore' });
  assert.equal((await owner.storage.from('branding').remove(['logo.png'])).data.length, 1);
});

test('reports: chat is attached only on request; repeated reports suspend', async () => {
  const { x, y, conv } = await pair();
  const copy = [{ mine: true, body: 'hi', at: '2026-01-01T00:00:00Z' }, { mine: false, body: 'rude\u202E', at: 'x', extra: 1 }, 'junk'];
  await rpc(x, 'report_peer', { p_conversation: conv, p_category: 'harassment', p_details: 'no chat', p_messages: null, p_block: false });
  await rpc(x, 'report_peer', { p_conversation: conv, p_category: 'underage', p_details: '', p_messages: copy, p_block: true });
  let r = await rpc(owner, 'admin_reports', { p_status: 'active', p_offset: 0 });
  assert.equal(r[0].category, 'underage'); assert.equal(r[0].evidence[1].body, 'rude'); assert.equal(r[0].evidence[1].from, 'reported'); assert.equal(r[0].evidence.length, 2); assert.equal(r[1].evidence, null);
  assert.equal((await y.poll()).state, 'idle', 'blocking ended the session');
  await rpc(owner, 'admin_report_update', { p_id: r[0].id, p_status: 'resolved', p_note: 'done' });
  await rpc(owner, 'admin_set_setting', { p_key: 'auto_suspend_reports', p_value: 2 });
  const z = await guest(); await y.search(); const m = await z.search(); assert.equal(m.state, 'matched');
  await rpc(z, 'report_peer', { p_conversation: m.session.conversation_id, p_category: 'other', p_details: '', p_messages: null, p_block: false });
  await fails(y.search(), 'ACCOUNT_SUSPENDED');
  sql(`update public.profiles set suspended_until = now() - interval '1 second' where id='${y.uid}'`);
  assert.equal((await y.search()).state, 'searching');
  await fails(rpc(z, 'report_peer', { p_conversation: conv, p_category: 'other', p_details: '', p_messages: copy, p_block: false }), 'NOT_FOUND');
});

test('staff: ban ends the call, needs a reason, and is logged', async () => {
  const { x, y, session } = await pair();
  await fails(rpc(owner, 'admin_set_user_status', { p_user: y.uid, p_status: 'banned', p_reason: '' }), 'REASON_REQUIRED');
  await rpc(owner, 'admin_set_user_status', { p_user: y.uid, p_status: 'banned', p_reason: 'Abuse' });
  assert.equal(sql(`select end_reason from public.video_sessions where id='${session.id}'`), 'moderation');
  await fails(y.search(), 'ACCOUNT_BANNED');
  assert.equal((await rpc(y, 'enter')).profile.status, 'banned');
  await rpc(y, 'support_ask', { p_subject: 'Appeal', p_message: 'Please' });
  await rpc(owner, 'admin_set_user_status', { p_user: y.uid, p_status: 'active', p_reason: '' });
  assert.equal((await y.search()).state, 'searching');
  const logs = (await rpc(owner, 'admin_logs', { p_offset: 0 })).map(l => l.action);
  assert.ok(logs.includes('user.ban') && logs.includes('user.unban'));
  const found = await rpc(owner, 'admin_users', { p_search: y.uid.slice(0, 12), p_filter: null, p_gender: null, p_offset: 0 });
  assert.equal(found[0].id, y.uid);
  assert.equal((await rpc(owner, 'admin_users', { p_search: '%', p_filter: null, p_gender: null, p_offset: 0 })).length, 0);
  assert.equal((await rpc(owner, 'admin_user', { p_user: x.uid })).profile.id, x.uid);
});

test('staff: numbers match the database', async () => {
  await pair(); const w = await guest({ gender: 'other' }); await w.search('other');
  const s = await rpc(owner, 'admin_stats'), l = await rpc(owner, 'admin_live');
  assert.equal(s.guests, +sql('select count(*) from public.profiles')); assert.equal(s.video_live, 1); assert.equal(s.waiting, 1);
  assert.equal(s.genders.find(g => g.code === 'other').waiting, 1); assert.equal(s.days.length, 14);
  assert.equal(l.sessions.length, 1); assert.equal(l.queue[0].id, w.uid); assert.equal(l.online.length, Math.min(300, s.online));
});

test('roles: limits hold', async () => {
  const mk = async (n, role) => { const a = await account(`${n}@example.test`); await rpc(owner, 'admin_assign_role', { p_email: a.email, p_role: role, p_name: n }); return login(a); };
  const sup = await mk('super', 'super_admin'), mod = await mk('moddy', 'moderator'), agent = await mk('agent', 'support'), g = await guest();
  await account('plain@example.test'); await account('plain2@example.test');
  await fails(rpc(sup, 'admin_assign_role', { p_email: 'plain@example.test', p_role: 'super_admin', p_name: 'nope' }), 'FORBIDDEN');
  await fails(rpc(sup, 'admin_assign_role', { p_email: 'owner@example.test', p_role: 'support', p_name: 'nope' }), 'FORBIDDEN');
  await fails(rpc(sup, 'admin_remove_role', { p_user: owner.uid }), 'FORBIDDEN');
  await fails(rpc(sup, 'admin_set_permission', { p_role: 'support', p_permission: 'users.view', p_allowed: true }), 'FORBIDDEN');
  await rpc(sup, 'admin_assign_role', { p_email: 'plain@example.test', p_role: 'support', p_name: 'Pat' });
  await fails(rpc(owner, 'admin_remove_role', { p_user: owner.uid }), 'LAST_OWNER');
  await fails(rpc(owner, 'admin_assign_role', { p_email: 'owner@example.test', p_role: 'moderator', p_name: 'Olive' }), 'LAST_OWNER');
  await fails(rpc(owner, 'admin_set_permission', { p_role: 'support', p_permission: 'settings.manage', p_allowed: true }), /check constraint/);
  await fails(rpc(mod, 'admin_set_setting', { p_key: 'maintenance_mode', p_value: true }), 'FORBIDDEN');
  await fails(rpc(agent, 'admin_set_user_status', { p_user: g.uid, p_status: 'suspended', p_reason: 'nope' }), 'FORBIDDEN');
  await fails(rpc(agent, 'admin_reports', { p_status: null, p_offset: 0 }), 'FORBIDDEN');
  assert.equal((await agent.from('reports').select('*')).data.length, 0);
  await rpc(mod, 'admin_set_user_status', { p_user: g.uid, p_status: 'suspended', p_reason: 'test', p_hours: 1 });
  await rpc(owner, 'admin_set_permission', { p_role: 'moderator', p_permission: 'users.ban', p_allowed: false });
  await fails(rpc(mod, 'admin_set_user_status', { p_user: g.uid, p_status: 'banned', p_reason: 'test' }), 'FORBIDDEN');
  await rpc(owner, 'admin_set_permission', { p_role: 'moderator', p_permission: 'users.ban', p_allowed: true });
  await rpc(owner, 'admin_remove_role', { p_user: mod.uid });
  await fails(rpc(mod, 'admin_stats'), 'FORBIDDEN');
  await fails(rpc(agent, 'enter'), 'STAFF_ACCOUNT');
  assert.throws(() => sql(`select private.create_first_owner('plain2@example.test')`), /already exists/);
});

test('country: blocks by the header Supabase receives from Cloudflare, exempts staff', async () => {
  const fr = await guest({ headers: { 'cf-ipcountry': 'FR' } }), de = await guest({ headers: { 'cf-ipcountry': 'DE' } });
  await rpc(owner, 'admin_set_country', { p_code: 'fr', p_blocked: true, p_reason: 'test' });
  assert.equal((await fr.search()).state, 'searching', 'listed but not enforced yet');
  clean();
  await rpc(owner, 'admin_set_setting', { p_key: 'country_blocking_enabled', p_value: true });
  await fails(fr.search(), 'COUNTRY_BLOCKED'); await fails(rpc(fr, 'enter'), 'COUNTRY_BLOCKED');
  assert.equal((await rpc(client({ 'cf-ipcountry': 'FR' }), 'bootstrap')).blocked, true);
  assert.equal((await rpc(client({ 'cf-ipcountry': 'DE' }), 'bootstrap')).blocked, false);
  assert.equal((await de.search()).state, 'searching');
  clean();
  const c = await rpc(owner, 'admin_countries');
  assert.equal(c.attempts[0].country_code, 'FR'); assert.equal(c.attempts[0].attempts, 1);
  assert.equal((await rpc(client(), 'bootstrap')).blocked, false);
  await rpc(owner, 'admin_set_setting', { p_key: 'block_unknown_country', p_value: true });
  assert.equal((await rpc(client(), 'bootstrap')).blocked, true);
  await rpc(owner, 'admin_stats');
  await rpc(owner, 'admin_set_setting', { p_key: 'block_unknown_country', p_value: false });
  await rpc(owner, 'admin_set_country', { p_code: 'FR', p_blocked: false });
  assert.equal((await fr.search()).state, 'searching');
  await rpc(owner, 'admin_set_setting', { p_key: 'country_blocking_enabled', p_value: false });
});

test('support: consent comes first, staff are always announced', async () => {
  const g = await guest({ name: 'Gina', gender: 'female' }), other = await guest();
  await rpc(owner, 'admin_support_invite', { p_user: g.uid, p_subject: 'Hello', p_message: 'Can we help?' });
  assert.equal((await rpc(g, 'support_state')).conversations.length, 0, 'nothing opens without the visitor');
  const inv = (await rpc(g, 'heartbeat')).invite;
  await fails(rpc(other, 'support_respond', { p_request: inv.id, p_accept: true }), 'NOT_FOUND');
  await rpc(g, 'support_respond', { p_request: inv.id, p_accept: false });
  await fails(rpc(owner, 'admin_support_invite', { p_user: g.uid, p_subject: 'Hello', p_message: 'Again' }), 'INVITE_DECLINED');
  await rpc(g, 'support_ask', { p_subject: 'Camera', p_message: 'It is black' });
  await fails(rpc(g, 'support_ask', { p_subject: 'Camera', p_message: 'x' }), 'SUPPORT_OPEN');
  const box = await rpc(owner, 'admin_support_inbox');
  const conv = await rpc(owner, 'admin_support_accept', { p_request: box.requests.find(q => q.user_id === g.uid).id });
  const list = await rpc(g, 'support_messages_list', { p_conv: conv });
  assert.equal(list[0].body, 'It is black'); assert.match(list[1].body, /Olive .* has joined/);
  await rpc(owner, 'support_send', { p_conv: conv, p_body: 'Hi' });
  await fails(rpc(other, 'support_send', { p_conv: conv, p_body: 'x' }), 'NOT_FOUND');
  await fails(rpc(other, 'support_messages_list', { p_conv: conv }), 'NOT_FOUND');
  assert.equal((await other.from('support_messages').select('*')).data.length, 0);
  await fails(rpc(owner, 'support_video', { p_conv: conv, p_action: 'accept' }), 'INVALID_REQUEST');
  await fails(rpc(g, 'support_video', { p_conv: conv, p_action: 'invite' }), 'INVALID_REQUEST');
  await rpc(owner, 'support_video', { p_conv: conv, p_action: 'invite' });
  await g.search(); await fails(rpc(g, 'support_video', { p_conv: conv, p_action: 'accept' }), 'IN_SESSION');
  await rpc(g, 'stop_search', { p_client: g.tab });
  assert.equal(await rpc(g, 'may_use_turn'), false);
  await rpc(g, 'support_video', { p_conv: conv, p_action: 'accept' });
  assert.equal(await rpc(g, 'may_use_turn'), true);
  await rpc(g, 'support_close', { p_conv: conv });
  await fails(rpc(owner, 'support_send', { p_conv: conv, p_body: 'late' }), 'CHAT_CLOSED');
});

test('realtime: matched people can signal, outsiders cannot join', async () => {
  const { x, y, session } = await pair(); const z = await guest();
  for (const c of [x, y, z]) await c.realtime.setAuth();
  const join = (c, topic, got) => new Promise(res => {
    const ch = c.channel(topic, { config: { private: true } });
    if (got) ch.on('broadcast', { event: '*' }, m => got.push(m));
    ch.subscribe((s, e) => { if (s === 'SUBSCRIBED') res(ch); else if (s !== 'CLOSED') { c.removeChannel(ch); res(null); } });
  });
  const got = [], own = [];
  const [cx, cy, cu, ...denied] = await Promise.all([join(x, `session:${session.id}`), join(y, `session:${session.id}`, got), join(x, `user:${x.uid}`, own),
    join(z, `session:${session.id}`), join(z, `user:${x.uid}`), join(z, 'admin:live')]);
  assert.ok(cx && cy && cu); assert.deepEqual(denied, [null, null, null]);
  await cx.send({ type: 'broadcast', event: 'signal', payload: { hello: 1 } });
  await rpc(owner, 'admin_support_invite', { p_user: x.uid, p_subject: 'ping', p_message: 'ping' });
  for (let i = 0; i < 40 && !(got.length && own.length); i++) await sleep(100);
  assert.equal(got[0]?.payload.hello, 1); assert.equal(own[0]?.event, 'support_invite'); assert.equal(own[0]?.payload.subject, 'ping');
  for (const c of [x, y, z]) await c.removeAllChannels();
});

test('storage: own folder, images only', async () => {
  const a = await guest(), b = await guest(); const file = new Blob([new Uint8Array(200)], { type: 'image/webp' });
  const path = `${a.uid}/${uuid()}.webp`;
  assert.equal((await a.storage.from('avatars').upload(path, file, { contentType: 'image/webp' })).error, null);
  assert.ok((await b.storage.from('avatars').upload(`${a.uid}/${uuid()}.webp`, file, { contentType: 'image/webp' })).error);
  assert.ok((await a.storage.from('avatars').upload(`${a.uid}/${uuid()}.webp`, new Blob(['<script>'], { type: 'text/html' }), { contentType: 'text/html' })).error);
  await rpc(a, 'set_avatar', { p_path: path });
  for (let i = 0; i < 4; i++) await b.storage.from('avatars').upload(`${b.uid}/${uuid()}.webp`, file, { contentType: 'image/webp' });
  assert.equal((await b.storage.from('avatars').upload(`${b.uid}/${uuid()}.webp`, file, { contentType: 'image/webp' })).error, null);
  assert.ok((await b.storage.from('avatars').upload(`${b.uid}/${uuid()}.webp`, file, { contentType: 'image/webp' })).error, 'sixth photo is refused');
  await fails(rpc(b, 'set_avatar', { p_path: path }), 'INVALID_AVATAR');
  await fails(rpc(a, 'set_avatar', { p_path: `${a.uid}/${uuid()}.webp` }), 'INVALID_AVATAR');
  await b.storage.from('avatars').remove([path]);
  assert.equal(sql(`select count(*) from storage.objects where name='${path}'`), '1');
  assert.equal(await rpc(owner, 'admin_reset_profile', { p_user: a.uid }), path);
  assert.equal((await owner.storage.from('avatars').remove([path])).data.length, 1);
});

test('account deletion removes the person; reports survive without them', async () => {
  const { x, y, conv } = await pair();
  await rpc(y, 'report_peer', { p_conversation: conv, p_category: 'scam', p_details: 'keep me', p_messages: null, p_block: false });
  await rpc(x, 'delete_account');
  assert.equal(sql(`select count(*) from auth.users where id='${x.uid}'`), '0');
  assert.equal(sql(`select (reported_id is null)::text || reported_name from public.reports where details='keep me'`), 'trueAnn');
  await fails(rpc(owner, 'delete_account'), 'STAFF_ACCOUNT');
});

test('housekeeping applies retention', async () => {
  const { x, session, conv } = await pair(); await rpc(x, 'leave_session', { p_session: session.id, p_reason: 'end' });
  const old = await guest();
  sql(`update public.conversations set created_at = now() - interval '8 days' where id='${conv}'; update public.user_presence set last_seen_at = now() - interval '91 days' where user_id='${old.uid}'; select private.housekeeping()`);
  assert.equal(sql(`select count(*) from public.conversations where id='${conv}'`), '0');
  assert.equal(sql(`select count(*) from auth.users where id='${old.uid}'`), '0');
  assert.equal(sql(`select count(*) from auth.users where id='${x.uid}'`), '1');
});

const set = (key, value) => rpc(owner, 'admin_set_setting', { p_key: key, p_value: value });

test('country choice: off by default, then respected on both sides', async () => {
  const from = c => ({ headers: { 'cf-ipcountry': c } }), go = (c, country) => rpc(c, 'start_search', { p_mode: 'video', p_seeking: 'any', p_client: c.tab, p_country: country });
  const br = await guest(from('BR')), jp = await guest(from('JP')), br2 = await guest(from('BR'));
  await go(br, 'JP'); assert.equal((await go(br2, 'JP')).state, 'matched', 'ignored while switched off'); clean();
  await set('country_matching_enabled', true);
  await go(br, 'JP'); assert.equal((await go(br2, null)).state, 'searching', 'br wants Japan only');
  assert.equal((await go(jp, 'BR')).state, 'matched'); await set('country_matching_enabled', false);
});

test('ip blocks: connection details for moderators, refusal, limits', async () => {
  const from = ip => ({ headers: { 'cf-connecting-ip': ip, 'user-agent': 'TestPhone/1' } }), a = await guest(from('203.0.113.9')), b = await guest(from('198.51.100.7'));
  const d = (await rpc(owner, 'admin_user', { p_user: a.uid })).device; assert.equal(d.ip, '203.0.113.9'); assert.equal(d.user_agent, 'TestPhone/1');
  const block = (n, on = true) => rpc(owner, 'admin_set_ip', { p_network: n, p_blocked: on, p_reason: 't' });
  await fails(block('nonsense'), 'INVALID_IP'); await fails(block('10.0.0.0/8'), 'IP_TOO_WIDE');
  await block('203.0.113.0/24'); await fails(a.search(), 'IP_BLOCKED'); assert.equal((await rpc(a, 'bootstrap')).why, 'ip'); assert.equal((await b.search()).state, 'searching');
  assert.equal((await rpc(owner, 'admin_ip_blocks')).blocks[0].people, 1); await block('203.0.113.0/24', false); clean(); assert.equal((await a.search()).state, 'searching');
  await rpc(owner, 'admin_assign_role', { p_email: 'agent@example.test', p_role: 'support', p_name: 'agent' }); const agent = await login({ email: 'agent@example.test', password: 'correct-horse-9' });
  assert.equal((await rpc(agent, 'admin_user', { p_user: a.uid })).device.ip, undefined, 'support staff do not see IP addresses');
  sql(`update public.user_presence set last_seen_at = now() - interval '31 days' where user_id = '${a.uid}'; select private.housekeeping()`); assert.equal(sql(`select ip is null from public.user_presence where user_id = '${a.uid}'`), 't');
});

test('word filter: warning, one-hour block, only listed words, can be switched off', async () => {
  const a = await guest(), hit = w => rpc(a, 'filter_hit', { p_word: w });
  assert.deepEqual(await hit('hello'), { blocked: false }); assert.equal((await hit('FUCK')).left, 0); assert.equal((await hit('মাগি')).blocked, true);
  await fails(a.search(), 'ACCOUNT_SUSPENDED');
  const m = +sql(`select round(extract(epoch from suspended_until - now()) / 60) from public.profiles where id = '${a.uid}'`); assert.equal(m, 60);
  await set('word_filter_enabled', false); const b = await guest(); for (let i = 0; i < 4; i++) assert.equal((await rpc(b, 'filter_hit', { p_word: 'fuck' })).blocked, false); await set('word_filter_enabled', true);
});

test('staff connect two waiting people, never against their wishes', async () => {
  const a = await guest(), b = await guest(), idle = await guest(), join = (x, y) => rpc(owner, 'admin_connect', { p_a: x.uid, p_b: y.uid });
  await a.search('female'); await b.search('female'); await fails(join(a, b), 'NOT_COMPATIBLE'); await fails(join(a, idle), 'NOT_WAITING');
  sql(`update public.video_queue set seeking = 'any'`); await join(a, b); assert.equal((await a.poll()).state, 'matched'); assert.equal((await b.poll()).session.peer.id, a.uid);
  await rpc(owner, 'admin_nudge', { p_user: idle.uid, p_mode: 'video' }); await fails(rpc(owner, 'admin_nudge', { p_user: idle.uid, p_mode: 'video' }), 'RATE_LIMITED'); assert.equal((await rpc(idle, 'heartbeat')).notifications, 1);
});

test('staff join a live chat only when both people agree', async () => {
  const { x, y, session } = await pair(), z = await guest(), ask = () => rpc(owner, 'admin_join_ask', { p_session: session.id }), answer = (c, id, v) => rpc(c, 'staff_join_answer', { p_join: id, p_accept: v });
  const can = (c, t) => sql(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${c.uid}"}', false); select private.realtime_write('${t}')`).split('\n').at(-1);
  const id = await ask(), topic = `staff:${id}:${x.uid}`; assert.equal(await ask(), id); assert.equal((await rpc(owner, 'admin_join_state', { p_join: id })).status, 'pending');
  assert.equal(can(owner, topic), 'f'); await fails(answer(z, id, true), 'NOT_FOUND');
  await answer(x, id, true); await answer(x, id, true); assert.equal((await rpc(owner, 'admin_join_state', { p_join: id })).agreed, 1); assert.equal(can(owner, topic), 'f', 'one yes is not enough');
  await answer(y, id, true); assert.equal((await rpc(owner, 'admin_join_state', { p_join: id })).status, 'accepted');
  assert.deepEqual([can(owner, topic), can(x, topic), can(y, topic), can(z, topic)], ['t', 't', 'f', 'f']);
  await rpc(y, 'staff_join_leave', { p_join: id }); assert.equal(can(owner, topic), 'f', 'either person can remove staff');
  const again = await ask(); await answer(x, again, false); await fails(ask(), 'JOIN_DECLINED');
});

test('staff invite someone at random by gender and country; video needs a yes', async () => {
  sql(`delete from public.user_presence`); const g = await guest({ gender: 'female', headers: { 'cf-ipcountry': 'BR' } }); await guest({ headers: { 'cf-ipcountry': 'BR' } });
  const go = (gender, country, kind = 'video') => rpc(owner, 'admin_invite_random', { p_gender: gender, p_country: country, p_kind: kind, p_message: 'Hi' });
  await fails(go('female', 'JP'), 'NOBODY_FREE'); assert.equal((await go('female', 'BR')).id, g.uid); await fails(go('female', 'BR'), 'NOBODY_FREE');
  const inv = (await rpc(g, 'heartbeat')).invite; assert.equal(inv.kind, 'video'); assert.equal(await rpc(g, 'may_use_turn'), false);
  await rpc(g, 'support_respond', { p_request: inv.id, p_accept: true }); assert.equal(await rpc(g, 'may_use_turn'), true);
});

test('gender: voice switch reaches visitors; a corrected gender is locked', async () => {
  const a = await guest(); await rpc(owner, 'admin_save_gender', { p_code: 'male', p_label: 'Male', p_enabled: true, p_queue: true, p_seek: true, p_sort: 10, p_voice: false });
  assert.equal((await rpc(a, 'bootstrap')).genders.find(g => g.code === 'male').voice, false); await rpc(owner, 'admin_save_gender', { p_code: 'male', p_label: 'Male', p_enabled: true, p_queue: true, p_seek: true, p_sort: 10 });
  await rpc(owner, 'admin_set_gender', { p_user: a.uid, p_gender: 'female', p_locked: true }); sql(`update public.profiles set gender_changed_at = now() - interval '9 days' where id = '${a.uid}'`);
  await fails(rpc(a, 'update_profile', { p_name: 'Tester', p_gender: 'male', p_age: 25, p_bio: '' }), 'GENDER_LOCKED');
});

test('staff can speak at once, one way; becoming two-way still needs both', async () => {
  const { x, y, session } = await pair(), z = await guest(), id = await rpc(owner, 'admin_speak', { p_session: session.id }), st = () => rpc(owner, 'admin_join_state', { p_join: id });
  assert.deepEqual([(await st()).status, (await st()).one_way], ['accepted', true]); await rpc(x, 'staff_join_answer', { p_join: id, p_accept: true }); assert.equal((await st()).one_way, true);
  await fails(rpc(z, 'staff_join_answer', { p_join: id, p_accept: true }), 'NOT_FOUND'); await rpc(y, 'staff_join_answer', { p_join: id, p_accept: true }); assert.equal((await st()).one_way, false);
});

test('a pair separated by staff does not meet again at once; help reaches staff', async () => {
  const { x, y, session } = await pair(), z = await guest(); await fails(rpc(z, 'ask_staff_help', { p_session: session.id }), 'NOT_FOUND'); await rpc(x, 'ask_staff_help', { p_session: session.id });
  assert.equal((await owner.from('video_sessions').select('help_by').eq('id', session.id).single()).data.help_by, x.uid); await rpc(x, 'session_away', { p_session: session.id }); await rpc(z, 'session_away', { p_session: session.id });
  await rpc(owner, 'admin_end_session', { p_session: session.id, p_reason: 'test' }); await x.search(); assert.equal((await y.search()).state, 'searching'); assert.equal((await z.search()).state, 'matched');
});

test('cleanup: staff delete accounts for good, only an owner clears the log, and both leave a trace', async () => {
  const a = await guest(), b = await guest(); await rpc(b, 'block_peer', { p_user: a.uid }).catch(() => {});
  const staff = sql(`select user_id from public.admin_roles where role = 'owner' limit 1`);
  const r = await rpc(owner, 'admin_delete_users', { p_users: [a.uid, staff], p_reason: 'test' }); assert.equal(r.deleted, 1); assert.equal(r.skipped, 1, 'staff accounts are never deleted here');
  assert.equal(sql(`select count(*) from auth.users where id = '${a.uid}'`), '0'); assert.equal(sql(`select count(*) from public.profiles where id = '${b.uid}'`), '1');
  await fails(rpc(owner, 'admin_delete_users', { p_users: [] }), 'INVALID_REQUEST');
  assert.equal(sql(`select count(*) from public.admin_audit_logs where action = 'user.delete' and target_id = '${a.uid}'`), '1');
  sql(`insert into public.admin_audit_logs (actor_name, actor_role, action, target_type, target_id, created_at) values ('x', 'system', 'test.old', 'x', 'x', now() - interval '40 days')`);
  assert.equal(await rpc(owner, 'admin_clear_logs', { p_days: 30 }), 1); assert.ok(+sql(`select count(*) from public.admin_audit_logs`) > 1);
  await rpc(owner, 'admin_clear_logs', { p_days: 0 }); assert.equal(sql(`select string_agg(action, ',') from public.admin_audit_logs`), 'logs.clear');
});
