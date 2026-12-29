// Random video and text chat. States: idle → searching → connecting → connected → ended.
import { h, fill, icon, $, act, toast, confirmBox, dialog, duration, LANG_BASE } from './lib.js';
import { sb, state, on, rpc, beacon, prefs } from './api.js';
import { byName } from './countries.js';
import { page, avatar, ensureProfile, seekPicker, reportDialog, supportBanner, mark } from './layout.js';
import { Call, openCamera, otherCamera, cameraCount, stopStream } from './rtc.js';
import { Thread } from './chat.js';
import { share } from './share.js';
import { track } from './analytics.js';

const mode = document.body.dataset.mode, isVideo = mode === 'video';
let tab = crypto.randomUUID();
const RESUME = 'ds-resume', RESUME_MS = 25000; // a reloaded page may rejoin its chat for this long
let phase = 'idle', run = 0, session = null, call = null, stream = null, poll, ping, clock, retry, unread = 0;
let auto = prefs.get('auto-' + mode, true), seeking = 'any', country = prefs.get('country', '');
let away = null, startedAt = null, greeted = false;
let last = null; // the person met before, who can still be reported while the next is found
let staff = null; // { id, name, call } while a staff member is in the chat with both people's consent

const remote = h('video.remote', { autoplay: true, playsInline: true }), local = h('video.local', { autoplay: true, playsInline: true, muted: true });
remote.setAttribute('playsinline', ''); local.setAttribute('playsinline', '');
const staffPane = h('div.pane.staff-pane', { hidden: true }), flipBtn = h('button.round.flip', { type: 'button', hidden: true, 'aria-label': 'Switch camera', title: 'Switch camera', onclick: act(switchCamera) }, icon('flip'));
const blank = () => h('div.blank', { 'aria-hidden': 'true' }), youBlank = blank(), themBlank = blank();
const backdrop = h('video.backdrop', { autoplay: true, playsInline: true, muted: true, 'aria-hidden': 'true', hidden: true }), floats = h('div.floats', { 'aria-hidden': 'true' });
const you = h('div.pane.you', local, youBlank, flipBtn), them = h('div.pane.them', backdrop, remote, themBlank);
const peerCard = h('div.peer-card'), peerNote = h('p.peer-note', { hidden: true }), overlay = h('div.overlay', { 'aria-live': 'polite' }), timer = h('span.timer', { hidden: true });
const thread = new Thread();
const btn = (ic, label, fn, cls = '') => h('button.control', { type: 'button', class: cls, onclick: act(fn), 'aria-label': label, title: label }, icon(ic), h('span', label));
const c = {
  mic: btn('mic', 'Mute', () => flip('audio')), cam: btn('video', 'Camera off', () => flip('video')),
  next: btn('next', 'Next', () => next(), 'go'), stop: btn('end', 'End', () => stop(), 'stop'),
  chat: btn('text', 'Chat', () => toggleChat(), 'chat-toggle'),
  report: btn('flag', 'Report', () => { const s = session ?? last; if (s) reportDialog(s.conversation_id, s.peer.display_name, session ? thread.history : s.history, blocked => blocked && leave('skip', true), ['connecting', 'connected'].includes(phase) && (() => rpc('ask_staff_help', { p_session: session.id }))); }),
  block: btn('block', 'Block', () => session && confirmBox(`Block ${session.peer.display_name}?`, 'This ends the chat and you will not be matched again.', 'Block', async () => { await rpc('block_peer', { p_conversation: session.conversation_id }); ended('blocked'); })),
};
const IDLE = 'Messages go straight to the other person and are never saved.';
const chatBadge = h('span.badge', { hidden: true }); c.chat.append(chatBadge);
const autoBox = h('input#auto-next', { type: 'checkbox', checked: auto, onchange: e => { auto = e.target.checked; prefs.set('auto-' + mode, auto); } });
const controls = h('div.controls', { role: 'toolbar', 'aria-label': 'Chat controls' }, isVideo && [c.mic, c.cam], c.next, c.stop, isVideo && c.chat, c.report, c.block);
const autoLabel = h('label.check.auto', autoBox, h('span', 'Find the next person automatically'));

