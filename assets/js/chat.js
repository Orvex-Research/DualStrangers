// The chat with the current stranger. Everything goes straight to their browser and is
// kept only in this page: gone when a new stranger arrives or the page closes. A reload keeps
// it for a few seconds in this tab's own storage so that the chat can continue.
import { h, icon, act, time, toast } from './lib.js';
import { findBadWord } from './words.js';

const MAX = 1000, MAX_FILE = 3e6, TYPES = { photo: ['image/jpeg'], voice: ['audio/webm', 'audio/mp4', 'audio/ogg'] };
const clean = t => String(t).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '').trim().slice(0, MAX);
import { starters } from './i18n.js';
const STARTERS = ['What made you smile today?', 'What are you listening to lately?', 'Tea or coffee?', 'What is the best thing you ate this week?', 'What are you strangely good at?', 'Beach or mountains?', 'What did you want to be as a kid?', 'Which film can you watch again and again?', 'What is a word everyone should learn in your language?', 'What are you looking forward to?', 'Early bird or night owl?', 'What is on your mind right now?'];
export class Thread {
  // filter: { list, hit(word) } — hit() reports the word and returns what to tell the person
  constructor() {
    this.history = []; this.link = null; this.sent = []; this.visible = true; this.share = {}; this.filter = null; this.sources = new Map(); this.urls = [];
    this.list = h('ol.bubbles', { 'aria-live': 'polite', 'aria-label': 'Messages' });
    this.input = h('input.message-input', { type: 'text', maxlength: MAX, placeholder: 'Message', 'aria-label': 'Message', autocomplete: 'off', enterkeyhint: 'send', oninput: () => { const n = Date.now(); if (n - (this.typed ?? 0) > 2000) { this.typed = n; this.link?.tell({ t: 'typing' }); } } });
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: act(async () => { const f = file.files[0]; file.value = ''; if (f) await this.sendPhoto(f); }) });
    this.photoBtn = h('button.round', { type: 'button', hidden: true, 'aria-label': 'Send a photo', title: 'Send a photo', onclick: () => file.click() }, icon('photo'));
    this.voiceBtn = h('button.round', { type: 'button', hidden: true, 'aria-label': 'Record a voice note', title: 'Record a voice note', onclick: act(() => this.recorder ? this.stopVoice(true) : this.startVoice()) }, icon('mic'));
    this.form = h('form.composer', { onsubmit: act(() => this.send()) }, this.photoBtn, file, this.voiceBtn, this.input, h('button.primary.round', { type: 'submit', 'aria-label': 'Send' }, icon('up')));
    this.hint = h('p.hint', { hidden: true }); this.starters = h('div.starters', { hidden: true, role: 'group', 'aria-label': 'Conversation starters' }); this.el = h('div.thread', this.list, this.hint, this.starters, this.form);
    document.addEventListener('visibilitychange', () => this.read());
  }
  setSharing({ photo, voice }) { this.share = { photo, voice: voice && !!window.MediaRecorder }; this.photoBtn.hidden = !photo; this.voiceBtn.hidden = !this.share.voice; }
  clear() { this.stopVoice(false); this.history = []; this.sent = []; this.sources.clear(); this.list.replaceChildren(); this.urls.splice(0).forEach(u => URL.revokeObjectURL(u)); this.showTyping(false); this.link = null; }
  // Three questions to break the ice, until someone has written.
  suggest() { this.starters.replaceChildren(...[...(starters ?? STARTERS)].sort(() => Math.random() - .5).slice(0, 3).map(q => h('button', { type: 'button', onclick: act(async () => { this.input.value = q; await this.send(); }) }, q))); this.starters.hidden = this.history.length > 0; }
  open(link) { this.link = link; this.form.hidden = false; this.input.disabled = false; this.hint.hidden = true; }
  close(text) { this.starters.hidden = true; this.stopVoice(false); this.link = null; this.showTyping(false); this.form.hidden = this.input.disabled = true; this.hint.textContent = text; this.hint.hidden = !text; }

  // The other browser is not trusted: size, rate, type and shape are checked here.
  // who: { name, staff } labels a third person in the chat.
  receive(raw, who) {
    const key = who?.name ?? '', s = this.sources.get(key) ?? { got: [], file: null }; this.sources.set(key, s);
    if (raw instanceof ArrayBuffer) return this.piece(s, raw, who);
    if (typeof raw !== 'string' || raw.length > 5000) return; let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.t === 'typing') return who || this.showTyping(true);
    if (m?.t === 'read') return who || this.list.querySelectorAll('.mine .tick').forEach(x => { x.textContent = 'Read'; });
    const n = Date.now(); s.got = s.got.filter(x => n - x < 10000); if (s.got.push(n) > 20) return;
    if (m?.t === 'file') { s.file = TYPES[m.kind]?.includes(m.mime) && this.share[m.kind] && m.size > 0 && m.size <= MAX_FILE ? { kind: m.kind, mime: m.mime, size: m.size, have: 0, parts: [] } : null; return; }
    if (m?.t !== 'msg' || !clean(m.body)) return;
    let body = clean(m.body); if (this.filter && !who?.staff && findBadWord(body, this.filter.list)) body = '(hidden: bad language)';
    this.push(false, body, who); this.onincoming?.(); this.read();
  }
  piece(s, buf, who) {
    const f = s.file; if (!f) return; f.have += buf.byteLength; if (f.have > f.size) { s.file = null; return; }
    f.parts.push(buf); if (f.have === f.size) { s.file = null; this.attach(false, f.kind, new Blob(f.parts, { type: f.mime }), who); this.onincoming?.(); this.read(); }
  }
  tooFast() { const n = Date.now(); this.sent = this.sent.filter(x => n - x < 10000); if (this.sent.length >= 12) { toast('That was a bit fast. Wait a moment and try again.', 'bad'); return true; } this.sent.push(n); return false; }
  async send() {
    const body = clean(this.input.value); if (!body) return;
    const bad = this.filter && findBadWord(body, this.filter.list);
    if (bad) { this.input.value = ''; const text = await this.filter.hit(bad); if (text) toast(text, 'bad'); return; }
    if (this.tooFast()) return;
    if (!this.link?.tell({ t: 'msg', body })) return toast('Not connected right now. Try again in a moment.', 'bad');
    this.input.value = ''; this.push(true, body); this.input.focus();
  }
  async sendFile(kind, blob) {
    if (blob.size > MAX_FILE) return toast('That is too large to send.', 'bad'); if (this.tooFast()) return;
    const mime = blob.type.split(';')[0], ok = await this.link?.sendFile({ t: 'file', kind, mime, size: blob.size }, await blob.arrayBuffer());
    if (ok) this.attach(true, kind, new Blob([blob], { type: mime })); else toast('It could not be sent. Try again.', 'bad');
  }
  async sendPhoto(file) {
    const img = await createImageBitmap(file).catch(() => null); if (!img) return toast('That photo could not be read.', 'bad');
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); // redrawing removes the place and time stored in the photo
    await this.sendFile('photo', await new Promise(r => c.toBlob(r, 'image/jpeg', .85)));
  }
  async startVoice() {
    const live = this.micTrack?.(), stream = live ? new MediaStream([live.clone()]) : await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) return toast('Allow the microphone to record a voice note.', 'bad');
    stream.getTracks().forEach(t => { t.enabled = true; });
    const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)), rec = this.recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 }), parts = [];
    rec.ondataavailable = e => parts.push(e.data); rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); if (rec.keep && parts.length) this.sendFile('voice', new Blob(parts, { type: rec.mimeType })); };
    rec.start(); this.voiceBtn.classList.add('recording'); this.voiceBtn.setAttribute('aria-label', 'Stop and send'); this.input.placeholder = 'Recording… tap the mic to send'; this.recTimer = setTimeout(() => this.stopVoice(true), 60000);
  }
  stopVoice(keep) { const r = this.recorder; if (!r) return; this.recorder = null; clearTimeout(this.recTimer); r.keep = keep; if (r.state !== 'inactive') r.stop(); this.voiceBtn.classList.remove('recording'); this.voiceBtn.setAttribute('aria-label', 'Record a voice note'); this.input.placeholder = 'Message'; }

  attach(mine, kind, blob, who) {
    const url = URL.createObjectURL(blob); this.urls.push(url); const ext = { 'image/jpeg': 'jpg', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[blob.type];
    const view = kind === 'voice' ? h('audio', { src: url, controls: true }) : mine ? h('img', { src: url, alt: 'Photo you sent' })
      : h('button.veil', { type: 'button', onclick: e => e.currentTarget.classList.add('open') }, h('img', { src: url, alt: 'Photo from the other person' }), h('span', 'Tap to view'));
    this.row(mine, [h('div.media', view)], `[${kind === 'voice' ? 'voice note' : 'photo'}]`, who, h('a', { href: url, download: `dualstrangers-${Date.now()}.${ext}`, title: 'Keep a copy on this device' }, 'Save'));
  }
  push(mine, body, who) { this.row(mine, [h('p', who && h('b', { class: who.staff ? 'staff' : '' }, who.staff && icon('shield'), who.staff ? `${who.name}, DualStrangers staff` : who.name), body)], body, who); }
  row(mine, nodes, body, who, extra) {
    this.starters.hidden = true; this.onrow?.(mine, body, who); const at = new Date().toISOString(); this.history.push({ mine, body: who ? `${who.name}: ${body}` : body, at }); if (this.history.length > 500) { this.history.shift(); this.list.firstChild?.remove(); }
    this.showTyping(false); this.list.append(h('li', { class: mine ? 'mine' : 'theirs' }, nodes, h('small', time(at), extra && [' ', extra], mine && [' ', h('span.tick')]))); this.end();
  }
  // Puts back a message kept while this page reloaded.
  restore(m) { const f = this.onrow; this.onrow = null; this.push(!!m.mine, String(m.body)); this.onrow = f; this.history.at(-1).at = m.at; this.list.lastChild.querySelector('small').firstChild.textContent = time(m.at); }
  note(text) { this.list.append(h('li.note', text)); this.end(); }
  end() { this.list.scrollTop = this.list.scrollHeight; }
  read() { if (this.visible && document.visibilityState === 'visible' && this.history.at(-1)?.mine === false) this.link?.tell({ t: 'read' }); }
  showTyping(v) { clearTimeout(this.timer); this.list.querySelector('.typing')?.remove(); if (v) { this.list.append(h('li.theirs.typing', { 'aria-label': 'Typing' }, h('p', h('i'), h('i'), h('i')))); this.end(); this.timer = setTimeout(() => this.showTyping(false), 3500); } }
}
