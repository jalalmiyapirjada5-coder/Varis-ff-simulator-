import { WeaponId } from '../types/game';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playIntroBoom(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.65);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(80, now + 0.65);

    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.72);

    // Metallic shimmer chime
    const chime = ctx.createOscillator();
    const cGain = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(523.25, now + 0.12);
    chime.frequency.setValueAtTime(783.99, now + 0.24);
    cGain.gain.setValueAtTime(0.001, now + 0.12);
    cGain.gain.linearRampToValueAtTime(0.12, now + 0.16);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    chime.connect(cGain);
    cGain.connect(ctx.destination);
    chime.start(now + 0.12);
    chime.stop(now + 0.92);
  }

  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.045);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playGunshot(weaponId: WeaponId, distanceAttenuation = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.04, Math.min(1, distanceAttenuation));

    if (weaponId === 'pan') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.12);
      g.gain.setValueAtTime(0.18 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
      return;
    }

    // Noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';

    const nGain = ctx.createGain();

    // Low punch oscillator
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = 'triangle';

    let dur = 0.14;
    if (weaponId === 'm1887') {
      filter.frequency.setValueAtTime(950, now);
      filter.Q.value = 0.7;
      dur = 0.24;
      punch.frequency.setValueAtTime(160, now);
      punch.frequency.exponentialRampToValueAtTime(38, now + 0.18);
      nGain.gain.setValueAtTime(0.36 * vol, now);
      pGain.gain.setValueAtTime(0.34 * vol, now);
    } else if (weaponId === 'awm') {
      filter.frequency.setValueAtTime(1200, now);
      filter.Q.value = 0.5;
      dur = 0.36;
      punch.frequency.setValueAtTime(190, now);
      punch.frequency.exponentialRampToValueAtTime(30, now + 0.28);
      nGain.gain.setValueAtTime(0.42 * vol, now);
      pGain.gain.setValueAtTime(0.36 * vol, now);
    } else if (weaponId === 'mp40') {
      filter.frequency.setValueAtTime(1900, now);
      filter.Q.value = 1.1;
      dur = 0.085;
      punch.frequency.setValueAtTime(210, now);
      punch.frequency.exponentialRampToValueAtTime(70, now + 0.06);
      nGain.gain.setValueAtTime(0.2 * vol, now);
      pGain.gain.setValueAtTime(0.18 * vol, now);
    } else {
      // ak47 / scar
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.value = 0.9;
      dur = 0.13;
      punch.frequency.setValueAtTime(175, now);
      punch.frequency.exponentialRampToValueAtTime(52, now + 0.1);
      nGain.gain.setValueAtTime(0.26 * vol, now);
      pGain.gain.setValueAtTime(0.22 * vol, now);
    }

    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);

    punch.connect(pGain);
    pGain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + dur + 0.02);
    punch.start(now);
    punch.stop(now + dur + 0.02);
  }

  public playHitmarker(headshot: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (headshot) {
      // Iconic crisp metallic DING
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o1.type = 'sine';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(1680, now);
      o1.frequency.exponentialRampToValueAtTime(1320, now + 0.16);
      o2.frequency.setValueAtTime(2520, now);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      o1.connect(g);
      o2.connect(g);
      g.connect(ctx.destination);
      o1.start(now);
      o2.start(now);
      o1.stop(now + 0.2);
      o2.stop(now + 0.2);
    } else {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(480, now);
      o.frequency.exponentialRampToValueAtTime(220, now + 0.045);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now);
      o.stop(now + 0.055);
    }
  }

  public playReload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(280, now);
    o.frequency.setValueAtTime(440, now + 0.08);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.15);
  }

  public playGlooDeploy(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, now);
    o.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    o.frequency.exponentialRampToValueAtTime(210, now + 0.26);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.3);
  }

  public playHeal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      const t = now + idx * 0.07;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.22);
    });
  }

  public playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(480, now);
    o.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.11);
  }

  public playBooyah(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      const t = now + i * 0.09;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.48);
    });
  }

  public playDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [349.23, 311.13, 261.63];
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      const t = now + i * 0.16;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.34);
    });
  }
}

export const soundEngine = new SoundEngine();
