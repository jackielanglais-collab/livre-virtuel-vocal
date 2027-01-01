import type { MicStatus, VoiceCommand, VoiceErrorKind } from '../types';
import { parseVoiceCommand } from './intentParser';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechRecognitionFactory = () => SpeechRecognitionLike | null;

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithSpeechRecognition {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export function createBrowserSpeechRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const speechWindow = window as unknown as WindowWithSpeechRecognition;
  const Ctor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  if (!Ctor) {
    return null;
  }
  return new Ctor();
}

export interface VoiceControllerOptions {
  factory?: SpeechRecognitionFactory;
  lang?: string;
  maxNetworkRetries?: number;
  retryDelaysMs?: readonly number[];
  wakeWord?: string;
  onCommand: (command: VoiceCommand) => void;
  onStateChange?: (status: MicStatus, message: string) => void;
  onTranscript?: (transcript: string, recognized: VoiceCommand | null) => void;
  onToast?: (message: string) => void;
}

const DEFAULT_RETRY_DELAYS_MS = [1000, 2500] as const;

export class VoiceController {
  private readonly recognition: SpeechRecognitionLike | null;
  private readonly maxNetworkRetries: number;
  private readonly retryDelaysMs: readonly number[];
  private readonly onCommand: (command: VoiceCommand) => void;
  private readonly onStateChange?: (status: MicStatus, message: string) => void;
  private readonly onTranscript?: (transcript: string, recognized: VoiceCommand | null) => void;
  private readonly onToast?: (message: string) => void;

  private status: MicStatus;
  private lastMessage: string;
  private shouldListen = false;
  private waitingRetry = false;
  private preservedEndMessage = false;
  private networkRetries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private wakeWord?: string;
  private readonly activePauseSources = new Set<string>();
  private pttActive = false;

  constructor(options: VoiceControllerOptions) {
    this.onCommand = options.onCommand;
    this.onStateChange = options.onStateChange;
    this.onTranscript = options.onTranscript;
    this.onToast = options.onToast;
    this.maxNetworkRetries = options.maxNetworkRetries ?? 2;
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.wakeWord = options.wakeWord;

    const factory = options.factory ?? createBrowserSpeechRecognition;
    this.recognition = factory();

    if (!this.recognition) {
      this.status = 'unsupported';
      this.lastMessage =
        'Web Speech API indisponible (essayez Chrome/Edge ou le moteur local hors-ligne dans Réglages).';
      this.onStateChange?.(this.status, this.lastMessage);
      return;
    }

    this.status = 'off';
    this.lastMessage =
      'Reconnaissance vocale en attente. Cliquez sur « Micro OFF » pour l’activer.';

    this.recognition.lang = options.lang ?? 'fr-FR';
    this.recognition.continuous = true;
    this.recognition.interimResults = false;

    this.recognition.onstart = () => {
      this.networkRetries = 0;
      this.waitingRetry = false;
      this.preservedEndMessage = false;
      const suffix = this.wakeWord ? ` (mot-clé : « ${this.wakeWord} »)` : '';
      this.setState(
        'listening',
        `Écoute active${suffix}… Dites « Lecture », « Pause », « Page suivante » ou « Page 3 ».`,
      );
    };

    this.recognition.onend = () => {
      if (this.waitingRetry) {
        return;
      }
      if (this.status === 'paused-for-video' || this.status === 'error-fatal') {
        return;
      }

      if (this.shouldListen && this.recognition) {
        try {
          this.recognition.start();
        } catch {
          this.shouldListen = false;
          this.preservedEndMessage = true;
          this.setState('error-fatal', 'Impossible de reprendre la reconnaissance vocale.');
          this.onToast?.('Écoute vocale interrompue.');
        }
        return;
      }

      if (!this.preservedEndMessage) {
        this.setState('off', 'Microphone désactivé.');
      }
    };

    this.recognition.onerror = (event) => {
      const error = event.error as VoiceErrorKind;

      if (error === 'no-speech') {
        return;
      }

      if (error === 'not-allowed' || error === 'service-not-allowed') {
        this.failPermanently(
          'Autorisez le microphone dans les paramètres du navigateur.',
          'Accès au microphone refusé par le navigateur.',
        );
        return;
      }

      if (error === 'audio-capture') {
        this.failPermanently(
          'Aucun microphone détecté sur cet appareil.',
          'Aucun microphone détecté.',
        );
        return;
      }

      if (error === 'network' || error === 'aborted') {
        if (!this.shouldListen || this.status === 'paused-for-video') {
          return;
        }
        this.handleRecoverableError();
        return;
      }

      this.failPermanently(
        `Erreur de reconnaissance vocale (${event.error}).`,
        `Erreur vocale : ${event.error}`,
      );
    };

    this.recognition.onresult = (event) => {
      const lastIndex = event.results.length - 1;
      if (lastIndex < 0) {
        return;
      }
      const transcript = event.results[lastIndex]?.[0]?.transcript.trim() ?? '';
      if (transcript === '') {
        return;
      }

      const command = parseVoiceCommand(
        transcript,
        this.wakeWord ? { wakeWord: this.wakeWord } : undefined,
      );
      this.onTranscript?.(transcript, command);
      if (command) {
        this.onCommand(command);
      }
    };

    this.onStateChange?.(this.status, this.lastMessage);
  }

