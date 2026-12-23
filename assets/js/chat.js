// The chat with the current stranger. Messages go straight to their browser and are
// kept only in this page's memory: gone when a new stranger arrives or the page closes.
import { h, icon, act, time, toast } from './lib.js';

const MAX = 1000, clean = t => String(t).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').trim().slice(0, MAX);
export class Thread {
  constructor() {
    this.history = []; this.link = null; this.sent = []; this.got = []; this.visible = true;
    this.list = h('ol.bubbles', { 'aria-live': 'polite', 'aria-label': 'Messages' });
    this.input = h('input.message-input', { type: 'text', maxlength: MAX, placeholder: 'Message', 'aria-label': 'Message', autocomplete: 'off', oninput: () => { const n = Date.now(); if (n - (this.typed ?? 0) > 2000) { this.typed = n; this.link?.tell({ t: 'typing' }); } } });
    this.button = h('button.primary.round', { type: 'submit', 'aria-label': 'Send' }, icon('up'));
    this.form = h('form.composer', { onsubmit: act(() => this.send()) }, this.input, this.button);
    this.hint = h('p.hint', { hidden: true }); this.el = h('div.thread', this.list, this.hint, this.form);
    document.addEventListener('visibilitychange', () => this.read());
  }
  clear() { this.history = []; this.sent = []; this.got = []; this.list.replaceChildren(); this.showTyping(false); this.link = null; }
  open(link) { this.link = link; this.form.hidden = false; this.input.disabled = false; this.hint.hidden = true; }
  close(text) { this.link = null; this.showTyping(false); this.form.hidden = this.input.disabled = true; this.hint.textContent = text; this.hint.hidden = !text; }
  // The other browser is not trusted: size, rate and shape are checked here.
  receive(raw) {
    if (typeof raw !== 'string' || raw.length > 5000) return; let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.t === 'typing') return this.showTyping(true);
    if (m?.t === 'read') return this.list.querySelectorAll('.mine .tick').forEach(x => { x.textContent = 'Read'; });
    if (m?.t !== 'msg' || !clean(m.body)) return;
    const n = Date.now(); this.got = this.got.filter(x => n - x < 10000); if (this.got.push(n) > 20) return;
    this.push(false, clean(m.body)); this.onincoming?.(); this.read();
  }
  async send() {
    const body = clean(this.input.value); if (!body) return;
    const n = Date.now(); this.sent = this.sent.filter(x => n - x < 10000); if (this.sent.length >= 12) return toast('That was a bit fast. Wait a moment and try again.', 'bad');
    if (!this.link?.tell({ t: 'msg', body })) return toast('Not connected right now. Try again in a moment.', 'bad');
    this.sent.push(n); this.input.value = ''; this.push(true, body); this.input.focus();
  }
  push(mine, body) {
    const at = new Date().toISOString(); this.history.push({ mine, body, at }); if (this.history.length > 500) { this.history.shift(); this.list.firstChild?.remove(); }
    this.showTyping(false); this.list.append(h('li', { class: mine ? 'mine' : 'theirs' }, h('p', body), h('small', time(at), mine && [' ', h('span.tick')]))); this.end();
  }
  note(text) { this.list.append(h('li.note', text)); this.end(); }
  end() { this.list.scrollTop = this.list.scrollHeight; }
  read() { if (this.visible && document.visibilityState === 'visible' && this.history.at(-1)?.mine === false) this.link?.tell({ t: 'read' }); }
  showTyping(v) { clearTimeout(this.timer); this.list.querySelector('.typing')?.remove(); if (v) { this.list.append(h('li.theirs.typing', { 'aria-label': 'Typing' }, h('p', h('i'), h('i'), h('i')))); this.end(); this.timer = setTimeout(() => this.showTyping(false), 3500); } }
}
