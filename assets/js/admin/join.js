// Staff in a live chat. Two ways in:
//   Speak now            at once, one way: both people see and hear staff, staff receive nothing
//   Ask to see and hear  two ways, after both people have said yes
import { h, fill, icon, act, toast } from '../lib.js';
import { admin, rpc, sb } from './core.js';
import { Call, openCamera, stopStream } from '../rtc.js';
import { Thread } from '../chat.js';
let id, stream, calls = [], timer, inside = null;
admin('Live chat', 'users.moderate', async body => {
  const q = new URLSearchParams(location.search), panel = h('section.panel'); fill(body, panel);
  id = await rpc(q.has('speak') ? 'admin_speak' : 'admin_join_ask', { p_session: q.get('s') });
  const leave = async () => { stop(); await rpc('staff_join_leave', { p_join: id }).catch(() => {}); done('You left the chat.'); };
  const cut = async () => { stop(); await rpc('admin_end_session', { p_session: q.get('s'), p_reason: 'Ended by staff during a live intervention' }); done('The chat was ended for both people.'); };
  const done = text => { stop(); fill(panel, h('h2', text), h('a.button.primary', { href: '/admin/live/' }, 'Back to Live Center')); };
  const waiting = s => fill(panel, h('h2', 'Waiting for both people to agree'), h('p', `${s.people.map(p => p.display_name).join(' and ')} have been asked. ${s.agreed} of 2 agreed so far.`), h('p', h('small', 'They see your name and that you are DualStrangers staff. You join only if both say yes.')), h('button', { type: 'button', onclick: act(leave) }, 'Cancel'));
  const check = async () => {
    const s = await rpc('admin_join_state', { p_join: id }).catch(() => null); if (!s) return;
    if (s.status === 'declined') return done('One of them said no.'); if (s.status === 'ended') return done('The chat has ended, or you were removed.');
    if (s.status !== 'accepted') return waiting(s);
    const how = s.one_way ? 'one' : 'two'; if (inside !== how) { const upgrade = inside === 'one'; inside = how; if (upgrade) toast('Both agreed. You can now see and hear them.'); await enter(s); }
  };
  addEventListener('pagehide', stop); await check(); timer = setInterval(check, 2000);

  async function enter(s) {
    calls.splice(0).forEach(c => c.close());
    const video = s.mode === 'video', panes = h('div.support-panes'), thread = new Thread(), names = s.people.map(p => p.display_name).join(' and ');
    if (!stream && (video || s.one_way)) { try { stream = await openCamera(); } catch (e) { if (!s.one_way) { toast(e.message, 'bad'); return leave(); } toast('No camera or microphone. You can still write to them.', 'bad'); } }
    const toggle = (kind, on, off, a, z) => stream?.getTracks().some(t => t.kind === kind) && h('button.control', { type: 'button', onclick: e => { let v; for (const t of stream.getTracks()) if (t.kind === kind) v = t.enabled = !t.enabled; calls.forEach(c => c.announce()); const b = e.currentTarget; b.classList.toggle('off', !v); fill(b, icon(v ? on : off), h('span', v ? a : z)); } }, icon(on), h('span', a));
    fill(panel, h('p.official-tag', icon('shield'), s.one_way ? `${names} see and hear you now. You cannot see, hear or read them. If both choose “Let them see and hear us”, you can.` : 'Both people agreed and can see that you are staff. Nothing is recorded.'), panes,
      h('div.controls', toggle('audio', 'mic', 'micoff', 'Mute', 'Unmute'), toggle('video', 'video', 'camoff', 'Camera off', 'Camera on'), h('button.control', { type: 'button', onclick: act(leave) }, icon('out'), h('span', 'Leave')), h('button.control.stop', { type: 'button', onclick: act(cut) }, icon('end'), h('span', 'End their chat'))), thread.el);
    calls = s.people.map(p => {
      const v = h('video', { autoplay: true, playsInline: true }), state = h('small', 'Connecting…');
      panes.append(h('figure', s.one_way ? h('div.unseen', icon('user'), h('span', 'Not visible to you')) : v, h('figcaption', p.display_name, ' ', state)));
      return new Call({ client: sb, topic: `staff:${id}:${p.id}`, caller: true, ice: s.ice, stream, onchat: raw => s.one_way || thread.receive(raw, { name: p.display_name }), onopen: () => thread.open(link), onremote: ms => { if (s.one_way) return; if (v.srcObject !== ms) v.srcObject = ms; v.play().catch(() => {}); }, onstate: st => { state.textContent = { connected: s.one_way ? 'Hears you' : 'Connected', reconnecting: 'Reconnecting…', failed: 'Could not connect' }[st]; } });
    });
    if (stream?.getVideoTracks().length) panes.append(h('figure', h('video', { autoplay: true, playsInline: true, muted: true, srcObject: stream }), h('figcaption', 'You')));
    const link = { tell: m => calls.map(c => c.tell(m)).some(Boolean) };
    thread.close('Connecting…'); await Promise.all(calls.map(c => c.start()));
  }
  function stop() { clearInterval(timer); calls.splice(0).forEach(c => c.close()); stopStream(stream); stream = null; }
});