page({ identity: true, render(main) {
  seeking = state.seeking;
  const s = state.boot.settings;
  thread.setSharing({ photo: s.photo_sharing_enabled, voice: s.voice_notes_enabled && canSpeak() }); thread.micTrack = () => stream?.getAudioTracks()[0];
  if (s.word_filter_enabled) thread.filter = { list: s.bad_words, hit: async word => { const x = await rpc('filter_hit', { p_word: word }); return x.blocked ? null : x.left === 0 ? `That word is not allowed. The next time blocks you for ${s.word_filter_minutes} minutes.` : 'That word is not allowed, so the message was not sent.'; } };
  const chat = h('section.chat-panel', { 'aria-label': 'Chat' }, isVideo && h('header', h('h2', 'Chat'), h('button.ghost.square.chat-close', { type: 'button', 'aria-label': 'Close chat', onclick: () => toggleChat(false) }, icon('close'))), !isVideo && h('header.text-head', peerCard, timer), thread.el, !isVideo && overlay);
  fill(main, h('div.room', { class: mode }, isVideo && h('section.stage', { 'aria-label': 'Video' }, them, you, floats, peerNote, h('div.stage-top', peerCard, timer), staffPane, overlay, controls), chat, !isVideo && controls));
  if (isVideo) movable($('.stage'));
  thread.close(IDLE);
  show('idle');
  resume();
} });

// Reloading by accident does not end a chat: this page picks it up again.
async function resume() {
  let info; try { info = JSON.parse(sessionStorage.getItem(RESUME)); sessionStorage.removeItem(RESUME); } catch { /* nothing kept */ }
  if (!info || info.path !== location.pathname || Date.now() - info.at > RESUME_MS) return;
  tab = info.tab; const id = ++run; show('searching', 'Getting you back to your chat'); let r;
  try {
    if (isVideo) { stream = await openCamera({ voice: canSpeak() }); local.srcObject = stream; watchDevices(); syncDevices(); }
    r = await rpc('poll_search', { p_client: tab });
  } catch { r = null; }
  if (id !== run) return;
  if (r?.state !== 'matched' || r.session.id !== info.session) { await stop(); return toast('That chat has ended.'); }
  startedAt = info.startedAt; greeted = true; connect(r.session); for (const m of info.history) thread.restore(m);
}
function keepForReload() {
  if (!session || !['connecting', 'connected'].includes(phase)) return;
  try { sessionStorage.setItem(RESUME, JSON.stringify({ path: location.pathname, session: session.id, tab, at: Date.now(), startedAt, history: thread.history.slice(-100) })); } catch { /* storage is off */ }
  call?.tell({ t: 'away' }); beacon('session_away', { p_session: session.id });
}
// The other person closed or reloaded their page. Wait for them briefly, then move on.
function peerAway() {
  if (!session || away || !['connecting', 'connected'].includes(phase)) return; const s = session;
  peerNote.textContent = `${s.peer.display_name} is reconnecting…`; peerNote.hidden = false; if (!isVideo) thread.note(`${s.peer.display_name} is reconnecting…`);
  away = setTimeout(() => { away = null; if (session?.id === s.id) leave('end', false, true); }, 14000);
}
on('peer_away', e => e.session_id === session?.id && peerAway());
// Browsers may refuse sound until the page is touched, as after a reload.
function playRemote(ms) {
  if (remote.srcObject !== ms) remote.srcObject = ms;
  remote.play().catch(e => { if (e.name !== 'NotAllowedError') return; remote.muted = true; remote.play().catch(() => {}); toast('Tap anywhere to hear them.'); addEventListener('pointerdown', () => { remote.muted = false; }, { once: true }); });
}

