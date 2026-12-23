import { h, fill, act, select, when } from '../lib.js';
import { admin, rpc, sb, table, userLink, openUser, statusPill } from './core.js';
let offset = 0, t;
admin('Users', 'users.view', async body => {
  const { data: genders } = await sb.from('gender_options').select('code, label').order('sort_order'), q = new URLSearchParams(location.search);
  const search = h('input#user-search', { type: 'search', placeholder: 'Search by name or ID', 'aria-label': 'Search by name or ID', oninput: () => { clearTimeout(t); t = setTimeout(first, 250); } });
  const filter = select([['', 'Everyone'], ['online', 'Online now'], ['reported', 'Reported'], ['suspended', 'Suspended'], ['banned', 'Banned']], q.get('filter') ?? '', { 'aria-label': 'Status', onchange: () => first() }), gender = select([['', 'All genders'], ...(genders ?? []).map(g => [g.code, g.label])], '', { 'aria-label': 'Gender', onchange: () => first() });
  const out = h('div'), pager = h('div.row'); fill(body, h('section.panel', h('div.filters', search, filter, gender), out), pager);
  const first = () => { offset = 0; return load(); };
  async function load() {
    const rows = await rpc('admin_users', { p_search: search.value, p_filter: filter.value || null, p_gender: gender.value || null, p_offset: offset }), more = rows.length > 50;
    fill(out, table(['Name', 'ID', 'Gender', 'Age', 'Status', 'Last seen', 'Reports', 'Joined'], rows.slice(0, 50).map(u => h('tr', h('td', h('button.link', { type: 'button', onclick: act(() => openUser(u.id, load)) }, u.display_name)), h('td', h('code', u.id)), h('td', u.gender ?? 'Not set'), h('td', u.age ?? ''), h('td', statusPill(u.status)), h('td', u.online ? h('span.pill.ok', 'Online') : when(u.last_seen_at)), h('td', u.reports || 'None'), h('td', when(u.created_at)))), 'No one matches.'));
    fill(pager, h('button', { type: 'button', disabled: !offset, onclick: act(() => { offset -= 50; return load(); }) }, 'Newer'), h('button', { type: 'button', disabled: !more, onclick: act(() => { offset += 50; return load(); }) }, 'Older'));
  }
  await load();
});
