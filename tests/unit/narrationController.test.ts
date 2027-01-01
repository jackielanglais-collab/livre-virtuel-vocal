import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  NarrationController,
  buildNarrationText,
  selectFrenchVoice,
} from '../../src/audio/narrationController';
import type { Page } from '../../src/types';

function makePage(): Page {
  return {
    id: 'p1',
    order: 0,
    asset: {
      id: 'a1',
      fileName: 'photo.jpg',
      mimeType: 'image/jpeg',
      kind: 'image',
      sizeBytes: 10,
      lastModified: 0,
      blobKey: 'b1',
    },
    captionTitle: 'Lever de soleil',
    dateTaken: '14 juillet 2025',
    location: 'Alpes',
    caption: 'Une matinée lumineuse.',
    isBookmarked: false,
    rotationDeg: 0,
  };
}

describe('NarrationController', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sélectionne en priorité une voix fr-FR puis fr-* et compose le texte de narration', () => {
    const voices = [
      { lang: 'en-US', name: 'English' },
      { lang: 'fr-CA', name: 'French CA' },
      { lang: 'fr-FR', name: 'French FR' },
    ] as SpeechSynthesisVoice[];

    expect(selectFrenchVoice(voices)?.name).toBe('French FR');
    expect(selectFrenchVoice(voices.slice(0, 2))?.name).toBe('French CA');
    expect(selectFrenchVoice([voices[0]!])).toBeNull();

    expect(buildNarrationText(makePage())).toBe(
      'Lever de soleil. 14 juillet 2025, Alpes. Une matinée lumineuse.',
    );
  });

  it('notifie le début et la fin de synthèse vocale pour mettre en pause le micro', () => {
    const holder: {
      current: { onstart?: (() => void) | null; onend?: (() => void) | null } | null;
    } = { current: null };

    class MockUtterance {
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {
        holder.current = this;
      }
    }

    const speakSpy = vi.fn();
    const cancelSpy = vi.fn();
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'fr-FR', name: 'Claire' }],
        speak: speakSpy,
        cancel: cancelSpy,
      },
    });

    const events: Array<[string, boolean]> = [];
    const controller = new NarrationController({
      onAudioActiveChange: (src, active) => events.push([src, active]),
    });

    expect(controller.speakPage(makePage())).toBe(true);
    expect(speakSpy).toHaveBeenCalledTimes(1);
    holder.current?.onstart?.();
    holder.current?.onend?.();
    expect(events).toEqual([
      ['tts', true],
      ['tts', false],
    ]);

    controller.destroy();
  });
});
