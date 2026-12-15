type SoundName = 'select' | 'command' | 'swing' | 'hit' | 'clang' | 'death' | 'victory' | 'defeat' | 'alert';

export class AudioFx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last: Record<string, number> = {};
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('ironfield-muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.18;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggle(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.18, this.ctx.currentTime, 0.02);
    }
    try {
      localStorage.setItem('ironfield-muted', this.muted ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (!this.muted) this.unlock();
    return this.muted;
  }

  play(name: SoundName): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = performance.now();
    const gaps: Record<SoundName, number> = {
      select: 25,
      command: 60,
      swing: 45,
      hit: 38,
      clang: 55,
      death: 80,
      victory: 500,
      defeat: 500,
      alert: 300,
    };
    if (now - (this.last[name] ?? 0) < gaps[name]) return;
    this.last[name] = now;

    const t = ctx.currentTime;
    switch (name) {
      case 'select': {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(880, t);
        o.frequency.exponentialRampToValueAtTime(1240, t + 0.04);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.08);
        break;
      }
      case 'command': {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(440, t);
        o.frequency.exponentialRampToValueAtTime(660, t + 0.09);
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.16);
        break;
      }
      case 'swing': {
        if (!this.noise) break;
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1200, t);
        filter.frequency.exponentialRampToValueAtTime(2600, t + 0.09);
        filter.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        src.connect(filter).connect(g).connect(master);
        src.start(t);
        src.stop(t + 0.12);
        break;
      }
      case 'hit': {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(62, t + 0.09);
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.13);
        if (this.noise) {
          const src = ctx.createBufferSource();
          src.buffer = this.noise;
          const f = ctx.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.value = 900;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.09, t);
          ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
          src.connect(f).connect(ng).connect(master);
          src.start(t);
          src.stop(t + 0.07);
        }
        break;
      }
      case 'clang': {
        for (const [freq, vol] of [
          [1760, 0.045],
          [2630, 0.03],
          [3490, 0.018],
        ] as const) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(vol, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
          o.connect(g).connect(master);
          o.start(t);
          o.stop(t + 0.15);
        }
        break;
      }
      case 'death': {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(220, t);
        o.frequency.exponentialRampToValueAtTime(70, t + 0.28);
        g.gain.setValueAtTime(0.07, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.32);
        break;
      }
      case 'alert': {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(520, t);
        o.frequency.setValueAtTime(680, t + 0.08);
        g.gain.setValueAtTime(0.04, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.2);
        break;
      }
      case 'victory': {
        const notes = [392, 494, 587, 784];
        notes.forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.value = freq;
          const start = t + i * 0.12;
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(0.09, start + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
          o.connect(g).connect(master);
          o.start(start);
          o.stop(start + 0.55);
        });
        break;
      }
      case 'defeat': {
        const notes = [330, 262, 196];
        notes.forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'sawtooth';
          o.frequency.value = freq;
          const start = t + i * 0.18;
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(0.055, start + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
          o.connect(g).connect(master);
          o.start(start);
          o.stop(start + 0.65);
        });
        break;
      }
    }
  }
}
