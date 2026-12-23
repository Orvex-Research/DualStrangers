// Random video and text chat. States: idle → searching → connecting → connected → ended.
import { h, fill, icon, $, act, toast, confirmBox, duration } from './lib.js';
import { sb, state, on, rpc, beacon, prefs, setMe } from './api.js';
import { page, avatar, ensureProfile, seekPicker, reportDialog, mark } from './layout.js';
import { Call, openCamera, stopStream } from './rtc.js';
import { Thread } from './chat.js';

const mode = document.body.dataset.mode, isVideo = mode === 'video';
const tab = crypto.randomUUID();
let phase = 'idle', run = 0, session = null, call = null, stream = null, poll, ping, clock, retry, unread = 0;
let auto = prefs.get('auto-' + mode, isVideo), seeking = 'any', kept = false;

const remote = h('video.remote', { autoplay: true, playsInline: true }), local = h('video.local', { autoplay: true, playsInline: true, muted: true });
remote.setAttribute('playsinline', ''); local.setAttribute('playsinline', '');
const peerCard = h('div.peer-card'), peerNote = h('p.peer-note', { hidden: true }), overlay = h('div.overlay', { 'aria-live': 'polite' }), timer = h('span.timer', { hidden: true });
const thread = new Thread({ ontyping: () => call?.send('typing') });
const btn = (ic, label, fn, cls = '') => h('button.control', { type: 'button', class: cls, onclick: act(fn), 'aria-label': label, title: label }, icon(ic), h('span', label));
const c = {
  mic: btn('mic', 'Mute', () => flip('audio')), cam: btn('video', 'Camera off', () => flip('video')),
  stop: btn('stop', 'Stop', () => stop(), 'stop'), next: btn('next', 'Next', () => next(), 'go'),
  chat: btn('text', 'Chat', () => toggleChat(), 'chat-toggle'), keep: btn('heart', 'Stay in touch', () => keep()),
  report: btn('flag', 'Report', () => session && reportDialog(session.conversation_id, session.peer.display_name, blocked => blocked && leave('skip', true))),
  block: btn('block', 'Block', () => session && confirmBox(`Block ${session.peer.display_name}?`, 'This ends the chat and you will not be matched again.', 'Block', async () => { await rpc('block_peer', { p_conversation: session.conversation_id }); ended('blocked'); })),
};
const chatBadge = h('span.badge', { hidden: true }); c.chat.append(chatBadge);
const autoBox = h('input#auto-next', { type: 'checkbox', checked: auto, onchange: e => { auto = e.target.checked; prefs.set('auto-' + mode, auto); } });
const controls = h('div.controls', { role: 'toolbar', 'aria-label': 'Chat controls' }, isVideo && [c.mic, c.cam], c.stop, c.next, isVideo && c.chat, c.keep, c.report, c.block);
const autoLabel = h('label.check.auto', autoBox, h('span', 'Find the next person automatically'));

page({ identity: true, footer: false, render(main) {
  seeking = state.seeking;
  const chat = h('section.chat-panel', { 'aria-label': 'Chat' }, isVideo && h('header', h('h2', 'Chat'), h('button.ghost.square.chat-close', { type: 'button', 'aria-label': 'Close chat', onclick: () => toggleChat(false) }, icon('close'))), !isVideo && h('header.text-head', peerCard, timer), thread.el, !isVideo && overlay);
  fill(main, h('div.room', { class: mode }, isVideo && h('section.stage', { 'aria-label': 'Video' }, h('div.pane.them', remote, peerNote, h('div.stage-top', peerCard, timer)), h('div.pane.you', local, h('span.tag', 'You')), overlay), chat, controls));
  thread.setClosed(true, 'Messages appear here once you are connected.');
  show('idle');
} });

function show(next, detail) {
  phase = next;
  const live = phase === 'connecting' || phase === 'connected', busy = live || phase === 'searching';
  document.body.dataset.phase = phase; busy ? document.body.dataset.busy = '1' : delete document.body.dataset.busy;
  c.stop.disabled = !busy; c.next.disabled = !live && phase !== 'ended'; for (const k of ['keep', 'report', 'block']) c[k].disabled = !session || (k !== 'report' && !live);
  c.chat.disabled = !session; controls.hidden = phase === 'idle';
  overlay.hidden = phase === 'connected' || (!isVideo && phase === 'ended');
  if (!live) { timer.hidden = true; clearInterval(clock); peerNote.hidden = true; }
  if (!session) peerCard.replaceChildren();
  const startBtn = (label = 'Start') => h('button.primary.start', { type: 'button', onclick: act(start) }, icon(isVideo ? 'video' : 'text'), label);
  if (phase === 'idle') fill(overlay, h('div.card', h('h1', isVideo ? 'Random video chat' : 'Random text chat'), h('p', isVideo ? 'You will be connected to someone at random, anywhere in the world. Your camera starts when you press Start.' : 'You will be connected to someone at random, anywhere in the world.'),
    seekPicker(seeking, v => { seeking = v; }), startBtn(), autoLabel, h('p.fine', isVideo ? ['Calls are not recorded. ', h('a', { href: '/safety/' }, 'Stay safe on camera')] : h('a', { href: '/safety/' }, 'Safety guidelines'))));
  if (phase === 'searching') fill(overlay, h('div.searching', h('div.orbit', mark()), h('h1', detail ?? 'Looking for someone'), h('p', 'This can take a moment when few people are online.'), h('button.ghost', { type: 'button', onclick: act(() => stop()) }, 'Cancel')));
  if (phase === 'connecting') fill(overlay, h('div.searching', h('div.orbit.found', mark()), h('h1', `Connecting to ${session.peer.display_name}`), h('p', detail ?? 'Setting up a direct video connection.')));
  if (phase === 'ended' && isVideo) fill(overlay, h('div.card', h('h1', detail), seekPicker(seeking, v => { seeking = v; }), startBtn('Find someone new'), autoLabel, session && h('button.ghost', { type: 'button', onclick: () => c.report.click() }, `Report ${session.peer.display_name}`)));
  if (phase === 'ended' && !isVideo) thread.note(detail);
}

