// Official video support, used by both the visitor and the staff member.
// The channel only opens after the visitor has accepted (enforced in the database).
import { h, icon, act, toast } from './lib.js';
import { Call, openCamera, stopStream } from './rtc.js';

export async function supportCall({ client, rpc, conversation, caller, mount, themLabel, onend }) {
  const stream = await openCamera(), remote = h('video', { autoplay: true, playsInline: true }), local = h('video', { autoplay: true, playsInline: true, muted: true, srcObject: stream });
  const status = h('p.call-status', { role: 'status' }, 'Connecting…');
  let call; const flip = (kind, on, off, a, z) => h('button.control', { type: 'button', onclick: e => { const v = call.toggle(kind), b = e.currentTarget; b.classList.toggle('off', !v); b.setAttribute('aria-pressed', !v); b.replaceChildren(icon(v ? on : off), h('span', v ? a : z)); } }, icon(on), h('span', a));
  const close = () => { call.close(); stopStream(stream); box.remove(); removeEventListener('pagehide', close); };
  const box = h('div.support-call', h('p.official-tag', icon('shield'), 'Official support call. Not recorded.'), h('div.support-panes', h('figure', remote, h('figcaption', themLabel)), h('figure', local, h('figcaption', 'You'))), status,
    h('div.controls', flip('audio', 'mic', 'micoff', 'Mute', 'Unmute'), flip('video', 'video', 'camoff', 'Camera off', 'Camera on'), h('button.control.stop', { type: 'button', onclick: act(async () => { close(); await onend(); }) }, icon('stop'), h('span', 'End call'))));
  call = new Call({ client, topic: `support:${conversation}`, caller, ice: await rpc('support_ice', { p_conv: conversation }), stream,
    onremote: s => { remote.srcObject = s; remote.play().catch(() => {}); },
    onstate: s => { if (s === 'failed') { close(); toast('The support call could not connect.', 'bad'); onend(); } else status.textContent = { connected: 'Connected', reconnecting: 'Reconnecting…' }[s]; } });
  mount.prepend(box); addEventListener('pagehide', close); await call.start();
  return { close };
}
export function supportThread({ rpc, side }) {
  const list = h('ol.bubbles', { 'aria-live': 'polite' }), input = h('input.message-input', { maxlength: 1000, placeholder: 'Write a message', 'aria-label': 'Message', autocomplete: 'off' });
  const form = h('form.composer', { onsubmit: act(async () => { const b = input.value.trim(); if (!b) return; await rpc('support_send', { p_conv: api.id, p_body: b }); input.value = ''; await api.load(); }) }, input, h('button.primary.square', { type: 'submit', 'aria-label': 'Send' }, icon('send')));
  const api = { id: null, el: h('div.thread', list, form), form, async load() {
    const id = api.id, rows = await rpc('support_messages_list', { p_conv: id }); if (id !== api.id) return;
    list.replaceChildren(...rows.map(m => h('li', { class: m.sender_kind === 'system' ? 'note' : m.sender_kind === side ? 'mine' : 'theirs' }, m.sender_kind === 'system' ? m.body : [h('p', m.sender_kind === 'admin' && h('b.staff', icon('shield'), `${m.sender_name}, DualStrangers staff`), m.sender_kind === 'user' && side === 'admin' && h('b', m.sender_name), m.body), h('small', new Date(m.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))])));
    list.scrollTop = list.scrollHeight;
  } };
  return api;
}
