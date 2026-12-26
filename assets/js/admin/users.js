import { h, fill, icon, act, select, when } from '../lib.js';
import { admin, rpc, sb, table, can, openUser, deleteUsers, statusPill } from './core.js';
import { empty, initial } from './empty.js';
let offset = 0, t; const picked = new Map();
admin('Users', 'users.view', async body => {
  const { data: genders } = await sb.from('gender_options').select('code, label').order('sort_order'), q = new URLSearchParams(location.search);
  const search = h('input#user-search', { type: 'search', placeholder: 'Search by name or ID', 'aria-label': 'Search by name or ID', oninput: () => { clearTimeout(t); t = setTimeout(first, 250); } });
  const filter = select([['', 'Everyone'], ['online', 'Online now'], ['reported', 'Reported'], ['suspended', 'Suspended'], ['banned', 'Banned']], q.get('filter') ?? '', { 'aria-label': 'Status', onchange: () => first() }), gender = select([['', 'All genders'], ...(genders ?? []).map(g => [g.code, g.label])], '', { 'aria-label': 'Gender', onchange: () => first() });
  const bar = h('div.picked', { hidden: true }), out = h('div'), pager = h('div.row.pager'); fill(body, h('section.panel', h('div.filters', search, filter, gender), out), pager, bar);
  // A bar rises from the bottom while accounts are ticked.
  const drawBar = () => { bar.hidden = !picked.size; if (picked.size) fill(bar, h('strong', `${picked.size} selected`), h('button.small', { type: 'button', onclick: () => { picked.clear(); load(); } }, 'Clear selection'), h('button.small.danger', { type: 'button', onclick: () => deleteUsers([...picked.values()], () => { picked.clear(); load(); }) }, icon('trash'), 'Delete selected')); };
  const tick = u => h('input', { type: 'checkbox', checked: picked.has(u.id), 'aria-label': `Select ${u.display_name}`, onchange: e => { e.target.checked ? picked.set(u.id, { id: u.id, name: u.display_name, banned: u.status === 'banned' }) : picked.delete(u.id); if (picked.size > 100) { picked.delete(u.id); e.target.checked = false; } drawBar(); } });
  const first = () => { offset = 0; return load(); };
  async function load() {
    const rows = await rpc('admin_users', { p_search: search.value, p_filter: filter.value || null, p_gender: gender.value || null, p_offset: offset }), more = rows.length > 50;
    fill(out, table([...(can('users.ban') ? ['Select'] : []), 'Name', 'ID', 'Gender', 'Age', 'Status', 'Last seen', 'Reports', 'Joined'], rows.slice(0, 50).map(u => h('tr', can('users.ban') && h('td', tick(u)), h('td', h('span.person', initial(u.display_name, u.online), h('button.link', { type: 'button', onclick: act(() => openUser(u.id, load)) }, u.display_name))), h('td', h('code', u.id)), h('td', u.gender ?? 'Not set'), h('td', u.age ?? ''), h('td', statusPill(u.status)), h('td', u.online ? h('span.pill.ok', 'Online') : when(u.last_seen_at)), h('td', u.reports || 'None'), h('td', when(u.created_at)))), empty('user', 'No one matches', 'Try another name, or choose Everyone.')));
    drawBar();
    fill(pager, h('button', { type: 'button', disabled: !offset, onclick: act(() => { offset -= 50; return load(); }) }, 'Newer'), h('button', { type: 'button', disabled: !more, onclick: act(() => { offset += 50; return load(); }) }, 'Older'));
  }
  await load();
});
