import { byName } from '../countries.js';
import { h, fill, act, icon, duration, dialog, field, toast, select } from '../lib.js';
import { admin, live, rpc, sb, can, table, userLink, inviteUser, place, countryName, browserName } from './core.js';
let alarm = 0;
function beep() { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); g.gain.value = .08; o.frequency.value = 880; o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + .35); } catch { /* sound is blocked */ } }
let gender = '', doing = '', country = '', picked = new Map();
admin('Live Center', 'live.view', async (body, head) => {
  const { data: genders } = await sb.from('gender_options').select('code, label').order('sort_order'), G = [['', 'All genders'], ...(genders ?? []).map(g => [g.code, g.label])];
  const where = h('select', { 'aria-label': 'Country', onchange: e => { country = e.target.value; draw(); } });
  const filters = h('div.filters', select(G, '', { 'aria-label': 'Gender', onchange: e => { gender = e.target.value; draw(); } }), where, select([['', 'Any activity'], ['in_session', 'In a chat'], ['waiting', 'Waiting'], ['idle', 'Browsing']], '', { 'aria-label': 'Activity', onchange: e => { doing = e.target.value; draw(); } }));
  const sessions = h('section.panel'), queue = h('section.panel'), online = h('div'), title = h('h2'); let d;
  if (can('support.handle')) head.lastChild.append(h('button.primary', { type: 'button', onclick: talk }, icon('video'), 'Talk to someone'));
  fill(body, h('p', 'Shows who is connected and how calls are going. Use “Speak now” to talk to two people at once in an emergency. Nobody can watch or read a chat in secret.'), sessions, queue, h('section.panel', title, filters, online));
  const run = await live(['video_queue', 'video_sessions', 'reports', 'support_requests', 'support_conversations', 'staff_joins'], async () => {
    const [x, asked] = await Promise.all([rpc('admin_live'), sb.from('video_sessions').select('id, help_by').neq('status', 'ended').not('help_by', 'is', null)]), who = new Map((asked.data ?? []).map(c => [c.id, c.help_by]));
    d = x; for (const c of d.sessions) c.help = who.get(c.id); d.sessions.sort((a, b) => !!b.help - !!a.help);
    const n = d.sessions.filter(c => c.help).length; if (n > alarm) { toast('Someone in a live chat is asking for help.', 'bad'); beep(); } alarm = n; document.title = (n ? `(${n}) Help needed | ` : '') + 'Live Center | DualStrangers Admin'; draw();
  });

  function draw() {
    fill(sessions, h('h2', `Active sessions (${d.sessions.length})`), table(['People', 'Type', 'Connection', 'Duration', 'Open reports', ''], d.sessions.map(s => h('tr', { class: s.help ? 'help' : '' }, h('td', s.help && h('div', h('span.pill.bad', `${s.help === s.user_a ? s.name_a : s.name_b} asks for help`)), userLink(s.user_a, s.name_a), ' and ', userLink(s.user_b, s.name_b), h('div', h('small', `${s.gender_a ?? '?'} and ${s.gender_b ?? '?'}`))), h('td', s.mode === 'video' ? 'Video' : 'Text'), h('td', h('span.pill', { class: s.status === 'connected' ? 'ok' : 'warn' }, s.status === 'connected' ? 'Connected' : 'Connecting')), h('td', { 'data-since': s.connected_at ?? s.created_at }, duration(s.connected_at ?? s.created_at)), h('td', s.reports || 'None'),
      h('td', can('users.moderate') && h('div.row', s.staff ? h('span.pill.live', s.staff === 'accepted' ? 'Staff in chat' : 'Staff asking') : [h('button.small.primary', { type: 'button', onclick: () => { location.href = '/admin/join/?speak=1&s=' + s.id; } }, icon('mic'), 'Speak now'), h('button.small', { type: 'button', onclick: () => { location.href = '/admin/join/?s=' + s.id; } }, 'Ask to see and hear')], h('button.small', { type: 'button', onclick: () => end(s) }, 'End'))))), 'No one is in a chat right now.'));
    for (const id of picked.keys()) if (!d.queue.some(q => q.id === id)) picked.delete(id);
    const connect = h('button.primary', { type: 'button', disabled: picked.size !== 2, onclick: act(async () => { const [a, b] = [...picked.keys()]; await rpc('admin_connect', { p_a: a, p_b: b }); picked.clear(); toast('Connected.'); await run(); }) }, icon('link'), 'Connect the two');
    const pick = q => { const i = h('input', { type: 'checkbox', checked: picked.has(q.id), 'aria-label': `Choose ${q.display_name}`, onchange: () => { if (i.checked) { if (picked.size === 2) picked.delete(picked.keys().next().value); picked.set(q.id, 1); } else picked.delete(q.id); draw(); } }); return i; };
    fill(queue, h('div.split', h('h2', `Waiting for a match (${d.queue.length})`), can('users.moderate') && d.queue.length > 1 && connect), table(['', 'Person', 'Gender', 'Country', 'Wants to meet', 'Type', 'Waiting'], d.queue.map(q => h('tr', h('td', can('users.moderate') && pick(q)), h('td', userLink(q.id, q.display_name)), h('td', q.gender), h('td', q.country ? place(q.country) : ''), h('td', q.seeking + (q.seek_country ? ` from ${countryName(q.seek_country)}` : '')), h('td', q.mode), h('td', { 'data-since': q.joined_at }, duration(q.joined_at)))), 'The queue is empty.'));
    const here = [...new Set(d.online.map(u => u.country).filter(Boolean))].map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1])); if (country && !here.some(c => c[0] === country)) here.push([country, countryName(country)]);
    if (document.activeElement !== where) { fill(where, h('option', { value: '' }, 'All countries'), here.map(([c, n]) => h('option', { value: c }, n))); where.value = country; }
    const list = d.online.filter(u => (!gender || u.gender_code === gender) && (!doing || u.activity === doing) && (!country || u.country === country)), ip = list.some(u => 'ip' in u);
    title.textContent = `People online (${list.length})`;
    fill(online, table(['Person', 'Gender', 'Country', 'Activity', ...(ip ? ['IP and device'] : []), 'Battery', 'Reports', 'Support', ''], list.map(u => h('tr', h('td', userLink(u.id, u.display_name), h('div', h('code', u.id.slice(0, 8)))), h('td', u.gender ?? 'Not set', h('div', h('small', 'wants ' + u.seeking))), h('td', u.country ? place(u.country) : ''), h('td', doingNow(u)), ip && h('td', { title: u.user_agent ?? '' }, h('code', u.ip ?? 'Unknown'), h('div', h('small', browserName(u.user_agent ?? '')))), h('td', u.battery == null ? '' : u.battery + '%'), h('td', u.reports || 'None'), h('td', u.support_active ? 'Talking' : u.support_pending ? 'Pending' : 'None'), h('td', can('support.handle') && h('button.small', { type: 'button', disabled: u.support_active || !!u.support_pending, onclick: () => inviteUser(u.id, u.display_name, run) }, 'Invite')))), 'No one matches these filters.'));
  }
  // Says plainly what someone is doing: which kind of chat, and with whom.
  function doingNow(u) {
    const c = d.sessions.find(x => x.user_a === u.id || x.user_b === u.id);
    if (c) return h('div', h('span.pill', { class: c.mode === 'video' ? 'live' : 'ok' }, icon(c.mode === 'video' ? 'video' : 'text'), c.mode === 'video' ? 'In a video call' : 'In a text chat'), h('div', h('small', 'with ', c.user_a === u.id ? c.name_b : c.name_a, ', ', h('span', { 'data-since': c.connected_at ?? c.created_at }, duration(c.connected_at ?? c.created_at)))));
    if (u.activity === 'waiting') return h('span.pill.warn', icon(u.mode === 'text' ? 'text' : 'video'), u.mode === 'text' ? 'Waiting for text chat' : 'Waiting for video call');
    return h('span.pill', 'Browsing the site');
  }
  // Staff never appear as a stranger: the person gets an official invitation and decides.
  function talk() {
    const g = select(G.map(([v, l]) => [v, v ? l : 'Anyone']), '', { id: 't-gender' }), c = select([['', 'Any country'], ...byName()], '', { id: 't-country' }), k = select([['video', 'Video call'], ['text', 'Text chat']], 'video', { id: 't-kind' }), m = h('textarea#t-message', { rows: 2, maxlength: 1000, value: 'Hi, I am from the DualStrangers team. Do you have a minute to talk?' });
    dialog({ title: 'Talk to someone at random', body: h('div.form', h('p', 'We pick someone who is online and free, and send an official invitation in your name. The conversation opens in Support inbox when they accept.'), h('div.cols', field('Who', g), field('Where', c)), field('How', k), field('Message', m)), actions: [{ label: 'Cancel' }, { label: 'Invite someone', cls: 'primary', run: async () => { const p = await rpc('admin_invite_random', { p_gender: g.value || null, p_country: c.value || null, p_kind: k.value, p_message: m.value }); toast(`${p.display_name} was invited.`); run(); } }] });
  }
  setInterval(() => document.querySelectorAll('[data-since]').forEach(e => { e.textContent = duration(e.dataset.since); }), 1000);
  function end(s) { const why = h('input#end-why', { maxlength: 200 }); dialog({ title: 'End this session?', body: h('div.form', h('p', 'Both people are told that a moderator ended the chat.'), field('Reason', why, 'Kept in the activity log.')), actions: [{ label: 'Cancel' }, { label: 'End session', cls: 'danger', run: async () => { await rpc('admin_end_session', { p_session: s.id, p_reason: why.value }); toast('Session ended.'); run(); } }] }); }
});
