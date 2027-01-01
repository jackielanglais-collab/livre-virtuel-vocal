import { describe, expect, it, vi } from 'vitest';

import { PlaybackStore } from '../../src/state/playbackStore';
import type { MediaItem, MediaKind } from '../../src/types';

function makeItem(id: string, kind: MediaKind = 'image'): MediaItem {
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

describe('PlaybackStore', () => {
  it('conserve les médias actifs si loadItems reçoit une liste vide', () => {
    const store = new PlaybackStore();
    const listener = vi.fn();
    const initial = [makeItem('img1', 'image'), makeItem('vid1', 'video')];

    store.loadItems(initial);
    store.next();
    store.play();
    store.subscribe(listener);

    const loaded = store.loadItems([]);

    expect(loaded).toBe(false);
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState().items).toHaveLength(2);
    expect(store.getState().currentIndex).toBe(1);
    expect(store.getState().status).toBe('playing');
  });

  it('applique stop() de manière cohérente sur un album multi-vidéos et images (retour à 0)', () => {
    const store = new PlaybackStore();
    store.loadItems([makeItem('v1', 'video'), makeItem('v2', 'video')]);
    store.next();
    store.play();

    expect(store.getState().currentIndex).toBe(1);
    expect(store.stop()).toBe(true);
    expect(store.getState().currentIndex).toBe(0);
    expect(store.getState().status).toBe('stopped');
    expect(store.getState().mode).toBe('manual');
  });

  it('gère advanceAuto sur sélection mixte et sur média unique', () => {
    const store = new PlaybackStore();
    store.loadItems([makeItem('img1', 'image'), makeItem('vid1', 'video')]);

    // N'avance pas si non en lecture
    expect(store.advanceAuto()).toBe(false);

    store.play();
    expect(store.getState().mode).toBe('slideshow');
    expect(store.advanceAuto()).toBe(true);
    expect(store.getState().currentIndex).toBe(1);
    expect(store.getState().status).toBe('playing');

    expect(store.advanceAuto()).toBe(true);
    expect(store.getState().currentIndex).toBe(0);

    // Média unique : s'arrête à la fin
    store.loadItems([makeItem('solo', 'video')]);
    store.play();
    expect(store.getState().mode).toBe('manual');
    expect(store.advanceAuto()).toBe(true);
    expect(store.getState().status).toBe('stopped');
  });

  it('gère setError et réinitialise l’erreur lors d’une navigation ou lecture', () => {
    const store = new PlaybackStore();
    store.loadItems([makeItem('a'), makeItem('b')]);

    store.setError('Fichier corrompu');
    expect(store.getState().status).toBe('error');
    expect(store.getState().errorMessage).toBe('Fichier corrompu');

    store.next();
    expect(store.getState().status).toBe('idle');
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().currentIndex).toBe(1);

    store.prev();
    expect(store.getState().currentIndex).toBe(0);
    store.prev();
    expect(store.getState().currentIndex).toBe(1);
  });

  it('retourne false pour les actions sans média chargé', () => {
    const store = new PlaybackStore();
    expect(store.play()).toBe(false);
    expect(store.pause()).toBe(false);
    expect(store.stop()).toBe(false);
    expect(store.next()).toBe(false);
    expect(store.prev()).toBe(false);
  });
});
