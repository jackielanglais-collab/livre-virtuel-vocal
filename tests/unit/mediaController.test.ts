import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MediaController } from '../../src/media/mediaController';
import { ObjectUrlPool } from '../../src/media/objectUrlPool';
import { PlaybackStore } from '../../src/state/playbackStore';
import type { MediaItem, MediaKind } from '../../src/types';

function makeItem(id: string, kind: MediaKind): MediaItem {
  return {
    id,
    file: new File(['x'], `${id}.${kind === 'video' ? 'mp4' : 'jpg'}`, {
      type: kind === 'video' ? 'video/mp4' : 'image/jpeg',
    }),
    fileName: `${id}.${kind === 'video' ? 'mp4' : 'jpg'}`,
    mimeType: kind === 'video' ? 'video/mp4' : 'image/jpeg',
    kind,
    sizeBytes: 1,
    lastModified: 0,
  };
}

describe('MediaController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('orchestre [image1, video1, image2] sans timer concurrent pendant la vidéo', async () => {
    const store = new PlaybackStore(1000);
    const createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name}`);
    const revokeObjectURL = vi.fn();
    const urlPool = new ObjectUrlPool({ createObjectURL, revokeObjectURL });

    const videoEl = document.createElement('video');
    const imageEl = document.createElement('img');
    const playSpy = vi.spyOn(videoEl, 'play').mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(videoEl, 'pause').mockImplementation(() => undefined);
    vi.spyOn(videoEl, 'load').mockImplementation(() => undefined);

    const onVideoAudioStateChange = vi.fn();
    const controller = new MediaController({
      store,
      urlPool,
      videoElement: videoEl,
      imageElement: imageEl,
      onVideoAudioStateChange,
    });

    const items = [makeItem('img1', 'image'), makeItem('vid1', 'video'), makeItem('img2', 'image')];
    store.loadItems(items);
    store.play();

    // Démarre sur img1
    expect(store.getState().currentIndex).toBe(0);
    expect(imageEl.classList.contains('hidden')).toBe(false);
    expect(videoEl.classList.contains('hidden')).toBe(true);

    // Après 1000ms -> passe sur vid1 et lance la lecture vidéo
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    expect(store.getState().currentIndex).toBe(1);
    expect(videoEl.classList.contains('hidden')).toBe(false);
    expect(imageEl.classList.contains('hidden')).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(onVideoAudioStateChange).toHaveBeenCalledWith(true);

    // Même après 10s, AUCUN timer diaporama ne doit sauter la vidéo en cours
    vi.advanceTimersByTime(10_000);
    expect(store.getState().currentIndex).toBe(1);

    // L'événement ended fait avancer sur img2
    videoEl.dispatchEvent(new Event('ended'));
    expect(store.getState().currentIndex).toBe(2);
    expect(imageEl.classList.contains('hidden')).toBe(false);
    expect(onVideoAudioStateChange).toHaveBeenLastCalledWith(false);

    // Pause annule le timer image en attente
    store.pause();
    vi.advanceTimersByTime(5000);
    expect(store.getState().currentIndex).toBe(2);

    // Stop ramène à l'index 0 de façon cohérente et nettoie la vidéo
    store.stop();
    expect(store.getState().currentIndex).toBe(0);
    expect(pauseSpy).toHaveBeenCalled();

    controller.destroy();
    expect(urlPool.size).toBe(0);
    expect(revokeObjectURL).toHaveBeenCalled();
  });

  it('bascule proprement en état erreur sur événement error de <img> ou <video>', () => {
    const store = new PlaybackStore(1000);
    const urlPool = new ObjectUrlPool({
      createObjectURL: (blob) => `blob:${(blob as File).name}`,
      revokeObjectURL: vi.fn(),
    });
    const videoEl = document.createElement('video');
    const imageEl = document.createElement('img');
    vi.spyOn(videoEl, 'pause').mockImplementation(() => undefined);
    vi.spyOn(videoEl, 'load').mockImplementation(() => undefined);

    const controller = new MediaController({
      store,
      urlPool,
      videoElement: videoEl,
      imageElement: imageEl,
    });

    store.loadItems([makeItem('bad', 'image'), makeItem('badvid', 'video')]);
    imageEl.dispatchEvent(new Event('error'));
    expect(store.getState().status).toBe('error');
    expect(store.getState().errorMessage).toContain('bad.jpg');

    store.next();
    expect(store.getState().status).toBe('idle');
    videoEl.dispatchEvent(new Event('error'));
    expect(store.getState().status).toBe('error');
    expect(store.getState().errorMessage).toContain('badvid.mp4');

    controller.destroy();
  });

  it('révoque toutes les URLs et ignore les événements après destroy()', () => {
    const store = new PlaybackStore(1000);
    const revokeObjectURL = vi.fn();
    const urlPool = new ObjectUrlPool({
      createObjectURL: (blob) => `blob:${(blob as File).name}`,
      revokeObjectURL,
    });
    const videoEl = document.createElement('video');
    const imageEl = document.createElement('img');
    vi.spyOn(videoEl, 'pause').mockImplementation(() => undefined);
    vi.spyOn(videoEl, 'load').mockImplementation(() => undefined);

    const controller = new MediaController({
      store,
      urlPool,
      videoElement: videoEl,
      imageElement: imageEl,
    });

    store.loadItems([makeItem('img1', 'image'), makeItem('img2', 'image')]);
    store.play();
    controller.destroy();

    expect(urlPool.size).toBe(0);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5000);
    expect(store.getState().currentIndex).toBe(0);
  });
});
