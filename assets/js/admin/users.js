import { h, fill, icon, act, select, when } from '../lib.js';
import { admin, rpc, sb, table, can, openUser, deleteUsers, statusPill } from './core.js';
import { empty, initial } from './empty.js';
const PAGE = 50; let want = PAGE, turn = 0, t; const picked = new Map();
admin('Users', 'users.view', async body => {
  const { data: genders } = await sb.from('gender_options').select('code, label').order('sort_order'), q = new URLSearchParams(location.search);
  const search = h('input#user-search', { type: 'search', placeholder: 'Search by name or ID', 'aria-label': 'Search by name or ID', oninput: () => { clearTimeout(t); t = setTimeout(first, 250); } });
  const filter = select([['', 'Everyone'], ['online', 'Online now'], ['reported', 'Reported'], ['suspended', 'Suspended'], ['banned', 'Banned']], q.get('filter') ?? '', { 'aria-label': 'Status', onchange: () => first() }), gender = select([['', 'All genders'], ...(genders ?? []).map(g => [g.code, g.label])], '', { 'aria-label': 'Gender', onchange: () => first() });
  const summary = h('div.split.summary'), bar = h('div.picked', { hidden: true }), out = h('div'), pager = h('div.row.pager'); fill(body, h('section.panel', h('div.filters', search, filter, gender), summary, out), pager, bar);
  // A bar rises from the bottom while accounts are ticked.
  const drawBar = () => { bar.hidden = !picked.size; if (picked.size) fill(bar, h('strong', `${picked.size} selected`), h('button.small', { type: 'button', onclick: () => { picked.clear(); load(); } }, 'Clear selection'), h('button.small.danger', { type: 'button', onclick: () => deleteUsers([...picked.values()], () => { picked.clear(); load(); }) }, icon('trash'), 'Delete selected')); };
  const tick = u => h('input', { type: 'checkbox', checked: picked.has(u.id), 'aria-label': `Select ${u.display_name}`, onchange: e => { e.target.checked ? picked.set(u.id, { id: u.id, name: u.display_name, banned: u.status === 'banned' }) : picked.delete(u.id); if (picked.size > 100) { picked.delete(u.id); e.target.checked = false; } drawBar(); } });
  const first = () => { want = PAGE; return load(); }, more = n => act(() => { want += n; return load(); });
  async function load() {
    const mine = ++turn, args = { p_search: search.value, p_filter: filter.value || null, p_gender: gender.value || null }, found = new Map(); let left = true;
    while (left && found.size < want) { const got = await rpc('admin_users', { ...args, p_offset: found.size }); if (mine !== turn) return; const before = found.size; got.slice(0, PAGE).forEach(u => found.set(u.id, u)); left = got.length > PAGE && found.size > before; }
    const rows = [...found.values()], n = rows.length, all = h('input', { type: 'checkbox', checked: n > 0 && rows.slice(0, 100).every(u => picked.has(u.id)), onchange: () => { if (all.checked) for (const u of rows) { if (picked.size >= 100) break; picked.set(u.id, { id: u.id, name: u.display_name, banned: u.status === 'banned' }); } else rows.forEach(u => picked.delete(u.id)); load(); } });
    fill(summary, h('strong', left ? `Showing the newest ${n}. There are more.` : `${n} ${n === 1 ? 'person' : 'people'}, all shown`), can('users.ban') && n > 0 && h('label.check', all, n > 100 ? 'Select first 100' : 'Select all'));
    fill(out, table([...(can('users.ban') ? ['Select'] : []), 'Name', 'Gender', 'Age', 'Status', 'Last seen', 'Reports', 'Joined'], rows.map(u => h('tr', can('users.ban') && h('td', tick(u)), h('td', h('span.person', initial(u.display_name, u.online), h('span.who-is', h('button.link', { type: 'button', onclick: act(() => openUser(u.id, load)) }, u.display_name), h('code', { title: u.id }, u.id.slice(0, 8))))), h('td', u.gender ?? 'Not set'), h('td', u.age ?? ''), h('td', statusPill(u.status)), h('td', u.online ? h('span.pill.ok', 'Online') : when(u.last_seen_at)), h('td', u.reports || 'None'), h('td', when(u.created_at)))), empty('user', 'No one matches', 'Try another name, or choose Everyone.')));
    drawBar();
    fill(pager, left && [h('button', { type: 'button', onclick: more(PAGE) }, 'Show 50 more'), h('button.primary', { type: 'button', onclick: more(1e6) }, 'Show all')]);
  }
  await load();
});
