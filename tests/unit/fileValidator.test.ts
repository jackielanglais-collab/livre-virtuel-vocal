import { describe, expect, it } from 'vitest';

import {
  detectMediaKind,
  sortMediaItemsNaturally,
  validateMediaFiles,
} from '../../src/media/fileValidator';

function makeFile(name: string, type = '', content = 'data'): File {
  return new File([content], name, { type });
}

describe('fileValidator', () => {
  it('détecte les images et vidéos à partir du type MIME', () => {
    expect(detectMediaKind(makeFile('photo.bin', 'image/jpeg'))).toBe('image');
    expect(detectMediaKind(makeFile('clip.bin', 'video/mp4'))).toBe('video');
    expect(detectMediaKind(makeFile('photo.JPG', 'IMAGE/PNG'))).toBe('image');
  });

  it('bascule sur la liste blanche d’extensions si le type MIME est vide ou octet-stream', () => {
    expect(detectMediaKind(makeFile('vacances.webp', ''))).toBe('image');
    expect(detectMediaKind(makeFile('photo.AVIF', 'application/octet-stream'))).toBe('image');
    expect(detectMediaKind(makeFile('film.mov', ''))).toBe('video');
    expect(detectMediaKind(makeFile('sequence.m4v', 'application/octet-stream'))).toBe('video');
  });

  it('rejette les fichiers non média (PDF, texte, exécutables, MIME explicite incompatible)', () => {
    expect(detectMediaKind(makeFile('document.pdf', 'application/pdf'))).toBeNull();
    expect(detectMediaKind(makeFile('notes.txt', 'text/plain'))).toBeNull();
    expect(detectMediaKind(makeFile('faux.jpg', 'application/pdf'))).toBeNull();
    expect(detectMediaKind(makeFile('archive.zip', ''))).toBeNull();
    expect(detectMediaKind(makeFile('sans-extension', ''))).toBeNull();
  });

  it('trie naturellement en français (page_2 avant page_10) et sépare valides et rejetés', () => {
    const files = [
      makeFile('page_10.jpg', 'image/jpeg'),
      makeFile('document.pdf', 'application/pdf'),
      makeFile('page_2.jpg', ''),
      makeFile('clip_3.mp4', 'video/mp4'),
      makeFile('page_1.png', 'image/png'),
      makeFile('readme.txt', 'text/plain'),
    ];

    const result = validateMediaFiles(files);

    expect(result.rejected.map((f) => f.name)).toEqual(['document.pdf', 'readme.txt']);
    expect(result.valid.map((item) => item.fileName)).toEqual([
      'clip_3.mp4',
      'page_1.png',
      'page_2.jpg',
      'page_10.jpg',
    ]);
    expect(result.valid.find((i) => i.fileName === 'page_2.jpg')?.mimeType).toBe('image/jpeg');
  });

  it('respecte l’ordre d’entrée si sortNaturally est false et n’altère pas le tableau source', () => {
    const { valid } = validateMediaFiles(
      [makeFile('page_10.jpg', 'image/jpeg'), makeFile('page_2.jpg', 'image/jpeg')],
      { sortNaturally: false },
    );

    expect(valid.map((i) => i.fileName)).toEqual(['page_10.jpg', 'page_2.jpg']);
    const sorted = sortMediaItemsNaturally(valid);
    expect(sorted.map((i) => i.fileName)).toEqual(['page_2.jpg', 'page_10.jpg']);
    expect(valid.map((i) => i.fileName)).toEqual(['page_10.jpg', 'page_2.jpg']);
  });
});
