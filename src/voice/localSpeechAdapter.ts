import type { LocalVoiceCommandType, VoiceTemplate } from '../types';
import { generateId } from '../ui/dom';

const BAND_COUNT = 16;
const DEFAULT_VAD_THRESHOLD = 0.02;
const DEFAULT_MAX_DTW_DISTANCE = 0.65;

function computeRms(samples: Float32Array, start: number, length: number): number {
  let sum = 0;
  const end = Math.min(samples.length, start + length);
  const count = end - start;
  if (count <= 0) return 0;
  for (let i = start; i < end; i += 1) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / count);
}

/**
 * Calcule des vecteurs d'énergie logarithmique multi-bandes (16 bandes) par fenêtre
 * via filtres goertzel légers (100 % pur TypeScript, sans dépendance externe ni serveur).
 */
export function extractAudioFeatures(
  pcmSamples: Float32Array,
  sampleRate = 16000,
  options: { vadThreshold?: number } = {},
): number[][] {
  const vadThreshold = options.vadThreshold ?? DEFAULT_VAD_THRESHOLD;
  const frameSize = Math.max(128, Math.floor(sampleRate * 0.025)); // 25 ms
  const hopSize = Math.max(64, Math.floor(sampleRate * 0.01)); // 10 ms

  // 16 fréquences réparties logarithmiquement entre 150 Hz et 3800 Hz
  const minFreq = 150;
  const maxFreq = Math.min(3800, sampleRate * 0.45);
  const coeffs: number[] = [];
  for (let b = 0; b < BAND_COUNT; b += 1) {
    const freq = minFreq * Math.pow(maxFreq / minFreq, b / (BAND_COUNT - 1));
    coeffs.push(2 * Math.cos((2 * Math.PI * freq) / sampleRate));
  }

  const frames: number[][] = [];
  for (let start = 0; start + frameSize <= pcmSamples.length; start += hopSize) {
    const rms = computeRms(pcmSamples, start, frameSize);
    if (rms < vadThreshold) {
      continue;
    }

    const vector: number[] = [];
    let mean = 0;
    for (let b = 0; b < BAND_COUNT; b += 1) {
      const coeff = coeffs[b] ?? 0;
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < frameSize; i += 1) {
        // Fenêtre de Hann pour limiter les fuites spectrales
        const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frameSize - 1));
        const sample = (pcmSamples[start + i] ?? 0) * hann;
        const s0 = sample + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const power = Math.max(1e-8, s1 * s1 + s2 * s2 - coeff * s1 * s2);
      const logEnergy = Math.log(power);
      vector.push(logEnergy);
      mean += logEnergy;
    }

    mean /= BAND_COUNT;
    let norm = 0;
    for (let b = 0; b < BAND_COUNT; b += 1) {
      const centered = (vector[b] ?? 0) - mean;
      vector[b] = centered;
      norm += centered * centered;
    }
    const denom = Math.sqrt(norm) || 1;
    for (let b = 0; b < BAND_COUNT; b += 1) {
      vector[b] = (vector[b] ?? 0) / denom;
    }

    frames.push(vector);
  }

  return frames;
}

