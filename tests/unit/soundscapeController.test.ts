import { describe, expect, it } from 'vitest';

import { DUCK_FACTOR, SoundscapeController } from '../../src/audio/soundscapeController';

describe('SoundscapeController', () => {
  it('applique et rétablit le ducking multi-sources sans conflit', () => {
    const ctrl = new SoundscapeController({ pageTurnEnabled: true, musicVolume: 0.6 });

    expect(ctrl.getEffectiveVolume()).toBeCloseTo(0.6);
    expect(ctrl.isDucked()).toBe(false);

    ctrl.setDucked('video', true);
    expect(ctrl.isDucked()).toBe(true);
    expect(ctrl.getEffectiveVolume()).toBeCloseTo(0.6 * DUCK_FACTOR);

    ctrl.setDucked('tts', true);
    ctrl.setDucked('video', false);
    // TTS toujours actif -> reste atténué
    expect(ctrl.isDucked()).toBe(true);
    expect(ctrl.getEffectiveVolume()).toBeCloseTo(0.6 * DUCK_FACTOR);

    ctrl.setDucked('tts', false);
    expect(ctrl.isDucked()).toBe(false);
    expect(ctrl.getEffectiveVolume()).toBeCloseTo(0.6);

    ctrl.setPageTurnEnabled(false);
    expect(ctrl.isPageTurnEnabled()).toBe(false);
    ctrl.destroy();
  });
});
