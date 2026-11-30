// The room's sound, made with Web Audio instead of recordings: wind in the trees, birds, the lake far below, and the
// cat. Nothing plays until the visitor clicks ENTER with sound on (browsers need that click anyway).

class Soundscape {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private wind!: GainNode;
  private purrGain!: GainNode;
  private noise!: AudioBuffer;
  private on = false;
  private birdTimer = 0;
  private gustTimer = 0;

  start(on: boolean) {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      this.noise = this.makeNoise(ctx, 4);
      this.leaves(ctx);
      this.lake(ctx);
      this.purrVoice(ctx);
    }
    this.setOn(on);
  }

  setOn(on: boolean) {
    this.on = on;
    const ctx = this.ctx;
    if (!ctx) return;
    if (on && ctx.state === "suspended") void ctx.resume();
    this.master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.4);
    window.clearTimeout(this.birdTimer);
    window.clearTimeout(this.gustTimer);
    if (on) {
      this.gusts();
      this.birdTimer = window.setTimeout(() => this.birds(), 1500);
    }
  }

  private makeNoise(ctx: AudioContext, seconds: number) {
    const buf = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private loop(ctx: AudioContext) {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start(0, Math.random() * 3);
    return src;
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, frequency: number, Q = 1) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }

  /** wind through the trees: a soft hiss that the gusts swell and settle */
  private leaves(ctx: AudioContext) {
    this.wind = ctx.createGain();
    this.wind.gain.value = 0.03;
    this.loop(ctx).connect(this.filter(ctx, "bandpass", 900, 0.35)).connect(this.filter(ctx, "lowpass", 3200)).connect(this.wind).connect(this.master);
  }

  private gusts() {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    this.wind.gain.setTargetAtTime(0.018 + Math.random() * 0.06, ctx.currentTime, 1.2 + Math.random() * 1.6);
    this.gustTimer = window.setTimeout(() => this.gusts(), 2500 + Math.random() * 4500);
  }

  /** the lake far below: a low wash that comes and goes */
  private lake(ctx: AudioContext) {
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = ctx.createGain();
    depth.gain.value = 0.025;
    lfo.connect(depth).connect(g.gain);
    lfo.start();
    this.loop(ctx).connect(this.filter(ctx, "lowpass", 320)).connect(g).connect(this.master);
  }

  /** a bird somewhere in the trees: a few quick chirps, then a pause before the next */
  private birds() {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    this.chirps(ctx.currentTime + 0.05, Math.random() * 1.6 - 0.8);
    this.birdTimer = window.setTimeout(() => this.birds(), 2200 + Math.random() * 6500);
  }

  /** one bird's few quick chirps, panned left or right */
  private chirps(t0: number, panTo: number, loud = 1) {
    const ctx = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 5), base = 2600 + Math.random() * 2200;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, panTo));
    pan.connect(this.master);
    let t = t0;
    for (let i = 0; i < n; i++) {
      const len = 0.06 + Math.random() * 0.08, f = base * (0.85 + Math.random() * 0.3);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.35 : 0.75), t + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime((0.012 + Math.random() * 0.012) * loud, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + len + 0.02);
      t += len + 0.04 + Math.random() * 0.08;
    }
  }

  /** a tree shaken, `near` 0 to 1 by how close it is: its leaves rustling in a quick flurry, or in winter the snow
   * sliding off it */
  rustle(near: number, panTo: number, snow: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime, pan = ctx.createStereoPanner(), g = ctx.createGain(), src = ctx.createBufferSource();
    pan.pan.value = panTo;
    pan.connect(this.master);
    src.buffer = this.noise;
    src.connect(this.filter(ctx, snow ? "lowpass" : "bandpass", snow ? 1400 : 3200, snow ? 0.7 : 0.6)).connect(g).connect(pan);
    const peak = (snow ? 0.32 : 0.22) * near, len = snow ? 1.4 : 1.1;
    g.gain.setValueAtTime(0.0001, t);
    if (snow) {
      g.gain.exponentialRampToValueAtTime(peak, t + 0.05);
    } else {
      for (let k = 0; k < 9; k++) {
        const at = t + k * 0.11 + Math.random() * 0.04, a = peak * Math.pow(0.78, k) * (0.6 + Math.random() * 0.4);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, a), at + 0.03);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, a * 0.25), at + 0.1);
      }
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.start(t, Math.random() * 2, len + 0.1);
  }

  /** birds flushed out of a tree: chirps from two or three of them, and the beat of their wings */
  flock(panTo: number) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime;
    for (let b = 0; b < 2 + Math.floor(Math.random() * 2); b++) this.chirps(t + 0.1 + b * 0.15, panTo + (Math.random() - 0.5) * 0.4, 2.2);
    const pan = ctx.createStereoPanner();
    pan.pan.value = panTo;
    pan.connect(this.master);
    for (let k = 0; k < 7; k++) {
      const at = t + 0.05 + k * 0.085, src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = this.noise;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.05 * Math.pow(0.82, k), at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
      src.connect(this.filter(ctx, "bandpass", 500 + Math.random() * 300, 0.9)).connect(g).connect(pan);
      src.start(at, Math.random() * 3, 0.08);
    }
  }

  /** the purr, made once as a few seconds of sound and looped: a train of soft low thumps about 25 a second (the
   * larynx twitching) through the chest's warmth, in breaths, a lighter, quicker in-breath and a fuller, slower
   * out-breath with a little pause between, each a touch different. Silent until the cat wakes. */
  private purrVoice(ctx: AudioContext) {
    const sr = ctx.sampleRate, breaths: [number, number, number, number][] = [];
    let end = 0;
    for (let k = 0; end < 8 || k % 2; k++) {
      const out = k % 2 === 1, len = out ? 1.1 + Math.random() * 0.25 : 0.8 + Math.random() * 0.15;
      breaths.push([end, len, out ? 1 : 0.55, out ? 23 + Math.random() : 26 + Math.random()]);
      end += len + 0.05 + Math.random() * 0.06;
    }
    const n = Math.floor(sr * end), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let i = 0, b = 0, phase = 0, hush = 0; i < n; i++) {
      const t = i / sr;
      while (b < breaths.length - 1 && t > breaths[b][0] + breaths[b][1]) b++;
      const [t0, len, loud, rate] = breaths[b], x = (t - t0) / len;
      const env = x <= 0 || x >= 1 ? 0 : Math.pow(Math.sin(Math.PI * x), 0.7) * loud;
      phase += (rate * (1 + 0.03 * Math.sin(t * 6.3))) / sr;
      const p = phase % 1;
      hush += (Math.random() * 2 - 1 - hush) * 0.08;
      // each pulse a damped low thump with a little breath in it
      d[i] = Math.exp(-p * 7) * (Math.sin(2 * Math.PI * p * 2.2) * 0.8 + hush * 1.6) * env * 0.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start();
    const chest = this.filter(ctx, "peaking", 140, 1.1);
    chest.gain.value = 4;
    this.purrGain = ctx.createGain();
    this.purrGain.gain.value = 0;
    src.connect(this.filter(ctx, "lowpass", 700)).connect(chest).connect(this.purrGain).connect(this.master);
  }

  purr(on: boolean) {
    if (!this.ctx) return;
    this.purrGain.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, on ? 0.3 : 0.6);
  }

  /** a cat's voice: a sawtooth gliding in pitch through two moving formants, "ee" opening to "ow" */
  private voice(f: [number, number, number], len: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f[0], t);
    o.frequency.linearRampToValueAtTime(f[1], t + len * 0.35);
    o.frequency.linearRampToValueAtTime(f[2], t + len);
    const f1 = this.filter(ctx, "bandpass", 600, 3), f2 = this.filter(ctx, "bandpass", 2400, 5);
    f1.frequency.linearRampToValueAtTime(850, t + len * 0.5);
    f2.frequency.linearRampToValueAtTime(1200, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.06);
    g.gain.setValueAtTime(vol, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    g.connect(this.filter(ctx, "lowpass", 4000)).connect(this.master);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  meow() { this.voice([520, 820, 430], 0.7, 0.2); }
  mrrp() { this.voice([380, 540, 470], 0.22, 0.12); }

  /** the record player's stylus: set down on the record, a soft thump and a few crackles as it finds the groove; lifted,
   * a small tick */
  needle(down: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime;
    const burst = (at: number, len: number, peak: number, filter: BiquadFilterNode) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = this.noise;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.006, len / 4));
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      src.connect(filter).connect(g).connect(this.master);
      src.start(at, Math.random() * 3, len + 0.05);
    };
    if (!down) return burst(t, 0.05, 0.06, this.filter(ctx, "bandpass", 2600, 0.8));
    burst(t, 0.16, 0.3, this.filter(ctx, "lowpass", 380));
    for (let i = 0; i < 8; i++) burst(t + 0.1 + Math.random() * 1.1, 0.018, 0.03 + Math.random() * 0.06, this.filter(ctx, "highpass", 2400));
  }

  click() {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.04);
  }
}

export const sound = new Soundscape();
