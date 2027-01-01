import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ObjectUrlPool } from '../../src/media/objectUrlPool';
import type { Album, Page } from '../../src/types';
import { BookStage } from '../../src/ui/bookStage';

function createTestAlbum(): Album {
  const pages: Page[] = Array.from({ length: 5 }, (_, idx) => ({
    id: `page-${idx + 1}`,
    order: idx,
    asset: {
      id: `asset-${idx + 1}`,
      fileName: `photo-${idx + 1}.jpg`,
      mimeType: 'image/jpeg',
      kind: 'image',
      sizeBytes: 100,
      lastModified: 0,
      blobKey: `blob-key-${idx + 1}`,
    },
    captionTitle: `Page ${idx + 1}`,
    isBookmarked: false,
    rotationDeg: 0,
  }));

  return {
    id: 'album-test',
    title: 'Album Test',
    pages,
    lastReadPageIndex: 0,
    defaultSlideDurationMs: 4000,
    createdAt: 0,
    updatedAt: 0,
  };
}

function createStage(reducedMotion = false) {
  const container = document.createElement('div');
  document.body.appendChild(container);

  const createdKeys: string[] = [];
  const revokedUrls: string[] = [];
  const urlPool = new ObjectUrlPool({
    createObjectURL: (blob) => {
      const id = (blob as File).name || `item-${createdKeys.length + 1}`;
      createdKeys.push(id);
      return `blob:mock-${id}`;
    },
    revokeObjectURL: (url) => {
      revokedUrls.push(url);
    },
  });

  const blobs = new Map<string, Blob>();
  for (let i = 1; i <= 5; i += 1) {
    blobs.set(`blob-key-${i}`, new File(['img'], `p${i}.jpg`, { type: 'image/jpeg' }));
  }

  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));

  const stage = new BookStage({
    container,
    urlPool,
    resolveBlob: async (page) => blobs.get(page.asset.blobKey),
    onNavigate: () => {},
    onAutoAdvance: () => {},
    onPlaybackRejected: () => {},
    onVideoAudioStateChange: () => {},
    onDropFiles: () => {},
    onEditPage: () => {},
    onToggleBookmark: () => {},
    onPlayVoiceNote: () => {},
    onReadCaption: () => {},
    onRequestLoadMedia: () => {},
    onRequestDemoAlbum: () => {},
  });

  return { container, stage, urlPool, revokedUrls };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('BookStage (transition 3D page tournée)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.textContent = '';
  });

  it('anime la navigation avant en page simple, conserve l’URL sortante puis nettoie après 740 ms', async () => {
    const album = createTestAlbum();
    const { container, stage, urlPool, revokedUrls } = createStage(false);

    // Rendu initial : pas d’animation
    stage.update({
      album,
      currentIndex: 0,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();
    expect(container.querySelector('.page-turn-overlay')).toBeNull();
    expect(container.querySelectorAll('article')).toHaveLength(1);

    // Saut avant 0 -> 4 (page 1 sort largement de la fenêtre [-1, +2] autour de 4)
    stage.update({
      album,
      currentIndex: 4,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });

    const overlay = container.querySelector('.page-turn-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.querySelector('.page-turn-leaf-single-next')).not.toBeNull();
    expect(container.querySelectorAll('article')).toHaveLength(1);
    expect(urlPool.has('blob-key-1')).toBe(true);

    // Après la fin de la transition (1000 ms + marge 80 ms), l’overlay disparaît et l’URL sortante est révoquée
    vi.advanceTimersByTime(1100);
    expect(container.querySelector('.page-turn-overlay')).toBeNull();
    expect(urlPool.has('blob-key-1')).toBe(false);
    expect(revokedUrls).toContain('blob:mock-p1.jpg');

    stage.destroy();
  });

  it('respecte une durée personnalisée via setPageTurnDuration', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(false);
    stage.setPageTurnDuration(1800);

    stage.update({
      album,
      currentIndex: 0,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();

    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });

    const overlay = container.querySelector('.page-turn-overlay') as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay?.style.getPropertyValue('--page-turn-duration')).toBe('1800ms');

    vi.advanceTimersByTime(1500);
    expect(container.querySelector('.page-turn-overlay')).not.toBeNull();

    vi.advanceTimersByTime(400);
    expect(container.querySelector('.page-turn-overlay')).toBeNull();

    stage.destroy();
  });

  it('désactive la transition quand setPageTurnDuration vaut 0', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(false);
    stage.setPageTurnDuration(0);

    stage.update({
      album,
      currentIndex: 0,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();

    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });

    expect(container.querySelector('.page-turn-overlay')).toBeNull();
    stage.destroy();
  });

  it('anime la navigation arrière en page simple avec sous-couche statique', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(false);

    stage.update({
      album,
      currentIndex: 2,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();

    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: -1,
    });
    const overlay = container.querySelector('.page-turn-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.querySelector('.page-turn-leaf-single-prev')).not.toBeNull();
    expect(overlay?.querySelector('.page-turn-underlay')).not.toBeNull();
    expect(container.querySelectorAll('article')).toHaveLength(1);

    stage.destroy();
  });

  it('anime les doubles pages avant et arrière avec feuille recto-verso en gardant 2 articles', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(false);

    // Pages 2–3 (indices 1 et 2)
    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'spread',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();
    expect(container.querySelectorAll('article')).toHaveLength(2);

    // Avant -> Pages 4–5
    stage.update({
      album,
      currentIndex: 3,
      layoutMode: 'spread',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });
    const nextOverlay = container.querySelector('.page-turn-overlay');
    expect(nextOverlay).not.toBeNull();
    expect(nextOverlay?.querySelector('.page-turn-leaf-next')).not.toBeNull();
    expect(nextOverlay?.querySelector('.page-turn-face-front')).not.toBeNull();
    expect(nextOverlay?.querySelector('.page-turn-face-back')).not.toBeNull();
    expect(container.querySelectorAll('article')).toHaveLength(2);

    // Arrière immédiat -> Pages 2–3 (vérifie aussi qu’il n’y a jamais plus d’un overlay)
    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'spread',
      coverIsolated: true,
      status: 'idle',
      turnDirection: -1,
    });
    const overlays = container.querySelectorAll('.page-turn-overlay');
    expect(overlays).toHaveLength(1);
    expect(overlays[0]?.querySelector('.page-turn-leaf-prev')).not.toBeNull();
    expect(container.querySelectorAll('article')).toHaveLength(2);

    stage.destroy();
  });

  it('désactive la transition quand prefers-reduced-motion vaut reduce', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(true);

    stage.update({
      album,
      currentIndex: 0,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();

    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });
    expect(container.querySelector('.page-turn-overlay')).toBeNull();

    stage.destroy();
  });

  it('supprime immédiatement l’overlay actif lors de destroy()', async () => {
    const album = createTestAlbum();
    const { container, stage } = createStage(false);

    stage.update({
      album,
      currentIndex: 0,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: null,
    });
    await flushMicrotasks();

    stage.update({
      album,
      currentIndex: 1,
      layoutMode: 'single',
      coverIsolated: true,
      status: 'idle',
      turnDirection: 1,
    });
    expect(container.querySelector('.page-turn-overlay')).not.toBeNull();

    stage.destroy();
    expect(container.querySelector('.page-turn-overlay')).toBeNull();
  });
});
