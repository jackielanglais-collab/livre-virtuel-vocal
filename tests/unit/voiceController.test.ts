import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MicStatus, VoiceCommand } from '../../src/types';
import { VoiceController, type SpeechRecognitionLike } from '../../src/voice/voiceController';

function createMockRecognition(startImpl?: () => void): SpeechRecognitionLike & {
  startSpy: ReturnType<typeof vi.fn>;
  stopSpy: ReturnType<typeof vi.fn>;
} {
  const startSpy = vi.fn(startImpl ?? (() => undefined));
  const stopSpy = vi.fn(() => undefined);

  return {
    lang: '',
    continuous: false,
    interimResults: false,
    onstart: null,
    onend: null,
    onerror: null,
    onresult: null,
    startSpy,
    stopSpy,
    start() {
      startSpy();
    },
    stop() {
      stopSpy();
    },
  };
}

describe('VoiceController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('bascule proprement en unsupported si l’API vocale est absente', () => {
    const onStateChange = vi.fn();
    const controller = new VoiceController({
      factory: () => null,
      onCommand: vi.fn(),
      onStateChange,
    });

    expect(controller.getStatus()).toBe('unsupported');
    controller.toggle();
    expect(controller.getStatus()).toBe('unsupported');
    expect(onStateChange).toHaveBeenCalledWith('unsupported', expect.any(String));
  });

  it('transmet les commandes reconnues et ignore les phrases non reconnues', () => {
    const rec = createMockRecognition();
    const commands: VoiceCommand[] = [];
    const onTranscript = vi.fn();
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: (cmd) => commands.push(cmd),
      onTranscript,
    });

    controller.start();
    rec.onstart?.();
    expect(controller.getStatus()).toBe('listening');

    rec.onresult?.({
      results: [{ 0: { transcript: 'je propose de prendre un café' }, length: 1 }],
    });
    rec.onresult?.({
      results: [{ 0: { transcript: 'Page suivante' }, length: 1 }],
    });

    expect(commands).toEqual([{ type: 'NEXT_PAGE' }]);
    expect(onTranscript).toHaveBeenCalledTimes(2);
  });

  it('préserve le message not-allowed après onend et ne redémarre jamais', () => {
    const rec = createMockRecognition();
    const states: Array<{ status: MicStatus; message: string }> = [];
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
      onStateChange: (status, message) => states.push({ status, message }),
    });

    controller.start();
    rec.onstart?.();
    rec.startSpy.mockClear();

    rec.onerror?.({ error: 'not-allowed' });
    rec.onend?.();

    expect(controller.getStatus()).toBe('error-fatal');
    expect(controller.getLastMessage()).toContain('Autorisez le microphone');
    expect(rec.startSpy).not.toHaveBeenCalled();
  });

  it('stoppe sans boucle infinie sur audio-capture', () => {
    const rec = createMockRecognition();
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
    });

    controller.start();
    rec.onstart?.();
    rec.startSpy.mockClear();

    rec.onerror?.({ error: 'audio-capture' });
    rec.onend?.();
    vi.runAllTimers();

    expect(controller.getStatus()).toBe('error-fatal');
    expect(controller.getLastMessage()).toContain('Aucun microphone');
    expect(rec.startSpy).not.toHaveBeenCalled();
  });

  it('borne les tentatives sur erreur network puis passe en error-fatal', () => {
    const rec = createMockRecognition();
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
      maxNetworkRetries: 2,
      retryDelaysMs: [100, 200],
    });

    controller.start();
    rec.onstart?.();
    rec.startSpy.mockClear();

    // Erreur #1 -> retry après 100ms
    rec.onerror?.({ error: 'network' });
    rec.onend?.();
    expect(rec.startSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(rec.startSpy).toHaveBeenCalledTimes(1);

    // Erreur #2 -> retry après 200ms
    rec.onerror?.({ error: 'network' });
    rec.onend?.();
    expect(rec.startSpy).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(200);
    expect(rec.startSpy).toHaveBeenCalledTimes(2);

    // Erreur #3 -> error-fatal définitif
    rec.onerror?.({ error: 'network' });
    rec.onend?.();
    vi.runAllTimers();
    expect(rec.startSpy).toHaveBeenCalledTimes(2);
    expect(controller.getStatus()).toBe('error-fatal');
  });

  it('ignore silencieusement no-speech', () => {
    const rec = createMockRecognition();
    const onToast = vi.fn();
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
      onToast,
    });

    controller.start();
    rec.onstart?.();
    onToast.mockClear();

    rec.onerror?.({ error: 'no-speech' });

    expect(controller.getStatus()).toBe('listening');
    expect(onToast).not.toHaveBeenCalled();
  });

  it('synchronise l’état en error-fatal si start() lève une exception', () => {
    const rec = createMockRecognition(() => {
      throw new Error('DOMException');
    });
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
    });

    controller.start();
    expect(controller.getStatus()).toBe('error-fatal');

    // Aussi lors d'une reprise dans onend
    const rec2 = createMockRecognition();
    const controller2 = new VoiceController({
      factory: () => rec2,
      onCommand: vi.fn(),
    });
    controller2.start();
    rec2.onstart?.();
    rec2.startSpy.mockImplementation(() => {
      throw new Error('Already started / failed');
    });
    rec2.onend?.();
    expect(controller2.getStatus()).toBe('error-fatal');
  });

  it('met le micro en pause pendant une vidéo sonore et le reprend ensuite', () => {
    const rec = createMockRecognition();
    const controller = new VoiceController({
      factory: () => rec,
      onCommand: vi.fn(),
    });

    controller.start();
    rec.onstart?.();
    rec.startSpy.mockClear();
    rec.stopSpy.mockClear();

    controller.pauseForVideo();
    expect(controller.getStatus()).toBe('paused-for-video');
    expect(rec.stopSpy).toHaveBeenCalledTimes(1);

    // onend déclenché par stop() ne doit pas écraser ni relancer
    rec.onend?.();
    expect(controller.getStatus()).toBe('paused-for-video');
    expect(rec.startSpy).not.toHaveBeenCalled();

    controller.resumeAfterVideo();
    expect(rec.startSpy).toHaveBeenCalledTimes(1);
    rec.onstart?.();
    expect(controller.getStatus()).toBe('listening');
  });
});
