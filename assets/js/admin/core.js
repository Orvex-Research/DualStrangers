// Admin shell. The server checks the role on every call; hiding menu items here is only for clarity.
import config from '/config.js';
import { h, fill, $, icon, act, toError, toast, dialog, field, select, when } from '../lib.js';

// Its own session, kept only until the tab closes, and separate from any guest session.
if (config.problem) { document.querySelector('main').textContent = 'The site settings are missing or out of date. Reload the page with Ctrl + Shift + R. If this stays, see docs/SETUP.md, step 5.'; throw new Error(config.problem); }
export const sb = supabase.createClient(config.url, config.key, { auth: { storageKey: 'ds-admin', storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
export async function rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw toError(error); return data; }
export const me = { permissions: [] };
export const can = p => me.permissions.includes(p);
export const ROLES = { owner: 'Owner Admin', super_admin: 'Super Admin', moderator: 'Moderator', support: 'Support Admin' };
const NAV = [['/admin/', 'Dashboard', 'grid', 'live.view'], ['/admin/live/', 'Live Center', 'live', 'live.view'], ['/admin/users/', 'Users', 'user', 'users.view'], ['/admin/reports/', 'Reports', 'flag', 'reports.manage'], ['/admin/support/', 'Support inbox', 'text', 'support.handle'],
  ['/admin/matching/', 'Gender and matching', 'match', 'matching.manage'], ['/admin/countries/', 'Country blocking', 'globe', 'countries.manage'], ['/admin/roles/', 'Admin roles', 'key', 'staff.assign'], ['/admin/logs/', 'Activity log', 'log', 'audit.view'], ['/admin/branding/', 'Branding', 'photo', 'settings.manage'], ['/admin/settings/', 'Settings', 'gear', 'settings.manage']];

export async function admin(title, permission, render) {
  const main = $('#main');
  const { data } = await sb.auth.getSession();
  if (!data.session) return location.replace('/admin/login/?next=' + encodeURIComponent(location.pathname + location.search));
  try {
    const who = await rpc('admin_me'); if (!who) { await sb.auth.signOut({ scope: 'local' }); return location.replace('/admin/login/?denied=1'); }
    Object.assign(me, who);
    const links = NAV.filter(n => can(n[3])).map(([href, label, ic]) => h('a', { href, 'aria-current': location.pathname === href ? 'page' : null, title: label }, icon(ic), h('span', label)));
    document.body.prepend(h('nav.side', { 'aria-label': 'Admin' }, h('div.name', h('img', { src: '/brand/icon.png', alt: '', width: 32, height: 32 }), h('div', 'DualStrangers', h('small', 'Admin console'))), links, h('div.who', me.display_name, h('small', ROLES[me.role])),
      h('button.out', { type: 'button', onclick: async () => { await sb.auth.signOut({ scope: 'local' }); location.href = '/admin/login/'; } }, icon('out'), h('span', 'Sign out'))));
    if (!can(permission)) return fill(main, h('h1', title), h('p', 'Your role does not include this page.'), links.length ? null : h('p', 'Ask an Owner to give your role some permissions.'));
    const head = h('div.head', h('h1', title), h('div.row', h('span.fresh'))), body = h('div'); fill(main, head, body);
    await sb.realtime.setAuth(); await render(body, head);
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

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = c => { if (!c || c === 'XX') return 'Unknown'; if (c === 'T1') return 'Tor network'; try { return regions.of(c); } catch { return c; } };
export const statusPill = s => h('span.pill', { class: { active: 'ok', suspended: 'warn', banned: 'bad' }[s] ?? '' }, { active: 'Active', suspended: 'Suspended', banned: 'Banned', deleted: 'Deleted' }[s] ?? s);
export const table = (heads, rows, empty) => rows.length ? h('div.scroll', h('table', h('thead', h('tr', heads.map(x => h('th', x)))), h('tbody', rows))) : h('p.none', empty);
export const userLink = (id, name) => id ? h('button.link', { type: 'button', onclick: act(() => openUser(id)) }, name) : (name ?? 'Deleted user');
export const CATEGORIES = { underage: 'May be under 18', nudity: 'Nudity or sexual content', harassment: 'Harassment', hate: 'Hate', violence: 'Violence or threats', scam: 'Scam or spam', impersonation: 'Impersonation', other: 'Other' };

export async function openUser(id, changed) {
  const u = await rpc('admin_user', { p_user: id }); if (!u) return toast('That account no longer exists.', 'bad');
  const p = u.profile, status = u.active ? 'active' : p.status, again = async () => { d.close(); changed?.(); await openUser(id, changed); };
  const pic = p.avatar_path && sb.storage.from('avatars').getPublicUrl(p.avatar_path).data.publicUrl;
  const d = dialog({ title: p.display_name, body: h('div', pic && h('p', h('img.face', { src: pic, alt: 'Profile photo' })), h('dl', [['ID', h('code', p.id)], ['Status', h('span', statusPill(status), ' ', status === 'suspended' && (p.suspended_until ? 'until ' + when(p.suspended_until) : 'until lifted'))], !u.active && p.status_reason && ['Reason', p.status_reason],
    ['Online', u.online ? 'Yes' : 'Last seen ' + when(u.last_seen_at)], ['Gender and age', [p.gender, p.age].filter(Boolean).join(', ') || 'Not set'], ['Bio', p.bio || 'None'], ['Account', p.is_guest ? 'Guest' : 'Email account'], ['Joined', when(p.created_at)], ['Chats', u.sessions], ['Blocked by', `${u.blocked_by} people`],
    ['Reports', u.reports.length ? h('span', u.reports.map(r => h('div', `#${r.id} ${CATEGORIES[r.category]}, ${r.status}, ${when(r.created_at)}`))) : 'None']].filter(Boolean).map(([k, v]) => [h('dt', k), h('dd', v)])),
    u.history.length > 0 && h('div', h('h3', 'Moderation history'), u.history.map(x => h('p', h('small', `${when(x.at)}: ${x.action} by ${x.actor}. ${x.details.reason ?? ''}`)))),
    h('div.row', status !== 'active' && (p.status !== 'banned' || can('users.ban')) && can('users.moderate') && h('button.primary', { type: 'button', onclick: act(async () => { await rpc('admin_set_user_status', { p_user: id, p_status: 'active', p_reason: '' }); toast(p.status === 'banned' ? 'Unbanned.' : 'Reinstated.'); await again(); }) }, p.status === 'banned' ? 'Unban' : 'Lift suspension'),
      can('users.moderate') && status === 'active' && h('button', { type: 'button', onclick: () => punish('suspended') }, 'Suspend'), can('users.ban') && status !== 'banned' && h('button.danger', { type: 'button', onclick: () => punish('banned') }, 'Ban'),
      can('users.moderate') && h('button', { type: 'button', onclick: act(async () => { const old = await rpc('admin_reset_profile', { p_user: id }); if (old) await sb.storage.from('avatars').remove([old]); toast('Name, bio and photo removed.'); await again(); }) }, 'Reset name, bio and photo'),
      can('support.handle') && h('button', { type: 'button', onclick: () => inviteUser(id, p.display_name) }, 'Invite to support'))) });
  function punish(s) {
    const why = h('textarea#why', { rows: 3, maxlength: 300 }), hours = select([['24', '24 hours'], ['72', '3 days'], ['168', '7 days'], ['720', '30 days'], ['', 'Until lifted']], '24', { id: 'hours' });
    dialog({ title: `${s === 'banned' ? 'Ban' : 'Suspend'} ${p.display_name}`, body: h('div.form', h('p', 'Any chat they are in ends now.'), s === 'suspended' && field('For how long', hours), field('Reason', why, 'The person sees this. It is also kept in the activity log.')), actions: [{ label: 'Cancel' }, { label: s === 'banned' ? 'Ban' : 'Suspend', cls: 'danger', run: async () => { await rpc('admin_set_user_status', { p_user: id, p_status: s, p_reason: why.value, p_hours: s === 'suspended' && hours.value ? +hours.value : null }); toast(s === 'banned' ? 'Banned.' : 'Suspended.'); await again(); } }] });
  }
}
export function inviteUser(id, name, done) {
  const subject = h('input#i-subject', { maxlength: 80, value: 'Message from DualStrangers support' }), message = h('textarea#i-message', { rows: 3, maxlength: 1000 });
  dialog({ title: `Invite ${name} to a support chat`, body: h('div.form', h('p', 'They see an official invitation and can accept or decline. If they are in a chat with a stranger, it is not interrupted. A declined invitation cannot be repeated for 24 hours.'), field('Subject', subject), field('Message', message, 'Say who you are and why you are writing.')), actions: [{ label: 'Cancel' }, { label: 'Send invitation', cls: 'primary', run: async () => { await rpc('admin_support_invite', { p_user: id, p_subject: subject.value, p_message: message.value }); toast('Invitation sent.'); done?.(); } }] });
}
export function settingRow(s, onsaved) {
  const save = async v => { await rpc('admin_set_setting', { p_key: s.key, p_value: v }); s.value = v; toast('Saved.'); onsaved?.(); };
  let control;
  if (s.kind === 'bool') { const box = h('input', { type: 'checkbox', checked: s.value, 'aria-label': s.label, onchange: async () => { box.disabled = true; try { await save(box.checked); } catch (e) { box.checked = !box.checked; toast(e.message, 'bad'); } box.disabled = false; } }); control = h('div.row', h('span.switch', box, h('span'))); }
  else if (s.kind === 'ice') { const t = h('textarea', { rows: 5, 'aria-label': s.label, spellcheck: 'false' }); t.value = JSON.stringify(s.value, null, 1); control = h('div.wide.form', t, h('div', h('button', { type: 'button', onclick: act(async () => { let v; try { v = JSON.parse(t.value); } catch { return toast('That is not valid JSON.', 'bad'); } await save(v); }) }, 'Save servers'))); }
  else { const i = h('input', { type: s.kind === 'int' ? 'number' : 'text', value: s.value, min: s.min_value, max: s.max_value, maxlength: s.kind === 'text' ? s.max_value : null, 'aria-label': s.label }); control = h('form.row', { onsubmit: act(() => save(s.kind === 'int' ? (Number.isFinite(i.valueAsNumber) ? i.valueAsNumber : null) : i.value.trim())) }, i, h('button', { type: 'submit' }, 'Save')); }
  return h('div.setting', h('div', h('strong', s.label), h('small', s.help)), control);
}
export async function settings(section) { const { data, error } = await sb.from('platform_settings').select('*').in('section', [section].flat()).order('sort_order'); if (error) throw toError(error); return data; }
