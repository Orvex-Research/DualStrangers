// A private conversation thread, used in the live room and on the Messages page.
import { h, icon, act, time, toast, toError } from './lib.js';
import { sb, rpc, on, state } from './api.js';

export class Thread {
  constructor({ ontyping } = {}) {
    this.seen = new Set(); this.id = null; this.ontyping = ontyping;
    this.list = h('ol.bubbles', { 'aria-live': 'polite', 'aria-label': 'Messages' });
    this.input = h('input.message-input', { type: 'text', maxlength: 1000, placeholder: 'Write a message', 'aria-label': 'Message', autocomplete: 'off', oninput: () => { const n = Date.now(); if (n - (this.typed ?? 0) > 2000) { this.typed = n; this.ontyping?.(); } } });
    this.form = h('form.composer', { onsubmit: act(() => this.send()) }, this.input, h('button.primary.square', { type: 'submit', 'aria-label': 'Send' }, icon('send')));
    this.hint = h('p.hint', { hidden: true });
    this.el = h('div.thread', this.list, this.hint, this.form);
    on('message', m => m.conversation_id === this.id && (this.push(m), this.read(), this.onincoming?.()));
    on('read', r => { if (r.conversation_id === this.id) { this.readAt = r.at; this.receipts(); } });
    on('resync', () => this.id && this.load().catch(() => {}));
  }
  async open(id, { closed = false, readAt = null } = {}) {
    this.id = id; this.readAt = readAt; this.seen.clear(); this.list.replaceChildren(); this.setClosed(closed); this.showTyping(false);
    if (id) await this.load();
  }
  setClosed(closed, text = 'This chat has ended.') { this.form.hidden = closed; this.input.disabled = closed; if (closed) { this.hint.textContent = text; this.hint.hidden = false; } else this.hint.hidden = true; }
  async load() {
    const id = this.id, { data, error } = await sb.from('messages').select('id, conversation_id, sender_id, body, created_at').eq('conversation_id', id).order('id', { ascending: false }).limit(200);
    if (error) throw toError(error);
    if (id === this.id) { data.reverse().forEach(m => this.push(m)); if (data.length) this.read(); }
  }
  push(m) {
    if (this.seen.has(m.id)) return; this.seen.add(m.id);
    const mine = m.sender_id === state.me.id;
    this.list.append(h('li', { class: mine ? 'mine' : 'theirs', 'data-at': m.created_at }, h('p', m.body), h('small', time(m.created_at), mine && h('span.tick'))));
    this.list.scrollTop = this.list.scrollHeight; if (!mine) this.showTyping(false); this.receipts();
  }
  note(text) { this.list.append(h('li.note', text)); this.list.scrollTop = this.list.scrollHeight; }
  receipts() { for (const li of this.list.querySelectorAll('.mine')) li.querySelector('.tick').textContent = this.readAt && li.dataset.at <= this.readAt ? ' · Read' : ''; }
  read() { if (document.visibilityState === 'visible' && !this.muted) rpc('mark_read', { p_conversation: this.id }).catch(() => {}); }
  async send() {
    const body = this.input.value.trim(); if (!body || !this.id) return;
    this.input.value = '';
    try { this.push(await rpc('send_message', { p_conversation: this.id, p_body: body })); }
    catch (e) { this.input.value = body; if (e.code === 'CHAT_CLOSED') this.setClosed(true); toast(e.message, 'bad'); }
    this.input.focus();
  }
  showTyping(v) { clearTimeout(this.typingTimer); this.list.querySelector('.typing')?.remove(); if (v) { this.list.append(h('li.theirs.typing', h('p', 'Typing…'))); this.list.scrollTop = this.list.scrollHeight; this.typingTimer = setTimeout(() => this.showTyping(false), 3500); } }
}
