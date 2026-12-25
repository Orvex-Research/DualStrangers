// Video quality. The browser still lowers it by itself when a network cannot keep up.
const MAX_BITRATE = 4_000_000, START_KBPS = 1800;
// Chrome begins at a blurry 300 kbit/s and climbs slowly; ask it to begin higher.
const quickStart = sdp => sdp.replace(/(a=fmtp:(\d+) [^\r\n]*)/g, (line, all, id) => new RegExp(`a=rtpmap:${id} (VP8|VP9|H264|AV1)/`, 'i').test(sdp) && !/x-google/.test(all) ? `${all};x-google-start-bitrate=${START_KBPS}` : line)
  .replace(/(a=rtpmap:(\d+) VP8\/90000)(?![\s\S]*a=fmtp:\2 )/i, (_, all, id) => `${all}\r\na=fmtp:${id} x-google-start-bitrate=${START_KBPS}`);
// One direct connection between two people: audio and video (if there is a stream)
// and a data channel for chat. Supabase Realtime carries only the signalling below.
const CONNECT_TIMEOUT = 25000, MAX_RESTARTS = 2;

export class Call {
  constructor({ client, topic, caller, ice, stream = null, onstate, onremote, onpeer, onchat, onopen }) {
    Object.assign(this, { client, topic, caller, stream, ice, onstate, onremote, onpeer, onchat, onopen });
    this.me = crypto.randomUUID(); this.chain = Promise.resolve(); this.closed = false;
  }

  async start() {
    let servers = this.ice.servers ?? [];
    if (this.ice.edge) {
      const { data } = await this.client.functions.invoke('turn-credentials').catch(() => ({}));
      if (Array.isArray(data?.iceServers)) servers = [...servers, ...data.iceServers];
    }
    if (this.closed) return;
    this.servers = servers; this.build();
    await this.client.realtime.setAuth();
    if (this.closed) return;
    this.channel = this.client.channel(this.topic, { config: { private: true } })
      .on('broadcast', { event: 'signal' }, m => { this.chain = this.chain.then(() => this.closed ? null : this.receive(m.payload)).catch(e => console.warn('signal', e)); })
      .subscribe(s => { if (s === 'SUBSCRIBED' && !this.closed) this.hello(); });
  }

  build() {
    this.drop(); this.pending = []; this.restarts = 0; this.connected = false; this.met = false; this.videoSender = null;
    const pc = this.pc = new RTCPeerConnection({ iceServers: this.servers, iceTransportPolicy: this.ice.relay_only ? 'relay' : 'all' });
    const remote = new MediaStream();
    for (const t of this.stream?.getTracks() ?? []) pc.addTrack(t, this.stream);
    // Without a camera or microphone of our own, still ask to receive theirs.
    if (this.stream && this.caller) for (const k of ['audio', 'video']) if (!this.stream.getTracks().some(t => t.kind === k)) pc.addTransceiver(k, { direction: 'recvonly' });
    if (this.onchat) { // negotiated: both sides open the same channel, no extra round trip
      this.dc = pc.createDataChannel('chat', { negotiated: true, id: 0 }); this.dc.binaryType = 'arraybuffer';
      this.dc.onopen = () => !this.closed && this.onopen?.(); this.dc.onmessage = e => !this.closed && this.onchat(e.data);
    }
    pc.ontrack = e => { remote.addTrack(e.track); this.onremote(remote); };
    pc.onicecandidate = e => e.candidate && this.send('ice', e.candidate.toJSON());
    pc.onconnectionstatechange = () => this.watch();
    this.deadline = setTimeout(() => !this.connected && this.fail(), CONNECT_TIMEOUT);
  }

  send(kind, data) { if (!this.closed) this.channel?.send({ type: 'broadcast', event: 'signal', payload: { kind, data } }); }

  // Sends to the other browser directly. Returns false if the channel is not open.
  tell(data) { if (this.dc?.readyState !== 'open') return false; this.dc.send(JSON.stringify(data)); return true; }

  // Sends a photo or voice note in small pieces, waiting whenever the connection is busy.
  async sendFile(head, buffer) {
    if (!this.tell(head)) return false;
    for (let i = 0; i < buffer.byteLength; i += 16384) {
      while (this.dc?.readyState === 'open' && this.dc.bufferedAmount > 524288) await new Promise(r => setTimeout(r, 40));
      if (this.dc?.readyState !== 'open') return false;
      this.dc.send(buffer.slice(i, i + 16384));
    }
    return true;
  }
  // Sharp pictures first: when the network is slow, drop frames a little before detail.
  sharpen() {
    for (const s of this.pc.getSenders()) if (s.track?.kind === 'video') {
      const p = s.getParameters(); if (!p.encodings?.length) continue;
      p.encodings[0].maxBitrate = MAX_BITRATE; p.encodings[0].maxFramerate = 30; p.degradationPreference = 'balanced'; s.setParameters(p).catch(() => {});
    }
  }
  setVideo(track) { const s = this.pc?.getSenders().find(x => x.track?.kind === 'video') ?? this.videoSender; if (s) { this.videoSender = s; s.replaceTrack(track).catch(() => {}); } }

