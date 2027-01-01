import { clamp } from '../ui/dom';

export const DUCK_FACTOR = 0.15;

export class SoundscapeController {
  private pageTurnEnabled: boolean;
  private musicVolume: number;
  private readonly duckSources = new Set<string>();

  private audioCtx: AudioContext | null = null;
  private bgAudio: HTMLAudioElement | null = null;
  private bgObjectUrl: string | null = null;
  private bgFileName: string | null = null;

  constructor(options: { pageTurnEnabled?: boolean; musicVolume?: number } = {}) {
    this.pageTurnEnabled = options.pageTurnEnabled ?? true;
    this.musicVolume = clamp(options.musicVolume ?? 0.35, 0, 1);
  }

  setPageTurnEnabled(enabled: boolean): void {
    this.pageTurnEnabled = enabled;
  }

  isPageTurnEnabled(): boolean {
    return this.pageTurnEnabled;
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  getEffectiveVolume(): number {
    return this.duckSources.size > 0 ? this.musicVolume * DUCK_FACTOR : this.musicVolume;
  }

  isDucked(): boolean {
    return this.duckSources.size > 0;
  }

  getBackgroundTrackName(): string | null {
    return this.bgFileName;
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = clamp(volume, 0, 1);
    this.applyBgVolume();
  }

  setDucked(sourceKey: string, active: boolean): void {
    if (active) {
      this.duckSources.add(sourceKey);
    } else {
      this.duckSources.delete(sourceKey);
    }
    this.applyBgVolume();
  }

  async loadBackgroundMusic(file: File): Promise<boolean> {
    this.stopBackgroundMusic();

    if (typeof Audio === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }

    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = this.getEffectiveVolume();

    this.bgObjectUrl = url;
    this.bgAudio = audio;
    this.bgFileName = file.name;

    try {
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  toggleBackgroundMusic(): boolean {
    if (!this.bgAudio) return false;
    if (this.bgAudio.paused) {
      void this.bgAudio.play().catch(() => undefined);
      return true;
    }
    this.bgAudio.pause();
    return false;
  }

  stopBackgroundMusic(): void {
    if (this.bgAudio) {
      this.bgAudio.pause();
      this.bgAudio.removeAttribute('src');
      this.bgAudio = null;
    }
    if (this.bgObjectUrl) {
      URL.revokeObjectURL(this.bgObjectUrl);
      this.bgObjectUrl = null;
    }
    this.bgFileName = null;
  }

  playPageTurnSound(): void {
    if (!this.pageTurnEnabled) return;
    if (typeof window === 'undefined') return;

    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => undefined);
      }

      const ctx = this.audioCtx;
      const durationSec = 0.16;
      const sampleCount = Math.floor(ctx.sampleRate * durationSec);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < sampleCount; i += 1) {
        const t = i / sampleCount;
        // Enveloppe douce rappelant un froissement de papier
        const env = Math.sin(Math.PI * t) * Math.pow(1 - t, 0.7);
        data[i] = (Math.random() * 2 - 1) * env * 0.25;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2600, ctx.currentTime + durationSec);
      filter.Q.value = 1.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    } catch {
      // Ignorer si l'API AudioContext est bloquée par la politique autoplay
    }
  }

  destroy(): void {
    this.stopBackgroundMusic();
    this.duckSources.clear();
    if (this.audioCtx && typeof this.audioCtx.close === 'function') {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
  }

  private applyBgVolume(): void {
    if (this.bgAudio) {
      this.bgAudio.volume = this.getEffectiveVolume();
    }
  }
}
