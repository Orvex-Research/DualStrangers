import { h, fill, act, when } from '../lib.js';
import { admin, rpc, table, ROLES } from './core.js';
let offset = 0;
admin('Activity log', 'audit.view', async body => {
  const out = h('section.panel'), pager = h('div.row'); fill(body, h('p', 'Every staff action and automatic suspension. Entries cannot be edited or deleted from the console.'), out, pager);
  async function load() {
    const rows = await rpc('admin_logs', { p_offset: offset });
    fill(out, table(['When', 'Who', 'Action', 'Target', 'Details'], rows.slice(0, 100).map(l => h('tr', h('td', when(l.created_at)), h('td', l.actor_name, h('div', h('small', ROLES[l.actor_role] ?? 'Automatic'))), h('td', h('code', l.action)), h('td', l.target_type, ' ', h('code', l.target_id)), h('td', Object.entries(l.details).filter(([, v]) => v !== '' && v != null).map(([k, v]) => h('div', h('small', `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)))))), 'Nothing yet.'));
    fill(pager, h('button', { type: 'button', disabled: !offset, onclick: act(() => { offset -= 100; return load(); }) }, 'Newer'), h('button', { type: 'button', disabled: rows.length <= 100, onclick: act(() => { offset += 100; return load(); }) }, 'Older'));
  }
  await load();
});