function euclideanDistance(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Distance Dynamic Time Warping normalisée avec bande de Sakoe-Chiba.
 */
export function computeDtwDistance(seqA: readonly number[][], seqB: readonly number[][]): number {
  const n = seqA.length;
  const m = seqB.length;
  if (n === 0 || m === 0) return Number.POSITIVE_INFINITY;

  const band = Math.max(Math.abs(n - m), Math.ceil(Math.max(n, m) * 0.25));
  const inf = Number.POSITIVE_INFINITY;
  let prev = new Array<number>(m + 1).fill(inf);
  prev[0] = 0;

  for (let i = 1; i <= n; i += 1) {
    const curr = new Array<number>(m + 1).fill(inf);
    const jStart = Math.max(1, i - band);
    const jEnd = Math.min(m, i + band);
    const vecA = seqA[i - 1] ?? [];

    for (let j = jStart; j <= jEnd; j += 1) {
      const vecB = seqB[j - 1] ?? [];
      const cost = euclideanDistance(vecA, vecB);
      const minPrev = Math.min(prev[j] ?? inf, curr[j - 1] ?? inf, prev[j - 1] ?? inf);
      curr[j] = cost + minPrev;
    }
    prev = curr;
  }

  const total = prev[m] ?? inf;
  if (!Number.isFinite(total)) return inf;
  return total / (n + m);
}

export interface TemplateMatchResult {
  commandType: LocalVoiceCommandType;
  distance: number;
  templateId: string;
}

export function matchVoiceTemplate(
  frames: readonly number[][],
  templates: readonly VoiceTemplate[],
  maxDistanceThreshold = DEFAULT_MAX_DTW_DISTANCE,
): TemplateMatchResult | null {
  if (frames.length < 4 || templates.length === 0) {
    return null;
  }

  let best: TemplateMatchResult | null = null;
  for (const tpl of templates) {
    if (tpl.frames.length < 4) continue;
    const distance = computeDtwDistance(frames, tpl.frames);
    if (distance <= maxDistanceThreshold && (!best || distance < best.distance)) {
      best = {
        commandType: tpl.commandType,
        distance,
        templateId: tpl.id,
      };
    }
  }

  return best;
}

export interface LocalVoiceAdapterOptions {
  getTemplates: () => readonly VoiceTemplate[];
  onMatch: (match: TemplateMatchResult) => void;
  onStatusChange?: (listening: boolean, message: string) => void;
  onError?: (message: string) => void;
}

export class LocalVoiceAdapter {
  private readonly options: LocalVoiceAdapterOptions;
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private running = false;

  private speechBuffer: number[] = [];
  private silenceFrames = 0;
  private activeSpeech = false;

  constructor(options: LocalVoiceAdapterOptions) {
    this.options = options;
  }

  static isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext,
      )
    );
  }

  isListening(): boolean {
    return this.running;
  }

  async enrollCommand(
    commandType: LocalVoiceCommandType,
    durationMs = 1200,
  ): Promise<VoiceTemplate | null> {
    if (!LocalVoiceAdapter.isSupported()) {
      this.options.onError?.('Microphone indisponible pour l’enrôlement local.');
      return null;
    }

    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioCtor();
    const sampleRate = ctx.sampleRate;
    const captured: number[] = [];

    try {
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        for (let i = 0; i < input.length; i += 1) {
          captured.push(input[i] ?? 0);
        }
      };
      source.connect(processor);
      processor.connect(ctx.destination);

      await new Promise((resolve) => setTimeout(resolve, durationMs));

      processor.disconnect();
      source.disconnect();
    } finally {
      for (const track of stream.getTracks()) track.stop();
      if (typeof ctx.close === 'function') {
        await ctx.close().catch(() => undefined);
      }
    }

    const frames = extractAudioFeatures(Float32Array.from(captured), sampleRate);
    if (frames.length < 4) {
      this.options.onError?.('Son trop faible : parlez un peu plus près du micro.');
      return null;
    }

    return {
      id: generateId('tpl'),
      commandType,
      frames,
      createdAt: Date.now(),
    };
  }

  async start(): Promise<boolean> {
    if (this.running) return true;
    if (!LocalVoiceAdapter.isSupported()) {
      this.options.onError?.('Capture audio locale indisponible.');
      return false;
    }

    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioCtor();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);

      this.stream = stream;
      this.audioCtx = ctx;
      this.processor = processor;
      this.running = true;
      this.speechBuffer = [];
      this.silenceFrames = 0;
      this.activeSpeech = false;

      processor.onaudioprocess = (event) => {
        if (!this.running) return;
        const input = event.inputBuffer.getChannelData(0);
        const rms = computeRms(input, 0, input.length);

        if (rms >= DEFAULT_VAD_THRESHOLD) {
          this.activeSpeech = true;
          this.silenceFrames = 0;
          for (let i = 0; i < input.length; i += 1) {
            this.speechBuffer.push(input[i] ?? 0);
          }
          // Sécurité mémoire : max 2 secondes d'audio par commande
          if (this.speechBuffer.length > ctx.sampleRate * 2) {
            this.finalizeUtterance(ctx.sampleRate);
          }
        } else if (this.activeSpeech) {
          this.silenceFrames += 1;
          for (let i = 0; i < input.length; i += 1) {
            this.speechBuffer.push(input[i] ?? 0);
          }
          if (this.silenceFrames >= 6) {
            this.finalizeUtterance(ctx.sampleRate);
          }
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
      this.options.onStatusChange?.(true, 'Écoute hors-ligne active (moteur local DTW/VAD).');
      return true;
    } catch {
      this.stop();
      this.options.onError?.('Accès microphone refusé pour le moteur vocal local.');
      return false;
    }
  }

  stop(): void {
    this.running = false;
    this.activeSpeech = false;
    this.speechBuffer = [];
    this.silenceFrames = 0;

    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.audioCtx) {
      if (typeof this.audioCtx.close === 'function') {
        void this.audioCtx.close().catch(() => undefined);
      }
      this.audioCtx = null;
    }
    this.options.onStatusChange?.(false, 'Microphone hors-ligne désactivé.');
  }

  private finalizeUtterance(sampleRate: number): void {
    const buffer = Float32Array.from(this.speechBuffer);
    this.speechBuffer = [];
    this.silenceFrames = 0;
    this.activeSpeech = false;

    const frames = extractAudioFeatures(buffer, sampleRate);
    const match = matchVoiceTemplate(frames, this.options.getTemplates());
    if (match) {
      this.options.onMatch(match);
    }
  }
}
