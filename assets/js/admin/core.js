// Admin shell. The server checks the role on every call; hiding menu items here is only for clarity.
import config from '/config.js';
import { empty } from './empty.js';
import { applyTheme } from '../theme.js';
import { countryName, flag } from '../countries.js';
import { h, fill, $, icon, act, toError, toast, dialog, field, select, when } from '../lib.js';

// Its own session, kept only until the tab closes, and separate from any guest session.
if (config.problem) { document.querySelector('main').textContent = 'The site settings are missing or out of date. Reload the page with Ctrl + Shift + R. If this stays, see docs/SETUP.md, step 5.'; throw new Error(config.problem); }
export const sb = supabase.createClient(config.url, config.key, { auth: { storageKey: 'ds-admin', storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
export async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw toError(error); return data; }
export const me = { permissions: [] };
export const can = p => me.permissions.includes(p);
export const ROLES = { owner: 'Owner Admin', super_admin: 'Super Admin', moderator: 'Moderator', support: 'Support Admin' };
const NAV = [['/admin/', 'Dashboard', 'grid', 'live.view'], ['/admin/live/', 'Live Center', 'live', 'live.view'], ['/admin/users/', 'Users', 'user', 'users.view'], ['/admin/reports/', 'Reports', 'flag', 'reports.manage'], ['/admin/support/', 'Support inbox', 'text', 'support.handle'],
  ['/admin/matching/', 'Gender and matching', 'match', 'matching.manage'], ['/admin/countries/', 'Country blocking', 'globe', 'countries.manage'], ['/admin/ips/', 'IP blocks', 'ban', 'users.ban'], ['/admin/roles/', 'Admin roles', 'key', 'staff.assign'], ['/admin/logs/', 'Activity log', 'log', 'audit.view'], ['/admin/appearance/', 'Appearance', 'palette', 'settings.manage'], ['/admin/ads/', 'Ads', 'ads', 'settings.manage'], ['/admin/branding/', 'Branding', 'photo', 'settings.manage'], ['/admin/settings/', 'Settings', 'gear', 'settings.manage']];

function modeButton() {
  const root = document.documentElement, b = h('button.out', { type: 'button', onclick: () => { root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('ds-admin-mode', root.dataset.mode); } catch { /* private mode */ } draw(); } });
  const draw = () => { const dark = root.dataset.mode === 'dark'; b.title = dark ? 'Light mode' : 'Dark mode'; b.setAttribute('aria-label', b.title); fill(b, icon(dark ? 'sun' : 'moon'), h('span', b.title)); }; draw(); return b;
}

// If this browser also has the public site open, its guest is not counted as a visitor.
function hideMe() { try { const id = JSON.parse(localStorage.getItem('ds-guest'))?.user?.id; if (id) sb.rpc('admin_hide_me', { p_guest: id }).then(() => {}, () => {}); } catch { /* no guest here */ } }
export async function admin(title, permission, render) {
  const main = $('#main');
  const { data } = await sb.auth.getSession();
  if (!data.session) return location.replace('/admin/login/?next=' + encodeURIComponent(location.pathname + location.search));
  try {
    const who = await rpc('admin_me'); if (!who) { await sb.auth.signOut({ scope: 'local' }); return location.replace('/admin/login/?denied=1'); }
    Object.assign(me, who); sb.from('platform_settings').select('value').eq('key', 'theme').maybeSingle().then(({ data }) => data && applyTheme(data.value));
    const links = NAV.filter(n => can(n[3])).map(([href, label, ic]) => h('a', { href, 'aria-current': location.pathname === href ? 'page' : null, title: label }, icon(ic), h('span', label)));
    document.body.prepend(h('nav.side', { 'aria-label': 'Admin' }, h('div.name', h('img', { src: '/brand/icon.png', alt: '', width: 32, height: 32 }), h('div', 'DualStrangers', h('small', 'Admin console'))), links, h('div.who', h('span.avatar', me.display_name.charAt(0).toUpperCase()), h('div', me.display_name, h('small', ROLES[me.role]))),
      modeButton(), h('button.out', { type: 'button', onclick: async () => { await sb.auth.signOut({ scope: 'local' }); location.href = '/admin/login/'; } }, icon('out'), h('span', 'Sign out'))));
    if (!can(permission)) return fill(main, h('h1', title), h('p', 'Your role does not include this page.'), links.length ? null : h('p', 'Ask an Owner to give your role some permissions.'));
    const head = h('div.head', h('h1', h('span.glyph', icon(NAV.find(n => n[0] === location.pathname)?.[2] ?? 'live')), title), h('div.row', h('span.fresh'))), body = h('div'); fill(main, head, body);
    hideMe(); setInterval(hideMe, 240000);
    await sb.realtime.setAuth(); await render(body, head); setTimeout(() => main.classList.add('settled'), 900); // later refreshes stay still
  } catch (e) { fill(main, h('h1', title), h('p', toError(e).message), h('button', { type: 'button', onclick: () => location.reload() }, 'Try again')); }
}

// Runs load() now, on every change to the given tables, and every 5 seconds
// (presence has no row events). Overlapping runs are merged.
export async function live(tables, load) {
  let busy = false, again = false, t;
  const run = async () => { if (busy) { again = true; return; } busy = true; try { await load(); const f = $('.fresh'); if (f) f.textContent = 'Live. Updated ' + new Date().toLocaleTimeString(); } catch (e) { const f = $('.fresh'); if (f) f.textContent = 'Update failed: ' + toError(e).message; } finally { busy = false; if (again) { again = false; soon(); } } };
  const soon = () => { clearTimeout(t); t = setTimeout(run, 300); };
  await run();
  let ch = sb.channel('admin:live', { config: { private: true } });
  for (const table of tables) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
  ch.subscribe(); setInterval(() => document.visibilityState === 'visible' && run(), 5000);
  return run;
}

export { countryName };
export const place = c => h('span', flag(c) && flag(c) + ' ', countryName(c));
export const statusPill = s => h('span.pill', { class: { active: 'ok', suspended: 'warn', banned: 'bad' }[s] ?? '' }, { active: 'Active', suspended: 'Suspended', banned: 'Banned', deleted: 'Deleted' }[s] ?? s);
// On phones each row becomes a card; data-label names its values there.
export const table = (heads, rows, none, cls = '') => { for (const row of rows) [...row.children].forEach((c, i) => { c.dataset.label = heads[i] ?? ''; }); return rows.length ? h('div.scroll', { class: cls }, h('table', h('thead', h('tr', heads.map(x => h('th', x)))), h('tbody', rows))) : typeof none === 'string' ? empty('log', none) : none; };
export const userLink = (id, name) => id ? h('button.link', { type: 'button', onclick: act(() => openUser(id)) }, name) : (name ?? 'Deleted user');
export const CATEGORIES = { underage: 'May be under 18', nudity: 'Nudity or sexual content', harassment: 'Harassment', hate: 'Hate', violence: 'Violence or threats', scam: 'Scam or spam', impersonation: 'Impersonation', wrong_gender: 'Not the gender they chose', other: 'Other' };

export async function openUser(id, changed) {
  const u = await rpc('admin_user', { p_user: id }); if (!u) return toast('That account no longer exists.', 'bad');
  const p = u.profile, status = u.active ? 'active' : p.status, again = async () => { d.close(); changed?.(); await openUser(id, changed); };
  const pic = p.avatar_path && sb.storage.from('avatars').getPublicUrl(p.avatar_path).data.publicUrl;
  const d = dialog({ title: p.display_name, body: h('div', pic && h('p', h('img.face', { src: pic, alt: 'Profile photo' })), h('dl', [['ID', h('code', p.id)], ['Status', h('span', statusPill(status), ' ', status === 'suspended' && (p.suspended_until ? 'until ' + when(p.suspended_until) : 'until lifted'))], !u.active && p.status_reason && ['Reason', p.status_reason],
    ['Online', u.online ? 'Yes' : 'Last seen ' + when(u.last_seen_at)], ['Gender and age', [p.gender, p.age].filter(Boolean).join(', ') + (p.gender_locked ? ' (gender locked by staff)' : '') || 'Not set'], ...device(u.device), ['Bio', p.bio || 'None'], ['Account', p.is_guest ? 'Guest' : 'Email account'], ['Joined', when(p.created_at)], ['Chats', u.sessions], ['Blocked by', `${u.blocked_by} people`],
    ['Reports', u.reports.length ? h('span', u.reports.map(r => h('div', `#${r.id} ${CATEGORIES[r.category]}, ${r.status}, ${when(r.created_at)}`))) : 'None']].filter(Boolean).map(([k, v]) => [h('dt', k), h('dd', v)])),
    u.history.length > 0 && h('div', h('h3', 'Moderation history'), u.history.map(x => h('p', h('small', `${when(x.at)}: ${x.action} by ${x.actor}. ${x.details.reason ?? ''}`)))),
    h('div.row', status !== 'active' && (p.status !== 'banned' || can('users.ban')) && can('users.moderate') && h('button.primary', { type: 'button', onclick: act(async () => { await rpc('admin_set_user_status', { p_user: id, p_status: 'active', p_reason: '' }); toast(p.status === 'banned' ? 'Unbanned.' : 'Reinstated.'); await again(); }) }, p.status === 'banned' ? 'Unban' : 'Lift suspension'),
      can('users.moderate') && status === 'active' && h('button', { type: 'button', onclick: () => punish('suspended') }, 'Suspend'), can('users.ban') && status !== 'banned' && h('button.danger', { type: 'button', onclick: () => punish('banned') }, 'Ban'),
      can('users.moderate') && h('button', { type: 'button', onclick: act(async () => { const old = await rpc('admin_reset_profile', { p_user: id }); if (old) await sb.storage.from('avatars').remove([old]); toast('Name, bio and photo removed.'); await again(); }) }, 'Reset name, bio and photo'),
      can('users.moderate') && p.gender && h('button', { type: 'button', onclick: act(fixGender) }, 'Correct gender'), can('users.ban') && h('button.danger', { type: 'button', onclick: () => deleteUsers([{ id, name: p.display_name, banned: p.status === 'banned' }], () => { d.close(); changed?.(); }) }, icon('trash'), 'Delete account'), can('users.ban') && u.device?.ip && h('button', { type: 'button', onclick: () => blockIp(u.device.ip, changed) }, 'Block IP'),
      can('support.handle') && [h('button', { type: 'button', onclick: () => inviteUser(id, p.display_name) }, 'Invite to talk'), u.online && nudge(id)])) });
  async function fixGender() {
    const { data } = await sb.from('gender_options').select('code, label').order('sort_order'), g = select(data.map(x => [x.code, x.label]), p.gender, { id: 'fix-gender' }), lock = h('input#fix-lock', { type: 'checkbox', checked: true });
    dialog({ title: `Correct ${p.display_name}’s gender`, body: h('div.form', h('p', 'Use this after reports that someone chose the wrong gender. Their current chat ends and they are told.'), field('Gender', g), h('label.check', lock, 'Do not let them change it back')), actions: [{ label: 'Cancel' }, { label: 'Save', cls: 'primary', run: async () => { await rpc('admin_set_gender', { p_user: id, p_gender: g.value, p_locked: lock.checked }); toast('Gender corrected.'); await again(); } }] });
  }
  function punish(s) {
    const why = h('textarea#why', { rows: 3, maxlength: 300 }), hours = select([['24', '24 hours'], ['72', '3 days'], ['168', '7 days'], ['720', '30 days'], ['', 'Until lifted']], '24', { id: 'hours' });
    dialog({ title: `${s === 'banned' ? 'Ban' : 'Suspend'} ${p.display_name}`, body: h('div.form', h('p', 'Any chat they are in ends now.'), s === 'suspended' && field('For how long', hours), field('Reason', why, 'The person sees this. It is also kept in the activity log.')), actions: [{ label: 'Cancel' }, { label: s === 'banned' ? 'Ban' : 'Suspend', cls: 'danger', run: async () => { await rpc('admin_set_user_status', { p_user: id, p_status: s, p_reason: why.value, p_hours: s === 'suspended' && hours.value ? +hours.value : null }); toast(s === 'banned' ? 'Banned.' : 'Suspended.'); await again(); } }] });
  }
}
// Removes accounts for good. The server refuses staff accounts and writes every removal to the log.
export function deleteUsers(list, done) {
  const why = h('input#del-why', { maxlength: 300 }), n = list.length, banned = list.some(x => x.banned);
  dialog({ title: n === 1 ? `Delete ${list[0].name}?` : `Delete ${n} accounts?`, body: h('div.form', h('p', 'The profile, photo, settings and support chats are removed for good, and any chat they are in ends now. This cannot be undone. Reports about them stay in Reports.'), h('p.callout', banned ? 'This includes a banned account. Deleting it lifts the ban, so the person can come back as a new guest.' : 'A deleted guest can come back as a new guest. To keep someone out, use Ban or Block IP instead.'), field('Reason', why, 'Optional. Kept in the activity log.')),
    actions: [{ label: 'Cancel' }, { label: n === 1 ? 'Delete account' : `Delete ${n} accounts`, cls: 'danger', run: async () => { const r = await rpc('admin_delete_users', { p_users: list.map(x => x.id), p_reason: why.value }); if (r.files.length) await sb.storage.from('avatars').remove(r.files); toast(`${r.deleted} ${r.deleted === 1 ? 'account' : 'accounts'} deleted.${r.skipped ? ` ${r.skipped} skipped, such as staff accounts.` : ''}`); done?.(); } }] });
}
// Plain words for a browser's user agent.
export function browserName(ua = '') { const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '', b = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : ''; return [os, b].filter(Boolean).join(', ') || 'Unknown'; }
const device = d => d ? [['Country', place(d.country)], d.ip && ['IP address', h('code', d.ip)], 'user_agent' in d && ['Device', h('span', browserName(d.user_agent ?? ''), h('div', h('small', d.user_agent)))], d.battery != null && ['Battery', d.battery + '%']] : [];
export function blockIp(ip = '', done) {
  const net = h('input#ip-net', { value: ip, placeholder: '203.0.113.9 or 203.0.113.0/24' }), why = h('input#ip-why', { maxlength: 200 }), hours = select([['24', '24 hours'], ['168', '7 days'], ['720', '30 days'], ['', 'Until removed']], '168', { id: 'ip-hours' });
  dialog({ title: 'Block an IP address', body: h('div.form', h('p', 'Everyone on this address loses access and their chats end. Mobile networks share one address between many people, so prefer a short time.'), field('Address or range', net), field('For how long', hours), field('Reason', why)), actions: [{ label: 'Cancel' }, { label: 'Block', cls: 'danger', run: async () => { await rpc('admin_set_ip', { p_network: net.value.trim(), p_blocked: true, p_reason: why.value, p_hours: hours.value ? +hours.value : null }); toast('Blocked.'); done?.(); } }] });
}
export const nudge = id => h('button', { type: 'button', onclick: act(async () => { await rpc('admin_nudge', { p_user: id, p_mode: 'video' }); toast('They were invited to start a video chat.'); }) }, 'Suggest a video chat');
export function inviteUser(id, name, done) {
  const kind = select([['text', 'Text chat'], ['video', 'Video call']], 'text', { id: 'i-kind' }), message = h('textarea#i-message', { rows: 3, maxlength: 1000 });
  dialog({ title: `Invite ${name} to talk with you`, body: h('div.form', h('p', 'They see an official invitation with your name and can accept or decline. A chat with a stranger is not interrupted. A declined invitation cannot be repeated for 24 hours.'), field('How', kind), field('Message', message, 'Say who you are and why you are writing.')), actions: [{ label: 'Cancel' }, { label: 'Send invitation', cls: 'primary', run: async () => { await rpc('admin_support_invite', { p_user: id, p_subject: 'Message from the DualStrangers team', p_message: message.value, ...(kind.value === 'video' ? { p_kind: 'video' } : {}) }); toast('Invitation sent. The conversation opens in Support inbox if they accept.'); done?.(); } }] });
}
export function settingRow(s, onsaved) {
  const save = async v => { await rpc('admin_set_setting', { p_key: s.key, p_value: v }); s.value = v; toast('Saved.'); onsaved?.(); };
  let control;
  if (s.kind === 'bool') { const box = h('input', { type: 'checkbox', checked: s.value, 'aria-label': s.label, onchange: async () => { box.disabled = true; try { await save(box.checked); } catch (e) { box.checked = !box.checked; toast(e.message, 'bad'); } box.disabled = false; } }); control = h('div.row', h('span.switch', box, h('span'))); }
  else if (s.kind === 'ice') { const t = h('textarea', { rows: 5, 'aria-label': s.label, spellcheck: 'false' }); t.value = JSON.stringify(s.value, null, 1); control = h('div.wide.form', t, h('div', h('button', { type: 'button', onclick: act(async () => { let v; try { v = JSON.parse(t.value); } catch { return toast('That is not valid JSON.', 'bad'); } await save(v); }) }, 'Save servers'))); }
  else if (s.max_value > 200 && s.kind === 'text') { const t = h('textarea', { rows: 6, maxlength: s.max_value, 'aria-label': s.label }); t.value = s.value; control = h('div.wide.form', t, h('div', h('button', { type: 'button', onclick: act(() => save(t.value.trim())) }, 'Save list'))); }
  else { const i = h('input', { type: s.kind === 'int' ? 'number' : 'text', value: s.value, min: s.min_value, max: s.max_value, maxlength: s.kind === 'text' ? s.max_value : null, 'aria-label': s.label }); control = h('form.row', { onsubmit: act(() => save(s.kind === 'int' ? (Number.isFinite(i.valueAsNumber) ? i.valueAsNumber : null) : i.value.trim())) }, i, h('button', { type: 'submit' }, 'Save')); }
  return h('div.setting', h('div', h('strong', s.label), h('small', s.help)), control);
}
export async function settings(section) { const { data, error } = await sb.from('platform_settings').select('*').in('section', [section].flat()).order('sort_order'); if (error) throw toError(error); return data; }
