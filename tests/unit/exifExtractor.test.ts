import { describe, expect, it } from 'vitest';

import { buildChronologicalChapters, extractExifMetadata } from '../../src/media/exifExtractor';
import type { Page } from '../../src/types';

function makePage(id: string, lastModified: number, isoDate?: string): Page {
  return {
    id,
    order: 0,
    asset: {
      id: `a-${id}`,
      fileName: `${id}.jpg`,
      mimeType: 'image/jpeg',
      kind: 'image',
      sizeBytes: 10,
      lastModified,
      blobKey: `b-${id}`,
    },
    isBookmarked: false,
    rotationDeg: 0,
    exif: isoDate ? { isoDate } : undefined,
  };
}

describe('exifExtractor', () => {
  it('tolère un blob non-EXIF sans lever d’erreur', async () => {
    const meta = await extractExifMetadata(new Blob(['pas un jpeg'], { type: 'text/plain' }));
    expect(meta).toBeUndefined();
  });

  it('trie chronologiquement et regroupe les pages en chapitres mois/année', () => {
    const pages = [
      makePage('oct', Date.parse('2025-10-12T10:00:00Z'), '2025-10-12T10:00:00Z'),
      makePage('jul-1', Date.parse('2025-07-04T09:00:00Z'), '2025-07-04T09:00:00Z'),
      makePage('jul-2', Date.parse('2025-07-19T18:00:00Z')),
    ];

    const grouped = buildChronologicalChapters(pages);

    expect(grouped.map((p) => p.id)).toEqual(['jul-1', 'jul-2', 'oct']);
    expect(grouped.map((p) => p.order)).toEqual([0, 1, 2]);
    expect(grouped[0]?.chapter).toBe(grouped[1]?.chapter);
    expect(grouped[0]?.chapter).toMatch(/juillet.*2025/i);
    expect(grouped[2]?.chapter).toMatch(/octobre.*2025/i);
  });
});
