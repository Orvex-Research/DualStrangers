import { h, fill, $, act, icon, toast, when } from '../lib.js';
import { admin, rpc, sb, me, live, userLink } from './core.js';
import { empty, initial } from './empty.js';
import { supportCall, supportThread } from '../support-video.js';
const thread = supportThread({ rpc, side: 'admin' }); let current = null, call = null, starting = false, data, closed = false;
admin('Support inbox', 'support.handle', async body => {
  const left = h('section.panel'), right = h('section.panel'); fill(body, h('div.desk', left, right));
  const run = await live(['support_requests', 'support_conversations', 'support_messages'], async () => { data = await rpc('admin_support_inbox'); draw(); });
  const want = new URLSearchParams(location.search).get('c'); if (want) await open(want);
  function draw() {
    const users = data.requests.filter(r => r.origin === 'user'), sent = data.requests.filter(r => r.origin === 'admin'), list = data.conversations.filter(c => closed ? c.status === 'closed' : c.status === 'active');
    fill(left, h('h2', `New requests (${users.length})`), users.length ? users.map(r => h('div.request', h('div.split', h('strong', r.subject), h('small', when(r.created_at))), h('small', userLink(r.user_id, r.display_name), `, ${r.gender ?? 'gender not set'}`, !r.user_active && `, ${r.user_status}`), h('p', r.message), h('button.small.primary', { type: 'button', onclick: act(async () => { const id = await rpc('admin_support_accept', { p_request: r.id }); await run(); await open(id); }) }, 'Accept and reply'))) : h('p.quiet', icon('shield'), 'No one is waiting'),
      sent.length > 0 && [h('h2', 'Invitations sent'), sent.map(r => h('div.request', h('div.split', h('span', r.display_name), h('button.small', { type: 'button', onclick: act(async () => { await rpc('admin_support_withdraw', { p_request: r.id }); await run(); }) }, 'Withdraw')), h('small', 'Waiting for their answer since ' + when(r.created_at))))],
      h('div.split', h('h2', 'Conversations'), h('div.toggle', { role: 'group', 'aria-label': 'Show' }, [[false, 'Active'], [true, 'Closed']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(closed === v), onclick: () => { closed = v; draw(); } }, l)))), list.length ? h('ul', list.map(c => h('li', h('button', { type: 'button', 'aria-current': current === c.id ? 'true' : null, onclick: act(() => open(c.id)) }, initial(c.display_name, c.online), h('span.grow', h('span.split', h('span', c.display_name), c.unread > 0 ? h('span.badge', c.unread) : h('small', when(c.last_message_at))), h('small', `${c.subject}. ${c.gender ?? 'Gender not set'}${c.online ? ', online' : ''}`)))))) : empty('text', closed ? 'No closed conversations' : 'No active conversations'));
    drawRight();
  }
  async function open(id) { current = id; const c = data.conversations.find(x => x.id === id); if (c) closed = c.status === 'closed'; draw(); }
  function drawRight() {
    const c = data.conversations.find(x => x.id === current); if (!c) return fill(right, empty('text', data.conversations.length + data.requests.length ? 'Choose a conversation' : 'Your inbox is clear', 'Accept a request on the left, or write to someone from Live Center.', h('a.button.primary', { href: '/admin/live/' }, icon('live'), 'Open Live Center')));
    const mine = c.admin_id === me.id, video = a => rpc('support_video', { p_conv: c.id, p_action: a });
    if (call && (c.video_status !== 'accepted' || call.id !== c.id)) { call.close(); call = null; }
    fill(right, $('.support-call'), h('div.split', h('div', h('h2', c.subject), h('small', 'With ', userLink(c.user_id, c.display_name), `, ${c.gender ?? 'gender not set'}. ID ${c.user_id}`), h('div', h('small', c.status === 'closed' ? 'Closed ' + when(c.closed_at) : mine ? 'You are in this conversation' : `${c.admin_name} is in this conversation`))),
      c.status === 'active' && h('div.row', !mine && h('button.primary', { type: 'button', onclick: act(async () => { await rpc('admin_support_join', { p_conv: c.id }); await run(); }) }, 'Join and announce me'), mine && c.video_status === 'none' && h('button', { type: 'button', onclick: act(async () => { await video('invite'); toast('Invitation sent. The call opens only if they accept.'); await run(); }) }, 'Invite to video'), mine && c.video_status === 'invited' && h('button', { type: 'button', onclick: act(async () => { await video('end'); await run(); }) }, 'Cancel video invitation'), mine && c.video_status === 'accepted' && !call && h('button.primary', { type: 'button', disabled: starting, onclick: act(join) }, 'Start video now'), h('button', { type: 'button', onclick: act(async () => { await rpc('support_close', { p_conv: c.id }); await run(); }) }, 'Close conversation'))), thread.el);
    thread.id = c.id; thread.form.hidden = c.status !== 'active' || !mine; thread.load().catch(() => {});
    async function join() {
      starting = true;
      try { call = await supportCall({ client: sb, rpc, conversation: c.id, caller: true, mount: right, themLabel: c.display_name, onend: async () => { call = null; await video('end').catch(() => {}); await run(); } }); call.id = c.id; } catch (e) { toast(e.message, 'bad'); await video('end').catch(() => {}); } finally { starting = false; }
      await run();
    }
  }
});
