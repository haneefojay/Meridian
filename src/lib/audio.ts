export type AmbientMode = 'off' | 'rain' | 'brown' | 'warm';

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private currentMode: AmbientMode = 'off';

  private ensure(): AudioContext | null {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  stop(): void {
    try { this.source?.stop(); } catch { /* noop */ }
    try { this.lfo?.stop(); } catch { /* noop */ }
    this.source = null;
    this.lfo = null;
    this.gain = null;
    this.currentMode = 'off';
  }

  setMode(mode: AmbientMode, volume: number): void {
    this.stop();
    if (mode === 'off') return;
    const ctx = this.ensure();
    if (!ctx) return;

    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;

    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (mode === 'rain') {
        data[i] = (last + 0.048 * white) / 1.048;
        last = data[i];
        data[i] *= 2.4;
      } else if (mode === 'brown') {
        data[i] = (last + 0.02 * white) / 1.02;
        last = data[i];
        data[i] *= 3.5;
      } else {
        data[i] = (last + 0.016 * white) / 1.016;
        last = data[i];
        data[i] *= 3.9;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = mode === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.value = mode === 'rain' ? 1100 : mode === 'brown' ? 420 : 250;
    filter.Q.value = mode === 'rain' ? 0.55 : 0.9;

    const gain = ctx.createGain();
    const scale = mode === 'rain' ? 0.25 : mode === 'brown' ? 0.34 : 0.42;
    gain.gain.value = Math.max(0, Math.min(1, volume)) * scale;

    if (mode === 'warm') {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.13;
      lfoGain.gain.value = 65;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfo = lfo;
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.source = src;
    this.gain = gain;
    this.currentMode = mode;
  }

  setVolume(volume: number): void {
    if (!this.gain) return;
    const scale = this.currentMode === 'rain' ? 0.25 : this.currentMode === 'brown' ? 0.34 : 0.42;
    this.gain.gain.value = Math.max(0, Math.min(1, volume)) * scale;
  }

  // Some browsers only allow an audio context to start during a user gesture.
  prepareChime(): void {
    try { this.ensure(); } catch { /* The timer can run without audio. */ }
  }

  chime(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.085, now + idx * 0.13 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 1.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 1.55);
    });
  }
}

export const audioEngine = new AmbientAudioEngine();
