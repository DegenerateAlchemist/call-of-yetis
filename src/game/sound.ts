import type { Vec3, WeaponId } from '../shared/types';
import { LofiLoop } from './LofiLoop';

export type FootstepSurface = 'snow' | 'wood' | 'stairs' | 'stone' | 'metal';

const steps = (file: string, count: number) => Array.from({ length: count }, (_, i) => `/assets/audio/footsteps/${file} ${i + 1}.ogg`);
const FOOTSTEP_FILES: Record<FootstepSurface, string[]> = {
  snow: steps('Footstep Gravel', 5),
  wood: steps('Footstep Wood', 5),
  stairs: steps('Footstep Stairs', 5),
  stone: steps('Footstep Stone', 4),
  metal: steps('Foodstep Metal', 5),
};

const WEAPON_FILES = {
  arShot: '/assets/audio/weapons/ar.mp3',
  magReload: '/assets/audio/weapons/308 Magazine Full MP3.mp3',
  sniperShot: '/assets/audio/weapons/sniper.mp3',
  sniperHeadshot: '/assets/audio/weapons/sniper-headshot.mp3',
  boltCycle: '/assets/audio/weapons/308 Bolt Cycle MP3.mp3',
} as const;

class SoundFX {
  private ctx: AudioContext | null = null;
  private loadingStarted = false;
  private sampleCache = new Map<string, AudioBuffer>();
  private lastStepIdx: Partial<Record<FootstepSurface, number>> = {};
  private activeReloadNodes: AudioBufferSourceNode[] = [];

  /** Call from a click or tap, which is when browsers allow sound to start. */
  public unlock() {
    this.ensureContext();
  }

  /** Lofi's track, at the boombox. `distance` is null when nobody is playing. */
  public setBoombox(distance: number | null) {
    if (distance === null) {
      this.music = null;
      return void this.loop?.setLevel(0);
    }
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.loop ??= new LofiLoop(ctx);
    const near = Math.max(0, 1 - distance / 34);
    this.music = [0.02 + near * near * 0.3, 380 + near * 5200];
    this.loop.setLevel(this.music[0] * (this.talking ? 0.4 : 1), this.music[1]);
  }

  private music: [number, number] | null = null;
  private talking: AudioBufferSourceNode | null = null;

  /** Fetches recordings ahead of the moment they are needed. */
  public load(urls: string[]) {
    const ctx = this.ensureContext();
    if (ctx) for (const url of urls) if (!this.sampleCache.has(url)) void this.loadSample(ctx, url);
  }

