// Joining a live chat. Opens only after both people have agreed; both see who is there.
import { h, fill, icon, act, toast } from '../lib.js';
import { admin, rpc, sb } from './core.js';
import { Call, openCamera, stopStream } from '../rtc.js';
import { Thread } from '../chat.js';
let id, stream, calls = [], timer, inside = false;
admin('Join a chat', 'users.moderate', async body => {
  const panel = h('section.panel'); fill(body, panel);
  id = await rpc('admin_join_ask', { p_session: new URLSearchParams(location.search).get('s') });
  const leave = async () => { stop(); await rpc('staff_join_leave', { p_join: id }).catch(() => {}); done('You left the chat.'); };
  const done = text => { stop(); fill(panel, h('h2', text), h('a.button.primary', { href: '/admin/live/' }, 'Back to Live Center')); };
  const waiting = s => fill(panel, h('h2', 'Waiting for both people to agree'), h('p', `${s.people.map(p => p.display_name).join(' and ')} have been asked. ${s.agreed} of 2 agreed so far.`), h('p', h('small', 'They see your name and that you are DualStrangers staff. You join only if both say yes.')), h('button', { type: 'button', onclick: act(leave) }, 'Cancel'));
  const check = async () => { const s = await rpc('admin_join_state', { p_join: id }).catch(() => null); if (!s) return; if (s.status === 'declined') return done('One of them said no.'); if (s.status === 'ended') return done('The chat has ended, or you were removed.'); if (s.status === 'accepted') { if (!inside) { inside = true; await enter(s); } } else waiting(s); };
  await check(); timer = setInterval(check, 2000); addEventListener('pagehide', stop);

  async function enter(s) {
    const video = s.mode === 'video', panes = h('div.support-panes'), thread = new Thread(), controls = h('div.controls');
    if (video) { try { stream = await openCamera(); } catch (e) { toast(e.message, 'bad'); return leave(); } }
    const toggle = (kind, on, off, a, z) => stream?.getTracks().some(t => t.kind === kind) && h('button.control', { type: 'button', onclick: e => { let v; for (const t of stream.getTracks()) if (t.kind === kind) v = t.enabled = !t.enabled; calls.forEach(c => c.announce()); const b = e.currentTarget; b.classList.toggle('off', !v); fill(b, icon(v ? on : off), h('span', v ? a : z)); } }, icon(on), h('span', a));
    fill(controls, toggle('audio', 'mic', 'micoff', 'Mute', 'Unmute'), toggle('video', 'video', 'camoff', 'Camera off', 'Camera on'), h('button.control.stop', { type: 'button', onclick: act(leave) }, icon('end'), h('span', 'Leave')));
    fill(panel, h('p.official-tag', icon('shield'), 'Both people agreed and can see that you are staff. Nothing is recorded.'), panes, controls, thread.el);
    calls = s.people.map(p => {
      const v = h('video', { autoplay: true, playsInline: true }), state = h('small', 'Connecting…'); if (video) panes.append(h('figure', v, h('figcaption', p.display_name, ' ', state)));
      return new Call({ client: sb, topic: `staff:${id}:${p.id}`, caller: true, ice: s.ice, stream, onchat: raw => thread.receive(raw, { name: p.display_name }), onopen: () => thread.open(link), onremote: ms => { if (v.srcObject !== ms) v.srcObject = ms; v.play().catch(() => {}); }, onstate: st => { state.textContent = { connected: 'Connected', reconnecting: 'Reconnecting…', failed: 'Could not connect' }[st]; } });
    });
    if (video) panes.append(h('figure', h('video', { autoplay: true, playsInline: true, muted: true, srcObject: stream }), h('figcaption', 'You')));
    const link = { tell: m => calls.map(c => c.tell(m)).some(Boolean) };
    thread.close('Connecting…'); await Promise.all(calls.map(c => c.start()));
  }
  function stop() { clearInterval(timer); calls.splice(0).forEach(c => c.close()); stopStream(stream); stream = null; }
});
