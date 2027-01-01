import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { AlbumRepository } from '../../src/storage/albumRepository';
import { DEFAULT_APP_SETTINGS, type Album } from '../../src/types';

function makeAlbum(id: string, title: string): Album {
  const now = Date.now();
  return {
    id,
    title,
    coverPageId: `p-${id}`,
    pages: [
      {
        id: `p-${id}`,
        order: 0,
        asset: {
          id: `a-${id}`,
          fileName: `${id}.png`,
          mimeType: 'image/png',
          kind: 'image',
          sizeBytes: 3,
          lastModified: now,
          blobKey: `blob-${id}`,
          thumbnailKey: `thumb-${id}`,
        },
        captionTitle: 'Souvenir',
        isBookmarked: true,
        rotationDeg: 0,
        voiceNoteKey: `note-${id}`,
      },
    ],
    lastReadPageIndex: 0,
    defaultSlideDurationMs: 4000,
    createdAt: now,
    updatedAt: now,
  };
}

let dbSeq = 0;
const openRepos: AlbumRepository[] = [];

function createRepo(): AlbumRepository {
  dbSeq += 1;
  const repo = new AlbumRepository(`test-livre-${Date.now()}-${dbSeq}`);
  openRepos.push(repo);
  return repo;
}

describe('AlbumRepository (IndexedDB)', () => {
  afterEach(async () => {
    while (openRepos.length > 0) {
      await openRepos.pop()?.close();
    }
  });

  it('persiste plusieurs albums, blobs, miniatures, notes vocales, gabarits et réglages', async () => {
    const repo = createRepo();
    const albumA = makeAlbum('a1', 'Alpes');
    const albumB = makeAlbum('b1', 'Bretagne');

    await repo.putBlob('blob-a1', new Blob(['imgA'], { type: 'image/png' }));
    await repo.putThumbnail('thumb-a1', new Blob(['thA'], { type: 'image/jpeg' }));
    await repo.putVoiceNote('note-a1', new Blob(['audA'], { type: 'audio/webm' }));
    expect((await repo.saveAlbum(albumA)).ok).toBe(true);
    expect((await repo.saveAlbum(albumB)).ok).toBe(true);

    const list = await repo.listAlbums();
    expect(list).toHaveLength(2);
    expect((await repo.getAlbum('a1'))?.title).toBe('Alpes');
    expect((await repo.getBlob('blob-a1'))?.size).toBe(4);
    expect((await repo.getThumbnail('thumb-a1'))?.size).toBe(3);
    expect((await repo.getVoiceNote('note-a1'))?.size).toBe(4);

    await repo.saveVoiceTemplates([
      { id: 't1', commandType: 'NEXT_PAGE', frames: [[1, 2, 3, 4]], createdAt: 10 },
    ]);
    expect(await repo.getVoiceTemplates()).toHaveLength(1);

    await repo.saveSettings({ ...DEFAULT_APP_SETTINGS, theme: 'paper-sepia' });
    expect((await repo.getSettings()).theme).toBe('paper-sepia');

    // Suppression d'un album nettoie ses blobs associés
    await repo.deleteAlbum('a1');
    expect(await repo.getAlbum('a1')).toBeUndefined();
    expect(await repo.getBlob('blob-a1')).toBeUndefined();
    expect(await repo.getThumbnail('thumb-a1')).toBeUndefined();
    expect(await repo.getVoiceNote('note-a1')).toBeUndefined();
    expect(await repo.listAlbums()).toHaveLength(1);

    await repo.clearAll();
    expect(await repo.listAlbums()).toHaveLength(0);
    expect(await repo.getVoiceTemplates()).toEqual([]);
  });

  it('signale proprement QuotaExceededError sans lever d’exception non gérée', async () => {
    const repo = createRepo();
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw quotaError;
    });

    const result = await repo.saveAlbum(makeAlbum('q1', 'Lourd'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.quotaExceeded).toBe(true);
    }
    spy.mockRestore();
  });
});