async function start() {
  if (!await ensureProfile()) return;
  if (isVideo && !(stream && stream.getTracks().every(t => t.readyState === 'live'))) {
    stopStream(stream); stream = null;
    try { stream = await openCamera(); } catch (e) { return void toast(e.message, 'bad'); }
    local.srcObject = stream; syncDevices();
    stream.getTracks().forEach(t => { t.onended = () => { if (['connected', 'connecting', 'searching'].includes(phase)) { stop(); toast('Your camera or microphone was disconnected.', 'bad'); } }; });
  }
  await search();
}
async function search(detail) {
  const id = ++run; teardown(); session = null; kept = false; unread = 0; chatBadge.hidden = true;
  await thread.open(null); thread.setClosed(true, 'Messages appear here once you are connected.');
  show('searching', detail);
  try { handle(await rpc('start_search', { p_mode: mode, p_seeking: seeking, p_client: tab }), id); }
  catch (e) { if (id === run) { show('idle'); toast(e.message, 'bad'); } return; }
  if (id === run && phase === 'searching') poll = setInterval(() => check(id), 3000);
}
let checking = false;
async function check(id = run) {
  if (phase !== 'searching' || checking) return; checking = true;
  try { handle(await rpc('poll_search', { p_client: tab }), id); }
  catch (e) { if (id === run && !['NETWORK', 'RATE_LIMITED', 'UNKNOWN'].includes(e.code)) { stop(); toast(e.message, 'bad'); } }
  finally { checking = false; }
}
on('matched', m => m.client_id === tab && check());
on('resync', () => check());

function handle(r, id) {
  if (id !== run || phase !== 'searching') { if (r.state === 'matched' && phase === 'idle') rpc('leave_session', { p_session: r.session.id, p_reason: 'end' }).catch(() => {}); return; }
  if (r.state === 'matched') connect(r.session);
  else if (r.state === 'replaced') { teardown(); run++; show('idle'); toast('You started a chat in another tab.'); }
  else if (r.state === 'paused') { teardown(); run++; show('idle'); toast('Matching is paused for your profile right now.'); }
  else if (r.state === 'idle') search();
}

async function connect(s) {
  clearInterval(poll); session = s; const id = run, p = s.peer;
  fill(peerCard, avatar(p), h('div', h('strong', p.display_name), h('small', [p.gender, p.age].filter(Boolean).join(', ')), p.bio && h('small.bio', p.bio)));
  thread.muted = isVideo && !document.body.classList.contains('chat-open') && innerWidth < 900;
  thread.open(s.conversation_id).catch(() => {});
  let up = !isVideo;
  const beat = async () => { try { const r = await rpc('session_ping', { p_session: s.id, p_connected: up }); if (!r.active && session?.id === s.id && id === run && ['connecting', 'connected'].includes(phase)) ended('timeout'); } catch { /* retried */ } };
  ping = setInterval(beat, 15000);
  const connected = () => { if (id !== run) return; const first = !up || !isVideo; up = true; if (phase !== 'connected') { show('connected'); if (first) { const t = new Date().toISOString(); timer.hidden = false; timer.textContent = '00:00'; clearInterval(clock); clock = setInterval(() => { timer.textContent = duration(t); }, 1000); beat(); } } peerNote.hidden = true; };
  if (!isVideo) { connected(); thread.note(`You are chatting with ${p.display_name}. Say hello.`); thread.input.focus(); }
  else show('connecting');
  call = isVideo ? new Call({ client: sb, topic: `session:${s.id}`, caller: s.caller, ice: s.ice, stream,
    onremote: ms => { if (remote.srcObject !== ms) remote.srcObject = ms; remote.play().catch(() => {}); },
    onpeer: (kind, d) => { if (kind === 'typing') return thread.showTyping(true); remote.classList.toggle('off', !d.video); peerNote.dataset.media = !d.video ? 'Camera off' + (d.audio ? '' : ', muted') : d.audio ? '' : 'Muted'; peerNote.textContent = peerNote.dataset.media; peerNote.hidden = !peerNote.textContent; },
    onstate: st => { if (id !== run) return;
      if (st === 'connected') { connected(); peerNote.textContent = peerNote.dataset.media ?? ''; peerNote.hidden = !peerNote.textContent; }
      if (st === 'reconnecting' && phase === 'connected') { peerNote.textContent = 'Connection is unstable. Reconnecting…'; peerNote.hidden = false; }
      if (st === 'failed') leave('failed'); } }) : textLink(s.id);
  await call.start?.().catch?.(e => { console.warn(e); if (id === run) leave('failed'); });
}
// Text rooms use the same private channel, for typing indicators only.
function textLink(id) {
  const ch = sb.channel(`session:${id}`, { config: { private: true } }).on('broadcast', { event: 'signal' }, m => m.payload.kind === 'typing' && thread.showTyping(true)).subscribe();
  return { send: kind => ch.send({ type: 'broadcast', event: 'signal', payload: { kind } }), close: () => sb.removeChannel(ch) };
}

