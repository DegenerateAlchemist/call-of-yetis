/** The boombox track, synthesised live: 76 bpm, four soft seventh chords, dusty drums. No samples, no licence to clear. */
const BPM = 76;
const STEP = 60 / BPM / 4;
const SWING = STEP * 0.3;
// Fmaj9, Em7, Dm9, Cmaj7 as MIDI notes
const CHORDS = [[53, 60, 64, 67], [52, 59, 62, 67], [50, 57, 60, 64], [48, 55, 59, 64]];
const BASS = [41, 40, 38, 36];
const MELODY = [76, 0, 0, 74, 0, 72, 0, 0, 71, 0, 0, 67, 0, 0, 69, 0, 72, 0, 0, 0, 74, 0, 72, 0, 67, 0, 0, 0, 0, 0, 64, 0];
const hz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class LofiLoop {
  private readonly out: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly noise: AudioBuffer;
  private step = 0;
  private nextAt = 0;
  private timer = 0;

  constructor(private readonly ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 800;
    this.tone.connect(this.out).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setLevel(level: number, brightness = 800) {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(level, t, 0.25);
    this.tone.frequency.setTargetAtTime(brightness, t, 0.25);
    if (level > 0 && !this.timer) {
      this.nextAt = t + 0.05;
      this.timer = window.setInterval(() => this.schedule(), 90);
    } else if (level === 0 && this.timer) {
      window.clearInterval(this.timer);
      this.timer = 0;
    }
  }

  private schedule() {
    // a sleeping tab falls behind; skip ahead instead of playing a burst of old notes
    if (this.nextAt < this.ctx.currentTime - 0.2) this.nextAt = this.ctx.currentTime + 0.05;
    while (this.nextAt < this.ctx.currentTime + 0.25) {
      this.play(this.step, this.nextAt + (this.step % 2 ? SWING : 0));
      this.step = (this.step + 1) % 128;
      this.nextAt += STEP;
    }
  }

  private play(step: number, at: number) {
    const bar = Math.floor(step / 16) % 4, beat = step % 16;
    if (beat === 0 || beat === 10) CHORDS[bar].forEach((n, i) => this.note(n, at + i * 0.018, beat ? 0.7 : 1.7, 0.075, 'triangle'));
    if (beat === 0 || beat === 7 || beat === 10) this.note(BASS[bar], at, 0.45, 0.24, 'sine');
    const lead = MELODY[step % 32];
    if (lead && step >= 32) this.note(lead, at, 0.5, 0.05, 'sine');
    if (beat === 0 || beat === 7 || beat === 10) this.kick(at);
    if (beat === 4 || beat === 12) this.hit(at, 0.16, 0.13, 1700);
    if (beat % 2 === 0) this.hit(at, beat % 4 === 2 ? 0.05 : 0.03, 0.04, 7500);
  }

  private envelope(at: number, peak: number, length: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(this.tone);
    return g;
  }

  private note(midi: number, at: number, length: number, peak: number, type: OscillatorType) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz(midi);
    o.detune.value = Math.sin(at * 2.1) * 9;
    o.connect(this.envelope(at, peak, length));
    o.start(at);
    o.stop(at + length + 0.05);
  }

  private kick(at: number) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(120, at);
    o.frequency.exponentialRampToValueAtTime(44, at + 0.11);
    o.connect(this.envelope(at, 0.42, 0.24));
    o.start(at);
    o.stop(at + 0.3);
  }

  private hit(at: number, peak: number, length: number, cutoff: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = cutoff;
    s.connect(f).connect(this.envelope(at, peak, length));
    s.start(at, Math.random() * 0.5, length + 0.05);
  }
}
