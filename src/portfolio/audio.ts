export class CyberAudioEngine {
  private ctx: AudioContext | null = null;
  private chargeOsc: OscillatorNode | null = null;
  private chargeGain: GainNode | null = null;
  public isMuted = false;
  public isUnlocked = false;

  initContext(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.isUnlocked = true;
  }

  toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    const icon = document.getElementById('audio-icon');
    const label = document.getElementById('audio-label');
    const btn = document.getElementById('btn-audio-toggle');
    if (icon && label) {
      icon.textContent = this.isMuted ? '🔇' : '🔊';
      label.textContent = this.isMuted ? 'SILENCIO' : 'AUDIO ON';
      label.style.color = this.isMuted ? 'var(--text-muted)' : 'var(--hacker-green)';
    }
    if (btn) {
      btn.setAttribute('aria-pressed', String(this.isMuted));
      btn.setAttribute('aria-label', this.isMuted ? 'Activar audio' : 'Silenciar audio');
    }
    if (!this.isMuted) {
      this.initContext();
      this.playClick();
    } else {
      this.stopOverchargeHum();
    }
    return this.isMuted;
  }

  startOverchargeHum(): void {
    if (!this.ctx || this.isMuted) return;
    try {
      this.stopOverchargeHum();
      const now = this.ctx.currentTime;
      this.chargeOsc = this.ctx.createOscillator();
      this.chargeGain = this.ctx.createGain();
      this.chargeOsc.type = 'sawtooth';
      this.chargeOsc.frequency.setValueAtTime(80, now);
      this.chargeGain.gain.setValueAtTime(0.04, now);
      this.chargeGain.gain.linearRampToValueAtTime(0.2, now + 3.0);
      this.chargeOsc.connect(this.chargeGain);
      this.chargeGain.connect(this.ctx.destination);
      this.chargeOsc.start(now);
    } catch {
      // Ignore WebAudio restrictions before user interaction
    }
  }

  updateOverchargePitch(progress: number): void {
    if (!this.ctx || !this.chargeOsc) return;
    try {
      const now = this.ctx.currentTime;
      const targetFreq = 80 + Math.pow(progress, 2.2) * 820;
      this.chargeOsc.frequency.setValueAtTime(targetFreq, now);
    } catch {
      // Ignore
    }
  }

  stopOverchargeHum(): void {
    if (this.chargeOsc) {
      try {
        const now = this.ctx?.currentTime ?? 0;
        if (this.chargeGain) {
          this.chargeGain.gain.linearRampToValueAtTime(0.001, now + 0.08);
        }
        this.chargeOsc.stop(now + 0.1);
      } catch {
        // Ignore
      }
      this.chargeOsc = null;
      this.chargeGain = null;
    }
  }

  playBoot(): void {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const sub = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(140, now);
      sub.frequency.exponentialRampToValueAtTime(35, now + 0.65);
      subGain.gain.setValueAtTime(0.3, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      sub.connect(subGain);
      subGain.connect(this.ctx.destination);
      sub.start(now);
      sub.stop(now + 0.75);

      [440, 554, 659, 880, 1108].forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.1, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.25);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  playClick(): void {
    if (this.isMuted) return;
    if (!this.ctx) {
      if (!this.isUnlocked) return;
      this.initContext();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(900, now);
      osc.frequency.exponentialRampToValueAtTime(400, now + 0.035);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } catch {
      // Ignore
    }
  }

  playHexSelect(matched: boolean): void {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = matched ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(matched ? 720 : 520, now);
      osc.frequency.exponentialRampToValueAtTime(matched ? 1180 : 640, now + 0.075);
      gain.gain.setValueAtTime(matched ? 0.09 : 0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // Ignore
    }
  }

  playBreachError(): void {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.linearRampToValueAtTime(115, now + 0.16);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Ignore
    }
  }

  playAchievement(): void {
    if (this.isMuted) return;
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      [659.25, 987.77].forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.09, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.24);
      });
    } catch {
      // Ignore
    }
  }
}

export const audioEngine = new CyberAudioEngine();
