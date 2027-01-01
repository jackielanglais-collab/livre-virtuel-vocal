import 'fake-indexeddb/auto';

import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/media/thumbnailGenerator', () => ({
  generateImageMetadata: vi.fn(async () => ({})),
  generateVideoMetadata: vi.fn(async () => ({})),
}));

import { AlbumRepository } from '../../src/storage/albumRepository';
import {
  exportAlbumToZip,
  importAlbumFromZip,
  isSafeArchivePath,
} from '../../src/storage/zipArchive';
import type { Album } from '../../src/types';

let seq = 0;
const repos: AlbumRepository[] = [];

function createRepo(): AlbumRepository {
  seq += 1;
  const repo = new AlbumRepository(`test-zip-${Date.now()}-${seq}`);
  repos.push(repo);
  return repo;
}

describe('zipArchive', () => {
  afterEach(async () => {
    while (repos.length > 0) {
      await repos.pop()?.close();
    }
  });

  it('valide les chemins d’archive et bloque les traversées de répertoires', () => {
    expect(isSafeArchivePath('manifest.json')).toBe(true);
    expect(isSafeArchivePath('media/001_photo.jpg')).toBe(true);
    expect(isSafeArchivePath('../secret.txt')).toBe(false);
    expect(isSafeArchivePath('media/../../etc/passwd')).toBe(false);
    expect(isSafeArchivePath('/abs/path.jpg')).toBe(false);
    expect(isSafeArchivePath('media\\photo.jpg')).toBe(false);
    expect(isSafeArchivePath('C:/windows/file.jpg')).toBe(false);
  });

  it('effectue un aller-retour complet export -> import avec métadonnées, chapitres, rotations et notes vocales', async () => {
    const sourceRepo = createRepo();
    const targetRepo = createRepo();

    const album: Album = {
      id: 'alb-1',
      title: 'Voyage Bretagne',
      coverPageId: 'p1',
      lastReadPageIndex: 1,
      defaultSlideDurationMs: 5000,
      createdAt: 1000,
      updatedAt: 2000,
      pages: [
        {
          id: 'p1',
          order: 0,
          asset: {
            id: 'a1',
            fileName: 'phare.png',
            mimeType: 'image/png',
            kind: 'image',
            sizeBytes: 4,
            lastModified: 100,
            blobKey: 'b1',
          },
          captionTitle: 'Le phare',
          caption: 'Soirée d’été',
          chapter: 'Finistère',
          isBookmarked: true,
          rotationDeg: 90,
          voiceNoteKey: 'n1',
        },
        {
          id: 'p2',
          order: 1,
          asset: {
            id: 'a2',
            fileName: 'vagues.mp4',
            mimeType: 'video/mp4',
            kind: 'video',
            sizeBytes: 4,
            lastModified: 200,
            blobKey: 'b2',
          },
          chapter: 'Finistère',
          isBookmarked: false,
          rotationDeg: 0,
        },
      ],
    };

    await sourceRepo.putBlob('b1', new Blob(['PNG1'], { type: 'image/png' }));
    await sourceRepo.putBlob('b2', new Blob(['MP42'], { type: 'video/mp4' }));
    await sourceRepo.putVoiceNote('n1', new Blob(['WEBM'], { type: 'audio/webm' }));
    await sourceRepo.saveAlbum(album);

    const zipBlob = await exportAlbumToZip(album, sourceRepo);
    const imported = await importAlbumFromZip(zipBlob, targetRepo);

    expect(imported.title).toBe('Voyage Bretagne');
    expect(imported.pages).toHaveLength(2);
    expect(imported.lastReadPageIndex).toBe(1);
    expect(imported.pages[0]?.captionTitle).toBe('Le phare');
    expect(imported.pages[0]?.caption).toBe('Soirée d’été');
    expect(imported.pages[0]?.chapter).toBe('Finistère');
    expect(imported.pages[0]?.isBookmarked).toBe(true);
    expect(imported.pages[0]?.rotationDeg).toBe(90);
    expect(imported.pages[0]?.voiceNoteKey).toBeDefined();

    const importedNote = imported.pages[0]?.voiceNoteKey
      ? await targetRepo.getVoiceNote(imported.pages[0].voiceNoteKey)
      : undefined;
    expect(importedNote?.size).toBe(4);
    expect(imported.pages[1]?.asset.kind).toBe('video');
  });

  it('rejette une archive contenant un chemin relatif dangereux (../) dans manifest.json', async () => {
    const repo = createRepo();
    const evilZip = new JSZip();
    evilZip.file(
      'manifest.json',
      JSON.stringify({
        schemaVersion: 1,
        title: 'Evil',
        pages: [{ mediaPath: '../evil.png', fileName: 'evil.png', mimeType: 'image/png' }],
      }),
    );
    const bytes = await evilZip.generateAsync({ type: 'uint8array' });
    const blob = new Blob(
      [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
      { type: 'application/zip' },
    );

    await expect(importAlbumFromZip(blob, repo)).rejects.toThrow(/invalide|non autorisé/i);
  });
});
