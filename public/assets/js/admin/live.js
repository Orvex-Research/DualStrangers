import { h, fill, act, duration, dialog, field, toast, select } from '../lib.js';
import { admin, live, rpc, sb, can, table, userLink, inviteUser } from './core.js';
let gender = '', act_ = '';
const ACT = { in_session: ['In a chat', 'live'], waiting: ['Waiting', 'warn'], idle: ['Browsing', ''] };
admin('Live Center', 'live.view', async body => {
  const { data: genders } = await sb.from('gender_options').select('code, label').order('sort_order');
  const filters = h('div.filters', select([['', 'All genders'], ...(genders ?? []).map(g => [g.code, g.label])], '', { 'aria-label': 'Gender', onchange: e => { gender = e.target.value; run(); } }), select([['', 'Any activity'], ['in_session', 'In a chat'], ['waiting', 'Waiting'], ['idle', 'Browsing']], '', { 'aria-label': 'Activity', onchange: e => { act_ = e.target.value; run(); } }));
  const sessions = h('section.panel'), queue = h('section.panel'), online = h('div'), title = h('h2');
  fill(body, h('p', 'Shows who is connected and how calls are going. It never shows or records video, audio or private messages.'), sessions, queue, h('section.panel', title, filters, online));
  const run = await live(['video_queue', 'video_sessions', 'reports', 'support_requests', 'support_conversations'], async () => {
    const d = await rpc('admin_live');
    fill(sessions, h('h2', `Active sessions (${d.sessions.length})`), table(['People', 'Type', 'Connection', 'Duration', 'Open reports', ''], d.sessions.map(s => h('tr', h('td', userLink(s.user_a, s.name_a), ' and ', userLink(s.user_b, s.name_b), h('div', h('small', `${s.gender_a ?? '?'} and ${s.gender_b ?? '?'}`))), h('td', s.mode === 'video' ? 'Video' : 'Text'), h('td', h('span.pill', { class: s.status === 'connected' ? 'ok' : 'warn' }, s.status === 'connected' ? 'Connected' : 'Connecting')), h('td', { 'data-since': s.connected_at ?? s.created_at }, duration(s.connected_at ?? s.created_at)), h('td', s.reports || 'None'), h('td', can('users.moderate') && h('button.small', { type: 'button', onclick: () => end(s) }, 'End')))), 'No one is in a chat right now.'));
    fill(queue, h('h2', `Waiting for a match (${d.queue.length})`), table(['Person', 'Gender', 'Wants to meet', 'Type', 'Waiting'], d.queue.map(q => h('tr', h('td', userLink(q.id, q.display_name)), h('td', q.gender), h('td', q.seeking), h('td', q.mode), h('td', { 'data-since': q.joined_at }, duration(q.joined_at)))), 'The queue is empty.'));
    const list = d.online.filter(u => (!gender || u.gender_code === gender) && (!act_ || u.activity === act_));
    title.textContent = `People online (${list.length})`;
    fill(online, table(['Person', 'ID', 'Gender', 'Wants to meet', 'Activity', 'Open reports', 'Support', ''], list.map(u => h('tr', h('td', userLink(u.id, u.display_name)), h('td', h('code', u.id)), h('td', u.gender ?? 'Not set'), h('td', u.seeking), h('td', h('span.pill', { class: ACT[u.activity][1] }, ACT[u.activity][0])), h('td', u.reports || 'None'), h('td', u.support_active ? 'In conversation' : u.support_pending ? 'Pending' : 'None'), h('td', can('support.handle') && h('button.small', { type: 'button', disabled: u.support_active || !!u.support_pending, onclick: () => inviteUser(u.id, u.display_name, run) }, 'Invite to support')))), 'No one matches these filters.'));
  });
  setInterval(() => document.querySelectorAll('[data-since]').forEach(e => { e.textContent = duration(e.dataset.since); }), 1000);
  function end(s) { const why = h('input#end-why', { maxlength: 200 }); dialog({ title: 'End this session?', body: h('div.form', h('p', 'Both people are told that a moderator ended the chat.'), field('Reason', why, 'Kept in the activity log.')), actions: [{ label: 'Cancel' }, { label: 'End session', cls: 'danger', run: async () => { await rpc('admin_end_session', { p_session: s.id, p_reason: why.value }); toast('Session ended.'); run(); } }] }); }
});
