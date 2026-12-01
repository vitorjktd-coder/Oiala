const BPM = 112;
const STEP = 60 / BPM / 4;

const CHORDS = [
  [55.0, 65.41, 82.41], // A minor
  [43.65, 55.0, 65.41], // F major
  [65.41, 82.41, 98.0], // C major
  [49.0, 61.74, 73.42], // G major
];

const BASS = [55.0, 43.65, 65.41, 49.0];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.musicRunning = false;
    this.step = 0;
    this.nextNote = 0;
    this.timer = null;
    this.intensity = 0;
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.72;
    this.master.connect(this.ctx.destination);

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 20;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.2;
    compressor.connect(this.master);

    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(compressor);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.72;
    this.sfxBus.connect(compressor);

    this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 1.2, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  async unlock() {
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        /* ignored */
      }
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  startMusic() {
    this.init();
    if (!this.ctx || this.musicRunning) return;
    this.musicRunning = true;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.08;
    this.musicBus.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.3);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic(fade = 0.4) {
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, fade);
    this.musicRunning = false;
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  setIntensity(value) {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  schedule() {
    if (!this.musicRunning || !this.ctx) return;
    while (this.nextNote < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextNote);
      this.step = (this.step + 1) % 64;
      this.nextNote += STEP;
    }
  }

  playStep(step, time) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const chord = CHORDS[bar];

    if (s === 0) {
      this.pad(chord, time, 3.7, 0.035 + this.intensity * 0.012);
    }

    if (s === 0 || s === 8 || s === 11) {
      this.bass(BASS[bar], time, 0.2, 0.075);
    }
    if (s === 6 || s === 14) {
      this.bass(BASS[bar] * 2, time, 0.11, 0.035);
    }

    if (s === 0 || s === 8) this.kick(time);
    if (s === 4 || s === 12) this.snare(time);
    if (s % 2 === 0) this.hat(time, s === 2 || s === 6 || s === 10 || s === 14 ? 0.038 : 0.024);

    if (s === 2 || s === 6 || s === 10 || s === 14) {
      const idx = (s / 2 - 1) % 3;
      this.arp(chord[idx] * 4, time, 0.12, 0.018 + this.intensity * 0.007);
    }

    if (s === 15 && this.intensity > 0.52) {
      this.arp(chord[2] * 8, time + STEP * 0.5, 0.08, 0.012);
    }
  }

  pad(chord, time, duration, volume) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.linearRampToValueAtTime(1250, time + duration * 0.45);
    filter.Q.value = 1.2;
    filter.connect(this.musicBus);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.1);
    gain.gain.setValueAtTime(volume, time + duration * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    gain.connect(filter);

    chord.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? "triangle" : "sawtooth";
      osc.frequency.value = freq;
      osc.detune.value = (i - 1) * 7;
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + duration + 0.05);
    });
  }

  bass(freq, time, duration, volume) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);
    filter.type = "lowpass";
    filter.frequency.value = 380;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  arp(freq, time, duration, volume) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  kick(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(152, time);
    osc.frequency.exponentialRampToValueAtTime(43, time + 0.12);
    gain.gain.setValueAtTime(0.5, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  noise(time, duration, volume, type, frequency) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    src.start(time);
    src.stop(time + duration + 0.01);
  }

  snare(time) {
    this.noise(time, 0.15, 0.065, "highpass", 1450);
  }

  hat(time, volume) {
    this.noise(time, 0.045, volume, "highpass", 7600);
  }

  sfxTone({ type = "sine", from, to, duration, volume, curve = "exp", delay = 0 }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    if (curve === "exp") {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
    } else {
      osc.frequency.linearRampToValueAtTime(to, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  sfxNoise(duration, volume, type, frequency, delay = 0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(100, frequency * 0.35), now + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  jump(second = false) {
    this.sfxTone({
      type: "sine",
      from: second ? 260 : 190,
      to: second ? 680 : 470,
      duration: 0.16,
      volume: 0.08,
    });
    this.sfxNoise(0.13, 0.02, "highpass", 1700);
  }

  collect(step = 0) {
    const notes = [880, 988, 1175, 1318, 1568];
    const freq = notes[step % notes.length];
    this.sfxTone({ type: "triangle", from: freq, to: freq * 1.02, duration: 0.1, volume: 0.055 });
    this.sfxTone({ type: "sine", from: freq * 2, to: freq * 2, duration: 0.16, volume: 0.018 });
  }

  power() {
    [523, 659, 784, 1046].forEach((freq, i) => {
      this.sfxTone({
        type: "triangle",
        from: freq,
        to: freq * 1.01,
        duration: 0.22,
        volume: 0.06,
        delay: i * 0.055,
      });
    });
  }

  slide() {
    this.sfxNoise(0.34, 0.06, "bandpass", 820);
  }

  land() {
    this.sfxTone({ type: "sine", from: 120, to: 52, duration: 0.12, volume: 0.065 });
    this.sfxNoise(0.1, 0.025, "lowpass", 900);
  }

  hit() {
    this.sfxNoise(0.32, 0.14, "lowpass", 780);
    this.sfxTone({ type: "sawtooth", from: 160, to: 54, duration: 0.3, volume: 0.09 });
  }

  shieldBreak() {
    this.sfxNoise(0.4, 0.07, "highpass", 2200);
    this.sfxTone({ type: "triangle", from: 940, to: 420, duration: 0.28, volume: 0.05 });
  }

  death() {
    this.sfxTone({ type: "sawtooth", from: 190, to: 40, duration: 0.8, volume: 0.08 });
    this.sfxNoise(0.7, 0.07, "lowpass", 500);
  }

  click() {
    this.sfxTone({ type: "sine", from: 640, to: 530, duration: 0.06, volume: 0.035 });
  }
}
