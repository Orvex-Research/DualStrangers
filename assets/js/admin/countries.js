import { byName } from '../countries.js';
import { h, fill, act, dialog, field, toast, when, num } from '../lib.js';
import { admin, rpc, table, settings, settingRow, countryName, place } from './core.js';
const ALL = byName();
const name = countryName;
admin('Country blocking', 'countries.manage', async body => {
  const rules = h('section.panel'), info = h('p.callout'), blocked = h('section.panel'), all = h('section.panel'), log = h('section.panel'), out = h('div');
  const search = h('input#country-search', { type: 'search', placeholder: 'Search countries', 'aria-label': 'Search countries', oninput: () => draw() }); let d;
  fill(body, info, rules, blocked, h('div.cols', all, log)); fill(all, h('h2', `All countries and territories (${ALL.length})`), h('div.filters', search), out);
  fill(rules, h('h2', 'Enforcement'), (await settings('country')).map(s => settingRow(s)));
  const toggle = (c, on) => async () => { if (on) { const r = h('input#c-why', { maxlength: 200 }); dialog({ title: `Block ${name(c)}?`, body: h('div.form', h('p', 'People connecting from there cannot use the site while enforcement is on. Staff are never blocked.'), field('Reason', r, 'Optional')), actions: [{ label: 'Cancel' }, { label: 'Block country', cls: 'danger', run: async () => { await rpc('admin_set_country', { p_code: c, p_blocked: true, p_reason: r.value }); toast(name(c) + ' added.'); await load(); } }] }); } else { await rpc('admin_set_country', { p_code: c, p_blocked: false }); toast(name(c) + ' removed.'); await load(); } };
  const attempts = c => num(d.attempts.find(a => a.country_code === c)?.attempts);
  function draw() { const q = search.value.trim().toLowerCase(), on = new Set(d.blocks.map(b => b.country_code)), hits = ALL.filter(([c, n]) => !q || n.toLowerCase().includes(q) || c.toLowerCase() === q); fill(out, table(['Country', 'Code', ''], hits.map(([c]) => h('tr', h('td', place(c)), h('td', h('code', c)), h('td', h('button.small', { type: 'button', class: on.has(c) ? '' : 'danger', onclick: act(toggle(c, !on.has(c))) }, on.has(c) ? 'Unblock' : 'Block')))), 'No country matches.', 'tall')); }
  async function load() {
    d = await rpc('admin_countries');
    info.classList.toggle('good', d.mine !== 'XX'); fill(info, d.mine === 'XX' ? h('span', h('strong', 'Country detection is not working. '), 'The server could not see a country for your own connection, so blocking by country will not work. See “Country blocking” in the setup guide.') : h('span', 'The server sees your connection as coming from ', h('strong', name(d.mine)), '. If that is right, detection is working. VPN users appear to be in the VPN’s country.'));
    fill(blocked, h('h2', `Blocked countries (${d.blocks.length})`), table(['Country', 'Reason', 'Added', 'Attempts', ''], d.blocks.map(b => h('tr', h('td', place(b.country_code)), h('td', b.reason || 'None given'), h('td', when(b.created_at)), h('td', attempts(b.country_code)), h('td', h('button.small', { type: 'button', onclick: act(toggle(b.country_code, false)) }, 'Unblock')))), 'No countries on the list.'));
    fill(log, h('h2', 'Blocked access attempts'), h('p', h('small', 'Page loads that were refused. No personal data is stored.')), table(['Country', 'Last 7 days', 'Total', 'Latest'], d.attempts.map(a => h('tr', h('td', place(a.country_code)), h('td', num(a.week)), h('td', num(a.attempts)), h('td', when(a.last_at)))), 'None yet.')); draw();
  }
  await load();
});
