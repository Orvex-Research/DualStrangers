import { h, fill, icon, act, toast, confirmBox, when } from './lib.js';
import { rpc, on, state, refreshBadges } from './api.js';
import { page, avatar, reportDialog, notice } from './layout.js';
import { Thread } from './chat.js';

const thread = new Thread(), list = h('ul.convos'), head = h('header.thread-head'), pane = h('section.thread-pane', { hidden: true }, head, thread.el);
let items = [], current = null;
page({ identity: true, footer: false, async render(main) {
  fill(main, h('div.inbox', h('section.inbox-list', h('h1', 'Messages'), list), pane, h('div.inbox-empty', h('p', 'Choose a chat to read it.'))));
  await load(); const id = new URLSearchParams(location.search).get('c'); if (id) open(items.find(i => i.id === id));
} });
async function load() { items = await rpc('list_conversations'); draw(); }
const canWrite = i => !i.closed && !i.blocked && i.peer.id;
function draw() {
  fill(list, items.length ? items.map(i => h('li', h('button', { type: 'button', 'aria-current': current?.id === i.id ? 'true' : null, onclick: act(() => open(i)) }, avatar(i.peer), h('span.convo-text', h('strong', i.peer.display_name, i.peer.online && h('i.dot', { title: 'Online' })), h('span', i.last ? (i.last.mine ? 'You: ' : '') + i.last.body : 'Saved chat')), h('span.convo-end', h('small', when(i.last?.at ?? i.created_at)), i.unread > 0 && h('span.badge', i.unread)))))
    : h('li.empty', h('p', 'No chats yet. Messages you exchange with strangers appear here.'), h('a.button.primary', { href: '/text/' }, 'Start a text chat')));
}
async function open(i) {
  if (!i) return; current = i; pane.hidden = false; document.body.classList.add('thread-open'); drawHead(); draw();
  await thread.open(i.id, { closed: !canWrite(i), readAt: i.peer_read_at });
  if (!canWrite(i)) thread.setClosed(true, i.blocked ? 'You blocked this person.' : !i.peer.id ? 'This person deleted their account.' : i.i_want ? 'You asked to stay in touch. The chat opens if they agree.' : i.they_want ? 'They would like to stay in touch. Choose “Stay in touch” to open the chat.' : 'This chat has ended. It opens again if you both choose “Stay in touch”.');
  i.unread = 0; draw(); setTimeout(refreshBadges, 500);
}
function drawHead() {
  const i = current, p = i.peer, b = (ic, label, fn, off) => h('button.ghost.small', { type: 'button', disabled: off, onclick: act(fn) }, icon(ic), h('span', label));
  fill(head, h('button.ghost.square.back', { type: 'button', 'aria-label': 'Back to all chats', onclick: () => { document.body.classList.remove('thread-open'); current = null; thread.open(null); pane.hidden = true; draw(); } }, icon('back')),
    h('div.peer-card', avatar(p), h('div', h('strong', p.display_name), h('small', [p.gender, p.age, p.online ? 'online' : 'offline'].filter(Boolean).join(', ')))),
    h('div.row', !i.saved || i.closed ? b('heart', 'Stay in touch', async () => { const r = await rpc('keep_chat', { p_conversation: i.id }); toast(r.saved ? 'Saved. You can both keep chatting.' : 'We let them know. The chat opens if they agree.'); await reload(); }, !p.id || i.blocked) : null,
      b('flag', 'Report', () => reportDialog(i.id, p.display_name, reload), !p.id), b('block', 'Block', () => confirmBox(`Block ${p.display_name}?`, 'They cannot message you and you will not be matched again.', 'Block', async () => { await rpc('block_peer', { p_conversation: i.id }); await reload(); }), !p.id || i.blocked),
      b('trash', 'Delete', () => confirmBox('Delete this chat?', 'It disappears for you and the other person can no longer reply. They keep their own copy until they delete it.', 'Delete', async () => { await rpc('delete_conversation', { p_conversation: i.id }); location.href = '/messages/'; }))));
}
async function reload() { await load(); if (current) await open(items.find(i => i.id === current.id)); }
on('message', () => load().catch(() => {})); on('keep', () => reload().catch(() => {}));
