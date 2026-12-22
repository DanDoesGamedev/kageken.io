// Proximity voice (#21). Every joiner sends its mic to the host only; the host mixes one stream per listener with the volume `level(from, to)` gives, so nobody receives a voice they could not hear.
// Browser audio only: who hears whom is speech.js, what talking does in the round is game.js.
export class Voice {
  // host: true mixes. level(from, to) = 0..1; heard(id) = this person is talking now. Ids are connection ids; the host itself is 'host'.
  constructor({ T, host, level, heard, onState }) { Object.assign(this, { T, host, level, heard, onState }); this.people = new Map(); this.mic = null; this.state = 'off'; if (host) { this.ctx = new AudioContext(); this.ctx.resume(); this.person('host'); } }

  // A person in the mix. Listeners other than the host get their own output stream.
  person(id, tx = null) {
    const ctx = this.ctx, p = { id, tx, src: null, meter: ctx.createAnalyser(), to: new Map(), out: id === 'host' ? ctx.destination : ctx.createMediaStreamDestination() }; p.meter.fftSize = 512; p.buf = new Float32Array(512);
    for (const o of this.people.values()) { this.wire(p, o); this.wire(o, p); }
    this.people.set(id, p); return p;
  }
  wire(from, to) { const g = this.ctx.createGain(); g.gain.value = 0; from.meter.connect(g); g.connect(to.out); from.to.set(to.id, g); }
  feed(p, stream) { p.src?.disconnect(); p.src = stream ? this.ctx.createMediaStreamSource(stream) : null; p.src?.connect(p.meter); }

  // A connection is up. tx = its audio transceiver (agreed at connect time, net.js).
  add(id, tx) {
    if (!tx) return; const stream = new MediaStream([tx.receiver.track]), el = new Audio(); el.srcObject = stream; el.muted = this.host; el.play().catch(() => {}); // Chrome only decodes a remote voice that also plays in an element; the host's copy is muted
    if (!this.host) { this.tx = tx; this.el = el; if (this.mic) tx.sender.replaceTrack(this.mic.getAudioTracks()[0]); return; }
    const p = this.person(id, tx); p.el = el; this.feed(p, stream); tx.sender.replaceTrack(p.out.stream.getAudioTracks()[0]);
  }
  remove(id) { const p = this.people.get(id); if (!p) return; this.people.delete(id); this.feed(p, null); p.meter.disconnect(); p.el.srcObject = null; for (const o of this.people.values()) { o.to.get(id)?.disconnect(); o.to.delete(id); } }

  // Mic on or off. Off really stops the device, so the browser's recording sign goes away.
  async toggle() {
    if (this.state === 'asking') return;
    if (this.mic) { this.mic.getTracks().forEach(t => t.stop()); this.mic = null; this.use(null); return this.set('off'); }
    this.set('asking');
    try { const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (this.closed) return mic.getTracks().forEach(t => t.stop()); this.mic = mic; this.use(mic); this.set('on'); }
    catch { this.set('blocked'); }
  }
  use(mic) { if (this.host) { this.ctx.resume(); this.feed(this.people.get('host'), mic); } else this.tx?.sender.replaceTrack(mic?.getAudioTracks()[0] ?? null); }
  set(state) { this.state = state; this.onState?.(state); }

  // Host, several times a second: volumes follow the players, and whoever is loud enough counts as talking.
  update(now) {
    if (!this.host || now - (this.last ?? 0) < 0.08) return; this.last = now;
    for (const p of this.people.values()) {
      for (const [to, g] of p.to) g.gain.setTargetAtTime(this.level(p.id, to), this.ctx.currentTime, 0.06);
      if (!p.src) continue; p.meter.getFloatTimeDomainData(p.buf); let sum = 0; for (const v of p.buf) sum += v * v;
      if (Math.sqrt(sum / p.buf.length) > this.T.voice_threshold) this.heard(p.id);
    }
  }
  close() { this.closed = true; this.mic?.getTracks().forEach(t => t.stop()); this.mic = null; if (this.el) this.el.srcObject = null; for (const id of [...this.people.keys()]) if (id !== 'host') this.remove(id); this.ctx?.close(); this.set('off'); }
}