  setWakeWord(wakeWord: string | undefined): void {
    const trimmed = wakeWord?.trim();
    this.wakeWord = trimmed && trimmed.length > 0 ? trimmed : undefined;
  }

  getStatus(): MicStatus {
    return this.status;
  }

  getLastMessage(): string {
    return this.lastMessage;
  }

  toggle(): void {
    if (this.status === 'unsupported') {
      return;
    }

    if (
      this.status === 'listening' ||
      this.status === 'starting' ||
      this.status === 'paused-for-video'
    ) {
      this.stop();
    } else {
      this.start();
    }
  }

  beginPushToTalk(): void {
    if (this.pttActive || this.status === 'unsupported') return;
    this.pttActive = true;
    this.start();
  }

  endPushToTalk(): void {
    if (!this.pttActive) return;
    this.pttActive = false;
    this.stop();
  }

  start(): void {
    if (!this.recognition || this.status === 'unsupported') {
      return;
    }

    this.clearRetryTimer();
    this.activePauseSources.clear();
    this.waitingRetry = false;
    this.networkRetries = 0;
    this.preservedEndMessage = false;
    this.shouldListen = true;
    this.setState('starting', 'Démarrage du microphone…');

    try {
      this.recognition.start();
      this.onToast?.('Commande vocale activée');
    } catch {
      this.shouldListen = false;
      this.preservedEndMessage = true;
      this.setState('error-fatal', 'Impossible de démarrer la reconnaissance vocale.');
      this.onToast?.('Impossible de démarrer le microphone.');
    }
  }

  stop(): void {
    if (!this.recognition || this.status === 'unsupported') {
      return;
    }

    this.clearRetryTimer();
    this.activePauseSources.clear();
    this.waitingRetry = false;
    this.shouldListen = false;
    this.preservedEndMessage = true;
    this.setState('off', 'Microphone désactivé.');
    this.onToast?.('Commande vocale désactivée');

    try {
      this.recognition.stop();
    } catch {
      // Ignorer si le moteur était déjà arrêté
    }
  }

  pauseForVideo(): void {
    this.pauseForAudioSource('video', 'Micro en pause pendant la lecture vidéo sonore.');
  }

  resumeAfterVideo(): void {
    this.resumeAfterAudioSource('video');
  }

  pauseForAudioSource(
    sourceId: string,
    message = 'Micro en pause pendant la lecture audio.',
  ): void {
    this.activePauseSources.add(sourceId);
    if (!this.recognition || !this.shouldListen) {
      return;
    }
    if (this.status !== 'listening' && this.status !== 'starting') {
      return;
    }

    this.clearRetryTimer();
    this.waitingRetry = false;
    this.preservedEndMessage = true;
    this.setState('paused-for-video', message);

    try {
      this.recognition.stop();
    } catch {
      // Ignorer si déjà arrêté
    }
  }

  resumeAfterAudioSource(sourceId: string): void {
    this.activePauseSources.delete(sourceId);
    if (this.activePauseSources.size > 0) {
      return;
    }
    if (!this.recognition || !this.shouldListen || this.status !== 'paused-for-video') {
      return;
    }

    this.preservedEndMessage = false;
    this.setState('starting', 'Reprise de l’écoute vocale…');

    try {
      this.recognition.start();
    } catch {
      this.shouldListen = false;
      this.preservedEndMessage = true;
      this.setState('error-fatal', 'Impossible de reprendre la reconnaissance vocale.');
      this.onToast?.('Écoute vocale interrompue.');
    }
  }

  destroy(): void {
    this.clearRetryTimer();
    this.activePauseSources.clear();
    this.waitingRetry = false;
    this.shouldListen = false;
    this.preservedEndMessage = true;

    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignorer
      }
    }
  }

  private handleRecoverableError(): void {
    if (this.networkRetries >= this.maxNetworkRetries) {
      this.failPermanently(
        'Service vocal indisponible (erreur réseau persistante).',
        'Reconnaissance vocale interrompue (erreur réseau).',
      );
      return;
    }

    const delayMs =
      this.retryDelaysMs[this.networkRetries] ??
      this.retryDelaysMs[this.retryDelaysMs.length - 1] ??
      1500;
    this.networkRetries += 1;
    this.waitingRetry = true;
    this.preservedEndMessage = true;
    this.setState(
      'starting',
      `Erreur réseau vocale — nouvelle tentative (${this.networkRetries}/${this.maxNetworkRetries})…`,
    );

    this.clearRetryTimer();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.waitingRetry = false;

      if (!this.recognition || !this.shouldListen || this.status === 'paused-for-video') {
        return;
      }

      try {
        this.recognition.start();
      } catch {
        this.shouldListen = false;
        this.preservedEndMessage = true;
        this.setState('error-fatal', 'Impossible de reprendre la reconnaissance vocale.');
        this.onToast?.('Écoute vocale interrompue.');
      }
    }, delayMs);
  }

  private failPermanently(feedbackMessage: string, toastMessage: string): void {
    this.clearRetryTimer();
    this.activePauseSources.clear();
    this.waitingRetry = false;
    this.shouldListen = false;
    this.preservedEndMessage = true;
    this.setState('error-fatal', feedbackMessage);
    this.onToast?.(toastMessage);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private setState(status: MicStatus, message: string): void {
    this.status = status;
    this.lastMessage = message;
    this.onStateChange?.(status, message);
  }
}