// A tall phone picture in a wide window (or the reverse) would be cut and enlarged until it
// is blurry. Show all of it instead, over a soft copy of itself.
function fit() {
  const box = them.getBoundingClientRect(), a = remote.videoWidth / remote.videoHeight, b = box.width / box.height, whole = a > 0 && b > 0 && Math.min(a / b, b / a) < .6;
  remote.classList.toggle('whole', whole); backdrop.hidden = !whole; const src = whole ? remote.srcObject : null;
  if (backdrop.srcObject !== src) { backdrop.srcObject = src; if (src) backdrop.play().catch(() => {}); }
}
remote.addEventListener('resize', fit); remote.addEventListener('loadedmetadata', fit); new ResizeObserver(fit).observe(them);

// New messages also float over the video for a few seconds.
thread.onrow = (mine, body, who) => {
  if (!isVideo || phase !== 'connected') return;
  const p = h('p', { class: mine ? 'mine' : who?.staff ? 'staffer' : '' }, h('b', mine ? 'You' : who?.name ?? session.peer.display_name), { '[photo]': 'Sent a photo', '[voice note]': 'Sent a voice note' }[body] ?? body);
  floats.append(p); while (floats.children.length > 4) floats.firstChild.remove(); setTimeout(() => { p.classList.add('bye'); setTimeout(() => p.remove(), 500); }, 7000);
};

// Your picture can be dragged anywhere. A click makes it large and small again: in a call it
// trades places with the other person, and while waiting it simply grows to fill the screen.
let arrange = () => {};
function movable(stage) {
  const at = prefs.get('self-view', { x: 1, y: 0 }), clamp = v => Math.min(1, Math.max(0, v)), calm = matchMedia('(prefers-reduced-motion: reduce)'); let swapped = false;
  const waiting = () => phase === 'searching' || phase === 'connecting';
  const place = () => { for (const p of [you, them]) { p.style.setProperty('--fx', at.x); p.style.setProperty('--fy', at.y); } };
  const roles = () => {
    for (const [p, small, name] of [[you, !swapped, 'your picture'], [them, swapped, 'their picture']]) {
      p.classList.toggle('mini', small); const press = small || (p === you && waiting());
      if (press) { p.tabIndex = 0; p.setAttribute('role', 'button'); p.setAttribute('aria-label', small ? `Make ${name} large. Drag or use the arrow keys to move it.` : `Make ${name} small`); } else for (const a of ['tabindex', 'role', 'aria-label']) p.removeAttribute(a);
    }
    stage.classList.toggle('swapped', swapped);
  };
  // One picture moves between small and full size; what is behind it is already in place.
  const swap = () => {
    for (const p of [you, them]) p.getAnimations().forEach(a => a.cancel());
    const small = [you, them].find(p => p.classList.contains('mini')), full = { left: 0, top: 0, width: stage.clientWidth, height: stage.clientHeight }, box = p => ({ left: p.offsetLeft, top: p.offsetTop, width: p.offsetWidth, height: p.offsetHeight }), before = box(small);
    swapped = !swapped; roles(); if (calm.matches) return;
    const grows = waiting() && swapped, p = grows ? you : swapped ? them : you, [a, b] = grows ? [before, full] : [full, box(p)], px = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto', zIndex: 4 });
    p.animate([{ ...px(a), borderRadius: grows ? '20px' : '28px' }, { ...px(b), borderRadius: grows ? '28px' : '20px' }], { duration: 380, easing: 'cubic-bezier(.3, .7, .1, 1)' });
  };
  arrange = () => { if (phase === 'connected' && last !== 'connected' && swapped) swap(); if (phase === 'idle') swapped = false; last = phase; roles(); }; let last = phase;
  for (const p of [you, them]) {
    let from = null;
    p.addEventListener('pointerdown', e => { if (!p.hasAttribute('role') || e.button || e.target.closest('.flip')) return; const b = p.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, left: b.left, top: b.top, w: b.width, h: b.height, moved: false, small: p.classList.contains('mini') }; p.setPointerCapture(e.pointerId); });
    p.addEventListener('pointermove', e => {
      if (!from?.small) return; const dx = e.clientX - from.x, dy = e.clientY - from.y; if (!from.moved && Math.hypot(dx, dy) < 7) return;
      if (!from.moved) p.getAnimations().forEach(a => a.cancel());
      from.moved = true; p.classList.add('dragging'); const s = stage.getBoundingClientRect(), gap = parseFloat(getComputedStyle(p).getPropertyValue('--gap'));
      at.x = clamp((from.left + dx - s.left - gap) / (s.width - from.w - 2 * gap)); at.y = clamp((from.top + dy - s.top - gap) / (s.height - from.h - 2 * gap)); place();
    });
    const end = tap => () => { if (!from) return; const { moved } = from; from = null; p.classList.remove('dragging'); if (moved) prefs.set('self-view', at); else if (tap) swap(); };
    p.addEventListener('pointerup', end(true)); p.addEventListener('pointercancel', end(false));
    p.addEventListener('keydown', e => { if (e.target !== p || !p.hasAttribute('role')) return; const d = p.classList.contains('mini') && { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[e.key]; if (d) { at.x = clamp(at.x + d[0]); at.y = clamp(at.y + d[1]); place(); prefs.set('self-view', at); } else if (e.key === 'Enter' || e.key === ' ') swap(); else return; e.preventDefault(); });
  }
  place(); roles();
}