on('session_ended', e => { if (session?.id === e.session_id && !e.mine) ended(e.reason); });
function ended(reason) {
  if (phase === 'ended' || phase === 'idle' || !session) return;
  const name = session.peer.display_name; run++; teardown();
  if (!kept) thread.setClosed(true, 'This chat has ended.');
  show('ended', { failed: 'The connection could not be made', timeout: `${name} lost connection`, moderation: 'A moderator ended this chat', blocked: `You blocked ${name}` }[reason] ?? `${name} left the chat`);
  if (auto && reason !== 'moderation') { const id = run; retry = setTimeout(() => id === run && phase === 'ended' && search(), isVideo ? 1500 : 3000); }
}
async function leave(reason, silent) { const s = session; if (!s) return; ended(silent ? 'blocked' : reason); if (!silent) await rpc('leave_session', { p_session: s.id, p_reason: reason }).catch(() => {}); }
async function next() {
  const s = session, live = phase === 'connected' || phase === 'connecting'; run++; teardown();
  if (s && live) await rpc('leave_session', { p_session: s.id, p_reason: 'skip' }).catch(() => {});
  await search();
}
async function stop() {
  const s = session, was = phase; run++; teardown(); session = null;
  stopStream(stream); stream = null; local.srcObject = null; await thread.open(null); thread.setClosed(true, 'Messages appear here once you are connected.'); toggleChat(false); show('idle');
  if (was === 'searching') await rpc('stop_search', { p_client: tab }); else if (s) await rpc('leave_session', { p_session: s.id, p_reason: 'end' });
}
function teardown() { clearInterval(poll); clearInterval(ping); clearTimeout(retry); call?.close(); call = null; remote.srcObject = null; remote.classList.remove('off'); delete peerNote.dataset.media; }

function flip(kind) { if (!stream) return; if (call?.toggle) call.toggle(kind); else stream.getTracks().filter(t => t.kind === kind).forEach(t => { t.enabled = !t.enabled; }); syncDevices(); }
function syncDevices() {
  const live = k => stream?.getTracks().some(t => t.kind === k && t.enabled);
  const set = (b, off, icOn, icOff, a, z) => { b.classList.toggle('off', off); b.setAttribute('aria-pressed', off); b.setAttribute('aria-label', off ? z : a); b.title = off ? z : a; b.replaceChildren(icon(off ? icOff : icOn), h('span', off ? z : a)); };
  set(c.mic, !live('audio'), 'mic', 'micoff', 'Mute', 'Unmute'); set(c.cam, !live('video'), 'video', 'camoff', 'Camera off', 'Camera on'); local.classList.toggle('off', !live('video'));
}
function toggleChat(v = !document.body.classList.contains('chat-open')) { document.body.classList.toggle('chat-open', v); thread.muted = !v && innerWidth < 900; if (v) { unread = 0; chatBadge.hidden = true; if (thread.id) thread.read(); thread.input.focus(); } }
thread.onincoming = () => { if (isVideo && innerWidth < 900 && !document.body.classList.contains('chat-open')) { chatBadge.textContent = ++unread; chatBadge.hidden = false; } };
async function keep() { const r = await rpc('keep_chat', { p_conversation: session.conversation_id }); kept ||= r.saved; toast(r.saved ? 'Saved. You can keep chatting from Messages.' : `If ${session.peer.display_name} chooses this too, your chat stays open in Messages.`); }
on('keep', k => { if (k.conversation_id !== session?.conversation_id) return; if (k.saved) { kept = true; toast(`You and ${session.peer.display_name} saved this chat.`); } else toast(`${session.peer.display_name} would like to stay in touch. Press “Stay in touch” to agree.`); });

addEventListener('pagehide', () => { if (session && ['connecting', 'connected'].includes(phase)) beacon('leave_session', { p_session: session.id, p_reason: 'end' }); else if (phase === 'searching') beacon('stop_search', { p_client: tab }); teardown(); stopStream(stream); });
addEventListener('pageshow', e => e.persisted && location.reload());