  /** Plays a recorded line with the music turned down under it. False when the recording isn't there. */
  public voice(url: string): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.hush();
    const line = this.playUrl(ctx, url, 1);
    if (!line) return false;
    this.ear ??= new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.3 });
    line.connect(this.ear);
    this.talking = line;
    if (this.music) this.loop?.setLevel(this.music[0] * 0.4, this.music[1]);
    line.onended = () => {
      if (this.talking === line) this.hush();
    };
    return true;
  }

  private ear: AnalyserNode | null = null;
  private readonly wave = new Float32Array(1024);
  private readonly bands = new Uint8Array(512);

  /** Shape of the mouth making the sound that is playing right now, or null when nobody is recorded talking. */
  public mouth(): { open: number; wide: number } | null {
    if (!this.talking || !this.ear) return null;
    this.ear.getFloatTimeDomainData(this.wave);
    const loud = Math.sqrt(this.wave.reduce((s, v) => s + v * v, 0) / this.wave.length);
    this.ear.getByteFrequencyData(this.bands);
    const hz = this.ear.context.sampleRate / 1024;
    const sum = (from: number, to: number) => { let s = 1; for (let i = Math.round(from / hz); i < to / hz; i++) s += this.bands[i]; return s / (to - from); };
    // vowels like "ee" are bright, "oo" is dark
    const bright = sum(1600, 3600) / sum(250, 1000);
    return { open: Math.min(1, Math.max(0, (loud - 0.015) / 0.33) ** 0.85), wide: Math.min(1, Math.max(0, (bright - 0.35) / 0.55)) };
  }

  /** Cuts off whoever is talking and brings the music back up. */
  public hush() {
    const line = this.talking;
    if (!line) return;
    this.talking = null;
    line.stop();
    if (this.music) this.loop?.setLevel(...this.music);
  }

  /** The tape being pulled out: the song drops in pitch and stops. */
  public stopTape() {
    this.music = null;
    this.loop?.setLevel(0);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(330, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.55);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.65);
  }

  /** Yeti talk: soft grumbles, one per syllable, pitched by who is speaking. The words are in the captions. */
  public speak(who: number, text: string, seconds: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pitch = [118, 150, 98, 72, 88, 132, 176, 112][who] ?? 110;
    const beats = Math.max(2, Math.min(Math.floor((seconds - 0.3) / 0.15), (text.match(/[aeiouy]+/gi) ?? []).length));
    const step = Math.min(0.2, (seconds - 0.3) / beats), rise = text.trim().endsWith('?');
    for (let i = 0; i < beats; i++) {
      const t = ctx.currentTime + 0.05 + i * step + Math.random() * 0.02, len = step * (0.7 + Math.random() * 0.35);
      const osc = ctx.createOscillator(), mouth = ctx.createBiquadFilter(), body = ctx.createBiquadFilter(), g = ctx.createGain();
      const base = pitch * (1 + (Math.random() - 0.5) * 0.18) * (rise && i >= beats - 2 ? 1.25 : 1 - (i / beats) * 0.12);
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * 1.06, t);
      osc.frequency.linearRampToValueAtTime(base * 0.92, t + len);
      mouth.type = 'bandpass';
      mouth.Q.value = 3.2;
      const vowel = [420, 640, 780, 540][Math.floor(Math.random() * 4)];
      mouth.frequency.setValueAtTime(vowel * 0.6, t);
      mouth.frequency.linearRampToValueAtTime(vowel * 1.15, t + len * 0.4);
      mouth.frequency.linearRampToValueAtTime(vowel * 0.55, t + len);
      body.type = 'lowpass';
      body.frequency.value = 1500;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.34, t + len * 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(mouth).connect(body).connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + len + 0.02);
    }
  }

  /** The mountain turning over in its sleep. */
  public rumble(power: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const seconds = 2.6, t = ctx.currentTime, buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < d.length; i++) d[i] = (v = v * 0.985 + (Math.random() * 2 - 1) * 0.09);
    const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf;
    low.type = 'lowpass';
    low.frequency.value = 130;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.min(1.2, power * 1.5), t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(low).connect(g).connect(ctx.destination);
    src.start(t);
  }

  private loop: LofiLoop | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = this.ctx = new AudioCtx();
        // no music from a pocket or another tab
        document.addEventListener('visibilitychange', () => void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}));
      }
    }
    if (this.ctx && this.ctx.state !== 'running' && !document.hidden) {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadSamples(this.ctx);
    }
    return this.ctx;
  }

  private async loadSample(ctx: AudioContext, url: string) {
    try {
      const res = await fetch(encodeURI(url));
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      this.sampleCache.set(url, decoded);
    } catch {
    }
  }

  private async preloadSamples(ctx: AudioContext) {
    const urls: string[] = [
      ...Object.values(WEAPON_FILES),
      ...Object.values(FOOTSTEP_FILES).flat(),
    ];
    await Promise.all(urls.map((u) => this.loadSample(ctx, u)));
  }

  private playUrl(
    ctx: AudioContext,
    url: string,
    volume: number,
    rate = 1,
    rateJitter = 0,
    delaySec = 0,
  ): AudioBufferSourceNode | null {
    const buf = this.sampleCache.get(url);
    if (!buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate + (rateJitter > 0 ? (Math.random() - 0.5) * 2 * rateJitter : 0);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime + delaySec);
    return src;
  }

  public playShot(weapon: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (weapon === 'sniper') {
      this.playUrl(ctx, WEAPON_FILES.sniperShot, 0.56, 1, 0.02);
    } else {
      this.playUrl(ctx, WEAPON_FILES.arShot, 0.44, 1, 0.03);
    }
  }

  public playSniperHeadshot() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playUrl(ctx, WEAPON_FILES.sniperHeadshot, 0.52, 1, 0.01);
  }

  public playSpatialShot(weapon: WeaponId, sourcePos: Vec3, listenerPos: Vec3, listenerYaw: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const dx = sourcePos.x - listenerPos.x;
    const dy = sourcePos.y - listenerPos.y;
    const dz = sourcePos.z - listenerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    const maxDist = weapon === 'sniper' ? 75 : 58;
    if (dist > maxDist || dist < 0.3) return;

    const url = weapon === 'sniper' ? WEAPON_FILES.sniperShot : WEAPON_FILES.arShot;
    const buf = this.sampleCache.get(url);
    if (!buf) return;

    const dotRight = dx * Math.cos(listenerYaw) - dz * Math.sin(listenerYaw);
    const pan = Math.max(-1, Math.min(1, dotRight / Math.max(dist, 2.0)));
    const falloff = Math.pow(Math.max(0, 1 - dist / maxDist), 1.35);
    const vol = (weapon === 'sniper' ? 0.52 : 0.38) * falloff;
    if (vol < 0.015) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.96 + Math.random() * 0.08;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.max(1100, 9500 * (1 - (dist / maxDist) * 0.78));

    const gain = ctx.createGain();
    gain.gain.value = vol;

    src.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(ctx.destination);
    } else {
      gain.connect(ctx.destination);
    }
    src.start(ctx.currentTime);
  }

  public stopReload() {
    for (const n of this.activeReloadNodes) {
      try {
        n.stop();
      } catch {
      }
    }
    this.activeReloadNodes = [];
  }

  public playReload(weapon: WeaponId = 'ar', reloadMs = 1850) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopReload();

    const durSec = Math.max(0.8, reloadMs / 1000);
    const magBuf = this.sampleCache.get(WEAPON_FILES.magReload);
    const magRate = magBuf ? Math.max(0.85, Math.min(1.45, magBuf.duration / (durSec * 0.85))) : 1.15;
    const magNode = this.playUrl(ctx, WEAPON_FILES.magReload, 0.36, magRate, 0.01, 0.02);
    if (magNode) this.activeReloadNodes.push(magNode);

    const boltDelay = weapon === 'sniper' ? durSec * 0.62 : durSec * 0.72;
    const boltRate = weapon === 'sniper' ? 1.1 : 1.38;
    const boltNode = this.playUrl(ctx, WEAPON_FILES.boltCycle, weapon === 'sniper' ? 0.34 : 0.24, boltRate, 0.02, boltDelay);
    if (boltNode) this.activeReloadNodes.push(boltNode);
  }

  private pickStepUrl(surface: FootstepSurface): string | null {
    const list = FOOTSTEP_FILES[surface];
    if (list.length === 0) return null;
    const prev = this.lastStepIdx[surface] ?? -1;
    let idx = Math.floor(Math.random() * list.length);
    if (list.length > 1 && idx === prev) {
      idx = (idx + 1) % list.length;
    }
    this.lastStepIdx[surface] = idx;
    return list[idx];
  }

  public playFootstep(surface: FootstepSurface, volume = 0.26) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const url = this.pickStepUrl(surface);
    if (!url) return;
    this.playUrl(ctx, url, volume, 1, 0.06);
  }

  public playSpatialFootstep(surface: FootstepSurface, sourcePos: Vec3, listenerPos: Vec3, listenerYaw: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const dx = sourcePos.x - listenerPos.x;
    const dy = sourcePos.y - listenerPos.y;
    const dz = sourcePos.z - listenerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    const maxDist = 26;
    if (dist > maxDist || dist < 0.2) return;

    const url = this.pickStepUrl(surface);
    if (!url) return;
    const buf = this.sampleCache.get(url);
    if (!buf) return;

    const dotRight = dx * Math.cos(listenerYaw) - dz * Math.sin(listenerYaw);
    const dotFwd = -dx * Math.sin(listenerYaw) - dz * Math.cos(listenerYaw);
    const pan = Math.max(-1, Math.min(1, dotRight / Math.max(dist, 1.4)));

    const falloff = Math.pow(Math.max(0, 1 - dist / maxDist), 1.65);
    const vol = 0.34 * falloff;
    if (vol < 0.01) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.96 + Math.random() * 0.1;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseCutoff = dotFwd < 0 ? 2200 : 6200;
    filter.frequency.value = Math.max(700, baseCutoff * (1 - (dist / maxDist) * 0.65));

    const gain = ctx.createGain();
    gain.gain.value = vol;

    src.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(ctx.destination);
    } else {
      gain.connect(ctx.destination);
    }
    src.start(ctx.currentTime);
  }

  public playHitmarker(killed: boolean, headshot = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1650 : killed ? 1200 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(killed ? 1900 : 620, now + 0.05);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playDamage() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}

export const soundFX = new SoundFX();