const canSpeak = () => state.boot.genders.find(g => g.code === state.me.gender)?.voice !== false;
const countryPicker = () => state.boot.settings.country_matching_enabled && h('label.country', h('span', 'From'), h('select', { 'aria-label': 'Country', onchange: e => { country = e.target.value; prefs.set('country', country); } }, h('option', { value: '' }, 'Anywhere'), byName().map(([c, n]) => h('option', { value: c, selected: c === country }, n))));

const radar = () => h('div.radar', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('img', { src: '/assets/img/person-a.svg', alt: '' }), h('img', { src: '/assets/img/person-b.svg', alt: '' }));
function show(next, detail) {
  phase = next;
  const live = phase === 'connecting' || phase === 'connected', busy = live || phase === 'searching';
  document.body.dataset.phase = phase; busy ? document.body.dataset.busy = '1' : delete document.body.dataset.busy;
  c.stop.disabled = !busy; c.next.disabled = !live && phase !== 'ended'; c.block.disabled = !session || !live; c.report.disabled = !session && !last;
  { const l = session || !last ? 'Report' : `Report ${last.peer.display_name}`; c.report.title = l; c.report.setAttribute('aria-label', l); }
  // The site's menu steps aside during a call and returns afterwards.
  document.body.classList.toggle('immersive', busy);
  c.chat.disabled = !session; controls.hidden = phase === 'idle';
  overlay.hidden = phase === 'connected' || (!isVideo && phase === 'ended');
  arrange();
  if (!live) { timer.hidden = true; clearInterval(clock); peerNote.hidden = true; }
  if (!session) { peerCard.replaceChildren(); fill(themBlank, icon('user')); }
  const startBtn = (label = 'Start') => h('button.primary.start', { type: 'button', onclick: act(start) }, icon(isVideo ? 'video' : 'text'), label);
  if (phase === 'idle') fill(overlay, h('div.card.lobby', h('div.lobby-form', h('h1', isVideo ? 'Random video chat' : 'Random text chat'), h('p', isVideo ? 'You will be connected to someone at random, anywhere in the world. Your camera starts when you press Start.' : 'You will be connected to someone at random, anywhere in the world.'),
    seekPicker(seeking, v => { seeking = v; }), countryPicker(), startBtn(), autoLabel, h('p.fine', isVideo ? ['Calls are not recorded. ', h('a', { href: (LANG_BASE + '/safety/') }, 'Stay safe on camera')] : h('a', { href: (LANG_BASE + '/safety/') }, 'Safety guidelines'))), h('div.lobby-art', { 'aria-hidden': 'true' }, h('img', { src: '/assets/img/person-a.svg', alt: '' }), h('img', { src: '/assets/img/person-b.svg', alt: '' }))));
  if (phase === 'searching') fill(overlay, h('div.searching', radar(), h('h1', detail ?? 'Connecting you with someone new'), h('div.dots3', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));
  if (phase === 'connecting') { overlay.querySelector('.radar')?.classList.add('found'); if (!overlay.querySelector('.searching')) fill(overlay, h('div.searching', radar(), h('h1', 'Connecting you with someone new'), h('div.dots3', h('i'), h('i'), h('i')))); }
  if (phase === 'ended' && isVideo) fill(overlay, h('div.card', h('h1', detail), seekPicker(seeking, v => { seeking = v; }), countryPicker(), startBtn('Find someone new'), autoLabel, session && h('button.ghost', { type: 'button', onclick: () => c.report.click() }, `Report ${session.peer.display_name}`), h('button.ghost', { type: 'button', onclick: () => share() }, 'Invite a friend')));
  if (phase === 'ended' && !isVideo) thread.note(detail);
}

async function start() {
  track('chat_start');
  if (!await ensureProfile()) return;
  if (isVideo && !(stream && stream.getTracks().every(t => t.readyState === 'live'))) {
    stopStream(stream); stream = null;
    try { stream = await openCamera({ voice: canSpeak() }); }
    catch (e) { return void (e.noDevice ? dialog({ title: 'No camera found', body: h('p', e.message), actions: [{ label: 'Try again', cls: 'ghost', run: () => { setTimeout(start); } }, { label: 'Use text chat', run: () => { location.href = (LANG_BASE + '/text/'); } }] }) : toast(e.message, 'bad')); }
    if (!stream.getVideoTracks().length) toast('No camera found. You are joining with your microphone only.'); else if (!stream.getAudioTracks().length) toast(canSpeak() ? 'No microphone found. You are joining with video only.' : 'Voice is switched off for your profile. You can use video and text.');
    cameraCount().then(n => { flipBtn.hidden = n < 2; });
    local.srcObject = stream; syncDevices();
    watchDevices();
  }
  seen.start = true; await search();
}
function watchDevices() { stream.getTracks().forEach(t => { t.onended = () => { if (['connected', 'connecting', 'searching'].includes(phase)) { stop(); toast('Your camera or microphone was disconnected.', 'bad'); } }; }); }
async function search(detail) {
  startedAt = null; greeted = false;
  const id = ++run; teardown(); session = null; unread = 0; chatBadge.hidden = true; thread.close('');
  show('searching', detail);
  if (!await sponsor(id) || id !== run) return; if (overlay.querySelector('.sponsor')) show('searching', detail);
  try { handle(await rpc('start_search', { p_mode: mode, p_seeking: seeking, p_client: tab, ...(country && state.boot.settings.country_matching_enabled ? { p_country: country } : {}) }), id); }
  catch (e) { if (id === run) { show('idle'); toast(e.message, 'bad'); } return; }
  if (id === run && phase === 'searching') poll = setInterval(() => check(id), 3000 + Math.random() * 1000);
}
// The site's own ad, shown only between chats and only as staff set it. Google ads may never appear here.
const seen = { skips: 0, people: 0, start: false }; let adOpen = false;
function adDue(s) {
  if (!s.own_ad_enabled || !(s.own_ad_title || state.boot.brand?.ad)) return false;
  return (seen.start && s.own_ad_on_start) || (s.own_ad_skips > 0 && seen.skips >= s.own_ad_skips) || (s.own_ad_people > 0 && seen.people >= s.own_ad_people);
}
// Resolves to true when the ad was closed, or false when the person left instead.
function sponsor(id) {
  const s = state.boot.settings, due = adDue(s); seen.start = false; if (!due) return true; seen.skips = seen.people = 0; adOpen = true;
  let url = null; try { const u = new URL(s.own_ad_link); if (u.protocol === 'https:') url = u.href; } catch { /* no link */ }
  const picture = state.boot.brand?.ad && `${sb.storage.from('branding').getPublicUrl('ad.png').data.publicUrl}?v=${state.boot.brand.ad}`; track('own_ad_view');
  return new Promise(done => {
    let left = s.own_ad_wait ?? 0, tick; const finish = ok => { clearInterval(tick); adOpen = false; done(ok); };
    const go = h('button.primary.start', { type: 'button', onclick: () => { track('own_ad_close'); finish(id === run); } }), label = () => { go.disabled = left > 0; go.textContent = left > 0 ? `Continue in ${left}` : 'Close and meet someone'; }; label();
    fill(overlay, h('div.card.sponsor', h('small', 'Sponsored'), picture && h('img', { src: picture, alt: '' }), s.own_ad_title && h('h1', s.own_ad_title), s.own_ad_text && h('p', s.own_ad_text), url && h('a.button', { href: url, target: '_blank', rel: 'sponsored nofollow noopener', onclick: () => track('own_ad_click') }, s.own_ad_button || 'Learn more'), go));
    tick = setInterval(() => { if (id !== run) return finish(false); if (left > 0) { left--; label(); } }, 1000);
  });
}
let checking = false;
async function check(id = run) {
  if (phase !== 'searching' || checking || adOpen) return; checking = true;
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
  fill(themBlank, avatar(p, 'big')); fill(peerCard, avatar(p), h('div', h('strong', p.display_name), h('small', [p.gender, p.age].filter(Boolean).join(', ')), p.bio && h('small.bio', p.bio)));
  thread.clear(); thread.close(''); thread.visible = !isVideo || innerWidth >= 900 || document.body.classList.contains('chat-open');
  let up = false;
  const beat = async () => { try { const r = await rpc('session_ping', { p_session: s.id, p_connected: up }); if (!r.active && session?.id === s.id && id === run && ['connecting', 'connected'].includes(phase)) ended('timeout'); } catch { /* retried */ } };
  ping = setInterval(beat, 25000);
  const connected = () => { if (id !== run) return; clearTimeout(away); away = null; const first = !up; up = true; if (phase !== 'connected') { show('connected'); if (first) { seen.people++; track('chat_connected'); } if (first) { const t = startedAt ??= new Date().toISOString(); timer.hidden = false; timer.textContent = duration(t); clearInterval(clock); clock = setInterval(() => { timer.textContent = duration(t); }, 1000); beat(); } } peerNote.hidden = true; };
  show('connecting');
  call = new Call({ client: sb, topic: `session:${s.id}`, caller: s.caller, ice: s.ice, stream,
    onremote: playRemote,
    onchat: raw => { if (raw === '{"t":"away"}') peerAway(); else thread.receive(raw); }, onopen: () => { if (id === run) { thread.open(link); if (greeted) return; greeted = true; thread.suggest(); if (!isVideo) { thread.note(`You are chatting with ${p.display_name}. Say hello.`); thread.input.focus(); } } },
    onpeer: (kind, d) => { remote.classList.toggle('off', !d.video); peerNote.dataset.media = !d.video ? 'Camera off' + (d.audio ? '' : ', muted') : d.audio ? '' : 'Muted'; peerNote.textContent = peerNote.dataset.media; peerNote.hidden = !peerNote.textContent; },
    onstate: st => { if (id !== run) return;
      if (st === 'connected') { connected(); peerNote.textContent = peerNote.dataset.media ?? ''; peerNote.hidden = !peerNote.textContent; }
      if (st === 'reconnecting' && phase === 'connected' && !away) { peerNote.textContent = 'Connection is unstable. Reconnecting…'; peerNote.hidden = false; }
      if (st === 'failed' && !away) leave('failed'); } });
  await call.start().catch(e => { console.warn(e); if (id === run) leave('failed'); });
}
on('session_ended', e => { if (session?.id === e.session_id && !e.mine) ended(e.reason); });
function ended(reason) {
  if (phase === 'ended' || phase === 'idle' || !session) return;
  const name = session.peer.display_name; run++; last = { ...session, history: [...thread.history] }; teardown();
  thread.close('This chat has ended. It is cleared when you meet someone new.');
  // Straight on to someone new, without a stop in between.
  if (auto && reason !== 'moderation') { if (reason !== 'failed' && reason !== 'blocked') toast(`${name} left.`); search(); return; }
  show('ended', { failed: 'The connection could not be made', timeout: `${name} lost connection`, moderation: 'A moderator ended this chat', blocked: `You blocked ${name}` }[reason] ?? `${name} left the chat`);
}
async function leave(reason, silent, gone) { const s = session; if (!s) return; ended(silent ? 'blocked' : gone ? 'timeout' : reason); if (!silent) await rpc('leave_session', { p_session: s.id, p_reason: reason }).catch(() => {}); }
async function next() {
  if (session) last = { ...session, history: [...thread.history] };
  const s = session, live = phase === 'connected' || phase === 'connecting'; run++; teardown();
  if (s && live) seen.skips++;
  if (s && live) await rpc('leave_session', { p_session: s.id, p_reason: 'skip' }).catch(() => {});
  await search();
}
async function stop() {
  const s = session, was = phase; if (s) last = { ...s, history: [...thread.history] }; run++; teardown(); session = null;
  stopStream(stream); stream = null; local.srcObject = null; thread.clear(); thread.close(IDLE); toggleChat(false); show('idle');
  if (was === 'searching') await rpc('stop_search', { p_client: tab }); else if (s) await rpc('leave_session', { p_session: s.id, p_reason: 'end' });
}
// Messages go to the stranger and, if one was let in, to the staff member.
const link = { tell: m => { if (!staff?.oneWay) staff?.call?.tell(m); return call?.tell(m); }, sendFile: async (head, buf) => { if (!staff?.oneWay) staff?.call?.sendFile(head, buf); return call?.sendFile(head, buf); } };

on('staff_ask', e => {
  if (e.session_id !== session?.id || $('[data-banner=staff]')) return;
  const answer = yes => act(async () => { await rpc('staff_join_answer', { p_join: e.id, p_accept: yes }); $('[data-banner=staff]')?.remove(); if (yes) toast(`They join if ${session?.peer.display_name ?? 'the other person'} agrees too.`); });
  supportBanner('staff', `${e.name} from the DualStrangers team asks to join this chat. If you both agree, they will ${isVideo ? 'see and hear you both and ' : ''}read new messages. Nothing is recorded, and you can remove them at any time.`, [h('button.primary', { type: 'button', onclick: answer(true) }, 'Let them in'), h('button.ghost', { type: 'button', onclick: answer(false) }, 'No')]);
});
on('staff_joined', e => letIn(e, false));
// Staff may speak to a chat at once. Nothing goes back to them unless both people choose to.
on('staff_speaks', e => e.session_id === session?.id && letIn(e, true));
async function letIn(e, oneWay) {
  if (!session || (staff && !staff.oneWay)) return; $('[data-banner=staff]')?.remove(); if (staff) staffLeft(true);
  const video = h('video', { autoplay: true, playsInline: true }), who = { name: e.name, staff: true }; video.setAttribute('playsinline', '');
  const bye = oneWay ? h('button.small', { type: 'button', onclick: act(async ev => { const b = ev.currentTarget; await rpc('staff_join_answer', { p_join: e.id, p_accept: true }); b.textContent = 'Waiting for the other person'; }) }, 'Let them see and hear us')
    : h('button.small', { type: 'button', onclick: act(async () => { const id = e.id; staffLeft(); await rpc('staff_join_leave', { p_join: id }); }) }, 'Remove');
  staff = { id: e.id, name: e.name, oneWay };
  staff.call = new Call({ client: sb, topic: `staff:${e.id}:${state.me.id}`, caller: false, ice: session.ice, stream: oneWay ? null : stream, onchat: raw => thread.receive(raw, who), onremote: ms => { if (video.srcObject !== ms) video.srcObject = ms; video.play().catch(() => {}); }, onstate: st => { if (st === 'failed') staffLeft(); } });
  fill(staffPane, h('div.staff-face', icon('shield')), video, h('div.staff-tag', icon('shield'), h('span', `${e.name}, DualStrangers staff`), isVideo && bye)); staffPane.hidden = !isVideo; if (!isVideo) document.body.append(video);
  thread.list.append(h('li.note.staff-note', icon('shield'), oneWay ? ` ${e.name} from the DualStrangers team is speaking to you both. They cannot see, hear or read this chat. ` : ` ${e.name} from the DualStrangers team is now in this chat. `, !isVideo && bye)); thread.end();
  if (oneWay) toast(`${e.name} from the DualStrangers team is speaking to you both.`);
  staff.video = video; await staff.call.start().catch(() => staffLeft());
}
on('staff_left', () => { $('[data-banner=staff]')?.remove(); staffLeft(); });
function staffLeft(quiet) { if (!staff) return; const s = staff; staff = null; s.call?.close(); s.video?.remove(); staffPane.hidden = true; staffPane.replaceChildren(); $('.staff-note button')?.remove(); if (session && !quiet) thread.note(`${s.name} left the chat.`); }

async function switchCamera() {
  const old = stream?.getVideoTracks()[0]; if (!old) return; const on_ = old.enabled, ended = old.onended; old.onended = null;
  try {
    const { track, back } = await otherCamera(old); track.enabled = on_; stream.removeTrack(old); stream.addTrack(track); track.onended = ended;
    call?.setVideo(track); staff?.call?.setVideo(track); local.srcObject = stream; local.classList.toggle('back', back);
  } catch { toast('The other camera could not be opened.', 'bad'); }
}
function teardown() { clearTimeout(away); away = null; floats.replaceChildren(); backdrop.srcObject = null; backdrop.hidden = true; staffLeft(); $('[data-banner=staff]')?.remove(); clearInterval(poll); clearInterval(ping); clearTimeout(retry); call?.close(); call = null; remote.srcObject = null; remote.classList.remove('off'); delete peerNote.dataset.media; }

function flip(kind) { if (!stream) return; if (call?.toggle) call.toggle(kind); else stream.getTracks().filter(t => t.kind === kind).forEach(t => { t.enabled = !t.enabled; }); syncDevices(); }
function syncDevices() {
  const live = k => stream?.getTracks().some(t => t.kind === k && t.enabled);
  const set = (b, off, icOn, icOff, a, z) => { b.classList.toggle('off', off); b.setAttribute('aria-pressed', off); b.setAttribute('aria-label', off ? z : a); b.title = off ? z : a; b.replaceChildren(icon(off ? icOff : icOn), h('span', off ? z : a)); };
  c.mic.disabled = !stream?.getAudioTracks().length; c.cam.disabled = !stream?.getVideoTracks().length;
  set(c.mic, !live('audio'), 'mic', 'micoff', 'Mute', 'Unmute'); set(c.cam, !live('video'), 'video', 'camoff', 'Camera off', 'Camera on'); local.classList.toggle('off', !live('video')); fill(youBlank, avatar(state.me, 'big'), h('span', stream && !stream.getVideoTracks().length ? 'No camera' : 'Camera off'));
}
function toggleChat(v = !document.body.classList.contains('chat-open')) { document.body.classList.toggle('chat-open', v); thread.visible = v || innerWidth >= 900; if (v) { unread = 0; chatBadge.hidden = true; thread.read(); thread.input.focus(); } }
thread.onincoming = () => { if (isVideo && innerWidth < 900 && !document.body.classList.contains('chat-open')) { chatBadge.textContent = ++unread; chatBadge.hidden = false; } };

addEventListener('pagehide', () => { if (session && ['connecting', 'connected'].includes(phase)) keepForReload(); else if (phase === 'searching') beacon('stop_search', { p_client: tab }); teardown(); stopStream(stream); });
addEventListener('pageshow', e => e.persisted && location.reload());
