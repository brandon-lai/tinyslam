// Every sound is synthesised here with Web Audio: no recordings, nothing to license.
// Umpire calls use the browser's own speech synthesis when it has a voice.
import type { Surface } from "@/sim/constants";

export interface AudioSettings {
  volume: number; // 0..1
  umpire: boolean;
  crowd: boolean;
}

export const DEFAULT_AUDIO: AudioSettings = { volume: 0.7, umpire: true, crowd: true };

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bed: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private rain: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  settings: AudioSettings = { ...DEFAULT_AUDIO };

  // Browsers only allow audio after a user gesture; call this from one.
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.volume;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    // pink-ish noise (Paul Kellet's economy filter)
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
  }

  apply(s: AudioSettings): void {
    this.settings = { ...s };
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(s.volume, this.ctx.currentTime, 0.05);
    if (!s.crowd) this.stopBed();
  }

  private noiseBurst(at: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = "bandpass"): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(at, Math.random() * 1.5, dur + 0.05);
  }

  private tone(at: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = "sine"): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.master!);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private ok(): boolean {
    return !!this.ctx && this.ctx.state === "running" && this.settings.volume > 0;
  }

  // Racket on ball. Perfect contact is the clean high "pock"; mistimed is duller.
  hit(pace: number, grade: string): void {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    const k = Math.min(1, pace / 36);
    const clean = grade === "perfect" ? 1 : grade === "good" ? 0.75 : 0.45;
    this.noiseBurst(t, 0.05 + 0.03 * k, 1800 + 1600 * clean, 3, 0.55 + 0.4 * k);
    this.tone(t, 0.07, 420 + 260 * clean, 180, 0.35 * clean);
  }

  // The ball machine's launch: a pneumatic thump, lower and duller than a racket.
  thunk(): void {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(t, 0.09, 600, 1, 0.4, "lowpass");
    this.tone(t, 0.09, 170, 70, 0.3);
  }

  swish(): void {
    if (!this.ok()) return;
    this.noiseBurst(this.ctx!.currentTime, 0.16, 900, 0.8, 0.12, "bandpass");
  }

  // A shoe scuffing off on a dash: grittier on clay, softer on grass.
  dash(surface: Surface): void {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    if (surface === "clay") this.noiseBurst(t, 0.12, 1400, 0.9, 0.22, "bandpass");
    else if (surface === "grass") this.noiseBurst(t, 0.08, 700, 0.8, 0.14, "lowpass");
    else this.noiseBurst(t, 0.07, 2600, 3, 0.16, "bandpass");
  }

  bounce(surface: Surface, z = 1): void {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    const v = Math.min(1, 0.4 + z * 0.2);
    if (surface === "clay") this.noiseBurst(t, 0.06, 500, 1.2, 0.35 * v, "lowpass");
    else if (surface === "grass") this.noiseBurst(t, 0.05, 380, 1, 0.25 * v, "lowpass");
    else {
      this.noiseBurst(t, 0.04, 1100, 2, 0.32 * v);
      this.tone(t, 0.05, 260, 120, 0.18 * v);
    }
  }

  net(): void {
    if (!this.ok()) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(t, 0.18, 220, 0.9, 0.4, "lowpass");
  }

  // The crowd bed: low murmuring noise, swelling after points.
  startBed(): void {
    if (!this.ctx || this.bed || !this.settings.crowd) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 520;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    src.connect(filter).connect(gain).connect(this.master!);
    src.start();
    this.bed = { src, gain, filter };
  }

  stopBed(): void {
    if (this.bed) {
      this.bed.src.stop();
      this.bed = null;
    }
  }

  setRain(on: boolean): void {
    if (!this.ctx) return;
    if (on && !this.rain) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2400;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.07;
      src.connect(hp).connect(gain).connect(this.master!);
      src.start();
      this.rain = { src, gain };
    } else if (!on && this.rain) {
      this.rain.src.stop();
      this.rain = null;
    }
  }

  // Applause: a cloud of short claps whose density follows the point's quality.
  applause(strength: number): void {
    if (!this.ok() || !this.settings.crowd) return;
    const t0 = this.ctx!.currentTime;
    const n = Math.round(20 + 80 * strength);
    for (let i = 0; i < n; i++) {
      const at = t0 + Math.random() * (0.6 + 1.4 * strength);
      this.noiseBurst(at, 0.03, 1400 + Math.random() * 1800, 1.5, 0.05 + Math.random() * 0.06);
    }
    if (this.bed) {
      const g = this.bed.gain.gain;
      g.setTargetAtTime(0.05 + 0.08 * strength, t0, 0.15);
      g.setTargetAtTime(0.05, t0 + 1.2, 0.6);
    }
  }

  gasp(): void {
    if (!this.ok() || !this.settings.crowd) return;
    const t = this.ctx!.currentTime;
    this.noiseBurst(t, 0.5, 700, 0.7, 0.12, "bandpass");
  }

  // Short UI ticks for the serve meter's sweet band.
  tick(): void {
    if (!this.ok()) return;
    this.tone(this.ctx!.currentTime, 0.03, 1800, 1500, 0.06, "square");
  }

  call(text: string): void {
    if (!this.settings.umpire || this.settings.volume <= 0 || typeof speechSynthesis === "undefined") return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05;
      u.pitch = 0.9;
      u.volume = Math.min(1, this.settings.volume * 1.2);
      speechSynthesis.speak(u);
    } catch {
      /* no voice available */
    }
  }

  close(): void {
    this.stopBed();
    this.setRain(false);
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    void this.ctx?.close();
    this.ctx = null;
  }
}

// Umpire words for a point call: "15–30" → "Fifteen thirty".
export function spokenCall(call: string): string {
  return call
    .replace(/Love/g, "Love")
    .replace(/\b15\b/g, "Fifteen")
    .replace(/\b30\b/g, "Thirty")
    .replace(/\b40\b/g, "Forty")
    .replace(/[–-]all/g, " all")
    .replace(/–/g, " ");
}
