import { describe, expect, it } from 'vitest';

import {
  computeDtwDistance,
  extractAudioFeatures,
  matchVoiceTemplate,
} from '../../src/voice/localSpeechAdapter';
import type { VoiceTemplate } from '../../src/types';

function makeToneSignal(freqA: number, freqB: number, sampleRate = 16000, durationSec = 0.25) {
  const count = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const freq = t < durationSec / 2 ? freqA : freqB;
    samples[i] = 0.5 * Math.sin(2 * Math.PI * freq * t);
  }
  return samples;
}

describe('localSpeechAdapter (VAD + DTW)', () => {
  it('filtre le silence via VAD et extrait des vecteurs normalisés sur signal vocal', () => {
    const silence = new Float32Array(4000);
    expect(extractAudioFeatures(silence, 16000)).toEqual([]);

    const tone = makeToneSignal(440, 880);
    const frames = extractAudioFeatures(tone, 16000);
    expect(frames.length).toBeGreaterThan(10);
    expect(frames[0]).toHaveLength(16);
  });

  it('apparie un gabarit proche par distance DTW et rejette un signal très différent', () => {
    const cmdNextRef = extractAudioFeatures(makeToneSignal(300, 1200));
    const cmdPrevRef = extractAudioFeatures(makeToneSignal(1500, 350));

    const templates: VoiceTemplate[] = [
      { id: 't-next', commandType: 'NEXT_PAGE', frames: cmdNextRef, createdAt: 0 },
      { id: 't-prev', commandType: 'PREV_PAGE', frames: cmdPrevRef, createdAt: 0 },
    ];

    expect(computeDtwDistance(cmdNextRef, cmdNextRef)).toBeCloseTo(0, 5);

    const queryNext = extractAudioFeatures(makeToneSignal(315, 1180));
    const match = matchVoiceTemplate(queryNext, templates);
    expect(match?.commandType).toBe('NEXT_PAGE');

    const queryUnrelated = extractAudioFeatures(makeToneSignal(2400, 2600));
    expect(matchVoiceTemplate(queryUnrelated, templates, 0.2)).toBeNull();
  });
});
