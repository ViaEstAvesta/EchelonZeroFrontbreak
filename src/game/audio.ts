class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public volume = 70; // 0..100
  private channelCooldowns = new Map<string, number>();

  private canPlayChannel(channel: string, minGapMs: number): boolean {
    const nowMs = performance.now();
    const prev = this.channelCooldowns.get(channel) ?? 0;
    if (nowMs - prev < minGapMs) return false;
    this.channelCooldowns.set(channel, nowMs);
    return true;
  }

  private get gainScale(): number {
    if (this.muted || this.volume <= 0) return 0;
    return Math.max(0, Math.min(1, this.volume / 100));
  }

  private ensureContext(): AudioContext | null {
    if (this.gainScale <= 0) return null;
    if (typeof window === 'undefined') return null;
    if (
      typeof navigator !== 'undefined' &&
      navigator.userActivation &&
      !navigator.userActivation.hasBeenActive
    ) {
      return null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(100, Math.round(v)));
  }

  public playClick(pitch = 620) {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.65, now + 0.055);
    gain.gain.setValueAtTime(0.08 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playOrder() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.07);
    gain.gain.setValueAtTime(0.075 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playPing(kind: 'attack' | 'defend' | 'rally' = 'rally') {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    const notes =
      kind === 'attack'
        ? [740, 988]
        : kind === 'defend'
          ? [587, 784]
          : [523, 659];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.085 * vol, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.13);
    });
  }

  public playHqAlert() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    [0, 0.17].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640, now + offset);
      osc.frequency.exponentialRampToValueAtTime(480, now + offset + 0.11);
      gain.gain.setValueAtTime(0.095 * vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.125);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    });
  }

  public playBuild() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    [220, 330].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + idx * 0.05);
      gain.gain.setValueAtTime(0.06 * vol, now + idx * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.1);
    });
  }

  public playShot(kind: 'light' | 'cannon' | 'aa' | 'flame') {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel(`shot_${kind}`, kind === 'light' ? 52 : 70)) return;

    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'light') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
      gain.gain.setValueAtTime(0.042 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    } else if (kind === 'cannon') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(155 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      gain.gain.setValueAtTime(0.11 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (kind === 'aa') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(640 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
      gain.gain.setValueAtTime(0.055 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.12);
      gain.gain.setValueAtTime(0.055 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.135);
    }
  }

  public playRicochet() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('ricochet', 95)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const startFreq = 1650 + Math.random() * 550;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.09);
    gain.gain.setValueAtTime(0.055 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playSalvo() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('salvo', 120)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.14);
    gain.gain.setValueAtTime(0.075 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playBombWhistle() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('bomb_whistle', 180)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.34);
    gain.gain.setValueAtTime(0.045 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playProIntercept() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('pro', 110)) return;
    const now = ctx.currentTime;
    [880, 1240].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.035);
      osc.frequency.exponentialRampToValueAtTime(420, now + idx * 0.035 + 0.08);
      gain.gain.setValueAtTime(0.07 * vol, now + idx * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.095);
    });
  }

  public playNukeSiren() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('nuke_siren', 900)) return;
    const now = ctx.currentTime;
    [0, 0.36, 0.72].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now + offset);
      osc.frequency.linearRampToValueAtTime(740, now + offset + 0.16);
      osc.frequency.linearRampToValueAtTime(360, now + offset + 0.32);
      gain.gain.setValueAtTime(0.085 * vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.35);
    });
  }

  public playNukeBlast() {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel('nuke_blast', 400)) return;
    const now = ctx.currentTime;
    const dur = 1.65;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.15);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(48, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(72, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 1.2);
    subGain.gain.setValueAtTime(0.24 * vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.3);
  }

  public playExplosion(heavy = false) {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    if (!this.canPlayChannel(heavy ? 'exp_heavy' : 'exp_light', heavy ? 90 : 75)) return;

    const now = ctx.currentTime;
    const dur = heavy ? 0.55 : 0.22;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, heavy ? 1.4 : 2.1);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 360 : 520, now);
    filter.frequency.exponentialRampToValueAtTime(80, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime((heavy ? 0.22 : 0.1) * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public playVictory(win: boolean) {
    const ctx = this.ensureContext();
    const vol = this.gainScale;
    if (!ctx || vol <= 0) return;
    const now = ctx.currentTime;
    const notes = win ? [392, 493.88, 587.33, 783.99] : [311.13, 277.18, 246.94, 196.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.1 * vol, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.48);
    });
  }
}

export const soundEngine = new SoundEngine();
