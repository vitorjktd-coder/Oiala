export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.24;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.62;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);
    this.startMusic();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.24, this.ctx.currentTime, 0.05);
  }

  env(gain, t, a, d, peak = 1) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  noiseBuffer(duration = 0.8) {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * duration, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  kick(time = this.ctx.currentTime, dest = this.musicGain, volume = 0.85) {
    const t = time;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    this.env(g, t, 0.003, 0.28, volume);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.35);
  }

  hat(time = this.ctx.currentTime, open = false, dest = this.musicGain, volume = 0.12) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise || (this._noise = this.noiseBuffer(0.4));
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6400;
    const g = this.ctx.createGain();
    this.env(g, time, 0.001, open ? 0.22 : 0.045, volume);
    src.connect(hp).connect(g).connect(dest);
    src.start(time, Math.random() * 0.25);
    src.stop(time + 0.3);
  }

  snare(time = this.ctx.currentTime, dest = this.musicGain, volume = 0.28) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise || (this._noise = this.noiseBuffer(0.4));
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700;
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    this.env(g, time, 0.002, 0.16, volume);
    src.connect(bp).connect(g).connect(dest);
    src.start(time, Math.random() * 0.2);
    src.stop(time + 0.22);
    const o = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(185, time);
    o.frequency.exponentialRampToValueAtTime(120, time + 0.1);
    this.env(og, time, 0.002, 0.1, volume * 0.6);
    o.connect(og).connect(dest);
    o.start(time); o.stop(time + 0.15);
  }

  bass(time, midi, dur = 0.35, volume = 0.18) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    const hz = 440 * Math.pow(2, (midi - 69) / 12);
    o.frequency.setValueAtTime(hz, time);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(440, time);
    f.frequency.exponentialRampToValueAtTime(130, time + dur);
    f.Q.value = 4;
    this.env(g, time, 0.012, dur, volume);
    o.connect(f).connect(g).connect(this.musicGain);
    o.start(time); o.stop(time + dur + 0.05);
  }

  pluck(time, midi, volume = 0.11) {
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    const hz = 440 * Math.pow(2, (midi - 69) / 12);
    o.type = 'triangle'; o2.type = 'sine';
    o.frequency.value = hz; o2.frequency.value = hz * 2.006;
    f.type = 'highpass'; f.frequency.value = 300;
    this.env(g, time, 0.005, 0.38, volume);
    o.connect(g); o2.connect(g); g.connect(f).connect(this.musicGain);
    o.start(time); o2.start(time); o.stop(time + 0.45); o2.stop(time + 0.45);
  }

  startMusic() {
    if (this.timer) return;
    this.nextTime = this.ctx.currentTime + 0.1;
    const bpm = 102;
    const stepDur = 60 / bpm / 4;
    const bassLine = [38, 38, 41, 38, 45, 43, 41, 40, 38, 38, 41, 43, 45, 48, 45, 41];
    const pluckLine = [62, 0, 65, 69, 0, 67, 65, 0, 62, 0, 70, 69, 0, 65, 67, 0];
    const tick = () => {
      if (!this.ctx) return;
      while (this.nextTime < this.ctx.currentTime + 0.12) {
        const s = this.step % 16;
        if (s === 0 || s === 7 || s === 10) this.kick(this.nextTime);
        if (s === 4 || s === 12) this.snare(this.nextTime);
        if (s % 2 === 0) this.hat(this.nextTime, s === 14, this.musicGain, s === 14 ? 0.09 : 0.055);
        if (s % 4 === 2) this.hat(this.nextTime + stepDur * 0.5, false, this.musicGain, 0.03);
        if (s % 2 === 0) this.bass(this.nextTime, bassLine[s], stepDur * 1.7, 0.14);
        if (pluckLine[s]) this.pluck(this.nextTime, pluckLine[s], 0.055);
        this.nextTime += stepDur;
        this.step++;
      }
    };
    this.timer = setInterval(tick, 30);
    tick();
  }

  tone(freq, type, dur, vol, slide = 0, dest = this.sfxGain) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    this.env(g, t, 0.004, dur, vol);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  whoosh() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise || (this._noise = this.noiseBuffer(0.5));
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(1800, t + 0.12);
    bp.frequency.exponentialRampToValueAtTime(300, t + 0.23);
    const g = this.ctx.createGain();
    this.env(g, t, 0.01, 0.2, 0.22);
    src.connect(bp).connect(g).connect(this.sfxGain);
    src.start(t); src.stop(t + 0.3);
  }

  hit(heavy = false) {
    if (!this.ctx) return;
    this.kick(this.ctx.currentTime, this.sfxGain, heavy ? 1.0 : 0.55);
    this.tone(heavy ? 110 : 180, 'square', 0.08, 0.18, -60);
    this.hat(this.ctx.currentTime, false, this.sfxGain, heavy ? 0.2 : 0.1);
  }

  hurt() {
    if (!this.ctx) return;
    this.tone(150, 'sawtooth', 0.28, 0.18, -70);
    this.kick(this.ctx.currentTime, this.sfxGain, 0.8);
  }

  chi(perfect = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = perfect ? [50, 57, 62, 66, 69] : [50, 57, 62, 69];
    notes.forEach((n, i) => {
      const hz = 440 * Math.pow(2, (n - 69) / 12);
      this.tone(hz, 'sine', 0.7 + i * 0.08, 0.085, 0, this.sfxGain);
      this.tone(hz * 2.005, 'triangle', 0.35, 0.028, 0, this.sfxGain);
    });
    if (perfect) {
      this.tone(1760, 'sine', 1.2, 0.02, -800);
      this.tone(1320, 'sine', 0.9, 0.018, 400);
    }
  }

  wave() {
    if (!this.ctx) return;
    this.tone(740, 'sine', 0.8, 0.09);
    setTimeout(() => this.tone(988, 'sine', 0.8, 0.07), 110);
  }

  ui() {
    this.tone(930, 'sine', 0.06, 0.06, 120);
  }

  gameOver() {
    if (!this.ctx) return;
    [55, 53, 50, 45].forEach((n, i) => {
      setTimeout(() => {
        const hz = 440 * Math.pow(2, (n - 69) / 12);
        this.tone(hz, 'triangle', 1.8, 0.13);
      }, i * 220);
    });
  }
}
