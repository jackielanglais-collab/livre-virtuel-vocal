import type { Page } from '../types';

export interface NarrationCallbacks {
  onAudioActiveChange?: (sourceKey: 'tts' | 'voice-note', active: boolean) => void;
  onError?: (message: string) => void;
}

export function selectFrenchVoice(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'fr-fr') ??
    voices.find((v) => v.lang.toLowerCase().startsWith('fr')) ??
    null
  );
}

export function buildNarrationText(page: Page): string {
  const parts: string[] = [];
  if (page.captionTitle?.trim()) parts.push(page.captionTitle.trim());
  const meta = [page.dateTaken?.trim(), page.location?.trim()].filter(Boolean).join(', ');
  if (meta) parts.push(meta);
  if (page.caption?.trim()) parts.push(page.caption.trim());
  return parts.join('. ');
}

export class NarrationController {
  private readonly callbacks: NarrationCallbacks;
  private recorder: MediaRecorder | null = null;
  private recordingStream: MediaStream | null = null;
  private recordedChunks: Blob[] = [];
  private activeNoteAudio: HTMLAudioElement | null = null;
  private activeNoteUrl: string | null = null;
  private isSpeaking = false;

  constructor(callbacks: NarrationCallbacks = {}) {
    this.callbacks = callbacks;
  }

  speakPage(page: Page): boolean {
    const text = buildNarrationText(page);
    if (!text) return false;
    return this.speakText(text);
  }

  speakText(text: string): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.callbacks.onError?.('Synthèse vocale non disponible sur ce navigateur.');
      return false;
    }

    this.stopSpeech();

    try {
      const synth = window.speechSynthesis;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'fr-FR';
      utterance.rate = 0.98;

      const frVoice = selectFrenchVoice(synth.getVoices());
      if (frVoice) {
        utterance.voice = frVoice;
      }

      utterance.onstart = () => {
        this.isSpeaking = true;
        this.callbacks.onAudioActiveChange?.('tts', true);
      };
      utterance.onend = () => {
        this.isSpeaking = false;
        this.callbacks.onAudioActiveChange?.('tts', false);
      };
      utterance.onerror = () => {
        this.isSpeaking = false;
        this.callbacks.onAudioActiveChange?.('tts', false);
      };

      synth.speak(utterance);
      return true;
    } catch {
      this.isSpeaking = false;
      this.callbacks.onAudioActiveChange?.('tts', false);
      this.callbacks.onError?.('Impossible de lancer la narration vocale.');
      return false;
    }
  }

  stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignorer
      }
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.callbacks.onAudioActiveChange?.('tts', false);
    }
  }

  isRecording(): boolean {
    return this.recorder !== null && this.recorder.state === 'recording';
  }

  async startRecording(): Promise<boolean> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      this.callbacks.onError?.('Enregistrement audio non supporté par ce navigateur.');
      return false;
    }

    this.stopSpeech();
    this.stopNotePlayback();
    await this.abortRecording();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/ogg')
            ? 'audio/ogg'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      this.recordingStream = stream;
      this.recorder = recorder;
      this.recordedChunks = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };

      this.callbacks.onAudioActiveChange?.('voice-note', true);
      recorder.start();
      return true;
    } catch {
      this.callbacks.onAudioActiveChange?.('voice-note', false);
      this.callbacks.onError?.('Accès au microphone refusé pour l’enregistrement.');
      return false;
    }
  }

  stopRecording(): Promise<Blob | null> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      this.cleanupStream();
      this.callbacks.onAudioActiveChange?.('voice-note', false);
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob =
          this.recordedChunks.length > 0 ? new Blob(this.recordedChunks, { type: mimeType }) : null;
        this.recordedChunks = [];
        this.recorder = null;
        this.cleanupStream();
        this.callbacks.onAudioActiveChange?.('voice-note', false);
        resolve(blob);
      };
      recorder.stop();
    });
  }

  async playNote(blob: Blob): Promise<boolean> {
    this.stopSpeech();
    this.stopNotePlayback();

    if (typeof Audio === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    this.activeNoteUrl = url;
    this.activeNoteAudio = audio;

    audio.onended = () => this.stopNotePlayback();
    audio.onerror = () => {
      this.stopNotePlayback();
      this.callbacks.onError?.('Impossible de lire cette note vocale.');
    };

    this.callbacks.onAudioActiveChange?.('voice-note', true);
    try {
      await audio.play();
      return true;
    } catch {
      this.stopNotePlayback();
      this.callbacks.onError?.('Lecture audio bloquée par le navigateur.');
      return false;
    }
  }

  stopNotePlayback(): void {
    if (this.activeNoteAudio) {
      this.activeNoteAudio.pause();
      this.activeNoteAudio.removeAttribute('src');
      this.activeNoteAudio = null;
      this.callbacks.onAudioActiveChange?.('voice-note', false);
    }
    if (this.activeNoteUrl) {
      URL.revokeObjectURL(this.activeNoteUrl);
      this.activeNoteUrl = null;
    }
  }

  destroy(): void {
    this.stopSpeech();
    this.stopNotePlayback();
    void this.abortRecording();
  }

  private async abortRecording(): Promise<void> {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignorer
      }
    }
    this.recorder = null;
    this.recordedChunks = [];
    this.cleanupStream();
  }

  private cleanupStream(): void {
    if (this.recordingStream) {
      for (const track of this.recordingStream.getTracks()) {
        track.stop();
      }
      this.recordingStream = null;
    }
  }
}