  // Neither side knows when the other has joined the channel, so both say hello until answered.
  hello() { const say = () => this.send('hello', { ack: false, me: this.me }); clearInterval(this.greeter); say(); if (!this.met) this.greeter = setInterval(say, 1500); }

  async receive({ kind, data }) {
    if (kind === 'hello') {
      const id = data?.me ?? 'unknown', ack = data === true || data?.ack; clearInterval(this.greeter);
      if (this.peer && this.peer !== id) this.build(); this.peer = id; // they reloaded their page
      if (!ack) this.send('hello', { ack: true, me: this.me });
      if (!this.met) { this.met = true; this.announce(); if (this.caller) await this.offer(); }
    } else if (kind === 'offer' && !this.caller) { const pc = this.pc;
      await pc.setRemoteDescription({ type: data.type, sdp: quickStart(data.sdp) }); await this.flush();
      await pc.setLocalDescription(await pc.createAnswer());
      this.send('answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
    } else if (kind === 'answer' && this.caller && this.pc.signalingState === 'have-local-offer') {
      clearTimeout(this.resend); await this.pc.setRemoteDescription({ type: data.type, sdp: quickStart(data.sdp) }); await this.flush();
    } else if (kind === 'ice') {
      const c = new RTCIceCandidate(data);
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(c).catch(() => {}); else this.pending.push(c);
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
    if (s === 'connected') { clearTimeout(this.deadline); this.connected = true; this.restarts = 0; this.sharpen(); this.onstate('connected'); }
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
    if (this.closed) return; this.closed = true; clearInterval(this.greeter); this.drop();
    if (this.channel) this.client.removeChannel(this.channel);
  }
  drop() {
    clearTimeout(this.deadline); clearTimeout(this.wobble); clearTimeout(this.resend);
    if (this.dc) this.dc.onopen = this.dc.onmessage = null;
    if (this.pc) { this.pc.ontrack = this.pc.onicecandidate = this.pc.onconnectionstatechange = null; this.pc.close(); }
  }
}

// Full HD where the camera has it. Phones get HD: more only makes them hot and slow.
const handheld = matchMedia('(pointer: coarse)').matches, VIDEO = facing => ({ width: { ideal: handheld ? 1280 : 1920 }, height: { ideal: handheld ? 720 : 1080 }, frameRate: { ideal: 30 }, facingMode: facing }), AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
// Uses whatever the device has: camera and microphone, or only one of them.
export async function openCamera({ voice = true } = {}) {
  const media = navigator.mediaDevices;
  if (!media?.getUserMedia) throw new Error('This browser cannot use the camera here. Use a current version of Chrome, Safari, Firefox or Edge.');
  const tries = [{ video: VIDEO('user'), audio: voice && AUDIO }, { video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }, ...(voice ? [{ video: false, audio: AUDIO }] : [])];
  let first;
  for (const t of tries) { try { return await media.getUserMedia(t); } catch (e) { first ??= e; if (!['NotFoundError', 'OverconstrainedError', 'NotReadableError'].includes(e.name)) break; } }
  const err = new Error({
    NotAllowedError: 'Camera and microphone access is blocked. Tap the icon beside the address, allow both, then press Start again.',
    NotFoundError: 'This device has no camera or microphone that the browser can see. Connect one, or use text chat.',
    NotReadableError: 'Another app is using your camera or microphone. Close it and try again.',
  }[first.name] ?? 'Your camera could not start. Reload the page and try again.');
  err.noDevice = first.name === 'NotFoundError'; throw err;
}
// Front and back camera on phones; the next connected camera on computers.
export async function otherCamera(current) {
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), now = current?.getSettings() ?? {};
  const touch = matchMedia('(pointer: coarse)').matches, back = now.facingMode !== 'environment';
  current?.stop(); // phones cannot open two cameras at once
  const want = touch ? VIDEO({ ideal: back ? 'environment' : 'user' }) : { ...VIDEO('user'), facingMode: undefined, deviceId: { exact: cams[(cams.findIndex(c => c.deviceId === now.deviceId) + 1) % cams.length].deviceId } };
  const s = await navigator.mediaDevices.getUserMedia({ video: want }); return { track: s.getVideoTracks()[0], back: touch && back };
}
export const cameraCount = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').length;
export const stopStream = s => s?.getTracks().forEach(t => t.stop());
