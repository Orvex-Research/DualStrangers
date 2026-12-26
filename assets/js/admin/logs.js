import { h, fill, act, when, icon, dialog, field, select, toast } from '../lib.js';
import { empty } from './empty.js';
import { admin, rpc, me, ROLES } from './core.js';
let offset = 0;
const SAY = { 'user.ban': 'Banned a user', 'user.unban': 'Lifted a ban', 'user.suspend': 'Suspended a user', 'user.reinstate': 'Lifted a suspension', 'user.delete': 'Deleted an account', 'user.gender': 'Corrected a gender', 'user.nudge': 'Suggested a video chat', 'user.reset_profile': 'Reset a profile', 'session.end': 'Ended a chat', 'session.speak': 'Spoke to a chat', 'session.join_ask': 'Asked to join a chat', 'session.joined': 'Joined a chat with consent', 'setting.update': 'Changed a setting', 'staff.assign': 'Gave a staff role', 'staff.remove': 'Removed a staff role', 'staff.permission': 'Changed a permission', 'staff.first_owner': 'Created the first owner', 'support.accept': 'Accepted a support request', 'support.close': 'Closed a conversation', 'support.invite': 'Invited someone to talk', 'support.join': 'Joined a conversation', 'support.video_invite': 'Invited someone to video', 'match.manual': 'Connected two people', 'auto.suspend': 'Suspended after several reports', 'auto.language': 'Suspended for blocked words', 'auto.underage': 'Suspended as under 18', 'logs.clear': 'Cleared the activity log' };
const ICONS = { user: 'user', session: 'video', setting: 'gear', staff: 'key', support: 'text', match: 'match', auto: 'shield', logs: 'trash', report: 'flag', country: 'globe', ip: 'ban', brand: 'photo', gender: 'match' }, words = a => SAY[a] ?? (a.charAt(0).toUpperCase() + a.slice(1)).replace(/[._]/g, ' ');
admin('Activity log', 'audit.view', async (body, head) => {
  const out = h('section.panel'), pager = h('div.row.pager'); fill(body, h('p', 'Every staff action and automatic suspension. Only an Owner can clear it, and the clearing itself is always recorded.'), out, pager);
  if (me.role === 'owner') head.lastChild.append(h('button', { type: 'button', onclick: clear }, icon('trash'), 'Clear log'));
  function clear() {
    const age = select([['90', 'Entries older than 90 days'], ['30', 'Entries older than 30 days'], ['7', 'Entries older than 7 days'], ['0', 'Everything']], '30', { id: 'log-age' });
    dialog({ title: 'Clear the activity log?', body: h('div.form', field('What to remove', age), h('p', 'This cannot be undone. The log shows who banned, deleted or changed what, and it also fills “Moderation history” on each user. One line stays to say that you cleared it.')), actions: [{ label: 'Cancel' }, { label: 'Clear log', cls: 'danger', run: async () => { const n = await rpc('admin_clear_logs', { p_days: +age.value }); toast(`${n} ${n === 1 ? 'entry' : 'entries'} removed.`); offset = 0; await load(); } }] });
  }
  async function load() {
    const rows = await rpc('admin_logs', { p_offset: offset });
    fill(out, rows.length ? h('ol.timeline', rows.slice(0, 100).map(l => h('li', { class: /ban$|suspend|delete|clear|remove|auto/.test(l.action) && !/unban/.test(l.action) ? 'hot' : '' }, h('span.glyph', icon(ICONS[l.action.split('.')[0]] ?? 'log')), h('div', h('div.split', h('strong', words(l.action)), h('small', when(l.created_at))), h('small', l.actor_name, ', ', ROLES[l.actor_role] ?? 'Automatic', '. ', l.target_type, ' ', h('code', l.target_id)), Object.entries(l.details).filter(([, v]) => v !== '' && v != null).map(([k, v]) => h('div', h('small', `${k.replaceAll('_', ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`))))))) : empty('log', 'Nothing yet', 'Staff actions and automatic suspensions appear here.'));
    fill(pager, h('button', { type: 'button', disabled: !offset, onclick: act(() => { offset -= 100; return load(); }) }, 'Newer'), h('button', { type: 'button', disabled: rows.length <= 100, onclick: act(() => { offset += 100; return load(); }) }, 'Older'));
  }
  await load();
});
