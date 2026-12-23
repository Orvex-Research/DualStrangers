// One direct connection between two people: audio and video (if there is a stream)
// and a data channel for chat. Supabase Realtime carries only the signalling below.
const CONNECT_TIMEOUT = 25000, MAX_RESTARTS = 3;

export class Call {
  constructor({ client, topic, caller, ice, stream = null, onstate, onremote, onpeer, onchat, onopen }) {
    Object.assign(this, { client, topic, caller, stream, ice, onstate, onremote, onpeer, onchat, onopen });
    this.pending = []; this.chain = Promise.resolve(); this.restarts = 0; this.closed = false; this.connected = false;
  }

  async start() {
    let servers = this.ice.servers ?? [];
    if (this.ice.edge) {
      const { data } = await this.client.functions.invoke('turn-credentials').catch(() => ({}));
      if (Array.isArray(data?.iceServers)) servers = [...servers, ...data.iceServers];
    }
    if (this.closed) return;
    const pc = this.pc = new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: this.ice.relay_only ? 'relay' : 'all' });
    const remote = new MediaStream();
    for (const t of this.stream?.getTracks() ?? []) pc.addTrack(t, this.stream);
    if (this.onchat) { // negotiated: both sides open the same channel, no extra round trip
      this.dc = pc.createDataChannel('chat', { negotiated: true, id: 0 });
      this.dc.onopen = () => !this.closed && this.onopen?.(); this.dc.onmessage = e => !this.closed && this.onchat(e.data);
    }
    pc.ontrack = e => { remote.addTrack(e.track); this.onremote(remote); };
    pc.onicecandidate = e => e.candidate && this.send('ice', e.candidate.toJSON());
    pc.onconnectionstatechange = () => this.watch();

    await this.client.realtime.setAuth();
    if (this.closed) return;
    this.channel = this.client.channel(this.topic, { config: { private: true } })
      .on('broadcast', { event: 'signal' }, m => { this.chain = this.chain.then(() => this.closed ? null : this.receive(m.payload)).catch(e => console.warn('signal', e)); })
      .subscribe(s => { if (s === 'SUBSCRIBED' && !this.closed) this.hello(); });
    this.deadline = setTimeout(() => !this.connected && this.fail(), CONNECT_TIMEOUT);
  }

  send(kind, data) { if (!this.closed) this.channel?.send({ type: 'broadcast', event: 'signal', payload: { kind, data } }); }

  // Sends to the other browser directly. Returns false if the channel is not open.
  tell(data) { if (this.dc?.readyState !== 'open') return false; this.dc.send(JSON.stringify(data)); return true; }

  // Neither side knows when the other has joined the channel, so both say hello until answered.
  hello() { clearInterval(this.greeter); this.send('hello', false); if (!this.met) this.greeter = setInterval(() => this.send('hello', false), 1500); }

  async receive({ kind, data }) {
    const pc = this.pc;
    if (kind === 'hello') {
      clearInterval(this.greeter);
      if (!data) this.send('hello', true);
      if (!this.met) { this.met = true; this.announce(); if (this.caller) await this.offer(); }
    } else if (kind === 'offer' && !this.caller) {
      await pc.setRemoteDescription(new RTCSessionDescription(data)); await this.flush();
      await pc.setLocalDescription(await pc.createAnswer());
      this.send('answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
    } else if (kind === 'answer' && this.caller && pc.signalingState === 'have-local-offer') {
      clearTimeout(this.resend); await pc.setRemoteDescription(new RTCSessionDescription(data)); await this.flush();
    } else if (kind === 'ice') {
      const c = new RTCIceCandidate(data);
      if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else this.pending.push(c);
    } else if (kind === 'restart' && this.caller) await this.restart();
    else if (kind === 'media') this.onpeer?.(kind, data);
  }
  async flush() { for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c).catch(() => {}); }

  async offer(options) {
    await this.pc.setLocalDescription(await this.pc.createOffer(options)); this.sendOffer(4);
  }
  sendOffer(left) {
    const d = this.pc.localDescription; if (this.closed || !d) return;
    this.send('offer', { type: d.type, sdp: d.sdp }); clearTimeout(this.resend);
    if (left) this.resend = setTimeout(() => this.pc.signalingState === 'have-local-offer' && this.sendOffer(left - 1), 4000);
  }

  watch() {
    if (this.closed) return;
    const s = this.pc.connectionState; clearTimeout(this.wobble);
    if (s === 'connected') { clearTimeout(this.deadline); this.connected = true; this.restarts = 0; this.onstate('connected'); }
    else if (s === 'disconnected') { this.onstate('reconnecting'); this.wobble = setTimeout(() => this.recover(), 4000); }
    else if (s === 'failed') { this.onstate('reconnecting'); this.recover(); }
  }
  recover() {
    if (this.closed) return;
    if (++this.restarts > MAX_RESTARTS) return this.fail();
    if (this.caller) this.chain = this.chain.then(() => this.restart()).catch(() => {}); else this.send('restart');
    this.wobble = setTimeout(() => this.pc.connectionState !== 'connected' && this.recover(), 7000);
  }
  async restart() { if (!this.closed && this.pc.signalingState === 'stable') await this.offer({ iceRestart: true }); }
  fail() { if (!this.closed) this.onstate('failed'); }

  announce() { if (!this.stream) return; const on = k => this.stream?.getTracks().some(t => t.kind === k && t.enabled); this.send('media', { audio: on('audio'), video: on('video') }); }
  toggle(kind) { let v = false; for (const t of this.stream.getTracks()) if (t.kind === kind) v = t.enabled = !t.enabled; this.announce(); return v; }

  close() {
    if (this.closed) return; this.closed = true;
    clearInterval(this.greeter); clearTimeout(this.deadline); clearTimeout(this.wobble); clearTimeout(this.resend);
    if (this.dc) this.dc.onopen = this.dc.onmessage = null;
    if (this.pc) { this.pc.ontrack = this.pc.onicecandidate = this.pc.onconnectionstatechange = null; this.pc.close(); }
    if (this.channel) this.client.removeChannel(this.channel);
  }
}

export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the camera here. Open the site over HTTPS in a current version of Chrome, Safari, Firefox or Edge.');
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    throw new Error({
      NotAllowedError: 'Camera and microphone access is blocked. Allow both in your browser’s site settings, then try again.',
      NotFoundError: 'We could not find a camera and microphone. Connect them, or use text chat.',
      NotReadableError: 'Another app is using your camera or microphone. Close it and try again.',
    }[e.name] ?? 'Your camera could not start. Reload the page and try again.');
  }
}
export const stopStream = s => s?.getTracks().forEach(t => t.stop());
